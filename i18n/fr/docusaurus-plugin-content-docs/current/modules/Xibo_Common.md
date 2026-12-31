---
title: "Module de configuration partagée Xibo Common"
description: "Référence de configuration partagée pour le module Xibo — paramètres de la couche application consommés par le déploiement GKE Autopilot."
---

<!-- translated-from: docs/modules/Xibo_Common.md @ 2ea88681 sha256:4c07eab0c830 -->

# Module de configuration partagée Xibo Common {#xibo-common-shared-configuration-module}

Le module `Xibo Common` définit la configuration du CMS d'affichage dynamique Xibo pour l'écosystème RAD Modules. Il s'agit d'un **module de configuration pur** — il ne crée aucune ressource GCP et produit une sortie `config` consommée par le module wrapper de plateforme `Xibo GKE`.

## 1. Vue d'ensemble {#1-overview}

**Objectif** : centraliser toute la configuration spécifique à Xibo — l'image de conteneur personnalisée construite à partir de la version officielle ghcr.io, les paramètres de la base de données MySQL 8.0, les corrections d'environnement nécessaires derrière un ingress de terminaison TLS et face à Cloud SQL, les sondes de santé et le job `db-init` — dans un seul module.

**Architecture** :

```
Layer 3: Application Wrapper
└── Xibo_GKE  ── instantiates Xibo_Common
                           ↓
              Xibo_Common (this module)
              Creates: (no GCP resources)
              Produces: config, secret_ids, secret_values, storage_buckets, path
                           ↓
Layer 2: Platform Module
└── App_GKE       (Kubernetes deployment)
                           ↓
Layer 1: App_Common (networking, database, storage, secrets, IAM)
```

Il n'y a pas de variante Cloud Run : la médiathèque de Xibo a besoin d'un système de fichiers POSIX (Apache la sert avec XSendFile), ce qui pointe vers un volume persistant sur GKE plutôt que vers un stockage objet.

**Caractéristiques clés** :
- **Image provenant de ghcr.io, et non de Docker Hub.** `docker.io/xibosignage/xibo-cms` est abandonné — son tag le plus récent est `release23` (07/05/2023) et Xibo 4.x n'y a jamais été publié.
- **MySQL 8.0** (`database_type = "MYSQL_8_0"`), atteint sur **TCP** via l'IP privée de l'instance.
- **Installation entièrement non interactive.** Le propre entrypoint de Xibo crée la base de données si elle est absente et exécute l'installation/mise à jour phinx à chaque démarrage. Il n'y a pas de job de schéma.
- **Un secret d'application.** Le mot de passe du premier administrateur, généré et stocké dans Secret Manager en tant que `secret-<prefix>-<application_name>-admin-password`.
- **Les sondes sont fournies par le wrapper.** `Xibo_GKE` transmet ses sondes `/clock` dans les champs `startup_probe`/`liveness_probe` de ce module.

---

## 2. Sorties {#2-outputs}

### `config` {#config}
L'objet de configuration d'application transmis à `App_GKE` via `application_config`.

| Champ | Valeur / Description |
|---|---|
| `app_name` | `var.application_name` (valeur par défaut `"xibo"`) |
| `application_version` | `var.application_version` (valeur par défaut `"release-4.5.2"`) |
| `display_name` / `description` | `var.display_name` / `var.description` |
| `container_image` | `"ghcr.io/xibosignage/xibo-cms"` |
| `image_source` | `"custom"` |
| `enable_image_mirroring` | `var.enable_image_mirroring` (valeur par défaut `true`) |
| `container_build_config` | `enabled = true`, `dockerfile_path = "Dockerfile"`, `context_path = scripts/`, `build_args = { XIBO_VERSION = var.application_version }` — un argument spécifique à l'application, de sorte que le paramètre générique `APP_VERSION` du socle ne peut pas l'ignorer |
| `container_port` | `80` — Apache ; l'entrypoint ne lit jamais `$PORT` |
| `database_type` | `"MYSQL_8_0"` |
| `db_name` / `db_user` | `var.db_name` / `var.db_user` (valeur par défaut `"xibo"` / `"xibo"`) |
| `enable_cloudsql_volume` | `false` (en dur — Xibo se connecte via TCP) |
| `cloudsql_volume_mount_path` | `"/cloudsql"` |
| `gcs_volumes` | `var.gcs_volumes`, normalisé |
| `container_resources` | `cpu_limit = var.cpu_limit` (`"1000m"`), `memory_limit = var.memory_limit` (`"2Gi"`), demande `null` |
| `min_instance_count` / `max_instance_count` | `var.min_instance_count` (`1`) / `var.max_instance_count` (`3`) |
| `environment_variables` | Valeurs par défaut du module (voir la section 4) fusionnées avec `var.environment_variables` |
| `secret_environment_variables` | `var.secret_environment_variables` |
| `enable_mysql_plugins` / `mysql_plugins` | `false` / `[]` |
| `initialization_jobs` | Job par défaut `db-init` et vos propres jobs — voir la section 5 |
| `startup_probe` / `liveness_probe` | `var.startup_probe` / `var.liveness_probe` — voir la section 6 |

### `secret_ids` {#secret_ids}

Associe `XIBO_ADMIN_PASSWORD` à son secret Secret Manager.

### `secret_values` (sensible) {#secret_values-sensitive}

La même clé avec la valeur générée, transmise directement afin qu'un premier déploiement n'attende pas Secret Manager.

### `storage_buckets` {#storage_buckets}
Un bucket : `name_suffix = "storage"`, `STANDARD`, `force_destroy = true`, versionnement désactivé, `public_access_prevention = "enforced"`. `Xibo_GKE` le transmet en tant que `module_storage_buckets`, de sorte qu'il est créé aux côtés du propre bucket par défaut `data` du wrapper. Xibo ne le lit ni ne l'écrit.

### `path` {#path}
Le répertoire du module, utilisé par le wrapper pour localiser `scripts/`.

---

## 3. Variables d'entrée {#3-input-variables}

### Application {#application}

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `application_name` | `string` | `"xibo"` | Nom de l'application. |
| `application_version` | `string` | `"release-4.5.2"` | Tag d'image sur `ghcr.io/xibosignage/xibo-cms`. La valeur du wrapper l'emporte. Épinglez une version exacte. |
| `display_name` | `string` | `"Xibo CMS"` | Nom d'affichage. (`Xibo_GKE` transmet son propre `application_display_name`, dont la valeur par défaut est `"Wiki.js"`.) |
| `description` | `string` | `"Xibo — open-source digital signage CMS: layouts, playlists, scheduling and media distribution to player devices."` | Description. |
| `db_name` | `string` | `"xibo"` | Nom de la base de données MySQL. |
| `db_user` | `string` | `"xibo"` | Utilisateur MySQL. |
| `cpu_limit` | `string` | `"1000m"` | Limite de CPU. |
| `memory_limit` | `string` | `"2Gi"` | Limite de mémoire. |
| `min_instance_count` | `number` | `1` | Réplicas minimums. |
| `max_instance_count` | `number` | `3` | Réplicas maximums. |
| `php_memory_limit` | `string` | `"512M"` | `CMS_PHP_MEMORY_LIMIT` et `CMS_PHP_CLI_MEMORY_LIMIT`. Non exposé par `Xibo_GKE` ; contournement via `environment_variables`. |
| `environment_variables` | `map(string)` | `{}` | Fusionné **par-dessus** les valeurs par défaut du module. |
| `secret_environment_variables` | `map(string)` | `{}` | Références Secret Manager. |
| `enable_image_mirroring` | `bool` | `true` | Met en miroir l'image dans Artifact Registry. |
| `gcs_volumes` | `list(object)` | `[]` | Montages GCS Fuse. Ne convient pas pour la bibliothèque. |
| `initialization_jobs` | `list(object)` | `[]` | Jobs personnalisés ; si vide, utilise `db-init`. |
| `startup_probe` / `liveness_probe` | `object` | voir la section 6 | Sondes de conteneur. |

### Déclarées mais non utilisées {#declared-but-unused}

`deployment_id_suffix`, `service_url`, `admin_username`, `admin_email`, `tenant_id` (validées, mais non utilisées par ailleurs), `enable_cloudsql_volume` (la configuration intègre `false` en dur) et `enable_gcs_storage_volume` sont déclarées pour des raisons de cohérence d'interface mais ne sont pas lues par `main.tf`. `admin_username` ne crée ni ne renomme aucun compte : l'image initialise un utilisateur `xibo_admin` fixe lors de la première installation.

---

## 4. Variables d'environnement {#4-environment-variables}

### Définies dans `config.environment_variables` {#set-in-configenvironment_variables}

| Variable | Valeur | Objectif |
|---|---|---|
| `MYSQL_PORT` | `"3306"` | Port de la base de données. |
| `MYSQL_ATTR_SSL_VERIFY_SERVER_CERT` | `"false"` | L'image intègre `true` avec `MYSQL_ATTR_SSL_CA=none` — vérification exigée sans aucune AC avec laquelle vérifier — de sorte que PDO refuse la connexion telle quelle. Cloud SQL sur l'IP privée ne présente aucun certificat que le conteneur puisse vérifier ; la plage privée du VPC constitue la limite protégeant ce trafic. |
| `CMS_PHP_COOKIE_SECURE` | `"On"` | L'image intègre `Off`. L'ingress termine le protocole TLS et le conteneur ne voit que le HTTP, il ne définirait donc jamais cela lui-même. |
| `CMS_PHP_MEMORY_LIMIT` | `var.php_memory_limit` (`"512M"`) | La limite de téléchargement de 2 Go fournie, associée à une limite de mémoire PHP de 256 Mo, échoue lors de l'importation de mises en page volumineuses. |
| `CMS_PHP_CLI_MEMORY_LIMIT` | `var.php_memory_limit` | Idem, pour PHP CLI. |

### Définies par `scripts/entrypoint.sh` au démarrage {#set-by-scriptsentrypointsh-at-start-up}

| Variable | Valeur |
|---|---|
| `MYSQL_HOST` | `$DB_IP` — l'IP privée. `DB_HOST` peut être un répertoire de sockets, que Xibo ne peut pas utiliser. |
| `MYSQL_PORT` | `${DB_PORT:-3306}` |
| `MYSQL_DATABASE` / `MYSQL_USER` / `MYSQL_PASSWORD` | `$DB_NAME` / `$DB_USER` / `$DB_PASSWORD` |
| `CMS_SERVER_NAME` | Uniquement lorsqu'il n'est pas défini ou vaut `localhost` : l'hôte du premier des éléments `CLOUDRUN_SERVICE_URL`, `GKE_SERVICE_URL`, `SERVICE_URL` qui est défini, avec `http://`/`https://` supprimés. |

L'entrypoint se termine immédiatement si `DB_IP`, `DB_NAME`, `DB_USER` ou `DB_PASSWORD` n'est pas défini, affiche une ligne `[startup]` avec l'adresse de terminaison de la base de données, `server_name` et `XMR_HOST`, puis exécute un `exec` sur le composant `/entrypoint.sh` du fournisseur. Il est à noter que sans le compagnon XMR de Xibo (non déployé par ce module), les players effectuent un **polling** plutôt que de recevoir des mises en cache poussées.

---

## 5. Job d'initialisation {#5-initialization-job}

Un job `db-init` s'exécute par défaut (lorsque `initialization_jobs = []`) :

| Champ | Valeur |
|---|---|
| Image | `mysql:8.0-debian` |
| Script | `scripts/db-init.sh` |
| Secrets requis | `DB_PASSWORD`, `ROOT_PASSWORD` (tous deux injectés par le socle ; également lus depuis `/mnt/secrets-store/` lorsque le montage CSI est présent) |
| `execute_on_apply` | `true` |
| CPU / Mémoire | `1000m` / `512Mi` |
| Délai d'expiration / essais | 600s / 3 |

Comportement de `db-init.sh` :
1. Utilise un socket Unix Cloud SQL si un tel fichier apparaît sous `/cloudsql` dans les 30 secondes ; sinon, se connecte via TCP à `DB_IP` (ou à un `DB_HOST` sans socket), en attendant le port 3306.
2. Ajoute `--get-server-public-key` sur TCP afin que la valeur par défaut `caching_sha2_password` de Cloud SQL MySQL 8 fonctionne.
3. Crée l'utilisateur de l'application s'il est absent et (ré)initialise son mot de passe à `DB_PASSWORD`.
4. Crée la base de données si elle est absente et accorde à l'utilisateur tous les privilèges sur celle-ci.
5. Vérifie que l'utilisateur de l'application peut se connecter (ce qui amorce également le cache `caching_sha2_password`).
6. Demande à tout conteneur secondaire (sidecar) Cloud SQL Proxy de s'arrêter (`/quitquitquit`, puis `SIGKILL`) afin que le job se termine.

Xibo installe ensuite lui-même son schéma au premier démarrage. Les jobs que vous ajoutez s'exécutent parallèlement aux jobs intégrés ; un job portant le même nom remplace le job intégré. Les jobs personnalisés ont par défaut un délai d'expiration de 1 200 s.

---

## 6. Sondes de santé {#6-health-probes}

| Sonde | Valeur par défaut `Xibo_Common` | Telle que déployée par `Xibo_GKE` (valeur par défaut du wrapper) |
|---|---|---|
| Démarrage (Startup) | HTTP `/`, délai 30s, timeout 10s, période 15s, 20 échecs | HTTP `/login`, délai 60s, timeout 5s, période 10s, 3 échecs |
| Vivacité (Liveness) | HTTP `/`, délai 60s, timeout 10s, période 30s, 3 échecs | HTTP `/login`, délai 60s, timeout 5s, période 30s, 3 échecs |

Xibo ne fournit aucun point de terminaison de santé. `/` répond par une redirection 302 vers `/login` ; `/login` renvoie 200 et prouve que le CMS s'est rendu. La sonde générique `/healthz` du socle renvoie 404 et ne doit pas être utilisée.

---

## 7. Scripts et image de conteneur {#7-scripts-and-container-image}

Tous les fichiers de support se trouvent dans `scripts/`, qui constitue le contexte de build Docker.

### `Dockerfile` {#dockerfile}
- `ARG XIBO_VERSION=release-4.5.2`, `FROM ghcr.io/xibosignage/xibo-cms:${XIBO_VERSION}`.
- Copie `entrypoint.sh` vers `/cloud-entrypoint.sh` et en fait l'élément `ENTRYPOINT`. L'image du fournisseur n'a pas de `ENTRYPOINT` (son `CMD` est `/entrypoint.sh`), de sorte que le wrapper s'exécute en premier, puis exécute un `exec` sur le script du fournisseur.
- Un nouveau build sous un tag inchangé ne produit aucun diff Terraform et par conséquent aucun déploiement — épinglez des versions exactes.

### `xibo-db.php` et `patch-start-script.php` {#xibo-dbphp-and-patch-start-scriptphp}

Le propre script de démarrage de Xibo attribue un mot de passe publiquement connu à un nouveau site. Il considère également toute requête échouée comme « non installé » : si la première requête échoue et que les suivantes réussissent, il réinitialise le nom et le mot de passe de l'utilisateur 1 et remplace la clé avec laquelle les écrans se connectent. Pendant la construction de l'image, `patch-start-script.php` demande plutôt à `xibo-db.php` ce qui suit :

- Seule l'erreur « la table n'existe pas » compte comme une nouvelle installation.
- Toute autre erreur fait l'objet de nouvelles tentatives pendant 5 minutes (`XIBO_DB_WAIT_SECONDS`). Ensuite, le démarrage s'arrête et rien n'est modifié.
- L'utilisateur 1 récupère le mot de passe généré s'il possède toujours la valeur par défaut publique.

Le build échoue si Xibo modifie les lignes en cours de remplacement.

### `entrypoint.sh` {#entrypointsh}
Mappe les variables `DB_*` du socle sur les noms `MYSQL_*` de Xibo et dérive `CMS_SERVER_NAME` (voir la section 4).

### `db-init.sh` {#db-initsh}
Crée l'utilisateur MySQL et la base de données (voir la section 5).

---

## 8. La médiathèque {#8-the-media-library}

`/var/www/cms/library` est le répertoire qui compte : l'entrypoint de Xibo l'enregistre en tant que paramètre `LIBRARY_LOCATION`, et il contient tous les médias téléchargés ainsi que `certs/` (les clés de signature OAuth des players), `brand/`, `playersoftware/` et `temp/`. Apache le sert via XSendFile, qui nécessite de véritables sémantiques POSIX, de sorte que `Xibo_GKE` y monte le disque NFS partagé (ou son propre disque), et non GCS Fuse.

`Xibo_Common` ne déclare lui-même aucun volume pour ce chemin ; le PVC provient des variables `stateful_pvc_*` du wrapper, et avec les valeurs par défaut de `Xibo_GKE` (`stateful_pvc_enabled = null`, `stateful_pvc_mount_path = "/data"`), rien n'y est monté. Consultez le [guide Xibo sur GKE](Xibo_GKE.md#group-7-stateful-workloads) pour connaître les paramètres permettant de le rendre persistant.

---

## 9. Modèle d'implémentation {#9-implementation-pattern}

`Xibo_GKE` instancie `Xibo_Common` de la manière suivante (abrégé) :

```hcl
module "xibo_app" {
  source = "../Xibo_Common"

  application_name             = var.application_name
  application_version          = var.application_version
  display_name                 = var.application_display_name
  db_name                      = var.application_database_name
  db_user                      = var.application_database_user
  environment_variables        = var.environment_variables
  cpu_limit                    = var.container_resources.cpu_limit
  memory_limit                 = var.container_resources.memory_limit
  min_instance_count           = var.min_instance_count
  max_instance_count           = var.max_instance_count
  gcs_volumes                  = var.gcs_volumes
  initialization_jobs          = var.initialization_jobs
  startup_probe                = var.startup_probe_config
  liveness_probe               = var.health_check_config
  secret_environment_variables = var.secret_environment_variables
  # ... other inputs
}

module "app_gke" {
  source = "../App_GKE"

  application_config     = { xibo = local.xibo_module }
  module_secret_env_vars = {}
  module_storage_buckets = module.xibo_app.storage_buckets
  scripts_dir            = abspath("${module.xibo_app.path}/scripts")
  # ... other inputs
}
```

<!-- related-guides -->

## Guides associés {#related-guides}

- [Module Xibo pour GKE — Guide de configuration](Xibo_GKE.md) — cette configuration déployée sur GKE.
- [Lab pratique : Xibo sur GKE Autopilot](../labs/Xibo_GKE.md) — déployez-le et exploitez-le étape par étape.
