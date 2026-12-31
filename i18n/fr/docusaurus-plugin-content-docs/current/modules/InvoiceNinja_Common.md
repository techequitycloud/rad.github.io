---
title: "InvoiceNinja Common Shared Configuration Module"
description: "Référence de configuration partagée pour le module InvoiceNinja — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/InvoiceNinja_Common.md @ 3ab7d334 sha256:3637996f0292 -->

# InvoiceNinja Common Shared Configuration Module {#invoiceninja-common-shared-configuration-module}

Le module `InvoiceNinja Common` définit la configuration de l'application Invoice Ninja pour l'écosystème RAD Modules. Il s'agit d'un **module de configuration pure** — il ne crée aucune ressource GCP directement et produit une sortie `config` consommée par les modules encapsuleurs spécifiques à chaque plateforme (`InvoiceNinja CloudRun` et `InvoiceNinja GKE`).

## 1. Vue d'ensemble {#1-overview}

**Objectif** : centraliser toute la configuration spécifique à Invoice Ninja (image de conteneur, configuration de la base de données MySQL 8.0, mappage des variables d'environnement, sondes de santé, bucket de stockage, secrets générés automatiquement et définitions des jobs d'initialisation) dans un module unique partagé par les déploiements Cloud Run et GKE.

**Architecture** :

```
Layer 3: Application Wrappers
├── InvoiceNinja_CloudRun  ──┐
└── InvoiceNinja_GKE       ──┤── instantiate InvoiceNinja_Common
                              ↓
               InvoiceNinja_Common (this module)
               Creates: APP_KEY secret in Secret Manager
               Produces: config, secret_ids, storage_buckets, path
                              ↓
Layer 2: Platform Modules
├── App_CloudRun  (serverless deployment)
└── App_GKE       (Kubernetes deployment)
                              ↓
Layer 1: App_Common (networking, database, storage, secrets, IAM)
```

**Caractéristiques clés** :
- L'un des rares modules de l'écosystème à utiliser **MySQL 8.0** au lieu de PostgreSQL. L'application Laravel d'Invoice Ninja ne prend en charge que MySQL.
- **Génère automatiquement le secret `APP_KEY`** — une clé de chiffrement Laravel aléatoire de 32 octets encodée en base64, stockée dans Secret Manager en tant que `base64:<value>`. Celle-ci est générée une seule fois lors du premier apply et n'est pas régénérée lors des apply ultérieurs.
- **Génère la clé de l'adresse `/webcron`** lorsque `enable_webcron = true` (Cloud Run uniquement), afin que Cloud Scheduler puisse exécuter les tâches planifiées d'Invoice Ninja.
- Définit **deux jobs d'initialisation** (`db-init` et `artisan-migrate`) qui s'exécutent séquentiellement lors du déploiement.
- Configure la **génération de PDF snappdf** avec Chromium inclus dans le conteneur `invoiceninja/invoiceninja:5.14.1-1`.
- Définit `TRUSTED_PROXIES` au démarrage, afin qu'Invoice Ninja voie l'adresse de chaque visiteur et `https`.
- Supprime `X-Forwarded-Host`, que Google n'envoie jamais et qu'un visiteur peut manipuler : les liens dans les e-mails de mot de passe portent toujours le nom du site lui-même.

---

## 2. Sorties {#2-outputs}

### `config` {#config}
L'objet de configuration de l'application transmis au module de plateforme via `application_config`.

| Champ | Valeur / Description |
|---|---|
| `app_name` | `"invoiceninja"` |
| `application_version` | La version installée. `latest` et `5` deviennent `5.14.1-1` |
| `container_image` | `"invoiceninja/invoiceninja:<application_version>"` — l'image Docker Hub publique, utilisée comme base de `FROM` Dockerfile pour le build personnalisé du module Common |
| `image_source` | `"custom"` dans la propre configuration de `InvoiceNinja_Common` (un wrapper Cloud Build léger ajoutant nginx + un correctif de socket Unix Cloud SQL à `config/database.php` — voir `container_build_config` ci-dessous). `InvoiceNinja_CloudRun` et `InvoiceNinja_GKE` définissent tous deux leur propre variable `container_image_source` sur `"prebuilt"`, ce qui surcharge cette valeur dans la configuration finale fusionnée, sauf si l'appelant du wrapper transmet explicitement `"custom"` |
| `container_build_config` | `{ enabled = true, dockerfile_path = "Dockerfile", context_path = "<module>/scripts", build_args = { APP_VERSION = application_version } }` — ne prend effet que lorsque le paramètre `image_source` du wrapper prend la valeur `"custom"` |
| `container_port` | `80` — Invoice Ninja utilise nginx sur le port 80 |
| `database_type` | `"MYSQL_8_0"` — Invoice Ninja nécessite MySQL 8.0+ |
| `db_name` | Nom de la base de données (par défaut : `"invoiceninja"`) |
| `db_user` | Utilisateur de la base de données (par défaut : `"invoiceninja"`) |
| `enable_cloudsql_volume` | Indique s'il faut monter le sidecar Cloud SQL Auth Proxy (par défaut : `true`) |
| `cloudsql_volume_mount_path` | `"/cloudsql"` |
| `gcs_volumes` | Liste des montages de volume GCS Fuse (vides par défaut) |
| `container_resources` | CPU : `2000m`, mémoire : `2Gi` — la génération de PDF par Chromium nécessite des ressources importantes |
| `environment_variables` | Transmis depuis `var.environment_variables` et fusionné avec les valeurs par défaut spécifiques à Invoice Ninja (voir la section 4) |
| `secret_environment_variables` | Contient les références `APP_KEY` et `UPDATE_SECRET`, `WEBCRON_SECRET` lorsque `enable_webcron = true`, ainsi que des secrets supplémentaires provenant de `var.secret_environment_variables` |
| `initialization_jobs` | Jobs `db-init` + `artisan-migrate` par défaut ou surcharge personnalisée (voir la section 5) |
| `startup_probe` | HTTP `GET /`, délai initial de 90 s, délai d'expiration de 10 s, période de 15 s, seuil d'échec de 30 |
| `liveness_probe` | HTTP `GET /`, délai initial de 120 s, délai d'expiration de 10 s, période de 30 s, seuil d'échec de 3 |

### `secret_ids` {#secret_ids}
Une map contenant les ID de secrets Secret Manager pour les secrets créés par ce module :

| Clé | Description |
|---|---|
| `APP_KEY` | Clé de chiffrement de l'application Laravel. ID du secret au format `projects/PROJECT_ID/secrets/APP_KEY_SECRET_NAME`. |
| `UPDATE_SECRET` | Clé qui protège la page `/update`. |
| `WEBCRON_SECRET` | Clé de l'adresse `/webcron`. Le nom du secret se termine par `-webcron-secret`. Présent uniquement lorsque `enable_webcron = true`. |

> **Remarque :** Contrairement à la plupart des modules où `secret_ids` est transmis via `module_secret_env_vars` dans le bloc `main.tf` du wrapper, le secret `APP_KEY` pour Invoice Ninja est câblé directement à l'intérieur de `InvoiceNinja Common` dans le champ `config.secret_environment_variables`. Le wrapper n'a pas besoin de gérer ce secret séparément.

### `webcron_secret` {#webcron_secret}
La clé de l'adresse `/webcron` (sensible), pour le job Cloud Scheduler de `InvoiceNinja_CloudRun`. Vide lorsque `enable_webcron = false`.

### `storage_buckets` {#storage_buckets}
Une liste de configurations de bucket GCS à provisionner par le module de plateforme :

| Champ | Valeur |
|---|---|
| `name_suffix` | `"storage"` |
| `location` | Région de déploiement |
| `storage_class` | `"STANDARD"` |
| `versioning_enabled` | `false` |
| `lifecycle_rules` | `[]` |
| `public_access_prevention` | `"enforced"` |

### `path` {#path}
Le chemin absolu vers le répertoire du module, utilisé par les modules encapsuleurs pour localiser le répertoire `scripts/`.

---

## 3. Input Variables {#3-input-variables}

### Application {#application}

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `project_id` | `string` | — | ID du projet GCP. Requis pour la création de ressources Secret Manager. |
| `resource_prefix` | `string` | — | Préfixe utilisé pour nommer les ressources Secret Manager. |
| `application_name` | `string` | `"invoiceninja"` | Nom de l'application. Utilisé comme base pour le nommage des ressources. |
| `display_name` | `string` | `"Invoice Ninja"` | Nom d'application lisible par l'homme. |
| `description` | `string` | `"Invoice Ninja open-source invoicing platform"` | Description transmise aux définitions de job d'initialisation. |
| `application_version` | `string` | `"latest"` | Version à installer. `latest` et l'ancienne valeur enregistrée `5` installent la version testée 5.14.1-1. Vous pouvez également saisir une version 5.x exacte. |
| `tenant_id` | `string` | `"demo"` | Identifiant de déploiement ajouté aux noms de ressources. |
| `region` | `string` | `"us-central1"` | Région GCP pour l'emplacement du bucket de stockage. |
| `db_name` | `string` | `"invoiceninja"` | Nom de la base de données MySQL. **Ne pas modifier après le déploiement initial.** |
| `db_user` | `string` | `"invoiceninja"` | Utilisateur applicatif MySQL. |
| `cpu_limit` | `string` | `"2000m"` | Limite de CPU du conteneur transmise à `config.container_resources`. |
| `memory_limit` | `string` | `"2Gi"` | Limite de mémoire du conteneur. Minimum 2 Gi pour la génération de PDF par Chromium. |
| `min_instance_count` | `number` | `1` | Nombre minimal d'instances, transmis à `config.min_instance_count`. |
| `max_instance_count` | `number` | `3` | Nombre maximal d'instances, transmis à `config.max_instance_count`. Les variantes Cloud Run et GKE transmettent `1` par défaut : chaque conteneur exécute le planificateur d'Invoice Ninja. |
| `environment_variables` | `map(string)` | `{}` | Variables d'environnement en texte clair supplémentaires. Fusionnées avec les valeurs par défaut d'Invoice Ninja. |
| `secret_environment_variables` | `map(string)` | `{}` | Références Secret Manager supplémentaires. Fusionnées avec la référence `APP_KEY` générée automatiquement. |
| `initialization_jobs` | `list(object)` | `[]` | Jobs d'initialisation personnalisés. Une valeur vide déclenche la paire par défaut `db-init` + `artisan-migrate`. |
| `startup_probe` | `object` | voir §6 | Configuration de la sonde de santé de démarrage (startup). |
| `liveness_probe` | `object` | voir §6 | Configuration de la sonde de vivacité (liveness). |
| `invoiceninja_admin_email` | `string` | `"admin@example.com"` | Déclaré et transmis par les deux wrappers, mais **actuellement non référencé** dans `InvoiceNinja_Common` de `local.config` — n'a aucun effet sur l'environnement déployé. Le premier compte administrateur d'Invoice Ninja est créé à la place via son propre assistant `/setup` intégré à l'application. |
| `mail_from_name` | `string` | `"Invoice Ninja"` | Nom affiché pour les e-mails sortants. |
| `mail_from_address` | `string` | `"ninja@example.com"` | Adresse e-mail de l'expéditeur pour les e-mails sortants. |
| `enable_webcron` | `bool` | `false` | Crée la clé de l'adresse `/webcron` d'Invoice Ninja et la transmet à l'application, afin qu'un appelant disposant de la clé puisse exécuter le planning d'Invoice Ninja. `InvoiceNinja_CloudRun` la définit lorsque `scheduler_schedule` n'est pas vide. |

### Storage & Volumes {#storage--volumes}

| Variable | Type | Default | Description |
|---|---|---|---|
| `enable_cloudsql_volume` | `bool` | `true` | Monte le socket du sidecar Cloud SQL Auth Proxy dans le conteneur. |
| `gcs_volumes` | `list(object)` | `[]` | Montage de volumes GCS Fuse : `name`, `bucket_name`, `mount_path`, `readonly`, `mount_options`. |
| `labels` | `map(string)` | `{}` | Labels à appliquer à toutes les ressources créées. |

---

## 4. Auto-Injected Environment Variables {#4-auto-injected-environment-variables}

`InvoiceNinja Common` injecte automatiquement les variables d'environnement suivantes dans la configuration de l'application. Celles-ci sont fusionnées avec une priorité **inférieure** à celle de `var.environment_variables`, de sorte qu'un appelant (ou la saisie `environment_variables` d'un utilisateur final) **peut** surcharger n'importe laquelle d'entre elles en fournissant la même clé.

| Variable | Value | Purpose |
|---|---|---|
| `APP_ENV` | `"production"` | Mode d'environnement Laravel. |
| `APP_DEBUG` | `"false"` | Désactive la sortie de débogage Laravel en production. |
| `DB_CONNECTION` | `"mysql"` | Sélection du pilote de base de données Laravel. |
| `MAIL_MAILER` | `"smtp"` | Sélectionne le transport de messagerie SMTP. |
| `TRUSTED_PROXIES` | set at start | Défini au démarrage : les équilibreurs de charge de Google, l'adresse d'où proviennent les requêtes Cloud Run, et l'adresse publique du site elle-même. Invoice Ninja voit ainsi l'adresse de chaque visiteur et `https`. Une valeur personnalisée est conservée. |
| `PDF_GENERATOR` | `"snappdf"` | Sélectionne le moteur de rendu PDF basé sur Chromium (snappdf). |
| `SNAPPDF_EXECUTABLE_PATH` | `"/usr/bin/chromium"` | Chemin vers l'exécutable Chromium fourni à l'intérieur du conteneur `invoiceninja/invoiceninja:5.14.1-1`. |
| `REDIS_PREFIX`, `CACHE_PREFIX` | `"<resource prefix>-<application name>:"`, `"cache:"` | Sépare la file d'attente (queue), le cache et les sessions des autres sites sur la même instance Redis. |
| `LOG_CHANNEL` | `"stderr"` | Envoie les erreurs de l'application vers Cloud Logging. |
| `UPDATE_SECRET` (secret) | generated | Protège la page `/update`. Sans cela, n'importe qui peut ouvrir cette page. |
| `WEBCRON_SECRET` (secret) | generated, only with `enable_webcron = true` | Clé de l'adresse `/webcron`. Sans cela, cette adresse renvoie une erreur 403 à tout le monde. |
| `IN_USER_AGENT_SETTING` | `"1"` | Paramètre de l'application Invoice Ninja transmis sous forme de variable d'environnement. |
| `MAIL_FROM_NAME` | `var.mail_from_name` | Nom d'affichage pour les e-mails sortants d'Invoice Ninja. |
| `MAIL_FROM_ADDRESS` | `var.mail_from_address` | Adresse e-mail de l'expéditeur pour les e-mails sortants. |

La référence au secret `APP_KEY` est injectée via `secret_environment_variables` (et non `environment_variables`) — elle est résolue au moment de l'exécution par Cloud Run ou Kubernetes depuis Secret Manager.

**Détection automatique à l'exécution dans `scripts/entrypoint.sh`.** Intégré à l'image sous le nom `/usr/local/bin/platform-entrypoint.sh` (voir `scripts/Dockerfile`), ce point d'entrée s'exécute à chaque démarrage de conteneur — **à la fois** sur `InvoiceNinja_CloudRun` et `InvoiceNinja_GKE`, puisque les deux sont construits à partir des mêmes scripts `InvoiceNinja_Common` — et effectue un mappage supplémentaire au-delà du tableau ci-dessus :

- Mappe les variables `CLOUDRUN_SERVICE_URL` / `GKE_SERVICE_URL` injectées par la plateforme sur `APP_URL` lorsque `APP_URL` n'est pas déjà défini.
- **Détection automatique de `REQUIRE_HTTPS`.** Invoice Ninja force une redirection HTTPS sur `/` chaque fois que `REQUIRE_HTTPS` est à vrai (valeur par défaut de l'application). Le point d'entrée se branche sur le schéma de l'URL `APP_URL` résolue : `https://*` laisse `REQUIRE_HTTPS` sur sa valeur sécurisée par défaut (`true`, via `${REQUIRE_HTTPS:-true}`), tandis que `http://*` définit `REQUIRE_HTTPS="${REQUIRE_HTTPS:-false}"`. Une variable d'environnement explicite `REQUIRE_HTTPS` fournie par l'utilisateur l'emporte toujours sur l'une ou l'autre branche. Cela existe spécifiquement parce que **GKE** sert Invoice Ninja via une adresse IP de répartiteur de charge (LoadBalancer) HTTP brute sans terminateur TLS — sans cette détection automatique, la redirection forcée envoie `/` vers un écouteur `https://<ip>/` qui n'existe pas, de sorte que la page d'accueil ne se charge pas, même si `/login` et `/dashboard` (atteints directement) fonctionnent correctement en HTTP. (Cloud Run résout toujours `APP_URL` en `https://`, cette branche n'a donc aucun effet là-bas ; `InvoiceNinja_CloudRun/main.tf` intègre par ailleurs en dur `REQUIRE_HTTPS = "false"` dans sa propre fusion de variables d'environnement, puisque Cloud Run termine le TLS en amont du conteneur.)
- Mappe `DB_NAME`/`DB_USER` (convention de la plateforme) sur les variables attendues par Invoice Ninja `DB_DATABASE`/`DB_USERNAME`, et lorsque `DB_HOST` est un chemin de socket Unix Cloud SQL, définit `DB_SOCKET` sur ce chemin et pointe `DB_HOST` vers `127.0.0.1` pour PDO.
- Associe `QUEUE_CONNECTION`/`CACHE_DRIVER`/`SESSION_DRIVER` à `redis` lorsque `REDIS_HOST` est présent.

---

## 5. Initialization Jobs {#5-initialization-jobs}

Deux jobs sont provisionnés par défaut lorsque `initialization_jobs = []` :

### Job 1: `db-init` {#job-1-db-init}

| Champ | Valeur |
|---|---|
| Image | `mysql:8.0-debian` |
| Script | `scripts/db-init.sh` |
| Secrets required | `ROOT_PASSWORD` (root MySQL), `DB_PASSWORD` (utilisateur de l'application) |
| `execute_on_apply` | `true` |
| Timeout | 600s, 1 réessai |
| CPU / Memory | `1000m` / `512Mi` |

Comportement de `db-init.sh` :
1. Se connecte à Cloud SQL MySQL via le transport vers lequel pointe `DB_HOST` : un chemin de socket Unix (Cloud Run, `enable_cloudsql_volume = true`) ou TCP via le sidecar Cloud SQL Auth Proxy (GKE, bascule sur `DB_IP` si `DB_HOST` n'est pas défini).
2. Interroge MySQL en boucle jusqu'à ce qu'il soit disponible (jusqu'à 30 essais, espacés de 2s).
3. Crée la base de données `invoiceninja` avec le jeu de caractères `utf8mb4` et la collation `utf8mb4_0900_ai_ci` (requis pour la compatibilité de MySQL 8.0 avec Laravel).
4. Crée (ou met à jour) l'utilisateur `invoiceninja` avec une clause `IDENTIFIED BY` simple, qui utilise le plugin d'authentification par défaut du serveur (`caching_sha2_password` sur MySQL 8.4+, `mysql_native_password` sur 8.0). Le script évite délibérément de fixer explicitement `mysql_native_password`, car ce plugin a été supprimé dans MySQL 8.4 (`ERROR 4052`).
5. Accorde `ALL PRIVILEGES` sur la base de données `invoiceninja`.
6. Vérifie que l'utilisateur de l'application peut se connecter.
7. Signale l'arrêt du proxy Cloud SQL.

### Job 2: `artisan-migrate` {#job-2-artisan-migrate}

| Champ | Valeur |
|---|---|
| Image | `null` — utilise par défaut l'image de conteneur de l'application elle-même (sortie `container_image`/build de la configuration Common) |
| Script | `scripts/migrate.sh`, qui exécute `php artisan migrate --force` |
| `execute_on_apply` | `true` |
| `depends_on_jobs` | `["db-init"]` |
| Timeout | 600s, 1 réessai |
| CPU / Memory | `1000m` / `1Gi` |

`artisan-migrate` exécute le système de migration de base de données de Laravel. Lors du premier déploiement, il crée toutes les tables d'Invoice Ninja. Lors des déploiements ultérieurs, il applique les nouvelles migrations introduites par les mises à niveau de version d'Invoice Ninja. Le drapeau `--force` supprime l'invite de confirmation interactive en mode production. **Il n'y a pas de drapeau `--seed`** — le job ne peuple pas de données de démonstration ou de référence ; l'assistant de premier démarrage `/setup` d'Invoice Ninja gère la création initiale du compte.

Les jobs que vous ajoutez s'exécutent en parallèle des jobs intégrés ; un job portant le même nom remplace le job intégré. 

---

## 6. Health Probes {#6-health-probes}

Sur Cloud Run, la sonde de vivacité cible `GET /` ; sur GKE, les sondes ciblent `GET /login`, car `/` y redirige vers HTTPS (la page de connexion ou le tableau de bord d'Invoice Ninja, qui renvoie un code HTTP 200 lorsque l'application est entièrement prête). Invoice Ninja n'expose pas de point de terminaison `/healthz` dédié.

| Probe | Initial Delay | Timeout | Period | Failure Threshold | Purpose |
|---|---|---|---|---|---|
| **Startup** | 90s | 10s | 15s | 30 | Alloue jusqu'à 540s au total pour qu'Invoice Ninja termine l'initialisation de PHP-FPM, la mise en cache de la configuration et les migrations de base de données du premier démarrage |
| **Liveness** | 120s | 10s | 30s | 3 | Redémarre le conteneur si Invoice Ninja ne répond plus après une séquence de démarrage complète |

Les seuils généreux de la sonde de démarrage s'adaptent au processus `artisan-migrate` d'Invoice Ninja, qui s'exécute de manière synchrone au premier démarrage lorsque `APP_ENV=production` et qu'aucun schéma existant n'est détecté.

**Comparaison avec les valeurs par défaut de `App CloudRun`/`App GKE` :**

| Field | App CloudRun | InvoiceNinja Common | Reason |
|---|---|---|---|
| `path` | `/healthz` | `/` | Invoice Ninja n'a pas de point de terminaison `/healthz`. |
| Startup `initial_delay_seconds` | `10` | `90` | PHP-FPM + amorçage Laravel + migration optionnelle prennent 30 à 90 secondes. |
| Startup `failure_threshold` | `3` | `30` | 30 × 15s = 450s de tolérance supplémentaire après le délai initial de 90s. |
| Liveness `initial_delay_seconds` | `15` | `120` | Empêche les échecs de vivacité prématurés avant la fin de la séquence de démarrage. |

## 7. APP_KEY Secret Management {#7-app_key-secret-management}

La variable `APP_KEY` est la clé de chiffrement de l'application Laravel. Elle est utilisée pour chiffrer les cookies, les données de session et d'autres valeurs sensibles. Toutes les données chiffrées deviennent illisibles si la clé est modifiée ou perdue.

**Génération :** `InvoiceNinja Common` génère une valeur aléatoire cryptographique de 32 octets, l'encode en base64 et la stocke dans Secret Manager sous le nom `base64:<value>`. Ce format est requis par la façade `Crypt` de Laravel.

**Injection :** Le secret `APP_KEY` est référencé dans `config.secret_environment_variables` de la manière suivante :

```
{ APP_KEY = "<secret-manager-secret-id>" }
```

Cloud Run et GKE résolvent cette référence au démarrage du conteneur en injectant la valeur en clair sous forme de variable d'environnement. Le texte en clair n'est jamais écrit dans l'état.

**Rotation :** Le secret `APP_KEY` est un secret généré une seule fois : il est créé lors du premier apply et n'est jamais soumis à une rotation automatique. Modifier `APP_KEY` après le déploiement initial invalide toutes les sessions utilisateur existantes, les cookies chiffrés et toutes les données chiffrées avec l'ancienne clé. Ne faites pas pivoter cette clé à moins d'avoir un plan de migration pour rechiffrer les données existantes.

---

## 8. Différences propres à chaque plateforme {#8-platform-specific-differences}

| Aspect | InvoiceNinja CloudRun | InvoiceNinja GKE |
|---|---|---|
| `container_image_source` | `"prebuilt"` par défaut | `"prebuilt"` par défaut |
| `min_instance_count` | `1` (configurable) | `1` (configurable) |
| `max_instance_count` | `1` (configurable ; chaque conteneur exécute le planificateur) | `1` (configurable ; chaque conteneur exécute le planificateur) |
| `enable_cloudsql_volume` | Optionnel (par défaut `true`) | Optionnel (par défaut `true`) |
| `DB_HOST` au moment de l'exécution | Chemin du socket Cloud SQL Auth Proxy sous `/cloudsql` | `127.0.0.1` — le sidecar Cloud SQL Auth Proxy du pod GKE écoute sur la boucle locale (loopback) |
| Factures récurrentes et rappels | Cloud Scheduler appelle `/webcron` (`scheduler_schedule`) | Planificateur à l'intérieur du conteneur, qui s'exécute toujours avec le processeur |
| Variables Redis | Groupe 21 | Groupe 15 |
| Affinité de session | Non applicable (Cloud Run gère le routage) | `"ClientIP"` par défaut — évite les pertes de session administrateur sur les réplicas de pods |
| NFS | Activé par défaut (`enable_nfs = true`) | Activé par défaut (`enable_nfs = true`) |

---

## 9. Modèle d'implémentation {#9-implementation-pattern}

```hcl
# Example: how InvoiceNinja_CloudRun instantiates InvoiceNinja_Common

module "invoiceninja_app" {
  source = "../InvoiceNinja_Common"

  project_id             = var.project_id
  resource_prefix        = local.resource_prefix
  application_version    = var.application_version
  db_name                = var.application_database_name
  db_user                = var.application_database_user
  cpu_limit              = var.cpu_limit
  memory_limit           = var.memory_limit
  description            = var.application_description
  startup_probe          = var.startup_probe
  liveness_probe         = var.liveness_probe
  enable_cloudsql_volume = var.enable_cloudsql_volume
  invoiceninja_admin_email = var.invoiceninja_admin_email
  mail_from_name         = var.mail_from_name
  mail_from_address      = var.mail_from_address
  environment_variables  = var.environment_variables
}

locals {
  application_modules    = { invoiceninja = module.invoiceninja_app.config }
  module_secret_env_vars = module.invoiceninja_app.secret_ids
  module_storage_buckets = module.invoiceninja_app.storage_buckets
  scripts_dir            = abspath("${module.invoiceninja_app.path}/scripts")
}

module "app_cloudrun" {
  source = "../App_CloudRun"

  application_config          = local.application_modules
  module_secret_env_vars      = local.module_secret_env_vars
  module_storage_buckets      = local.module_storage_buckets
  scripts_dir                 = local.scripts_dir
  # ... other inputs
}
```

<!-- related-guides -->

## Guides associés {#related-guides}

- [Invoice Ninja on Google Cloud Run](InvoiceNinja_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Invoice Ninja GKE Module — Configuration Guide](InvoiceNinja_GKE.md) — cette configuration déployée sur GKE.
