---
title: "Budibase on Google Cloud Run"
description: "Configuration reference for deploying Budibase on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Budibase on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Budibase_CloudRun.png" alt="Budibase on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

> **Budibase is no longer offered on Cloud Run. Use [Budibase on GKE](Budibase_GKE.md) instead.** Budibase keeps
> its whole database inside the container, and Cloud Run replaces containers: at an update, and at
> times of its own choosing. Every replacement erases all apps, users and files. A **new** deployment
> of this module is therefore refused. An **existing** one can still be deleted, and its update stops
> until you confirm with `erase_data_on_update = true`. **Export your data now, before anything else:**
> see [Move an existing site to GKE](#move-an-existing-site-to-gke).

Budibase is an open-source low-code platform for building internal tools, business
apps, and workflows on top of your data. This module deploys Budibase on **Cloud
Run v2** on top of the [App_CloudRun](App_CloudRun.md) foundation, which provisions
and manages the shared Google Cloud infrastructure.

This guide focuses on the cloud services Budibase uses and how to explore and
operate them from the Google Cloud Console and the command line. For the mechanics
common to every Cloud Run application — service identity, ingress and load
balancing, scaling and concurrency, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC Service Controls, backups, and the deployment lifecycle — refer to the
[App_CloudRun foundation guide](App_CloudRun.md) rather than repeating them here.

---

## Move an existing site to GKE

Do this while the site still runs. Do not update it first: an update can erase the data.

1. **Export.** Sign in to the Cloud Run site as administrator. For every workspace: open it, go to
   **Settings**, choose **Export workspace**, then **Export latest edited workspace**. Leave **Export rows from
   internal tables** switched on. You get one `.tar.gz` file per workspace, with its screens,
   automations, tables, rows and uploaded files.
2. **Write down what the export does not contain:** the users and their roles, and settings of the whole
   installation such as mail and single sign-on. You enter these again on the new site.
3. **Deploy [Budibase_GKE](Budibase_GKE.md)** and create its administrator at once.
4. **Import.** On the new site create a workspace with **Import workspace** and choose the file. Repeat
   for every file.
5. **Check** each workspace on the new site: open a table with rows and open an uploaded file. Set the
   passwords of external data sources again if a query fails.
6. **Delete the Cloud Run deployment** only after that check. Deleting needs no confirmation setting.

If you published the address of the old site, give your users the new one: it changes.

*Tested on 2026-12-25 with Budibase 3.39.29, through the same requests the pages send: a workspace with
one table, one row and one uploaded file, exported on Cloud Run and imported on GKE, where the row and
the file were identical. External data sources and automations were not part of the test.*

---

## What Budibase costs on RAD, and how that compares

**Budibase on RAD's Cloud Run module costs about US$232 a month in your own Google Cloud project, with no extra licence fee** — Budibase is open source. In a project RAD manages for you, the same deployment is metered at **113 credits a day** (about 3,390 a month, about US$339 at the top-up price). Or see the [GKE guide](Budibase_GKE.md) for always-on capacity across pods. If you only need Budibase occasionally — studying, a demo, a short-lived project — a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that monthly figure becomes a few dollars instead. See **Pause it for free**, below.

### What you pay on RAD

Budibase is open source, so there is no licence fee. You pay for three things:

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 300 credits (US$30 at the top-up price) | 270 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$232 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **113 credits a day**, about 3,390 a month (about US$339 at the top-up price) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the
database, file server and network are shared by every application in the project, so a second
application does not add a second database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| Cloud Run, 4x vCPU / 8 GiB (alwaysOn) | US$226.05 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| **Total** | **about US$232** |

These prices are the same in africa-south1 (Johannesburg).

- **This module runs continuously by design** — there is no scale-to-zero option here — so the Cloud Run figure above already assumes it is always on.

### How it compares

Budibase's own team sells a hosted **Budibase Cloud**:

| Plan | Per month | Notes |
|---|---|---|
| Pro | US$19 | Entry cloud plan |
| Premium | US$49 | More creators, AI credits, log retention |
| Business | US$299 | Higher limits, more workspaces |
| Enterprise | Custom | Contact sales |

Budibase Cloud bills by plan tier (creators, AI credits, workspaces), not by the compute this app actually uses, so it is not a like-for-like comparison with the table above — it is the official alternative if you would rather not run any infrastructure at all. RAD's module runs the same open-source Budibase on infrastructure you can see and that scales with your own usage rather than a plan's seat/creator limits.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Budibase runs in **a project RAD manages for you**, deleting the whole project — rather than deleting
just this module — unlinks its billing first, then asks Google to delete the project outright. Google
keeps it, recoverable, for 30 days, and because billing is already unlinked, nothing is charged while it
waits. Unlike deleting one module, this does not tear down Cloud SQL, any VM or the compute resource one
by one: the whole project simply stops.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **Restoring is a check, not a rebuild.** Within 30 days, the project's owner can ask Google to undelete
  the project and reattach its billing account, then run **Update** on each deployment to confirm
  everything came back. Because nothing was individually destroyed, that Update finds the same resources
  already there, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **What this needs.** You must own the project (not one RAD only manages billing for), restore it
  yourself within 30 days — after that Google deletes it for good — and clear the tier's admission floor
  again (100 credits for the sandbox tier most study/demo use fits). Google says most services are fully
  working again within 36 hours of a restore.
- **One real gap: nightly backups do not survive.** Backups are written to a bucket inside the
  project, and that bucket keeps deleted objects for only 7 days (Cloud Storage soft delete, as the
  module sets it), so do not count on it once the project is deleted — even though the project
  itself is recoverable for 30 days. Copy a backup out (to Google Drive, or a bucket outside the
  project) before deleting if there is anything in it worth keeping; for a default install with
  nothing irreplaceable, this does not matter.

Source: [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects).

### Pay only while you use it, the other way: delete and redeploy

In your own project, or once the 30-day restore window above has passed, the way to stop paying is to
delete the deployment and deploy it again when you need it.

- **What a redeploy costs.** The module fee again (builds are included): 300 credits (US$30.00) at the top-up price. Deleting saves money only once Budibase would otherwise sit unused for about
  **3 days or more** — in your own project that is about US$7.74 a day, and
  in a RAD-managed one it is 113 credits a day.
- This module's running cost is entirely its own — nothing in the table above is shared with other applications in the project, so deleting Budibase stops all of it.
- **Keep data first.** Nightly backups go to a bucket inside the deployment and are deleted with it, so
  copy the latest backup out before deleting if you want to keep it.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant gets the app in
  their own Google Cloud project for 15 minutes to 24 hours, within an allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either
  the trainer funds every place, or each participant pays for their own. Everything is deleted when the
  session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs the app for a client from a ring-fenced
  wallet it funds, and settles with the client directly. If the wallet runs low, billing pauses and the
  data is kept, so nobody receives an unexpected charge. At the end the partner hands the project over
  and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR, by card,
bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; RAD fees and the daily-credit estimate from [radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore window and backup-bucket caveat;
[Budibase Cloud pricing](https://budibase.com/pricing/); prices change, check each source before relying on a figure.

## 1. Overview

Budibase runs as a single **all-in-one** container on Cloud Run v2. The official
`budibase/budibase` image bundles **CouchDB + MinIO + Redis** and the Budibase
apps/worker/proxy together and serves HTTP on **port 80** — there is no external
managed database. The deployment wires together a focused set of Google Cloud
services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Single all-in-one container, 4 vCPU / 8 GiB by default; runs as **one** instance (min = max = 1) |
| Database | None (bundled CouchDB) | `database_type = "NONE"` — CouchDB, MinIO, and Redis all run inside the container |
| Object storage | Cloud Storage | One data bucket provisioned automatically; Budibase's own asset store is the bundled MinIO |
| Cache & queue | Bundled Redis | Runs inside the container on loopback; `enable_redis` is off by default |
| Secrets | Secret Manager | Seven auto-generated internal credentials and the generated password of the first administrator, injected as service secret env vars |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL; optional external HTTPS load balancer + custom domain |

**Sensible defaults worth knowing up front:**

- **Cloud Run is ephemeral / demo-only for Budibase.** All state (CouchDB documents
  + MinIO objects) lives on the container path `/data`, and **Cloud Run has no
  durable local disk** — a restart or new revision loses the data store. For a
  persistent deployment use the [GKE variant](Budibase_GKE.md), which mounts a block
  PVC at `/data`.
- **Runs as a single instance.** `min_instance_count = 1` and `max_instance_count = 1`.
  The all-in-one container holds all state locally, so multiple replicas would not
  share data (split-brain). Scale-to-zero would drop the running data store, so
  min is 1.
- **`cpu_always_allocated = true`.** CPU is allocated at all times so the bundled
  CouchDB/MinIO/Redis background processes keep running between requests; keep it
  `true` with `min_instance_count >= 1`.
- **Seven internal credentials are generated automatically** and stored in Secret
  Manager (`INTERNAL_API_KEY`, `JWT_SECRET`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`,
  `API_ENCRYPTION_KEY`, `REDIS_PASSWORD`, `COUCH_DB_PASSWORD`). These must never be
  rotated after first boot — the data on `/data` is keyed with them and becomes
  unreadable if they change.
- **The administrator exists before the site is open.** A new site starts with the
  administrator `admin_email` and a generated password in Secret Manager (output
  `admin_password_secret`), so no visitor can claim it.
- **Port 80 is fixed.** The all-in-one image's nginx proxy serves the whole app on
  port 80, so `container_port` and the probes are pinned to 80.
- **No external database or `db-init` job.** Budibase self-provisions CouchDB and
  MinIO on first boot; `enable_cloudsql_volume` and `database_type` default to
  off/`NONE`.
- **Public ingress by default.** `ingress_settings = "all"` so the app is reachable
  at its `run.app` URL; enabling IAP puts Google sign-in in front of it.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names are
reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the Budibase service

Budibase runs as a Cloud Run v2 service. Because it holds all state locally it runs
as a single instance (min = max = 1); each deployment creates an immutable revision.

- **Console:** Cloud Run → select the service for revisions, traffic, logs, and
  metrics.
- **CLI:**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

See [App_CloudRun](App_CloudRun.md) for scaling, concurrency, execution
environment, and traffic splitting.

### B. Data store (bundled CouchDB + MinIO)

There is **no Cloud SQL instance** — `database_type = "NONE"`. Budibase's CouchDB
document store and MinIO object store both run **inside the container** and persist
to `/data`. On Cloud Run that directory is on the container's ephemeral filesystem,
so it does not survive a restart. Inspect the bundled services through the container
env and logs rather than a managed DB console:

- **CLI:**
  ```bash
  # Confirm database_type=NONE and the bundled-service env in the running revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

For a durable data store, use the [GKE variant](Budibase_GKE.md) (block PVC on `/data`).

### C. Cloud Storage

A dedicated **Cloud Storage** bucket (name suffix `storage`) is provisioned
automatically. Budibase's own asset/attachment store is the bundled MinIO; this GCS
bucket is available for foundation-level storage integration.

- **Console:** Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/        # bucket name is in the Outputs
  ```

See [App_CloudRun](App_CloudRun.md) for GCS Fuse and CMEK options.

### D. Redis (bundled)

Redis runs **inside the all-in-one container** on loopback and is authenticated with
the auto-generated `REDIS_PASSWORD`. `enable_redis` is **off by default** — do not
enable an external Redis unless you are deliberately externalising the cache.

- **CLI:**
  ```bash
  # Verify the bundled Redis password secret is wired into the revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)' | tr ',' '\n' | grep -i redis
  ```

### E. Secret Manager

Seven internal credentials are generated automatically and stored in Secret Manager,
then injected as service secret env vars: `INTERNAL_API_KEY`, `JWT_SECRET`,
`MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `API_ENCRYPTION_KEY`, `REDIS_PASSWORD`, and
`COUCH_DB_PASSWORD`. They must never be rotated after first boot. An eighth secret, named by
the output `admin_password_secret`, holds the first administrator's password; Budibase uses
it only while it has no user.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~budibase"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md) for injection details and
[Budibase_Common](Budibase_Common.md) for what each secret protects.

### F. Networking & ingress

The service is reachable at its `run.app` URL by default. An external HTTPS load
balancer with a custom domain, Cloud CDN, and Cloud Armor can be layered on; ingress
settings and VPC egress control connectivity.

- **Console:** Cloud Run (service URL); Network services → Load balancing.
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging & Monitoring

Container logs flow to Cloud Logging; Cloud Run metrics flow to Cloud Monitoring,
with optional uptime checks and alert policies.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Budibase Application Behaviour

- **No external database bootstrap.** With `database_type = "NONE"` there is no
  `db-init` job. Budibase self-provisions its bundled CouchDB and MinIO on first boot
  inside the container. Only user-supplied `initialization_jobs` are honoured.
- **State lives on `/data` — and Cloud Run does not persist it.** CouchDB documents
  and MinIO objects are written to `/data` on the container's ephemeral filesystem.
  Any restart or new revision starts from an empty store, so treat a Cloud Run
  Budibase deployment as ephemeral/demo-only and use the GKE variant for anything you
  need to keep.
- **Internal credentials are immutable after first boot.** The seven generated
  secrets key the data on `/data`. Changing `API_ENCRYPTION_KEY` corrupts all
  encrypted stored data; changing `JWT_SECRET` invalidates all sessions; changing the
  MinIO or CouchDB credentials breaks access to the object/document stores. Only
  rotate during a planned reset.
- **First sign-in.** There is no setup screen to complete. Open the service URL, sign in
  with `admin_email` and the password from the secret named by the output
  `admin_password_secret`, then change the password. A new revision starts with an empty
  `/data`, so Budibase creates the administrator again, with the password from Secret
  Manager.
- **Health path.** The startup probe is **TCP** on port 80 (not HTTP): nginx binds
  the port within seconds but returns 502 until the bundled CouchDB/MinIO/app
  upstreams finish booting, so an HTTP check on `/` would fail for the whole
  upstream-boot window — TCP passes as soon as nginx binds the port, letting the
  revision go Ready while the upstreams finish in the background (30-second initial
  delay, 40-retry window at a 15-second period, ~10 minutes total). The liveness and
  readiness probes are HTTP on the unauthenticated root `/`; liveness uses a
  240-second initial delay to clear the post-startup window where `/` still 502s.
- **Single-instance only.** Keep `min_instance_count = max_instance_count = 1`; the
  data store is local to the container and cannot be shared across replicas.
- **Verify the running revision:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --project "$PROJECT" \
    --format='value(status.url)'
  gcloud run jobs list --project "$PROJECT" --region "$REGION"   # only user-supplied init jobs
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Budibase are listed; every other input is
inherited from [App_CloudRun](App_CloudRun.md) with its standard behaviour.

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `budibase` | Base name for resources. Do not change after first deploy. |
| `display_name` | `Budibase` | Human-readable name shown in the Console. |
| `application_version` | `3.39.29` | Budibase release to run, as an exact tag of its image. `latest` means the tested release `v4.6.0`, so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. |
| `admin_email` | `admin@example.com` | Sign-in email of the first administrator. Only used while the site has no user. |

All other inputs follow standard App_CloudRun behaviour.

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `erase_data_on_update` | `false` | An update of an existing site stops until this is `true`. Set it only if you accept losing all apps, users and files. |
| `container_port` | `80` | The all-in-one image's nginx proxy serves the whole app on port 80 — must stay 80. |
| `container_resources` | `4000m` / `8Gi` | CPU and memory per instance; the bundled CouchDB/MinIO/Redis + app tier need generous memory — 4Gi OOM-loops on Cloud Run gen2 (the writable `/data` dir counts against the memory limit), so 8Gi is the reliable minimum. |
| `min_instance_count` | `1` | Keep at 1 — scale-to-zero would drop the local data store. |
| `max_instance_count` | `1` | Keep at 1 — the container holds all state locally; replicas would not share data. |
| `cpu_always_allocated` | `true` | Allocate CPU at all times so bundled background services keep running between requests. |
| `execution_environment` | `gen2` | Gen2 recommended. |
| `enable_cloudsql_volume` | `false` | Budibase uses no external SQL database. |
| `enable_image_mirroring` | `true` | Mirror the Budibase image into Artifact Registry. |

All other inputs follow standard App_CloudRun behaviour.

### Group 5 — Access & Ingress Control

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | Reachable at the `run.app` URL by default. |
| `enable_iap` | `false` | Require Google sign-in in front of Budibase. |

All other inputs follow standard App_CloudRun behaviour.

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings merged into the container. Core values (`BUDIBASE_ENVIRONMENT`, `SELF_HOSTED`, `COUCH_DB_USER`, `LOG_LEVEL`) are set automatically. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. The seven internal credentials are injected automatically — do not set them here. |

All other inputs follow standard App_CloudRun behaviour.

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `NONE` | Budibase bundles its own CouchDB; no external managed database is provisioned. |

All other inputs follow standard App_CloudRun behaviour.

### Group 21 — Redis Cache & Queue

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | Redis runs inside the container; leave off unless externalising the cache. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | Only used if an external Redis is enabled. |

All other inputs follow standard App_CloudRun behaviour.

**Keys after a restore.** Part of what this application keeps is stored under a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `API_ENCRYPTION_KEY`: the API keys of the users and other values Budibase stores encrypted. It is not in a backup. Each backup notes a fingerprint of it, and a restore into a site with another key stops before it changes anything and says how to go on. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { API_ENCRYPTION_KEY = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_CloudRun guide, "Keys after a restore".

---

## 5. Outputs

Returned on a successful deployment — the quickest way to locate and explore the
running resources.

| Output | Description |
|---|---|
| `service_name` | Cloud Run service name. |
| `service_url` | Default `run.app` URL of the service. |
| `service_location` | Region the service runs in. |
| `stage_services` | Stage-specific service URLs (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | External HTTPS load balancer IP / URL (when enabled). |
| `database_instance_name` / `database_name` / `database_user` | Populated only if a managed DB is used; empty for Budibase (`database_type = NONE`). |
| `database_password_secret` / `database_host` / `database_port` | DB secret / endpoint / port (unused for Budibase). |
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Monitoring status, channels, uptime checks. |
| `initialization_jobs` | Names of any user-supplied init jobs. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | CI/CD status and details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |
| `admin_password_secret` | Secret Manager secret with the generated password of the first administrator (`admin_email`). |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_CloudRun](App_CloudRun.md) foundation engine, which validates values *and combinations* at plan time — an out-of-range `container_port`, an invalid CPU/memory quantity, a `database_type` that does not match an enabled extension, an out-of-range `redis_port`/`backup_retention_days`. Invalid configuration fails the **plan** with a clear, named error before any resource is created, so most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| Cloud Run as the platform | GKE for persistence | Critical | Cloud Run has no durable disk — `/data` (all CouchDB + MinIO state) is lost on any restart/revision. Use Budibase_CloudRun only for demo/evaluation. |
| `API_ENCRYPTION_KEY` (auto-generated) | Never rotate after first boot | Critical | Rotating it corrupts all encrypted stored data — it cannot be decrypted. |
| `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` / `COUCH_DB_PASSWORD` (auto-generated) | Never rotate after first boot | Critical | Rotating breaks access to the bundled object/document stores keyed on `/data`. |
| `JWT_SECRET` (auto-generated) | Only rotate in a maintenance window | High | Rotating it invalidates all active user sessions, forcing immediate re-login. |
| `max_instance_count` | `1` | Critical | More than one instance splits the local data store — replicas do not share `/data` (split-brain, data loss). |
| `min_instance_count` | `1` | High | Scale-to-zero drops the running in-container data store. |
| `cpu_always_allocated` | `true` | High | Request-based billing throttles the bundled CouchDB/MinIO/Redis background work to ~0 CPU between requests. |
| `container_port` | `80` | High | The nginx proxy serves the app on 80; any other port fails the probes and the service never becomes Ready. |
| `database_type` | `NONE` | High | Selecting an external engine provisions an unused Cloud SQL instance; Budibase never connects to it. |
| `memory_limit` | `8Gi` | High | 4Gi OOM-loops (instance restarts ~every 60s) — the writable `/data` dir (CouchDB/MinIO/Redis state) is in-memory on Cloud Run gen2 and counts against the limit; 8Gi is the reliable minimum. |
| First administrator | Sign in as `admin_email` and change the generated password | Medium | The password stays readable in Secret Manager for everybody with access to the project's secrets until it is changed in Budibase. |
| `enable_iap` | enable for private deployments | Medium | Without IAP or a WAF the UI is publicly reachable at the `run.app` URL. |

---

For the foundation behaviour referenced throughout — service identity, scaling and
concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_CloudRun](App_CloudRun.md)**. Budibase-specific application configuration
shared with the GKE variant is described in **[Budibase_Common](Budibase_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Budibase on Cloud Run](../labs/Budibase_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Budibase on GKE Autopilot](Budibase_GKE.md) — the variant to use: it keeps the data on a disk.
- [Budibase Common — Shared Application Configuration](Budibase_Common.md) — the configuration shared by both deployment targets.
