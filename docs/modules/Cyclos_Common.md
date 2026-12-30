---
title: "Cyclos Common \u2014 Shared Application Configuration"
description: "Shared configuration reference for the Cyclos module — application-layer settings consumed by both the Cloud Run and GKE Autopilot deployments."
---

# Cyclos Common — Shared Application Configuration

`Cyclos_Common` is the **shared application layer** for Cyclos. It is not deployed on its
own; instead it supplies the Cyclos-specific configuration that both
[Cyclos_GKE](Cyclos_GKE.md) and [Cyclos_CloudRun](Cyclos_CloudRun.md) build on, so the
two platform variants behave identically where it matters. End users never configure this
layer directly — it has no deployment UI inputs of its own — but understanding what it
provides explains the defaults you see in the platform docs.

For the infrastructure that actually provisions and runs Cyclos, see the platform guides
([Cyclos_GKE](Cyclos_GKE.md), [Cyclos_CloudRun](Cyclos_CloudRun.md)) and the foundation
guides ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md), [App_Common](App_Common.md)).

---

## 1. What this layer provides

| Area | Provided by Cyclos_Common | Where it surfaces |
|---|---|---|
| Container image | Defines the Cloud Build of a thin image on top of the official `cyclos/cyclos` image | `container_image` output of the platform deployment |
| Setup password | Generates a password and stores it in **Secret Manager**; the browser asks for it until Cyclos is set up | `setup_password_secret` output |
| Database engine | Fixes **Cloud SQL for PostgreSQL 15** as the only supported engine | §Database in the platform guides |
| PostgreSQL extensions | Declares the six required extensions installed by `db-init` | `initialization_jobs` output |
| Database bootstrap | Defines the first-deploy `db-init` job that creates the user, database, and installs extensions | `initialization_jobs` output |
| GCS file storage | Sets `cyclos.storedFileContentManager = gcs` and derives the bucket name from the resource prefix | `storage_buckets` output; auto-injected env vars |
| Core environment | Injects `DB_HOST`, `DB_PORT`, `CYCLOS_HOME`, and GCS bucket name | Application behaviour in the platform guides |
| Health checks | Supplies the default startup/liveness probe configuration (HTTP `/api` with extended JVM timeouts) | §Observability in the platform guides |

---

## 2. Database engine and bootstrap

Cyclos requires **PostgreSQL 15**; the engine is fixed and MySQL is not supported.
On the first deployment, a one-shot `db-init` job connects to Cloud SQL using the
`postgres` superuser and idempotently:

1. Creates the Cyclos database user (`cyclos`) with the generated password from Secret
   Manager.
2. Creates the Cyclos application database if absent.
3. Installs all six required PostgreSQL extensions as superuser.
4. Grants the application user full privileges on the database and sets defaults for future
   objects.
5. Signals the Cloud SQL Proxy (when present) to shut down cleanly.

The job is safe to re-run. Inspect the database directly with:

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
# Inside psql — confirm extensions:
# \dx
```

The instance, database, and user names are in the platform deployment outputs.

---

## 3. PostgreSQL extensions

The following extensions are installed automatically before Cyclos starts:

| Extension | Purpose |
|---|---|
| `pg_trgm` | Trigram-based text search and similarity matching for member and transaction search |
| `uuid-ossp` | UUID generation functions used for Cyclos entity IDs |
| `cube` | Multi-dimensional cube data type — prerequisite for `earthdistance` |
| `earthdistance` | Geographic distance calculations for location-based features |
| `postgis` | Full geospatial query support |
| `unaccent` | Unicode accent-insensitive text search |

These extensions must be created as the PostgreSQL superuser — the `db-init` job handles
this automatically. You do not need to set `enable_postgres_extensions = true` in the
platform module.

---

## 4. GCS file storage

A dedicated **Cloud Storage** bucket is declared here with the `storage` suffix; the
foundation names and provisions it. The bucket stores all Cyclos uploaded files, profile
photos, and transaction attachments. Two environment variables are injected automatically:

- `cyclos.storedFileContentManager` → `gcs`
- `cyclos.storedFileContentManager.bucketName` → `gcs-<application_name><resource_prefix>-storage`, matching the Foundation's own `gcs-${service_name}-${name_suffix}` naming

NFS is disabled for the Cyclos container — GCS is the only supported file backend for
containerised Cyclos deployments.

```bash
gcloud storage buckets list --project "$PROJECT" --filter="name:cyclos"
```

---

## 5. Core application settings

`Cyclos_Common` establishes the baseline Cyclos runtime environment:

- **Database connection** — `DB_HOST` is set to `/var/run/postgresql` (PostgreSQL socket
  path) as a base; platform modules override this with the actual Cloud SQL IP or socket
  path. `DB_PORT` is set to `5432`.
- **Cyclos home** — `CYCLOS_HOME` is set to `/usr/local/cyclos` inside the container.
- **Schema management** — `cyclos.db.managed = true` and `cyclos.db.skipLock = true` are
  baked into `cyclos.properties`, enabling automatic schema creation and evolution on
  startup without distributed locking (required for serverless/Autopilot deployments).
- **Clustering** — defaults to `none` (single instance). Set `cyclos.clusterHandler =
  hazelcast` via `environment_variables` to enable the bundled `hazelcast.xml`
  Kubernetes DNS discovery for multi-pod deployments.

Platform-specific adjustments handled here:

- **Cloud Run** — `DB_HOST` is overridden to the Cloud SQL private IP for direct TCP
  connection (`enable_cloudsql_volume = false` by default).
- **GKE** — `DB_HOST` defaults to the Cloud SQL private IP via direct TCP.
  `enable_cloudsql_volume` defaults to `true` on GKE and is required there; the Auth Proxy
  sidecar is additive and does not change how Cyclos connects.

---

## 6. Health probe behaviour

The default probes target Cyclos's `/api` endpoint, which returns HTTP 200 only once the
application is fully initialised and the schema is validated. Generous timeouts accommodate
the JVM startup and first-deploy schema creation phase (2–5 minutes).

- **GKE** uses HTTP probes for both startup and liveness — in-cluster probe traffic
  reaches the container directly without routing concerns.
- **Cloud Run** uses a **TCP** startup probe. During a rolling update, a new Cloud Run
  instance needs to acquire Cyclos's database initialisation lock, which the old instance
  still holds. An HTTP probe on `/api` would never pass until Cyclos fully initialises,
  creating a deadlock. A TCP probe succeeds as soon as Tomcat is listening (~32 seconds),
  allowing traffic to shift to the new revision, which sends SIGTERM to the old instance
  and releases the lock. The liveness probe then uses HTTP `/api` to catch any
  uninitialised Spring context and trigger a clean restart.

---

## 7. Container image and Dockerfile

Cloud Build makes the image from `scripts/Dockerfile`, on top of the official
`cyclos/cyclos:<version>` image. It adds a Tomcat valve that asks for the user name `setup`
and the setup password (`RAD_SETUP_PASSWORD`) until Cyclos has its first user. `GET /api`
is always open for the health probes. The platform variable `container_image_source` selects
the variant:

- `official` (default) — the settings of the official image.
- `custom` — also copies `cyclos.properties` and `hazelcast.xml` into the image.
- `prebuilt` — deploys the official image unchanged, without the setup password.

Relevant files in `scripts/`:

| File | Purpose |
|---|---|
| `Dockerfile` | Wraps `cyclos/cyclos:<version>`; adds the setup password; copies `cyclos.properties` and `hazelcast.xml` with `custom` |
| `db-init.sh` | Idempotent PostgreSQL setup script — creates user, database, and installs all six extensions |
| `setup-gate/` | The Tomcat valve that asks for the setup password |
| `cyclos.properties` | Primary Cyclos configuration — database pool, schema management, GCS file storage, clustering, logging |
| `hazelcast.xml` | Optional Hazelcast cluster configuration for multi-pod Kubernetes deployments |

---

For the Cyclos-specific, user-facing configuration (variables by group, outputs, and how
to explore each service from the Console and CLI), see the platform guides:
**[Cyclos_GKE](Cyclos_GKE.md)** and **[Cyclos_CloudRun](Cyclos_CloudRun.md)**.

<!-- related-guides -->

## Related guides

- [Cyclos on Google Cloud Run](Cyclos_CloudRun.md) — this configuration deployed on Cloud Run.
- [Cyclos on GKE Autopilot](Cyclos_GKE.md) — this configuration deployed on GKE.
