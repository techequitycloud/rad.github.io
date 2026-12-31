---
title: "Formbricks Common Shared Configuration Module"
description: "Référence de configuration partagée pour le module Formbricks — paramètres de la couche application consommés par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Formbricks_Common.md @ 2ea88681 sha256:ddfe776362e5 -->

# Formbricks Common Shared Configuration Module {#formbricks-common-shared-configuration-module}

Le module `Formbricks Common` définit la configuration de la plateforme de sondages Formbricks pour l'écosystème RAD Modules. Il s'agit d'un **module de configuration d'application partagé** — il crée des identifiants HMAC GCS, provisionne des secrets dans Secret Manager et produit les sorties `config`, `secret_ids` et `storage_buckets` consommées par les modules wrappers spécifiques à chaque plateforme (`Formbricks CloudRun` et `Formbricks GKE`).

## 1. Vue d'ensemble {#1-overview}

**Objectif** : Centraliser toute la configuration spécifique à Formbricks (image de conteneur, configuration de la base de données PostgreSQL, secrets d'application générés automatiquement, intégration du stockage compatible S3 GCS, mappage des variables d'environnement, sondes de santé et définition du job `db-init`) dans un unique module partagé par les déploiements Cloud Run et GKE.

**Architecture** :

```
Layer 3: Application Wrappers
├── Formbricks_CloudRun  ──┐
└── Formbricks_GKE       ──┤── instantiate Formbricks_Common
                            ↓
               Formbricks_Common (this module)
               Creates: Secret Manager secrets, GCS HMAC key
               Produces: config, secret_ids, storage_buckets
                            ↓
Layer 2: Platform Modules
├── App_CloudRun  (serverless deployment)
└── App_GKE       (Kubernetes deployment)
                            ↓
Layer 1: App_Common (networking, database, storage, secrets, IAM)
```

**Caractéristiques clés** :
- Utilise **PostgreSQL 15**, de manière cohérente avec tous les autres modules de cet écosystème à l'exception de Ghost (qui requiert MySQL 8.0).
- **Crée des secrets Secret Manager** — contrairement à Ghost Common (qui ne crée aucun secret), Formbricks Common génère automatiquement `NEXTAUTH_SECRET`, `ENCRYPTION_KEY`, `CRON_SECRET`, `HUB_API_KEY`, `CUBEJS_API_SECRET`, ainsi que les identifiants HMAC GCS (`S3_ACCESS_KEY`, `S3_SECRET_KEY`). Les secrets SMTP et Redis sont provisionnés de manière conditionnelle selon la configuration.
- Avec `enable_s3_storage = true` (par défaut `false`), provisionne un **bucket GCS `uploads`** et configure Formbricks pour utiliser l'API XML compatible S3 de GCS via une authentification HMAC pour le stockage de fichiers.
- Expose un **endpoint de santé dédié** sur `/api/v2/health` — une route native Formbricks qui reflète à la fois la disponibilité de l'application et la connectivité active à la base de données.
- Le job `db-init` crée la base de données PostgreSQL et l'utilisateur via le client PostgreSQL standard avant l'exécution des migrations Prisma de Formbricks au démarrage du conteneur.

**Le premier compte est créé avant que le site ne soit public.** Sur un site ne comportant aucun compte, le script de démarrage crée `admin_email` (par défaut `admin@example.com`), avec le mot de passe généré issu du secret Secret Manager se terminant par `-admin-password`. Modifiez-le après la première connexion. Lors de la première connexion, Formbricks demande à cette personne de nommer l'organisation ; un nouveau site n'en a pas, et les sondages ainsi que les clés API en ont besoin. Par la suite, Formbricks n'accepte que les personnes invitées. Si les comptes ne peuvent pas être lus, rien n'est modifié et le site ne démarre pas.

---

## 2. Sorties {#2-outputs}

### `config` {#config}

L'objet de configuration de l'application transmis au module de plateforme via `application_config`.

| Champ | Valeur / Description |
|---|---|
| `app_name` | `"formbricks"` |
| `application_version` | Tag de version (par défaut : `"5.4.11"`) |
| `container_image` | `"ghcr.io/formbricks/formbricks"` (image upstream du GitHub Container Registry) |
| `image_source` | `"custom"` — une image wrapper personnalisée est construite via Cloud Build |
| `container_port` | `3000` |
| `database_type` | `var.database_type` (valeur par défaut du module `"POSTGRES"` ; les deux wrappers transmettent `"POSTGRES_15"`) |
| `db_name` | Nom de la base de données (par défaut : `"formbricks"`) |
| `db_user` | Utilisateur de la base de données (par défaut : `"formbricks"`) |
| `enable_cloudsql_volume` | `var.enable_cloudsql_volume` (par défaut `true`) — connexion via le volume / sidecar du Cloud SQL Auth Proxy |
| `environment_variables` | Variables d'environnement spécifiques à Formbricks : `STORAGE_PROVIDER`, `S3_ENDPOINT_URL`, `S3_BUCKET_NAME`, `NEXTAUTH_URL`, `WEBAPP_URL`, `HUB_API_URL`, `CUBEJS_API_URL`, et les variables SMTP lorsqu'elles sont configurées |
| `container_resources` | CPU `var.cpu_limit` (par défaut `"1000m"`), mémoire `var.memory_limit` (par défaut `"1Gi"`) ; les wrappers transmettent `1000m`/`2Gi` (Cloud Run) ou `2000m`/`2Gi` (GKE) |
| `initialization_jobs` | Job `db-init` par défaut (PostgreSQL) ou surcharge personnalisée |
| `startup_probe` | HTTP `GET /api/v2/health`, délai initial de 30s, timeout de 10s, période de 15s, seuil d'échec de 20 |
| `liveness_probe` | HTTP `GET /api/v2/health`, délai initial de 60s, timeout de 5s, période de 30s, seuil d'échec de 3 |

### `secret_ids` {#secret_ids}

Une table de correspondance associant les noms de variables d'environnement aux ID de secrets Secret Manager. Ceux-ci sont transmis en tant qu'`module_secret_env_vars` au module socle (Foundation), qui les injecte en tant que variables d'environnement secrètes à l'exécution. Les valeurs en clair ne sont jamais accessibles via le fichier d'état.

| Variable d'environnement | Secret | Condition |
|---|---|---|
| `NEXTAUTH_SECRET` | `<prefix>-nextauth-secret` | Toujours |
| `ENCRYPTION_KEY` | `<prefix>-encryption-key` | Toujours |
| `CRON_SECRET` | `<prefix>-cron-secret` | Toujours |
| `HUB_API_KEY` | `<prefix>-hub-api-key` | Toujours |
| `CUBEJS_API_SECRET` | `<prefix>-cubejs-api-secret` | Toujours |
| `S3_ACCESS_KEY` | `<prefix>-s3-access-key` | Avec `enable_s3_storage = true` — clé d'accès HMAC GCS |
| `S3_SECRET_KEY` | `<prefix>-s3-secret-key` | Avec `enable_s3_storage = true` — clé secrète HMAC GCS |
| `SMTP_PASSWORD` | `<prefix>-smtp-password` | Uniquement lorsque `smtp_host` est configuré |
| `REDIS_URL` | `<prefix>-redis-url` | Uniquement lorsque `enable_redis = true` et `redis_auth` ne sont pas vides |

Le `<prefix>` est construit à partir du nom de l'application et de l'ID de déploiement (par ex., `formbricks-demo`).

### `storage_buckets` {#storage_buckets}

Une liste de configurations de buckets GCS à provisionner par le module de plateforme :

| Champ | Valeur |
|---|---|
| `name_suffix` | `"uploads"` |
| `location` | Région de déploiement |
| `storage_class` | `"STANDARD"` |
| `force_destroy` | `true` |
| `uniform_bucket_level_access` | `true` |
| `cors` | Autorise `GET`/`PUT`/`POST`/`DELETE`/`HEAD` depuis n'importe quelle origine (`*`), âge maximal de 3600s — requis pour le flux de téléchargement S3 basé sur le navigateur |

---

## 3. GCS S3-Compatible Storage {#3-gcs-s3-compatible-storage}

Les téléchargements de fichiers (images, logos, réponses avec fichier) sont désactivés par défaut. Définissez `enable_s3_storage = true` pour les activer : le module crée alors un bucket `uploads` et une clé d'accès (HMAC) associée. Certaines organisations interdisent de telles clés (`iam.disableServiceAccountKeyCreation`) ; le déploiement échoue alors. Tant que cette option est désactivée, Formbricks affiche « File storage not set up ».

Formbricks utilise le protocole de l'API S3 pour les téléchargements de fichiers (pièces jointes de sondages, images, ressources personnalisées). Sur GCP, cela est pris en charge par l'API XML de GCS combinée à des identifiants HMAC.

**Fonctionnement :**

1. `Formbricks Common` crée une clé HMAC GCS pour le compte de service Cloud Run / GKE.
2. La clé d'accès HMAC et la clé secrète sont stockées dans Secret Manager en tant qu'`S3_ACCESS_KEY` et `S3_SECRET_KEY`.
3. Les variables d'environnement suivantes sont injectées dans le conteneur Formbricks :
   - `STORAGE_PROVIDER=s3` — indique à Formbricks d'utiliser le pilote de stockage S3.
   - `S3_ENDPOINT_URL=https://storage.googleapis.com` — pointe le client S3 vers GCS.
   - `S3_BUCKET_NAME` — le nom du bucket GCS `uploads` auto-provisionné.
   - `S3_ACCESS_KEY` et `S3_SECRET_KEY` — injectés en tant que variables d'environnement secrètes à l'exécution.
4. Formbricks télécharge et récupère les fichiers via des appels SDK S3 standard, qui sont servis de manière transparente par GCS.

Cette approche est transparente pour Formbricks — aucun changement de code ni plugin n'est requis. Tout client compatible S3 pouvant être pointé vers un endpoint personnalisé fonctionne de manière identique.

---

## 4. Input Variables {#4-input-variables}

### Application {#application}

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `application_name` | `string` | `"formbricks"` | Nom de l'application. Utilisé comme préfixe pour tous les noms de ressources. |
| `application_version` | `string` | `"5.4.11"` | Tag de l'image Docker Formbricks. |
| `description` | `string` | `"Formbricks - Open Source Survey & Experience Management"` | Description du job d'init et du service. |
| `tenant_id` | `string` | `"demo"` | Identifiant de déploiement du tenant utilisé dans la nomenclature des ressources. |
| `resource_prefix` / `deployment_id_suffix` | `string` | `""` | Surcharges de nommage fournies par les modules wrappers. |
| `db_name` | `string` | `"formbricks"` | Nom de la base de données PostgreSQL. |
| `db_user` | `string` | `"formbricks"` | Utilisateur applicatif PostgreSQL. |
| `cpu_limit` | `string` | `"1000m"` | Limite CPU du conteneur. |
| `memory_limit` | `string` | `"1Gi"` | Limite mémoire du conteneur (les wrappers transmettent `2Gi`). |
| `min_instance_count` | `number` | `1` | Nombre minimal d'instances (les wrappers transmettent `0`). |
| `max_instance_count` | `number` | `10` | Nombre maximal d'instances (les wrappers transmettent `1`/`3`). |
| `webapp_url` | `string` | `""` | URL publique de l'instance Formbricks. Injectée en tant qu'`NEXTAUTH_URL` et `WEBAPP_URL`. Laisser vide lors du premier déploiement ; mettre à jour une fois l'URL du service connue. |
| `initialization_jobs` | `list(object)` | `[]` | Jobs d'init personnalisés. Une liste vide déclenche le job `db-init` par défaut. |
| `startup_probe` | `object` | Voir §5 | Sonde de santé de démarrage ciblant `/api/v2/health`. |
| `liveness_probe` | `object` | Voir §5 | Sonde de santé de vivacité ciblant `/api/v2/health`. |
| `enable_image_mirroring` | `bool` | `true` | Mettre en miroir l'image Formbricks vers Artifact Registry avant le déploiement. |

### Email (SMTP) {#email-smtp}

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `smtp_host` | `string` | `""` | Nom d'hôte du serveur SMTP. Lorsqu'il est vide, aucun secret `SMTP_PASSWORD` n'est créé. |
| `smtp_port` | `number` | `587` | Port SMTP. |
| `smtp_user` | `string` | `""` | Nom d'utilisateur pour l'authentification SMTP. |
| `smtp_password` | `string` | `""` | Mot de passe SMTP. Généré automatiquement et stocké dans Secret Manager s'il est vide. Sensible. |
| `smtp_secure_enabled` | `bool` | `false` | Activer TLS implicite (`true` pour le port 465). |
| `mail_from` | `string` | `""` | Adresse de l'expéditeur dans les e-mails sortants de Formbricks. |

### Redis {#redis}

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `enable_redis` | `bool` | `true` | Lorsque `true`, un secret `REDIS_URL` est créé si `redis_auth` n'est pas vide. |
| `redis_host` | `string` | `""` | Nom d'hôte ou IP du serveur Redis. |
| `redis_port` | `string` | `"6379"` | Port Redis. |
| `redis_auth` | `string` | `""` | Mot de passe d'authentification (AUTH) Redis. Sensible. |

### Formbricks Hub & Cube.js {#formbricks-hub--cubejs}

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `hub_api_url` | `string` | `"http://localhost:8080"` | URL de l'API Formbricks Hub. Injectée en tant qu'`HUB_API_URL`. |
| `cubejs_api_url` | `string` | `"http://localhost:4000"` | URL de l'API d'analytique Cube.js. Injectée en tant qu'`CUBEJS_API_URL`. |

### Storage & Volumes {#storage--volumes}

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `enable_cloudsql_volume` | `bool` | `true` | Monter le volume / sidecar du Cloud SQL Auth Proxy. |
| `gcs_volumes` | `list(object)` | `[]` | Montages de volumes GCS Fuse (name, bucket_name, mount_path, readonly, mount_options). |
| `region` | `string` | `"us-central1"` | Région pour le bucket de stockage `uploads`. |

---

## 5. Health Probes {#5-health-probes}

Formbricks expose `/api/v2/health` — un endpoint API dédié qui renvoie `HTTP 200` uniquement lorsque l'application Next.js est en cours d'exécution et que la connexion à la base de données PostgreSQL est active. Les deux types de sondes ciblent cet endpoint.

| Sonde | Délai initial | Timeout | Période | Seuil d'échec | Objectif |
|---|---|---|---|---|---|
| **Démarrage (Startup)** | 30s | 10s | 15s | 20 | Alloue jusqu'à 330s au total pour que Formbricks exécute ses migrations Prisma et s'initialise au premier démarrage |
| **Vivacité (Liveness)** | 60s | 5s | 30s | 3 | Redémarre le conteneur si Formbricks ne répond plus ou perd sa connexion à la base de données |

Notez que les wrappers de plateforme surchargent ces valeurs par défaut communes : `Formbricks_CloudRun` remplace la sonde de démarrage par une sonde de port **TCP** (l'endpoint HTTP ne renvoie 2xx qu'à pleine disponibilité, ce qui bloquait la création du service) et déploie sa sonde de vivacité **désactivée** (`enabled = false`) — la vivacité Cloud Run ne peut pas utiliser de socket TCP et l'endpoint HTTP entraînerait une boucle de redémarrages d'un conteneur sain. `Formbricks_GKE` conserve les deux sondes HTTP sur `/api/v2/health`.

Les seuils de la sonde de démarrage s'adaptent au processus de migration du schéma de base de données de Prisma, qui s'exécute automatiquement à chaque démarrage de conteneur et peut s'avérer lent lors du premier démarrage sur une base de données vierge.

**Comparaison avec les autres modules :**

| Module | Endpoint de santé | Délai initial de démarrage | Raison |
|---|---|---|---|
| Formbricks | `/api/v2/health` | 30s | Les migrations Prisma sont rapides ; la compilation Next.js est pré-intégrée |
| Ghost | `/` | 90s | Ghost compile les thèmes et exécute les migrations de schéma au démarrage |
| Django | `/healthz` | 60s | Le démarrage de Django est léger ; le délai budgétise les migrations du premier démarrage |

---

## 6. Initialization Job {#6-initialization-job}

Un job `db-init` s'exécute par défaut (lorsque `initialization_jobs = []`) :

| Champ | Valeur |
|---|---|
| Image | `postgres:15-alpine` |
| Script | `scripts/formbricks/db-init.sh` |
| Secrets requis | `ROOT_PASSWORD` (superutilisateur PostgreSQL, requis pour se connecter) |
| `execute_on_apply` | `true` |
| Timeout | 600s, jusqu'à 3 nouvelles tentatives |

`db-init.sh` effectue les opérations idempotentes suivantes :

1. Résout l'hôte cible : privilégie `DB_IP` lorsqu'il est défini, se replie sur `DB_HOST` ; force `DB_HOST=127.0.0.1` (et désactive `DB_IP`) lorsque `DB_SSL=false` et que `DB_HOST` n'est pas déjà un chemin de socket, afin qu'une connexion non SSL soit acheminée par le sidecar Cloud SQL Auth Proxy local.
2. Attend indéfiniment (boucle de réessai illimitée, espacée de 2 secondes) que PostgreSQL accepte une connexion en tant qu'`postgres` en utilisant `ROOT_PASSWORD`.
3. Crée le rôle `$DB_USER` s'il n'existe pas (ou met à jour son mot de passe s'il existe), lui octroie `CREATEDB`, accorde le rôle à `postgres` et lui octroie tous les privilèges sur la base de données `postgres`.
4. Crée la base de données `$DB_NAME` possédée par `$DB_USER` si elle n'existe pas, ou réassigne sa propriété si elle existe.
5. Octroie tous les privilèges sur la base de données et sur le schéma `public` à `$DB_USER`.
6. Signale au sidecar Cloud SQL Auth Proxy de s'arrêter via `POST http://localhost:9091/quitquitquit` (jusqu'à 30 tentatives, espacées de 2 secondes).

Les migrations Prisma de Formbricks s'exécutent ensuite automatiquement au démarrage du conteneur — le job `db-init` garantit uniquement l'existence de la base de données et de l'utilisateur avant que Prisma ne tente de se connecter.

---

## 7. Secrets Lifecycle {#7-secrets-lifecycle}

Contrairement à Ghost Common (qui ne crée aucun secret), Formbricks Common crée et gère tous les secrets au niveau de l'application :

**Secrets créés en permanence :**
- `NEXTAUTH_SECRET` — Chaîne aléatoire cryptographique de 32 caractères. Utilisée par NextAuth.js pour signer et chiffrer les jetons de session JWT. La régénération de cette valeur invalide toutes les sessions utilisateur actives.
- `ENCRYPTION_KEY` — Clé de chiffrement des données Formbricks. Utilisée pour chiffrer au repos les données sensibles des réponses aux sondages au sein de l'application.
- `CRON_SECRET` — Jeton transmis par Cloud Scheduler à l'endpoint cron de Formbricks pour authentifier les jobs planifiés. Doit être maintenu confidentiel.
- `HUB_API_KEY` — Clé API pour s'authentifier auprès du service Formbricks Hub (utilisée à partir de la v5+).
- `CUBEJS_API_SECRET` — Secret de signature JWT pour l'authentification de l'API d'analytique Cube.js.
- `S3_ACCESS_KEY` — Clé d'accès HMAC GCS. Générée à partir du compte de service Cloud Run / GKE et utilisée par le client S3 de Formbricks pour authentifier les requêtes de téléchargement de fichiers vers GCS.
- `S3_SECRET_KEY` — Clé secrète HMAC GCS. La paire de clés HMAC est créée une seule fois ; la rotation nécessite un reprovisionnement.

**Secrets créés de manière conditionnelle :**
- `SMTP_PASSWORD` — Créé et stocké dans Secret Manager uniquement lorsque `smtp_host` n'est pas vide. Si `smtp_password` est laissé vide, une valeur aléatoire générée automatiquement est stockée — utile pour les comptes qui nécessitent un mot de passe SMTP mais dont la valeur est gérée en externe.
- `REDIS_URL` — Créé uniquement lorsque `enable_redis = true` et `redis_auth` ne sont pas vides. Contient l'URL `redis://:password@host:port` complète.

**Solution de repli pour le paramètre fictif `SMTP_USER` (variable d'environnement en clair, non secrète) :** Formbricks valide `SMTP_USER` en tant que chaîne non vide (`z.string().min(1)`) dès que `smtp_host` est configuré — un paramètre `smtp_user` vide associé à un paramètre `smtp_host` non vide fait échouer la validation Zod au démarrage (« Invalid environment variables » → le serveur ne démarre jamais). `main.tf` définit par défaut `SMTP_USER` à `"noreply@formbricks.local"` lorsque `smtp_host` est défini mais que `smtp_user` est laissé vide, de sorte que l'application démarre toujours ; les opérateurs remplacent `smtp_user` par de véritables identifiants pour envoyer réellement des e-mails. Cela reflète le modèle de secret conditionnel de `SMTP_PASSWORD` mais sous forme de variable d'environnement en clair (non secrète). Dans le même cas de configuration partielle, `EMAIL_VERIFICATION_DISABLED` est défini sur `"1"` (e-mails de vérification désactivés) — il est défini sur `"0"` (vérification activée) uniquement lorsque `smtp_host` et `smtp_user` sont tous deux non vides, car un paramètre `SMTP_USER` fictif ne dispose pas d'identifiants SMTP fonctionnels pour distribuer réellement les e-mails de vérification.

**Rotation des secrets :** Aucun de ces secrets spécifiques à Formbricks ne comporte de bloc `rotation` — ils sont créés une seule fois en tant que versions de secrets statiques Secret Manager sans rotation automatique ni notification Pub/Sub. La rotation de l'un d'eux (par ex. `NEXTAUTH_SECRET`, pour invalider toutes les sessions) nécessite la création manuelle d'une nouvelle version de secret et le redémarrage du conteneur. Seul `DB_PASSWORD` (géré par le module socle, en dehors de `Formbricks Common`) prend en charge la rotation automatisée lorsque `enable_auto_password_rotation = true`.

---

## 8. Différences propres à chaque plateforme {#8-platform-specific-differences}

| Aspect | Formbricks CloudRun | Formbricks GKE |
|---|---|---|
| `enable_cloudsql_volume` | `true` (volume Cloud SQL natif — socket Unix sous `/cloudsql`) | `true` (sidecar Auth Proxy sur `127.0.0.1`) |
| `min_instance_count` | `0` (mise à l'échelle à zéro) | `0` (mise à l'échelle à zéro ; HPA Kubernetes) |
| `max_instance_count` | `1` (configurable) | `3` (configurable ; maxReplicas HPA) |
| `cpu_limit` | Valeur par défaut `"1000m"` | Valeur par défaut `"2000m"` |
| `memory_limit` | Valeur par défaut `"2Gi"` | Valeur par défaut `"2Gi"` |
| NFS | Activé par défaut (`enable_nfs = true`) | Activé par défaut (`enable_nfs = true`) |
| Redis | Activé par défaut (`enable_redis = true`) | Activé par défaut (`enable_redis = true`) |
| Affinité de session | Non applicable (Cloud Run route par révision) | `ClientIP` — requis pour des sessions d'administration stables |
| Sonde de démarrage | Sonde de port **TCP**, délai initial de 30s (l'endpoint HTTP `/api/v2/health` ne renvoie 2xx qu'à pleine disponibilité) | HTTP `/api/v2/health`, délai initial de 0s, budget de 10 × 30s |
| Sonde de vivacité | **Désactivée** (`enabled = false`) — entraînerait une boucle de redémarrages d'un conteneur sain | HTTP `/api/v2/health`, délai initial de 60s |

---

## 9. Modèle d'implémentation {#9-implementation-pattern}

```hcl
# Example: how Formbricks_CloudRun instantiates Formbricks_Common

module "formbricks_app" {
  source = "../Formbricks_Common"

  application_name    = var.application_name
  application_version = var.application_version
  tenant_id = var.tenant_id
  db_name             = var.db_name
  db_user             = var.db_user
  cpu_limit           = var.cpu_limit
  memory_limit        = var.memory_limit
  description         = var.description
  startup_probe       = var.startup_probe
  liveness_probe      = var.liveness_probe
  webapp_url          = var.webapp_url
  smtp_host           = var.smtp_host
  smtp_port           = var.smtp_port
  smtp_user           = var.smtp_user
  smtp_password       = var.smtp_password
  smtp_secure_enabled = var.smtp_secure_enabled
  mail_from           = var.mail_from
  enable_redis        = var.enable_redis
  redis_host          = var.redis_host
  redis_port          = var.redis_port
  redis_auth          = var.redis_auth
  hub_api_url         = var.hub_api_url
  cubejs_api_url      = var.cubejs_api_url
  enable_image_mirroring = var.enable_image_mirroring
}

# The four locals consumed by App_CloudRun
locals {
  application_modules    = { formbricks = module.formbricks_app.config }
  module_env_vars        = {}
  module_secret_env_vars = module.formbricks_app.secret_ids
  module_storage_buckets = module.formbricks_app.storage_buckets
  scripts_dir            = abspath("${path.module}/../Formbricks_Common/scripts")
}

module "app_cloudrun" {
  source = "../App_CloudRun"

  application_config     = local.application_modules
  module_secret_env_vars = local.module_secret_env_vars
  module_storage_buckets = local.module_storage_buckets
  scripts_dir            = local.scripts_dir
  # ... all other variables forwarded from var.*
}
```

## Guides associés {#related-guides}

- [Formbricks sur Google Cloud Run](Formbricks_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Guide de configuration du module Formbricks GKE](Formbricks_GKE.md) — cette configuration déployée sur GKE.
