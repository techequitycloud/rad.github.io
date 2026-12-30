---
title: "Synapse Common \u2014 Shared Application Configuration"
description: "Shared configuration reference for the Synapse module — application-layer settings consumed by both the Cloud Run and GKE Autopilot deployments."
---

# Synapse Common — Shared Application Configuration

`Synapse_Common` is the **shared application layer** for Synapse, the reference
[Matrix](https://matrix.org/) homeserver. It is not deployed on its own; instead it
supplies the Synapse-specific configuration that both
[Synapse_GKE](Synapse_GKE.md) and [Synapse_CloudRun](Synapse_CloudRun.md) build on,
so the two platform variants behave identically where it matters. End users never
configure this layer directly — it has no deployment UI inputs of its own — but
understanding what it provides explains the defaults you see in the platform docs.

For the infrastructure that actually provisions and runs Synapse, see the platform
guides ([Synapse_GKE](Synapse_GKE.md), [Synapse_CloudRun](Synapse_CloudRun.md)) and
the foundation guides ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. What this layer provides

| Area | Provided by Synapse_Common | Where it surfaces |
|---|---|---|
| Cryptographic secrets | Generates a stable `registration_shared_secret` (injected as `REGISTRATION_SHARED_SECRET` via the `secret_ids` output) and a superuser password, both stored in **Secret Manager** | Injected automatically; retrieve via Secret Manager (see below) |
| Container image | Wraps the official `matrixdotorg/synapse` image with a start script that generates `homeserver.yaml` + a persistent signing key and wires the platform PostgreSQL; builds via Cloud Build | `container_image` output of the platform deployment |
| Database engine | Fixes **Cloud SQL for PostgreSQL 15** as the only supported engine | §Database in the platform guides |
| Database bootstrap | Defines the first-deploy job: `db-init` (creates the database with the **mandatory `C` collation** and the application role) | `initialization_jobs` output |
| Object storage | Declares the **Cloud Storage** data bucket | `storage_buckets` output |
| Core settings | Sets the baseline Synapse environment: `server_name`, HTTP listener port (`8008`), data directory, stats reporting, registration | Application behaviour in the platform guides |
| Health checks | Supplies the default startup/liveness/readiness probes targeting `/health` | §Observability in the platform guides |

---

## 2. Cryptographic secrets and the signing key

Two secrets are generated automatically and stored in Secret Manager — they are never
set in plain text:

- **`registration_shared_secret`** — a stable random string injected as the
  `REGISTRATION_SHARED_SECRET` secret env (the sole key in the `secret_ids` output
  that both `Synapse_CloudRun` and `Synapse_GKE` forward) and written into a
  `conf.d` snippet at boot. It authorises out-of-band admin/user creation with the
  `register_new_matrix_user` tool (open self-service registration is **off** by
  default). Rotating it after first boot invalidates any registration script that
  hard-codes the old value.
- **Superuser password** — stored in Secret Manager (`secret-<prefix>-synapse-superuser-password`). On a
  site without any account, the start script creates the administrator `admin` with it, before the
  site is reachable, on both platforms.

**The signing key is not a Secret Manager secret — it is a file** on the shared disk
(`/data/<server_name>.signing.key`).

**The start script writes `homeserver.yaml` and the signing key once**, to the shared disk `/data`.
It never makes a new key for a site with accounts: if the key is missing, or a known site has an
empty database, Synapse does not start, nothing is changed and the log says what to restore. To go
on with a new key on purpose, set `SYNAPSE_NEW_SIGNING_KEY = "true"` in `environment_variables`.

The database password is generated and managed separately by the foundation; its secret name is in the
platform deployment outputs (`database_password_secret`).

```bash
# List secrets for this deployment (names include the resource prefix):
gcloud secrets list --project "$PROJECT" --filter="name~synapse"
# Read a secret version:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

See [App_Common](App_Common.md) for the shared secret and Workload Identity model.

---

## 3. Database engine and bootstrap

Synapse requires **PostgreSQL 15**; the engine is fixed and MySQL or other engines are
not supported. Synapse additionally has a hard requirement that its database is created
with **`LC_COLLATE='C'` and `LC_CTYPE='C'`** — it refuses to start against any other
collation (`Database has incorrect values for … collation`). The generic foundation
`db-create` does not set this, so `Synapse_Common` ships a dedicated `db-init` job that
runs `postgres:15-alpine` and idempotently:

1. Waits for PostgreSQL to be reachable through the Cloud SQL Auth Proxy,
2. Creates (or updates the password of) the application role,
3. Creates the application database with `ENCODING 'UTF8' LC_COLLATE='C' LC_CTYPE='C'
   TEMPLATE template0`, owned by the application role — recreating an empty
   wrong-collation database if the foundation created one first (no data loss on an
   empty DB),
4. Grants all privileges on the database to the application role,
5. Signals the Cloud SQL Auth Proxy to shut down gracefully so the Job completes.

**There is no migrate job.** Unlike Django-style apps, Synapse creates and upgrades its
own schema automatically every time it starts — `db-init` only prepares the
C-collation database and role. Inspect the database directly with:

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
# Verify the collation:
#   SELECT datname, datcollate, datctype FROM pg_database WHERE datname = '<db-name>';
```

The instance, database, and user names are in the platform deployment outputs.

---

## 4. Container image and entrypoint

The custom image adds a start script (`synapse_start.py`) to `matrixdotorg/synapse:<version>`. Synapse is
configured by a YAML file plus a signing key — **not** by environment variables. At every start the script:

- **Counts the accounts in the database.** No answer is not "no accounts": then nothing is changed and
  Synapse does not start.
- **Checks the files in `/data` against the database** and writes the configuration and the signing key
  on a new site.
- **Writes `conf.d/00-cloud.yaml`**: PostgreSQL (Unix socket on Cloud Run, Auth Proxy on GKE), the
  listener `0.0.0.0:8008`, `public_baseurl`, and logging to the container log. Files of your own in
  `/data/conf.d` with a later name win.
- **Creates the administrator** on a site without any account, on a port that only the container can reach.
- **Starts Synapse** so that it takes the visitor address that Google recorded in `X-Forwarded-For`, not
  an entry the visitor wrote (`RAD_PROXY_HOPS`, set by the module).

The image is built with an app-specific `SYNAPSE_VERSION` build ARG (defaulting to a
pinned `v1.167.1` when `application_version = "latest"`) so the generic `APP_VERSION`
the foundation injects cannot force an invalid `latest` base-image tag.

---

## 5. Core application settings

`Synapse_Common` establishes the baseline Synapse environment so the homeserver comes up
correctly on first boot:

- **`SYNAPSE_SERVER_NAME`** — the Matrix `server_name`, the domain baked into every user
  ID (`@user:server_name`) and into federation. Defaults to a placeholder
  (`matrix.local`). Set the `server_name` input
  to your domain **before** the first deploy; a site with accounts keeps its name.
- **`SYNAPSE_PORT = "8008"`** — the HTTP listener port. It is a plain env var (Synapse
  listens on a config-file port, not `$PORT`), so there is no Cloud Run reserved-port
  conflict.
- **`SYNAPSE_DATA_DIR = "/data"`** — where `homeserver.yaml`, the `conf.d` overrides, and
  the signing key live. Must be on persistent storage (see §2).
- **`SYNAPSE_REPORT_STATS = "no"`** — opts out of anonymous usage statistics.
- **Registration** — open self-service registration is disabled by default; the start
  script creates the first administrator.

Redis is intentionally **not** used — Synapse runs as a single main process, so no
`REDIS_URL` is injected.

---

## 6. Health probe behaviour

The default startup, liveness, and readiness probes target **`/health`** — an
unauthenticated endpoint that returns a plain `200 OK` as soon as Synapse is listening.
Because Synapse runs its own schema migrations on start, first boot can take a little
longer than a steady-state restart, so the startup probe allows a generous window.

- **Cloud Run / GKE** use HTTP probes against `/health` on port `8008`. The probe path
  must stay on this public, unauthenticated endpoint — pointing it at an authenticated
  Matrix API path would return 401/403 and the revision/pod would never become Ready
  even though the homeserver booted fine.
- The Matrix client API version probe **`GET /_matrix/client/versions`** (which returns
  the supported spec versions as JSON) is a good post-deploy readiness check that the
  full client API — not just the health listener — is serving.

`Synapse_Common`'s own `startup_probe`/`liveness_probe` variable defaults target
`/health` (the readiness probe, hardcoded in `Synapse_Common`, always does). Both
`Synapse_CloudRun` and `Synapse_GKE` currently override the startup and liveness
probe path to a bare `/` in their own `variables.tf` — verify the deployed revision's
actual probe path (`gcloud run revisions describe` / `kubectl get pod -o yaml`)
before assuming `/health` is what is live.

---

## 7. Object storage

A dedicated **Cloud Storage** data bucket is declared here and provisioned by the
foundation, which also grants the workload service account access. Synapse's media
repository (uploaded files, avatars, thumbnails) is stored on the persistent data
directory; the bucket is available for backups and auxiliary storage. List it with:

```bash
gcloud storage buckets list --project "$PROJECT"
```

---

For the Synapse-specific, user-facing configuration (variables by group, outputs, and
how to explore each service from the Console and CLI), see the platform guides:
**[Synapse_GKE](Synapse_GKE.md)** and **[Synapse_CloudRun](Synapse_CloudRun.md)**.

<!-- related-guides -->

## Related guides

- [Synapse on Google Cloud Run](Synapse_CloudRun.md) — this configuration deployed on Cloud Run.
- [Synapse on GKE Autopilot](Synapse_GKE.md) — this configuration deployed on GKE.
