---
title: "Mealie Common \u2014 Shared Application Configuration"
description: "Shared configuration reference for the Mealie module — application-layer settings consumed by both the Cloud Run and GKE Autopilot deployments."
---

# Mealie Common — Shared Application Configuration

`Mealie_Common` is the **shared application layer** for Mealie. It is not
deployed on its own; instead it supplies the Mealie-specific configuration
that both [Mealie_GKE](Mealie_GKE.md) and [Mealie_CloudRun](Mealie_CloudRun.md)
build on, so the two platform variants behave identically where it matters.
End users never configure this layer directly — it has no deployment UI inputs
of its own — but understanding what it provides explains the defaults you see
in the platform docs.

For the infrastructure that actually provisions and runs Mealie, see the
platform guides ([Mealie_GKE](Mealie_GKE.md), [Mealie_CloudRun](Mealie_CloudRun.md))
and the foundation guides ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. What this layer provides

| Area | Provided by Mealie_Common | Where it surfaces |
|---|---|---|
| Container image | References the official `ghcr.io/mealie-recipes/mealie` image directly — no custom build | `container_image` output of the platform deployment |
| Database engine | Fixes **Cloud SQL for PostgreSQL 15**; sets `DB_ENGINE=postgres` explicitly | §Database in the platform guides |
| Database bootstrap | Defines the first-deploy job (`db-init`) that creates the database, user, and grants | `initialization_jobs` output |
| First administrator | Generates the password and defines the `secure-admin` setup job that sets it | `admin_password_secret_id` and `initialization_jobs` outputs |
| Object storage | Declares a `data` GCS bucket (recipe images) and mounts it at `/app/data` via `gcs_volumes` | `storage_buckets` output |
| Health checks | Supplies the default startup/liveness probe targeting `/api/app/about` | §Observability in the platform guides |

---

## 2. The first administrator password

Mealie creates `changeme@example.com` with a publicly known password. It has
**no environment-configurable initial admin credential**: as of Mealie v3.x,
`_DEFAULT_EMAIL`/`_DEFAULT_PASSWORD` are private pydantic-settings fields with
no environment binding.

`Mealie_Common` therefore generates a password, keeps it in Secret Manager
(output `admin_password_secret_id`), and defines the `secure-admin` setup job.
The job runs in Mealie's own image after `db-init` and before the site is
created or updated. On a new site it has Mealie create its tables and
administrator, then replaces the password. On an existing site it replaces the
password only if the publicly known one still works; a password chosen by the
owner is never changed. If the check is unclear, the deployment stops with an
error. A backup restored from an older site can bring back the known password;
the next deployment replaces it.

The database password is generated and managed separately by the foundation.
See [App_Common](App_Common.md) for the shared secret and Workload Identity
model used elsewhere in the catalogue.

---

## 3. Database engine and bootstrap

Mealie requires **PostgreSQL**; the engine is fixed and `DB_ENGINE=postgres` is
set explicitly (Mealie defaults to embedded SQLite otherwise). On first
deployment a one-shot job (`db-init`) runs using `postgres:15-alpine` and
idempotently:

1. Detects the Cloud SQL Auth Proxy Unix socket and maps it for `psql` access,
2. Waits for PostgreSQL to be reachable,
3. Creates (or updates) the application role with the generated password,
4. Creates (or reconfigures) the application database with that role as owner,
5. Grants full privileges on the database,
6. Signals the Cloud SQL Auth Proxy to shut down gracefully.

Mealie then applies its own internal migrations automatically on every
startup — no separate migration job runs at the platform layer. On a new site
the `secure-admin` job (§2) creates the tables before the first start.

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

---

## 4. Discrete Postgres env vars, not a DSN

Unlike many Go/GORM apps in this catalogue, Mealie reads **discrete**
environment variables rather than a combined connection URL or a
key=value GORM string:

| Mealie env var | Aliased from (platform standard) |
|---|---|
| `POSTGRES_SERVER` | `DB_HOST` |
| `POSTGRES_USER` | `DB_USER` |
| `POSTGRES_PASSWORD` | `DB_PASSWORD` |
| `POSTGRES_DB` | `DB_NAME` |
| `POSTGRES_PORT` | `DB_PORT` |

This aliasing is configured via the Foundation's `db_host_env_var_name` /
`db_user_env_var_name` / `db_password_env_var_name` / `db_name_env_var_name` /
`db_port_env_var_name` variables, set at the **Application Module** level
(`Mealie_CloudRun`/`Mealie_GKE`), not by this Common layer. Because these are
plain key=value fields (not a URL), **no URL-encoding is needed** for special
characters in the password, and **no custom entrypoint script** is required —
a meaningful simplification compared to apps that construct a DSN string.

---

## 5. Container image

`Mealie_Common` sets `container_image = "ghcr.io/mealie-recipes/mealie"` and
`image_source = "prebuilt"` directly — no Dockerfile, no Cloud Build step.
Mealie publishes a genuine `latest` tag (unlike several apps in this catalogue
that require remapping `"latest"` to a pinned fallback), so `application_version`
passes straight through as the image tag.

---

## 6. Health probe behaviour

The default probes target `/api/app/about` — Mealie's real, unauthenticated
info endpoint, which responds only once the server is fully initialised.

- **Cloud Run and GKE** both use an HTTP probe targeting `/api/app/about` with
  a 30-second initial delay and a generous failure threshold (30 for startup).

---

## 7. Object storage

A `data` GCS bucket is declared here and provisioned by the foundation, for
recipe image storage, and this module also declares a `gcs_volumes` entry that
mounts it (as `gcs-<application_name><tenant-prefix>-data`) at Mealie's
`/app/data` path — so uploaded recipe images persist across
revisions/restarts by default. An operator-supplied `gcs_volumes` list (at the
Application Module level) takes precedence when non-empty. Recipe *text* data is
unaffected either way — it's stored in PostgreSQL.

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name~mealie"
```

---

For the Mealie-specific, user-facing configuration (variables by group,
outputs, and how to explore each service from the Console and CLI), see the
platform guides: **[Mealie_GKE](Mealie_GKE.md)** and
**[Mealie_CloudRun](Mealie_CloudRun.md)**.

<!-- related-guides -->

## Related guides

- [Mealie on Google Cloud Run](Mealie_CloudRun.md) — this configuration deployed on Cloud Run.
- [Mealie on GKE Autopilot](Mealie_GKE.md) — this configuration deployed on GKE.
