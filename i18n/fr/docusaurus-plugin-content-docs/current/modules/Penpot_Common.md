---
title: "Module de configuration partagée Penpot Common"
description: "Référence de configuration partagée pour le module Penpot — paramètres de la couche application utilisés à la fois par les déploiements Cloud Run et GKE Autopilot."
---

<!-- translated-from: docs/modules/Penpot_Common.md @ 2ea88681 sha256:536aab89dce4 -->

# Module de configuration partagée Penpot Common {#penpot-common-shared-configuration-module}

Le module `Penpot Common` définit la configuration de la plateforme de conception Penpot pour l'écosystème RAD Modules. Il s'agit d'un **module de configuration presque pur** : sa seule ressource GCP est le secret Secret Manager `PENPOT_SECRET_KEY` généré automatiquement ; tout le reste est une sortie `config` utilisée par les modules de wrapper spécifiques à la plateforme (`Penpot CloudRun` et `Penpot GKE`).

## 1. Vue d'ensemble {#1-overview}

**Objectif** : centraliser toute la configuration spécifique à Penpot (architecture multi-service, configuration de la base de données PostgreSQL 15, assemblage des variables d'environnement, configuration des sondes de santé, stockage des ressources GCS et paramètres pub/sub WebSocket) dans un seul module partagé par les déploiements Cloud Run et GKE.

**Architecture** :

```
Layer 3: Application Wrappers
├── Penpot_CloudRun  ──┐
└── Penpot_GKE       ──┤── instantiate Penpot_Common
                       ↓
          Penpot_Common (this module)
          Creates: PENPOT_SECRET_KEY (Secret Manager)
          Produces: config, storage_buckets, secret_ids, secret_values, path
                       ↓
Layer 2: Platform Modules
├── App_CloudRun  (serverless deployment)
└── App_GKE       (Kubernetes deployment)
                       ↓
Layer 1: App_Common (networking, database, storage, secrets, IAM)
```

**Caractéristiques clés** :
- Utilise **PostgreSQL 15** — contrairement à Ghost (MySQL 8.0), Penpot s'appuie sur PostgreSQL pour tous les déploiements. Le type de base de données est fixe et ne peut pas être remplacé.
- Crée **un seul secret Secret Manager** — un `PENPOT_SECRET_KEY` généré automatiquement (clé de signature JWT partagée pour le backend et l'exporter), exposé via les sorties `secret_ids` / `secret_values`. Aucune autre ressource GCP n'est créée.
- Définit le **service backend** (API HTTP Clojure + serveur WebSocket sur le port 6060). Le frontend (SPA React avec nginx sur le port 8080) et l'exporter (Chromium sans interface pour l'export PDF/PNG/SVG) sont assemblés par les modules de wrapper — voir la section 4.
- Les wrappers définissent par défaut `container_protocol` sur **`"http1"`** — les WebSockets fonctionnent via le mécanisme Upgrade d'HTTP/1.1 ; `h2c` perturbe le frontend nginx HTTP/1.1 de Penpot (erreur 502 « protocol error »).
- Penpot exécute ses **propres migrations de schéma au démarrage** ; `Penpot Common` fournit un job `db-init` intégré qui crée la base de données PostgreSQL et l'utilisateur avant le premier démarrage.
- Assemble les variables `PENPOT_FLAGS`, `PENPOT_STORAGE_BACKEND`, `PENPOT_STORAGE_GCS_BUCKET_NAME`, `PENPOT_REDIS_URI`, `JVM_OPTS` et les variables SMTP à partir des variables d'entrée du module, produisant un environnement cohérent que le wrapper cible Cloud Run ou GKE.

---

## 2. Sorties {#2-outputs}

### `config` {#config}

L'objet de configuration de l'application transmis au module de plateforme via `application_config`.

| Champ | Valeur / Description |
|---|---|
| `app_name` | `"penpot"` |
| `application_version` | Tag de version (par défaut : `"latest"`) |
| `container_image` | `"penpotapp/backend"` — image officielle du backend Penpot depuis Docker Hub |
| `image_source` | `"prebuilt"` — les images officielles de Penpot sont utilisées directement ; aucune étape de build personnalisée |
| `enable_image_mirroring` | `var.enable_image_mirroring` (par défaut `true`) — met en miroir les trois images dans Artifact Registry |
| `container_port` | `6060` — port de l'API HTTP et des WebSockets du backend Penpot |
| `database_type` | `"POSTGRES_15"` — Penpot requiert PostgreSQL 15 |
| `db_name` | Nom de la base de données (par défaut : `"penpot"`) |
| `db_user` | Utilisateur de la base de données (par défaut : `"penpot"`) |
| `enable_cloudsql_volume` | Indique s'il faut monter le sidecar Cloud SQL Auth Proxy (par défaut : `true`) |
| `cloudsql_volume_mount_path` | `"/cloudsql"` |
| `container_resources` | CPU : `2000m`, Mémoire : `2Gi` (par défaut) — la JVM nécessite plus de mémoire que les applications typiques à langage interprété |
| `environment_variables` | Variables d'environnement Penpot assemblées — voir la section 7 |
| `additional_services` | `[]` — le frontend et l'exporter sont assemblés par les modules de wrapper, pas ici (voir la section 4) |
| `startup_probe` | `var.startup_probe` (par défaut du module : HTTP `/api/health`) — les deux wrappers remplacent par TCP ; voir la section 5 |
| `liveness_probe` | `var.liveness_probe` (par défaut du module : HTTP `/api/health`) — remplacé par plateforme (Cloud Run : désactivé ; GKE : TCP) ; voir la section 5 |

### `storage_buckets` {#storage_buckets}

Une liste de configurations de buckets GCS pour le provisionnement par le module de plateforme :

| Champ | Valeur |
|---|---|
| `name_suffix` | `"assets"` — le module de plateforme dérive le nom complet du bucket (`gcs-<service-name>-assets`) |
| `location` | Région de déploiement |
| `storage_class` | `"STANDARD"` |
| `force_destroy` | `true` |
| `versioning_enabled` | `false` |
| `lifecycle_rules` | `[]` |
| `public_access_prevention` | `"inherited"` |

### `secret_ids` / `secret_values` {#secret_ids--secret_values}

`secret_ids` associe `PENPOT_SECRET_KEY` à l'ID du secret Secret Manager
(`secret-<prefix>-penpot-key`) pour une injection en tant que variable d'environnement secrète ; `secret_values`
(sensible) expose la valeur générée elle-même.

### `path` {#path}

Le chemin absolu vers le répertoire du module, utilisé par les modules de wrapper pour localiser le répertoire `scripts/`.

---

## 3. Variables d'entrée {#3-input-variables}

### Application {#application}

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `application_name` | `string` | `"penpot"` | Nom de l'application |
| `application_version` | `string` | `"latest"` | Tag d'image Docker Penpot appliqué aux trois images de service. `latest` installe la version 2.20.0, avec laquelle ce module a été testé. |
| `description` | `string` | `"Penpot is an open-source design and prototyping tool"` | Description de l'application |
| `db_name` | `string` | `"penpot"` | Nom de la base de données PostgreSQL |
| `db_user` | `string` | `"penpot"` | Utilisateur applicatif PostgreSQL |
| `cpu_limit` | `string` | `"2000m"` | Limite de CPU du conteneur backend |
| `memory_limit` | `string` | `"2Gi"` | Limite de mémoire du conteneur backend |
| `min_instance_count` | `number` | `1` | Nombre minimal d'instances backend. Définir sur 1 ou plus — la mise à l'échelle à zéro interrompt les sessions WebSocket actives. |
| `max_instance_count` | `number` | `3` | Nombre maximal d'instances backend |
| `enable_image_mirroring` | `bool` | `true` | Mettre en miroir toutes les images Penpot dans Artifact Registry |
| `enable_cloudsql_volume` | `bool` | `true` | Monter le socket sidecar Cloud SQL Auth Proxy |
| `environment_variables` | `map(string)` | `{}` | Variables d'environnement supplémentaires fusionnées dans le conteneur backend |
| `initialization_jobs` | `list(any)` | `[]` | Jobs d'initialisation personnalisés. Laisser vide pour utiliser le job `db-init` intégré (crée la base de données PostgreSQL et l'utilisateur) ; Penpot exécute ses propres migrations de schéma au démarrage. |

### Configuration Penpot {#penpot-configuration}

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `penpot_flags` | `string` | `"disable-registration enable-login disable-demo-users"` | Indicateurs de fonctionnalités Penpot séparés par des espaces transmis en tant que `PENPOT_FLAGS` |
| `admin_email` | `string` | `"admin@example.com"` | Adresse e-mail du premier compte, créé par le module sur un site sans compte ; son mot de passe se trouve dans le secret `admin_password_secret`. |
| `registration_open` | `bool` | `false` | Indique si les visiteurs peuvent créer eux-mêmes un compte. Détermine un indicateur d'inscription dans `penpot_flags`. |
| `public_uri` | `string` | `""` | URL publique par laquelle les utilisateurs accèdent à Penpot. Définit `PENPOT_PUBLIC_URI`. Détectée automatiquement à partir de l'URL du service frontend lorsqu'elle est vide. |
| `jvm_max_heap` | `string` | `"1g"` | Taille maximale du heap JVM. Définit `-Xmx` dans `JVM_OPTS`. |
| `jvm_min_heap` | `string` | `"512m"` | Taille initiale du heap JVM. Définit `-Xms` dans `JVM_OPTS`. |

### Redis {#redis}

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `redis_host` | `string` | `null` | Nom d'hôte ou IP Redis pour le bus pub/sub WebSocket. Par défaut, l'IP du serveur NFS lorsqu'elle est nulle. |
| `redis_port` | `string` | `"6379"` | Port Redis |
| `redis_auth` | `string` | `""` | Mot de passe d'authentification Redis (sensible) |
| `nfs_server_ip` | `string` | `null` | IP du serveur NFS utilisée comme solution de repli lorsque `redis_host` est nul |

### SMTP {#smtp}

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `smtp_enabled` | `bool` | `false` | Activer SMTP. Requis pour les invitations et les réinitialisations de mot de passe. |
| `smtp_from` | `string` | `""` | Adresse e-mail de l'expéditeur par défaut |
| `smtp_reply_to` | `string` | `""` | Adresse de réponse par défaut |
| `smtp_host` | `string` | `""` | Nom d'hôte du serveur SMTP |
| `smtp_port` | `number` | `587` | Port SMTP |
| `smtp_username` | `string` | `""` | Nom d'utilisateur pour l'authentification SMTP |
| `smtp_use_tls` | `bool` | `true` | Activer STARTTLS |
| `smtp_use_ssl` | `bool` | `false` | Activer SSL/TLS |

### Stockage et volumes {#storage--volumes}

| Variable | Type | Valeur par défaut | Description |
|---|---|---|---|
| `gcs_volumes` | `list(object)` | `[]` | Montages de volumes GCS Fuse (name, bucket_name, mount_path, readonly, mount_options) |
| `startup_probe` | `object` | Voir la section 5 | Configuration de la sonde de démarrage |
| `liveness_probe` | `object` | Voir la section 5 | Configuration de la sonde de vivacité |

---

## 4. Architecture multi-service {#4-multi-service-architecture}

Penpot est une application à trois tiers. `Penpot Common` définit uniquement le backend ; les modules de wrapper assemblent les deux autres tiers. Sur Cloud Run, les trois s'exécutent en tant que **service multi-conteneur unique** — le frontend est le conteneur d'entrée et le backend ainsi que l'exporter sont des sidecars au sein du pod accessibles via localhost. Sur GKE, le frontend et l'exporter sont déployés en tant que services supplémentaires distincts aux côtés du backend.

### Backend (`penpotapp/backend`) {#backend-penpotappbackend}

- **Image** : `penpotapp/backend:<version>`
- **Port** : `6060`
- **Protocole** : HTTP/1.1 (`http1`) — les WebSockets utilisent le mécanisme Upgrade d'HTTP/1.1
- **Rôle** : serveur d'API HTTP Clojure, gestionnaire WebSocket pour la collaboration en temps réel, interface de base de données, gestion des ressources via GCS
- **Environnement** : reçoit toutes les variables d'environnement Penpot assemblées (voir la section 7)
- **Proxy d'authentification** : sidecar Cloud SQL Auth Proxy pour la connectivité PostgreSQL
- **Migrations** : s'exécutent automatiquement au démarrage — aucun job d'initialisation distinct requis

### Frontend (`penpotapp/frontend`) {#frontend-penpotappfrontend}

- **Image** : `penpotapp/frontend:<version>`
- **Port** : `8080` (le nginx du frontend de Penpot écoute sur le port 8080, et non 80)
- **Rôle** : serveur nginx fournissant la SPA React aux navigateurs des concepteurs. Toute l'édition de conception s'effectue côté client dans le navigateur ; le backend gère la persistance et la synchronisation en temps réel.
- **URL** : l'URL `PENPOT_PUBLIC_URI` est définie sur l'URL de ce service. Les utilisateurs accèdent à Penpot par l'intermédiaire du frontend, dont le proxy nginx achemine `/api` et `/ws` vers le backend. Sur Cloud Run, le frontend est le conteneur d'entrée, de sorte que l'URL du frontend **est** l'URL principale du service.

### Exporter (`penpotapp/exporter`) {#exporter-penpotappexporter}

- **Image** : `penpotapp/exporter:<version>`
- **Port** : `6061`
- **Rôle** : instance de Chromium sans interface qui restitue les conceptions Penpot et les exporte au format PDF, PNG ou SVG. Appelée par le backend lorsqu'un concepteur déclenche une opération d'exportation. Partage le secret JWT `PENPOT_SECRET_KEY` avec le backend.
- **Ressources** : Chromium sans interface consomme beaucoup de ressources ; le service exporter est dimensionné indépendamment du backend.

---

## 5. Sondes de santé {#5-health-probes}

Penpot 2.x n'expose **pas** de point de terminaison de santé HTTP non authentifié — `/api/health` renvoie
le code 404 sur le backend (le véritable chemin de disponibilité est `/readyz`). Par conséquent, les deux wrappers utilisent par défaut des
**sondes TCP sur le port du backend (6060)**, qui réussissent dès que la JVM est à l'écoute. Les valeurs par défaut des variables
`startup_probe`/`liveness_probe` du module conservent la forme HTTP `/api/health`, mais chaque wrapper remplace le type de sonde par TCP.

### Sondes Cloud Run (depuis `Penpot_CloudRun` variables.tf) {#cloud-run-probes-from-penpot_cloudrun-variablestf}

Cloud Run ne prend pas en charge les sondes de vivacité TCP. La sonde de démarrage utilise TCP pour vérifier que la JVM est à l'écoute avant de tenter des vérifications de santé HTTP.

| Sonde | Type | Port / Chemin | Délai initial | Délai d'expiration | Période | Seuil d'échec | Objectif |
|---|---|---|---|---|---|---|---|
| **Startup** | TCP | 6060 | 5s | 5s | 5s | 40 | Autorise jusqu'à 200 s au total pour l'initialisation de la JVM et la migration PostgreSQL. TCP confirme que le port est ouvert. |
| **Liveness** | — | (désactivé) | — | — | — | — | Sondes de vivacité TCP non prises en charge sur Cloud Run. Utilisez `health_check_config` à la place. |
| **startup_probe_config** | TCP | — | 0s | 240s | 240s | 1 | Sonde alternative pour les vérifications de santé de l'équilibreur de charge. |
| **health_check_config** | HTTP | `/api/health` | 0s | 1s | 10s | 3 | Vérification de vivacité HTTP une fois que le backend est prêt. |

### Sondes GKE (depuis `Penpot_GKE` variables.tf) {#gke-probes-from-penpot_gke-variablestf}

Sur GKE, les deux sondes sont de type **TCP sur le port 6060** — une sonde HTTP ciblant `/api/health` renverrait une erreur 404 et
placerait un backend sain dans une boucle de redémarrages.

| Sonde | Type | Port | Délai initial | Délai d'expiration | Période | Seuil d'échec | Objectif |
|---|---|---|---|---|---|---|---|
| **Startup** | TCP | 6060 | 30s | 10s | 10s | 30 | Autorise un délai initial de 30 s + 30 × 10 s = 330 s au total pour la JVM + les migrations. |
| **Liveness** | TCP | 6060 | 60s | 10s | 30s | 3 | Redémarre le pod si Penpot cesse d'écouter. |

Les seuils généreux de la sonde de démarrage s'adaptent au processus de migration de Penpot sur une base de données neuve, qui peut être lent lors du premier déploiement.

---

## 6. Secrets générés {#6-secrets-generated}

À l'instar de Django Common (qui génère un `SECRET_KEY`), **`Penpot Common` génère un
secret au niveau de l'application** : `PENPOT_SECRET_KEY`, une valeur aléatoire de 64 caractères stockée dans Secret
Manager sous le nom de `secret-<prefix>-penpot-key`. Il s'agit de la clé de signature JWT partagée utilisée par le backend
et l'exporter, et elle est exposée aux wrappers via la sortie `secret_ids` (injectée en tant que
variable d'environnement secrète) et la sortie sensible `secret_values`.

Le secret `DB_PASSWORD` est provisionné automatiquement par `App CloudRun` / `App GKE` et est injecté dans le conteneur backend sous la forme de `DB_PASSWORD`. Le wrapper shell du point d'entrée du backend mappe cette variable vers `PENPOT_DATABASE_PASSWORD` au démarrage du conteneur.

Si une authentification SMTP est requise, le mot de passe SMTP doit être fourni via `secret_environment_variables` dans le module de wrapper — `Penpot Common` ne le provisionne pas.

---

## 7. Assemblage des variables d'environnement {#7-environment-variable-assembly}

`Penpot Common` assemble les variables d'environnement suivantes et les transmet par l'intermédiaire de `config.environment_variables` au module de plateforme. Celles-ci sont injectées dans le conteneur backend Penpot au moment de l'exécution.

### Variables principales de Penpot {#core-penpot-variables}

| Variable d'environnement | Source | Description |
|---|---|---|
| `PENPOT_FLAGS` | `var.penpot_flags` | Indicateurs de fonctionnalités séparés par des espaces contrôlant l'inscription, la connexion et les fonctionnalités optionnelles |
| `PENPOT_PUBLIC_URI` | `var.public_uri` (ou détectée automatiquement) | L'URL que les utilisateurs utilisent pour accéder à Penpot. Utilisée dans les e-mails d'invitation et le routage WebSocket. Doit correspondre à l'URL réelle du frontend. |
| `PENPOT_TELEMETRY_ENABLED` | `"false"` | Télémétrie désactivée par défaut pour les déploiements auto-hébergés |
| `PENPOT_HTTP_SERVER_HOST` | `"0.0.0.0"` | Se lie à toutes les interfaces — requis pour la mise en réseau des conteneurs Cloud Run et GKE |
| `PENPOT_HTTP_SERVER_PORT` | `"6060"` | Doit correspondre à `container_port` |

### Variables de base de données {#database-variables}

| Variable d'environnement | Source | Description |
|---|---|---|
| `PENPOT_DATABASE_URI` | Construite au démarrage du conteneur à partir de `DB_IP`, `DB_NAME` | Le wrapper shell du point d'entrée exporte `postgresql://$DB_IP:5432/$DB_NAME` (TCP vers l'IP privée de l'instance) |
| `PENPOT_DATABASE_USERNAME` | `DB_USER` | Exportée par le wrapper shell du point d'entrée à partir de `DB_USER` injecté par la plateforme |
| `PENPOT_DATABASE_PASSWORD` | `DB_PASSWORD` (depuis Secret Manager) | Exportée par le wrapper shell du point d'entrée à partir du secret injecté par la plateforme |

### Variables de stockage {#storage-variables}

| Variable d'environnement | Source | Description |
|---|---|---|
| `PENPOT_STORAGE_BACKEND` | `"gcs"` | Demande au backend d'utiliser Google Cloud Storage pour la persistance des ressources |
| `PENPOT_STORAGE_GCS_BUCKET_NAME` | Défini automatiquement sur `gcs-<service-name>-assets` | Le bucket de ressources provisionné à partir de la sortie `storage_buckets` de `Penpot Common` |

### Variables Redis {#redis-variables}

| Variable d'environnement | Source | Description |
|---|---|---|
| `PENPOT_REDIS_URI` | Assemblée à partir de `redis_host`:`redis_port` (valeur par défaut calculée par Terraform), puis réexportée par le wrapper shell du point d'entrée | URI du bus d'événements pub/sub WebSocket. Format : `redis://HOST:PORT/0`. La valeur par défaut côté Terraform utilise comme solution de repli `nfs_server_ip` (ou l'espace réservé `$(NFS_SERVER_IP)`) lorsque `redis_host` est vide, principalement afin que des services supplémentaires puissent y faire référence. Au démarrage du conteneur, le wrapper shell du point d'entrée réexporte `PENPOT_REDIS_URI` à partir des variables d'environnement en direct `NFS_SERVER_IP` (avec une solution de repli vers `REDIS_HOST`) et `REDIS_PORT`, ce qui prime sur la valeur Terraform statique. |

### Variables JVM {#jvm-variables}

| Variable d'environnement | Source | Description |
|---|---|---|
| `JVM_OPTS` | Assemblée à partir de `jvm_min_heap`, `jvm_max_heap` | Définit `-Xms` (heap initial) et `-Xmx` (heap maximum). Par défaut : `"-Xmx1g -Xms512m"`. |

### Variables SMTP (quand `smtp_enabled = true`) {#smtp-variables-when-smtp_enabled--true}

| Variable d'environnement | Source | Description |
|---|---|---|
| `PENPOT_SMTP_ENABLED` | `"true"` lorsque `smtp_enabled = true` | Active l'envoi d'e-mails |
| `PENPOT_SMTP_DEFAULT_FROM` | `var.smtp_from` | Adresse de l'expéditeur par défaut |
| `PENPOT_SMTP_DEFAULT_REPLY_TO` | `var.smtp_reply_to` | Adresse de réponse par défaut |
| `PENPOT_SMTP_HOST` | `var.smtp_host` | Nom d'hôte du serveur SMTP |
| `PENPOT_SMTP_PORT` | `var.smtp_port` | Port SMTP (nombre, converti en chaîne de caractères) |
| `PENPOT_SMTP_USERNAME` | `var.smtp_username` | Nom d'utilisateur pour l'authentification SMTP |
| `PENPOT_SMTP_USE_TLS` | `var.smtp_use_tls` | Indicateur STARTTLS |
| `PENPOT_SMTP_USE_SSL` | `var.smtp_use_ssl` | Indicateur SSL/TLS |

Lorsque `smtp_enabled = false`, aucune des variables `PENPOT_SMTP_*` n'est injectée, et Penpot fonctionne sans envoi d'e-mails.

---

## 8. Différences spécifiques à la plateforme {#8-platform-specific-differences}

| Aspect | Penpot CloudRun | Penpot GKE |
|---|---|---|
| **Type de sonde de démarrage** | TCP (port 6060) — Cloud Run ne prend pas en charge la vivacité TCP, uniquement le démarrage TCP | TCP (port 6060) — `/api/health` renvoie une erreur 404 sur le backend, les sondes HTTP ne sont donc pas utilisées |
| **Sonde de vivacité** | Désactivée — Cloud Run ne prend pas en charge les sondes de vivacité TCP ; `health_check_config` est utilisé à la place | TCP (port 6060) — délai initial de 60 s, période de 30 s |
| **`min_instance_count`** | `0` (par défaut, configurable par l'utilisateur) — défini sur `1` ou plus pour maintenir les sessions WebSocket actives au chaud | `1` (par défaut, configurable par l'utilisateur) — pas de mise à l'échelle à zéro en production |
| **`container_protocol`** | `"http1"` — les WebSockets fonctionnent via le mécanisme Upgrade d'HTTP/1.1 ; `h2c` perturbe le frontend nginx HTTP/1.1 (erreur 502 « protocol error ») | `"http1"` (par défaut) — HTTP/1.1 standard vers les pods |
| **`session_affinity`** | Non applicable dans Cloud Run (équilibrage de charge géré) | `"ClientIP"` par défaut — important pour la stabilité des WebSockets Penpot ; achemine les clients récurrents vers le même pod |
| **`PENPOT_PUBLIC_URI`** | Défini sur l'URL prévue du service Cloud Run du frontend (à l'aide de l'ID de déploiement et de la convention de nommage du projet) | Doit être défini explicitement via `environment_variables` pour GKE — aucune détection automatique équivalente |
| **`DB_HOST`** | Chemin du socket Cloud SQL Auth Proxy (`/cloudsql/...`) | Adresse IP privée Cloud SQL |
| **`enable_nfs`** | `true` (par défaut) — le serveur NFS fait également office d'hôte Redis de repli | `true` (par défaut) — même modèle Redis de repli NFS |
| **Source de l'image** | `"prebuilt"` — images officielles Docker Hub de Penpot, mises en miroir dans Artifact Registry | `"prebuilt"` — identique |
| **Services supplémentaires** | Aucun — service multi-conteneur unique : le frontend est le conteneur d'entrée, le backend et l'exporter sont des sidecars au sein du pod sur localhost | Frontend et exporter en tant que services supplémentaires de déploiement GKE |

---

## 9. Référence des indicateurs de fonctionnalités Penpot {#9-penpot-feature-flags-reference}

La variable `penpot_flags` accepte une liste d'indicateurs séparés par des espaces. Ceux-ci sont transmis directement au backend en tant que variable d'environnement `PENPOT_FLAGS`. Les indicateurs les plus couramment utilisés :

| Indicateur | Effet |
|---|---|
| `enable-registration` | Ignoré par le module : définissez plutôt `registration_open = true`. |
| `disable-registration` | Ignoré par le module : `registration_open = false` (la valeur par défaut) s'en charge. |
| `enable-login-with-password` | Autoriser la connexion avec un e-mail et un mot de passe (méthode d'authentification par défaut). |
| `enable-oidc-google` | Activer la connexion SSO OIDC Google OAuth. Nécessite la configuration des identifiants client OIDC. |
| `enable-oidc-github` | Activer la connexion SSO OIDC GitHub OAuth. |
| `disable-demo-users` | Empêcher la création de comptes de démonstration/invités. Recommandé pour la production. |
| `enable-webhooks` | Activer les rappels de webhooks pour les événements de conception. |
| `enable-email-verification` | Exiger que les nouveaux utilisateurs vérifient leur adresse e-mail avant d'accéder à la plateforme. |

Les indicateurs sont cumulatifs et séparés par des espaces. La valeur par défaut `"disable-registration enable-login disable-demo-users"` permet uniquement aux comptes existants de se connecter ; le module crée le premier (`admin_email`). Pour exiger également des adresses confirmées :

```
penpot_flags = "disable-registration enable-login-with-password disable-demo-users enable-email-verification"
```

Pour un déploiement 100 % SSO (pas de connexion par mot de passe) :

```
penpot_flags = "disable-registration enable-oidc-google disable-demo-users"
```

---

## 10. Modèle d'implémentation {#10-implementation-pattern}

L'exemple suivant montre comment `Penpot_CloudRun` instancie `Penpot_Common` et transmet ses sorties à `App_CloudRun` :

```hcl
# Penpot_CloudRun calls Penpot_Common for application config
module "penpot_app" {
  source = "../Penpot_Common"

  application_version    = var.application_version
  db_name                = var.db_name
  db_user                = var.db_user
  cpu_limit              = var.cpu_limit
  memory_limit           = var.memory_limit
  penpot_flags           = var.penpot_flags
  jvm_max_heap           = var.jvm_max_heap
  jvm_min_heap           = var.jvm_min_heap
  smtp_enabled           = var.smtp_enabled
  smtp_host              = var.smtp_host
  smtp_port              = var.smtp_port
  smtp_from              = var.smtp_from
  smtp_reply_to          = var.smtp_reply_to
  smtp_username          = var.smtp_username
  smtp_use_tls           = var.smtp_use_tls
  smtp_use_ssl           = var.smtp_use_ssl
  enable_cloudsql_volume = var.enable_cloudsql_volume
  enable_image_mirroring = var.enable_image_mirroring
  startup_probe          = var.startup_probe
  liveness_probe         = var.liveness_probe
}

# Assemble the four locals the Foundation Module consumes
locals {
  application_modules    = { penpot = module.penpot_app.config }
  module_env_vars        = { REDIS_HOST = var.redis_host }
  module_secret_env_vars = module.penpot_app.secret_ids  # PENPOT_SECRET_KEY
  module_storage_buckets = module.penpot_app.storage_buckets
  scripts_dir            = abspath("${module.penpot_app.path}/scripts")
}

# Pass assembled config to App_CloudRun
module "app_cloudrun" {
  source = "../App_CloudRun"

  application_modules    = local.application_modules
  module_storage_buckets = local.module_storage_buckets
  scripts_dir            = local.scripts_dir
  # ... all other variables passed through
}
```

---

## 11. Exploration avec la console GCP {#11-exploring-with-the-gcp-console}

`Penpot Common` crée directement uniquement le secret `PENPOT_SECRET_KEY`. Après le déploiement, les autres ressources qu'il définit (le bucket GCS `gcs-<service-name>-assets`, les variables d'environnement du backend) sont visibles via l'infrastructure du module de wrapper.

**Vérification du bucket de ressources :**

Accédez à **Cloud Storage → Buckets** et recherchez `assets` (le bucket est nommé `gcs-<service-name>-assets`). Confirmez que :
- Le bucket existe dans la région attendue.
- Le contrôle d'accès est un accès uniforme au niveau du bucket (`public_access_prevention = "inherited"`).
- Le compte de service Cloud Run ou le compte de service Workload Identity GKE dispose de `roles/storage.objectAdmin` dans la stratégie IAM du bucket.

**Vérification de l'environnement du backend :**

Accédez à **Cloud Run** (ou **GKE → Workloads** pour la variante GKE), sélectionnez le service backend Penpot, puis cliquez sur **Modifier et déployer une nouvelle révision** (il n'est pas nécessaire d'enregistrer). Dans l'onglet **Conteneur**, faites défiler jusqu'à **Variables et secrets** pour confirmer que :

- `PENPOT_FLAGS` est défini correctement.
- `PENPOT_STORAGE_BACKEND` a la valeur `gcs`.
- `PENPOT_STORAGE_GCS_BUCKET_NAME` pointe vers le bucket correct.
- `PENPOT_REDIS_URI` pointe vers l'hôte Redis attendu.
- `JVM_OPTS` contient les valeurs `-Xmx` et `-Xms` attendues.
- `PENPOT_SMTP_ENABLED` a la valeur `true` si SMTP a été configuré.

**Vérification du point de terminaison de santé :**

Une fois le backend déployé, son point de terminaison `/readyz` renvoie le code HTTP 200 lorsque l'application est
prête (remarque : `/api/health` renvoie 404 — Penpot 2.x ne possède pas un tel chemin). Depuis Cloud Shell ou une
machine disposant d'un accès à l'URL du service :

```bash
curl -o /dev/null -s -w "%{http_code}\n" https://BACKEND_SERVICE_URL/readyz
```

Une réponse `200` confirme que le backend a terminé ses migrations PostgreSQL et qu'il est prêt à traiter les requêtes.

---

## 12. Exploration avec gcloud {#12-exploring-with-gcloud}

Les commandes suivantes permettent de vérifier ce que `Penpot Common` a assemblé et de confirmer que le bucket de ressources est correctement configuré.

**Vérifier que le bucket de ressources existe et possède la bonne région :**
```bash
gcloud storage buckets describe gs://gcs-SERVICE_NAME-assets \
  --format="table(name,location,storageClass,iamConfiguration.publicAccessPrevention)"
```

**Vérifier la stratégie IAM sur le bucket de ressources :**
```bash
gcloud storage buckets get-iam-policy gs://gcs-SERVICE_NAME-assets \
  --format="table(bindings.role,bindings.members)"
```

**Vérifier l'environnement du service Cloud Run backend (vérifier PENPOT_FLAGS, JVM_OPTS, PENPOT_STORAGE_BACKEND) :**
```bash
gcloud run services describe SERVICE_NAME \
  --project=PROJECT_ID \
  --region=REGION \
  --format="yaml(spec.template.spec.containers[0].env)"
```

**Vérifier que PENPOT_REDIS_URI est défini correctement dans la révision en cours d'exécution :**
```bash
gcloud run revisions describe REVISION_NAME \
  --project=PROJECT_ID \
  --region=REGION \
  --format="json" | \
  python3 -c "import sys,json; [print(e['name'],'=',e.get('value','[secret]')) for e in json.load(sys.stdin)['spec']['containers'][0]['env'] if 'PENPOT' in e['name'] or 'JVM' in e['name']]"
```

**Lister tous les objets du bucket de ressources (miniatures de conception et fichiers importés) :**
```bash
gcloud storage ls gs://gcs-SERVICE_NAME-assets --recursive | head -50
```

**Vérifier la taille du bucket de ressources (utile pour estimer la croissance) :**
```bash
gcloud storage du gs://gcs-SERVICE_NAME-assets --summarize
```

**Confirmer que l'instance Cloud SQL PostgreSQL 15 est en cours d'exécution :**
```bash
gcloud sql instances list \
  --project=PROJECT_ID \
  --filter="databaseVersion:POSTGRES_15" \
  --format="table(name,state,databaseVersion,region,settings.dataDiskSizeGb)"
```

**Vérifier que la base de données et l'utilisateur `penpot` existent :**
```bash
gcloud sql databases list \
  --instance=INSTANCE_NAME \
  --project=PROJECT_ID \
  --format="table(name,charset,collation)"

gcloud sql users list \
  --instance=INSTANCE_NAME \
  --project=PROJECT_ID \
  --format="table(name,host,type)"
```

**Tester le point de terminaison `/readyz` depuis Cloud Shell :**
```bash
# Replace with the actual backend Cloud Run service URL
curl -s -o /dev/null -w "%{http_code}\n" https://BACKEND_URL/readyz
```

**Vérifier Cloud Logging pour le démarrage du backend Penpot et la sortie des migrations :**
```bash
gcloud logging read \
  'resource.type="cloud_run_revision" AND resource.labels.service_name="penpot-backend" AND textPayload:"migration"' \
  --project=PROJECT_ID \
  --limit=20 \
  --format="table(timestamp,textPayload)"
```

<!-- related-guides -->

## Guides associés {#related-guides}

- [Penpot sur Google Cloud Run](Penpot_CloudRun.md) — cette configuration déployée sur Cloud Run.
- [Module GKE Penpot — Guide de configuration](Penpot_GKE.md) — cette configuration déployée sur GKE.
