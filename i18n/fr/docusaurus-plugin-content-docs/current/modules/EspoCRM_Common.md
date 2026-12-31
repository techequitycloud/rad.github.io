---
title: "EspoCRM Common — Configuration partagée de l'application"
description: "Référence de configuration partagée pour le module EspoCRM — paramètres au niveau de l'application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/EspoCRM_Common.md @ 2ea88681 sha256:6a85b83f3803 -->

# EspoCRM Common — Configuration partagée de l'application {#espocrm-common--shared-application-configuration}

`EspoCRM_Common` est la **couche d'application partagée** pour EspoCRM. Elle n'est pas déployée
de manière autonome ; elle fournit plutôt la configuration spécifique à EspoCRM sur laquelle s'appuient
à la fois [EspoCRM_GKE](EspoCRM_GKE.md) et [EspoCRM_CloudRun](EspoCRM_CloudRun.md),
afin que les deux variantes de plateforme se comportent de manière identique là où cela compte. Les utilisateurs finaux ne
configurent jamais directement cette couche (elle ne possède pas ses propres entrées d'UI de déploiement), mais
comprendre ce qu'elle fournit permet d'expliquer les valeurs par défaut que vous voyez dans la documentation de la plateforme.

Pour l'infrastructure qui provisionne et exécute réellement EspoCRM, consultez les guides de plateforme
([EspoCRM_GKE](EspoCRM_GKE.md), [EspoCRM_CloudRun](EspoCRM_CloudRun.md)) et
les guides de socle ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. Ce que fournit cette couche {#1-what-this-layer-provides}

| Domaine | Fourni par EspoCRM_Common | Où cela apparaît |
|---|---|---|
| Secret administrateur au premier démarrage | Génère un `ESPOCRM_ADMIN_PASSWORD` de 24 caractères et le stocke dans **Secret Manager** | Injecté automatiquement en tant que variable d'environnement secrète ; récupérable via Secret Manager (voir ci-dessous) |
| Image de conteneur | Build personnalisé léger **FROM `espocrm/espocrm`** (Apache) enveloppé avec `cloud-entrypoint.sh` ; buildé via Cloud Build | Sortie `container_image` du déploiement de la plateforme |
| Moteur de base de données | Fixe **Cloud SQL for MySQL 8.0** (`database_type = "MYSQL_8_0"`) comme moteur | §Database dans les guides de plateforme |
| Bootstrap de la base de données | Définit le job de premier déploiement (`db-init`) qui crée la base de données, l'utilisateur et les privilèges | Sortie `initialization_jobs` |
| Stockage objets | Déclare le compartiment de données **Cloud Storage** (suffixe de nom `espocrm-data`, c'est-à-dire `gcs-espocrm<tenant-prefix>-espocrm-data`) | Sortie `storage_buckets` |
| Paramètres de base | Définit l'environnement de référence d'EspoCRM : plateforme de BD, nom d'utilisateur admin, URL du site, port `80`, variables Redis optionnelles (inutilisées) | Comportement de l'application dans les guides de plateforme |
| Contrôles de santé | Fournit les sondes de démarrage (TCP `/`) et de vivacité (HTTP `/`) par défaut | §Observability dans les guides de plateforme |

---

## 2. Le secret du mot de passe administrateur dans Secret Manager {#2-the-admin-password-secret-in-secret-manager}

Un secret est généré automatiquement et stocké dans Secret Manager :

- **`ESPOCRM_ADMIN_PASSWORD`** — un mot de passe aléatoire de 24 caractères (`special = false` pour
  qu'il soit sûr pour l'interpolation dans un shell et en CLI à l'intérieur du point d'entrée). L'élément amont
  `docker-entrypoint.sh` le lit lors de la **première installation** pour définir le mot de passe de
  l'utilisateur `admin` (`ESPOCRM_ADMIN_USERNAME`, par défaut `admin`). Il est généré une seule fois et
  écrit dans Secret Manager afin d'être stable lors des redémarrages de conteneurs et de ne jamais apparaître
  en texte clair dans l'état Terraform. Le secret est nommé
  `secret-<resource_prefix>-espocrm-admin-password`.

Récupérez la connexion administrateur après le déploiement :

```bash
# Locate the secret (name includes the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~espocrm-admin-password"

# Read the admin password (username defaults to "admin"):
gcloud secrets versions access latest \
  --secret="secret-<resource_prefix>-espocrm-admin-password" --project "$PROJECT"
```

Le **mot de passe de la base de données** est généré et géré séparément par le socle ; son
nom de secret est indiqué dans les sorties du déploiement de la plateforme (`database_password_secret`).
Consultez [App_Common](App_Common.md) pour le secret partagé et le modèle Workload Identity.

---

## 3. Moteur de base de données et bootstrap {#3-database-engine-and-bootstrap}

EspoCRM requiert **MySQL** ; le moteur est figé à `MYSQL_8_0` et PostgreSQL ou d'autres
moteurs ne sont pas pris en charge. Lors du premier déploiement, un job unique (`db-init`) s'exécute en utilisant
`mysql:8.0-debian` et de manière idempotente :

1. Résout la connexion Cloud SQL — il privilégie le socket Unix Auth Proxy sous
   `/cloudsql` lorsqu'il est présent, sinon il se replie sur un hôte TCP IP privée (`DB_IP`),
2. Attend que le port MySQL `3306` soit accessible,
3. Crée (ou met à jour) l'utilisateur de l'application cloisonné pour le tenant avec le mot de passe généré
   (`CREATE USER IF NOT EXISTS … / ALTER USER …`),
4. Crée la base de données de l'application (`CREATE DATABASE IF NOT EXISTS`),
5. Accorde tous les privilèges sur cette base de données à l'utilisateur de l'application,
6. Vérifie que l'utilisateur de l'application peut se connecter (ce qui préchauffe également le cache d'authentification
   côté serveur de MySQL 8 `caching_sha2_password` afin que les connexions PHP ultérieures utilisent le chemin rapide),
7. Signale au sidecar Cloud SQL Auth Proxy de s'arrêter proprement (POST
   `/quitquitquit`).

Le job s'exécute lors du apply (`execute_on_apply = true`), possède `max_retries = 3` et peut être réexécuté
en toute sécurité. **Il n'y a pas de job de migration séparé** — l'élément amont EspoCRM `docker-entrypoint.sh`
exécute l'action d'installation/migration automatiquement au démarrage du conteneur, de sorte que le schéma est
créé au premier démarrage une fois que `db-init` a provisionné la base de données et l'utilisateur. Inspectez la
base de données directement avec :

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

Les noms de l'instance, de la base de données et de l'utilisateur se trouvent dans les sorties de déploiement de la plateforme.

---

## 4. Image de conteneur et point d'entrée {#4-container-image-and-entrypoint}

EspoCRM est déployé en tant que **build personnalisé léger FROM `espocrm/espocrm`** (l'image officielle
variante Apache). Le Dockerfile reste `root` (l'image amont applique un chown de
`data`/`custom` à `www-data` au démarrage) et superpose `cloud-entrypoint.sh`, puis enchaîne
avec l'élément amont `docker-entrypoint.sh apache2-foreground`.

- **Argument de version spécifique à l'application.** Le tag de base est dérivé d'un
  argument de build `ESPOCRM_VERSION` spécifique à l'application — et **non** du tag générique `APP_VERSION` que le socle injecte
  et qui l'emporte lors de la fusion. `EspoCRM_Common` associe `application_version = "latest"` à un
  tag apache épinglé et connu comme fonctionnel (`10.1.8`) afin qu'un build ne échoue jamais sur un
  tag mobile ou absent.
- **Associe `DB_*` → `ESPOCRM_DATABASE_*`.** Le socle injecte
  `DB_HOST`, `DB_IP`, `DB_NAME`, `DB_USER`, `DB_PORT` (et `DB_PASSWORD` comme secret) cloisonnés pour le tenant.
  `cloud-entrypoint.sh` exporte les éléments natifs d'EspoCRM
  `ESPOCRM_DATABASE_HOST/PORT/NAME/USER/PASSWORD` et `ESPOCRM_DATABASE_PLATFORM = "Mysql"`. Étant donné que la connexion PDO MySQL d'EspoCRM a besoin
  d'un véritable hôte TCP, lorsque `DB_HOST` est un chemin de répertoire de socket (commençant par `/`), le
  point d'entrée se replie sur l'IP privée (`DB_IP`) pour une connexion TCP — Cloud SQL MySQL
  ne force pas le SSL sur l'IP privée en TCP, aucun câblage TLS supplémentaire n'est donc requis.
- **Résout `ESPOCRM_SITE_URL`.** EspoCRM construit des liens absolus et ses propres vérifications
  d'installateur à partir de `siteUrl`, il doit donc s'agir de l'hôte de service joignable, et non de `localhost`. Le
  point d'entrée privilégie une valeur explicite, puis les URL prédites par le socle
  (`APP_URL` → `CLOUDRUN_SERVICE_URL` → `GKE_SERVICE_URL`).
- **Transmet le relais au point d'entrée amont.** Après avoir exporté les variables `ESPOCRM_*`, il
  `exec "$@"`, laissant `docker-entrypoint.sh` installer ou migrer automatiquement l'application.

---

## 5. Paramètres de base de l'application {#5-core-application-settings}

`EspoCRM_Common` établit l'environnement EspoCRM de référence afin que l'application démarre
correctement au premier lancement :

- **Plateforme de base de données** — `ESPOCRM_DATABASE_PLATFORM = "Mysql"`.
- **Bootstrap administrateur** — `ESPOCRM_ADMIN_USERNAME` (par défaut `admin`) ainsi que le
  secret `ESPOCRM_ADMIN_PASSWORD` injecté ; l'installateur amont crée l'utilisateur `admin` avec
  ce mot de passe lors de la première installation.
- **URL du site** — `ESPOCRM_SITE_URL` est défini à partir de l'URL du service prédite lorsqu'elle est connue,
  sinon il est résolu dans le point d'entrée.
- **Port** — le conteneur écoute sur `80` (Apache) ; `container_port = 80`.
- **Cache d'objets (Redis)** — désactivé par défaut. Lorsque `enable_redis = true`, `REDIS_HOST`
  et `REDIS_PORT` sont injectés (en utilisant l'IP du serveur NFS pour `REDIS_HOST` lorsqu'aucun
  hôte explicite n'est fourni), mais EspoCRM ne les lit pas.
- **Paramétrage PHP** — `php_memory_limit` (`512M`), `upload_max_filesize` (`64M`) et
  `post_max_size` (`64M`) sont passés en tant que variables `ESPO_PHP_*` et lus par
  le fichier `zz-module-limits.ini` de l'image ; une modification redéploie le service sans reconstruire l'image.
- **Personnalisations persistantes** — l'amont nécessite que `data`, `custom` et `client/custom` persistent.
  L'image lie les deux derniers dans `data/customizations`, de sorte que le volume unique
  monté sur `data` contient les trois.
- **Adresses des visiteurs** — Apache récupère l'adresse du client à partir de `X-Forwarded-For`, mais uniquement lorsque
  la requête provient d'un proxy qui l'ajoute (les équilibreurs de charge de Google ; l'adresse link-local
  sur Cloud Run). Le verrouillage en cas d'échec de connexion d'EspoCRM s'applique alors à un visiteur unique, et un en-tête
  fabriqué ne permet pas de l'éviter. Derrière un équilibreur de charge GKE standard, l'adresse est celle du nœud.

---

## 6. Comportement des sondes de santé {#6-health-probe-behaviour}

EspoCRM sert sa **page de connexion sur le chemin racine non authentifié** (`GET /` → `200`), de sorte que
les sondes ciblent `/` :

- **Sonde de démarrage (startup)** — `TCP` sur le port `80` par défaut (`initial_delay_seconds = 30`,
  `period_seconds = 15`, `failure_threshold = 20`), ce qui donne au conteneur amplement le temps de
  terminer l'installation/migration du premier démarrage avant d'être considéré comme en échec.
- **Sonde de vivacité (liveness)** — `HTTP GET /` avec un délai initial généreux de 300 secondes et une
  période de 60 secondes, ce qui correspond à la lenteur de la création du schéma au premier démarrage d'EspoCRM.

---

## 7. Stockage objets {#7-object-storage}

Un compartiment de données **Cloud Storage** dédié (suffixe de nom `espocrm-data`, c'est-à-dire
`gcs-espocrm<tenant-prefix>-espocrm-data`, `force_destroy = true`) est
déclaré ici et provisionné par le socle, qui accorde également l'accès au compte de service
de la charge de travail. Sur GKE, la plateforme monte en outre un volume **NFS** partagé sur
`/var/www/html/data` pour les fichiers joints importés et les données d'exécution d'EspoCRM. Listez le compartiment
avec :

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

Pour la configuration spécifique à EspoCRM destinée à l'utilisateur (variables par groupe, sorties et comment
explorer chaque service depuis la Console et la CLI), consultez les guides de plateforme :
**[EspoCRM_GKE](EspoCRM_GKE.md)** et **[EspoCRM_CloudRun](EspoCRM_CloudRun.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [EspoCRM sur Google Cloud Run](EspoCRM_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [EspoCRM sur GKE Autopilot](EspoCRM_GKE.md) — cette configuration déployée sur GKE.
