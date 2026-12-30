---
title: "Twenty Common \u2014 Shared Application Configuration"
description: "Shared configuration reference for the Twenty module — application-layer settings consumed by both the Cloud Run and GKE Autopilot deployments."
---

# Twenty Common — Shared Application Configuration

`Twenty_Common` is the **shared application layer** for Twenty CRM. It is not deployed
on its own; instead it supplies the Twenty-specific configuration that both
[Twenty_GKE](Twenty_GKE.md) and [Twenty_CloudRun](Twenty_CloudRun.md) build on, so
the two platform variants behave identically where it matters. End users never
configure this layer directly — it has no deployment UI inputs of its own — but
understanding what it provides explains the defaults you see in the platform docs.

For the infrastructure that actually provisions and runs Twenty, see the platform
guides ([Twenty_GKE](Twenty_GKE.md), [Twenty_CloudRun](Twenty_CloudRun.md)) and the
foundation guides ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. What this layer provides

| Area | Provided by Twenty_Common | Where it surfaces |
|---|---|---|
| App secret | Generates `APP_SECRET` / `ENCRYPTION_KEY` and stores it in **Secret Manager** | Retrieve via Secret Manager (see below) |
| First administrator password | Generates the first password of `admin@example.com` and stores it in **Secret Manager** | `admin_password_secret_id` output |
| Container image | Pins `twentycrm/twenty` and wraps it with a custom entrypoint via Cloud Build | `container_image` output of the platform deployment |
| Database engine | Fixes **Cloud SQL for PostgreSQL 15** as the only supported engine | §Database in the platform guides |
| Database bootstrap | Defines four first-deploy jobs: `db-init` (creates DB and user), `twenty-migrate` (runs schema migrations), `twenty-verify` (fails the apply if the schema ends up empty), and `create-admin` (creates the first administrator) | `initialization_jobs` output |
| Background job mode | Sets `MESSAGE_QUEUE_TYPE` to `pg-boss` (default) or `bull-mq` (when Redis enabled) | Application behaviour in the platform guides |
| Object storage | Always declares the **Cloud Storage** bucket, and by default a mount of it for uploaded files | `storage_buckets` output, `config.gcs_volumes` |
| Core settings | Injects baseline environment variables (`SERVER_URL`, `FRONT_BASE_URL`, `STORAGE_TYPE`, `DISABLE_DB_MIGRATIONS`) | Application behaviour in the platform guides |
| Health checks | Supplies the default startup and liveness probe configuration (`/healthz` with generous first-boot window) | §Observability in the platform guides |

---

## 2. App secret in Secret Manager

The `APP_SECRET` / `ENCRYPTION_KEY` is generated automatically and stored as a Secret
Manager secret — it is never set in plain text. A 30-second propagation delay ensures
Secret Manager replication completes before the service or pods attempt to read it.

Retrieve the secret after deployment:

```bash
# The secret name follows the deployment's resource prefix; list and read it:
gcloud secrets list --project "$PROJECT" --filter="name~app-secret"
gcloud secrets versions access latest --secret=<app-secret-name> --project "$PROJECT"
```

The secret is mapped to both `APP_SECRET` and `ENCRYPTION_KEY` environment variable
names, ensuring compatibility across Twenty versions that use either name for JWT
signing. Do not manually rotate this secret unless you are prepared to invalidate all
active user sessions.

**First administrator password.** `Twenty_Common` also generates the first password of
`admin@example.com` and gives it only to the `create-admin` job (§3). The output
`admin_password_secret_id` names the secret; the platform guides return it as
`admin_password_secret`.

The database password is generated and managed separately by the foundation; its secret
name is reported in the platform deployment outputs (`database_password_secret`). See
[App_Common](App_Common.md) for the shared secret and Workload Identity model.

---

## 3. Database engine and bootstrap

Twenty requires **PostgreSQL 15**; the engine is fixed and MySQL is not supported. On
the first deployment four one-shot jobs run sequentially before the application starts:

1. **`db-init`** — uses the `postgres:15-alpine` image, connects to Cloud SQL through
   the Auth Proxy (via `ROOT_PASSWORD` from Secret Manager), and idempotently:
   - creates the application user with the generated password,
   - creates the application database owned by that user,
   - grants all privileges on the database and schema,
   - installs the `uuid-ossp` extension (required by Twenty).

2. **`twenty-migrate`** — uses the deployed Twenty application image with
   `DISABLE_DB_MIGRATIONS=false` to run TypeORM schema migrations. It uses Twenty's own entrypoint, so no
   external tooling is required. This job depends on `db-init` completing first, and
   retries up to 3 times because a fresh tenant's Cloud SQL instance can still be
   settling when this job races in.

3. **`twenty-verify`** — a guard job that depends on `twenty-migrate` completing first.
   An init-job failure does NOT fail the module apply on its own, so a raced or failed
   `twenty-migrate` could otherwise leave a healthy-looking service pointed at an
   **empty** database — every backend query then dies with
   `relation "core.keyValuePair" does not exist`, and the UI shows "Unable to Reach
   Back-end". `twenty-verify` connects with the `postgres:15-alpine` image, counts
   tables in the `core` schema, and **fails the apply** if it finds none, turning a
   silent empty-DB deploy into a loud, retryable error.

4. **`create-admin`** — runs after `twenty-verify` in the Twenty image. Only if Twenty has
   no user does it create `admin@example.com` with the generated password and a workspace
   named "Twenty", which the owner can rename. Otherwise it changes nothing.

All four jobs are safe to re-run. The main application container runs with
`DISABLE_DB_MIGRATIONS=true` to keep subsequent cold starts fast (seconds instead
of minutes). Inspect the database directly with:

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

The instance, database, and user names are in the platform deployment outputs.

---

## 4. Core application settings

`Twenty_Common` establishes the baseline Twenty environment so the application comes
up correctly on first boot:

- **Job queue mode** — `MESSAGE_QUEUE_TYPE` defaults to `pg-boss` (PostgreSQL-backed,
  no additional infrastructure). When `enable_redis = true`, it switches to `bull-mq`,
  which requires a Redis connection. The background worker runs beside the server in
  the same container and registers the scheduled tasks at every start.
- **File storage mode** — `STORAGE_TYPE` defaults to `local`. Twenty then writes
  uploaded files to `/app/packages/twenty-server/.local-storage`, where the storage
  bucket is mounted by default (see §6). When `enable_gcs_storage = true`, it switches to
  `s3` (GCS S3-compatible API), and the bucket name, region, and endpoint are injected
  automatically.
- **Redis URL** — `REDIS_URL` is only injected when `enable_redis = true` **and**
  `redis_host` is non-empty. Injecting a placeholder URL when no Redis server is
  reachable causes ioredis to retry indefinitely and blocks Twenty startup for the
  entire probe window.
- **Server URLs** — `SERVER_URL` and `FRONT_BASE_URL` are injected as empty strings
  by default and **must be overridden** via the platform module's
  `environment_variables`. Without valid URLs, API links are broken, CORS errors occur
  on all requests, and email invitations cannot be generated.
- **Migrations disabled** — `DISABLE_DB_MIGRATIONS=true` and
  `DISABLE_CRON_JOBS_REGISTRATION=true` are set in the main container so the
  `twenty-migrate` init job is the sole path for schema changes.

---

## 5. Health probe behaviour

The default probes target Twenty's `/healthz` endpoint, which returns HTTP 200 when
the Node.js server is ready and the database connection is healthy:

- **Startup probe** — HTTP GET `/healthz`, 120-second initial delay, 15-second poll
  period, 40-failure threshold. This gives up to ~10 minutes total for first-boot
  migrations (which run via the `twenty-migrate` init job before the pod starts, but
  allows for variance). Both GKE and Cloud Run use the same HTTP probe because Twenty
  does not issue HTTP→HTTPS redirects on the health path.
- **Liveness probe** — HTTP GET `/healthz`, 30-second initial delay, 30-second poll
  period, 3-failure threshold. A container is restarted after 3 consecutive failures.

---

## 6. Object storage

A dedicated **Cloud Storage** bucket, `gcs-<application_name><prefix>-storage`, is always
declared here and provisioned by the foundation, which also grants the workload service
account access.

By default this module adds a GCS
Fuse mount of that bucket at `/app/packages/twenty-server/.local-storage`. Uploaded files
(profile pictures, attachments) are then stored in the bucket and survive a restart.
Tested on real sites on 25 December 2026 on Cloud Run and GKE: with the old code an
uploaded file was gone after a restart (HTTP 404); with the mount it was still there,
identical, after a restart and after a second apply.

A caller's own `gcs_volumes` are added to the default mount. The default mount is left out
only when something else is already at its path: a `gcs_volumes` entry with the same
`mount_path`, or a path in `other_mount_paths` (the platform
modules pass the NFS mount path and, on GKE, the persistent disk mount path). Uploaded
files then live on that mount instead. Checked in a plan, not on a running site.

Files uploaded to an existing
deployment before this mount was added are inside the container and are lost when the
update replaces it. Nothing copies them; download them first.

When `enable_gcs_storage = true`, the default mount is not added and the bucket is used
through the GCS S3-compatible API:

- `STORAGE_TYPE = "s3"` is injected automatically.
- `STORAGE_S3_NAME`, `STORAGE_S3_REGION`, and `STORAGE_S3_ENDPOINT` are injected
  from the bucket name, deployment region, and the GCS S3-compatible endpoint
  (`https://storage.googleapis.com`).
- GCS HMAC keys (`STORAGE_S3_ACCESS_KEY_ID` and `STORAGE_S3_SECRET_ACCESS_KEY`) are
  **not** generated automatically — you must create them in the Console (Cloud Storage
  → Settings → Interoperability) and supply them via `secret_environment_variables`.

List the provisioned bucket:

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

For the Twenty-specific, user-facing configuration (variables by group, outputs, and
how to explore each service from the Console and CLI), see the platform guides:
**[Twenty_GKE](Twenty_GKE.md)** and **[Twenty_CloudRun](Twenty_CloudRun.md)**.

<!-- related-guides -->

## Related guides

- [Twenty CRM on Google Cloud Run](Twenty_CloudRun.md) — this configuration deployed on Cloud Run.
- [Twenty CRM on GKE Autopilot](Twenty_GKE.md) — this configuration deployed on GKE.
