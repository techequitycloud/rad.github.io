---
title: "PocketBase on Google Cloud Run"
description: "Configuration reference for deploying PocketBase on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# PocketBase on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/PocketBase_CloudRun.png" alt="PocketBase on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

PocketBase is an open-source backend in a single file — an embedded SQLite database with
a realtime REST API, built-in authentication, file storage, and an admin dashboard. This
module deploys PocketBase on **Cloud Run v2** on top of the [App_CloudRun](App_CloudRun.md)
foundation, which provisions and manages the shared Google Cloud infrastructure.

This guide focuses on the cloud services PocketBase uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics common to every
Cloud Run application — service identity, ingress and load balancing, scaling and
concurrency, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups,
and the deployment lifecycle — refer to the [App_CloudRun foundation guide](App_CloudRun.md)
rather than repeating them here.

---

## What PocketBase costs on RAD, and how that compares

**Running PocketBase in your own Google Cloud project costs about US$19.14/month in infrastructure, plus a one-time module fee of 40 RAD credits** (sized at 1 vCPU / 1 GiB on an always-on warm Cloud Run instance). RAD charges the module fee once, at deploy time — never again on Update — and builds are included in the price; Google Cloud usage itself is billed to your own billing account at Google's list price. On a **RAD-managed** project the same resources are metered hourly in credits at list price plus RAD's margin — about 17 credits/day — and the module fee is 10% lower, at 36 credits. See "Pause it for free" below for how a RAD-managed PocketBase deployment can be stopped, at no running cost, until you need it again. (or see the [GKE guide](PocketBase_GKE.md) if you need Kubernetes)

### What you pay on RAD

| Item | Own project | RAD-managed project |
|---|---|---|
| Module fee | 40 credits (once) | 36 credits (once) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | ~$19.14/month, billed to your own billing account at Google's list price | ~17 credits/day, metered hourly at list price + RAD's margin |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 1 GiB (warm) | 13.14 |
| Cloud NAT and networking | 5 |
| Cloud Storage (add-ons, backups) | 1 |
| **Total** | **$19.14** |

### How it compares

- We could not verify a current, directly-comparable commercial SaaS price for this exact open-source project, so the honest comparison is a bare self-managed server: Hetzner CPX22 (2 vCPU/4GB, ~$24/mo), a DigitalOcean 2 vCPU/4GB Droplet (~$24/mo), or a GCP Compute Engine e2-standard-2 (2 vCPU/8GB, ~$49/mo). This app's own footprint (1 vCPU or less, 1 GiB or less) is smaller than any of those classes, so a bare self-managed box sized to match would cost less than the figures above — but you would still own every patch, backup and security update yourself.
- RAD is **not** claiming to beat a bare VPS on sticker price — it usually does not. What RAD adds for the same or a similar dollar figure is a managed database, Secret Manager-held credentials, monitoring, and one-click Update, none of which a bare VPS gives you for free.
- On a bare VPS you are the one applying OS/database security patches, taking and testing backups, and renewing certificates; RAD's managed Cloud SQL, Secret Manager and monitoring handle all three for you.

### Pause it for free: delete a RAD-managed project, restore it when you need it

This is the headline option on a **RAD-managed** project, and it is free while paused. Deleting
a RAD-managed project first unlinks its billing, then asks Google to delete the project itself —
Google's own 30-day recoverable soft delete. Unlike deleting a single module, this does not tear
down the database, any VM, or the compute resource one at a time: the whole project simply
stops, and because billing is already unlinked, nothing is charged while it waits.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

Restoring — within 30 days, and only by the project's owner — asks Google to undelete the
project and reattaches its billing account, then asks you to run Update on each deployment to
confirm everything came back. Because nothing was individually destroyed, that Update finds the
same resources already there: it is a check, not a rebuild, and an Update never charges the
module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits. What this needs: you must own the project (not merely have
RAD manage its billing), you must restore it yourself within the 30 days — after that Google
deletes it for good — and restoring is admitted like creating a new project, so your purchased
credit balance must still clear the tier's floor (100 credits for the sandbox tier most study and
demo use fits). Google says most services are fully working again within 36 hours of a restore.

**One real gap:** nightly backups are written to a bucket inside the project, and that bucket keeps
deleted objects for only 7 days (Cloud Storage soft delete, as the module sets it), so do not count
on the backup bucket once you delete the project — even though the project itself is recoverable for
30 days. If you have customised this deployment and want to keep that work, copy a backup out (to
Google Drive, or a bucket outside the project) before deleting. For a default install with nothing
irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

The other lever, for an **own project** (or a RAD-managed one past its 30-day restore window),
is to delete PocketBase outright and redeploy it later. A redeploy costs the module fee again (builds are included) — **40 credits** in total for this module.

Deleting only saves money once PocketBase would otherwise sit unused long enough to clear that
redeploy cost against its own running cost — for this module, that is about 7 days or more of being idle,
based on its own US$19.14/month running cost above. Most of that running cost is
usually the database and any shared file/cache VM, and they stop only once nothing else in the
project uses them, so deleting this app alone saves only its own compute share if something else
shares the project.

**Keep data first:** nightly backups go to a bucket inside the deployment and are deleted with
it, so copy the latest backup out before deleting if you want to keep it.

### Lab sessions and Managed Environments

- **Lab sessions, for training:** a trainer runs a session for a class. Each participant gets the
  app in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the
  trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own.
  Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies:** a partner runs the app for a client from a
  ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low,
  billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the
  partner hands the project over and the deployments become the client's own.
- Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR, by
  card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; [radmodules.dev/pricing](https://radmodules.dev/pricing) for RAD's own fees and daily-credit estimates; [Resource Manager: delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanics.

## 1. Overview

PocketBase runs as a single self-contained Go binary on Cloud Run v2. The deployment wires
together a deliberately minimal set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Single Go binary, 1 vCPU / 1 GiB by default, listens on port **8090** |
| Database | **Embedded SQLite** | No Cloud SQL — the database lives in `/pb_data`, persisted to Cloud Storage |
| Persistent storage | Cloud Storage (GCS FUSE) | A dedicated data bucket mounted at `/pb_data` (gen2 required) |
| Cache & queue | **None** | PocketBase uses no Redis; `enable_redis = false` |
| Secrets | Secret Manager | The first administrator password; all other auth lives inside SQLite |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL (`ingress = all`); optional external HTTPS LB + custom domain |

**Sensible defaults worth knowing up front:**

- **The database is embedded SQLite — there is no Cloud SQL.** PocketBase stores every
  record, auth token, and uploaded file under `/pb_data`, which is mounted from a Cloud
  Storage bucket via GCS FUSE. Losing or wiping that bucket loses all data.
- **`max_instance_count` must stay at `1`.** SQLite is a single-writer database and the
  `/pb_data` FUSE mount is not safe for concurrent writers. Running more than one instance
  corrupts the database. This is why both min and max default to `1`.
- **`min_instance_count = 1` by default** (no scale-to-zero). Keeping one instance warm
  avoids cold-start latency and keeps the single SQLite writer live. Cloud Run cold starts
  would otherwise add first-request latency after idle.
- **Generated administrator password.** The container creates the administrator
  `admin@example.com` at its start, before the site is public. The `admin_password_secret`
  output names the Secret Manager secret that holds the password. PocketBase issues and
  stores all other auth itself.
- **Public ingress by default.** `ingress_settings = "all"` — PocketBase is a user-facing
  web app (admin UI at `/_/` plus a public REST API). Enabling IAP will block public API
  and app traffic.
- **NFS and Redis are disabled.** PocketBase needs neither; all state is the single
  `/pb_data` volume.
- **gen2 execution environment** is required for the GCS FUSE `/pb_data` mount.
- **Only one container uses the data at a time.** The app keeps its data in a file that two containers
  must not use together. A small extra container (`rad-one-owner`) takes care of that. At an update the
  new container waits until the old one has ended, so the site is not reachable for a short time (about 20 to 45 seconds in the measured apps). At most one container runs, also with a higher
  `max_instance_count`. If an update fails, the old version keeps running or takes the data back.
  The **first** update of a site from before this change is longer: about 7 minutes, with the site
  not reachable for about 2 minutes, in two parts. Do not set the scaling by hand to more than one
  container, do not split the visitors between two versions, and do not go back to a version without
  the extra container. With `min_instance_count = 0` the site can take up to about 4 minutes to answer
  after a wake-up, about 1 in 3 times; see the App_CloudRun guide.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names are
reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the PocketBase service

PocketBase runs as a Cloud Run v2 service listening on port **8090**. Each deployment
creates an immutable revision; traffic can be split across revisions for safe rollouts.
Keep it at a single instance (see §3).

- **Console:** Cloud Run → select the service for revisions, traffic, logs, and metrics.
- **CLI:**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

See [App_CloudRun](App_CloudRun.md) for scaling, concurrency, execution environment, and
traffic splitting.

### B. Database — embedded SQLite (no Cloud SQL)

There is **no Cloud SQL instance**. PocketBase's database is a set of SQLite files inside
`/pb_data`, which is mounted from the Cloud Storage data bucket. To inspect or back up the
database you work with the bucket contents, not a SQL endpoint.

- **Console:** Cloud Storage → Buckets → the PocketBase data bucket → `pb_data/`.
- **CLI:**
  ```bash
  # Confirm the service reports NO Cloud SQL attachment:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.metadata.annotations)'
  # Copy the SQLite database out of the bucket for an offline backup / inspection:
  gcloud storage cp gs://<data-bucket>/data.db ./pb_data-backup.db
  ```

### C. Cloud Storage — the `/pb_data` volume

A dedicated **Cloud Storage** bucket (suffix `storage`) is provisioned automatically and
mounted at `/pb_data` via GCS FUSE. It holds the SQLite database, uploaded files, and
settings — everything PocketBase persists.

- **Console:** Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
  gcloud storage ls gs://<data-bucket>/          # bucket name is in the Outputs
  gcloud storage du -s gs://<data-bucket>/        # total data size
  ```

See [App_CloudRun](App_CloudRun.md) for GCS FUSE and CMEK options. The bucket enforces
public-access prevention.

### D. Secret Manager

Secret Manager holds the **first administrator password** (output `admin_password_secret`);
all other PocketBase auth is stored inside SQLite. You can inject your own secrets (for
example, SMTP credentials or external backup keys) via `secret_environment_variables`.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~pocketbase"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

### E. Networking & ingress

The service is reachable at its `run.app` URL by default (`ingress = all`), which allows
the public access PocketBase's app and API need. An external HTTPS load balancer with a
custom domain, Cloud CDN, and Cloud Armor can be layered on.

- **Console:** Cloud Run (service URL); Network services → Load balancing.
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging & Monitoring

Container logs flow to Cloud Logging; Cloud Run metrics flow to Cloud Monitoring, with
optional uptime checks and alert policies.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. PocketBase Application Behaviour

> **The last minute can be missing after a crash.** The live database, with all records and users, lies in a
> Cloud Storage bucket, and the bucket receives changes a little later than the application writes them.
> Measured on PocketBase: a copy of the bucket was 53 seconds behind, and 7 of 115 records were missing after
> a restore from it. The same applies to every nightly backup, which copies the bucket. For work you cannot
> repeat, use [PocketBase_GKE](PocketBase_GKE.md), which keeps the database on a disk of its own by default.

- **No first-deploy database job.** PocketBase creates its own SQLite database, system
  collections, and schema on first start under `/pb_data`. There is no `db-init` job to run
  or monitor.
- **Migrations apply automatically on start.** PocketBase runs any pending schema
  migrations itself on every startup, so upgrading `application_version` applies schema
  changes with no separate migration step. Always back up `/pb_data` before a version bump.
- **From 0.22 to 0.43: read this before you update.** `latest` was 0.22.21 before and is 0.43.3 now, so the next update
  of an existing site moves it.
  - **What comes over by itself:** records, files, users, and administrators with their passwords. Before the first start
    of the new version the container copies the old database to a folder `before-0.23-<time>` in `/pb_data`.
  - **What does not:** apps and scripts written for 0.22. Administrators are now records of the collection `_superusers`:
    `/api/admins/...` no longer exists, sign-in is `/api/collections/_superusers/auth-with-password`. The JavaScript
    library must be 0.22 or newer, and your own hooks and migrations must be adapted
    ([the makers' list](https://pocketbase.io/v023upgrade/jsvm/)).
  - **To stay on 0.22 for a while,** set `application_version` to `0.22.32` before you update. That is the newest 0.22 this
    image offers. It does not have later security repairs: accounts taken over through a sign-in with another provider
    (repaired in 0.22.42) and a crash that a visitor can cause (0.22.48). So plan the move.
  - **The way back:** 0.22 cannot use a database that 0.43 has changed, and the container then does not start. Everything
    written since the update is lost.
    1. `gcloud run services update SERVICE --region "$REGION" --scaling=0`. It starts one more container for a moment: wait
       until the command has ended and the site answers 503.
    2. In the data bucket, take the newest `before-0.23-*` folder that holds `complete.txt`, delete `data.db*` and
       `auxiliary.db*` at the top of the bucket, and copy `data.db*` from the folder to their place.
    3. Update with `application_version = "0.22.32"`. **The site stays off** after it.
    4. `gcloud run services update SERVICE --region "$REGION" --scaling=auto`. This took about 4 minutes in our test.
  - The copy may be deleted once you are content. It holds all your records.
  - **Where the program comes from:** in October 2026 the project moved from GitHub to
    [its own site](https://ganigeorgiev.com/pocketbase/pocketbase). The image takes the program from there. For 0.43.3 the
    build compares it with a checksum written in this module and stops if it differs.
- **First administrator.** Sign in as `admin@example.com` with the password read by
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  The container creates the account at its start, before the site is public. A site that
  already has users is not changed: on an existing site, check the user list for accounts
  you do not know.
  The dashboard is at `https://<service-url>/_/`.
- **The `/pb_data` volume is the only durable state.** The SQLite database, uploaded files,
  and settings all live there. Protect the data bucket accordingly; back it up on a schedule.
- **Single-instance by design.** SQLite serialises writes through one database file and the
  GCS FUSE mount is single-writer. `min_instance_count` and `max_instance_count` both
  default to `1`; do not raise `max_instance_count`.
- **Health path.** Startup and liveness probes target `/api/health`, PocketBase's public,
  unauthenticated endpoint (returns HTTP `200` / `{"code":200,"message":"API is healthy."}`).
  First boot is fast because there is no external DB to wait on.
- **Verify runtime state:**
  ```bash
  curl -s "$(gcloud run services describe <service-name> --region "$REGION" \
    --format='value(status.url)')/api/health"
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

**Links in mails.** PocketBase puts its Application URL into its mails. The container stores the address of the site there at
every start, as long as nobody has typed in another one at **Settings → Application**. With a domain name of your own,
type it in there; it is then kept. The mail server is set at **Settings → Mail settings**.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings
specific to or notable for PocketBase are listed; every other input is inherited from
[App_CloudRun](App_CloudRun.md) with its standard behaviour.

### Group 1 — Project & Identity

| Variable | Default | Description |
|---|---|---|
| `project_id` | _(required)_ | Target Google Cloud project. |
| `region` | `us-central1` | Region for the service and regional resources. |

### Group 2 — Deployment Environment

| Variable | Default | Description |
|---|---|---|
| `tenant_id` | `demo` | Short suffix that makes resource names unique per environment. |
| `support_users` | `[]` | Emails granted project access and monitoring alerts. |
| `resource_labels` | `{}` | Labels applied to all resources. |

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `pocketbase` | Base name for resources. Do not change after first deploy. |
| `application_version` | `latest` | Image tag; `latest` resolves to the pinned `0.43.3` build ARG. Pin an explicit release in production. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `1000m` | CPU per instance; 1 vCPU is comfortable for the single Go binary. |
| `memory_limit` | `1Gi` | Memory per instance; PocketBase is lightweight (512Mi is often enough). |
| `min_instance_count` | `1` | Keep at 1 — avoids cold starts and keeps the single SQLite writer live. |
| `max_instance_count` | `1` | **Do not raise.** SQLite + GCS FUSE are single-writer; >1 corrupts data. |
| `container_port` | `8090` | PocketBase listens on 8090 (HTTP API + admin UI). |
| `execution_environment` | `gen2` | Required for the GCS FUSE `/pb_data` mount. |
| `enable_cloudsql_volume` | `false` | Forced off — PocketBase uses no Cloud SQL. |
| `enable_image_mirroring` | `true` | Mirror/build the PocketBase image into Artifact Registry. |

### Group 5 — Access & Ingress Control

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | Public access for the app UI and REST API. `internal` restricts to the VPC. |
| `enable_iap` | `false` | Require Google sign-in. **Blocks the public API and admin UI.** |

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings for the container (PocketBase needs none for first boot). |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name (only for your own secrets). |

### Group 11 — Storage & Filesystem

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provision the `/pb_data` data bucket and any extra `storage_buckets`. |
| `storage_buckets` | `[]` | Additional GCS buckets beyond the auto-provisioned data bucket. |
| `enable_nfs` | `false` | NFS is off — PocketBase persists everything to the `/pb_data` bucket. |
| `gcs_volumes` | `[]` | Extra GCS FUSE volumes (the `/pb_data` volume is added automatically). |

On Cloud Run, do not add or remove an own bucket (`gcs_volumes`) or switch `enable_nfs` while the site is in use: the old and the new version can then write to the data at the same time and damage it. Until a later release, make this choice when the site is first installed.

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `NONE` | Fixed — PocketBase uses an embedded SQLite database; no Cloud SQL is created. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/health`, 15s delay | Startup probe; fast because there is no external DB to wait on. |
| `liveness_probe` | HTTP `/api/health`, 30s delay | Liveness probe against the public health endpoint. |
| `uptime_check_config` | disabled, path `/api/health` | Cloud Monitoring uptime check. |

All other inputs follow standard [App_CloudRun](App_CloudRun.md) behaviour.

---

## 5. Outputs

Returned on a successful deployment — the quickest way to locate and explore the running
resources.

| Output | Description |
|---|---|
| `service_name` | Cloud Run service name. |
| `pocketbase_url` | Service URL for the PocketBase HTTP API + admin UI (port 8090). |
| `service_location` | Region the service runs in. |
| `stage_services` | Stage-specific service details (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | External HTTPS load balancer IP / URL (when enabled). |
| `storage_buckets` | Created Cloud Storage buckets (includes the `/pb_data` bucket). |
| `admin_password_secret` | Secret Manager secret holding the first password of `admin@example.com`. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Monitoring status, channels, uptime checks. |
| `initialization_jobs` | Names of any custom setup jobs (none by default). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | CI/CD status and details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the
> [App_CloudRun](App_CloudRun.md) foundation engine, which validates values *and
> combinations* at plan time — an invalid `container_port`, a `gen1` runtime with GCS FUSE
> mounts, IAP with no authorized identities, out-of-range probe or retention values.
> Invalid configuration fails the **plan** with a clear, named error before any resource is
> created, so most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `max_instance_count` | `1` (never raise) | Critical | SQLite + GCS FUSE are single-writer; more than one instance corrupts the database. |
| The `/pb_data` data bucket | Never delete; back up | Critical | The bucket **is** the database and file store — deleting or wiping it destroys all data. |
| `database_type` | `NONE` (fixed) | Critical | PocketBase has no external DB; selecting an engine provisions unused Cloud SQL and does not change where data lives. |
| First administrator password (`admin@example.com`) | Generated (`admin_password_secret`) | Medium | The secret keeps the first password only; it does not follow a password you choose in PocketBase. |
| `application_version` bump | Back up `/pb_data` first | High | PocketBase auto-migrates the schema on start; an interrupted upgrade can leave the SQLite DB mid-migration. |
| `execution_environment` | `gen2` | High | gen1 cannot mount the GCS FUSE `/pb_data` volume; the service starts with no persistent data. |
| `ingress_settings` | `all` | High | `internal` blocks the public app UI and REST API from the internet. |
| `enable_iap` | Only for private deployments | High | IAP blocks all unauthenticated requests, including public API clients and the admin UI. |
| `min_instance_count` | `1` | Medium | Scale-to-zero (`0`) adds cold-start latency and briefly drops the single SQLite writer between requests. |
| `memory_limit` | `1Gi` (512Mi min) | Low | PocketBase is lightweight; over-provisioning only adds cost. |

---

For the foundation behaviour referenced throughout — service identity, scaling and
concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC-SC, backups, and image mirroring — see **[App_CloudRun](App_CloudRun.md)**.
PocketBase-specific application configuration shared with the GKE variant is described in
**[PocketBase_Common](PocketBase_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: PocketBase on Cloud Run](../labs/PocketBase_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [PocketBase on GKE Autopilot](PocketBase_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [PocketBase Common — Shared Application Configuration](PocketBase_Common.md) — the configuration shared by both deployment targets.
