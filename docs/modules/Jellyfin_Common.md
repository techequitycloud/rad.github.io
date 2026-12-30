---
title: "Jellyfin Common \u2014 Shared Application Configuration"
description: "Shared configuration reference for the Jellyfin module — application-layer settings consumed by both the Cloud Run and GKE Autopilot deployments."
---

# Jellyfin Common — Shared Application Configuration

`Jellyfin_Common` is the **shared application layer** for Jellyfin. It is
not deployed on its own; instead it supplies the Jellyfin-specific configuration
that both [Jellyfin_GKE](Jellyfin_GKE.md) and
[Jellyfin_CloudRun](Jellyfin_CloudRun.md) build on, so the two platform
variants behave identically where it matters. End users never configure this layer
directly — it has no deployment UI inputs of its own — but understanding what it
provides explains the defaults you see in the platform docs.

For the infrastructure that actually provisions and runs Jellyfin, see the
platform guides ([Jellyfin_GKE](Jellyfin_GKE.md),
[Jellyfin_CloudRun](Jellyfin_CloudRun.md)) and the foundation guides
([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. What this layer provides

| Area | Provided by Jellyfin_Common | Where it surfaces |
|---|---|---|
| Authentication | Generates the password of the first administrator, `admin`, and stores it in **Secret Manager**; the container creates the account before a new site is reachable | `admin_password_secret` output of the platform deployment |
| Optional API key | When `enable_api_key = true`, generates a 32-char random API key and stores it in **Secret Manager** | Injected automatically; retrieve via Secret Manager (see below) |
| Container image | Thin-wraps the official `jellyfin/jellyfin` image so the foundation can mirror it into Artifact Registry | `container_image` output of the platform deployment |
| Database engine | **None** — Jellyfin uses internal SQLite databases under `/config` (`database_type = "NONE"`) | §Database in the platform guides |
| Database bootstrap | **None** — there is no `db-init` job; Jellyfin manages its own storage | n/a |
| Object storage | Declares the **Cloud Storage** `storage` bucket that backs `/config` on Cloud Run | `storage_buckets` output |
| Core settings | Sets `JELLYFIN_CONFIG_DIR = /config` and the container port `8096` | Application behaviour in the platform guides |
| Health checks | Supplies the default startup/liveness probes targeting `/health` | §Observability in the platform guides |

---

## 2. Secrets in Secret Manager

The layer always generates one secret: the password of the first administrator, `admin`,
stored as `secret-<prefix>-<app>-admin-password`. The container reads it only while the site
has no administrator. Changing the secret later does not change the password in Jellyfin, and a
password changed in Jellyfin is not written back. An existing site keeps its accounts and
passwords. Jellyfin uses no encryption key and no JWT signing secret.

The **only optional secret** is an API key, gated behind `enable_api_key`
(default `false`):

- When `enable_api_key = true`, a 32-character random value is generated and stored
  in Secret Manager under the name `secret-<prefix>-<app>-api-key` (for example
  `secret-<prefix>-jellyfin-api-key`).
- When `enable_api_key = false` (the default), no API key secret is created.

**Known bug — this secret is not actually usable by Jellyfin.** The `secret_ids`
and `secret_values` outputs both key the generated value under the env-var name
`QDRANT__SERVICE__API_KEY` — a copy-paste leftover from the Qdrant_Common module
this module was cloned from (see the `# Injected as QDRANT__SERVICE__API_KEY env
var` comment in `main.tf`). Jellyfin never reads that or any environment variable
for API-key authentication — the entrypoint script (see §4) does not use it either, and API
keys can only be created via an authenticated Dashboard/REST call. So today,
`enable_api_key = true` only creates an **orphaned** Secret Manager secret; it does
not pre-provision a working API key. Jellyfin creates and manages API keys itself
through **Dashboard → API Keys** in the web UI — that remains the only way to get
a usable key.

Retrieve the secret after deployment (only when `enable_api_key = true`):

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~api-key"

# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

See [App_Common](App_Common.md) for the shared secret and Workload Identity model.

---

## 3. Database engine and bootstrap

Jellyfin does **not** use an external database. All of its state — the media
library index, user accounts, playback history, and settings — lives in **internal
SQLite databases** written under `/config`. Consequently:

- `database_type = "NONE"` — no Cloud SQL instance, database, or user is created for
  Jellyfin.
- There is **no `db-init` job** — Jellyfin initialises its own SQLite files on first
  boot; nothing has to be bootstrapped ahead of time.
- No PostgreSQL extensions, no `pgvector`, and no Redis are involved.

Because the databases are files on the persistent `/config` volume, durability is a
function of the storage backend, not a managed database service (see §5 and §7). If
you need custom data loading or migration tasks, you can supply your own
`initialization_jobs`; none is provided by default.

---

## 4. Container image and entrypoint

Jellyfin uses a **thin-wrapper Dockerfile** on top of the official image. It adds one
entrypoint script, which creates the administrator of a new site and then runs the upstream
image's own command:

```dockerfile
ARG JELLYFIN_VERSION=10.10.7
FROM jellyfin/jellyfin:${JELLYFIN_VERSION}
```

- **`image_source = "custom"`** — the foundation builds the image with Cloud Build into
  Artifact Registry. The build adds only `entrypoint.sh` and `admin-first.sh`.
- **App-specific build ARG** — the Dockerfile reads `JELLYFIN_VERSION`, **not** the
  generic `APP_VERSION` that the foundation injects (and would force to `latest`).
  When `application_version = "latest"` the Common layer pins the build to
  `10.10.7`; otherwise it passes the requested version straight through.
- **No configuration translation** — Jellyfin needs no database wiring or URL rewriting at
  boot.

---

## 5. Core application settings

`Jellyfin_Common` establishes the minimal environment Jellyfin needs to come up on
first boot and write its state to the persistent volume:

- **`JELLYFIN_CONFIG_DIR = "/config"`** — points Jellyfin's configuration, SQLite
  databases, metadata, plugins, transcode cache, and logs at the persistent volume.
  Everything Jellyfin persists lives under this single directory.
- **Container port `8096`** — Jellyfin serves HTTP on port 8096 by default, matching
  the module's `container_port`.
- **No telemetry, queue, or execution-mode settings** — there is nothing further to
  configure at boot; the administrator adds the libraries in the web UI.

Platform-specific mounting of `/config`:

- **Cloud Run** mounts the `storage` Cloud Storage bucket at `/config` via GCS FUSE
  (`enable_gcs_storage_volume = true`).
- **GKE** with `stateful_pvc_enabled = true` mounts a block PVC at `/config` and sets
  `enable_gcs_storage_volume = false` to avoid a double-mount at the same path.

---

## 6. Health probe behaviour

Both the startup and liveness probes issue an **HTTP GET `/health`**, which returns
the plain string `Healthy` with a `200` status and requires **no authentication** —
so the probes pass as soon as the server is serving, independent of any admin login.

- **Startup probe** — `initial_delay = 15s`, `timeout = 5s`, `period = 10s`,
  `failure_threshold = 55`.
- **Liveness probe** — `initial_delay = 30s`, `timeout = 5s`, `period = 30s`,
  `failure_threshold = 3`.

---

## 7. Object storage

A single **Cloud Storage** bucket is declared here and provisioned by the foundation,
which also grants the workload service account access:

- **`name_suffix = "storage"`**, storage class **STANDARD**, with
  `public_access_prevention = "enforced"`.
- On Cloud Run it backs `/config` via GCS FUSE, so it holds Jellyfin's SQLite
  databases, metadata, cache, and logs.

List it with:

```bash
gcloud storage buckets list --project "$PROJECT"
```

**Note on storage type.** A media server ideally wants **block storage** for its
SQLite-heavy `/config` directory and transcode cache. On GKE, the block PVC
(`stateful_pvc_enabled = true`) is the best fit — low-latency random I/O against the
SQLite files. Cloud Run's GCS FUSE mount works but has higher latency and is better
suited to light use; heavy libraries and active transcoding are far happier on the
GKE block PVC.

The GKE block PVC defaults to the SSD-backed `standard-rwo` StorageClass, which
draws the tight regional `SSD_TOTAL_GB` quota — and scaling the app to zero does
**not** release the PVC, so a campaign of stateful modules can exhaust that quota.
Jellyfin is exactly the media/SQLite case this affects: it doesn't need SSD IOPS,
so on a quota-constrained project override to HDD with
`-var stateful_pvc_storage_class=rad-hdd-rwo` (`pd-standard`, drawing the much larger
`DISKS_TOTAL_GB` quota instead) — still a real block device, so it preserves the
SQLite write-locking integrity the block PVC exists for.

---

For the Jellyfin-specific, user-facing configuration (variables by group,
outputs, and how to explore each service from the Console and CLI), see the platform
guides: **[Jellyfin_GKE](Jellyfin_GKE.md)** and
**[Jellyfin_CloudRun](Jellyfin_CloudRun.md)**.

<!-- related-guides -->

## Related guides

- [Jellyfin on Google Cloud Run](Jellyfin_CloudRun.md) — this configuration deployed on Cloud Run.
- [Jellyfin on GKE Autopilot](Jellyfin_GKE.md) — this configuration deployed on GKE.
