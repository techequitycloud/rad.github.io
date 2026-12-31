---
title: "Module de configuration partagée Mattermost Common"
description: "Référence de configuration partagée pour le module Mattermost — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Mattermost_Common.md @ 2ea88681 sha256:16434469a610 -->

# Module de configuration partagée Mattermost Common {#mattermost-common-shared-configuration-module}

Le module `Mattermost Common` définit la configuration de la plateforme de messagerie d'équipe Mattermost pour l'écosystème RAD Modules. Il s'agit d'un **module de configuration pure** — il ne crée aucune ressource GCP et produit une sortie `config` consommée par les modules encapsuleurs (wrappers) spécifiques à la plateforme (`Mattermost CloudRun` et `Mattermost GKE`).

## 1. Vue d'ensemble {#1-overview}

**Objectif** : centraliser toute la configuration spécifique à Mattermost (image de conteneur personnalisée, configuration de la base de données PostgreSQL 15, mappage des variables d'environnement, sondes de santé et job d'initialisation) dans un unique module partagé par les déploiements Cloud Run et GKE.

**Architecture** :

```
Layer 3: Application Wrappers
├── Mattermost_CloudRun  ──┐
└── Mattermost_GKE       ──┤── instantiate Mattermost_Common
                           ↓
              Mattermost_Common (this module)
              Creates: (no GCP resources)
              Produces: config, secret_ids, storage_buckets, path
                           ↓
Layer 2: Platform Modules
├── App_CloudRun  (serverless deployment)
└── App_GKE       (Kubernetes deployment)
                           ↓
Layer 1: App_Common (networking, database, storage, secrets, IAM)
```

**Caractéristiques clés** :
- Utilise **PostgreSQL 15** — Mattermost requiert PostgreSQL 13 ou une version ultérieure et ne prend pas en charge MySQL.
- Crée **une seule ressource GCP propre** : un secret Secret Manager contenant le premier mot de passe généré de l'utilisateur `admin` (sortie `admin_password_secret_id`). Mattermost génère lui-même ses clés de signature internes, ses secrets de session et ses clés de chiffrement lors du premier démarrage et les conserve dans la base de données PostgreSQL.
- Expose un **point de terminaison de santé dédié** à `/api/v4/system/ping` — utilisé à la fois par les sondes de démarrage et de vivacité pour un signal de santé précis. Il se distingue de la plupart des autres modules qui sondent le chemin racine de l'application (`/`).
- **L'image de base par défaut est `mattermost/mattermost-team-edition`** — `Mattermost_Common` n'a lui-même aucune variable `edition`. La sélection de l'édition est implémentée par les modules encapsuleurs (`Mattermost_CloudRun`, `Mattermost_GKE`) : lorsque `edition = "enterprise"`, ils remplacent l'argument de build `MM_IMAGE` du Dockerfile par `mattermost/mattermost-enterprise-edition`, ce qui est effectivement utilisé par le build personnalisé.
- **Paramètres Redis sans effet** : lorsque `enable_redis = true`, `MM_CACHEBACKEND`, `MM_REDIS_ADDRESS` et `MM_REDIS_PASSWORD` sont injectés, mais Mattermost n'en lit aucun.

---

## 2. Sorties {#2-outputs}

### `config` {#config}
L'objet de configuration de l'application transmis au module de plateforme via `application_config`.

| Champ | Valeur / Description |
|---|---|
| `app_name` | `"mattermost"` |
| `application_version` | Tag de version (par défaut : `"9.11.2"`) |
| `container_image` | `"mattermost/mattermost-team-edition"` (en dur ; les modules encapsuleurs remplacent ceci par l'image enterprise lorsque `edition = "enterprise"`) |
| `image_source` | `"custom"` — une image encapsuleuse personnalisée est construite à partir du Dockerfile du module Common |
| `enable_image_mirroring` | `var.enable_image_mirroring` (par défaut `true`) — met en miroir l'image Docker Hub de Mattermost vers Artifact Registry avant le déploiement |
| `container_build_config` | `dockerfile_path = "Dockerfile"`, `context_path = "."`, `build_args = { MM_VERSION = <version, "latest" mapped to "9.11.2"> }` (un nom d'argument spécifique à l'application pour que l'injection générique `APP_VERSION` du socle ne puisse pas le remplacer) |
| `container_port` | `8065` |
| `database_type` | `"POSTGRES_15"` |
| `db_name` | Nom de la base de données (par défaut : `"mattermost"`) |
| `db_user` | Utilisateur de la base de données (par défaut : `"mattermost"`) |
| `enable_cloudsql_volume` | Indique s'il faut monter le sidecar Cloud SQL Auth Proxy (par défaut : `true`) |
| `cloudsql_volume_mount_path` | `"/cloudsql"` |
| `gcs_volumes` | Liste des montages de volume GCS Fuse transmis depuis `var.gcs_volumes` |
| `container_resources` | CPU : `2000m`, Mémoire : `2Gi` (par défaut ; valeurs plus élevées recommandées pour les équipes actives) |
| `environment_variables` | Variables d'environnement Mattermost principales (voir §4) fusionnées avec `var.environment_variables` |
| `secret_environment_variables` | `var.secret_environment_variables` — variables d'environnement secrètes transmises au conteneur ; gérées de manière externe par défaut |
| `initialization_jobs` | Jobs `db-init` et `create-admin` par défaut plus tout job personnalisé — voir §5 |
| `startup_probe` | HTTP `GET /api/v4/system/ping`, délai initial de 30s, timeout de 10s, période de 10s, seuil d'échec de 30 |
| `liveness_probe` | HTTP `GET /api/v4/system/ping`, délai initial de 30s, timeout de 5s, période de 30s, seuil d'échec de 3 |

### `secret_ids` {#secret_ids}
Une table vide (`{}`). Le service en cours d'exécution ne nécessite aucun secret d'application : Mattermost génère ses propres clés internes lors du premier démarrage et les stocke dans PostgreSQL. Le mot de passe du premier administrateur est uniquement destiné au job `create-admin` (§5). Le champ `module_secret_env_vars` des modules encapsuleurs est défini sur cette table vide.

### `admin_password_secret_id` {#admin_password_secret_id}
Nom du secret Secret Manager qui contient le premier mot de passe de l'utilisateur `admin`. Les modules encapsuleurs le renvoient en tant que `admin_password_secret`.

### `storage_buckets` {#storage_buckets}
Une liste à un seul élément déclarant un seau `data` (`name_suffix = "data"`, classe `STANDARD`, `force_destroy = true`, versioning désactivé, `public_access_prevention = "enforced"`). Les modules encapsuleurs transmettent cette sortie telle quelle en tant que `module_storage_buckets`, de sorte que le seau est réellement provisionné — malgré cela, le chemin de stockage de fichiers principal du module est `gcs_volumes` (monté sur `/mattermost/data`), et non ce seau.

### `path` {#path}
Le chemin absolu vers le répertoire du module, utilisé par les modules encapsuleurs pour localiser le répertoire `scripts/`.

---

## 3. Variables d'entrée {#3-input-variables}

### Application {#application}

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `application_name` | `string` | `"mattermost"` | Nom de l'application — utilisé comme nom de base pour les ressources. |
| `application_version` | `string` | `"9.11.2"` | Tag de l'image Docker Mattermost. À incrémenter pour déployer une nouvelle version. |
| `description` | `string` | `"Initialize Mattermost database schema"` | Description utilisée dans le job `db-init` par défaut. |
| `db_name` | `string` | `"mattermost"` | Nom de la base de données PostgreSQL. |
| `db_user` | `string` | `"mattermost"` | Utilisateur applicatif PostgreSQL. |
| `cpu_limit` | `string` | `"2000m"` | Limite de CPU pour le conteneur Mattermost. |
| `memory_limit` | `string` | `"2Gi"` | Limite de mémoire pour le conteneur Mattermost. |
| `environment_variables` | `map(string)` | `{}` | Variables d'environnement supplémentaires fusionnées dans la configuration principale de Mattermost. |
| `initialization_jobs` | `list(object)` | `[]` | Jobs d'initialisation personnalisés. Ils s'exécutent en parallèle des jobs `db-init` et `create-admin` par défaut. |
| `startup_probe` | `object` | voir §6 | Configuration de la sonde de santé de démarrage. |
| `liveness_probe` | `object` | voir §6 | Configuration de la sonde de santé de vivacité. |
| `enable_image_mirroring` | `bool` | `true` | Met en miroir l'image du conteneur vers Artifact Registry avant le déploiement. |
| `min_instance_count` | `number` | `1` | Nombre minimal d'instances en cours d'exécution. La valeur par défaut `1` empêche la mise à l'échelle à zéro dans Cloud Run. |
| `max_instance_count` | `number` | `3` | Nombre maximal d'instances en cours d'exécution. |
| `region` | `string` | `"us-central1"` | Région GCP pour le déploiement des ressources. |
| `site_url` | `string` | `""` | L'URL publique où Mattermost est accessible. Définit `MM_SERVICESETTINGS_SITEURL`. |

> `edition` n'est **pas** une variable `Mattermost_Common` — elle est déclarée sur les modules encapsuleurs (`Mattermost_CloudRun`, `Mattermost_GKE`) et y est utilisée pour sélectionner l'image de conteneur. Voir §9.

### Stockage et volumes {#storage--volumes}

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `enable_cloudsql_volume` | `bool` | `true` | Monter le socket du sidecar Cloud SQL Auth Proxy. |
| `gcs_volumes` | `list(object)` | `[]` | Montages de volume GCS Fuse. Chaque entrée : `name`, `bucket_name`, `mount_path`, `readonly`, `mount_options`. À monter sur `/mattermost/data` pour le téléversement persistant de fichiers. |

### Intégration Redis {#redis-integration}

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `enable_redis` | `bool` | `false` | N'a aucun effet. Mattermost n'accepte un cache Redis qu'avec une licence incluant le clustering et ne démarre pas sans, de sorte que le module ne l'active pas. Les sessions de connexion sont conservées dans la base de données, et non dans Redis. |
| `redis_host` | `string` | `""` | Nom d'hôte ou adresse IP Redis. Requis lorsque `enable_redis = true`. |
| `redis_port` | `string` | `"6379"` | Port TCP du serveur Redis. |
| `redis_auth` | `string` | `""` | Mot de passe d'authentification (AUTH) Redis. Marqué `sensitive` dans Terraform, mais injecté en tant que variable d'environnement **en clair** `MM_REDIS_PASSWORD` (et non comme référence Secret Manager) lorsqu'il n'est pas vide — `secret_environment_variables` provient toujours de `{}` dans ce module. |

---

## 4. Variables d'environnement {#4-environment-variables}

Mattermost Common injecte un ensemble de variables d'environnement principales dans chaque déploiement. Toute la configuration de Mattermost utilise le préfixe `MM_` avec une notation de chemin à double underscore pour les paramètres imbriqués.

### Paramètres de service principaux {#core-service-settings}

| Variable | Valeur / Source | Objectif |
|---|---|---|
| `MM_SERVICESETTINGS_LISTENADDRESS` | `:8065` | Lie le serveur HTTP de Mattermost à toutes les interfaces sur le port 8065. |
| `MM_METRICSSETTINGS_LISTENADDRESS` | `:8067` | Point de terminaison des métriques au format Prometheus. À intégrer avec Cloud Monitoring via l'écriture à distance (remote write). |
| `MM_SERVICESETTINGS_SITEURL` | `var.site_url` (lorsqu'il n'est pas vide) ; sinon, le point d'entrée le dérive au démarrage à partir de l'URL du service injectée par la plateforme (`CLOUDRUN_SERVICE_URL`, sinon `GKE_SERVICE_URL`) | L'URL publique pour la génération de liens dans les e-mails, les permaliens, les invitations et les callbacks OAuth. |
| `MM_SERVICESETTINGS_TRUSTEDPROXYIPHEADER` | `X-Forwarded-For` | Indique à Mattermost de faire confiance à l'en-tête `X-Forwarded-For` provenant de la couche proxy de Cloud Run et de l'équilibreur de charge pour une extraction correcte de l'adresse IP du client. |

### Paramètres {#settings}

| Variable | Valeur par défaut | Objectif |
|---|---|---|
| `MM_CONFIG` | la connexion à la base de données, définie par le point d'entrée | Conserve les paramètres dans la base de données, de sorte que les modifications apportées dans la console système (System Console) et la clé de chiffrement générée survivent à un redémarrage. Un paramètre également fourni en tant que variable `MM_*` suit toujours la variable et ne peut pas être modifié dans la console système. |

### Stockage de fichiers {#file-storage}

| Variable | Valeur | Objectif |
|---|---|---|
| `MM_FILESETTINGS_DRIVERTYPE` | `local` | Demande à Mattermost d'utiliser le stockage du système de fichiers local. Lorsqu'un volume GCS FUSE est monté sur `/mattermost/data`, cela se résout de manière transparente vers un stockage d'objets durable. |
| `MM_FILESETTINGS_DIRECTORY` | `/mattermost/data/` | Chemin de stockage des fichiers — doit correspondre au point de montage GCS FUSE ou NFS. |

### Journalisation {#logging}

| Variable | Valeur | Objectif |
|---|---|---|
| `MM_LOGSETTINGS_CONSOLELEVEL` | `INFO` | Niveau de journalisation écrit sur la sortie standard (stdout). Cloud Run et GKE capturent automatiquement stdout dans Cloud Logging. |
| `MM_LOGSETTINGS_ENABLEFILE` | `false` | Désactive la journalisation basée sur les fichiers. Les journaux de fichiers ne sont pas adaptés aux déploiements conteneurisés — toutes les sorties de journal vont vers stdout et sont capturées par Cloud Logging. |

### Regroupement des e-mails (Email Batching) {#email-batching}

| Variable | Valeur | Objectif |
|---|---|---|
| `MM_EMAILSETTINGS_ENABLEEMAILBATCHING` | `false` | Désactivé pour la compatibilité avec Cloud Run. Le regroupement des e-mails nécessite une file d'attente en mémoire qui ne survit pas aux redémarrages du conteneur ou aux événements de mise à l'échelle à zéro. |

### Cache Redis (injecté lorsque `enable_redis = true`) {#redis-cache-injected-when-enable_redis--true}

| Variable | Valeur / Source | Objectif |
|---|---|---|
| `MM_CACHEBACKEND` | `redis` | Non lu par Mattermost. |
| `MM_REDIS_ADDRESS` | `<redis_host>:<redis_port>` | Non lu par Mattermost. |
| `MM_REDIS_PASSWORD` | `var.redis_auth` (lorsqu'il n'est pas vide) | Non lu par Mattermost. |

Lorsque `enable_redis = false`, `MM_CACHEBACKEND` est défini sur `memory` et aucune variable de connexion Redis n'est injectée.

---

## 5. Jobs d'initialisation {#5-initialization-jobs}

Deux jobs s'exécutent par défaut : `db-init`, puis `create-admin`. Le job `db-init` :

| Champ | Valeur |
|---|---|
| Image | `postgres:15-alpine` |
| Script | `scripts/db-init.sh` |
| Secrets requis | `DB_PASSWORD` (mot de passe de l'utilisateur applicatif), `ROOT_PASSWORD` (superutilisateur PostgreSQL, optionnel) |
| `execute_on_apply` | `true` |
| CPU / Mémoire | `1000m` / `512Mi` |
| Timeout | 600s, 1 nouvel essai |

Comportement de `db-init.sh` :
1. Se connecte à Cloud SQL PostgreSQL via le socket Unix Auth Proxy ou TCP.
2. Crée l'utilisateur `mattermost` avec le mot de passe provenant de Secret Manager s'il n'existe pas.
3. Crée la base de données `mattermost` si elle n'existe pas.
4. Octroie à l'utilisateur `mattermost` tous les privilèges sur la base de données.
5. Vérifie la connectivité en exécutant une simple requête `SELECT 1` en tant qu'utilisateur applicatif.

Mattermost exécute ensuite ses propres migrations de schéma au démarrage — le job `db-init` crée uniquement la base de données vide et l'utilisateur ; il n'initialise pas le schéma Mattermost. C'est un choix de conception : le système de migration intégré de Mattermost gère automatiquement la configuration du schéma et les mises à niveau de version.

Le job `create-admin` (`scripts/create-admin.sh`, `2Gi`, timeout 1800s, 1 nouvel essai) s'exécute dans l'image propre de Mattermost après `db-init`, avant que le site ne soit créé ou mis à jour. Si la base de données possède déjà des utilisateurs, il ne modifie rien. Sinon, il démarre Mattermost sur une adresse que seul le job peut atteindre et crée l'administrateur système `admin` (e-mail `admin@example.com`) avec le mot de passe provenant de Secret Manager. Toute réponse incertaine fait échouer le job, et par conséquent le déploiement.

Les jobs que vous ajoutez s'exécutent en parallèle des jobs intégrés ; un job portant le même nom remplace le job intégré.

---

## 6. Sondes de santé {#6-health-probes}

`Mattermost_Common` déclare des variables `startup_probe`/`liveness_probe` qui ciblent par défaut le point de terminaison `/api/v4/system/ping`. Ce point de terminaison fait partie de l'API REST de Mattermost et renvoie `HTTP 200` lorsque le serveur est entièrement initialisé, connecté à la base de données et prêt à traiter les requêtes.

Il s'agit d'un signal de santé plus précis que le sondage du chemin racine (`/`) : le point de terminaison de ping valide que Mattermost s'est connecté avec succès à PostgreSQL et a achevé toutes les migrations de schéma en attente.

| Sonde | Chemin | Délai initial | Timeout | Période | Seuil d'échec | Objectif |
|---|---|---|---|---|---|---|
| **Démarrage (Startup)** | `/api/v4/system/ping` | 30s | 10s | 10s | 30 | Alloue jusqu'à 330 secondes au total pour que Mattermost termine la migration de la base de données et s'initialise. Un seuil généreux s'adapte à la création du schéma lors du premier lancement sur une base de données fraîche. |
| **Vivacité (Liveness)** | `/api/v4/system/ping` | 30s | 5s | 30s | 3 | Redémarre le conteneur si Mattermost ne répond plus ou perd sa connexion à la base de données. |

**Ce tableau correspond à la valeur par défaut de la variable propre à `Mattermost_Common`, et non à ce que chaque plateforme déploie réellement.** `Mattermost_GKE` transmet `startup_probe`/`liveness_probe` tels quels, de sorte que GKE utilise bien ces chemins et valeurs par défaut. `Mattermost_CloudRun`, en revanche, déclare ses **propres** variables `startup_probe`/`liveness_probe` qui ciblent par défaut `path = "/"` — cette valeur par défaut remplace silencieusement celle de `Mattermost_Common` lorsqu'elle est transmise dans `mattermost.tf`, si bien que **les véritables sondes déployées de Cloud Run ciblent par défaut le chemin racine, et non `/api/v4/system/ping`**, à moins que l'opérateur ne les remplace explicitement (voir `docs/modules/Mattermost_CloudRun.md` §C).

`Mattermost_CloudRun` et `Mattermost_GKE` déclarent également chacune des variables `startup_probe_config`/`health_check_config` distinctes. Celles-ci ne constituent **pas** une autre manière de configurer les mêmes sondes et ne ciblent **pas** par défaut les mêmes chemins que le tableau ci-dessus — elles sont inactives pour Mattermost sur les deux plateformes, connectées uniquement au préréglage de repli interne et inutilisé de chaque module de socle (`cloudrunapp` de `App_CloudRun` / `gkeapp` de `App_GKE`). Les remplacer n'a aucun effet sur le service ou le pod déployé ; utilisez plutôt `startup_probe`/`liveness_probe`.

Par ailleurs, la sortie `config` de ce module définit également une troisième clé, `readiness_probe` (codée en dur à `path = "/api/v4/system/ping"` dans `main.tf`), qui est également inactive — ni `App_CloudRun` ni `App_GKE` ne lit un champ `readiness_probe` de la configuration de l'application, elle n'a donc aucun effet à l'exécution sur l'une ou l'autre des plateformes.

---

## 7. Scripts et image de conteneur {#7-scripts-and-container-image}

Tous les fichiers de support se trouvent dans `scripts/`. Le répertoire `scripts/` est utilisé comme contexte de build Docker.

### `Dockerfile` {#dockerfile}
Encapsule l'image officielle Mattermost, `FROM ${MM_IMAGE}:${MM_VERSION}` :
- Deux arguments de build : `MM_IMAGE` (par défaut `mattermost/mattermost-team-edition` ; les wrappers définissent `mattermost/mattermost-enterprise-edition` lorsque `edition = "enterprise"`) et `MM_VERSION` (par défaut `9.11.2`).
- Bascule vers `root` uniquement pour installer l'encapsuleur du point d'entrée, puis revient à l'uid `mattermost` intégré de l'image (`2000`).
- Copie `entrypoint.sh` vers `/usr/local/bin/mm-entrypoint.sh` et l'utilise comme `ENTRYPOINT` — cet encapsuleur mappe les variables `DB_*` du socle dans `MM_SQLSETTINGS_DATASOURCE` avant de démarrer le serveur ; tous les autres paramètres `MM_*` sont injectés directement en tant que variables d'environnement.
- Expose le port `8065` (HTTP).

### `db-init.sh` {#db-initsh}
Crée la base de données et l'utilisateur PostgreSQL avant le premier démarrage de Mattermost :
1. Résout la connexion PostgreSQL à partir de `DB_HOST` (chemin du socket Unix pour Auth Proxy, ou nom d'hôte TCP).
2. Se connecte en utilisant `ROOT_PASSWORD` ou se replie sur l'authentification par pair (peer authentication) si le mot de passe root n'est pas disponible.
3. Crée l'utilisateur applicatif avec `DB_PASSWORD` provenant de Secret Manager.
4. Crée la base de données `mattermost` appartenant à l'utilisateur applicatif.
5. Vérifie la connectivité en tant qu'utilisateur applicatif.
6. Signale à Cloud SQL Proxy de s'arrêter proprement.

---

## 8. Différences spécifiques à la plateforme {#8-platform-specific-differences}

| Aspect | Mattermost CloudRun | Mattermost GKE |
|---|---|---|
| **`min_instance_count` par défaut** | `1` — empêche la mise à l'échelle à zéro de déconnecter les sessions WebSocket. | `1` — au moins un pod en cours d'exécution en permanence. |
| **`max_instance_count` par défaut** | `5` | `5` |
| **Chemin de la sonde de santé** | `/` (valeur par défaut du module Cloud Run) ; à remplacer par `/api/v4/system/ping` pour un signal précis. | `/api/v4/system/ping` — le module GKE utilise par défaut le point de terminaison de santé précis de Mattermost. |
| **Connectivité Cloud SQL** | Socket Unix Auth Proxy via `enable_cloudsql_volume = true` (par défaut). | `enable_cloudsql_volume = true` par défaut également dans GKE — mais cela injecte un sidecar `cloud-sql-proxy` écoutant sur le port TCP `127.0.0.1`, et non un socket Unix ; `entrypoint.sh` se connecte via cette adresse TCP de bouclage (loopback). |
| **Stockage de fichiers** | Volumes GCS FUSE (`gcs_volumes`) ou NFS. GCS FUSE est recommandé pour Cloud Run. | Volumes GCS FUSE via le pilote CSI (`gcs_volumes`) ou NFS. GCS FUSE ou StatefulSet PVC pour GKE. |
| **Timeout WebSocket** | Le timeout maximal de requête de 60 minutes de Cloud Run limite la durée de vie des WebSocket. Définissez `timeout_seconds = 3600`. | Aucune contrainte de timeout — les connexions GKE persistent indéfiniment. Meilleur choix pour la production. |
| **Affinité de session** | Non applicable à Cloud Run (sans serveur). | `session_affinity = "ClientIP"` par défaut — requis pour des sessions d'administration Mattermost cohérentes entre les réplicas de pods. |
| **`site_url`** | Optionnel — laissé vide, il est dérivé au démarrage à partir de l'URL du service Cloud Run. À définir lorsque vous hébergez Mattermost sur un domaine personnalisé. | Optionnel — laissé vide, il est dérivé au démarrage à partir de l'URL de l'équilibreur de charge. À définir lorsque vous hébergez Mattermost sur un domaine personnalisé. |

---

## 9. Sélection de l'édition {#9-edition-selection}

La variable `edition` est déclarée sur les **modules encapsuleurs** (`Mattermost_CloudRun`, `Mattermost_GKE`), et non sur `Mattermost_Common` — voir §3. Lorsque `edition = "enterprise"`, l'encapsuleur remplace l'argument de build `MM_IMAGE` du build personnalisé par `mattermost/mattermost-enterprise-edition`, de sorte que le Dockerfile construit `FROM` l'image Enterprise (voir §7). `BuildEnterpriseReady` dans `/api/v4/config/client` confirme quelle édition est en cours d'exécution.

| `edition` | Image | Remarques |
|---|---|---|
| `"team"` (par défaut) | `mattermost/mattermost-team-edition:<version>` | Gratuit. Prend en charge un nombre illimité d'utilisateurs avec la messagerie standard, les canaux, les intégrations et les webhooks. |
| `"enterprise"` | `mattermost/mattermost-enterprise-edition:<version>` | Nécessite une clé de licence payante. Déverrouille la synchronisation LDAP/AD, le SSO SAML, les contrôles de conformité avancés, la rétention personnalisée, le clustering HA multi-région et les fonctionnalités de sécurité d'entreprise. |

Pour activer les fonctionnalités Enterprise, définissez `edition = "enterprise"` et fournissez la clé de licence via `environment_variables` :

```hcl
edition = "enterprise"

environment_variables = {
  MM_LicenseKey = "your-enterprise-licence-key"
}
```

Ou utilisez `secret_environment_variables` pour éviter de stocker la clé de licence en texte clair :

```hcl
secret_environment_variables = {
  MM_LicenseKey = "mattermost-licence-key"
}
```

---

## 10. Modèle d'implémentation {#10-implementation-pattern}

L'exemple suivant illustre la manière dont `Mattermost_CloudRun` instancie `Mattermost_Common` :

```hcl
module "mattermost_app" {
  source = "../Mattermost_Common"

  application_version    = var.application_version
  db_name                = var.db_name
  db_user                = var.db_user
  cpu_limit              = var.cpu_limit
  memory_limit           = var.memory_limit
  description            = var.description
  startup_probe          = var.startup_probe
  liveness_probe         = var.liveness_probe
  enable_cloudsql_volume = var.enable_cloudsql_volume
  gcs_volumes            = var.gcs_volumes
  site_url               = var.site_url
  enable_redis           = var.enable_redis
  redis_host             = var.redis_host
  redis_port             = var.redis_port
  redis_auth             = var.redis_auth
  environment_variables  = var.environment_variables
  initialization_jobs    = var.initialization_jobs
}

locals {
  mattermost_module = merge(
    module.mattermost_app.config,
    # ... container_image/container_port/container_resources overrides
    # edition = "enterprise" -> container_build_config.build_args.MM_IMAGE =
    #   "mattermost/mattermost-enterprise-edition"
  )
  application_modules    = { mattermost = local.mattermost_module }
  module_env_vars        = {}
  module_secret_env_vars = module.mattermost_app.secret_ids  # {}
  module_storage_buckets = module.mattermost_app.storage_buckets  # [{ name_suffix = "data" }]
  scripts_dir            = abspath("${module.mattermost_app.path}/scripts")
}

module "app_cloudrun" {
  source = "../App_CloudRun"

  application_config     = local.application_modules
  module_storage_buckets = local.module_storage_buckets
  scripts_dir            = local.scripts_dir
  # ... other inputs
}
```

Principales différences par rapport au modèle de Ghost Common :
- `module_secret_env_vars` est toujours vide (`{}`) — Mattermost gère ses propres secrets en interne.
- `module_storage_buckets` est un seau `data` unique, transmis tel quel depuis la sortie de `Mattermost_Common` — contrairement à la plupart des modules Common, le seau est déclaré dans Common plutôt que dans l'encapsuleur.
- `edition` n'est **pas** transmis du tout à `module "mattermost_app"` — il existe uniquement sur le module encapsuleur et est consommé localement pour remplacer l'argument `MM_IMAGE` du build. Les variables Redis, en revanche, sont bel et bien transmises à `Mattermost_Common`.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Mattermost sur Google Cloud Run](Mattermost_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Module Mattermost GKE — Guide de configuration](Mattermost_GKE.md) — cette configuration déployée sur GKE.
