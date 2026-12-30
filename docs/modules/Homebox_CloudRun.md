---
title: "Homebox on Google Cloud Run"
description: "Configuration reference for deploying Homebox on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Homebox on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Homebox_CloudRun.png" alt="Homebox on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Homebox is an open-source, self-hosted home inventory and organization system
with a Go REST API backend (Echo-style, Ent ORM) and a Vue 3/Nuxt frontend
served embedded from the same binary — track items, attach photos, and
organize by location. This module deploys Homebox on **Cloud Run v2** on
top of the [App_CloudRun](App_CloudRun.md) foundation, which provisions and
manages the shared Google Cloud infrastructure.

This guide focuses on the cloud services Homebox uses and how to explore and
operate them from the Google Cloud Console and the command line. For the
mechanics common to every Cloud Run application — service identity, ingress and
load balancing, scaling and concurrency, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, backups, and the deployment lifecycle —
refer to the [App_CloudRun foundation guide](App_CloudRun.md) rather than
repeating them here.

---

## What Homebox costs on RAD, and how that compares

**Running Homebox on Cloud Run in your own Google Cloud project costs about $67.80/month in Google Cloud charges**, on top of a one-off 40-credit RAD module fee charged once at deploy time. Homebox is a small home-inventory app with a modest Postgres database behind it — there is no commercial hosted SaaS for this exact open-source project to name. In a RAD-managed project the module fee drops to 36 credits (10% lower) and the running cost is metered hourly in credits instead of billed directly by Google — see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below for the one RAD-managed advantage a self-hosted VPS cannot match — or see the [GKE guide](Homebox_GKE.md) if you'd rather run it on Kubernetes.

### What you pay on RAD

| | Own project | RAD-managed project |
|---|---|---|
| Module fee (one-off) | 40 credits | 36 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | $67.80/month, billed by Google at list price | ~61 credits/day, metered at list price plus RAD's margin |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 0.5 GiB (scaleToZero) | $10.78 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | $51.02 |
| Cloud NAT and networking | $5.00 |
| Cloud Storage (add-ons, backups) | $1.00 |
| **Total** | **$67.80** |

### How it compares

- A self-managed comparison: Hetzner CPX22 (2 vCPU/4GB) runs about $24/mo, a DigitalOcean 2 vCPU/4GB Droplet is the same $24/mo, and a GCP Compute Engine e2-standard-2 (2 vCPU/8GB) is about $49/mo — more than this 1 vCPU/0.5 GiB app needs on its own, but the smallest widely-quoted reference point; a cheaper shared-vCPU class would also run it comfortably.
- Most of the running cost above is the dedicated Postgres instance, which a self-managed box would also need to run (and back up) itself.
- The usual trade-off applies: cheaper in cash terms on a VPS, managed backups and patching on RAD.

### Pause it for free: delete a RAD-managed project, restore it when you need it

This is the headline advantage of a RAD-managed project, and it costs nothing while paused.
Deleting a RAD-managed project unlinks its billing first, then asks Google to delete the
project outright — Google's own 30-day recoverable soft delete. Unlike deleting one module,
this does **not** tear down Cloud SQL, any VM, or the compute resource one by one: the whole
project simply stops, and nothing is charged while it waits, because billing is already
unlinked.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

Restoring, within 30 days and only by the project's owner, asks Google to undelete the
project and reattaches its billing account, then asks you to run Update on each deployment to
confirm everything came back. Because nothing was individually destroyed, that Update finds
the same resources already there — it is a check, not a rebuild, and an Update never charges
the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.

What this needs: you must own the project (not one RAD only manages billing for), you must
restore it yourself within 30 days — after that Google deletes it for good — and restoring is
admitted like creating a new project, so your purchased credit balance must still clear the
tier's floor (100 credits for the sandbox tier most study/demo use fits). Google says most
services are fully working again within 36 hours of a restore.

One real gap: nightly backups are written to a bucket inside the project, and that bucket keeps
deleted objects for only 7 days (Cloud Storage soft delete, as the module sets it), so do not count
on it once you delete the project — even though the project itself is recoverable for 30 days. If
you've customised Homebox and want to keep that work, copy a backup out (to Google Drive, or a
bucket outside the project) before deleting. For a default install with nothing irreplaceable in it,
this does not matter.

### Pay only while you use it, the other way: delete and redeploy

In your own project, or once 30 days have passed on a RAD-managed one, there is no free pause —
deleting removes the resources for good, and bringing Homebox back means redeploying from
scratch. That costs 40 credits (the module fee; builds are included).

Deleting only saves money once Homebox would otherwise sit unused long enough to clear that
redeploy cost against its own running cost — for Homebox, that's about 2 days or
more. Most of that running cost is usually the database (and, where this module uses one, the shared file-server VM or GKE cluster) — those stop only once nothing else in the project uses them, so deleting this app while something else shares the project saves only its own compute share.

Keep data first: nightly backups go to a bucket inside the deployment and are deleted with it,
so copy the latest backup out before deleting if you want to keep it.

### Lab sessions and Managed Environments

Lab sessions, for training: a trainer runs a session for a class. Each participant gets the
app in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the
trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own.
Everything is deleted when the session ends and unused credits go back to the trainer.

Managed Environments, for consultancies: a partner runs the app for a client from a
ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low,
billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the
partner hands the project over and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR,
by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; [radmodules.dev/pricing](https://radmodules.dev/pricing) for RAD's own fees and daily-credit estimates; [Google's project delete/restore documentation](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore claims.

## 1. Overview

Homebox runs as a single Go binary (API + embedded frontend) on Cloud Run v2.
The deployment wires together a small, focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Go/Echo service, 1 vCPU / 512 MiB by default, scale-to-zero |
| Database | Cloud SQL for PostgreSQL 15 | Homebox reads discrete `HBOX_DATABASE_*` env vars, not a constructed DSN |
| Object storage | Cloud Storage | A `data` bucket is created for item photos/attachments and auto-mounted at `/data` |
| Cache & queue | none | Homebox has no Redis or queue dependency |
| Secrets | Secret Manager | Database password plus `HBOX_AUTH_API_KEY_PEPPER` (a real, app-consumed secret) |
| Ingress | Cloud Run URL | Default `run.app` URL; optional external HTTPS load balancer + custom domain |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is the standardized engine.** `Homebox_Common` fixes
  `database_type = "POSTGRES_15"` and sets `HBOX_DATABASE_DRIVER=postgres`
  explicitly — Homebox defaults to embedded SQLite otherwise, whose default
  DSN forces `journal_mode=WAL`, which is unsafe over NFS/gcsfuse.
- **No custom container build.** Homebox's discrete Postgres env vars need no
  DSN construction, so the official prebuilt image
  (`ghcr.io/sysadminsmedia/homebox`) is used directly.
- **The first account is created before the site is public.** On a site without any account, the
  start script creates the account `admin_email` (default `admin@example.com`) with the generated
  password from the Secret Manager secret ending in `-admin-password`. Accounts that exist are never
  changed; if they cannot be read, the web server does not start. Registration is closed on a new
  site; an existing site keeps its setting. The input `registration` decides: `auto`, `open` or
  `closed`. People can still join with an invitation link.
- **Item photos are persisted by default.** `Homebox_Common` declares a
  `gcs_volumes` entry mounting the `data` GCS bucket at Homebox's `/data`
  path, so uploaded item photos and attachments survive a revision restart.
  Item *metadata* is unaffected either way (stored in PostgreSQL).
- **Request-based billing by default.** `cpu_always_allocated = false`,
  `min_instance_count = 0`. Homebox runs timed jobs inside the container
  (maintenance reminders once a day, clean-up of expired tokens and invitations);
  with the defaults they pause between requests, so a reminder can be missed. For
  work on time, set `cpu_always_allocated = true` and `min_instance_count = 1`; that
  costs an always-running container.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names
are reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the Homebox service

- **Console:** Cloud Run → select the service for revisions, traffic, logs, and
  metrics.
- **CLI:**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  ```

See [App_CloudRun](App_CloudRun.md) for scaling, concurrency, and traffic
splitting.

### B. Cloud SQL for PostgreSQL 15

Homebox stores all item, location, and user data in a managed Cloud SQL for
PostgreSQL 15 instance, connected privately via the **Cloud SQL Auth Proxy**
over a Unix socket. On first deploy, an initialization Job creates the
application database and user.

- **Console:** SQL → select the instance for connections, backups, flags,
  metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

### C. Cloud Storage

A `data` bucket is provisioned automatically for item photos and attachments,
and is mounted into the container at `/data` by default.

- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~homebox"
  ```

### D. Secret Manager

- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~homebox"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

### E. Networking & ingress

- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  ```

### F. Cloud Logging & Monitoring

- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Homebox Application Behaviour

- **First-deploy database setup.** An initialization Job runs
  `create-db-and-user.sh` using `postgres:15-alpine`, idempotently creating the
  application role and database.
- **Schema migrations on start.** Homebox's Ent ORM applies its own internal
  migrations automatically on every startup — no separate migration job runs
  at the platform layer.
- **Health path.** Startup and liveness probes target `/api/v1/status` —
  Homebox's real, unauthenticated status endpoint, confirmed from the
  official Dockerfile's own `HEALTHCHECK` instruction.
- **Inspect job execution:**
  ```bash
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Homebox are listed; every other input is
inherited from [App_CloudRun](App_CloudRun.md) with its standard behaviour.

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `homebox` | Base name for resources. |
| `application_version` | `latest` | Homebox publishes a genuine `latest` tag — no remapping needed. |
| `registration` | `auto` | Who can create an account. `auto`: closed on a new site, unchanged on an existing one. `closed`: nobody registers. `open`: everybody who knows the address. |
| `admin_email` | `admin@example.com` | Address of the first account. Used once; set your own. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `container_image_source` | `custom` | `custom` adds the start script that creates the first account of a new site. `prebuilt` runs the official image without it: anybody can then register. |
| `container_port` | `7745` | Homebox's native default port. |
| `cpu_always_allocated` | `false` | Request-based billing. Reminders and clean-up jobs pause between requests; set `true`, with `min_instance_count = 1`, to run them on time. |
| `min_instance_count` / `max_instance_count` | `0` / `1` | Scale-to-zero default. |

### Group 11 — Storage & Filesystem

| Variable | Default | Description |
|---|---|---|
| `storage_buckets` | one `data` bucket | Created and auto-mounted at `/data` for item photos. |
| `gcs_volumes` | `[]` | Empty means "use `Homebox_Common`'s own `/data` mount"; a non-empty list replaces it. |

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixed by `Homebox_Common`. |
| `db_host_env_var_name` | `HBOX_DATABASE_HOST` | Aliases the platform `DB_HOST` onto Homebox's expected name. |
| `db_user_env_var_name` | `HBOX_DATABASE_USERNAME` | Aliases `DB_USER`. |
| `db_password_env_var_name` | `HBOX_DATABASE_PASSWORD` | Aliases `DB_PASSWORD`. |
| `db_name_env_var_name` | `HBOX_DATABASE_DATABASE` | Aliases `DB_NAME`. |
| `db_port_env_var_name` | `HBOX_DATABASE_PORT` | Aliases `DB_PORT`. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | HTTP `/api/v1/status` 30s delay | Probes target Homebox's real status endpoint. |

---

### Group 7 — Backup & Restore

| Variable | Default | Description |
|---|---|---|
| `restore_data_keys` | `{}` | Only at the first deployment of a site you restore into: the keys of the site that made the backup. See below. |

**Keys after a restore.** Part of what this application keeps depends on a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `HBOX_AUTH_API_KEY_PEPPER`: a check value of every API key, so keys made before stop working under another one. It is not in a backup. Each backup names it in its log. A restore does not stop for it: with another key everything else is there, only this is not. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { HBOX_AUTH_API_KEY_PEPPER = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_CloudRun guide, "Keys after a restore".

## 5. Outputs

| Output | Description |
|---|---|
| `service_name` / `service_url` | Cloud Run service name and default `run.app` URL. |
| `database_instance_name` / `database_name` / `database_user` / `database_host` / `database_port` | Cloud SQL connection details. |
| `storage_buckets` | The `data` bucket for item photos and attachments. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `admin_password_secret` | Secret Manager secret with the generated first password of the administrator (sign in with admin_email, default admin@example.com). |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `application_database_name` / `application_database_user` | Set once | Critical | Immutable after first deploy; renaming recreates the DB/user and destroys all data. |
| `container_image_source` | `prebuilt` (default) | High | `"custom"` triggers an unnecessary Cloud Build with no Dockerfile in this module — the build fails. |
| `registration` | `closed` | High | A site from an older module version keeps open registration until you set this. Check its accounts for strangers first; the first account usually has the most rights. |
| `gcs_volumes` for item photos | Leave empty (use the module's own `/data` mount) | **High** | `Homebox_Common` already mounts the `data` bucket at `/data`. Supplying a non-empty `gcs_volumes` list replaces that mount entirely — if the replacement does not also cover `/data`, uploaded item photos and attachments fall back to Cloud Run's ephemeral filesystem and do not survive a revision restart. Item metadata is unaffected. |
| `db_*_env_var_name` variables | Leave at their Homebox-specific defaults | Critical | Changing/clearing these breaks Homebox's Postgres connection entirely — it reads `HBOX_DATABASE_*`, not `DB_*`. |

---

For the foundation behaviour referenced throughout — service identity, scaling
and concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_CloudRun](App_CloudRun.md)**. Homebox-specific application configuration
shared with the GKE variant is described in
**[Homebox_Common](Homebox_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Homebox on Cloud Run](../labs/Homebox_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Homebox on GKE Autopilot](Homebox_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [Homebox Common — Shared Application Configuration](Homebox_Common.md) — the configuration shared by both deployment targets.
