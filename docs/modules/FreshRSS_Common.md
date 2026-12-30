---
title: "FreshRSS Common \u2014 Shared Application Configuration"
description: "Shared configuration reference for the FreshRSS module — application-layer settings consumed by both the Cloud Run and GKE Autopilot deployments."
---

# FreshRSS Common — Shared Application Configuration

`FreshRSS_Common` is the **shared application layer** for FreshRSS. It is not
deployed on its own; instead it supplies the FreshRSS-specific configuration that
both [FreshRSS_GKE](FreshRSS_GKE.md) and [FreshRSS_CloudRun](FreshRSS_CloudRun.md)
build on, so the two platform variants behave identically where it matters. End
users never configure this layer directly — it has no deployment UI inputs of its
own — but understanding what it provides explains the defaults you see in the
platform docs.

For the infrastructure that actually provisions and runs FreshRSS, see the platform
guides ([FreshRSS_GKE](FreshRSS_GKE.md), [FreshRSS_CloudRun](FreshRSS_CloudRun.md))
and the foundation guides ([App_GKE](App_GKE.md), [App_CloudRun](App_CloudRun.md),
[App_Common](App_Common.md)).

---

## 1. What this layer provides

| Area | Provided by FreshRSS_Common | Where it surfaces |
|---|---|---|
| Admin credential | Generates a 24-character `FRESHRSS_ADMIN_PASSWORD` and stores it in **Secret Manager**; injected as a service secret env | Retrieve via Secret Manager (see below) |
| Container image | Thin custom build layered on the official `freshrss/freshrss` image with a `platform-entrypoint.sh` wrapper; built via Cloud Build | `container_image` output of the platform deployment |
| Database engine | Fixes **Cloud SQL for PostgreSQL 15** as the supported engine (the entrypoint hardcodes `--db-type pgsql`) | §Database in the platform guides |
| Database bootstrap | Defines the first-deploy job (`db-init`) that creates the database, user, and grants | `initialization_jobs` output |
| Install and repair | `rad-setup.php` installs a new site and repairs or refuses an existing one at every start (see section 4) | Application behaviour in the platform guides |
| Persistent storage | Declares **no GCS bucket**; per-user state and config live in the FreshRSS data directory, persisted via NFS (or a block PVC on GKE) | `storage_buckets` output (empty) |
| Core settings | Sets the FreshRSS baseline: admin user, language, timezone, feed-refresh cron cadence, base URL | Application behaviour in the platform guides |
| Health checks | Supplies default startup (TCP) and liveness (HTTP) probes; FreshRSS also serves an unauthenticated `/status` JSON endpoint | §Observability in the platform guides |

---

## 2. Admin credential in Secret Manager

One secret is generated automatically and stored in Secret Manager:

- **`FRESHRSS_ADMIN_PASSWORD`** — a 24-character random password (no special
  characters). On the first install the entrypoint feeds it to FreshRSS's
  `create-user.php` CLI so the default `admin` account (and the matching API
  password used by mobile clients over the Google Reader / Fever API) is usable
  immediately after deploy. It is delivered to the running container as a **service
  secret env** via the module's `secret_ids` output.

The secret is named `secret-<resource_prefix>-<application_name>-admin-password`
(for example `secret-appfreshrssdemo1a2b3c4d-freshrss-admin-password`). Retrieve it
after deployment:

```bash
# List the FreshRSS admin-password secret for this deployment:
gcloud secrets list --project "$PROJECT" --filter="name~admin-password"

# Read the current admin password:
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

The default login user is `admin`. The secret is used only when the account is created. Changing it
later does not change the sign-in: use **Profile** in FreshRSS instead.

The database password is generated and managed separately by the foundation; its
secret name is reported in the platform deployment outputs
(`database_password_secret`). See [App_Common](App_Common.md) for the shared secret
and Workload Identity model.

---

## 3. Database engine and bootstrap

FreshRSS runs against **PostgreSQL 15**. Although the platform `database_type`
variable nominally offers other options, the FreshRSS entrypoint installs with
`--db-type pgsql` and the bootstrap job is Postgres-only, so PostgreSQL is the
supported engine. On the first deployment a one-shot job (`db-init`) runs using
`postgres:15-alpine` and idempotently:

1. Detects the Cloud SQL Auth Proxy Unix socket (Cloud Run) and maps it for `psql`
   access, or uses the `127.0.0.1` proxy loopback (GKE) / private-IP TCP,
2. Selects the correct `PGSSLMODE` for the connection hop (`disable` for the
   socket / loopback, `require` for direct private-IP TCP),
3. Waits for PostgreSQL to be reachable (`pg_isready`),
4. Creates (or updates) the application user with the generated password,
5. Creates (or reconfigures) the application database with that user as owner,
6. Grants full privileges on the database and `public` schema,
7. Signals the Cloud SQL Auth Proxy sidecar to shut down (`/quitquitquit`) so the
   Job can complete.

The job is safe to re-run. Inspect the database directly with:

```bash
# To run SQL, use Cloud SQL Studio in the console (see App_CloudRun or App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

The instance, database, and user names are in the platform deployment outputs.
There is **no separate migrate job**: the FreshRSS schema is created by the app's
own `cli/do-install.php`, which the entrypoint runs on first boot once `db-init`
has provisioned the database and role.

---

## 4. Container image and entrypoint

The custom image is a thin build `FROM freshrss/freshrss:<version>` (Apache, port
80) with a small `platform-entrypoint.sh` layered on top. The base-image tag is
driven by an **app-specific `FRESHRSS_VERSION` build ARG** (never the generic
`APP_VERSION`, which the foundation injects and would clobber to `latest`); when the
deployment requests `latest`, the module pins a known-good tag (`1.31.1`) for
deterministic rebuilds.

At every start, before the web server:

- **The database is found:** the Cloud SQL socket folder (Cloud Run), the proxy on `127.0.0.1` (GKE)
  or the private address.
- **`rad-setup.php` checks the site.** It waits up to 5 minutes for the database and stops if it
  cannot be reached; it never treats that as an empty site.

  | What it finds | What it does |
  |---|---|
  | Neither articles nor accounts | Installs FreshRSS and creates the administrator |
  | An existing site | Writes the current database address and password to `config.php`; changes nothing else |
  | `config.php` from a backup of another site | Writes this site's own database and address into it |
  | `config.php` missing or damaged | Restores FreshRSS's own copy `config.php.bak.php`. Without it, writes default system settings; accounts, feeds and articles stay |
  | Articles in the database, but an empty shared disk | **Stops and changes nothing** (see below) |
  | Accounts on the shared disk, but no tables in the database | **Stops and changes nothing.** Restore the database |

- **The web installer stays closed.** FreshRSS shows it to every visitor when
  `data/applied_migrations.txt` is missing. The site answers 503 instead, and the next start writes
  the file again.
- **PHP limits** are set from `php_memory_limit`, `upload_max_filesize` and `post_max_size`.
- **Visitor address:** Apache believes `X-Forwarded-For` only from Google's front ends. To use your
  own list, set `TRUSTED_PROXY` in `environment_variables`.
- **The official start script takes over:** feed refresh, access rights, Apache.

### If the files on the shared disk are lost

FreshRSS keeps accounts and settings on the shared disk, and feeds and articles in PostgreSQL. **Back
up both.** With an empty shared disk FreshRSS does not start, and the log names the accounts it found
in the database. Restore the shared disk from its backup.

This also applies to a site with `enable_nfs = false`: its accounts and settings are lost with every
new container, so keep the shared disk switched on.

If there is no backup:

1. Set `rebuild_lost_accounts = true` and update. The administrator is created again with the
   password from Secret Manager and finds the old feeds and articles.
2. Create the other accounts again under **Manage users**, with exactly the names from the log. Their
   feeds and articles are still there too.
3. Enter your settings again, and set `rebuild_lost_accounts` back to `false`.

The `Dockerfile` also restores the upstream default CMD verbatim (source Apache
envvars → start `cron` → `exec apache2 -D FOREGROUND`), because setting a custom
ENTRYPOINT resets the inherited CMD.

---

## 5. Core application settings

`FreshRSS_Common` establishes the baseline FreshRSS environment so the application
comes up correctly on first boot:

- **Admin user** — `FRESHRSS_ADMIN_USER = "admin"`.
- **Language** — `FRESHRSS_LANGUAGE = "en"`.
- **Timezone** — `TZ = "UTC"`.
- **Feed-refresh cron** — `CRON_MIN = "*/15"`; the upstream image runs an
  in-container cron that actualizes (refreshes) subscribed feeds every 15 minutes.
- **Base URL** — `BASE_URL` is set to the public service URL (the predicted Cloud
  Run URL or the GKE service URL); the entrypoint prefers the runtime-injected
  `CLOUDRUN_SERVICE_URL` / `GKE_SERVICE_URL` when present.
- **Database wiring** — the foundation injects the standard `DB_USER`,
  `DB_PASSWORD`, `DB_NAME`, `DB_HOST`, `DB_IP`, `DB_PORT` variables under their
  **default names** (this module does not rename them); the entrypoint consumes
  them directly.

---

## 6. Health probe behaviour

The startup probe is a **TCP** check on port 80 (the container is ready once Apache
binds its port), and the liveness probe is an **HTTP** check. FreshRSS serves its
unauthenticated index at `/` (HTTP 200) and an unauthenticated JSON health endpoint
at `/status`; the CloudRun/GKE variants target `/` by default, while this shared
layer's own liveness default targets `/status`. A generous startup window (a high
`failure_threshold`) accommodates the first-boot install that creates the schema.

---

## 7. Persistent storage

FreshRSS keeps its generated configuration (`data/config.php`), per-user state,
cached articles, and feed favicons under the data directory
`/var/www/FreshRSS/data`. This layer declares **no GCS bucket** (`storage_buckets`
is empty); instead the platform variants mount an **NFS volume at
`/var/www/FreshRSS/data`** (`enable_nfs = true` by default) so that state survives
container restarts and redeploys. On GKE a block PVC (StatefulSet) is an
alternative persistence mode.

List provisioned storage with:

```bash
gcloud storage buckets list --project "$PROJECT"   # FreshRSS declares none of its own
```

---

For the FreshRSS-specific, user-facing configuration (variables by group, outputs,
and how to explore each service from the Console and CLI), see the platform guides:
**[FreshRSS_GKE](FreshRSS_GKE.md)** and **[FreshRSS_CloudRun](FreshRSS_CloudRun.md)**.

<!-- related-guides -->

## Related guides

- [FreshRSS on Google Cloud Run](FreshRSS_CloudRun.md) — this configuration deployed on Cloud Run.
- [FreshRSS on GKE Autopilot](FreshRSS_GKE.md) — this configuration deployed on GKE.
