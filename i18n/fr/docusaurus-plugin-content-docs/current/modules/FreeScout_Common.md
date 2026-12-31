---
title: "FreeScout Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module FreeScout — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/FreeScout_Common.md @ 2ea88681 sha256:72ff56e00d48 -->

# FreeScout Common — Configuration partagée de l'application {#freescout-common--shared-application-configuration}

`FreeScout_Common` est la **couche application partagée** pour FreeScout. Elle n'est pas déployée seule ; à la place, elle fournit la configuration spécifique à FreeScout sur laquelle s'appuient [FreeScout_GKE](FreeScout_GKE.md) et [FreeScout_CloudRun](FreeScout_CloudRun.md), afin que les deux variantes de la plateforme se comportent de manière identique là où c'est important. Les utilisateurs finaux ne configurent jamais directement cette couche — elle n'a pas ses propres entrées d'interface de déploiement —, mais comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

FreeScout est une plateforme de **centre de support (help desk) et de boîte aux lettres partagée** gratuite et auto-hébergée, construite sur Laravel (PHP). Elle transforme une ou plusieurs boîtes mail partagées en une file d'attente de tickets collaborative comprenant des conversations, des notes, des libellés (tags), des réponses enregistrées, un profil client, une API REST et un système de modules/plugins.

Pour l'infrastructure qui provisionne et exécute réellement FreeScout, consultez les guides de plateforme ([FreeScout_GKE](FreeScout_GKE.md), [FreeScout_CloudRun](FreeScout_CloudRun.md)) et les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Zone | Fourni par FreeScout_Common | Où cela apparaît |
|---|---|---|
| Secret cryptographique | Génère la clé Laravel `APP_KEY` (`base64:` + 32 octets aléatoires) et la stocke dans **Secret Manager** | Injecté automatiquement comme variable d'environnement du conteneur `APP_KEY` ; récupérable via Secret Manager (voir ci-dessous) |
| Mot de passe admin de premier démarrage | Génère un identifiant `ADMIN_PASS` alphanumérique de 24 caractères et le stocke dans **Secret Manager** | Injecté comme variable d'environnement du conteneur `ADMIN_PASS` ; initialise le premier administrateur au premier démarrage |
| Image de conteneur | Construit une **image personnalisée légère** `FROM nfrastack/freescout` (tag de base `2.2.30-php8.5` si `application_version = latest`) avec un point d'entrée cloud ; construite via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL pour MySQL 8.0** (`MYSQL_8_0`) comme moteur | § Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job de premier déploiement (`db-init`) qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Stockage objet | Déclare un bucket de téléversements **Cloud Storage** (suffixe de nom `freescout-uploads`, c'est-à-dire `gcs-freescout<tenant-prefix>-freescout-uploads`) | Sortie `storage_buckets` |
| Paramètres principaux | Définit l'environnement FreeScout de base : pilote MySQL, port de la base, identité de l'admin initial, `APP_URL`, limites PHP | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit la sonde de démarrage par défaut (HTTP `GET /login` sur Cloud Run, TCP sur GKE) et la sonde de vivacité HTTP `GET /` | § Observabilité dans les guides de plateforme |

---

## 2. Secrets cryptographiques dans Secret Manager {#2-cryptographic-secrets-in-secret-manager}

Deux secrets sont générés automatiquement et stockés dans Secret Manager — ils ne sont jamais définis en texte clair et sont nommés `secret-<resource-prefix>-<app>-app-key` et `secret-<resource-prefix>-<app>-admin-password` :

- **`APP_KEY`** — la clé d'application Laravel, stockée sous la forme `base64:` suivie de l'encodage base64 de 32 octets aléatoires (exactement ce qu'attend le chiffrement AES-256-CBC de Laravel). FreeScout l'utilise pour chiffrer les données de session/cookie ainsi que toutes les colonnes de base de données chiffrées (par exemple, les identifiants de boîte mail et les jetons OAuth stockés). **La faire pivoter après le premier démarrage invalide définitivement toutes les données précédemment chiffrées** — traitez-la comme immuable.
- **`ADMIN_PASS`** — un mot de passe alphanumérique de 24 caractères, initialisé dans le compte du premier administrateur (`ADMIN_EMAIL`) par le conteneur au premier démarrage. De conception alphanumérique pour éviter les problèmes de guillemets de shell/URL lors de l'initialisation du conteneur. Après votre première connexion, vous devez le modifier dans l'interface de FreeScout.

Récupérez les secrets après le déploiement :

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~app-key OR name~admin-password"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

Le mot de passe de la base de données est généré et géré séparément par le socle ; le nom de son secret est indiqué dans les sorties de déploiement de la plateforme (`database_password_secret`).
Consultez [App_Common](App_Common.md) pour le modèle de secret partagé et de Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

FreeScout nécessite **MySQL** ; le moteur est fixé à `MYSQL_8_0` et PostgreSQL ou d'autres moteurs ne sont pas pris en charge. Lors du premier déploiement, un job unique (`db-init`) s'exécute en utilisant `mysql:8.0-debian` et de manière idempotente :

1. Privilégie le socket Unix Cloud SQL Auth Proxy sous `/cloudsql` lorsqu'il est monté, et bascule sinon sur une connexion TCP utilisant l'IP privée injectée (`DB_IP`),
2. Attend que MySQL soit joignable sur le port 3306,
3. Crée (ou met à jour) l'utilisateur de l'application avec le mot de passe généré (`CREATE USER IF NOT EXISTS` / `ALTER USER`),
4. Crée la base de données de l'application (`CREATE DATABASE IF NOT EXISTS`),
5. Accorde tous les privilèges sur cette base de données à l'utilisateur de l'application,
6. Vérifie que l'utilisateur de l'application peut réellement se connecter (détectant rapidement les problèmes de mot de passe/privilèges et préchauffant le cache d'authentification MySQL 8 `caching_sha2_password`),
7. Signale au sidecar Cloud SQL Auth Proxy de s'arrêter proprement (via `quitquitquit`) afin que le job se termine correctement.

Il n'y a **pas de job de migration séparé** : l'image FreeScout d'nfrastack exécute `php artisan migrate --force` automatiquement au démarrage du conteneur, de sorte que le schéma est créé et mis à jour au premier démarrage une fois que `db-init` a provisionné la base de données et l'utilisateur. Le job peut être relancé sans risque. Inspectez directement la base de données avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Le nom de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

L'image personnalisée est un wrapper léger `FROM nfrastack/freescout:<tag>` (l'image nfrastack regroupe nginx + php-fpm et un init s6 qui écoute sur le **port 80**). Le tag de base est contrôlé par un ARG de build spécifique à l'application `FREESCOUT_VERSION` — délibérément **pas** le générique `APP_VERSION`, car le socle injecte `APP_VERSION` et l'écraserait par `latest` ; `FreeScout_Common` associe `application_version = "latest"` au tag épinglé et validé `2.2.30-php8.5` avant de le transmettre comme `FREESCOUT_VERSION`.

Le wrapper intègre un point d'entrée cloud (`entrypoint.sh`) qui s'exécute avant l'image amont `/init` :

- **Associe les variables d'environnement de base de données du socle aux noms nfrastack.** Le module Application définit `db_user_env_var_name = DB_USERNAME`, `db_password_env_var_name =
  DB_PASSWORD` et `db_name_env_var_name = DB_DATABASE` (les noms natifs de Laravel), de sorte que le socle injecte `DB_USERNAME`/`DB_PASSWORD`/`DB_DATABASE` avec les bonnes valeurs délimitées par tenant. Le point d'entrée les associe à `DB_USER`/`DB_PASS`/`DB_NAME` que lit l'initialiseur amont, et définit `DB_HOST`/`DB_PORT`.
- **Résout un hôte TCP réel sur Cloud Run.** Si `DB_HOST` arrive sous la forme d'un répertoire de sockets Cloud SQL (`/cloudsql/<proj:region:inst>`), il bascule sur l'IP privée injectée `DB_IP`, car la connexion PDO MySQL de FreeScout nécessite un hôte TCP. Sur GKE, `DB_HOST` est déjà `127.0.0.1` (le sidecar Auth Proxy).
- **Définit l'URL publique.** Il exporte `APP_URL` à partir de `CLOUDRUN_SERVICE_URL` (Cloud Run) ou `GKE_SERVICE_URL` (GKE) sauf si déjà défini, afin que FreeScout construise des liens absolus corrects et que la connexion/le tableau de bord s'affiche sur `GET /`.
- **Passe le relais à l'élément amont `/init`**, qui exécute les migrations et initialise l'administrateur.

L'image est construite via Cloud Build lors du premier déploiement (et à chaque modification du hash de contenu du build). Les modifications apportées à `entrypoint.sh` ou à `Dockerfile` sont intégrées (inlined) dans l'image et nécessitent une reconstruction ; `db-init.sh` est monté dans le job et prend effet lors du apply suivant sans nécessiter de reconstruction.

---

## 5. Paramètres principaux de l'application {#5-core-application-settings}

`FreeScout_Common` établit l'environnement FreeScout de base afin que l'application démarre correctement au premier démarrage :

- **Pilote de base de données** — `DB_CONNECTION = "mysql"`, `DB_PORT = "3306"`.
- **Administrateur de premier démarrage** — `ADMIN_EMAIL` (par défaut `admin@example.com`, la convention RAD), `ADMIN_FIRST_NAME = "RAD"`, `ADMIN_LAST_NAME = "Admin"` et le secret `ADMIN_PASS`. L'initialiseur amont crée ce compte au premier démarrage.
- **URL publique** — `APP_URL` sont définis sur l'URL de service prédite lorsqu'elle est connue ; le point d'entrée les corrige au moment de l'exécution à partir de l'URL de service réelle.
- **Journalisation (Logging)** — `CONTAINER_LOG_LEVEL = "NOTICE"`.
- **Limites PHP** — `php_memory_limit` (`512M`), `upload_max_filesize` (`64M`) et `post_max_size` (`64M`) ajustent PHP pour le téléversement de pièces jointes.
- **Redis (optionnel)** — désactivé par défaut. Lorsqu'il est activé, `REDIS_HOST`/`REDIS_PORT` sont injectés (en se repliant sur l'IP de la machine virtuelle du serveur NFS lorsque `redis_host` est vide).

Ajustements spécifiques à la plateforme gérés ici :

- **Cloud Run** se connecte à MySQL sur l'IP privée (TCP) ; `enable_cloudsql_volume` prend par défaut la valeur `false` sur la variante Cloud Run.
- **GKE** remplace `DB_HOST = "127.0.0.1"` car le Cloud SQL Auth Proxy s'exécute comme un sidecar lié à la boucle locale (loopback), et conserve `enable_cloudsql_volume = true`.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

FreeScout sert sa page de connexion et son tableau de bord sur `GET /` (HTTP 200) une fois démarré ; il n'y a **pas de point de terminaison de santé JSON dédié**. Les sondes par défaut reflètent ce comportement :

- **Sonde de démarrage (Startup probe)** — HTTP `GET /login` sur Cloud Run, TCP sur GKE, avec un délai initial de 30 secondes et une généreuse fenêtre de 20 échecs (période de 15 s), s'adaptant aux migrations de premier démarrage que l'initialiseur amont exécute avant que le serveur web ne soit totalement prêt.
- **Sonde de vivacité (Liveness probe)** — HTTP `GET /` avec un délai initial de 300 secondes, un délai d'attente (timeout) de 60 secondes et un seuil de 3 échecs, afin que le conteneur ne soit pas redémarré alors qu'il est encore en train de migrer lors du premier démarrage.

---

## 7. Stockage objet {#7-object-storage}

Un bucket de téléversements **Cloud Storage** dédié (déclaré avec `name_suffix =
"freescout-uploads"`) est déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service de la charge de travail. Notez que le stockage durable principal de FreeScout pour les pièces jointes et les fichiers d'exécution est le **volume NFS** monté sur `/var/lib/freescout` (activé par défaut). Listez le bucket avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à FreeScout et orientée utilisateur (variables par groupe, sorties et méthode d'exploration de chaque service depuis la console et la CLI), consultez les guides de plateforme : **[FreeScout_GKE](FreeScout_GKE.md)** et **[FreeScout_CloudRun](FreeScout_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [FreeScout sur Google Cloud Run](FreeScout_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [FreeScout sur GKE Autopilot](FreeScout_GKE.md) — cette configuration déployée sur GKE.
