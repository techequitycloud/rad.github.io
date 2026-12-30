---
title: "Jellystat on Google Cloud Run"
description: "Configuration reference for deploying Jellystat on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Jellystat on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Jellystat_CloudRun.png" alt="Jellystat on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

[Jellystat](https://github.com/CyferShepard/Jellystat) is an open-source
statistics and analytics dashboard for [Jellyfin](https://jellyfin.org/) media
servers, tracking playback history, active sessions, user activity, library
growth, and viewing trends. This module deploys Jellystat on **Cloud Run v2**
on top of the [App_CloudRun](App_CloudRun.md) foundation, which provisions and
manages the shared Google Cloud infrastructure.

This guide focuses on the cloud services Jellystat uses and how to explore and
operate them from the Google Cloud Console and the command line. For the
mechanics common to every Cloud Run application — service identity, ingress
and load balancing, scaling and concurrency, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, backups, and the deployment lifecycle —
refer to the [App_CloudRun foundation guide](App_CloudRun.md) rather than
repeating them here.

---

## What Jellystat costs on RAD, and how that compares

**Jellystat on RAD's Cloud Run module costs about US$68 a month in your own project, plus a 40-credit (US$4) module fee once per deployment.** Most of that is the PostgreSQL database it needs to retain your Jellyfin playback history. If you only need it while actively tuning your media server, see "Pause it for free" below to stop paying without losing that history. Jellystat also ships as a GKE module, which costs more here (about US$93/month) — Cloud Run is the lower-cost choice unless you already run GKE Autopilot for other apps.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 40 credits (US$4.00) | 36 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$67.80 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **61 credits a day**, about 1,830 a month (about US$183 at the top-up price) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, less on a plan. In a project RAD manages, the
database, file server and network are shared by every application in the project, so a second
application does not add a second database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| Cloud Run, 1x vCPU / 0.5 GiB (scaleToZero) | US$10.78 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| Cloud NAT and networking | US$5.00 |
| Cloud Storage (add-ons, backups) | US$1.00 |
| **Total** | **about US$67.80** |

### How it compares

- Jellystat is a companion analytics dashboard for a Jellyfin server you already run, not a product
  with its own hosted plan, so there is nothing to compare it against directly.
- Its own footprint is light (1 vCPU, 0.5–1 GiB), so a Hetzner CPX22 or DigitalOcean 2 vCPU/4 GB
  droplet (about $24/month) is more than enough on its own — most of this module's cost is actually
  the PostgreSQL database it needs to retain playback history, which a bare VPS would also need you to
  run and back up yourself.
- Because Jellystat is usually deployed alongside Jellyfin in the same project, the database here may
  be the one genuinely new cost of adding it — worth checking whether your Jellyfin deployment already
  has a database you could point this at instead of provisioning a second one.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Jellystat runs in a project RAD manages for you and you expect to come back to it — a break
between courses, a seasonal lull, or simply not knowing yet whether you'll need it next
month — this is the better option, and it costs almost nothing.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

Deleting a RAD-managed project unlinks its billing first, then asks Google to delete the
project outright: Google's own 30-day recoverable soft delete. Unlike deleting Jellystat as a
single module, this does not tear down the Cloud Run/GKE service, Cloud SQL database and networking one by one — the whole project
simply stops, and nothing is charged while it waits, because billing is already unlinked.

Restoring, within 30 days and only by the project's owner, asks Google to undelete the
project and reattaches its billing account, then asks you to run Update on each deployment
to confirm everything came back. Because nothing was individually destroyed, that Update
finds the same resources already there — it is a check, not a rebuild, and an Update never
charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.

What this needs: you must own the project (not one RAD only manages billing for), you must
restore it yourself within 30 days — after that Google deletes it for good — and restoring is
admitted like creating a new project, so your purchased credit balance must still clear the
tier's floor (100 credits for the sandbox tier most use fits). Google says most services are
fully working again within 36 hours of a restore.

One real gap: nightly backups are written to a bucket inside the project, and that bucket keeps deleted objects for only 7 days (Cloud Storage soft delete, as the module sets it), so do not count on it once you
delete the project, even though the project itself is recoverable for 30 days. Jellystat's own nightly export of its database is kept in that bucket; for a default install this is the only copy of your viewing-history data worth keeping.

### Pay only while you use it, the other way: delete and redeploy

In your own project, or once the 30-day window above has passed, the fallback is to delete
Jellystat outright and redeploy it later.

- **What a redeploy costs:** the module fee again (builds are included) — the module fee shown above.
- **When it's worth it:** deleting saves money only once Jellystat would otherwise sit unused
  for about 2 days or more in your own project (about 2 days or more in a RAD-managed one). The PostgreSQL database is most of the running cost here, so deleting Jellystat alone saves the whole bill above unless something else in the project shares it.
- **Keep data first.** Nightly backups are written to a bucket inside the deployment, and
  that bucket is deleted with it — copy the latest backup out (to Google Drive, or a bucket
  you keep) before deleting if you want to keep it.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant gets
  the app in their own Google Cloud project for 15 minutes to 24 hours, within an allowance
  the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their
  own. Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs the app for a client from a
  ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low,
  billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the
  partner hands the project over and the deployments become the client's own.
- Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR,
  by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; RAD fees and the daily-credit estimate from [radmodules.dev/pricing](https://radmodules.dev/pricing); [Google Cloud: delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanism. Prices change; check each source before relying on a figure.

---

## 1. Overview

Jellystat runs as a single Node.js/Express container (with a bundled React
frontend) on Cloud Run v2. The deployment wires together a focused set of
Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Node.js service, 1 vCPU / 512 MiB by default, serverless autoscaling; scale-to-zero supported |
| Database | Cloud SQL for PostgreSQL 15 | Required — non-standard `POSTGRES_*` env var names |
| Object storage | Cloud Storage | A small optional `backups` bucket for database export archives |
| Secrets | Secret Manager | Auto-generated `JWT_SECRET` and setup password; database password |
| Ingress | Cloud Run URL | Default `run.app` URL; optional external HTTPS load balancer + custom domain |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** The database engine is fixed by the shared
  application layer.
- **Non-standard database env var names.** Jellystat reads `POSTGRES_IP`,
  `POSTGRES_PORT`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, and
  `POSTGRES_DATABASE` — **not** `POSTGRES_DB`** (community-confirmed that name
  does not work), and not the platform's generic `DB_*` names. Both sets are
  injected side by side via `main.tf`'s `db_*_env_var_name` aliasing.
- **`container_port = 3000` is fixed.** Jellystat's server hardcodes this
  port; it is not configurable via environment variable (see upstream issue
  #314). The variable exists for Foundation convention parity only.
- **`JWT_SECRET` is generated automatically** and stored in Secret Manager.
  It signs Jellystat's session/auth tokens.
- **A password protects the setup page.** Until Jellystat has an account and a
  connected media server, the browser asks for the user name `setup` and a
  generated password (output `setup_password_secret`). A site that is already
  set up does not ask.
- **No Redis support.** Jellystat has no native Redis integration;
  `enable_redis` and related variables are inert.
- **Scale-to-zero is enabled by default** (`min_instance_count = 0`). Cold
  starts add a few seconds of latency to the first request after idle.
- **No environment variable pairs Jellystat with a Jellyfin server.** This is
  the single most important operational fact about this module: Jellystat's
  Jellyfin connection (server URL + API key) is entered entirely through its
  own web UI after first boot, and has no Terraform-automatable equivalent.
  See §3 below.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names
are reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the Jellystat service

Jellystat runs as a Cloud Run v2 service that autoscales by request load
between the minimum and maximum instance counts.

- **Console:** Cloud Run → select the service for revisions, traffic, logs,
  and metrics.
- **CLI:**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

See [App_CloudRun](App_CloudRun.md) for scaling, concurrency, execution
environment, and traffic splitting.

### B. Cloud SQL for PostgreSQL 15

Jellystat stores all playback/analytics data in a managed Cloud SQL for
PostgreSQL 15 instance. The service connects privately through the **Cloud SQL
Auth Proxy** over a Unix socket. On first deploy an initialization Job creates
the application database and user. Jellystat then applies its own schema
migrations automatically on startup.

- **Console:** SQL → select the instance for connections, backups, flags,
  metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database, user, and password secret are in the
[Outputs](#5-outputs). See [App_CloudRun](App_CloudRun.md) for the connection
model, backups, and password rotation.

### C. Cloud Storage

An optional, small **Cloud Storage** bucket (`backups`) is provisioned for
Jellystat's own database export/backup archive feature.

- **Console:** Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  ```

### D. Secret Manager

Two secrets are generated automatically and stored in Secret Manager:
`JWT_SECRET` (used to sign Jellystat session/auth tokens) and the setup
password (output `setup_password_secret`). The database password is managed
separately by the foundation.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md) for injection and rotation details.

### E. Networking & ingress

The service is reachable at its `run.app` URL by default. An external HTTPS
load balancer with a custom domain, Cloud CDN, and Cloud Armor can be layered
on.

- **Console:** Cloud Run (service URL); Network services → Load balancing.
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  ```

See [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging & Monitoring

Container logs flow to Cloud Logging; Cloud Run and Cloud SQL metrics flow to
Cloud Monitoring, with optional uptime checks and alert policies.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Jellystat Application Behaviour

- **First-deploy database setup.** An initialization Job runs `db-init.sh`
  using `postgres:15-alpine`. It connects through the Cloud SQL Auth Proxy and
  idempotently creates the application role and database. The job is safe to
  re-run.
- **Database migrations on start.** Jellystat applies its own schema
  migrations automatically on every startup — no separate migrate job exists
  in this module.
- **`JWT_SECRET` is generated once and stored in Secret Manager.** Rotating it
  invalidates all active user sessions (users must log back in) but causes no
  data loss.
- **Health path.** Startup, liveness, and uptime probes target
  `GET /auth/isConfigured` — a public, unauthenticated endpoint that returns
  200 as soon as the server is up.
- **Manual Jellyfin pairing is required after first boot — this cannot be
  automated by Terraform.** Jellystat has no environment variable for the
  companion Jellyfin server's URL or API key; the pairing is entirely
  UI-driven:
  1. Open the deployed Jellystat URL. The browser asks for a user name and a
     password: enter `setup` and the password from the secret named by the
     output `setup_password_secret`. Then create the first admin account.
  2. In your Jellyfin server's own Dashboard → API Keys, generate a new API
     key for Jellystat.
  3. In Jellystat's settings, enter your Jellyfin server's URL and paste in
     that API key. From now on the setup password is no longer asked, and
     Jellystat's own sign-in protects the site.
  If you don't already have a Jellyfin server deployed, deploy one first with
  the sibling **Jellyfin_CloudRun** module (or **Jellyfin_GKE**) — see its own
  configuration guide.
- **Inspect job execution:**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Jellystat are listed; every other input is
inherited from [App_CloudRun](App_CloudRun.md) with its standard behaviour.

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `jellystat` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `Jellystat` | Human-readable name shown in the Console. |
| `application_version` | `latest` | Container image version tag — passed through to the `cyfershepard/jellystat` image tag. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `container_image_source` | `prebuilt` | Deploys the official `cyfershepard/jellystat` image directly. Do not set `custom` — there is no Dockerfile for this app. |
| `container_image` | `""` | Leave blank to use the default image. |
| `container_port` | `3000` | Fixed — matches Jellystat's hardcoded internal port. Changing this variable has no effect on the app. |
| `cpu_limit` / `memory_limit` | `1000m` / `512Mi` | Container resources. |
| `min_instance_count` / `max_instance_count` | `0` / `1` | Scale-to-zero by default. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy for socket connections. |

### Group 11 — Storage & Filesystem

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | Off — Jellystat has no shared-file storage need. |
| `create_cloud_storage` | `true` | Creates the small `backups` bucket. |
| `gcs_volumes` | `[]` | Not used by default. |

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixed. |
| `application_database_name` | `jellystat_db` | Injected as both `DB_NAME` and `POSTGRES_DATABASE`. Immutable after first deploy. |
| `application_database_user` | `jellystat_user` | Injected as both `DB_USER` and `POSTGRES_USER`. |
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` job. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | HTTP `/auth/isConfigured` | Public, unauthenticated health endpoint. |
| `uptime_check_config` | `{ enabled = false, path = "/auth/isConfigured" }` | Enable explicitly to activate. |

### Group 21 — Redis (not consumed)

| Variable | Default | Description |
|---|---|---|
| `enable_redis` / `redis_host` / `redis_port` / `redis_auth` | off / empty | **Not consumed.** Jellystat has no native Redis integration. |

All other inputs are inherited from [App_CloudRun.md](App_CloudRun.md) with
standard behaviour.

---

## 5. Outputs

| Output | Description |
|---|---|
| `service_name` | Cloud Run service name. |
| `service_url` | Default `run.app` URL of the service. |
| `service_location` | Region the service runs in. |
| `load_balancer_ip` / `load_balancer_url` | External HTTPS load balancer IP / URL (when enabled). |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` / `database_user` | Application database name / user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint / port. |
| `storage_buckets` | Created Cloud Storage buckets (`backups`). |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `uptime_check_names` | Monitoring status and uptime checks. |
| `initialization_jobs` | Names of the setup jobs (`db-init`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `setup_password_secret` | Secret Manager secret with the setup password. The browser asks for it (user name `setup`) until Jellystat is set up. |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service
> degraded) — **Medium** (cost or partial degradation) — **Low** (minor).

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `application_database_name` / `application_database_user` | Set once | Critical | Immutable after first deploy; renaming recreates the DB/user and destroys all data. |
| `JWT_SECRET` (auto-generated) | Only rotate deliberately | Medium | Rotating it invalidates all active sessions — users must log back in — but causes no data loss. |
| `container_image_source` | `prebuilt` | Critical | Setting `custom` fails the Cloud Build step — there is no Dockerfile for Jellystat in this catalogue. |
| `container_port` | `3000` (informational) | Low | Jellystat's server hardcodes port 3000 regardless of this variable's value. |
| Jellyfin URL/API key pairing | Manual, post-deploy | High | There is no environment variable for this — skipping the manual UI step leaves Jellystat showing no data even though the deployment is healthy. |
| `NODE_OPTIONS` in `environment_variables` | Leave unset, or add your own options | Low | The module adds its setup password check through `NODE_OPTIONS`; your options are kept and added to it. |
| `enable_redis` | leave `false` | Low | Jellystat has no Redis integration; setting `true` has no effect. |
| `startup_probe`/`liveness_probe` path | `/auth/isConfigured` | High | Pointing probes at an authenticated endpoint causes 401/403 and the revision never becomes Ready. |
| `min_instance_count` | `1`, with `cpu_always_allocated = true`, to record everything | High | Jellystat asks Jellyfin every second who is watching and writes the history from the answers. While the site sleeps nobody asks, and that viewing is never recorded. The syncs with Jellyfin wait until the site is awake again. An always-running container costs more. |

---

For the foundation behaviour referenced throughout — service identity,
scaling and concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP,
Binary Authorization, VPC-SC, backups, and image mirroring — see
**[App_CloudRun](App_CloudRun.md)**. Jellystat-specific application
configuration shared with the GKE variant is described in
**[Jellystat_Common](Jellystat_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Jellystat on Cloud Run](../labs/Jellystat_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Jellystat on GKE Autopilot](Jellystat_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [Jellystat Common — Shared Application Configuration](Jellystat_Common.md) — the configuration shared by both deployment targets.
