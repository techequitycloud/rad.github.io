---
title: "Paperless-ngx on Google Cloud Run"
description: "Configuration reference for deploying Paperless-ngx on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Paperless-ngx on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Paperless_CloudRun.png" alt="Paperless-ngx on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

This document provides a comprehensive reference for the `modules/Paperless_CloudRun` module. It covers architecture, IAM, configuration variables, Paperless-ngx-specific behaviours, and operational patterns for deploying Paperless-ngx on Google Cloud Run (v2).

> **With the default settings, one Paperless-ngx container runs all the time.** The Paperless-ngx worker and
> scheduler (mail check, document processing, the nightly index and sanity jobs) run inside the web container,
> so they need it to run and to have CPU when nobody visits. The defaults are therefore
> `min_instance_count = 1` and `cpu_always_allocated = true`. One instance is billed around the clock: about
> $105 a month for 2 CPUs and 2 GiB (list price, calculated, not taken from a bill).
> To let the site sleep when idle, set both `min_instance_count = 0` and `cpu_always_allocated = false`. That
> is much cheaper, but that work then waits for the next visit. Seen on 28 December 2026: with a minimum
> of 0 a document sent by mail was still not collected after 20 minutes, two mail checks later; with the default
> it was collected and read without a visit. A site that saved its own values for these two
> settings keeps them, also a saved 0. A site that never saved a value gets the new default, and its cost, at its
> next update: set `min_instance_count = 0` and `cpu_always_allocated = false` before the update if you do not want that.

---

## What Paperless costs on RAD, and how that compares

**For an office archive, Paperless on RAD's Cloud Run module costs about US$175 a month with the default settings (one container always on), or about US$99 a month if you let it sleep when idle, with no per-user licence.** A self-managed server is cheaper in cash, but then you run the database, backups, security patches and upgrades yourself. Figures are as at 8 October 2026; sources are listed at the end of this section.

If you only need it occasionally — studying for a certification, a demo, a seasonal business — a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that bill becomes a few dollars a month instead. See **Pause it for free**, below.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 110 credits (US$11 at the top-up price) | 99 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account (table below) | Metered hourly in credits; about **67 credits a day**, 2,010 a month (about US$201 at the top-up price), if the site sleeps when idle; more with the always-on default |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second database.

**Running cost in your own project, for a site that sleeps when idle** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| Cloud Run, 2x vCPU / 2 GiB with `min_instance_count = 0` and `cpu_always_allocated = false` (scaleToZero, not the default) | US$28.37 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| NFS/cache file server (small VM) | US$13.43 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| **Total** | **about US$99** |

- Cloud SQL and Cloud Run cost the same in africa-south1 (Johannesburg); the VM costs about 10% more.
- **One container stays on by default**, and the table does not include that. With `min_instance_count = 1` and `cpu_always_allocated = true` the Cloud Run line is about US$105 (list price) instead of US$28.37, which makes the total about US$175 a month. In exchange, OCR, the mail check and scheduled tasks run on an idle site, and there are no cold starts.
- **Avoid Filestore for a small deployment.** The module uses a small NFS/cache VM by default. Filestore's smallest instance is 1 TiB, which costs about US$164 a month on its own.

### How it compares

- No vendor sells an official hosted "Paperless-ngx Cloud" with public pricing, so this compares against a bare server.
- A bare VPS sized close to Paperless-ngx's own footprint — Hetzner CPX22 or a DigitalOcean 2 vCPU/4 GB Droplet, both about US$24/month, or a GCP Compute Engine e2-standard-2 (2 vCPU/8 GB) at about US$49/month — is cheaper in cash than either RAD figure above.
- The difference is what RAD manages: the GCS-backed document store, Cloud SQL backups and point-in-time recovery, Redis for the OCR/consumption queue, and Secret Manager for the admin password — all included rather than self-administered.
- If Paperless needs to run beside other Kubernetes workloads, see the [GKE guide](Paperless_GKE.md) instead — about US$143 a month in your own project, or 3,390 credits (about US$271–339) a month in one RAD manages.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Paperless runs in **a project RAD manages for you**, you have a second option that
goes well beyond scaling to zero: **delete the whole project, and restore it within 30
days for close to nothing.** This suits occasional use — studying for a certification,
a demo environment, a seasonal business — far better than running Paperless
continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then asks
  Google to delete the project. Google does not remove the project immediately: it keeps
  it, recoverable, for 30 days. Because billing is already unlinked, nothing is charged
  while it waits. Unlike deleting one module, this does not tear down Cloud SQL, any VM or Cloud Run
  one by one — the whole project, and everything in it, simply stops.
- **Restoring is a check, not a rebuild.** Within 30 days, the project's
  owner can restore it. RAD asks Google to undelete the project and reattaches its
  billing account, then asks you to run **Update** on each deployment to confirm
  everything came back. Because nothing was individually destroyed, that Update finds
  the same resources already there — it is a check, not a rebuild, and an Update never
  charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **So a month of occasional use can cost a few dollars, not the full monthly cost of keeping it running.**
  Deploy Paperless, use it for a while, delete the project. Restore it next time you
  want it, confirm with Update, and delete it again when you're done. You pay only for
  the module fee once and whatever time Paperless was actually live.
- **What this needs.** You must own the project (not a bring-your-own one RAD only
  manages billing for), and you restore it yourself within the 30 days — after that,
  Google deletes it for good. Restoring is admitted like creating a new project: your
  purchased credit balance must still clear the tier's floor (100 credits for the
  sandbox tier most study and demo use fits). Google says most services are fully
  working again within 36 hours of a restore.
- **One real gap: the backup bucket does not survive.** Paperless's backups are written to a
  bucket inside the project, and that bucket keeps deleted objects for only 7 days (Cloud
  Storage soft delete, as the module sets it), so do not count on it once you delete the
  project — even though the project itself is recoverable for 30 days. If you have made
  changes to Paperless you want to keep, copy a backup out (to Google Drive, or a bucket
  outside the project) before you delete, the same as the redeploy workflow below. For a
  default installation with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

You can let the site sleep between visits with `min_instance_count = 0` and `cpu_always_allocated = false`; the database and the file server still cost the same. The option above only applies to a RAD-managed project; **in your own project, or once the 30-day window has passed, the way to stop paying is to delete the deployment and deploy it again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included): 110 credits (US$11.00), because RAD recreates the project and shared
  services before Paperless. Deleting saves money only once Paperless would otherwise
  sit unused for about 4 days or more, both in your own project (about
  US$3.29 a day) and in a RAD-managed one (67 credits a day). These rates are for a site that
  sleeps when idle; with the always-on default, deleting pays off sooner.
- **Most of the running cost is usually the database and the shared file/cache VM.**
  They stop only when nothing else in the project uses
  them, so deleting Paperless while something else shares the
  project saves only Paperless's own compute part.
- **Keep data first.** Backups are written to a bucket inside the deployment and are
  deleted with it, so copy the latest backup out before deleting if you want to keep it.
- **RAD does not recreate a deleted deployment for you**; you enter the settings again
  when you deploy.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant
  gets the app in their own Google Cloud project for 15 minutes to 24 hours, within an
  allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant
  pays for their own. Everything is deleted when the session ends and unused credits go
  back to the trainer.
- **Managed Environments, for consultancies.** A partner runs the app for a client from a
  ring-fenced wallet it funds, and settles with the client directly. If the wallet runs
  low, billing pauses and the data is kept, so nobody receives an unexpected charge. At
  the end the partner hands the project over and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and
ZAR, by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; [radmodules.dev/pricing](https://radmodules.dev/pricing) for RAD's own fees and daily-credit estimates; [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore window and what it says about Cloud Storage objects without soft delete.

---

## 1. Module Overview

Paperless-ngx is a community-supported open-source document management system that transforms paper documents into a searchable digital archive. `Paperless CloudRun` is a **wrapper module** built on top of `App CloudRun`. It uses `App CloudRun` for all GCP infrastructure provisioning and injects Paperless-ngx-specific application configuration, database initialisation, and storage configuration via `Paperless Common`.

**Key Capabilities:**
*   **Compute**: Cloud Run v2 (Gen2), Python/gunicorn container, 2 vCPU / 2 Gi by default. `min_instance_count = 1` and `cpu_always_allocated = true` by default, so the background consumption pipeline keeps running on an idle site. Set `0` and `false` to let the site sleep; documents then wait for the next visit.
*   **OCR & Classification**: Tesseract OCR engine with configurable language packs (`ocr_language`). Machine learning document classification, full-text search, tags, correspondents, document types, and custom fields.
*   **Data Persistence**: Cloud SQL **PostgreSQL 15**. GCS FUSE volume auto-mounted at `/usr/src/paperless/media` for persistent document storage (processed documents, thumbnails, originals).
*   **Task Queue**: Redis **required** (not optional). Paperless-ngx uses Redis as a Celery message broker for background OCR processing, document classification, consumption pipeline, and async tasks.
*   **Security**: Inherits Cloud Armor WAF, IAP, Binary Authorization, and VPC Service Controls from `App CloudRun`. Two secrets auto-generated by `Paperless Common`: `PAPERLESS_ADMIN_PASSWORD` and `PAPERLESS_SECRET_KEY`.
*   **CI/CD**: Cloud Build custom image pipeline by default; Cloud Deploy progressive delivery optional.
*   **Reliability**: Health probes target `/` (the Paperless-ngx login page) with a 60-second initial delay to accommodate database migrations and Celery worker startup on first boot.

**Project & Application Identity**

| Variable | Group | Type | Default | Description |
|---|---|---|---|---|
| `project_id` | 1 | `string` | — | GCP project ID. **Required.** |
| `tenant_id` | 2 | `string` | `'demo'` | Short suffix appended to all resource names. |
| `support_users` | 2 | `list(string)` | `[]` | Email recipients for monitoring alerts. |
| `resource_labels` | 2 | `map(string)` | `{}` | Labels applied to all provisioned resources. |
| `application_name` | 3 | `string` | `'paperless'` | Base resource name. Do not change after initial deployment. |
| `display_name` | 3 | `string` | `'Paperless-ngx - Document Management System'` | Human-readable name shown in dashboards. |
| `description` | 3 | `string` | `'Paperless-ngx - open-source document management system with OCR...'` | Service description. |
| `application_version` | 3 | `string` | `'latest'` | Container image version tag. Pin to a specific version (e.g., `'2.13.5'`) for production. |

**Wrapper architecture:** `Paperless CloudRun` calls `Paperless Common` to build an `application_config` object containing Paperless-ngx-specific environment variables, probe configuration, storage bucket definitions, and the `db-init` job definition. `module_storage_buckets` carries the `paperless-media` bucket provisioned by `Paperless Common`. `scripts_dir` is resolved to the `Paperless Common` scripts directory at apply time.

---

## 2. IAM & Access Control

`Paperless_CloudRun` delegates all IAM provisioning to `App_CloudRun`. The Cloud Run SA, Cloud Build SA, IAP service agent, and password rotation role sets are identical to those in `App_CloudRun`.

**Application secrets:** Unlike Ghost, `Paperless Common` auto-generates two application-level secrets at deploy time:

| Secret | Description |
|---|---|
| `PAPERLESS_ADMIN_PASSWORD` | Password for the initial admin account. Auto-generated and stored in Secret Manager. |
| `PAPERLESS_SECRET_KEY` | Django application secret key. Auto-generated and stored in Secret Manager. |

Both secrets are injected natively by Cloud Run at revision start — the plaintext is never written to Terraform state.

**Database initialisation identity:** The `db-init` Cloud Run Job runs under the Cloud Run SA. It connects to Cloud SQL PostgreSQL via the Auth Proxy Unix socket (since `enable_cloudsql_volume = true` by default).

**120-second IAM propagation delay:** Inherited from `App CloudRun` — the Paperless-ngx service is not deployed until the delay completes, preventing secret-read failures on the first revision start.

For the complete role tables and IAP, password rotation, and public access details, see the `App_CloudRun` documentation.

---

## 3. Core Service Configuration

### A. Compute (Cloud Run)

Paperless-ngx is a Python Django/gunicorn application with background Celery workers. It performs OCR using Tesseract, which is CPU-intensive on document ingestion. `Paperless CloudRun` exposes `cpu_limit` and `memory_limit` as dedicated top-level variables with production-ready defaults.

**`min_instance_count = 1` and `cpu_always_allocated = true` by default.** The document consumer, the OCR worker and the scheduler run inside the web container, often for minutes after an upload, so one container stays on with its CPU allocated. It is billed around the clock. The two settings belong together: with `min_instance_count = 1` alone, request-based billing (`cpu_always_allocated = false`) still throttles CPU to near-zero between requests. To let the site sleep when idle, set `min_instance_count = 0` **and** `cpu_always_allocated = false`. That is much cheaper, but new documents, mail and scheduled tasks then wait for the next visit.

**Startup CPU Boost** is always enabled (hardcoded in `App CloudRun`).

**Container image:** `container_image_source` defaults to `'custom'`, meaning Cloud Build compiles a custom image using `Paperless_Common`'s Dockerfile (based on `ghcr.io/paperless-ngx/paperless-ngx`). Set `container_image_source = 'prebuilt'` and `container_image = 'ghcr.io/paperless-ngx/paperless-ngx:2.13.5'` to deploy an existing image directly.

**Image mirroring enabled by default** (`enable_image_mirroring = true`): Paperless-ngx images are hosted on GitHub Container Registry (GHCR). The module mirrors the image to Artifact Registry to avoid GHCR rate limits and to satisfy Binary Authorization requirements.

| Variable | Group | Default | Description |
|---|---|---|---|
| `deploy_application` | 4 | `true` | Set `false` for infrastructure-only deployment (SQL, storage, secrets). |
| `container_image_source` | — | `'custom'` | `'custom'` builds via Cloud Build. `'prebuilt'` deploys an existing image URI. |
| `container_image` | — | `""` | Override image URI. Leave empty for Cloud Build to manage. |
| `cpu_limit` | 4 | `'2000m'` | CPU per instance. 2 vCPU recommended for OCR workloads. |
| `memory_limit` | 4 | `'2Gi'` | Memory per instance. 2 Gi minimum; increase for large document batches. |
| `cpu_always_allocated` | 4 | `true` | The container keeps its CPU between requests, so the document worker (OCR), mail check and scheduled tasks can work without a visitor. Set `false` together with `min_instance_count = 0` to pay only while the site is used; OCR, the mail check and scheduled tasks wait for the next visit. |
| `min_instance_count` | 4 | `1` | Minimum instances. One container runs, and is billed, around the clock, so the document worker (OCR), mail check and scheduled tasks keep working on an idle site. Set `0` with `cpu_always_allocated = false` to let the site sleep when idle: cheaper, but OCR, the mail check and scheduled tasks wait for the next visit. The always-on container costs about US$105 a month (2 CPUs, 2 GiB; list price, calculated). |
| `max_instance_count` | 4 | `1` | Maximum running instances. Cost ceiling. Default 1: every container runs Paperless's task scheduler, mail fetcher and folder consumer, so with more than one the same mail or document can be taken in more than once. Raise it only if you accept that. |
| `container_port` | 4 | `8000` | Paperless-ngx gunicorn port. Do not change without matching the Dockerfile. |
| `execution_environment` | 4 | `'gen2'` | Gen2 required for GCS Fuse volume mounts. |
| `timeout_seconds` | 4 | `300` | Max request duration. OCR on large documents can be slow; 300s or higher recommended. |
| `enable_cloudsql_volume` | 4 | `true` | Default `true` — connects via Cloud SQL Auth Proxy Unix socket. |
| `enable_image_mirroring` | 4 | `true` | Mirrors the GHCR image into Artifact Registry. Recommended to avoid rate limits. |
| `container_protocol` | 4 | `'http1'` | `'http1'` or `'h2c'`. |
| `traffic_split` | 4 | `[]` | Percentage-based canary/blue-green traffic allocation. |
| `max_revisions_to_retain` | 4 | `7` | Maximum Cloud Run revisions to keep. Set `0` to disable. |
| `service_annotations` | 4 | `{}` | Advanced Cloud Run annotations. |
| `service_labels` | 4 | `{}` | Labels applied to the Cloud Run service. |

**Differences from `App CloudRun` defaults:**

| Variable | `App CloudRun` | `Paperless CloudRun` | Reason |
|---|---|---|---|
| `container_port` | `8080` | `8000` | Paperless-ngx gunicorn listens on 8000. |
| `cpu_limit` | `'1000m'` | `'2000m'` | OCR with Tesseract is CPU-intensive; 2 vCPU recommended. |
| `memory_limit` | `'512Mi'` | `'2Gi'` | Paperless-ngx loads document thumbnails and ML models in memory. |
| `enable_image_mirroring` | `false` | `true` | Mirrors from GHCR to avoid rate limits and support Binary Authorization. |

### B. Database (Cloud SQL — PostgreSQL 15)

Paperless-ngx requires **PostgreSQL**. `Paperless Common` fixes `database_type = "POSTGRES_15"` and configures the connection variables accordingly. MySQL and SQLite are not supported.

**Unix socket connection:** `enable_cloudsql_volume` defaults to `true`. `App CloudRun` injects the Auth Proxy sidecar and sets `DB_HOST` to the socket path under `/cloudsql`.

| Variable | Group | Default | Description |
|---|---|---|---|
| `database_type` | 12 | `'POSTGRES_15'` | PostgreSQL 15. Do not change — Paperless-ngx requires PostgreSQL. |
| `db_name` | 12 | `'paperless'` | PostgreSQL database name. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | 12 | `'paperless'` | PostgreSQL application user. Password auto-generated and stored in Secret Manager. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | 12 | `32` | Auto-generated password length. Range: 16–64. |
| `enable_auto_password_rotation` | 12 | `false` | Automated zero-downtime password rotation. |
| `rotation_propagation_delay_sec` | 12 | `90` | Seconds to wait after rotation before restarting the service. |

### C. Storage (GCS Fuse)

**GCS Fuse is the primary persistent storage mechanism.** Unlike Ghost (which relies on NFS for content), Paperless-ngx stores all processed documents, thumbnails, and originals in a GCS FUSE-mounted bucket at `/usr/src/paperless/media`. This design makes Paperless-ngx well-suited for Cloud Run — documents survive instance recycling and scale-to-zero because they are in GCS, not on local disk.

**Default GCS Fuse volume:** `Paperless Common` auto-provisions a `paperless-media` GCS bucket and mounts it at `/usr/src/paperless/media` with `implicit-dirs`, `stat-cache-ttl=60s`, and `type-cache-ttl=60s` options. GCS Fuse requires `execution_environment = 'gen2'`.

**NFS is also enabled by default** (`enable_nfs = true`). The NFS server IP is used as the Redis host when no `redis_host` is explicitly configured. NFS also provides a local-filesystem fallback for the consumption directory when needed. Requires `execution_environment = 'gen2'`.

| Variable | Group | Default | Description |
|---|---|---|---|
| `gcs_volumes` | 11 | `[]` | GCS buckets to mount via GCS Fuse. `Paperless Common` auto-mounts the `paperless-media` bucket at `/usr/src/paperless/media`. Requires `gen2`. Your own entries are added to it. |
| `create_cloud_storage` | 11 | `true` | Set `false` to skip additional GCS bucket creation. |
| `storage_buckets` | 11 | `[]` | Additional GCS buckets beyond the auto-provisioned media bucket. |
| `enable_nfs` | 11 | `true` | Provisions NFS server. Used as the Redis host when `redis_host` is blank. Requires `gen2`. |
| `nfs_mount_path` | 11 | `'/mnt/nfs'` | Container path for the NFS mount. |
| `nfs_instance_name` | 11 | `""` | Name of an existing NFS GCE VM. Leave empty to auto-discover or provision inline. |
| `nfs_instance_base_name` | 11 | `'app-nfs'` | Base name for an inline NFS GCE VM. Deployment ID is appended. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |
| `manage_storage_kms_iam` | 11 | `false` | Creates a CMEK KMS keyring and enables CMEK on all storage buckets. |
| `enable_artifact_registry_cmek` | 11 | `false` | Creates an Artifact Registry KMS key for at-rest image encryption. |

### D. Networking

| Variable | Group | Default | Description |
|---|---|---|---|
| `ingress_settings` | 5 | `'all'` | `'all'` — public internet; `'internal'` — VPC only; `'internal-and-cloud-load-balancing'` — forces traffic through the HTTPS Load Balancer. |
| `vpc_egress_setting` | 5 | `'PRIVATE_RANGES_ONLY'` | `'PRIVATE_RANGES_ONLY'` routes only RFC 1918 traffic via VPC. `'ALL_TRAFFIC'` routes all egress via VPC. |

### E. Initialization & Bootstrap

A `db-init` Cloud Run Job is automatically provisioned by `Paperless Common`. It uses a PostgreSQL client image and executes `Paperless_Common/scripts/db-init.sh`, which performs the following idempotent operations:

1. Connects to Cloud SQL PostgreSQL via the Auth Proxy Unix socket.
2. Creates the `paperless` database user with the password from Secret Manager.
3. Creates the `paperless` database if it does not exist.
4. Grants the application user full privileges on the database.

Jobs you add run alongside the built-in ones; a job with the same name replaces the built-in one. 

Additional recurring cron jobs and additional sidecar Cloud Run services (e.g., Gotenberg for office document conversion, Tika for content extraction) can be configured via `cron_jobs` and `additional_services`:

| Variable | Group | Default | Description |
|---|---|---|---|
| `initialization_jobs` | 13 | `[]` | One-shot Cloud Run Jobs. `Paperless Common` supplies the default `db-init` job. |
| `cron_jobs` | 13 | `[]` | Recurring jobs triggered by Cloud Scheduler. |
| `additional_services` | 13 | `[]` | Additional Cloud Run services deployed alongside Paperless-ngx. Use to add Gotenberg or Tika. |

---

## 4. Advanced Security

### A. Cloud Armor WAF

When `enable_cloud_armor = true`, a Global HTTPS Load Balancer with a Cloud Armor WAF policy (OWASP Top 10, adaptive DDoS, 500 req/min rate limiting) is provisioned in front of Cloud Run. Document management systems containing sensitive files are strong candidates for WAF protection.

| Variable | Group | Default | Description |
|---|---|---|---|
| `enable_cloud_armor` | 10 | `false` | Provisions Global HTTPS LB + Cloud Armor WAF. Required for custom domains, CDN, and DDoS protection. |
| `admin_ip_ranges` | 10 | `[]` | CIDR ranges exempted from WAF rules (e.g., office VPN). |

### B. Identity-Aware Proxy (IAP)

When `enable_iap = true`, Cloud Run's native IAP integration is enabled directly on the service. Google identity authentication is required before requests reach Paperless-ngx. Recommended for internal document archives where access should be restricted to authenticated organisational users.

| Variable | Group | Default | Description |
|---|---|---|---|
| `enable_iap` | 5 | `false` | Enables IAP natively on the Cloud Run service. |
| `iap_authorized_users` | 5 | `[]` | Users/service accounts granted access. Format: `'user:email'` or `'serviceAccount:sa@...'`. |
| `iap_authorized_groups` | 5 | `[]` | Google Groups granted access. Format: `'group:name@example.com'`. |

> The people you allow get into this app only. When you update from release 11 or older, update all Cloud Run apps with IAP
> in the project together, or people can be shut out of the others for a while. More in [App_CloudRun](./App_CloudRun.md#group-15--identity-aware-proxy).

### C. Binary Authorization

With `enable_binary_authorization = true` the image is signed and Cloud Run checks images against the project's policy. With the default policy (`ALWAYS_ALLOW`) this blocks nothing.

| Variable | Group | Default | Description |
|---|---|---|---|
| `enable_binary_authorization` | 8 | `false` | Signs the container image and lets Cloud Run check images against the project's Binary Authorization policy. This blocks nothing by itself: the default policy (`ALWAYS_ALLOW`) lets every image run. Images are refused only when the policy requires attestations. The policy belongs to the whole project and is set in `Services_GCP` (`binauthz_evaluation_mode`). |

### D. VPC Service Controls

When `enable_vpc_sc = true`, all GCP API calls from this module are bound within an existing VPC-SC perimeter.

| Variable | Group | Default | Description |
|---|---|---|---|
| `enable_vpc_sc` | 22 | `false` | Registers module API calls within the project's VPC-SC perimeter. A perimeter must already exist before enabling. |

### E. Secret Manager Integration

Paperless-ngx application secrets are stored in Secret Manager and injected natively by Cloud Run at revision start — plaintext is never written to Terraform state.

`Paperless Common` auto-generates `PAPERLESS_ADMIN_PASSWORD` and `PAPERLESS_SECRET_KEY`. User-defined secrets can be added via `secret_environment_variables`.

| Variable | Group | Default | Description |
|---|---|---|---|
| `secret_environment_variables` | 6 | `{}` | Map of env var name → Secret Manager secret ID. Resolved at runtime. |
| `secret_rotation_period` | 6 | `'2592000s'` | Frequency at which Secret Manager emits rotation notifications. Default: 30 days. |
| `secret_propagation_delay` | 6 | `30` | Seconds to wait after secret creation before dependent resources proceed. |

---

## 5. Traffic & Ingress

### A. HTTPS Load Balancer

When `enable_cloud_armor = true`, a Global HTTPS Load Balancer backed by a Serverless NEG is provisioned. Traffic flows: Internet → Cloud Armor → Global HTTPS LB → Serverless NEG → Cloud Run.

Setting `ingress_settings = 'internal-and-cloud-load-balancing'` forces all Paperless-ngx traffic through the LB, preventing direct `*.run.app` URL access.

### B. Cloud CDN

When `enable_cdn = true` (requires `enable_cloud_armor = true`), Cloud CDN is attached to the HTTPS Load Balancer backend.

**Paperless-ngx consideration:** Paperless-ngx serves mostly authenticated, user-specific content (document lists, previews, download links). CDN caching is most beneficial for static assets (CSS, JS, thumbnails). Ensure authenticated document responses include `Cache-Control: private` headers before enabling CDN to prevent cross-user cache poisoning.

| Variable | Group | Default | Description |
|---|---|---|---|
| `enable_cdn` | 10 | `false` | Enables Cloud CDN on the HTTPS LB backend. Only effective when `enable_cloud_armor = true`. |
| `max_images_to_retain` | 10 | `7` | Maximum number of recent container images to keep in Artifact Registry. Set `0` to disable. |
| `delete_untagged_images` | 10 | `true` | Automatically deletes untagged images from Artifact Registry. |
| `image_retention_days` | 10 | `30` | Days after which images are eligible for deletion. |

### C. Custom Domains

| Variable | Group | Default | Description |
|---|---|---|---|
| `application_domains` | 10 | `[]` | Custom domain names for the HTTPS LB. Google-managed SSL certificates provisioned per domain. |

After the first apply, retrieve the LB IP from the Terraform output `load_balancer_ip` and create an `A` record. SSL certificate provisioning takes 10–30 minutes after DNS propagation.

---

## 6. CI/CD & Delivery

### A. Cloud Build Triggers

When `enable_cicd_trigger = true`, a Cloud Build GitHub connection and push trigger are provisioned. The trigger builds and deploys a custom Paperless-ngx image when code is pushed to the configured branch.

| Variable | Group | Default | Description |
|---|---|---|---|
| `enable_cicd_trigger` | 8 | `false` | Provisions a Cloud Build GitHub trigger. |
| `github_repository_url` | 8 | `""` | Full HTTPS URL of the GitHub repository. |
| `github_token` | 8 | `""` | GitHub PAT. Required on first apply. Sensitive. |
| `github_app_installation_id` | 8 | `""` | GitHub App installation ID (preferred for organisation repos). |
| `cicd_trigger_config` | 8 | `{ branch_pattern = "^main$" }` | Advanced trigger config: `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `substitutions`. |

### B. Cloud Deploy Pipeline

When `enable_cloud_deploy = true` (requires `enable_cicd_trigger = true`), the CI/CD pipeline is upgraded to a managed Cloud Deploy delivery pipeline with sequential promotion stages.

| Variable | Group | Default | Description |
|---|---|---|---|
| `enable_cloud_deploy` | 8 | `false` | Provisions a Cloud Deploy pipeline. Requires `enable_cicd_trigger = true`. Each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied. |
| `cloud_deploy_stages` | 8 | `[dev, staging, prod(approval)]` | Ordered promotion stages. Each: `name`, `target_name`, `service_name`, `require_approval`, `auto_promote`. |

---

## 7. Reliability & Scheduling

### A. Scaling & Concurrency

`min_instance_count = 1` and `max_instance_count = 1` are the defaults; both are variables. Paperless-ngx OCR tasks run asynchronously via Celery workers backed by Redis — the web UI remains responsive during heavy OCR jobs. One instance is the default: every container runs Paperless's task scheduler, mail fetcher and folder consumer, so with more than one the same mail or document can be taken in more than once. Raise `max_instance_count` only if you accept that.

> **Consumption pipeline note:** The background document consumption pipeline requires at least one running instance, which the default provides. Setting `min_instance_count = 0` means uploaded documents will not be processed until the next request warms the instance.

### B. Traffic Splitting

| Variable | Group | Default | Description |
|---|---|---|---|
| `traffic_split` | 4 | `[]` | Percentage-based traffic allocation across named revisions. All entries must sum to 100. Empty sends 100% to the latest revision. |

### C. Health Probes & Uptime Monitoring

Both startup and liveness probes target `/` (Paperless-ngx's login page), which returns `HTTP 200` when the application is fully initialised. Paperless-ngx performs database migrations and starts Celery workers on first boot — the startup probe allows 60 seconds of initial delay with 60 failure thresholds before giving up.

| Variable | Group | Default | Description |
|---|---|---|---|
| `startup_probe` | 14 | `{ enabled=true, type="HTTP", path="/", initial_delay_seconds=60, timeout_seconds=10, period_seconds=10, failure_threshold=60 }` | Startup probe. 60 × 10s = 600s total allowance for first boot. |
| `liveness_probe` | 14 | `{ enabled=true, type="HTTP", path="/", initial_delay_seconds=60, timeout_seconds=10, period_seconds=30, failure_threshold=3 }` | Liveness probe. Container is restarted after 3 consecutive failures. |
| `uptime_check_config` | 14 | `{ enabled=false, path="/" }` | Optional Cloud Monitoring uptime check. Alerts notify `support_users` if unreachable. |
| `alert_policies` | 14 | `[]` | Cloud Monitoring metric alert policies. |

### D. Auto Password Rotation

When `enable_auto_password_rotation = true`, a zero-downtime password rotation pipeline is provisioned:

1. Secret Manager emits a rotation notification at every `secret_rotation_period` interval.
2. Eventarc fires a Cloud Run rotation Job.
3. The job generates a new password, updates the Cloud SQL PostgreSQL user, and writes a new secret version.
4. After `rotation_propagation_delay_sec` seconds, the job restarts the Paperless-ngx service.

| Variable | Group | Default | Description |
|---|---|---|---|
| `enable_auto_password_rotation` | 12 | `false` | Enables automated password rotation. |
| `rotation_propagation_delay_sec` | 12 | `90` | Seconds to wait after writing the new secret before restarting. |

---

## 8. Integrations

### A. Redis (Required)

Redis is **required** and **enabled by default** (`enable_redis = true`). Paperless-ngx uses Redis as its Celery message broker — background OCR processing, document classification, consumption pipeline tasks, and asynchronous API calls all depend on Redis. Paperless-ngx will fail to start without a reachable Redis instance.

When `enable_redis = true` and `redis_host` is not provided, the module defaults to using the NFS server IP as the Redis host (a lightweight Redis instance co-located on the NFS GCE VM). For production deployments, point `redis_host` at a dedicated Google Cloud Memorystore for Redis instance.

| Variable | Group | Default | Description |
|---|---|---|---|
| `enable_redis` | 21 | `true` | **Required.** Redis for Celery task queue and result backend. |
| `redis_host` | 21 | `""` | Redis server hostname or IP. Defaults to NFS server IP when empty. Override with Memorystore for production. |
| `redis_port` | 21 | `'6379'` | Redis server TCP port (string). |
| `redis_auth` | 21 | `""` | Redis AUTH password. Leave empty if Redis does not require authentication. Sensitive. |

### B. Paperless-ngx Application Settings

Paperless-ngx exposes several application-level settings as first-class variables. These are injected as environment variables by `Paperless Common`.

| Variable | Group | Default | Description |
|---|---|---|---|
| `time_zone` | 15 | `'UTC'` | Timezone for document timestamps and scheduled tasks. Important for correct date parsing during OCR. Use a valid TZ identifier (e.g., `'Europe/London'`, `'America/New_York'`). |
| `ocr_language` | 15 | `'eng'` | Tesseract OCR language code. Combine multiple with `+` (e.g., `'eng+deu+fra'`). Language packs must be installed in the container image. |
| `admin_user` | 15 | `'admin'` | Username for the auto-created superuser on first startup. |
| `admin_email` | 15 | `'admin@example.com'` | Email for the auto-created superuser account. |

**OCR language codes:** Use ISO 639-2/T codes as used by Tesseract. Common values: `eng` (English), `deu` (German), `fra` (French), `spa` (Spanish), `ita` (Italian), `nld` (Dutch), `por` (Portuguese). The language pack must be present in the container — the default image includes a standard set; custom builds can add additional packs.

### C. Tika & Gotenberg (Optional)

Paperless-ngx optionally integrates with Tika (Apache) for content extraction from office documents and Gotenberg for document format conversion. These are disabled by default (`PAPERLESS_TIKA_ENABLED=false`).

To enable, add them as additional Cloud Run services via `additional_services` and set `PAPERLESS_TIKA_ENABLED=true` in `environment_variables`:

```hcl
additional_services = [
  {
    name         = "gotenberg"
    image        = "gotenberg/gotenberg:8"
    port         = 3000
    cpu_limit    = "1000m"
    memory_limit = "512Mi"
    ingress      = "INGRESS_TRAFFIC_ALL"
    output_env_var_name = "PAPERLESS_TIKA_GOTENBERG_ENDPOINT"
  },
  {
    name         = "tika"
    image        = "apache/tika:latest"
    port         = 9998
    cpu_limit    = "1000m"
    memory_limit = "512Mi"
    ingress      = "INGRESS_TRAFFIC_ALL"
    output_env_var_name = "PAPERLESS_TIKA_ENDPOINT"
  }
]

environment_variables = {
  PAPERLESS_TIKA_ENABLED = "true"
}
```

### D. Backup Import & Recovery

When `enable_backup_import = true`, a dedicated Cloud Run Job restores an existing database backup into the provisioned Cloud SQL PostgreSQL instance. This runs after the `db-init` job.

| Variable | Group | Default | Description |
|---|---|---|---|
| `backup_schedule` | 7 | `'0 2 * * *'` | Cron expression (UTC) for automated daily backups. |
| `backup_retention_days` | 7 | `7` | Days to retain backup files in GCS. |
| `enable_backup_import` | 7 | `false` | Triggers a one-time restore on apply. Set `false` after a successful import. |
| `backup_source` | 7 | `'gcs'` | `'gcs'` (the backups bucket) or `'gdrive'` (Google Drive). |
| `backup_uri` | 7 | `""` | Not used. The import reads `backup_file`: a file name in the backups bucket, or the file ID when `backup_source = "gdrive"`. |
| `backup_format` | 7 | `'sql'` | Backup format. Options: `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`. |

### E. Observability & Alerting

A Cloud Monitoring uptime check polls the Paperless-ngx endpoint from multiple global locations. Custom alert policies can monitor Cloud Run metrics (latency, error rate, instance count) and notify `support_users`.

| Variable | Group | Default | Description |
|---|---|---|---|
| `uptime_check_config` | 14 | `{ enabled=false, path="/" }` | Uptime check configuration. Disabled by default. |
| `alert_policies` | 14 | `[]` | Metric alert policies. Each: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`. |

---

## 9. Exploring with the GCP Console

After a successful deployment, the following GCP Console areas provide the most insight into a running Paperless-ngx instance.

**Cloud Run — Service Details**
Navigate to **Cloud Run → Services → paperless-\<deployment-id\>**. The **Revisions** tab shows all deployed revisions, their traffic percentage, and the container image tag. Click a revision to see its environment variables (redacted for secrets) and resource limits. The **Logs** tab streams combined stdout/stderr from the gunicorn server and the Celery worker.

**Cloud Run — Service URL**
The **URL** field on the service overview is the direct `*.run.app` address for Paperless-ngx. Open it in a browser to reach the login page. Log in with the `admin_user` username and the password retrieved from Secret Manager (see §11).

**Secret Manager**
Navigate to **Security → Secret Manager**. Filter by the `application_name` prefix. You will see:
- `secret-<resource_prefix>-paperless-admin-password` — the initial admin password.
- `secret-<resource_prefix>-paperless-key` — the Django application secret key.
- `secret-<database instance>-<service name>` (output `database_password_secret`) — the PostgreSQL application user password.

Click any secret and select **View secret value** (latest version) to retrieve the credential.

**Cloud SQL**
Navigate to **SQL → Instances**. The name of the instance is the output `database_instance_name`, normally a shared one such as `cloudsql-<resource_prefix>-postgres`. Click the instance, then:
- **Databases** tab: confirms the `paperless` database was created by `db-init`.
- **Users** tab: confirms the `paperless` user was created.
- **Connections** tab: shows active connections from the Cloud Run Auth Proxy sidecar.
- **Operations** tab: shows the history of all Cloud SQL operations, including database and user creation.

**Cloud Storage**
Navigate to **Cloud Storage → Buckets**. The `paperless-media-<deployment-id>` bucket holds all persistent document data: processed PDFs, originals, thumbnails, and OCR-extracted text. Browse the bucket to verify documents are being stored. The bucket uses `STANDARD` storage class with public access prevention enforced.

**Artifact Registry**
Navigate to **Artifact Registry → Repositories**. The `paperless` repository stores the custom Paperless-ngx container image. The **Images** tab shows tagged versions with timestamps and digest hashes.

**Cloud Monitoring — Uptime Checks**
Navigate to **Monitoring → Uptime checks**. The uptime check for the Paperless-ngx login page shows availability across global check locations and response times. Failures here alert `support_users` via email.

**Cloud Build**
Navigate to **Cloud Build → History**. Each deployment run appears here with build logs. The `db-init` Cloud Run Job execution is triggered as part of the apply pipeline.

---

## 10. Exploring with gcloud

The following commands are useful for inspecting and operating a Paperless-ngx Cloud Run deployment. Replace `PROJECT_ID`, `REGION`, `SERVICE_NAME` and `RESOURCE_PREFIX` with your values (see [App_CloudRun](App_CloudRun.md#finding-your-sites-names)).

```bash
# List all Cloud Run services in the project
gcloud run services list \
  --project=PROJECT_ID \
  --region=REGION \
  --format="table(name,status.url,status.latestReadyRevisionName,status.conditions[0].status)"

# Describe the Paperless-ngx service and show the current URL
gcloud run services describe SERVICE_NAME \
  --project=PROJECT_ID \
  --region=REGION \
  --format="value(status.url)"

# Stream live logs from the Paperless-ngx service (last 5 minutes)
gcloud logging read \
  'resource.type="cloud_run_revision" AND resource.labels.service_name="SERVICE_NAME"' \
  --project=PROJECT_ID \
  --freshness=5m \
  --format="table(timestamp,textPayload)" \
  --order=asc

# List all revisions of the Paperless-ngx service
gcloud run revisions list \
  --project=PROJECT_ID \
  --region=REGION \
  --service=SERVICE_NAME \
  --format="table(name,status.conditions[0].status,spec.containers[0].image,metadata.creationTimestamp)"

# Get the admin password from Secret Manager
gcloud secrets versions access latest \
  --secret="secret-RESOURCE_PREFIX-paperless-admin-password" \
  --project=PROJECT_ID

# Get the Django secret key from Secret Manager
gcloud secrets versions access latest \
  --secret="secret-RESOURCE_PREFIX-paperless-key" \
  --project=PROJECT_ID

# List all secrets created for this deployment
gcloud secrets list \
  --project=PROJECT_ID \
  --filter="name:paperless" \
  --format="table(name,replication.automatic,createTime)"

# Describe the Cloud SQL instance
gcloud sql instances describe APP_SQL_INSTANCE_NAME \
  --project=PROJECT_ID \
  --format="table(name,databaseVersion,settings.tier,ipAddresses[0].ipAddress,state)"

# List databases on the Cloud SQL instance
gcloud sql databases list \
  --instance=APP_SQL_INSTANCE_NAME \
  --project=PROJECT_ID

# List Cloud SQL users
gcloud sql users list \
  --instance=APP_SQL_INSTANCE_NAME \
  --project=PROJECT_ID

# List GCS buckets for the deployment (filter by name prefix)
gcloud storage buckets list \
  --project=PROJECT_ID \
  --filter="name:paperless" \
  --format="table(name,location,storageClass,timeCreated)"

# List objects in the paperless-media bucket (document store)
gcloud storage ls gs://gcs-SERVICE_NAME-media/

# List objects in the media/documents directory
gcloud storage ls gs://gcs-SERVICE_NAME-media/documents/

# Check Memorystore Redis instance (if using dedicated Redis)
gcloud redis instances list \
  --region=REGION \
  --project=PROJECT_ID \
  --format="table(name,host,port,state,memorySizeGb,authEnabled)"

# List Cloud Run Jobs (db-init and any custom jobs)
gcloud run jobs list \
  --project=PROJECT_ID \
  --region=REGION \
  --format="table(name,status.latestCreatedExecution.name,metadata.creationTimestamp)"

# Execute the db-init job manually (e.g., for re-initialisation)
gcloud run jobs execute SERVICE_NAME-db-init \
  --project=PROJECT_ID \
  --region=REGION

# Get the execution status of a Cloud Run Job
gcloud run jobs executions list \
  --job=SERVICE_NAME-db-init \
  --project=PROJECT_ID \
  --region=REGION \
  --format="table(name,completionStatus,startTime,completionTime)"

# Check Cloud Monitoring uptime check results
gcloud monitoring uptime list-configs \
  --project=PROJECT_ID \
  --format="table(displayName,httpCheck.path,period,timeout)"

# List Artifact Registry images for the paperless repository
gcloud artifacts docker images list REGION-docker.pkg.dev/PROJECT_ID/paperless \
  --project=PROJECT_ID \
  --format="table(package,version,tags,createTime)"

# Update the Cloud Run service's traffic to a specific revision (canary)
gcloud run services update-traffic SERVICE_NAME \
  --project=PROJECT_ID \
  --region=REGION \
  --to-revisions=SERVICE_NAME-REVISION=10,LATEST=90

# Send all traffic back to latest
gcloud run services update-traffic SERVICE_NAME \
  --project=PROJECT_ID \
  --region=REGION \
  --to-latest

# Check IAM bindings on the Cloud Run service
gcloud run services get-iam-policy SERVICE_NAME \
  --project=PROJECT_ID \
  --region=REGION
```

---

## 11. Platform-Managed Behaviours

The following behaviours are applied automatically by `Paperless CloudRun` regardless of variable values.

| Behaviour | Implementation | Detail |
|---|---|---|
| **PostgreSQL 15 required** | `database_type = "POSTGRES_15"` set by `Paperless Common` | Paperless-ngx requires PostgreSQL. MySQL and SQLite are not supported. |
| **Admin password auto-generated** | `PAPERLESS_ADMIN_PASSWORD` secret provisioned by `Paperless Common` | The initial admin password is stored in Secret Manager. Retrieve it via `gcloud secrets versions access latest --secret=paperless-admin-password-<id>`. |
| **Django secret key auto-generated** | `PAPERLESS_SECRET_KEY` secret provisioned by `Paperless Common` | Required for Django session signing. Regenerating this key invalidates all existing user sessions. |
| **GCS Fuse auto-mounted** | `paperless-media` bucket mounted at `/usr/src/paperless/media` | `Paperless Common` automatically provisions and mounts the media bucket. Requires `gen2`. |
| **Redis required** | `enable_redis = true` default | Paperless-ngx will not start without Redis. When `redis_host = ""`, the NFS server IP is used. |
| **min_instance_count = 1, cpu_always_allocated = true** | Default in `variables.tf` (one container always on, instance-based billing) | Keeps the consumption pipeline, OCR and scheduled tasks running on an idle site. Set **both** `min_instance_count = 0` and `cpu_always_allocated = false` to pay only while the site is used; that work then waits for the next visit. |
| **Image mirroring enabled** | `enable_image_mirroring = true` default | GHCR images are mirrored to Artifact Registry to avoid rate limits and to satisfy Binary Authorization requirements. |
| **Default db-init job** | Supplied by `Paperless Common` when `initialization_jobs = []` | PostgreSQL database and user are created automatically. Jobs you add run alongside the built-in ones; a job with the same name replaces the built-in one. |
| **Scripts directory** | `scripts_dir = abspath("${module.paperless_app.path}/scripts")` | Initialization scripts are sourced from `Paperless Common`, not from the deployment directory. |

---

## 12. Variable Reference

All user-configurable variables exposed by `Paperless CloudRun`, sorted by UI group.

| Variable | Group | Default | Description |
|---|---|---|---|
| `project_id` | 1 | — | GCP project ID. **Required.** |
| `region` | 1 | `'us-central1'` | GCP region for resource deployment. |
| `tenant_id` | 2 | `'demo'` | Short suffix appended to all resource names. |
| `support_users` | 2 | `[]` | Email addresses for monitoring alerts. |
| `resource_labels` | 2 | `{}` | Labels applied to all provisioned resources. |
| `application_name` | 3 | `'paperless'` | Base resource name. Do not change after initial deployment. |
| `display_name` | 3 | `'Paperless-ngx - Document Management System'` | Human-readable name for dashboards. |
| `description` | 3 | `'Paperless-ngx - open-source document management system...'` | Service description. |
| `application_version` | 3 | `'latest'` | Container image tag. Pin to a specific version for production. |
| `deploy_application` | 4 | `true` | Set `false` for infrastructure-only deployment. |
| `cpu_limit` | 4 | `'2000m'` | CPU per instance. 2 vCPU recommended for OCR. |
| `memory_limit` | 4 | `'2Gi'` | Memory per instance. |
| `cpu_always_allocated` | 4 | `true` | The container keeps its CPU between requests, so the document worker (OCR), mail check and scheduled tasks can work without a visitor. Set `false` together with `min_instance_count = 0` to pay only while the site is used; OCR, the mail check and scheduled tasks wait for the next visit. |
| `min_instance_count` | 4 | `1` | Minimum instances. One container runs, and is billed, around the clock, so the document worker (OCR), mail check and scheduled tasks keep working on an idle site. Set `0` with `cpu_always_allocated = false` to let the site sleep when idle: cheaper, but OCR, the mail check and scheduled tasks wait for the next visit. The always-on container costs about US$105 a month (2 CPUs, 2 GiB; list price, calculated). |
| `max_instance_count` | 4 | `1` | Maximum instances. Cost ceiling. Default 1: every container runs Paperless's task scheduler, mail fetcher and folder consumer, so with more than one the same mail or document can be taken in more than once. Raise it only if you accept that. |
| `container_port` | 4 | `8000` | Paperless-ngx gunicorn port. |
| `execution_environment` | 4 | `'gen2'` | Gen2 required for GCS Fuse. |
| `timeout_seconds` | 4 | `300` | Max request duration. Increase for large document OCR. |
| `enable_cloudsql_volume` | 4 | `true` | Connects via Cloud SQL Auth Proxy Unix socket. |
| `enable_image_mirroring` | 4 | `true` | Mirrors GHCR image to Artifact Registry. |
| `container_protocol` | 4 | `'http1'` | `'http1'` or `'h2c'`. |
| `traffic_split` | 4 | `[]` | Canary/blue-green traffic allocation. |
| `max_revisions_to_retain` | 4 | `7` | Maximum Cloud Run revisions to keep. |
| `cloudsql_volume_mount_path` | 4 | `'/cloudsql'` | Container path for Auth Proxy Unix socket. |
| `service_annotations` | 4 | `{}` | Advanced Cloud Run annotations. |
| `service_labels` | 4 | `{}` | Labels applied to the Cloud Run service. |
| `ingress_settings` | 5 | `'all'` | `'all'`, `'internal'`, or `'internal-and-cloud-load-balancing'`. |
| `vpc_egress_setting` | 5 | `'PRIVATE_RANGES_ONLY'` | `'PRIVATE_RANGES_ONLY'` or `'ALL_TRAFFIC'`. |
| `enable_iap` | 5 | `false` | Enables IAP natively on the Cloud Run service. |
| `iap_authorized_users` | 5 | `[]` | Users/SAs granted IAP access. |
| `iap_authorized_groups` | 5 | `[]` | Google Groups granted IAP access. |
| `environment_variables` | 6 | `{}` | Plain-text environment variables for Paperless-ngx configuration. |
| `secret_environment_variables` | 6 | `{}` | Secret Manager references. |
| `secret_propagation_delay` | 6 | `30` | Seconds to wait after secret creation. |
| `secret_rotation_period` | 6 | `'2592000s'` | Secret Manager rotation notification frequency. |
| `backup_schedule` | 7 | `'0 2 * * *'` | Cron expression (UTC) for automated backups. |
| `backup_retention_days` | 7 | `7` | Days to retain backup files in GCS. |
| `enable_backup_import` | 7 | `false` | Triggers a one-time restore on apply. |
| `backup_source` | 7 | `'gcs'` | `'gcs'` (the backups bucket) or `'gdrive'` (Google Drive). |
| `backup_uri` | 7 | `""` | Not used. The import reads `backup_file`: a file name in the backups bucket, or the file ID when `backup_source = "gdrive"`. |
| `backup_format` | 7 | `'sql'` | Backup format. Options: `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`. |
| `enable_cicd_trigger` | 8 | `false` | Provisions a Cloud Build GitHub trigger. |
| `github_repository_url` | 8 | `""` | Full HTTPS URL of the GitHub repository. |
| `github_token` | 8 | `""` | GitHub PAT. Required on first apply. Sensitive. |
| `github_app_installation_id` | 8 | `""` | GitHub App installation ID. |
| `cicd_trigger_config` | 8 | `{ branch_pattern = "^main$" }` | Advanced Cloud Build trigger config. |
| `enable_cloud_deploy` | 8 | `false` | Provisions a Cloud Deploy progressive delivery pipeline. |
| `cloud_deploy_stages` | 8 | `[dev, staging, prod(approval)]` | Ordered Cloud Deploy promotion stages. |
| `enable_binary_authorization` | 8 | `false` | Signs the container image and lets Cloud Run check images against the project's Binary Authorization policy. This blocks nothing by itself: the default policy (`ALWAYS_ALLOW`) lets every image run. Images are refused only when the policy requires attestations. The policy belongs to the whole project and is set in `Services_GCP` (`binauthz_evaluation_mode`). |
| `enable_custom_sql_scripts` | 9 | `false` | Runs SQL scripts from GCS after provisioning. |
| `custom_sql_scripts_bucket` | 9 | `""` | GCS bucket containing SQL scripts. |
| `custom_sql_scripts_path` | 9 | `""` | Path prefix within the bucket. |
| `custom_sql_scripts_use_root` | 9 | `false` | Run scripts as the root DB user. |
| `enable_cloud_armor` | 10 | `false` | Provisions Global HTTPS LB + Cloud Armor WAF. |
| `admin_ip_ranges` | 10 | `[]` | CIDR ranges exempted from WAF rules. |
| `application_domains` | 10 | `[]` | Custom domains with Google-managed SSL certificates. |
| `enable_cdn` | 10 | `false` | Enables Cloud CDN on the HTTPS LB backend. |
| `max_images_to_retain` | 10 | `7` | Maximum recent container images in Artifact Registry. |
| `delete_untagged_images` | 10 | `true` | Deletes untagged images from Artifact Registry. |
| `image_retention_days` | 10 | `30` | Days after which images are eligible for deletion. |
| `create_cloud_storage` | 11 | `true` | Set `false` to skip GCS bucket creation. |
| `storage_buckets` | 11 | `[]` | Additional GCS buckets to provision. |
| `enable_nfs` | 11 | `true` | Provisions NFS server. Used as Redis host when `redis_host` is blank. |
| `nfs_mount_path` | 11 | `'/mnt/nfs'` | Container path for NFS mount. |
| `nfs_instance_name` | 11 | `""` | Existing NFS GCE VM name. Leave empty to auto-discover. |
| `nfs_instance_base_name` | 11 | `'app-nfs'` | Base name for inline NFS VM. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |
| `gcs_volumes` | 11 | `[]` | GCS Fuse volume mounts. Your own entries are added to the default paperless-media mount at /usr/src/paperless/media. |
| `manage_storage_kms_iam` | 11 | `false` | Creates CMEK KMS key for storage buckets. |
| `enable_artifact_registry_cmek` | 11 | `false` | Creates Artifact Registry KMS key. |
| `database_type` | 12 | `'POSTGRES_15'` | PostgreSQL version. Do not change — Paperless-ngx requires PostgreSQL. |
| `db_name` | 12 | `'paperless'` | PostgreSQL database name. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | 12 | `'paperless'` | PostgreSQL application user. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | 12 | `32` | Auto-generated password length. Range: 16–64. |
| `enable_auto_password_rotation` | 12 | `false` | Automated zero-downtime password rotation. |
| `rotation_propagation_delay_sec` | 12 | `90` | Seconds to wait after rotation before restarting. |
| `initialization_jobs` | 13 | `[]` | One-shot Cloud Run Jobs. Empty: `Paperless Common` supplies default `db-init`. |
| `cron_jobs` | 13 | `[]` | Recurring scheduled Cloud Run Jobs. |
| `additional_services` | 13 | `[]` | Additional Cloud Run services (e.g., Gotenberg, Tika). |
| `startup_probe` | 14 | `{ path="/", initial_delay_seconds=60, failure_threshold=60, ... }` | Startup probe. Long failure threshold for first-boot migrations. |
| `liveness_probe` | 14 | `{ path="/", initial_delay_seconds=60, failure_threshold=3, ... }` | Liveness probe. |
| `uptime_check_config` | 14 | `{ enabled=false, path="/" }` | Optional Cloud Monitoring uptime check. |
| `alert_policies` | 14 | `[]` | Cloud Monitoring metric alert policies. |
| `time_zone` | 15 | `'UTC'` | Timezone for document timestamps. Important for OCR date parsing. |
| `ocr_language` | 15 | `'eng'` | Tesseract OCR language. Combine with `+` for multiple languages. |
| `admin_user` | 15 | `'admin'` | Initial admin account username. |
| `admin_email` | 15 | `'admin@example.com'` | Initial admin account email. |
| `enable_redis` | 21 | `true` | **Required.** Redis for Celery task queue. |
| `redis_host` | 21 | `""` | Redis hostname/IP. Defaults to NFS server IP when empty. |
| `redis_port` | 21 | `'6379'` | Redis TCP port (string). |
| `redis_auth` | 21 | `""` | Redis AUTH password. Sensitive. |
| `enable_vpc_sc` | 22 | `false` | Registers API calls within the project's VPC-SC perimeter. |
| `vpc_cidr_ranges` | 22 | `[]` | VPC subnet CIDR ranges for VPC-SC network access level. |
| `vpc_sc_dry_run` | 22 | `true` | Logs VPC-SC violations without blocking. Set `false` to enforce. |
| `organization_id` | 22 | `""` | GCP Organization ID for VPC-SC. Auto-discovered when empty. |
| `enable_audit_logging` | 22 | `false` | Enables detailed Cloud Audit Logs. |

---

## 13. Outputs

| Output | Description |
|---|---|
| `service_name` | Name of the Cloud Run service. |
| `service_url` | Public URL of the Cloud Run service. |
| `service_location` | GCP region where the Cloud Run service is deployed. |
| `project_id` | GCP project ID. |
| `deployment_id` | Deployment ID suffix used in resource names. |
| `database_instance_name` | Name of the Cloud SQL PostgreSQL instance. |
| `database_name` | Name of the application database. |
| `database_user` | Name of the application database user. |
| `database_password_secret` | Secret Manager secret name for the database password. |
| `storage_buckets` | Created GCS storage buckets. |
| `load_balancer_ip` | Static IP address of the load balancer. |
| `load_balancer_url` | HTTPS URL to access the application via the load balancer. |
| `container_image` | Container image used for the deployment. |
| `cicd_enabled` | Whether the CI/CD pipeline is enabled. |
| `github_repository_url` | GitHub repository URL connected for CI/CD. |
| `admin_password_secret` | Secret Manager secret with the generated first password of the administrator (user name: admin_user, default admin). |

---

## Configuration Pitfalls & Sensible Defaults

> Risk levels: **Critical** (data loss, full outage, security breach) — **High** (service unavailable or significant degradation) — **Medium** (degraded function or increased cost) — **Low** (minor impact).

| Variable | Sensible Default | Risk | Consequence of Incorrect Value |
|---|---|---|---|
| `project_id` | _(required)_ | **Critical** | No default — deployment fails immediately. |
| `database_type` | `"POSTGRES_15"` | **Critical** | Paperless-ngx requires PostgreSQL. Changing to MySQL or NONE will cause a startup failure — Paperless-ngx's ORM is configured for PostgreSQL exclusively. |
| `enable_redis` | `true` | **Critical** | Redis is mandatory. Without Redis, Paperless-ngx cannot start its Celery workers — the consumption pipeline, OCR processing, and document classification are all inoperable. Documents uploaded via the web UI will queue indefinitely. |
| `redis_host` | `""` (auto-resolves to NFS IP) | **High** | Relies on NFS server IP when blank. If `enable_nfs = false` and `redis_host` remains empty with `enable_redis = true`, Paperless-ngx will fail to connect to Redis at startup. |
| `enable_nfs` | `true` | **High** | The NFS server IP is used as the default Redis host. Disabling NFS without providing an explicit `redis_host` causes Redis connection failures at startup. |
| `execution_environment` | `'gen2'` | **Critical** | GCS Fuse requires Gen2. Switching to `'gen1'` while GCS volumes are mounted causes Cloud Run revisions to fail to start. The `paperless-media` GCS Fuse volume is always mounted. |
| `gcs_volumes` | `[]` (auto-mounts paperless-media) | **Critical** | The `paperless-media` bucket is the sole persistent storage for all Paperless-ngx documents. If the auto-mount is overridden incorrectly, documents are written to the ephemeral container filesystem and lost on the next revision deployment or instance restart. Your own entries are added to it. |
| `min_instance_count` | `1` (default) | **High** | With `0`, uploaded documents are not consumed while the instance is stopped, until the next request starts it. For unattended consumption directory workflows, this can result in hours of unprocessed documents. Use `0` only if that is acceptable. |
| `cpu_always_allocated` | `true` (default) | **High** | With `false`, request-based billing throttles CPU to near-zero between requests even with `min_instance_count >= 1`, so the document consumer + OCR worker effectively stall. Use `false` only together with `min_instance_count = 0`, to let the site sleep. |
| `db_name` | `"paperless"` | **Critical** | ment — changing this causes Terraform to recreate the database, destroying all document metadata, tags, correspondents, and settings. Physical document files in GCS survive but become unreferenced. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"paperless"` | **Critical** | ment — changing this recreates the Cloud SQL user and invalidates all stored credentials. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `application_version` | `"latest"` | **Medium** | Using `latest` means each Cloud Build run may pull a new Paperless-ngx version, which can include database migrations or breaking changes. Pin to a specific version (e.g., `"2.13.5"`) for production deployments. |
| `ocr_language` | `"eng"` | **Medium** | Set to match the primary language of scanned documents. Incorrect language codes result in poor OCR quality and failed full-text indexing. Multiple languages (`"eng+deu"`) increase OCR time. |
| `time_zone` | `"UTC"` | **Medium** | Incorrect timezone causes document date parsing errors during OCR — dates on scanned documents may be assigned to the wrong day. Set to match your organisation's timezone. |
| `memory_limit` | `"2Gi"` | **High** | OCR on multi-page, high-DPI scans requires significant memory. Reducing below `1Gi` causes Python OOM errors during Tesseract processing. For heavy OCR workloads, `4Gi` is recommended. |
| `timeout_seconds` | `300` | **Medium** | OCR on large, multi-page PDFs can take longer than 300 seconds. Cloud Run will terminate requests exceeding `timeout_seconds`. Consider setting `600` or higher for archives containing large document batches. |
| `backup_retention_days` | `7` | **Medium** | Seven days is insufficient for a document archive. Loss of more than 7 days of database changes means losing all document metadata (tags, correspondents, custom fields, notes) added during that period. Increase to 30+ days for production. |
| `enable_cloud_armor` | `false` | **Medium** | Without Cloud Armor, the Paperless-ngx login page is exposed directly to the internet. Document management systems often contain sensitive financial and personal documents. WAF protection is strongly recommended for any internet-accessible deployment. |
| `enable_iap` | `false` | **Medium** | IAP adds Google identity-based authentication in front of Paperless-ngx. For internal document archives, IAP prevents brute-force attacks against the Paperless-ngx login page entirely. |
| `startup_probe` failure_threshold | `60` | **High** | Paperless-ngx applies database migrations on startup. 60 × 10s = 600 seconds total startup tolerance. Reducing `failure_threshold` below 30 causes Cloud Run to kill the container before migrations complete on first deploy, creating a restart loop. |

## Destroying Resources

### Known Deletion Issue: Serverless IPv4 Address Release

When destroying a Cloud Run deployment, you may encounter an error similar to:

```
Error: Error waiting for Subnetwork to be deleted: The following serverless IPv4 address(es) on subnet ... are still in use.
```

**Cause:** GCP holds serverless IPv4 addresses on the VPC subnet asynchronously after a Cloud Run service is deleted. These addresses are released by GCP approximately **20–30 minutes** after the Cloud Run service is removed.

**Resolution:** Wait 20–30 minutes after the initial destroy attempt, then re-run the destroy command:

```bash
tofu destroy
```

The second run will succeed once GCP has released the reserved addresses.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Paperless-ngx on Cloud Run](../labs/Paperless_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Paperless-ngx GKE Module — Configuration Guide](Paperless_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [Paperless-ngx Common Shared Configuration Module](Paperless_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [Odoo on Cloud Run](Odoo_CloudRun.md), [Metabase on Google Cloud Run](Metabase_CloudRun.md), [OnlyOffice on Google Cloud Run](OnlyOffice_CloudRun.md), [Passbolt on Google Cloud Run](Passbolt_CloudRun.md) in the **Integrated ERP Platform** solution.
