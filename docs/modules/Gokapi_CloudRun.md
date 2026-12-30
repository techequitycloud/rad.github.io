---
title: "Gokapi on Google Cloud Run"
description: "Configuration reference for deploying Gokapi on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Gokapi on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Gokapi_CloudRun.png" alt="Gokapi on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Gokapi is a lightweight, self-hosted file-sharing server written in Go — a
self-hosted alternative to WeTransfer. Users upload files and generate shareable
download links with optional expiry dates, download-count limits, and password
protection, all backed by an internal SQLite database (no external database
required). This module deploys Gokapi on **Cloud Run v2** on top of the
[App_CloudRun](App_CloudRun.md) foundation, which provisions and manages the shared
Google Cloud infrastructure.

This guide focuses on the cloud services Gokapi uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics common
to every Cloud Run application — service identity, ingress and load balancing,
scaling and concurrency, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service
Controls, backups, and the deployment lifecycle — refer to the
[App_CloudRun foundation guide](App_CloudRun.md) rather than repeating them here.

---

## What Gokapi costs on RAD, and how that compares

**Running Gokapi in your own Google Cloud project costs about US$32.57/month in Google Cloud charges, on top of a one-time 40-credit RAD module fee** (36 credits — 10% lower — in a RAD-managed project). Gokapi is a lightweight, self-hosted file-sharing server written in Go. If you deploy into a RAD-managed project, you can pause the whole thing for free and pick it back up later — see "Pause it for free" below.

*Gokapi is also available on GKE — see the [GKE guide](Gokapi_GKE.md) if you need Kubernetes-based orchestration; this guide covers the lower-cost Cloud Run option.*

### What you pay on RAD

| | Own project | RAD-managed project |
|---|---|---|
| Module fee | **40 credits** (one-time) | **36 credits** (one-time, 10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | ~US$32.57/month, billed to your own Google billing account at list price | ~23 credits/day (~US$2.30/day), metered hourly at list price plus RAD's margin |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 1 GiB (warm) | US$13.14 |
| NFS/cache file server (small VM) | US$13.43 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| **Total** | **US$32.57** |

### How it compares

- There is no officially hosted/cloud version of Gokapi to compare against, so the honest comparison is against self-managed infrastructure, not a competing SaaS.
- A bare VPS sized to roughly 1 vCPU / 1 GiB — a Hetzner CPX22 (2 vCPU/4GB, ~US$24/mo), a DigitalOcean 2 vCPU/4GB Droplet (US$24/mo), or GCP's own Compute Engine e2-standard-2 (2 vCPU/8GB, ~US$49/mo) — usually undercuts RAD's sticker price; a VPS a size or two smaller would undercut it further.
- What that lower price does not include is the admin's own time: patching the OS, rotating database backups, renewing TLS certificates and watching for downtime. RAD's managed Cloud SQL, Secret Manager and monitoring do that for you, which is the actual trade being made, not the sticker price.
- RAD is not claiming to be cheaper than a bare VPS in cash terms — it usually is not. The case for RAD is what's managed for you.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Gokapi is running in a **RAD-managed project**, you can stop paying for it entirely without destroying
it. Deleting that project first unlinks its billing, then asks Google to delete the project outright —
Google's own 30-day recoverable soft delete. Unlike deleting the Gokapi module on its own, this does not
tear down Cloud SQL, any VM or the compute resource one by one: the whole project simply stops, and nothing is
charged while it waits, because billing is already unlinked.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

Restoring, within 30 days and only by the project's owner, asks Google to undelete the project and reattaches
its billing account, then asks you to run Update on each deployment to confirm everything came back. Because
nothing was individually destroyed, that Update finds the same resources already there — it is a check, not a
rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits. The 36-credit module
fee is not charged again.

What this needs: you must own the project (not one RAD only manages billing for), you must restore it yourself
within 30 days — after that Google deletes it for good — and restoring is admitted like creating a new
project, so your purchased credit balance must still clear the tier's floor (100 credits for the sandbox tier
most study/demo use fits). Google says most services are fully working again within 36 hours of a restore.

One real gap: nightly backups are written to a bucket inside the project, and that bucket keeps
deleted objects for only 7 days (Cloud Storage soft delete, as the module sets it), so do not count
on it once you delete the project — even though the project itself is recoverable for 30 days. If
you have customised Gokapi and want to keep that work, copy a backup out (to Google Drive, or a
bucket outside the project) before deleting. For a default install with nothing irreplaceable in it,
this does not matter.

### Pay only while you use it, the other way: delete and redeploy

If Gokapi is in your own project (or more than 30 days have passed on a RAD-managed one), the way to stop
paying is to delete the deployment and redeploy later when you need it again.

A redeploy costs the module fee again (builds are included): 40 credits (US$4.00)
in your own project, or **36 credits** on a RAD-managed one.

Deleting only saves money once Gokapi would otherwise sit unused long enough to clear that redeploy cost
against its own running cost: roughly **about 5 days or more** idle in your own project (against its
~US$32.57/month Google Cloud bill), or **about 3 days or more** idle in a RAD-managed project
(against its ~23 credits/day).

Keep data first: nightly backups go to a bucket inside the deployment and are deleted with it, so copy the
latest backup out before deleting if you want to keep it.

### Lab sessions and Managed Environments

- **Lab sessions, for training:** a trainer runs a session for a class. Each participant gets the app in their
  own Google Cloud project for 15 minutes to 24 hours, within an allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer
  funds every place, or each participant pays for their own. Everything is deleted when the session ends and
  unused credits go back to the trainer.
- **Managed Environments, for consultancies:** a partner runs the app for a client from a ring-fenced wallet it
  funds, and settles with the client directly. If the wallet runs low, billing pauses and the data is kept, so
  nobody receives an unexpected charge. At the end the partner hands the project over and the deployments
  become the client's own.
- Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR, by card, bank
  transfer or mobile money.

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; radmodules.dev/pricing for RAD's own fees and daily-credit estimates; [Google's project delete/restore docs](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanics.

## 1. Overview

Gokapi runs as a single Go binary container on Cloud Run v2, with no external
database. The deployment wires together a small, focused set of Google Cloud
services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Go binary container on port `53842`, `1000m` CPU / `1Gi` memory by default; single revision, `min_instance_count = 1` / `max_instance_count = 1` |
| Database | **None (SQLite, on mounted storage)** | No Cloud SQL — `database_type` is fixed to `NONE` by `Gokapi_Common`; Gokapi writes its own SQLite DB under `GOKAPI_CONFIG_DIR` |
| File & DB persistence | Cloud Storage bucket mounted via **GCS Fuse** at `/data` | The only persistence path available on Cloud Run — there is no PVC/block-storage concept here, unlike the StatefulSet PVC used by `Gokapi_GKE` |
| Object storage | Cloud Storage | The `storage`-suffixed bucket is auto-provisioned and, on Cloud Run, is always mounted (not idle, unlike the GKE variant) |
| Secrets | Secret Manager | Generated password of the first administrator `admin`, and an **optional** operator API key (`GOKAPI_API_KEY`) |
| Ingress | Cloud Run URL / Cloud Load Balancing | `ingress_settings = "all"` by default, so the service is publicly reachable out of the box |

**Sensible defaults worth knowing up front:**

- **No Cloud SQL, ever.** `database_type` is hard-fixed to `NONE` by
  `Gokapi_Common` — the generic database variables in this module
  (`sql_instance_name`, `application_database_name`, `db_*_env_var_name`, etc.)
  are forwarded to the foundation only for variable-mirroring compatibility and
  have no effect.
- **SQLite + uploaded files persist via a GCS Fuse mount, not a real block
  volume.** Cloud Run has no PVC/StatefulSet equivalent, so `Gokapi_Common`
  mounts the auto-provisioned `storage` bucket at `/data` using GCS Fuse
  (`enable_gcs_storage_volume` defaults `true` inside `Gokapi_Common`, and this
  Cloud Run variant exposes **no variable to turn it off** — that toggle only
  exists on `Gokapi_GKE`, tied to `stateful_pvc_enabled`). `GOKAPI_CONFIG_DIR =
  /data/config` (config + the SQLite database) and `GOKAPI_DATA_DIR = /data/data`
  (uploaded files) both live on this mount. GCS Fuse does not provide real POSIX
  file locking, which is exactly the semantics a SQLite-backed app depends on —
  see [Section 6](#6-configuration-pitfalls--sensible-defaults) for the risk this
  carries.
- **The `storage` GCS bucket is essential here, not decorative.** Unlike
  `Gokapi_GKE` (where the bucket sits unused behind a default StatefulSet PVC),
  on Cloud Run this bucket **is** the persistence layer for both the SQLite
  database and every uploaded file.
- **Single instance by design.** `min_instance_count = 1`, `max_instance_count =
  1`. Gokapi's SQLite database is single-writer with no clustering/replication
  story, so do not scale beyond 1 instance.
- **The administrator exists before the site is reachable.** A new site starts with the
  administrator `admin` and a generated password in Secret Manager (output
  `admin_password_secret`), so no visitor can claim it. A site that was set up earlier
  keeps its accounts, passwords and settings; for it, that secret is not used.
- **Optional operator API key, required by default.** `enable_api_key` (default
  `true` on `Gokapi_CloudRun`) generates a 32-character random token, stores it
  in Secret Manager, and injects it as `GOKAPI_API_KEY` via the module's
  `module_secret_env_vars` mechanism. This is a convenience token only —
  Gokapi's own upload/download API keys are normally minted from the admin UI. It defaults `true` here (unlike `Gokapi_Common`'s own `false`
  default) because of the plan-time guard below.
- **Redis is force-disabled.** `main.tf` hardcodes `enable_redis = false` to the
  foundation regardless of any variable value — Gokapi has no use for Redis.
- **Public ingress is on by default, and it's plan-time-gated on the API key.**
  `ingress_settings = "all"` matches Gokapi's purpose of generating shareable
  download links reachable from outside the VPC — but it also means the
  sign-in page is publicly reachable. `validation.tf`'s
  `validate_gokapi_configuration` guard hard-fails the plan whenever
  `ingress_settings = "all"` is combined with `enable_api_key = false`, so the
  module default pairing (`"all"` + `enable_api_key = true`) is the only
  out-of-the-box combination that plans cleanly; switching `enable_api_key` to
  `false` requires also restricting `ingress_settings` to `"internal"` (or
  `"internal-and-cloud-load-balancing"`).
- **Built as a thin custom image, pinned against the `latest`-tag trap.** The
  image is `FROM f0rc3/gokapi:${GOKAPI_VERSION}` plus an entrypoint that creates the
  first administrator; the foundation builds it into Artifact Registry. `GOKAPI_VERSION` (an
  app-specific build arg the Foundation's generic `APP_VERSION` injection does
  not touch) resolves to a pinned `v2.2.4` when `application_version = "latest"`.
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

### A. Cloud Run — the Gokapi service

Gokapi runs as a single Cloud Run v2 service/revision. `min_instance_count = 1`
keeps one instance warm at all times (avoiding cold starts and preserving the
single SQLite writer); `max_instance_count = 1` must not be raised.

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

### B. Persistent storage — the GCS Fuse mount at `/data`

There is no Cloud SQL instance and no PVC. Instead, the auto-provisioned `storage`
Cloud Storage bucket is mounted into the container as a GCS Fuse volume at `/data`,
and both `GOKAPI_CONFIG_DIR=/data/config` (SQLite metadata DB + app config) and
`GOKAPI_DATA_DIR=/data/data` (uploaded files) live under that single mount. This
mount is unconditional on this module — there is no variable here to disable it
(compare `Gokapi_GKE`, which turns the equivalent GCS volume off whenever its
StatefulSet PVC is enabled).

- **Console:** Cloud Storage → Buckets, for the bucket contents; Cloud Run →
  service → Revisions → **Volumes**, to confirm the mount.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
  gcloud storage ls gs://<storage-bucket>/config gs://<storage-bucket>/data
  ```

See [App_CloudRun](App_CloudRun.md) for GCS Fuse mount semantics and its stated
performance caveat for database-like workloads, and
[Section 6](#6-configuration-pitfalls--sensible-defaults) below for why this
matters specifically for Gokapi's SQLite database.

### C. Secret Manager — administrator password and optional API key

The generated password of the administrator `admin` is stored as
`secret-<prefix>-<app>-admin-password`; the output `admin_password_secret` names the
secret. It is read only while the site has no administrator: a password changed later in
Gokapi is not written back, and changing the secret does not change Gokapi.

The optional `GOKAPI_API_KEY` operator convenience token is gated by `enable_api_key`
(default `true` on this module). That secret is **not** surfaced in this module's
[Outputs](#5-outputs) — look it up directly by name.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~gokapi"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md) for secret injection and rotation details.

### D. Networking & ingress

The service is reachable at its `run.app` URL by default (`ingress_settings =
"all"`), matching Gokapi's purpose of generating externally shareable download
links. An external HTTPS load balancer with Cloud Armor, a custom domain, and Cloud
CDN can be layered on via the Group 10 variables.

- **Console:** Cloud Run (service URL); Network services → Load balancing.
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md).

### E. Cloud Logging & Monitoring

Container logs flow to Cloud Logging; Cloud Run metrics flow to Cloud Monitoring,
with optional uptime checks and alert policies (both disabled by default).

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Gokapi Application Behaviour

- **No initialization job runs by default.** `Gokapi_Common` supplies no default
  `initialization_jobs` entry — Gokapi manages its own storage and needs no
  database to bootstrap. Only user-supplied jobs (custom data loading or
  migration) appear under Cloud Run Jobs.
- **Setup is done by the container.** On a new site the entrypoint completes Gokapi's own
  setup before the site is reachable: local storage, no encryption, one administrator
  `admin`. Sign in at `/admin` with the password from the secret named by the output
  `admin_password_secret`, and change it. The setup wizard is not needed. If the container
  cannot tell whether the site has an administrator, it stops and is started again instead
  of opening the site.
- **Where data physically persists.** `GOKAPI_CONFIG_DIR=/data/config` (the
  SQLite metadata DB and app config) and `GOKAPI_DATA_DIR=/data/data` (uploaded
  files) both sit on the GCS Fuse mount of the `storage` bucket at `/data`. There
  is no built-in switch to move this to NFS or a different backend; doing so
  would require manually overriding `environment_variables` and enabling
  `enable_nfs`.
- **Single-writer, single instance.** `min_instance_count = 1` /
  `max_instance_count = 1` by default. Gokapi's SQLite database has no
  clustering/replication story, so do not raise `max_instance_count` above 1.
- **Health probes hit the public root, no auth required.** Both the startup probe
  and the liveness probe are **HTTP GET `/`** (Gokapi's public root, 200,
  unauthenticated) — startup: `initial_delay=15s, timeout=5s, period=10s,
  failure_threshold=55`; liveness: `initial_delay=30s, timeout=5s, period=30s,
  failure_threshold=3`.
- **Container port is functionally fixed at `53842`, even though the variable is
  forwarded.** Unlike `Gokapi_GKE` (where the equivalent `container_port`
  variable is declared but never forwarded), this Cloud Run variant's `gokapi.tf`
  merges `container_port = var.container_port` into the per-app configuration
  that reaches the foundation — so the value is technically live here. However,
  Gokapi's own listen port is separately hardcoded as `GOKAPI_PORT = "53842"` in
  `Gokapi_Common`'s `environment_variables`, so changing `container_port` away
  from `53842` would route Cloud Run traffic to a port the container isn't
  actually listening on. Leave it at the default.
- **Inspect the deployed service and its persistent state:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --project "$PROJECT" --format='value(status.url)'
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  gcloud storage ls gs://<storage-bucket>/config gs://<storage-bucket>/data
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Gokapi are listed; every other input is
inherited from [App_CloudRun](App_CloudRun.md) with its standard behaviour.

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
| `application_name` | `gokapi` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `Gokapi File Sharing` | Human-readable name shown in the Console. |
| `description` | `Gokapi self-hosted file sharing` | Service description. |
| `application_version` | `latest` | Gokapi image tag; resolves to a pinned `v2.2.4` when `latest` via the app-specific `GOKAPI_VERSION` build arg. `latest` builds v2.2.4. A site with data of v1.9.6 is converted at its first start with version 2; the old database and `config.json` stay in `/data/config/before-version-2`. Do not go back to version 1 with the converted data. |
| `enable_api_key` | `true` | Generates a random operator API key in Secret Manager, injected as `GOKAPI_API_KEY`. A convenience token only — Gokapi mints its own real API keys from the admin UI. Defaults `true` because the plan-time guard in `validation.tf` rejects the module's default `ingress_settings = "all"` when this is `false`. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `1000m` | CPU per instance. Gokapi is a lightweight Go binary and needs little. |
| `memory_limit` | `1Gi` | Memory per instance. |
| `min_instance_count` | `1` | Kept at 1 to avoid cold starts and keep a single warm SQLite writer. |
| `max_instance_count` | `1` | **Keep at 1** — Gokapi's SQLite DB is single-writer with no distributed mode. |
| `container_port` | `53842` | Forwarded into the module's per-app config (unlike `Gokapi_GKE`, where it's inert) — but must match `GOKAPI_PORT`, which is hardcoded `53842` in `Gokapi_Common`. Do not change. |
| `execution_environment` | `gen2` | Gen2 required for the GCS Fuse mount. |
| `timeout_seconds` | `300` | Maximum request duration (0–3600 seconds). |
| `enable_cloudsql_volume` | `false` | Must remain `false` — Gokapi has no Cloud SQL database; `main.tf` hardcodes this regardless of the variable's value. |
| `enable_image_mirroring` | `true` | Mirror the Gokapi image into Artifact Registry. |
| `container_protocol` | `http1` | Standard HTTP/1.1; Gokapi has no gRPC/HTTP2 requirement. |
| `traffic_split` | `[]` | Split traffic across revisions for staged rollouts. |
| `max_revisions_to_retain` | `7` | Declared for convention parity; not referenced by this module's deployment. |

### Group 5 — Access & Ingress Control

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | Public by default, matching Gokapi's purpose of generating shareable download links. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Route only RFC 1918 traffic via VPC. |
| `enable_iap` | `false` | Require Google sign-in. Blocks anonymous recipients from following shared download links. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access through IAP. |

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. `GOKAPI_CONFIG_DIR`, `GOKAPI_DATA_DIR`, and `GOKAPI_PORT` are set automatically — do not override these. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency. |

### Group 7 — Backup & Restore

Standard `App_CloudRun` backup/import job variables (`backup_schedule`,
`backup_retention_days`, `enable_backup_import`, `backup_source`, `backup_file`,
`backup_format`) are declared. Gokapi's `database_type` is fixed to `NONE`, so
there is no `SERVICE-db-export` job; the foundation creates the job
`SERVICE-files-export` instead, started by `backup_schedule`. It archives
Gokapi's folder on the shared disk (`/data`: configuration, SQLite DB, uploaded
files) to `backups/backup-<time>.tar.gz` in the backups bucket, with a checked
copy of the SQLite DB, and copies the `storage` bucket to `files/storage/`
there. `enable_backup_import` restores such an archive (named by `backup_file`,
`backup_source = "gcs"`) into a **new** site whose folder holds no files — see
[App_CloudRun](App_CloudRun.md). *Read from the foundation's code; not run on
Gokapi.*

### Group 8 — CI/CD & Binary Authorization

Standard App_CloudRun Cloud Build / Cloud Deploy integration — see
[App_CloudRun](App_CloudRun.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Do not switch `enable_cloud_deploy` on for a site with data yet: in many applications the stages work on the data of the main site.

### Group 9 — Custom SQL Scripts (inert) & NFS Instance Discovery

| Variable | Default | Description |
|---|---|---|
| `enable_custom_sql_scripts` / `custom_sql_scripts_bucket` / `custom_sql_scripts_path` / `custom_sql_scripts_use_root` | off / `""` | Inert — Gokapi has no SQL database to run scripts against. |
| `nfs_instance_name` | `""` | Name of an existing NFS GCE VM to use instead of auto-discovery. Only relevant if you manually re-point Gokapi's storage at NFS (see Group 11). |
| `nfs_instance_base_name` | `app-nfs` | Base name for an inline NFS GCE VM, if one is created. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |
| `nfs_volume_name` | `nfs-data-volume` | Cloud Run volume name for the NFS mount. |

### Group 10 — Load Balancer, CDN & Image Retention

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provision Global HTTPS LB + Cloud Armor WAF. |
| `admin_ip_ranges` | `[]` | CIDR ranges exempted from WAF rules. |
| `application_domains` | `[]` | Custom domain names for the HTTPS LB. |
| `enable_cdn` | `false` | Enable Cloud CDN on the HTTPS LB backend. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | Artifact Registry cleanup policy. |

### Group 11 — Storage, Filesystem & Redis

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provisions the `storage` bucket that backs `/data`. Leaving this `false` would break Gokapi's only persistence path. |
| `storage_buckets` | `[]` | Additional GCS buckets beyond the auto-provisioned `storage` bucket. |
| `enable_nfs` | `true` | Must stay `true` on Cloud Run: Gokapi's SQLite database lands under `/data`, and GCS FUSE cannot host a SQLite database. |
| `nfs_mount_path` | `/data` | Mount path inside the container if NFS is enabled — distinct from `/data`. |
| `gcs_volumes` | `[]` | Additional GCS Fuse volume mounts; the `storage` bucket's `/data` mount is always added on top of this list. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |
| `enable_redis` | `true` (variable default) | **Inert** — `main.tf` hardcodes `enable_redis = false` to the foundation regardless of this variable's value. Gokapi has no use for Redis. |
| `redis_host` / `redis_port` / `redis_auth` | — | Declared for convention mirroring only; never forwarded to the foundation. |

On Cloud Run, do not add or remove an own bucket (`gcs_volumes`) while the site is in use: the old and the new version can then write to the data at the same time and damage it. Until a later release, make this choice when the site is first installed.

### Group 12 — Database Backend

All Group 12 variables (`database_type`, `sql_instance_name`,
`application_database_name`, `application_database_user`,
`db_*_env_var_name`, `enable_postgres_extensions`, `enable_mysql_plugins`, etc.)
are declared for convention-mirroring compatibility only. `database_type` is
fixed to `NONE` inside `Gokapi_Common`, and none of the sibling database
variables are forwarded to the foundation by `main.tf` — Gokapi has no SQL
database.

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | No default job is injected; only use this for custom data-loading or migration jobs. |
| `cron_jobs` | `[]` | Recurring Cloud Run Jobs; Gokapi has no built-in scheduled maintenance task. |
| `backup_file` | `backup.sql` | The archive `enable_backup_import` restores, for example `backups/backup-<time>.tar.gz` — see Group 7. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/` , 15s delay, 55 retries | Startup probe — Gokapi's public root (its UI), no auth. |
| `liveness_probe` | HTTP `/` , 30s delay, 3 retries | Liveness probe. |
| `startup_probe_config` | HTTP `/` (alternative form) | Alternative structured probe. |
| `health_check_config` | HTTP `/` (alternative form) | Alternative structured liveness probe. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Cloud Monitoring uptime check; disabled by default. |
| `alert_policies` | `[]` | Metric alert policies. |

### Group 15 — Networking

| Variable | Default | Description |
|---|---|---|
| `network_name` | `""` | Declared for convention mirroring; not forwarded by `main.tf` — the VPC network is always auto-discovered. |

### Group 23 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter (requires `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | Access level CIDRs / dry-run mode. |
| `enable_audit_logging` | `false` | Detailed Cloud Audit Logs. |

---

## 5. Outputs

Returned on a successful deployment — the quickest way to locate and explore the
running resources.

| Output | Description |
|---|---|
| `service_name` | Cloud Run service name. |
| `gokapi_url` | The Cloud Run service URL (named `gokapi_url`, not the generic `service_url` used by other modules). |
| `service_location` | Region the service runs in. |
| `stage_services` | Stage-specific service URLs (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | External HTTPS load balancer IP / URL (when enabled). |
| `storage_buckets` | Created Cloud Storage buckets — includes the `storage` bucket mounted at `/data`. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Monitoring status, channels, uptime checks. |
| `initialization_jobs` | Names of any user-supplied setup jobs (none by default). |
| `admin_password_secret` | Secret Manager secret with the generated password of the first administrator (`admin`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | CI/CD status and details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |

Note the absence of any `database_*` output (there is no database) and of a
secret-id output for the optional API key — retrieve that one directly with
`gcloud secrets list --filter="name~api-key"` (see [Section 2C](#c-secret-manager--administrator-password-and-optional-api-key)).

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_CloudRun](App_CloudRun.md) foundation engine, which validates values *and combinations* at plan time — a read replica without its primary, IAP with no authorized identities, a `gen1` runtime with GCS Fuse mounts, an out-of-range `redis_port`/`backup_retention_days`. Invalid configuration fails the **plan** with a clear, named error before any resource is created, so most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| GCS Fuse mount at `/data` (unconditional, no toggle on this module) | Accept it for light use; move to `Gokapi_GKE` for heavier workloads | Critical | GCS Fuse does not provide real POSIX file locking, which SQLite depends on for safe concurrent access. There is no way to swap this module to a genuine block volume — the toggle only exists on `Gokapi_GKE`'s StatefulSet PVC. |
| First administrator | Sign in as `admin` and change the generated password | Medium | The password stays readable in Secret Manager for everybody with access to the project's secrets until it is changed in the UI. |
| `max_instance_count` | `1` | Critical | Gokapi's SQLite database is single-writer with no clustering; running >1 instance risks database corruption and inconsistent uploads. |
| `container_port` | `53842` (leave default) | High | `GOKAPI_PORT` is hardcoded to `53842` in `Gokapi_Common`'s environment variables independently of this variable; changing `container_port` routes Cloud Run traffic to a port the container isn't listening on. |
| `create_cloud_storage` | `true` | Critical | Setting `false` removes Gokapi's only persistence bucket — the SQLite DB and every upload live there. |
| `enable_api_key` (auto-generated secret) | Leave at the default `true` while `ingress_settings = "all"` | High | A plan-time guard (`validation.tf`'s `validate_gokapi_configuration`) hard-fails the plan if `ingress_settings = "all"` (the module default) is combined with `enable_api_key = false` — public access with no API-key protection is rejected outright. You'll hit this immediately if you flip `enable_api_key` to `false` without also restricting `ingress_settings` to `"internal"` or `"internal-and-cloud-load-balancing"`. The token itself is only a convenience secret — Gokapi's real upload/download API keys are minted from the admin UI regardless of this setting — but the *guard* is not optional. |
| `enable_nfs` | `false` unless you also repoint `GOKAPI_CONFIG_DIR`/`GOKAPI_DATA_DIR` | Medium | Enabling NFS alone provisions an unused Filestore/NFS VM — Gokapi's data still lives at `/data` on GCS Fuse unless you manually override the environment variables to use the NFS mount path instead. |
| `enable_backup_import` / `backup_schedule` / etc. | Leave at defaults | Low | The default `backup_schedule` runs the nightly files backup (Group 7). `enable_backup_import` restores only into a new site: on a site whose folder already holds files the import job stops with an error and the update fails. |
| `min_instance_count` | `1` (default) | Low | Keeping 1 instance warm avoids cold starts on shared download links; this is cheap for a lightweight Go binary. |
| `enable_cloud_armor` | enable for production | Medium | A publicly reachable file-sharing app with a public sign-in page benefits from WAF protection. |

---

For the foundation behaviour referenced throughout — service identity, scaling and
concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_CloudRun](App_CloudRun.md)**. The Gokapi-specific application configuration
shared with the GKE variant (image, storage bucket, optional API key, health
probes) lives in the `Gokapi_Common` module (`modules/Gokapi_Common`), which has
no standalone platform doc yet — see its `main.tf`/`variables.tf`/`README.md` for
the underlying wiring.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Gokapi on Cloud Run](../labs/Gokapi_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Gokapi on GKE Autopilot](Gokapi_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [Gokapi Common — Shared Application Configuration](Gokapi_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [Chibisafe on Google Cloud Run](Chibisafe_CloudRun.md), [Cloudreve on Google Cloud Run](Cloudreve_CloudRun.md) in the **File Sharing & Transfer** solution.
