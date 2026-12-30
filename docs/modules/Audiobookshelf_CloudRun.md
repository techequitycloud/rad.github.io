---
title: "Audiobookshelf on Google Cloud Run"
description: "Configuration reference for deploying Audiobookshelf on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Audiobookshelf on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Audiobookshelf_CloudRun.png" alt="Audiobookshelf on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Audiobookshelf is a self-hosted audiobook and podcast server — it organises your audio library, streams to the web UI and the official mobile apps, and keeps per-user listening progress in sync. This module deploys Audiobookshelf on **Cloud Run v2** on top of the [App_CloudRun](App_CloudRun.md) foundation, which provisions and manages the shared Google Cloud infrastructure.

This guide focuses on the cloud services Audiobookshelf uses and how to explore and operate them from the Google Cloud Console and the command line. For the mechanics common to every Cloud Run application — service identity, ingress and load balancing, scaling and concurrency, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the deployment lifecycle — refer to the [App_CloudRun foundation guide](App_CloudRun.md) rather than repeating them here.

---

## What Audiobookshelf costs on RAD, and how that compares

**Audiobookshelf on RAD's Cloud Run module costs about US$19 a month in a project you own, with no licence fee for the software itself.** RAD charges a one-off module fee of 40 credits (US$4 at the top-up price) in a project you own, and 36 credits (10% lower) in a project RAD manages. If Audiobookshelf needs to run continuously across pods or beside other Kubernetes workloads, see the [GKE guide](Audiobookshelf_GKE.md) instead. Figures are as at 8 October 2026; sources are listed at the end of this section.

If you only need it occasionally — studying for a certification, a demo, a seasonal need — a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that about US$19 a month becomes close to nothing instead. See **Pause it for free**, below.

### What you pay on RAD

You pay for three things:

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 40 credits (US$4 at the top-up price) | 36 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about US$19 a month for the default configuration (table below) | Metered hourly in credits; RAD publishes **17 credits a day**, about 510 a month (about US$51 at the top-up price) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| Cloud Run, 1x vCPU / 1 GiB (warm) | US$13.14 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| **Total** | **about US$19** |

### How it compares

- **No name-brand SaaS competitor is a clean match for Audiobookshelf, so the honest comparison is a plain self-managed server.** It is a smaller workload than a standard 2 vCPU VPS, so running it yourself on a cheaper, smaller class than a Hetzner CPX22 or DigitalOcean 2 vCPU/4 GB Droplet (both about $24/month) would do, for noticeably less than that.
- **RAD is not cheaper than a bare VPS in cash terms, and does not try to be.** What RAD adds for a similar price is a managed database, Secret Manager for credentials, and monitoring that would otherwise be your own job to set up, patch and keep backed up.
- **The admin's own time is the real cost a VPS does not show.** Security patches, backups and version upgrades on a bare server are work someone has to keep doing; RAD's managed services absorb that.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Audiobookshelf runs in **a project RAD manages for you**, you have an option that goes well beyond
scaling to zero: **delete the whole project, and restore it within 30 days for close to
nothing.** This suits occasional use — studying for a certification, a demo, a seasonal
need — far better than running Audiobookshelf continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then asks Google
  to delete the project outright. Google does not remove it immediately: it keeps the project,
  recoverable, for 30 days, and because billing is already unlinked nothing is charged while it
  waits. Unlike deleting one module, this does not tear down the database, any VM or the
  compute resource one by one — the whole project simply stops, and nothing is billed in the
  meantime.
- **Restoring is a check, not a rebuild.** Within 30 days, only the project's
  owner can restore it. RAD asks Google to undelete the project and reattaches its billing
  account, then asks you to run **Update** on each deployment to confirm everything came back.
  Because nothing was individually destroyed, that Update finds the same resources already
  there — it is a check, not a rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **What this needs.** You must own the project (not one RAD only manages billing for), you
  must restore it yourself within the 30 days — after that Google deletes it for good — and
  restoring is admitted like creating a new project, so your purchased credit balance must
  still clear the tier's floor (100 credits for the sandbox tier most study and demo use
  fits). Google says most services are fully working again within 36 hours of a restore.
- **One real gap: backups do not survive.** Anything Audiobookshelf writes to a backup bucket inside
  the project should not be counted on once you delete the project, even though the project itself
  is recoverable for 30 days — that bucket keeps deleted objects for only 7 days (Cloud Storage soft
  delete, as the module sets it). Anyone who has customised the deployment and wants to keep that
  work should copy a backup out (to Google Drive, or a bucket outside the project) before deleting.
  For a default install with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

This is the fallback for a project you own, or once the 30-day restore window above has
passed: **delete the deployment, and deploy it again when you next need it.**

- **What a redeploy costs.** The module fee again (builds are included): 40 credits (US$4.00) in your own project, or
  36 credits in a RAD-managed one, because RAD rebuilds the resources
  from scratch. Deleting saves money once Audiobookshelf would otherwise sit unused long enough to clear that redeploy cost against its own running cost — roughly 7 days or more in your own project (US$0.64/day) or 3 days or more in a RAD-managed one (17 credits/day).
- **Keep your data first.** Anything Audiobookshelf writes to a backup bucket inside the deployment is
  deleted with it — copy the latest backup out (to Google Drive, or a bucket you keep) before
  deleting if you want to keep it.
- **RAD does not recreate a deleted deployment for you.** You enter the settings again when
  you redeploy.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant gets
  Audiobookshelf in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the
  trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own.
  Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs Audiobookshelf for a client from a
  ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low,
  billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the
  partner hands the project over and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR,
by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; RAD's fees and daily-credit estimate from [radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanics. Prices change; check each source before relying on a figure.

## 1. Overview

Audiobookshelf runs as a Node.js container on Cloud Run v2. Unusually for this catalogue, it needs **no external database and no Redis**, and its only secret is the first administrator's password — the deployment footprint is deliberately small:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Node.js service, 1 vCPU / 1 GiB by default, pinned to a single instance |
| Database | None | Audiobookshelf embeds its own SQLite database under `/data/config` — no Cloud SQL |
| Persistent state | Cloud Storage (GCS FUSE) | A dedicated `storage` bucket mounted at `/data` (gen2 required) |
| Container image | Cloud Build + Artifact Registry | Thin wrapper built `FROM ghcr.io/advplyr/audiobookshelf` and mirrored into your registry |
| Secrets | Secret Manager | Generated password of the first administrator, `admin` |
| Ingress | Cloud Run URL / Cloud Load Balancing | **Defaults to `all`** (public internet); optional external HTTPS load balancer |

**Sensible defaults worth knowing up front:**

- **No external database.** `database_type = "NONE"` and `enable_cloudsql_volume = false` are fixed by `Audiobookshelf_Common`; Audiobookshelf creates and migrates its internal SQLite database on first boot. No `db-init` job runs.
- **One persistent mount covers everything.** `CONFIG_PATH = /data/config` (SQLite DB + app config) and `METADATA_PATH = /data/metadata` (cover art, cached metadata) are both redirected under `/data`, which is backed by an automatically provisioned GCS bucket mounted via GCS FUSE. Losing this bucket loses all Audiobookshelf state.
- **Where to keep the sound files.** A new site has two libraries, **Audiobooks** in `/data/audiobooks` and **Podcasts** in `/data/podcasts`. For another library choose a folder under `/data` or on a volume of your own. Files anywhere else are gone after the next restart, although the books stay in the list. The folders `/audiobooks` and `/podcasts` of Audiobookshelf's own guide are therefore refused ("Invalid folder directory"), unless you mount a volume there.
- **Single instance.** `min_instance_count = 1` and `max_instance_count = 1` — one shared SQLite library must be served by exactly one writer. Do not raise the maximum.
- **Ingress defaults to `all`.** The `run.app` URL is publicly reachable from a browser out of the box, matching the `App_CloudRun` foundation default. Set `ingress_settings = "internal"` (or front the service with the load balancer) to lock it down to VPC-only access.
- **Custom (thin-wrapper) image.** Cloud Build wraps the upstream `ghcr.io/advplyr/audiobookshelf` image so it is mirrored into Artifact Registry. The Dockerfile reads the app-specific `AUDIOBOOKSHELF_VERSION` build ARG; `application_version = "latest"` resolves to the pinned `2.39.0`.
- **The administrator exists before the site is reachable.** A new site starts with the **root** user `admin` and a generated password in Secret Manager (output `admin_password_secret`), so no visitor can claim it. An existing site keeps its accounts and passwords; for it, that secret is not used.
- **Health probes target `/healthcheck`**, Audiobookshelf's unauthenticated 200 endpoint (startup: 15 s initial delay, 55 failures allowed; liveness: 30 s delay, 3 failures).
- **No Redis.** `enable_redis` is explicitly forced to `false` in the foundation call.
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

All commands assume `PROJECT` and `REGION` are set. Service and resource names are reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the Audiobookshelf service

Audiobookshelf runs as a Cloud Run v2 service pinned to a single instance. Each deployment creates an immutable revision; traffic moves to the newest healthy one.

- **Console:** Cloud Run → select the service for revisions, traffic, logs, and metrics.
- **CLI:**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

See [App_CloudRun](App_CloudRun.md) for scaling, concurrency, execution environment, and traffic splitting.

### B. Cloud Storage — the `/data` state bucket

All Audiobookshelf state — the SQLite database, application config, cover art, and cached metadata — lives under `/data`, backed by a dedicated **Cloud Storage** bucket (suffix `storage`) mounted into the container via **GCS FUSE**. The gen2 execution environment is required for FUSE mounts. Additional media buckets (for example a read-only audiobook library) can be attached through `gcs_volumes`.

On Cloud Run, do not add or remove an own bucket (`gcs_volumes`) or switch `enable_nfs` while the site is in use: the old and the new version can then write to the data at the same time and damage it. Until a later release, make this choice when the site is first installed.

- **Console:** Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/          # bucket name is in the Outputs
  gcloud storage ls gs://<storage-bucket>/config/   # SQLite DB + app config
  ```

See [App_CloudRun](App_CloudRun.md) for GCS Fuse mount options and CMEK.

### C. Cloud Build & Artifact Registry — the container image

The module builds a thin wrapper image `FROM ghcr.io/advplyr/audiobookshelf:${AUDIOBOOKSHELF_VERSION}` via Cloud Build and stores it in the tenant's Artifact Registry, insulating deploys from upstream registry rate limits and pinning the version.

- **Console:** Cloud Build → History; Artifact Registry → Repositories.
- **CLI:**
  ```bash
  gcloud builds list --project "$PROJECT" --limit 5
  gcloud artifacts docker images list \
    "$REGION-docker.pkg.dev/$PROJECT/<repo>/audiobookshelf" --project "$PROJECT"
  ```

### D. Secret Manager

Audiobookshelf itself needs no injected secrets — there is no database password, master key, or JWT secret. Secret Manager remains available for any custom `secret_environment_variables` you add.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  ```

### E. Networking & ingress

By default `ingress_settings = "all"` — the service is publicly reachable, matching the `App_CloudRun` foundation default. Set `ingress_settings = "internal"` to restrict the service to callers inside the VPC, or enable the external HTTPS load balancer (`enable_cloud_armor`) with a custom domain for a fronted setup.

- **Console:** Cloud Run (service URL); Network services → Load balancing.
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging & Monitoring

Container logs flow to Cloud Logging; Cloud Run metrics flow to Cloud Monitoring, with an optional uptime check (disabled by default — it can only pass against a publicly reachable endpoint) and alert policies.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Audiobookshelf Application Behaviour

> **The last changes before a crash may be missing.** The live database, with its library, users and
> listening progress, lies in a Cloud Storage bucket. By its file format it should save each change there at
> once, as Chroma does, where eight copies of the bucket missed nothing. This was not measured on this
> application. The nightly backup fetches all parts of the database as they stood at one moment, and opens
> and checks that copy (up to 1 GB of databases). For work you cannot repeat, use
> [Audiobookshelf_GKE](Audiobookshelf_GKE.md), which keeps the database on a disk of its own by default.

- **Self-contained first boot.** On first start Audiobookshelf creates its SQLite database and directory layout under `CONFIG_PATH`/`METADATA_PATH` — no init job, migration job, or database provisioning is involved. Because both paths sit under the persistent `/data` mount, the database survives revision rollouts, version upgrades, and scale events.
- **First sign-in.** Open the service URL (`/`) and sign in as `admin` with the password from the secret named by the output `admin_password_secret`, then change it in the UI. The secret is read only while the site has no administrator: a password changed in the UI is not written back, and changing the secret does not change the app. If the container cannot tell whether there is an administrator, it stops and starts again instead of opening the site. API tokens are minted in the web UI.
- **Single writer.** SQLite over a shared FUSE mount tolerates exactly one writer. The module pins `min_instance_count = 1` / `max_instance_count = 1`; running replicas against the same `/data` risks database corruption.
- **Health endpoint.** `/healthcheck` returns HTTP 200 unauthenticated once the server is ready; it backs the startup probe (15 s initial delay, up to ~565 s of grace), the liveness probe, and the optional uptime check. The web UI is at `/`.
- **GCS FUSE latency caveat.** A media server ideally wants block storage for its SQLite database and library scans. GCS FUSE is fine for light-to-moderate use; for large or production libraries prefer `Audiobookshelf_GKE`, which mounts a real block PVC at `/data`.
- **Verification CLI:**
  ```bash
  SERVICE=$(gcloud run services list --project "$PROJECT" --region "$REGION" \
    --filter="metadata.name~audiobookshelf" --format="value(metadata.name)" --limit=1)
  URL=$(gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" \
    --format="value(status.url)")
  curl -s -o /dev/null -w "%{http_code}\n" "$URL/healthcheck"   # expect 200 (ingress "all")
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings specific to or notable for Audiobookshelf are listed; every other input is inherited from [App_CloudRun](App_CloudRun.md) with its standard behaviour.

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

All other inputs follow standard App_CloudRun behaviour.

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `audiobookshelf` | Base name for resources. Do not change after first deploy. |
| `application_version` | `latest` | Image tag; `latest` builds the pinned `2.39.0`. Change to trigger a new build and rollout. |

All other inputs follow standard App_CloudRun behaviour.

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `cpu_limit` | `1000m` | CPU per instance. Library scans and embedded-metadata work are CPU-bound — size up for large imports. |
| `memory_limit` | `1Gi` | Memory per instance; size up for large libraries. |
| `min_instance_count` | `1` | Keeps one instance warm; the SQLite state is on GCS so `0` is data-safe but adds cold starts. |
| `max_instance_count` | `1` | **Keep at 1** — one SQLite library, one writer. |
| `container_port` | `80` | Audiobookshelf's HTTP port (`PORT=80` is injected to match). |
| `execution_environment` | `gen2` | Required for the GCS FUSE `/data` mount. |
| `enable_cloudsql_volume` | `false` | No Cloud SQL — keep `false`. |
| `enable_image_mirroring` | `true` | Mirror the upstream image into Artifact Registry. |

All other inputs follow standard App_CloudRun behaviour.

### Group 5 — Access & Networking

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | Public by default. Set `internal` (or use the load balancer) to restrict the web UI and mobile apps to VPC-only access. |
| `enable_iap` | `false` | Require Google sign-in via Identity-Aware Proxy. |

All other inputs follow standard App_CloudRun behaviour.

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Merged over the module defaults `CONFIG_PATH=/data/config`, `METADATA_PATH=/data/metadata`. No `PORT` default is set — Audiobookshelf listens on the Cloud Run auto-injected `$PORT`, and a user-supplied `PORT` env var is a reserved name the platform rejects. Do not change the two paths after first boot. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name (none required by Audiobookshelf). |

All other inputs follow standard App_CloudRun behaviour.

### Group 7 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). Since there is no database, the job `SERVICE-files-export` copies the data bucket into `files/storage/` of the backups bucket. |
| `backup_retention_days` | `7` | Retention; raise for production. |
| `enable_backup_import` / `backup_source` / `backup_uri` / `backup_format` | off / `gcs` / `""` / `tar` | Restore on deploy, into a **new** site only: the job `SERVICE-files-import` copies the data bucket back from `files/storage/` of the backups bucket, and only into a bucket that holds no files (on a running site it stops with an error and changes nothing). There is no archive, so the backup file setting can stay at its default; copy the old site's `files/` folder into the new backups bucket first. See *A site that has only buckets* in [App_CloudRun](App_CloudRun.md). *Read from the code; not run live.* |

All other inputs follow standard App_CloudRun behaviour.

### Group 8 — CI/CD & Binary Authorization

Standard App_CloudRun Cloud Build / Cloud Deploy integration — see [App_CloudRun](App_CloudRun.md). Key inputs: `enable_cicd_trigger`, `github_repository_url`, `github_token`, `enable_cloud_deploy`, `enable_binary_authorization`.

Do not switch `enable_cloud_deploy` on for a site with data yet: in many applications the stages work on the data of the main site.

### Group 9 — Custom SQL

`enable_custom_sql_scripts` and companions are **not applicable** — Audiobookshelf has no SQL database. Leave at their defaults.

### Group 10 — Domain, CDN, Cloud Armor & Image Retention

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` / `application_domains` / `enable_cdn` | off / `[]` / `false` | External HTTPS load balancer with WAF, custom domain, and CDN — the recommended way to expose Audiobookshelf publicly. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | Artifact Registry cleanup policy. |

All other inputs follow standard App_CloudRun behaviour.

### Group 11 — Storage & Filesystem

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | The `/data` `storage` bucket is provisioned automatically — leave enabled. |
| `gcs_volumes` | `[]` | Additional GCS FUSE mounts, e.g. a read-only media library bucket. The `storage` bucket at `/data` is always added. |
| `enable_nfs` | `false` | Optional Filestore mount; not needed for the default layout. |

All other inputs follow standard App_CloudRun behaviour.

### Group 12 — Database Backend

`database_type` is fixed to `NONE` by `Audiobookshelf_Common`; the remaining database inputs (`database_password_length`, rotation settings, `db_*_env_var_name`) are forwarded for foundation compatibility only and have no effect.

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | No default init job — Audiobookshelf self-initialises. Supply jobs only for custom one-off tasks. |
| `cron_jobs` | `[]` | Recurring jobs triggered by Cloud Scheduler. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/healthcheck`, 15 s initial delay, 55 failures | Allows ~565 s of first-boot grace. |
| `liveness_probe` | HTTP `/healthcheck`, 30 s initial delay, 3 failures | Restarts a hung instance. |
| `uptime_check_config` | disabled, path `/healthcheck` | Enable only when the endpoint is publicly reachable. |
| `alert_policies` | `[]` | Metric alert policies. |

### Group 23 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter (requires org-level permissions). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | `[]` / `true` | Access level CIDRs / dry-run mode. |
| `enable_audit_logging` | `false` | Detailed Cloud Audit Logs. |

---

## 5. Outputs

Returned on a successful deployment — the quickest way to locate and explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Cloud Run service name. |
| `audiobookshelf_url` | URL of the web UI / API. Publicly reachable by default (`ingress_settings = "all"`); only VPC-internal if `ingress_settings` is changed to `"internal"`. |
| `service_location` | Region the service runs in. |
| `stage_services` | Stage-specific service details (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | External HTTPS load balancer IP / URL (when enabled). |
| `storage_buckets` | Created Cloud Storage buckets (includes the `/data` `storage` bucket). |
| `network_name` / `network_exists` / `regions` | VPC network, presence, regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Monitoring status, channels, uptime checks. |
| `initialization_jobs` | Names of any custom setup jobs. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | CI/CD status and details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |
| `admin_password_secret` | Secret Manager secret with the generated password of the first administrator (user name `admin`). |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `max_instance_count` | `1` | Critical | Multiple instances write the same SQLite database over the shared FUSE mount — database corruption. |
| `create_cloud_storage` / the `storage` bucket | keep provisioned | Critical | `/data` holds *all* state (SQLite DB, config, metadata). Deleting the bucket loses the entire library configuration. |
| `CONFIG_PATH` / `METADATA_PATH` overrides | leave defaults | Critical | Changing them after first boot orphans the existing SQLite database and cached metadata. |
| `container_port` | `80` | Critical | Audiobookshelf listens on the Cloud Run auto-injected `$PORT`, derived from `container_port=80` (no explicit `PORT` env var is set — it's a reserved name Cloud Run rejects); a `container_port` mismatch fails every health probe. |
| `execution_environment` | `gen2` | High | GCS FUSE mounts require gen2; gen1 cannot mount the `/data` bucket. |
| `enable_backup_import` | `false` unless restoring into a new site | High | On a running site, whose bucket already holds files, the import job `SERVICE-files-import` stops with an error and the update fails; nothing is changed. It restores only into a new site. |
| `ingress_settings` | `all` (default) / `internal` when needed | Medium | Default `all` is publicly reachable; set `internal` (or add the load balancer) only if you specifically want to lock the service to VPC-only access. |
| `application_version` | pinned tag | Medium | `latest` silently resolves to the pinned `2.39.0`; pin explicitly to control upgrades. |
| `min_instance_count` | `1` | Medium | `0` saves cost (state is on GCS, so it is data-safe) but adds a cold start to the first stream after idle. |
| Library size on GCS FUSE | small/medium libraries | Medium | Large libraries and frequent scans suffer FUSE latency — use `Audiobookshelf_GKE` (block PVC) for production-scale libraries. |
| `enable_cloudsql_volume` | `false` | Low | No Cloud SQL exists; enabling wastes a sidecar. |

---

For the foundation behaviour referenced throughout — service identity, scaling and concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, backups, and image mirroring — see **[App_CloudRun](App_CloudRun.md)**. Audiobookshelf-specific application configuration shared with the GKE variant is described in **[Audiobookshelf_Common](Audiobookshelf_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Audiobookshelf on Cloud Run](../labs/Audiobookshelf_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Audiobookshelf on GKE Autopilot](Audiobookshelf_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [Audiobookshelf Common — Shared Application Configuration](Audiobookshelf_Common.md) — the configuration shared by both deployment targets.
