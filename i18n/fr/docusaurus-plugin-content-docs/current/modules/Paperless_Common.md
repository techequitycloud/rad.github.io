---
title: "Module de configuration partagée Paperless-ngx"
description: "Référence de configuration partagée pour le module Paperless-ngx — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Paperless_Common.md @ 2ea88681 sha256:ce37d4c7bff3 -->

# Module de configuration partagée Paperless-ngx {#paperless-ngx-common-shared-configuration-module}

Le module `Paperless Common` définit la configuration du système de gestion de documents Paperless-ngx pour l'écosystème RAD Modules. Il s'agit d'un **module de configuration pur** — il ne crée aucune ressource GCP directement et produit une sortie `config` consommée par des modules de wrapper spécifiques à la plateforme (`Paperless CloudRun` et `Paperless GKE`). Il génère également automatiquement deux secrets d'application dans Secret Manager.

## 1. Vue d'ensemble {#1-overview}

**Objectif** : Centraliser toute la configuration spécifique à Paperless-ngx (image conteneur personnalisée, configuration de la base de données PostgreSQL, mappage des variables d'environnement, sondes de santé, stockage média GCS Fuse et définition du job `db-init`) dans un seul module partagé par les déploiements Cloud Run et GKE.

**Architecture** :

```
Layer 3: Application Wrappers
├── Paperless_CloudRun  ──┐
└── Paperless_GKE       ──┤── instantiate Paperless_Common
                          ↓
             Paperless_Common (this module)
             Creates: PAPERLESS_ADMIN_PASSWORD secret
                      PAPERLESS_SECRET_KEY secret
             Produces: config, secret_ids, storage_buckets
                      ↓
Layer 2: Platform Modules
├── App_CloudRun  (serverless deployment)
└── App_GKE       (Kubernetes deployment)
                      ↓
Layer 1: App_Common (networking, database, storage, secrets, IAM)
```

**Caractéristiques clés** :
- Utilise **PostgreSQL 15** (contrairement à Ghost Common qui utilise MySQL 8.0 — c'est le standard pour tous les autres modules de l'écosystème).
- **Crée deux secrets GCP** dans Secret Manager : `PAPERLESS_ADMIN_PASSWORD` et `PAPERLESS_SECRET_KEY`. C'est une différence majeure par rapport à Ghost Common (qui ne crée aucun secret) et similaire à Django Common et Directus Common.
- Fournit un **volume média GCS Fuse** comme mécanisme de persistance principal, plutôt que de s'appuyer sur NFS pour le stockage des documents.
- Le `PAPERLESS_SECRET_KEY` est un secret d'application Django — sa régénération invalide toutes les sessions utilisateur existantes.
- Redis est **requis** (et non optionnel) — Paperless-ngx utilise Redis comme broker de messages Celery pour tous les traitements en arrière-plan.

---

## 2. Sorties {#2-outputs}

### `config` {#config}
L'objet de configuration de l'application transmis au module de plateforme via `application_config`.

| Champ | Valeur / Description |
|---|---|
| `app_name` | `"paperless"` |
| `application_version` | Tag de version (par défaut : `"latest"`) |
| `container_image` | `"ghcr.io/paperless-ngx/paperless-ngx"` (image GHCR utilisée comme base de build) |
| `image_source` | `"custom"` — une image de wrapper personnalisée est buildée |
| `enable_image_mirroring` | `var.enable_image_mirroring` (par défaut `true`) — met en miroir l'image vers Artifact Registry |
| `container_build_config` | `dockerfile_path = "Dockerfile"`, `context_path = "."`, `build_args = {}` |
| `container_port` | `8000` |
| `database_type` | `"POSTGRES_15"` |
| `db_name` | Nom de la base de données (par défaut : `"paperless"`) |
| `db_user` | Utilisateur de la base de données (par défaut : `"paperless"`) |
| `enable_cloudsql_volume` | Indique s'il faut monter le sidecar Cloud SQL Auth Proxy (par défaut : `true`) |
| `cloudsql_volume_mount_path` | `"/cloudsql"` |
| `gcs_volumes` | Montages de volumes GCS Fuse. Un volume `paperless-media` par défaut est configuré automatiquement sur `/usr/src/paperless/media`. Vos propres entrées y sont ajoutées. |
| `container_resources` | CPU : `2000m`, Mémoire : `2Gi` |
| `environment_variables` | Assemblé à partir de toutes les entrées de variables d'environnement spécifiques à Paperless-ngx (voir la section §7) |
| `initialization_jobs` | Job `db-init` par défaut ou surcharge personnalisée (voir la section §5) |
| `startup_probe` | HTTP `GET /`, délai initial de 60 s, timeout de 10 s, période de 10 s, seuil d'échec de 30 |
| `liveness_probe` | HTTP `GET /`, délai initial de 60 s, timeout de 10 s, période de 30 s, seuil d'échec de 3 |

### `secret_ids` {#secret_ids}
Une table de correspondance (map) associant des noms de variables d'environnement à des ID de secrets Secret Manager. Ceux-ci sont injectés dans le conteneur au moment de l'exécution par le module de plateforme.

| Clé | Description du secret |
|---|---|
| `PAPERLESS_ADMIN_PASSWORD` | Mot de passe initial du compte administrateur. Chaîne aléatoire de 24 caractères générée automatiquement. |
| `PAPERLESS_SECRET_KEY` | Clé secrète de l'application Django. Chaîne aléatoire de 64 caractères générée automatiquement. Utilisée pour la signature des sessions et la protection CSRF. |

### `storage_buckets` {#storage_buckets}
Une liste de configurations de buckets GCS à provisionner par le module de plateforme :

| Champ | Valeur |
|---|---|
| `name_suffix` | `"media"` |
| `location` | Région de déploiement |
| `storage_class` | `"STANDARD"` |
| `force_destroy` | `true` |
| `versioning_enabled` | `false` |
| `lifecycle_rules` | `[]` |
| `public_access_prevention` | `"inherited"` |

---

## 3. Variables d'entrée {#3-input-variables}

### Application {#application}

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `application_name` | `string` | `"paperless"` | Nom de l'application utilisé pour le nommage des ressources |
| `application_version` | `string` | `"latest"` | Tag de version de l'image Paperless-ngx. Épinglez à une version spécifique pour la production |
| `description` | `string` | `"Paperless-ngx - open-source document management system"` | Description de l'application |
| `db_name` | `string` | `"paperless"` | Nom de la base de données PostgreSQL |
| `db_user` | `string` | `"paperless"` | Utilisateur applicatif PostgreSQL |
| `cpu_limit` | `string` | `"2000m"` | Limite de CPU du conteneur |
| `memory_limit` | `string` | `"2Gi"` | Limite de mémoire du conteneur |
| `environment_variables` | `map(string)` | `{}` | Variables d'environnement supplémentaires transmises au conteneur |
| `initialization_jobs` | `list(any)` | `[]` | Jobs d'initialisation personnalisés ; vide déclenche le job `db-init` par défaut |
| `startup_probe` | `object` | voir §4 | Configuration de la sonde de démarrage |
| `liveness_probe` | `object` | voir §4 | Configuration de la sonde de vivacité |
| `enable_image_mirroring` | `bool` | `true` | Met en miroir l'image GHCR vers Artifact Registry avant le déploiement |
| `min_instance_count` | `number` | `1` | Nombre minimal d'instances en cours d'exécution |
| `max_instance_count` | `number` | `3` | Nombre maximal d'instances en cours d'exécution. Les variantes Cloud Run et GKE transmettent `1` par défaut : chaque conteneur exécute le planificateur de tâches, le récupérateur d'e-mails et le consommateur de dossiers de Paperless. Par conséquent, avec plus d'une instance, le même e-mail ou document peut être pris en compte plusieurs fois. |

### Stockage et volumes {#storage--volumes}

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `enable_cloudsql_volume` | `bool` | `true` | Monter la socket du sidecar Cloud SQL Auth Proxy |
| `gcs_volumes` | `list(object)` | `[]` | Montages de volumes GCS Fuse. Vos propres entrées sont ajoutées au montage paperless-media par défaut sur `/usr/src/paperless/media` |
| `region` | `string` | `"us-central1"` | Région pour le bucket de stockage |

### Paramètres Paperless-ngx {#paperless-ngx-settings}

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `time_zone` | `string` | `"UTC"` | Fuseau horaire pour les horodatages des documents et les tâches planifiées |
| `ocr_language` | `string` | `"eng"` | Code(s) de langue OCR Tesseract. Utilisez `+` pour en combiner plusieurs |
| `admin_user` | `string` | `"admin"` | Nom d'utilisateur pour le superutilisateur créé automatiquement |
| `admin_email` | `string` | `"admin@example.com"` | E-mail pour le superutilisateur créé automatiquement |
| `service_url` | `string` | `""` | URL publique du service. Utilisée pour `PAPERLESS_URL`. |

### Intégration externe {#external-integration}

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `redis_host` | `string` | `null` | IP ou nom d'hôte du serveur Redis. Laissez vide pour utiliser l'IP du serveur NFS |
| `redis_port` | `string` | `"6379"` | Port TCP Redis |
| `enable_redis` | `bool` | `true` | Activer Redis comme broker Celery et backend de résultats |
| `redis_auth` | `string` | `""` | Mot de passe d'authentification (AUTH) Redis. Sensible |
| `nfs_server_ip` | `string` | `null` | IP du serveur NFS utilisée comme solution de repli pour l'hôte Redis lorsque `enable_redis = true` et qu'aucun `redis_host` n'est fourni |

---

## 4. Sondes de santé {#4-health-probes}

Toutes les sondes ciblent `GET /` (la page de connexion Paperless-ngx, qui renvoie un code HTTP 200 lorsqu'elle est entièrement initialisée) :

| Sonde | Délai initial | Timeout | Période | Seuil d'échec | Objectif |
|---|---|---|---|---|---|
| **Démarrage (Startup)** | 60 s | 10 s | 10 s | 30 | Laisse environ 360 s au total (délai de 60 s + 30 × 10 s) pour que Paperless-ngx termine les migrations de base de données et démarre les workers Celery |
| **Vivacité (Liveness)** | 60 s | 10 s | 30 s | 3 | Redémarre le conteneur si Paperless-ngx cesse de répondre |

**Pourquoi ce seuil de démarrage généreux :** Paperless-ngx applique les migrations de base de données Django lors du premier démarrage. Sur une base de données vierge, cela peut inclure des dizaines d'étapes de migration, en particulier pour la création initiale du schéma couvrant les documents, les étiquettes (tags), les correspondants, les types de documents et les champs personnalisés. Le paramètre `failure_threshold = 30` avec `period_seconds = 10` offre environ 360 secondes de tolérance totale au démarrage (y compris le délai initial de 60 s), couvrant même les instances Cloud SQL lentes comportant de nombreuses migrations en attente.

Contrairement à Ghost Common, Paperless Common ne définit **pas** de sonde de disponibilité (readiness) — le démarrage et la vivacité suffisent pour les modèles de déploiement Cloud Run et GKE.

---

## 5. Job d'initialisation {#5-initialization-job}

Un job `db-init` s'exécute par défaut (lorsque `initialization_jobs = []`) :

| Champ | Valeur |
|---|---|
| Image | Image client PostgreSQL |
| Script | `scripts/db-init.sh` |
| Secrets requis | `DB_PASSWORD` (utilisateur applicatif) |
| `execute_on_apply` | `true` |
| Timeout | 600 s, 1 nouvelle tentative |

Comportement de `db-init.sh` :
1. Résout la connexion Cloud SQL à partir de `DB_HOST` (chemin de socket Unix sous `/cloudsql` lorsque `enable_cloudsql_volume = true`).
2. Interroge la base de données à l'aide du client PostgreSQL (jusqu'à 30 tentatives, espacées de 2 s) jusqu'à ce qu'elle soit accessible.
3. Crée l'utilisateur applicatif (`paperless`) avec le mot de passe provenant de Secret Manager (`DB_PASSWORD`) s'il n'existe pas déjà.
4. Crée la base de données `paperless` si elle n'existe pas déjà, dont le propriétaire est l'utilisateur applicatif.
5. Accorde tous les privilèges nécessaires sur la base de données.
6. Signale l'arrêt du proxy Cloud SQL une fois l'opération terminée.

Les jobs que vous ajoutez s'exécutent en même temps que les jobs intégrés ; un job portant le même nom remplace le job intégré. Chaque job personnalisé doit spécifier au moins l'un des éléments suivants : `command`, `args` ou `script_path`.

---

## 6. Secrets créés par Paperless Common {#6-secrets-created-by-paperless-common}

Contrairement à Ghost Common (qui ne crée aucun secret), Paperless Common provisionne automatiquement deux secrets Secret Manager au moment du apply. Ces secrets sont créés dans le même projet GCP que le déploiement et sont injectés dans le conteneur au moment de l'exécution via le mécanisme `module_secret_env_vars` du module de plateforme.

| Modèle de nom de secret | Variable d'env. | Valeur | Rotation |
|---|---|---|---|
| `secret-<resource-prefix>-paperless-admin-password` | `PAPERLESS_ADMIN_PASSWORD` | Chaîne alphanumérique aléatoire de 24 caractères | Pas de rotation automatique. Récupérez le secret depuis Secret Manager pour la première connexion. |
| `secret-<resource-prefix>-paperless-key` | `PAPERLESS_SECRET_KEY` | Chaîne alphanumérique aléatoire de 64 caractères | Pas de rotation automatique. La rotation de cette valeur invalide toutes les sessions utilisateur actives. |

**Important :** Le secret `PAPERLESS_ADMIN_PASSWORD` n'est consommé que lors de la création initiale du superutilisateur. Après le premier démarrage de Paperless-ngx, l'utilisateur administrateur existe dans la base de données PostgreSQL et le mot de passe peut être modifié via l'interface utilisateur de Paperless-ngx. Cependant, le secret dans Secret Manager conserve sa valeur initiale — utilisez `gcloud secrets versions access latest` pour le récupérer lors de la première connexion si le mot de passe n'a pas été modifié.

**Stabilité de `PAPERLESS_SECRET_KEY` :** Django utilise cette clé pour la signature des sessions, les jetons CSRF et les liens de réinitialisation de mot de passe. Si la clé est régénérée (par exemple, en détruisant et en redéployant le module), toutes les sessions utilisateur existantes sont invalidées et tous les liens de réinitialisation de mot de passe en cours deviennent invalides. Il s'agit d'un comportement de sécurité intentionnel.

---

## 7. Assemblage des variables d'environnement Paperless-ngx {#7-paperless-ngx-environment-variable-assembly}

Paperless Common assemble les variables d'environnement suivantes et les injecte dans la table de correspondance `config.environment_variables`, que le module de plateforme transmet au conteneur au moment de l'exécution. Celles-ci sont fusionnées avec toute variable `environment_variables` supplémentaire transmise par le module wrapper.

| Variable d'environnement | Source | Description |
|---|---|---|
| `PAPERLESS_PORT` | Codé en dur : `"8000"` | Port du serveur Gunicorn |
| `PAPERLESS_DBENGINE` | Codé en dur : `"postgresql"` | Moteur de base de données |
| `PAPERLESS_DBPORT` | Codé en dur : `"5432"` | Port PostgreSQL |
| `PAPERLESS_MEDIA_ROOT` | Codé en dur : `"/usr/src/paperless/media"` | Point de montage GCS Fuse pour le stockage persistant des documents |
| `PAPERLESS_DATA_ROOT` | Codé en dur : `"/usr/src/paperless/data"` | Répertoire de métadonnées éphémère |
| `PAPERLESS_CONSUMPTION_DIR` | Codé en dur : `"/usr/src/paperless/consume"` | Dossier de dépôt pour l'ingestion automatique de documents |
| `PAPERLESS_URL` | `var.service_url` | URL publique du service. Définie sur l'URL Cloud Run ou l'URL de l'équilibreur de charge prédite. |
| `PAPERLESS_ALLOWED_HOSTS` | Codé en dur : `"*"` | Hôtes autorisés Django. `*` autorise tous les en-têtes d'hôtes. |
| `PAPERLESS_CORS_ALLOWED_HOSTS` | `var.service_url` (ou `"*"` lorsqu'il n'est pas défini) | Hôtes autorisés CORS Django. |
| `PAPERLESS_TIME_ZONE` | `var.time_zone` | Fuseau horaire pour l'analyse des dates des documents et les tâches planifiées |
| `PAPERLESS_OCR_LANGUAGE` | `var.ocr_language` | Code(s) de langue Tesseract pour l'OCR |
| `PAPERLESS_WEBSERVER_WORKERS` | Codé en dur : `"2"` | Nombre de workers gunicorn |
| `USERMAP_UID` | Codé en dur : `"1000"` | UID de l'utilisateur du conteneur |
| `USERMAP_GID` | Codé en dur : `"1000"` | GID de l'utilisateur du conteneur |
| `PAPERLESS_ADMIN_USER` | `var.admin_user` | Nom d'utilisateur pour le superutilisateur créé automatiquement |
| `PAPERLESS_ADMIN_MAIL` | `var.admin_email` | E-mail pour le superutilisateur créé automatiquement |
| `PAPERLESS_TIKA_ENABLED` | Codé en dur : `"false"` | Conversion de documents bureautiques Tika/Gotenberg. À activer via la surcharge `environment_variables` |
| `PAPERLESS_REDIS` | Assemblé à partir de `redis_host`/`redis_port` | URL Redis pour le broker Celery. Format : `redis://:auth@host:port` ou `redis://host:port` |

**Assemblage de l'URL Redis :** La variable `PAPERLESS_REDIS` est assemblée au moment du apply :
- Si `redis_auth` n'est pas vide : `redis://:${redis_auth}@${redis_host}:${redis_port}`
- Sinon : `redis://${redis_host}:${redis_port}`
- Si `redis_host` est vide (ou null) : l'IP du serveur NFS est substituée — `nfs_server_ip` lorsqu'elle est fournie, sinon le paramètre fictif d'exécution `$(NFS_SERVER_IP)` que App_CloudRun / App_GKE résolvent au moment du déploiement.
- Si `enable_redis = false` : `redis://localhost:6379` est utilisé.

---

## 8. Scripts et image conteneur {#8-scripts-and-container-image}

Tous les fichiers de support se trouvent dans `scripts/`. Le répertoire `scripts/` est utilisé comme contexte de build Docker.

### `Dockerfile` {#dockerfile}
Wrapper léger autour de l'image publique `ghcr.io/paperless-ngx/paperless-ngx:<version>` :
- Passe à l'utilisateur `USER root` et copie `entrypoint.sh` en tant que `/platform-entrypoint.sh`.
- Expose le port `8000`.
- Définit `ENTRYPOINT ["/platform-entrypoint.sh"]`, remplaçant le point d'entrée (entrypoint) amont.

### `entrypoint.sh` {#entrypointsh}
S'exécute avant le démarrage du processus Paperless-ngx amont :
- Mappe les variables d'environnement injectées par la plateforme `DB_HOST`/`DB_IP`/`DB_USER`/`DB_NAME`/`DB_PASSWORD` vers les variables natives de Paperless-ngx `PAPERLESS_DBHOST`/`PAPERLESS_DBUSER`/`PAPERLESS_DBNAME`/`PAPERLESS_DBPASS` (en privilégiant `DB_IP` par rapport à un chemin de socket `DB_HOST`, car Paperless-ngx a besoin d'un nom d'hôte ou d'une IP TCP, et non d'une socket Unix).
- Reconstruit `PAPERLESS_REDIS` à partir de `NFS_SERVER_IP` si celle-ci contient toujours un espace réservé `$(NFS_SERVER_IP)` non résolu (Cloud Run ne résout les références `$(VAR)` que dans l'ordre de déclaration).
- Lance via un `exec` le superviseur `/init` de l'image amont, qui démarre gunicorn (le processus web) ainsi que les processus worker/beat Celery. La variable d'environnement `PAPERLESS_WEBSERVER_WORKERS=2` contrôle le nombre de workers gunicorn ; le nombre de workers Celery est géré en interne par Paperless-ngx.

### `db-init.sh` {#db-initsh}
Script d'initialisation PostgreSQL exécuté par le Cloud Run Job `db-init` ou le Kubernetes Job lors du premier déploiement. Voir la section §5 pour un comportement détaillé.

---

## 9. Volume média GCS Fuse {#9-gcs-fuse-media-volume}

Le bucket GCS `paperless-media` est la couche de persistance principale pour tout le contenu Paperless-ngx traité. Contrairement à d'autres modules qui utilisent NFS pour les données applicatives, Paperless-ngx monte GCS directement via GCS Fuse sur `/usr/src/paperless/media`.

**Configuration par défaut du volume (vos propres entrées y sont ajoutées) :**

| Champ | Valeur |
|---|---|
| `name` | `"paperless-media"` |
| `bucket_name` | Bucket `gcs-paperless&lt;tenant-resource-prefix&gt;-media` provisionné automatiquement (le nom du bucket que le socle crée réellement — scopé à l'application, préfixé par le tenant) |
| `mount_path` | `"/usr/src/paperless/media"` |
| `readonly` | `false` |
| `mount_options` | `["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s", "uid=1000", "gid=1000", "file-mode=0664", "dir-mode=0775"]` — les options uid/gid rendent le montage inscriptible par l'utilisateur non-root Paperless-ngx sur le pilote CSI GCS Fuse de GKE |

**Structure des répertoires sous `/usr/src/paperless/media` :**

```
/usr/src/paperless/media/
├── documents/
│   ├── originals/       # Original uploaded files (PDF, images, office docs)
│   ├── archive/         # OCR-processed, searchable PDFs (if archiving enabled)
│   └── thumbnails/      # Preview thumbnails for the web UI
```

**`PAPERLESS_DATA_ROOT`** (`/usr/src/paperless/data`) est intentionnellement éphémère — il contient les fichiers de verrouillage (lock files), la base de données SQLite utilisée pour l'état des tâches (en plus de PostgreSQL) et les fichiers d'index. Ceux-ci sont recréés au démarrage et n'ont pas besoin de persister entre les révisions Cloud Run.

**`PAPERLESS_CONSUMPTION_DIR`** (`/usr/src/paperless/consume`) est le dossier de dépôt pour l'ingestion de documents. Les documents placés dans ce répertoire sont automatiquement récupérés par la tâche de consommation Celery et déplacés vers `/usr/src/paperless/media/documents/originals` après traitement. Dans Cloud Run, ce répertoire est éphémère — pour une consommation automatisée, utilisez l'API REST de Paperless-ngx ou le téléchargement via l'interface web plutôt que des dépôts sur le système de fichiers.

---

## 10. Différences spécifiques à la plateforme {#10-platform-specific-differences}

| Aspect | Paperless CloudRun | Paperless GKE |
|---|---|---|
| `min_instance_count` | `1` (par défaut dans `variables.tf` ; configurable par l'utilisateur) | `1` (par défaut dans `variables.tf` ; configurable par l'utilisateur) |
| `max_instance_count` | `1` (par défaut dans `variables.tf` ; configurable par l'utilisateur) | `1` (par défaut dans `variables.tf` ; configurable par l'utilisateur) |
| `GCS Fuse` | Monté via le volume GCS Fuse natif de Cloud Run | Monté via le pilote CSI GCS Fuse |
| `PAPERLESS_URL` | Défini sur l'URL du service Cloud Run prédite | Défini sur l'URL de l'équilibreur de charge ou du domaine personnalisé |
| `Redis` | Requis ; utilise par défaut l'IP du serveur NFS lorsque `redis_host` est vide | Requis ; utilise par défaut l'IP du serveur NFS lorsque `redis_host` est vide |
| Job `db-init` | Cloud Run Job | Kubernetes Job |
| `PAPERLESS_CONSUMPTION_DIR` | Éphémère (local à l'instance) | Éphémère sauf si monté via NFS |
| Affinité de session | Non applicable (Cloud Run sans état) | `ClientIP` par défaut — évite les problèmes de routage des sessions Django |

---

## 11. Modèle d'implémentation {#11-implementation-pattern}

```hcl
# Example: how Paperless_CloudRun instantiates Paperless_Common

module "paperless_app" {
  source = "../Paperless_Common"

  application_version    = var.application_version
  db_name                = var.db_name
  db_user                = var.db_user
  cpu_limit              = var.cpu_limit
  memory_limit           = var.memory_limit
  description            = var.description
  startup_probe          = var.startup_probe
  liveness_probe         = var.liveness_probe
  enable_cloudsql_volume = var.enable_cloudsql_volume
  time_zone              = var.time_zone
  ocr_language           = var.ocr_language
  admin_user             = var.admin_user
  admin_email            = var.admin_email
  enable_redis           = var.enable_redis
  redis_host             = var.redis_host
  redis_port             = var.redis_port
  redis_auth             = var.redis_auth
}

locals {
  application_modules    = { paperless = module.paperless_app.config }
  module_env_vars        = {}
  module_secret_env_vars = module.paperless_app.secret_ids
  module_storage_buckets = module.paperless_app.storage_buckets
  scripts_dir            = abspath("${module.paperless_app.path}/scripts")
}

module "app_cloudrun" {
  source = "../App_CloudRun"

  application_config     = local.application_modules
  module_secret_env_vars = local.module_secret_env_vars
  module_storage_buckets = local.module_storage_buckets
  scripts_dir            = local.scripts_dir
  # ... other inputs
}
```

---

## 12. Exploration avec la console GCP {#12-exploring-with-the-gcp-console}

Après le déploiement, les zones de la console GCP suivantes sont les plus pertinentes pour les ressources gérées par `Paperless Common`.

**Secret Manager — Secrets d'application**
Accédez à **Security (Sécurité) → Secret Manager**. Filtrez par le préfixe de déploiement. Les deux secrets créés par `Paperless Common` sont :
- `secret-<resource-prefix>-paperless-admin-password` : Cliquez sur **View secret value** (Afficher la valeur du secret) sur la dernière version pour récupérer le mot de passe administrateur initial pour la première connexion.
- `secret-<resource-prefix>-paperless-key` : La clé secrète Django. Inutile de l'afficher en fonctionnement normal — elle est injectée automatiquement dans le conteneur.

Pour chaque secret, l'onglet **Versions** affiche toutes les versions historiques. `Paperless Common` crée une version unique lors du premier apply. Secret Manager conserve toutes les versions jusqu'à ce qu'elles soient explicitement désactivées ou détruites.

**Cloud Storage — Bucket média**
Accédez à **Cloud Storage → Buckets → gcs-paperless&lt;tenant-resource-prefix&gt;-media**. Ce bucket contient toutes les données de documents persistantes de Paperless-ngx. Principaux répertoires à inspecter :
- `documents/originals/` — Fichiers originaux téléchargés, organisés par année/mois/jour.
- `documents/thumbnails/` — Aperçus miniatures JPEG pour l'interface web.
- `documents/archive/` — PDF interrogeables traités par OCR (si le mode archive est activé dans les paramètres Paperless-ngx).

L'onglet **Permissions** du bucket indique que le compte de service Cloud Run dispose du rôle `roles/storage.objectAdmin` sur ce bucket, accordé par `App_CloudRun`.

**Cloud SQL — Vérification de la base de données**
Accédez à **SQL → Instances → &lt;instance-name&gt; → Databases (Bases de données)**. La base de données `paperless` créée par `db-init` y est répertoriée. Cliquez sur le nom de la base de données pour afficher son jeu de caractères et son interclassement (`UTF8` / `en_US.UTF-8` pour PostgreSQL 15).

---

## 13. Exploration avec gcloud {#13-exploring-with-gcloud}

```bash
# Retrieve the initial admin password for first login
gcloud secrets versions access latest \
  --secret="secret-RESOURCE_PREFIX-paperless-admin-password" \
  --project=PROJECT_ID

# List all Secret Manager secrets created by Paperless Common
gcloud secrets list \
  --project=PROJECT_ID \
  --filter="name:paperless" \
  --format="table(name,replication.automatic,createTime)"

# List versions of the admin password secret
gcloud secrets versions list secret-RESOURCE_PREFIX-paperless-admin-password \
  --project=PROJECT_ID \
  --format="table(name,state,createTime)"

# Inspect the media bucket contents (processed documents)
# SERVICE_NAME = paperless<tenant-resource-prefix>
gcloud storage ls --recursive gs://gcs-SERVICE_NAME-media/documents/

# Count objects in the media bucket (useful for monitoring growth)
gcloud storage ls --recursive gs://gcs-SERVICE_NAME-media/ | wc -l

# Check bucket size
gcloud storage du gs://gcs-SERVICE_NAME-media/ \
  --summarize \
  --readable-sizes

# Verify bucket IAM bindings (confirm Cloud Run SA has objectAdmin)
gcloud storage buckets get-iam-policy gs://gcs-SERVICE_NAME-media

# List all Cloud Run Jobs (db-init lives here)
gcloud run jobs list \
  --project=PROJECT_ID \
  --region=REGION \
  --format="table(name,metadata.creationTimestamp)"

# Check the db-init job execution history (job name = SERVICE_NAME-db-init)
gcloud run jobs executions list \
  --job=SERVICE_NAME-db-init \
  --project=PROJECT_ID \
  --region=REGION \
  --format="table(name,completionStatus,startTime,completionTime)"

# Re-run the db-init job (idempotent — safe to run again)
gcloud run jobs execute SERVICE_NAME-db-init \
  --project=PROJECT_ID \
  --region=REGION \
  --wait

# Stream db-init job logs
gcloud logging read \
  'resource.type="cloud_run_job" AND resource.labels.job_name="SERVICE_NAME-db-init"' \
  --project=PROJECT_ID \
  --freshness=1h \
  --format="table(timestamp,textPayload)" \
  --order=asc

# Verify PostgreSQL database was created (connect via Cloud SQL proxy)
# First: start the proxy locally
cloud_sql_proxy -instances=PROJECT_ID:REGION:SQL_INSTANCE_NAME=tcp:5432 &
psql -h 127.0.0.1 -U paperless -d paperless -c "\dt" # list tables

# Check Redis connectivity (if using Memorystore)
gcloud redis instances describe REDIS_INSTANCE_NAME \
  --region=REGION \
  --project=PROJECT_ID \
  --format="table(name,host,port,state,authEnabled)"
```

<!-- related-guides -->

## Guides associés {#related-guides}

- [Paperless-ngx sur Google Cloud Run](Paperless_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Module GKE Paperless-ngx — Guide de configuration](Paperless_GKE.md) — cette configuration déployée sur GKE.
