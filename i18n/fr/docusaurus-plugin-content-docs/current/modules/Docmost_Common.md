---
title: "Docmost Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module Docmost — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Docmost_Common.md @ 2ea88681 sha256:bbd06ed6302c -->

# Docmost Common — Configuration partagée de l'application {#docmost-common--shared-application-configuration}

`Docmost_Common` est la **couche application partagée** pour Docmost. Elle n'est pas déployée
de manière autonome ; à la place, elle fournit la configuration spécifique à Docmost sur
laquelle s'appuient [Docmost_GKE](Docmost_GKE.md) et [Docmost_CloudRun](Docmost_CloudRun.md),
afin que les deux variantes de plateforme se comportent de manière identique là où cela
compte. Les utilisateurs finaux ne configurent jamais cette couche directement — elle ne
comporte aucun élément d'interface de déploiement propre — mais comprendre ce qu'elle
fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de
la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement Docmost, consultez les guides
de plateforme ([Docmost_GKE](Docmost_GKE.md), [Docmost_CloudRun](Docmost_CloudRun.md)) et
les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

Docmost est une plateforme de wiki et de documentation collaborative en temps réel
open source (une alternative à Confluence/Notion), construite sur NestJS avec un stockage de
données Postgres et une couche de collaboration/files d'attente basée sur Redis.

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Docmost_Common | Où cela se manifeste |
|---|---|---|
| Secret cryptographique | Génère `APP_SECRET` (hexadécimal sur 64 caractères, 32 octets aléatoires) et le stocke dans **Secret Manager** | Injecté automatiquement ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Enrobe l'image officielle `docmost/docmost` avec un point d'entrée personnalisé ; build via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL pour PostgreSQL 15** (`POSTGRES_15`) comme seul moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de base de données | Définit le job du premier déploiement (`db-init`) qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Cache & collaboration | Requiert **Redis** pour l'édition en temps réel et les files d'attente d'arrière-plan (activé par défaut) | §Redis dans les guides de plateforme |
| Stockage de fichiers | Pilote de stockage local (`STORAGE_DRIVER = local`) écrivant sur un volume **basé sur NFS** à l'emplacement `/app/data/storage` | §Storage dans les guides de plateforme |
| Stockage d'objets | Déclare un bucket de données **Cloud Storage** (suffixe `storage`) | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement Docmost de base : `NODE_ENV`, pilote de stockage, limite de téléversement et le paramètre public `APP_URL` | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage / de vivacité par défaut ciblant `/api/health` | §Observability dans les guides de plateforme |

---

## 2. Secret cryptographique dans Secret Manager {#2-cryptographic-secret-in-secret-manager}

Un secret d'application unique est généré automatiquement et stocké dans Secret Manager —
il n'est jamais défini en texte clair et ne doit jamais être modifié après le premier déploiement :

- **`APP_SECRET`** — une chaîne hexadécimale de 64 caractères dérivée de 32 octets aléatoires
  (`random_id.app_secret`), conformément à la recommandation amont
  `openssl rand -hex 32`. Docmost l'utilise pour signer et chiffrer les jetons de session et les données
  sensibles stockées. Le faire pivoter après le premier démarrage invalide toutes les sessions
  existantes et rend irrécupérable toute donnée chiffrée avec l'ancienne valeur.

Le secret est créé dans `secrets.tf` sous le nom
`secret-<tenant-prefix>-docmost-app-secret`, exposé aux wrappers par le biais de la
sortie `secret_ids` (variable d'environnement `APP_SECRET`), et de plus exhumé via
la sortie `secret_values` pour le chemin des valeurs de secret explicites de GKE (GKE matérialise son
propre Secret Kubernetes à partir de la valeur).

Récupérez le secret après le déploiement :

```bash
# List the Docmost secret for this deployment (name includes the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~docmost-app-secret"

# Read the secret value:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; son nom
de secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`).
Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Docmost requiert **PostgreSQL 15** ; le moteur est figé (`database_type = "POSTGRES_15"`)
et MySQL ou d'autres moteurs ne sont pas pris en charge. Lors du premier déploiement, un job
ponctuel (`db-init`) s'exécute en utilisant `postgres:15-alpine` et effectue de manière idempotente les opérations suivantes :

1. Détecte le socket Unix de Cloud SQL Auth Proxy sous `/cloudsql` et le mappe sur le
   nom de socket standard `psql` (en effaçant `DB_IP` pour que le socket l'emporte),
2. Choisit le mode SSL correct pour le tronçon de connexion — `disable` pour le socket /
   proxy de bouclage, `require` pour un tronçon TCP direct en IP privée,
3. Attend que PostgreSQL soit joignable (`pg_isready`),
4. Crée (ou met à jour le mot de passe de) l'utilisateur de l'application,
5. Accorde le rôle d'application à `postgres` afin qu'il puisse être défini comme propriétaire,
6. Crée (ou reconfigure) la base de données de l'application avec cet utilisateur comme propriétaire,
7. Accorde tous les privilèges sur la base de données et le schéma `public`,
8. Signale au sidecar Cloud SQL Auth Proxy de s'arrêter proprement
   (`POST /quitquitquit`) afin que le Job puisse se terminer.

Le job peut être relancé en toute sécurité. Docmost n'a **pas** besoin d'une étape de migration
séparée — l'application exécute ses propres migrations de schéma automatiquement à chaque démarrage,
si bien que le job `db-init` doit seulement provisionner la base de données vide et le rôle.

Inspectez la base de données directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données (`docmost`) et de l'utilisateur (`docmost`) figurent dans
les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée (`scripts/Dockerfile`) enrobe `docmost/docmost:<version>` avec un
léger script de démarrage (`scripts/entrypoint.js`) qui s'exécute avant Docmost :

- **ARG de build spécifique à l'application.** Le tag de l'image de base est défini via un ARG
  de build `DOCMOST_VERSION` — un nom distinct que le socle n'injecte **pas** — afin que l'injection générique
  `APP_VERSION = "latest"` ne puisse pas écraser le tag voulu. `Docmost_Common`
  mappe `application_version → DOCMOST_VERSION` (avec `"latest"` mappant vers la version testée, 0.98.2).
- **Écrit en Node.** Depuis la version 0.98, l'image officielle n'a plus de shell, de sorte que le build
  de l'image ne comporte aucune ligne `RUN` et le script de démarrage est en JavaScript.
- **Crée le premier administrateur.** Sur un nouveau site, il démarre Docmost sur `127.0.0.1`, crée
  `admin@example.com` avec le mot de passe généré, et seulement ensuite ouvre le site. S'il ne peut pas déterminer
  si un espace de travail existe, le conteneur s'arrête.
- **Assemble `DATABASE_URL`.** La plateforme injecte les différents éléments
  (`DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_IP`, `DB_NAME`, `DB_PORT`) mais pas une
  URL prête à l'emploi. Le point d'entrée bifurque selon `DB_HOST` :
  - **Cloud Run** (répertoire de sockets `/cloudsql/...`) — Le pilote `postgres.js` de Docmost
    dérive l'hôte uniquement à partir de l'autorité de l'URL et la découpe sur `:`, de sorte que
    le chemin du socket Cloud SQL (qui contient des deux-points) ne peut jamais apparaître dans l'URL.
    Le point d'entrée se connecte par conséquent à l'**IP privée Cloud SQL sur TCP** avec
    `sslmode=require` (Cloud SQL rejette le TCP en IP privée non chiffré).
  - **GKE** (sidecar Auth Proxy `127.0.0.1`) — bouclage en texte clair, `sslmode=disable`.
  - **IP privée directe** — `sslmode=require`.
- **Assemble `REDIS_URL`.** Utilise les valeurs `REDIS_URL`/`REDIS_HOST` injectées par le socle
  (avec un paramètre optionnel `REDIS_AUTH`), ou se replie sur l'IP du serveur NFS (`NFS_SERVER_IP`,
  où la plateforme héberge conjointement Redis) pour que Docmost puisse démarrer.
- **Définit `APP_URL`.** Le socle injecte l'URL de service publique prédite via
  `service_url_env_var_name = "APP_URL"` ; le point d'entrée se replie également sur `CLOUDRUN_SERVICE_URL` / `GKE_SERVICE_URL`
  injectés par la plateforme. Docmost construit les liens absolus et son point de terminaison
  WebSocket de collaboration à partir de `APP_URL`.
- **Attend la base de données**, s'assure que `/app/data/storage` existe (le point de montage NFS),
  puis démarre Docmost.

Remarque : `PORT` n'est intentionnellement **pas** défini ici — il s'agit d'un nom de variable d'environnement
réservé de Cloud Run que la plateforme injecte pour correspondre à `container_port = 3000`, et le point d'entrée
de Docmost lit `${PORT:-3000}`.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Docmost_Common` établit l'environnement de base de Docmost afin que l'application
démarre correctement lors du premier lancement :

- **`NODE_ENV = "production"`.**
- **`STORAGE_DRIVER = "local"`** — les pièces jointes sont écrites sur le système de fichiers local
  à l'emplacement `/app/data/storage`, que les wrappers adossent au volume **NFS** afin que
  les téléversements persistent après les redémarrages et soient partagés entre les instances.
- **`FILE_UPLOAD_SIZE_LIMIT = "50mb"`.**
- **`APP_URL`** — injecté en tant URL de service publique prédite (voir le point d'entrée,
  §4). Docmost en dérive les liens absolus et le point de terminaison de collaboration en temps réel.
- **`DATABASE_URL` / `REDIS_URL` / `APP_SECRET`** sont assemblés au moment de l'exécution ou injectés
  sous forme de secret — ils ne sont délibérément **pas** définis ici comme de simples variables d'environnement en clair.

Valeurs par défaut du conteneur : `container_port = 3000`, aucune extension PostgreSQL n'est installée
(`enable_postgres_extensions = false` ; les migrations de Docmost créent tout ce dont elles ont besoin).

---

## 6. Redis (requis) {#6-redis-required}

Contrairement aux wikis centrés sur les fichiers qui conservent tout dans Postgres, Docmost utilise **Redis** pour
la coordination de l'édition collaborative en temps réel et les files d'attente de jobs d'arrière-plan. Redis est
par conséquent **activé par défaut** dans les deux variantes de plateforme (`enable_redis = true`).
Lorsque `redis_host` est laissé vide, la plateforme héberge conjointement Redis sur la machine virtuelle du serveur NFS et
injecte son IP ; le point d'entrée assemble `REDIS_URL` à partir des valeurs injectées. Consultez
les guides de plateforme pour savoir comment pointer Docmost vers un Redis externe/géré à la place.

---

## 7. Stockage de fichiers {#7-file-storage}

Le pilote de stockage local de Docmost écrit les pièces jointes téléversées sous `/app/data/storage`
(l'élément `VOLUME` déclaré de l'image). Les wrappers montent le partage **NFS** à cet endroit
précis (`nfs_mount_path = "/app/data/storage"`, `enable_nfs = true` par défaut) de sorte que
les pièces jointes persistent lors des redémarrages et soient visibles par chaque instance.

`Docmost_Common` déclare en outre un bucket de données **Cloud Storage** (suffixe `storage`)
que le socle provisionne et auquel il accorde l'accès au compte de service de la charge de travail.
Avec le pilote par défaut `local`, les pièces jointes résident sur NFS plutôt que dans ce bucket ;
le bucket reste disponible si vous basculez Docmost vers un pilote de stockage d'objets.

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

## 8. Comportement des sondes de santé {#8-health-probe-behaviour}

Les sondes de démarrage et de vivacité par défaut ciblent **`/api/health`** — le point de terminaison de
santé public et non authentifié de Docmost qui renvoie un code HTTP 200 une fois que le serveur est opérationnel.
La sonde de démarrage autorise un délai initial de 60 secondes ainsi qu'une fenêtre de nouvelle tentative
(période de 10s, seuil d'échec de 6) pour couvrir les migrations automatiques du premier démarrage ; la sonde de
vivacité utilise un délai initial de 60 secondes, une période de 30 secondes et un seuil d'échec de 3.

---

Pour la configuration spécifique à Docmost et orientée utilisateur (variables par groupe, sorties et
façon d'explorer chaque service depuis la Console et la CLI), consultez les guides de plateforme :
**[Docmost_GKE](Docmost_GKE.md)** et **[Docmost_CloudRun](Docmost_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Docmost sur Google Cloud Run](Docmost_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Docmost sur GKE Autopilot](Docmost_GKE.md) — cette configuration déployée sur GKE.
