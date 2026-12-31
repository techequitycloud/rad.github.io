---
title: "Documenso Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Documenso — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Documenso_Common.md @ 2ea88681 sha256:b42c32c6e656 -->

# Documenso Common — Configuration d'application partagée {#documenso-common--shared-application-configuration}

`Documenso_Common` est la **couche applicative partagée** de Documenso. Elle n'est
pas déployée seule ; elle fournit à la place la configuration spécifique à
Documenso sur laquelle s'appuient [Documenso_GKE](Documenso_GKE.md) et
[Documenso_CloudRun](Documenso_CloudRun.md), afin que les deux variantes de
plateforme se comportent de manière identique là où cela compte. Les utilisateurs
finaux ne configurent jamais cette couche directement — elle ne possède aucune
entrée d'interface de déploiement propre — mais comprendre ce qu'elle fournit
explique les valeurs par défaut observées dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Documenso, consultez
les guides de plateforme ([Documenso_GKE](Documenso_GKE.md),
[Documenso_CloudRun](Documenso_CloudRun.md)) et les guides du socle
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par Documenso_Common | Où cela se manifeste |
|---|---|---|
| Secrets cryptographiques | Génère `NEXTAUTH_SECRET`, `NEXT_PRIVATE_ENCRYPTION_KEY` et `NEXT_PRIVATE_ENCRYPTION_SECONDARY_KEY` (chacun étant une chaîne aléatoire de 40 caractères), ainsi que — uniquement lorsque `smtp_host` est défini — `NEXT_PRIVATE_SMTP_PASSWORD`, et une paire de clés d'accès/secrète HMAC pour le transport de téléchargement S3 optionnel. Le tout est stocké dans **Secret Manager** | Injecté automatiquement sous forme de variables d'environnement secrètes ; récupération via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enrobe l'image officielle `documenso/documenso` avec un point d'entrée personnalisé (`docker-entrypoint.sh`) ; build via Cloud Build (Kaniko) | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Déclare `POSTGRES` comme sa propre `database_type` par défaut ; non appliqué par une condition préalable au moment du plan à cette couche ou à toute autre | §Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job de premier déploiement (`db-init`) qui crée le rôle applicatif, la base de données, la propriété et les attributions de schémas | Sortie `initialization_jobs` |
| Stockage objet | Déclare le bucket **Cloud Storage** `uploads` (avec CORS activé) et un compte de service de stockage dédié doté d'une paire de clés HMAC | Sorties `storage_buckets` / `storage_sa_email` |
| Paramètres de base | Définit les espaces réservés `NEXTAUTH_URL`/`NEXT_PUBLIC_WEBAPP_URL`, `NEXT_PRIVATE_SIGNING_TRANSPORT=local`, `NEXT_PUBLIC_UPLOAD_TRANSPORT=database` et (quand `smtp_host` est défini) les variables d'environnement `NEXT_PRIVATE_SMTP_*` | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Déclare les valeurs par défaut de `startup_probe`/`liveness_probe`, bien que les deux variantes de plateforme fournissent et transmettent les leurs à la place (voir §6) | §Observability dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Cinq secrets peuvent être générés automatiquement et stockés dans Secret Manager — les
trois premiers sont inconditionnels, les deux derniers dépendent de la configuration :

- **`NEXTAUTH_SECRET`** — une chaîne alphanumérique aléatoire de 40 caractères (`random_password`,
  `length = 40`, `special = false`). Utilisée par NextAuth.js pour signer et chiffrer
  les tokens de session. L'application Next.js de Documenso valide son environnement avec Zod
  au démarrage et ne démarrera pas sans cela. La rotation de ce secret invalide
  immédiatement chaque session active, forçant tous les utilisateurs à se reconnecter.
- **`NEXT_PRIVATE_ENCRYPTION_KEY`** — une chaîne aléatoire de 40 caractères (bien au-dessus
  du minimum de 32 caractères documenté par Documenso). La clé principale utilisée pour
  chiffrer les données sensibles que Documenso stocke dans Postgres. **Ne régénérez jamais ceci
  sur place** — cela rendrait illisibles les données précédemment chiffrées. Ne procédez à une rotation
  qu'en promouvant une nouvelle valeur via l'emplacement de clé secondaire ci-dessous.
- **`NEXT_PRIVATE_ENCRYPTION_SECONDARY_KEY`** — une chaîne aléatoire de 40 caractères,
  réservée à la rotation de la clé `NEXT_PRIVATE_ENCRYPTION_KEY` sans
  interruption de service.
- **`NEXT_PRIVATE_SMTP_PASSWORD`** — créé uniquement lorsque `var.smtp_host != ""`
  (`count = var.smtp_host != "" ? 1 : 0`). Un mot de passe aléatoire de 32 caractères,
  sauf si un opérateur fournit `smtp_password` explicitement, auquel cas cette
  valeur est stockée à la place. Utilisé pour l'authentification SMTP lors de l'envoi
  des e-mails d'invitation et de notification de signature.
- **`S3_ACCESS_KEY`** / **`S3_SECRET_KEY`** — une paire de clés HMAC
  (`google_storage_hmac_key`) créée sur un compte de service dédié
  (`documenso_storage`, ID de compte `dc-store-<deployment_id_suffix>`).
  Provisionné de manière inconditionnelle, mais consommé par l'application uniquement si un
  opérateur opte pour le transport de téléchargement compatible S3 (voir §7).

Un mécanisme d'aide lors de la suppression, `cleanup_orphaned_secrets`, suit l'ensemble des six IDs
de secrets possibles (y compris celui SMTP conditionnel) afin que les entrées Secret Manager obsolètes
soient supprimées même si `smtp_host` change entre les déploiements.

Récupérez les secrets après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~nextauth-secret OR name~encryption-key OR name~encryption-secondary-key OR name~smtp-password OR name~s3-access-key OR name~s3-secret-key"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ;
le nom de son secret est indiqué dans les sorties de déploiement de la plateforme
(`database_password_secret`). Voir [App_Common](App_Common.md) pour le modèle partagé
de secrets et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

La variable `database_type` propre à `Documenso_Common` a pour valeur par défaut `"POSTGRES"`,
mais ni ce module ni l'une ou l'autre variante de plateforme ne l'impose par une
condition préalable au moment du plan — `Documenso_CloudRun` et `Documenso_GKE`
remplacent tous deux la valeur par défaut par `"POSTGRES_15"` dans leur propre `variables.tf`, si bien qu'un
déploiement neuf de l'une ou l'autre application demande Postgres 15 par défaut, mais modifier
`database_type` en MySQL ou SQL Server transmet `tofu plan` sans erreur et ne
provoque l'échec qu'à l'exécution — le schéma Prisma de Documenso et l'assemblage d'URL
du point d'entrée `postgresql://` supposent tous deux Postgres.

Lors du premier déploiement, un job unique (`db-init`) s'exécute en utilisant
`postgres:15-alpine` (`scripts/documenso/db-init.sh`) et de manière idempotente :

1. Installe `curl` si manquant (au mieux, non fatal),
2. Si `DB_SSL=false` et que `DB_HOST` n'est pas déjà un chemin de socket Unix, force
   `DB_HOST=127.0.0.1` et désactive `DB_IP` — routant le job à travers
   le conteneur secondaire (sidecar) Cloud SQL Auth Proxy plutôt qu'une IP directe,
3. Attend que PostgreSQL accepte les connexions, s'authentifiant en tant que
   superutilisateur `postgres` via la variable d'environnement secrète `ROOT_PASSWORD`,
4. Crée le rôle applicatif (`DB_USER`) s'il n'existe pas, ou met à jour
   son mot de passe s'il existe ; lui accorde `CREATEDB`, attribue le rôle à
   `postgres` et lui accorde tous les privilèges sur la base de données `postgres`,
5. Crée la base de données applicative (`DB_NAME`) possédée par `DB_USER` si elle
   n'existe pas, ou réattribue la propriété à `DB_USER` si elle existe,
6. Accorde tous les privilèges sur `DB_NAME` et sur son schéma `public` à `DB_USER`,
7. Indique au sidecar Cloud SQL Auth Proxy de s'arrêter proprement (`POST
   http://localhost:9091/quitquitquit`, réessayé pendant un maximum de 60 secondes) afin que le
   job puisse se terminer.

Le job peut être relancé en toute sécurité (`execute_on_apply = true`, `max_retries = 3`,
`timeout_seconds = 600`). Contrairement au `db-init` d'Activepieces, ce job ne
installe **pas** d'extension Postgres — `enable_postgres_extensions`
reste par défaut à `false` car le schéma Prisma de Documenso n'en a pas besoin — et il n'exécute
**pas** de migrations de schémas ; celles-ci ont lieu à chaque démarrage du conteneur
(voir §4).

Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Le nom de l'instance, de la base de données et de l'utilisateur figurent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée (`scripts/documenso/Dockerfile`) est `FROM
docker.io/documenso/documenso:${DOCUMENSO_VERSION}` (l'argument de build
`DOCUMENSO_VERSION` spécifique à l'application, défini à partir de `application_version` — jamais
l'argument générique `APP_VERSION` injecté par le socle, qui remporterait sinon la fusion
et forcerait `latest`). En tant que `root`, elle installe `bash`, `curl`,
`postgresql-client` (pour `pg_isready`) et `openssl` (pour le
certificat auto-signé de secours ci-dessous) via `apk` ou `apt-get` selon le gestionnaire de paquets de
l'image de base, copie `docker-entrypoint.sh` comme
`ENTRYPOINT`, et conserve les propres `CMD ["sh", "start.sh"]` et
`WORKDIR /app/apps/remix` de l'image amont — ce qui signifie que **les migrations Prisma s'exécutent toujours à l'intérieur
du script de démarrage de l'image officielle**, et non à l'intérieur de ce point d'entrée.

`docker-entrypoint.sh` s'exécute avant `start.sh` et est responsable de :

- **L'assemblage de `NEXT_PRIVATE_DATABASE_URL`.** Documenso (Next.js + Prisma)
  nécessite une chaîne de connexion PostgreSQL complète, mais la plateforme n'injecte que
  des valeurs distinctes `DB_USER`/`DB_PASSWORD`/`DB_HOST`/`DB_NAME`/`DB_PORT`. Le
  point d'entrée encode l'URL de l'utilisateur/mot de passe (via `node -e`, en se repliant sur
  la valeur brute si Node n'est pas disponible) et bifurque selon l'aspect de `DB_HOST` :
  - `DB_HOST` commence par `/` (un répertoire de sockets Unix) → `postgresql://user:pass@localhost/db?host=<socket_dir>&sslmode=disable`.
  - `DB_SSL=false`, ou `DB_HOST` est `127.0.0.1`/`localhost` (le cas du sidecar
    Auth Proxy GKE) → `postgresql://user:pass@127.0.0.1:<port>/db?sslmode=disable`.
  - Sinon (connexion directe par IP privée Cloud SQL, sans proxy) → utilise
    `DB_IP` (en se repliant sur `DB_HOST`) avec `sslmode=require`, car une
    instance Cloud SQL sans Auth Proxy rejette les connexions en texte clair.

  Si `NEXT_PRIVATE_DATABASE_URL` est déjà défini, cette étape est ignorée.
  `NEXT_PRIVATE_DIRECT_DATABASE_URL` (que Documenso lit également pour
  les migrations) est défini sur la même valeur s'il n'est pas défini.

  **C'est là que l'incompatibilité de la valeur par défaut de la variante CloudRun importe :**
  La variable `enable_cloudsql_volume` propre à `Documenso_Common` a pour valeur par défaut
  `true`, ce qui correspond à la première branche (chemin de socket) du point d'entrée. Cependant,
  `Documenso_CloudRun` remplace cette valeur par défaut par **`false`** dans son propre
  `variables.tf`. Si la valeur par défaut est laissée inchangée sur Cloud Run, `DB_HOST` n'est
  **pas** un chemin de socket, de sorte que le point d'entrée tombe plutôt dans la branche IP directe
  `sslmode=require` (ou la branche de boucle locale [loopback] si `DB_SSL=false` est également
  défini) au lieu du chemin de socket Unix pour lequel ce point d'entrée a été principalement écrit. `Documenso_GKE`, en revanche, conserve `enable_cloudsql_volume = true`, de sorte que
  les déploiements GKE atteignent systématiquement la branche de boucle locale (`127.0.0.1`) via
  le sidecar cloud-sql-proxy. Les opérateurs qui s'appuient sur le chemin de connexion basé sur un socket sur Cloud Run doivent définir explicitement `enable_cloudsql_volume =
  true`.

- **La résolution de l'URL publique.** Si `NEXT_PUBLIC_WEBAPP_URL` est toujours à sa
  valeur par défaut `http://localhost:3000` (ou vide) au démarrage du conteneur, le
  point d'entrée écrase à la fois `NEXT_PUBLIC_WEBAPP_URL` et `NEXTAUTH_URL` par
  celle des variables `CLOUDRUN_SERVICE_URL` (Cloud Run) ou `GKE_SERVICE_URL` (GKE)
  qui est présente. `NEXT_PRIVATE_INTERNAL_WEBAPP_URL` (utilisé par les jobs en arrière-plan)
  prend la même valeur résolue par défaut s'il n'est pas défini.
- **Le provisionnement d'un certificat de signature.** Lorsque
  `NEXT_PRIVATE_SIGNING_TRANSPORT=local` (valeur par défaut), le point d'entrée matérialise d'abord
  un contenu encodé en base64 `NEXT_PRIVATE_SIGNING_LOCAL_FILE_CONTENTS`
  (si fourni) vers `/opt/documenso/cert.p12`. Si aucun certificat n'est fourni
  du tout et que `openssl` est disponible, il génère de lui-même un
  certificat éphémère auto-signé RSA-2048 `.p12` (validité de 365 jours, mot de passe par défaut
  `"documenso"`) afin que l'application puisse tout de même démarrer — tout en consignant un avertissement sonore indiquant que
  le certificat **n'est pas sécurisé pour la production** et doit être remplacé pour de la vraie signature de documents.
- **L'attente de PostgreSQL.** Interroge `pg_isready` par rapport à
  `NEXT_PRIVATE_DATABASE_URL` assemblé pendant un maximum de 60 tentatives (espacées de 3 s, soit environ 3 minutes),
  et quitte en erreur `1` en cas de dépassement de délai.
- **La transmission à la commande amont.** `exec "$@"` — qui exécute
  la commande `sh start.sh` de l'image officielle, l'étape qui exécute réellement
  les migrations Prisma et lance le serveur autonome Next.js.

---

## 5. Paramètres d'application de base {#5-core-application-settings}

`Documenso_Common` établit l'environnement Documenso de référence
(`local.environment_variables`) afin que l'application démarre correctement lors
du premier lancement :

- **`NEXTAUTH_URL`** / **`NEXT_PUBLIC_WEBAPP_URL`** — définis sur `var.webapp_url`
  s'ils sont fournis, sinon sur `"http://localhost:3000"` comme espace réservé que le
  point d'entrée corrige à l'exécution (voir §4).
- **`NEXT_PRIVATE_SIGNING_TRANSPORT = "local"`** — Documenso signe les documents
  à l'aide d'un certificat `.p12`/`.pfx` fourni localement plutôt que d'un service de
  signature distant.
- **`NEXT_PUBLIC_UPLOAD_TRANSPORT = "database"`** — les documents sont stockés sous
  forme de blobs dans PostgreSQL par défaut ; aucune écriture dans un bucket n'est requise pour que l'application
  fonctionne (voir §7 pour l'alternative S3).
- **Bloc SMTP conditionnel** — uniquement injecté lorsque `var.smtp_host != ""` :
  `NEXT_PRIVATE_SMTP_TRANSPORT = "smtp-auth"`, `NEXT_PRIVATE_SMTP_HOST`,
  `NEXT_PRIVATE_SMTP_PORT` (mis en chaîne de caractères), `NEXT_PRIVATE_SMTP_USERNAME`,
  `NEXT_PRIVATE_SMTP_SECURE` (`"true"`/`"false"` provenant de `smtp_secure_enabled`),
  `NEXT_PRIVATE_SMTP_FROM_ADDRESS` (se replie sur `noreply@documenso.local`
  si `mail_from` est vide) et `NEXT_PRIVATE_SMTP_FROM_NAME = "Documenso"`.
  Le **mot de passe** SMTP lui-même est transmis séparément en tant que variable d'environnement secrète
  (`NEXT_PRIVATE_SMTP_PASSWORD`, §2), et non intégré ici.
- **`var.environment_variables`** est fusionné en dernier, de sorte que les opérateurs ou le
  module d'application appelant peuvent ajouter ou remplacer n'importe lequel des éléments ci-dessus.

Les ajustements spécifiques à la plateforme ne sont **pas** effectués à l'intérieur de `Documenso_Common`
lui-même — le module ne contient aucune logique conditionnelle CloudRun/GKE au-delà de la
branche `CLOUDRUN_SERVICE_URL` vs `GKE_SERVICE_URL` du point d'entrée (§4). Tous
les autres paramètres par défaut spécifiques à la plateforme (dimensionnement CPU/mémoire, `min`/`max_instance_count`,
`enable_cloudsql_volume`, minutage des sondes) sont déclarés indépendamment dans le fichier `variables.tf` de chaque
module d'application et simplement transmis à cette couche en tant qu'entrée, qui est ensuite répercutée sans modification dans la sortie `config`.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

`Documenso_Common` déclare ses propres variables `startup_probe` et `liveness_probe`
avec ces valeurs par défaut de squelette :

- `startup_probe` : `enabled = true`, `type = "TCP"`, `path = "/"`,
  `initial_delay_seconds = 30`, `timeout_seconds = 10`,
  `period_seconds = 15`, `failure_threshold = 20`.
- `liveness_probe` : `enabled = false`, `path = "/"`,
  `initial_delay_seconds = 60`, `timeout_seconds = 5`,
  `period_seconds = 30`, `failure_threshold = 3`.

En pratique, cependant, **les deux variantes de plateforme redéclarent ces mêmes
variables avec leurs propres valeurs par défaut adaptées à la plateforme** et les transmettent directement
aux entrées de ce module (`main.tf` : `startup_probe = var.startup_probe`,
`liveness_probe = var.liveness_probe`), de sorte que les valeurs qui parviennent réellement au
Socle sont celles du module d'application, et non ce paramètre par défaut du squelette :

- **Cloud Run** (`Documenso_CloudRun`) utilise une sonde de démarrage **TCP** sur le port
  3000 (`initial_delay_seconds = 30`, `failure_threshold = 10`) et désactive
  entièrement la sonde de vivacité — Documenso n'a pas de point de terminaison de santé dédié,
  et une sonde HTTP sur `/` risque d'échouer avant que l'application et la base de données ne soient
  toutes deux prêtes.
- **GKE** (`Documenso_GKE`) utilise une sonde de démarrage **HTTP** `GET /` avec un budget beaucoup
  plus long (`period_seconds = 30`, `failure_threshold = 20`, environ 10
  minutes au total) pour absorber le démarrage à froid ainsi que les migrations Prisma du premier démarrage, et
  une sonde de vivacité **HTTP** `GET /` (`initial_delay_seconds = 60`,
  `failure_threshold = 3`).

Étant donné qu'il n'y a pas de point de terminaison dédié de type `/health` dans Documenso, aucune de
ces sondes ne cible rien de plus spécifique que le chemin racine ou une simple vérification de port.

---

## 7. Stockage objet {#7-object-storage}

Un bucket **Cloud Storage** dédié (suffixe de nom `uploads`, classe `STANDARD`,
`force_destroy = true`, accès unifié au niveau du bucket, CORS activé pour
`GET`/`PUT`/`POST`/`DELETE`/`HEAD` depuis n'importe quelle origine) est déclaré ici et
provisionné par le socle. Un compte de service associé
(`documenso_storage`, ID de compte `dc-store-<deployment_id_suffix>`) détient une
paire de clés HMAC (`S3_ACCESS_KEY` / `S3_SECRET_KEY`, §2) et se voit accorder
`roles/storage.objectAdmin` sur le bucket par le module d'application appelant.

Ce bucket est une **infrastructure optionnelle (opt-in)** : Documenso stocke les documents dans
PostgreSQL par défaut (`NEXT_PUBLIC_UPLOAD_TRANSPORT = "database"`, §5) et
n'écrit jamais dans le bucket à moins qu'un opérateur ne définisse explicitement
`NEXT_PUBLIC_UPLOAD_TRANSPORT=s3` et ne connecte les variables d'environnement secrètes
`S3_ACCESS_KEY`/`S3_SECRET_KEY` dans le service en cours d'exécution. D'ici là, le bucket et sa clé HMAC
existent mais ne sont pas utilisés.

Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~documenso"
```

---

Pour la configuration spécifique à Documenso et destinée à l'utilisateur (variables par groupe,
sorties et méthode d'exploration de chaque service depuis la console et la CLI), consultez
les guides de plateforme : **[Documenso_GKE](Documenso_GKE.md)** et
**[Documenso_CloudRun](Documenso_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Documenso sur Google Cloud Run](Documenso_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Documenso sur GKE Autopilot](Documenso_GKE.md) — cette configuration déployée sur GKE.
