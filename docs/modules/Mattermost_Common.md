---
title: "Mattermost Common Shared Configuration Module"
description: "Shared configuration reference for the Mattermost module — application-layer settings consumed by both the Cloud Run and GKE Autopilot deployments."
---

# Mattermost Common Shared Configuration Module

The `Mattermost Common` module defines the Mattermost team messaging platform configuration for the RAD Modules ecosystem. It is a **pure configuration module** — it creates no GCP resources and produces a `config` output consumed by platform-specific wrapper modules (`Mattermost CloudRun` and `Mattermost GKE`).

## 1. Overview

**Purpose**: To centralise all Mattermost-specific configuration (custom container image, PostgreSQL 15 database setup, environment variable mapping, health probes, and initialization job) in a single module shared by both Cloud Run and GKE deployments.

**Architecture**:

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

**Key characteristics**:
- Uses **PostgreSQL 15** — Mattermost requires PostgreSQL 13 or later and does not support MySQL.
- Creates **one GCP resource of its own**: a Secret Manager secret with the generated first password of the user `admin` (output `admin_password_secret_id`). Mattermost generates its internal signing keys, session secrets, and encryption keys itself at first startup and persists them in the PostgreSQL database.
- Exposes a **dedicated health endpoint** at `/api/v4/system/ping` — used by both startup and liveness probes for precise health signalling. This is distinct from most other modules that probe the application root path (`/`).
- **The base image defaults to `mattermost/mattermost-team-edition`** — `Mattermost_Common` itself has no `edition` variable. Edition selection is implemented by the wrapper modules (`Mattermost_CloudRun`, `Mattermost_GKE`): when `edition = "enterprise"` they override the Dockerfile's `MM_IMAGE` build argument to `mattermost/mattermost-enterprise-edition`, which is what the custom build actually uses.
- **Redis settings without effect**: when `enable_redis = true`, `MM_CACHEBACKEND`, `MM_REDIS_ADDRESS` and `MM_REDIS_PASSWORD` are injected, but Mattermost reads none of them.

---

## 2. Outputs

### `config`
The application configuration object passed to the platform module via `application_config`.

| Field | Value / Description |
|---|---|
| `app_name` | `"mattermost"` |
| `application_version` | Version tag (default: `"9.11.2"`) |
| `container_image` | `"mattermost/mattermost-team-edition"` (hardcoded; wrapper modules override this to the enterprise image when `edition = "enterprise"`) |
| `image_source` | `"custom"` — a custom wrapper image is built from the Common module Dockerfile |
| `enable_image_mirroring` | `var.enable_image_mirroring` (default `true`) — mirrors the Mattermost Docker Hub image to Artifact Registry before deployment |
| `container_build_config` | `dockerfile_path = "Dockerfile"`, `context_path = "."`, `build_args = { MM_VERSION = <version, "latest" mapped to "9.11.2"> }` (an app-specific arg name so the Foundation's generic `APP_VERSION` injection cannot override it) |
| `container_port` | `8065` |
| `database_type` | `"POSTGRES_15"` |
| `db_name` | Database name (default: `"mattermost"`) |
| `db_user` | Database user (default: `"mattermost"`) |
| `enable_cloudsql_volume` | Whether to mount the Cloud SQL Auth Proxy sidecar (default: `true`) |
| `cloudsql_volume_mount_path` | `"/cloudsql"` |
| `gcs_volumes` | List of GCS Fuse volume mounts passed through from `var.gcs_volumes` |
| `container_resources` | CPU: `2000m`, Memory: `2Gi` (default; higher values recommended for active teams) |
| `environment_variables` | Core Mattermost environment variables (see §4) merged with `var.environment_variables` |
| `secret_environment_variables` | `var.secret_environment_variables` — secret env vars passed to the container; managed externally by default |
| `initialization_jobs` | Default `db-init` and `create-admin` jobs plus any custom jobs — see §5 |
| `startup_probe` | HTTP `GET /api/v4/system/ping`, 30s initial delay, 10s timeout, 10s period, 30 failure threshold |
| `liveness_probe` | HTTP `GET /api/v4/system/ping`, 30s initial delay, 5s timeout, 30s period, 3 failure threshold |

### `secret_ids`
An empty map (`{}`). The running service needs no application secret: Mattermost generates its own internal keys at first startup and stores them in PostgreSQL. The first administrator password goes only to the `create-admin` job (§5). The wrapper modules' `module_secret_env_vars` is set to this empty map.

### `admin_password_secret_id`
Name of the Secret Manager secret that holds the first password of the user `admin`. The wrapper modules return it as `admin_password_secret`.

### `storage_buckets`
A single-element list declaring one `data` bucket (`name_suffix = "data"`, `STANDARD` class, `force_destroy = true`, versioning off, `public_access_prevention = "enforced"`). The wrapper modules forward this output verbatim as `module_storage_buckets`, so the bucket is actually provisioned — despite this, the module's primary file-storage path is `gcs_volumes` (mounted at `/mattermost/data`), not this bucket.

### `path`
The absolute path to the module directory, used by wrapper modules to locate the `scripts/` directory.

---

## 3. Input Variables

### Application

| Variable | Type | Default | Description |
|---|---|---|---|
| `application_name` | `string` | `"mattermost"` | Application name — used as base name for resources. |
| `application_version` | `string` | `"9.11.2"` | Mattermost Docker image tag. Increment to deploy a new release. |
| `description` | `string` | `"Initialize Mattermost database schema"` | Description used in the default `db-init` job. |
| `db_name` | `string` | `"mattermost"` | PostgreSQL database name. |
| `db_user` | `string` | `"mattermost"` | PostgreSQL application user. |
| `cpu_limit` | `string` | `"2000m"` | CPU limit for the Mattermost container. |
| `memory_limit` | `string` | `"2Gi"` | Memory limit for the Mattermost container. |
| `environment_variables` | `map(string)` | `{}` | Extra environment variables merged into the core Mattermost configuration. |
| `initialization_jobs` | `list(object)` | `[]` | Custom init jobs. They run alongside the default `db-init` and `create-admin` jobs. |
| `startup_probe` | `object` | see §6 | Startup health probe configuration. |
| `liveness_probe` | `object` | see §6 | Liveness health probe configuration. |
| `enable_image_mirroring` | `bool` | `true` | Mirror the container image to Artifact Registry before deployment. |
| `min_instance_count` | `number` | `1` | Minimum number of running instances. Default `1` prevents scale-to-zero in Cloud Run. |
| `max_instance_count` | `number` | `3` | Maximum number of running instances. |
| `region` | `string` | `"us-central1"` | GCP region for resource deployment. |
| `site_url` | `string` | `""` | The public URL where Mattermost is accessible. Sets `MM_SERVICESETTINGS_SITEURL`. |

> `edition` is **not** a `Mattermost_Common` variable — it is declared on the wrapper modules (`Mattermost_CloudRun`, `Mattermost_GKE`) and used there to select the container image. See §9.

### Storage & Volumes

| Variable | Type | Default | Description |
|---|---|---|---|
| `enable_cloudsql_volume` | `bool` | `true` | Mount Cloud SQL Auth Proxy sidecar socket. |
| `gcs_volumes` | `list(object)` | `[]` | GCS Fuse volume mounts. Each entry: `name`, `bucket_name`, `mount_path`, `readonly`, `mount_options`. Mount at `/mattermost/data` for persistent file uploads. |

### Redis Integration

| Variable | Type | Default | Description |
|---|---|---|---|
| `enable_redis` | `bool` | `false` | Has no effect. Mattermost accepts a Redis cache only with a licence that includes clustering and does not start without one, so the module does not switch it on. Sign-in sessions are kept in the database, not in Redis. |
| `redis_host` | `string` | `""` | Redis hostname or IP address. Required when `enable_redis = true`. |
| `redis_port` | `string` | `"6379"` | Redis server TCP port. |
| `redis_auth` | `string` | `""` | Redis AUTH password. Marked `sensitive` in Terraform, but injected as a **plain** `MM_REDIS_PASSWORD` environment variable (not a Secret Manager reference) when non-empty — `secret_environment_variables` is always `{}` from this module. |

---

## 4. Environment Variables

Mattermost Common injects a set of core environment variables into every deployment. All Mattermost configuration uses the `MM_` prefix with double-underscore path notation for nested settings.

### Core Service Settings

| Variable | Value / Source | Purpose |
|---|---|---|
| `MM_SERVICESETTINGS_LISTENADDRESS` | `:8065` | Binds Mattermost's HTTP server to all interfaces on port 8065. |
| `MM_METRICSSETTINGS_LISTENADDRESS` | `:8067` | Prometheus-format metrics endpoint. Integrate with Cloud Monitoring via remote write. |
| `MM_SERVICESETTINGS_SITEURL` | `var.site_url` (when non-empty); otherwise the entrypoint derives it at boot from the platform-injected service URL (`CLOUDRUN_SERVICE_URL`, else `GKE_SERVICE_URL`) | The public URL for link generation in emails, permalinks, invitations and OAuth callbacks. |
| `MM_SERVICESETTINGS_TRUSTEDPROXYIPHEADER` | `X-Forwarded-For` | Tells Mattermost to trust the `X-Forwarded-For` header from Cloud Run's and the load balancer's proxy layer for correct client IP extraction. |

### Settings

| Variable | Default | Purpose |
|---|---|---|
| `MM_CONFIG` | the database connection, set by the entrypoint | Keeps the settings in the database, so changes made in the System Console and the generated encryption key survive a restart. A setting that is also given as an `MM_*` variable always follows the variable and cannot be changed in the System Console. |

### File Storage

| Variable | Value | Purpose |
|---|---|---|
| `MM_FILESETTINGS_DRIVERTYPE` | `local` | Instructs Mattermost to use local filesystem storage. When a GCS FUSE volume is mounted at `/mattermost/data`, this resolves to durable object storage transparently. |
| `MM_FILESETTINGS_DIRECTORY` | `/mattermost/data/` | File storage path — must match the GCS FUSE or NFS mount point. |

### Logging

| Variable | Value | Purpose |
|---|---|---|
| `MM_LOGSETTINGS_CONSOLELEVEL` | `INFO` | Log level written to stdout. Cloud Run and GKE capture stdout to Cloud Logging automatically. |
| `MM_LOGSETTINGS_ENABLEFILE` | `false` | Disables file-based logging. File logs are not appropriate for containerised deployments — all log output goes to stdout and is captured by Cloud Logging. |

### Email Batching

| Variable | Value | Purpose |
|---|---|---|
| `MM_EMAILSETTINGS_ENABLEEMAILBATCHING` | `false` | Disabled for Cloud Run compatibility. Email batching requires an in-memory queue that does not survive container restarts or scale-to-zero events. |

### Redis Cache (injected when `enable_redis = true`)

| Variable | Value / Source | Purpose |
|---|---|---|
| `MM_CACHEBACKEND` | `redis` | Not read by Mattermost. |
| `MM_REDIS_ADDRESS` | `<redis_host>:<redis_port>` | Not read by Mattermost. |
| `MM_REDIS_PASSWORD` | `var.redis_auth` (when non-empty) | Not read by Mattermost. |

When `enable_redis = false`, `MM_CACHEBACKEND` is set to `memory` and no Redis connection variables are injected.

---

## 5. Initialization Jobs

Two jobs run by default: `db-init`, then `create-admin`. The `db-init` job:

| Field | Value |
|---|---|
| Image | `postgres:15-alpine` |
| Script | `scripts/db-init.sh` |
| Secrets required | `DB_PASSWORD` (application user password), `ROOT_PASSWORD` (PostgreSQL superuser, optional) |
| `execute_on_apply` | `true` |
| CPU / Memory | `1000m` / `512Mi` |
| Timeout | 600s, 1 retry |

`db-init.sh` behaviour:
1. Connects to Cloud SQL PostgreSQL via the Auth Proxy Unix socket or TCP.
2. Creates the `mattermost` user with the password from Secret Manager if it does not exist.
3. Creates the `mattermost` database if it does not exist.
4. Grants the `mattermost` user full privileges on the database.
5. Verifies connectivity by running a simple `SELECT 1` query as the application user.

Mattermost then runs its own schema migrations on startup — the `db-init` job only creates the empty database and user; it does not initialise the Mattermost schema. This is by design: Mattermost's built-in migration system handles schema setup and version upgrades automatically.

The `create-admin` job (`scripts/create-admin.sh`, `2Gi`, timeout 1800s, 1 retry) runs in Mattermost's own image after `db-init`, before the site is created or updated. If the database already has users, it changes nothing. If not, it starts Mattermost on an address only the job can reach and creates the system administrator `admin` (e-mail `admin@example.com`) with the password from Secret Manager. Any unclear answer fails the job, and with it the deployment.

Jobs you add run alongside the built-in ones; a job with the same name replaces the built-in one.

---

## 6. Health Probes

`Mattermost_Common` declares `startup_probe`/`liveness_probe` variables that default to targeting the `/api/v4/system/ping` endpoint. This endpoint is part of Mattermost's REST API and returns `HTTP 200` when the server is fully initialised, database-connected, and ready to serve requests.

This is a more precise health signal than probing the root path (`/`): the ping endpoint validates that Mattermost has successfully connected to PostgreSQL and completed any pending schema migrations.

| Probe | Path | Initial Delay | Timeout | Period | Failure Threshold | Purpose |
|---|---|---|---|---|---|---|
| **Startup** | `/api/v4/system/ping` | 30s | 10s | 10s | 30 | Allows up to 330 seconds total for Mattermost to complete database migration and initialise. Generous threshold accommodates first-run schema creation on a fresh database. |
| **Liveness** | `/api/v4/system/ping` | 30s | 5s | 30s | 3 | Restarts the container if Mattermost becomes unresponsive or loses its database connection. |

**This table is `Mattermost_Common`'s own variable default, not what every platform actually deploys.** `Mattermost_GKE` forwards `startup_probe`/`liveness_probe` unchanged, so GKE does use these paths and defaults. `Mattermost_CloudRun`, however, declares its **own** `startup_probe`/`liveness_probe` variables that default to `path = "/"` instead — that default silently overrides `Mattermost_Common`'s default when forwarded in `mattermost.tf`, so **Cloud Run's real deployed probes default to the root path, not `/api/v4/system/ping`**, unless the operator explicitly overrides them (see `docs/modules/Mattermost_CloudRun.md` §C).

`Mattermost_CloudRun` and `Mattermost_GKE` also each declare separate `startup_probe_config`/`health_check_config` variables. These are **not** an alternate way to configure the same probes and do **not** default to the same paths as the table above — they are dead for Mattermost on both platforms, wired only into each Foundation module's own internal, unused fallback preset (`App_CloudRun`'s `cloudrunapp` / `App_GKE`'s `gkeapp`). Overriding them has no effect on the deployed service/pod; use `startup_probe`/`liveness_probe` instead.

Separately, this module's `config` output also sets a third key, `readiness_probe` (hardcoded to `path = "/api/v4/system/ping"` in `main.tf`), which is likewise dead — neither `App_CloudRun` nor `App_GKE` reads a `readiness_probe` field from the application config, so it has no runtime effect on either platform.

---

## 7. Scripts and Container Image

All supporting files are in `scripts/`. The `scripts/` directory is used as the Docker build context.

### `Dockerfile`
Wraps the official Mattermost image, `FROM ${MM_IMAGE}:${MM_VERSION}`:
- Two build arguments: `MM_IMAGE` (default `mattermost/mattermost-team-edition`; the wrappers set `mattermost/mattermost-enterprise-edition` when `edition = "enterprise"`) and `MM_VERSION` (default `9.11.2`).
- Switches to `root` only to install the entrypoint wrapper, then drops back to the image's built-in `mattermost` uid (`2000`).
- Copies `entrypoint.sh` to `/usr/local/bin/mm-entrypoint.sh` and uses it as the `ENTRYPOINT` — this wrapper maps the Foundation's `DB_*` variables into `MM_SQLSETTINGS_DATASOURCE` before starting the server; all other `MM_*` settings are injected directly as environment variables.
- Exposes port `8065` (HTTP).

### `db-init.sh`
Creates the PostgreSQL database and user before Mattermost's first startup:
1. Resolves the PostgreSQL connection from `DB_HOST` (Unix socket path for Auth Proxy, or TCP hostname).
2. Connects using `ROOT_PASSWORD` or falls back to peer authentication if the root password is not available.
3. Creates the application user with `DB_PASSWORD` from Secret Manager.
4. Creates the `mattermost` database owned by the application user.
5. Verifies connectivity as the application user.
6. Signals the Cloud SQL Proxy to shut down cleanly.

---

## 8. Platform-Specific Differences

| Aspect | Mattermost CloudRun | Mattermost GKE |
|---|---|---|
| **Default `min_instance_count`** | `1` — prevents scale-to-zero from disconnecting WebSocket sessions. | `1` — always at least one pod running. |
| **Default `max_instance_count`** | `5` | `5` |
| **Health probe path** | `/` (Cloud Run module default); override to `/api/v4/system/ping` for precise signalling. | `/api/v4/system/ping` — GKE module uses the precise Mattermost health endpoint by default. |
| **Cloud SQL connectivity** | Auth Proxy Unix socket via `enable_cloudsql_volume = true` (default). | `enable_cloudsql_volume = true` by default in GKE too — but this injects a `cloud-sql-proxy` sidecar listening on TCP `127.0.0.1`, not a Unix socket; `entrypoint.sh` connects over that loopback TCP address. |
| **File storage** | GCS FUSE volumes (`gcs_volumes`) or NFS. GCS FUSE is preferred for Cloud Run. | GCS FUSE volumes via CSI driver (`gcs_volumes`) or NFS. GCS FUSE or StatefulSet PVC for GKE. |
| **WebSocket timeout** | Cloud Run's 60-min max request timeout limits WebSocket lifetime. Set `timeout_seconds = 3600`. | No timeout constraint — GKE connections persist indefinitely. Better choice for production. |
| **Session affinity** | Not applicable to Cloud Run (serverless). | `session_affinity = "ClientIP"` default — required for consistent Mattermost admin sessions across pod replicas. |
| **`site_url`** | Optional — left empty, it is derived at boot from the Cloud Run service URL. Set it when you serve Mattermost on a custom domain. | Optional — left empty, it is derived at boot from the load-balancer URL. Set it when you serve Mattermost on a custom domain. |

---

## 9. Edition Selection

The `edition` variable is declared on the **wrapper modules** (`Mattermost_CloudRun`, `Mattermost_GKE`), not on `Mattermost_Common` — see §3. When `edition = "enterprise"`, the wrapper overrides the custom build's `MM_IMAGE` build argument to `mattermost/mattermost-enterprise-edition`, so the Dockerfile builds `FROM` the Enterprise image (see §7). `BuildEnterpriseReady` in `/api/v4/config/client` confirms which edition is running.

| `edition` | Image | Notes |
|---|---|---|
| `"team"` (default) | `mattermost/mattermost-team-edition:<version>` | Free. Supports up to unlimited users with standard messaging, channels, integrations, and webhooks. |
| `"enterprise"` | `mattermost/mattermost-enterprise-edition:<version>` | Requires a paid licence key. Unlocks LDAP/AD sync, SAML SSO, advanced compliance controls, custom retention, multi-region HA clustering, and enterprise security features. |

To activate Enterprise features, set `edition = "enterprise"` and provide the licence key via `environment_variables`:

```hcl
edition = "enterprise"

environment_variables = {
  MM_LicenseKey = "your-enterprise-licence-key"
}
```

Or use `secret_environment_variables` to avoid storing the licence key in plaintext:

```hcl
secret_environment_variables = {
  MM_LicenseKey = "mattermost-licence-key"
}
```

---

## 10. Implementation Pattern

The following example illustrates how `Mattermost_CloudRun` instantiates `Mattermost_Common`:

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

Key differences from Ghost Common's pattern:
- `module_secret_env_vars` is always empty (`{}`) — Mattermost manages its own secrets internally.
- `module_storage_buckets` is a single `data` bucket, forwarded verbatim from `Mattermost_Common`'s output — unlike most Common modules, the bucket is declared in Common rather than the wrapper.
- `edition` is **not** passed into `module "mattermost_app"` at all — it exists only on the wrapper module and is consumed locally to override the build's `MM_IMAGE` argument. Redis variables, by contrast, genuinely are forwarded into `Mattermost_Common`.

<!-- related-guides -->

## Related guides

- [Mattermost on Google Cloud Run](Mattermost_CloudRun.md) — this configuration deployed on Cloud Run.
- [Mattermost GKE Module — Configuration Guide](Mattermost_GKE.md) — this configuration deployed on GKE.
