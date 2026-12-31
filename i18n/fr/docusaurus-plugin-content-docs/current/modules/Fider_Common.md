---
title: "Fider Common — Configuration d'application partagée"
description: "Référence de configuration partagée pour le module Fider — paramètres de la couche application utilisés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Fider_Common.md @ 2ea88681 sha256:87c4e0d2fccc -->

# Fider Common — Configuration d'application partagée {#fider-common--shared-application-configuration}

`Fider_Common` est la **couche application partagée** pour Fider. Elle n'est pas déployée seule ; elle fournit plutôt la configuration spécifique à Fider sur laquelle s'appuient à la fois [Fider_GKE](Fider_GKE.md) et [Fider_CloudRun](Fider_CloudRun.md), afin que les deux variantes de plateforme se comportent de manière identique là où c'est nécessaire. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'interface de déploiement —, mais comprendre ce qu'elle fournit explique les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Fider (https://fider.io) est un tableau de bord léger de retours d'utilisateurs et de votes de fonctionnalités en Go, sous forme de binaire unique adossé à PostgreSQL : les clients publient des idées, votent et commentent, et vous priorisez selon la demande. Un seul conteneur dessert l'ensemble de l'application — il n'y a **pas de worker séparé** ; la file d'attente des e-mails et les jobs de nettoyage planifiés s'exécutent dans le même processus — et il exécute ses migrations de schéma au démarrage. Le job `fider-first-admin` crée le site et son administrateur avant que le site ne soit public, afin qu'un premier visiteur ne puisse pas s'approprier le site.

Pour l'infrastructure qui provisionne et exécute réellement Fider, consultez les guides de plateforme ([Fider_GKE](Fider_GKE.md), [Fider_CloudRun](Fider_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par Fider_Common | Où cela apparaît |
|---|---|---|
| Secret cryptographique | Génère un secret `JWT_SECRET` stable de 64 caractères et le stocke dans **Secret Manager** | Injecté automatiquement en tant qu'`JWT_SECRET` ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Construit un wrapper léger `FROM getfider/fider` avec un point d'entrée cloud personnalisé via Cloud Build (Kaniko) ; effectue une mise en miroir dans Artifact Registry | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for PostgreSQL 15** (`POSTGRES_15`) comme unique moteur pris en charge | §Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job de premier déploiement (`db-init`) qui crée le rôle, la base de données, les privilèges et attribue la propriété du schéma `public` | Sortie `initialization_jobs` |
| Administrateur | Définit le job `fider-first-admin` : sur un site qui ne comporte aucun utilisateur, il crée le site et l'administrateur, et génère un premier lien de connexion valide. Le lien est stocké dans **Secret Manager** | Sorties `initialization_jobs` et `admin_sign_in_link_secret` |
| Migrations de schéma | Exécutées par le point d'entrée (`./fider migrate`) à chaque démarrage du conteneur — pas de job de migration séparé | Comportement de l'application dans les guides de plateforme |
| Stockage objet | Déclare un bucket **Cloud Storage** (suffixe `storage`) | Sortie `storage_buckets` |
| Paramètres principaux | Compose `DATABASE_URL` à l'exécution, dérive `BASE_URL`, définit `PORT = 3000` et fournit des espaces réservés pour les e-mails | Comportement de l'application dans les guides de plateforme |
| Tests de santé | Fournit les sondes de démarrage / de vivacité / de disponibilité (readiness) par défaut ciblant `/_health` | §Observability dans les guides de plateforme |

---

## 2. Secret cryptographique dans Secret Manager {#2-cryptographic-secret-in-secret-manager}

Un secret est généré automatiquement et stocké dans Secret Manager — il n'est jamais défini en texte clair et **ne doit jamais être modifié après le premier déploiement** :

- **`JWT_SECRET`** — une chaîne aléatoire de 64 caractères (`secret-<prefix>-<app>-jwt-secret`).
  Fider signe tous les jetons d'authentification et de session avec ce secret (y compris les liens magiques de connexion qu'il envoie par e-mail). S'il changeait à chaque déploiement, toutes les sessions actives et tous les liens de connexion en attente seraient invalidés. La valeur est donc générée une seule fois et épinglée dans Secret Manager (reprenant le modèle du secret `SECRET_KEY_BASE` de Chatwoot). Il survit aux redémarrages et aux nouveaux déploiements.

Récupérez le secret après le déploiement :

```bash
# List the JWT secret for this deployment (name includes the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~jwt-secret"

# Read the secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`).
Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

### Le premier lien de connexion de l'administrateur {#the-administrators-first-sign-in-link}

Un deuxième secret, `secret-<prefix>-<app>-admin-sign-in-link`, contient le premier lien de connexion de l'administrateur. Les variantes de plateforme indiquent son nom dans la sortie `admin_sign_in_link_secret`.

Fider permet au premier visiteur d'un nouveau site de le nommer et d'en devenir l'administrateur, sans utiliser de mot de passe : les utilisateurs se connectent via un lien envoyé par e-mail. Le job `fider-first-admin` s'exécute pendant le déploiement, avant que le site ne soit public :

- **Nouveau site.** Le job crée le site, nommé d'après le nom d'affichage, et l'administrateur avec l'adresse indiquée dans `admin_email`. La page d'inscription publique (`/signup`) est fermée : elle redirige vers la page d'accueil.
- **Site contenant déjà des utilisateurs.** Rien n'est modifié.
- **Site issu d'une ancienne version du module avec une inscription inachevée** (le site a un nom mais aucun utilisateur). L'inscription inachevée est supprimée et l'administrateur est créé.

Le job rend ensuite un lien de connexion valide pour l'administrateur. Lisez le secret et ouvrez l'adresse du site suivie du chemin qu'il contient (`/signin/verify?k=…`) :

```bash
gcloud secrets versions access latest --secret=<admin_sign_in_link_secret> --project "$PROJECT"
```

Le lien fonctionne une seule fois (Fider l'accepte à nouveau pendant cinq minutes après la première utilisation). S'il n'est pas utilisé, il expire au bout de sept jours. Pour obtenir un nouveau lien valide, réexécutez le job `fider-first-admin` : cela rend le même lien valide pour sept jours supplémentaires. Sur Cloud Run :

```bash
gcloud run jobs execute <service-name>-fider-first-admin --region "$REGION" --project "$PROJECT" --wait
```

Toutes les connexions ultérieures nécessitent un serveur de messagerie opérationnel, car Fider envoie les liens de connexion par e-mail. Configurez les paramètres SMTP avant d'utiliser le site en production.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

Fider requiert **PostgreSQL 15** ; le moteur est figé (`POSTGRES_15`) et MySQL ou d'autres moteurs ne sont pas pris en charge. Pendant le déploiement, un job unique (`db-init`) s'exécute en utilisant `postgres:15-alpine` et de manière idempotente :

1. Résout l'hôte de la base de données — un répertoire de sockets Unix Cloud SQL Auth Proxy (Cloud Run), `127.0.0.1` (le conteneur d'accompagnement Auth Proxy GKE), ou une IP privée,
2. Attend que PostgreSQL soit joignable,
3. Crée (ou reconfigure) le rôle `fider` avec `LOGIN CREATEDB` et le mot de passe généré,
4. Crée la base de données `fider` si elle n'existe pas (propriété de `postgres`, étant donné que la connexion Cloud SQL `postgres` ne peut pas s'approprier `SET ROLE` les rôles applicatifs),
5. Accorde tous les privilèges sur la base de données et le schéma `public`, et réattribue la propriété de `public` au rôle `fider` — requis car PostgreSQL 15 n'accorde plus `CREATE` sur `public` par défaut et Fider exécute ses propres migrations en tant que rôle applicatif,
6. Signale au Cloud SQL Auth Proxy de s'arrêter proprement afin que le pod du job GKE puisse se terminer.

Le job peut être relancé en toute sécurité. Il n'y a **pas de job de migration séparé** — Fider applique ses propres migrations de schéma au démarrage (voir la section §5). Un second job, `fider-first-admin`, s'exécute après `db-init` et crée l'administrateur (voir la section §2). Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Le nom de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties du déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée est un **wrapper léger** construit `FROM getfider/fider:<FIDER_VERSION>` via Cloud Build (Kaniko) et mis en miroir dans Artifact Registry. `getfider/fider` est une image Debian (sans `python3`), de sorte que le point d'entrée est un shell POSIX pur et gère lui-même l'encodage des URL. Un point d'entrée cloud (`cloud-entrypoint.sh`) s'exécute avant le binaire amont `./fider` :

- **Compose `DATABASE_URL`** — Fider (Go / `lib/pq`) lit une seule variable `DATABASE_URL`, et le mot de passe de la base de données est une valeur Secret Manager évaluée à l'exécution qui ne peut pas être interpolée dans une URL au moment du plan. Le point d'entrée s'oriente selon la variable `DB_HOST` injectée pour construire le DSN correct :
  - un `/…` **répertoire de sockets** (Cloud Run) → format de socket libpq `postgres://u:p@/db?host=<socketdir>&sslmode=disable`,
  - `127.0.0.1` / `localhost` (**boucle locale GKE Auth Proxy**) → TCP standard, `sslmode=disable`,
  - sinon une **IP privée** → TCP avec `sslmode=require` (Cloud SQL rejette le TCP en IP privée non chiffré).
- **Dérive `BASE_URL`** — à partir de `CLOUDRUN_SERVICE_URL` / `GKE_SERVICE_URL` ; les opérateurs peuvent remplacer cette valeur pour un domaine personnalisé.
- **Exécute les migrations** — la commande par défaut en amont est `./fider migrate && ./fider` ; ce Dockerfile remplace `CMD` par simplement `./fider`, de sorte que le point d'entrée exécute `./fider migrate` explicitement avant de passer la main (le serveur de Fider ne crée **pas** son schéma au démarrage et planterait sinon en raison d'une table `blobs` manquante). Cette étape est idempotente — Fider garde la trace des migrations appliquées.
- **Définit `PORT = 3000`** — Cloud Run injecte automatiquement `PORT` ; ce n'est pas le cas de GKE, le point d'entrée définit donc une valeur par défaut de 3000 (ce qui correspond à `container_port`).
- **Désactive l'envoi d'e-mails sortants pour la démo** — `EMAIL_NOEMAIL = true`, aucun e-mail n'est donc envoyé tant que de vrais paramètres SMTP ne sont pas fournis.
- **Refuse de démarrer un site qui n'a pas d'utilisateur** — le premier visiteur pourrait s'approprier un tel site. Le job `fider-first-admin` exécute la même image avec `FIDER_FIRST_ADMIN = 1` ; dans ce mode, le point d'entrée crée l'administrateur et s'arrête.
- **Exécute `./fider`** en tant que PID 1.

Le point d'entrée et le Dockerfile étant intégrés dans l'image, toute modification de ceux-ci nécessite une reconstruction de l'image ; le script du job `db-init.sh` est monté au moment de l'apply et prend effet sans nécessiter de reconstruction.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`Fider_Common` établit l'environnement Fider de base afin que l'application démarre correctement au premier lancement :

- **Port** — `container_port = 3000` ; le point d'entrée exporte `PORT = 3000` sur GKE.
- **Pas de Redis** — Fider n'a pas besoin de Redis (variable `VALKEY_URL` vide), aucun `REDIS_URL` n'est donc injecté et `enable_redis` prend la valeur par défaut `false`.
- **Espaces réservés pour les e-mails** — Fider n'a pas de véritable mode "sans e-mail" : sans Mailgun ni SES configurés, son analyseur de variables d'environnement définit le type d'e-mail par défaut à `smtp` et exige impérativement `EMAIL_SMTP_HOST` + `EMAIL_SMTP_PORT` (ainsi que `EMAIL_NOREPLY`) au démarrage, sous peine de déclencher une erreur critique (`exit(2)`). Les valeurs fictives (`EMAIL_NOREPLY = noreply@fider.local`, `EMAIL_SMTP_HOST = localhost`, `EMAIL_SMTP_PORT = 25`) permettent à la démo de démarrer ; elles ne sont sollicitées que lorsqu'un e-mail est réellement envoyé. Les opérateurs configurent un vrai serveur SMTP via `environment_variables` pour activer les e-mails sortants. Fider envoie chaque lien de connexion par e-mail, le site nécessite donc un vrai SMTP avant que les utilisateurs ne puissent se connecter.
- **Migrations de schéma au démarrage** — exécutées par le point d'entrée (`./fider migrate`), de manière idempotente.
- **Administrateur** — le job `fider-first-admin` crée le site et son administrateur (voir la section §2) ; la page d'inscription publique est fermée et il n'y a pas d'identifiants par défaut.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

Les sondes de démarrage, de vivacité et de disponibilité (readiness) par défaut ciblent **`/_health`** — un point de terminaison non authentifié qui renvoie `200` une fois que Fider est opérationnel. Une fenêtre de démarrage généreuse permet d'absorber les migrations qui s'exécutent au premier lancement.

- **Sonde de démarrage (startup probe)** — HTTP `/_health`, délai initial de 30 secondes, période de 15 secondes, 30 échecs autorisés (~7,5 minutes de marge pour les migrations du premier démarrage).
- **Sonde de vivacité (liveness probe)** — HTTP `/_health`, période de 30 secondes.
- **Sonde de disponibilité (readiness probe)** — HTTP `/_health`, période de 10 secondes.

La variable `container_port` et le port de la sonde doivent tous deux être définis sur **3000** — sur GKE, la variable `PORT` n'est pas injectée automatiquement, de sorte qu'un port non concordant fait pointer les sondes vers un port inactif et le pod ne devient jamais Ready, même si l'application est saine.

---

## 7. Stockage objet {#7-object-storage}

Un unique bucket **Cloud Storage** (suffixe de nom `storage`, classe `STANDARD`, prévention de l'accès public activée) est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Listez-le avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

Notez que les variantes de plateforme définissent en outre par défaut `enable_nfs = true` pour fournir un montage Cloud Filestore pour le stockage des pièces jointes de Fider — consultez les guides de plateforme.

---

Pour la configuration spécifique à Fider et orientée utilisateur (variables par groupe, sorties et méthodes pour explorer chaque service depuis la Console et la CLI), consultez les guides de plateforme : **[Fider_GKE](Fider_GKE.md)** et **[Fider_CloudRun](Fider_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Fider sur Google Cloud Run](Fider_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Fider sur GKE Autopilot](Fider_GKE.md) — cette configuration déployée sur GKE.
