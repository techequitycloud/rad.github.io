---
title: "Invoice Ninja on Google Cloud Run"
description: "Configuration reference for deploying Invoice Ninja on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Invoice Ninja on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/InvoiceNinja_CloudRun.png" alt="Invoice Ninja on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

This document provides a comprehensive reference for the `modules/InvoiceNinja_CloudRun` module. It covers architecture, IAM, configuration variables, Invoice Ninja-specific behaviours, and operational patterns for deploying Invoice Ninja on Google Cloud Run (v2).

> **Recurring invoices and reminders also go out when nobody uses the site.** Cloud Run gives the container
> CPU only while it answers a request, and stops it when nobody visits. Invoice Ninja's own scheduler runs
> inside the container and stands still in between. A Cloud Scheduler job (`<service>-webcron`) therefore calls
> Invoice Ninja's `/webcron` address every minute, with a generated key. The call wakes the site and runs the
> work that is due: recurring invoices, reminders, automatic payments and overdue notices. You set how often
> with `scheduler_schedule`; empty switches it off, and this work then waits until somebody opens the site.
> Cloud Scheduler must be able to reach the site (`ingress_settings = 'all'`, the default).
> The call stays open until the work it started is done, 55 seconds at most. Measured on 28 December 2026: usually
> 0.04 seconds, 3 seconds at most in a quiet half hour, 15 seconds with three invoices due. On an idle site this is
> about 38 seconds of billed time an hour, roughly US$1.50 a month (estimate, not taken from a bill).

> **An existing site gets this timed job at its next update, without you choosing it.** It costs about US$1.50 a month on an idle site
> (list price, calculated). There are two ways to switch it off, before the update or later: set
> `scheduler_schedule` to empty, which removes the job, or to `0 0 29 2 *`, which lets it run only on 29 February.
>
> **Before you update an older site: overdue work goes out to your customers.** Invoice Ninja does not skip what it
> missed while nobody used the site (read in its code, 5.14.1).
> - *Recurring invoices:* one invoice for each missed date, one an hour, each with the day it is made as its date.
>   If "stop on unpaid" is on, it makes none while an earlier one is unpaid, and it does not make up for all dates.
> - *Automatic payments:* every due invoice with automatic payment and a saved payment method is charged at the next
>   daily run. An invoice made late can be charged at once.
> - *Reminders:* a missed reminder is sent if it was due within the last month, one a day for each invoice, with the
>   late fee if you set one.
>
> So set `scheduler_schedule = ""` for the update. If the form does not accept an empty value (not tested), use
> `0 0 29 2 *`: it next runs on 29 February 2028. Then look at these three places, and stop or change what should
> not go out:
> 1. *Recurring Invoices*: active ones with a next send date in the past.
> 2. *Invoices*: unpaid ones with automatic payment on, for clients with a saved payment method.
> 3. *Settings, Templates & Reminders*: which reminders are on, and their late fees.
>
> Only then set `scheduler_schedule` back to `* * * * *`. Do not keep the site open longer than needed before that:
> while it is in use, the work can start too.

---

## What Invoice Ninja costs on RAD, and how that compares

**Invoice Ninja on RAD's Cloud Run module costs about US$99 a month in your own project, plus a 110-credit (US$11) module fee once per deployment, with no per-user licence.** If you only need it seasonally, see "Pause it for free" below to stop paying without losing your invoices. Invoice Ninja also ships as a GKE module, which costs more here (about US$143/month) because of the cluster's own management fee — Cloud Run is the lower-cost choice unless you already run GKE Autopilot for other apps.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 110 credits (US$11.00) | 99 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$98.82 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **67 credits a day**, about 2,010 a month (about US$201 at the top-up price) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, less on a plan. In a project RAD manages, the
database, file server and network are shared by every application in the project, so a second
application does not add a second database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| Cloud Run, 2x vCPU / 2 GiB (scaleToZero) | US$28.37 |
| Cloud SQL for MySQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| NFS/cache file server (small VM) | US$13.43 |
| Cloud NAT and networking | US$5.00 |
| Cloud Storage (add-ons, backups) | US$1.00 |
| **Total** | **about US$98.82** |

### How it compares

- Invoice Ninja's own hosted plans are **Ninja Pro at $14/month** and **Enterprise from $18/month**
  for 1–2 account users, rising with team size — $94/month at 11–20 users and up to $300/month at
  51–100 users ([invoiceninja.com/pricing-plans](https://invoiceninja.com/pricing-plans/),
  8 October 2026).
- RAD's own-project running cost here (about $99/month) is a flat infrastructure cost that does not
  move as you add client-facing staff, so it costs more than Ninja Pro for a single user but undercuts
  Enterprise as soon as a handful of people need accounts.
- A bare VPS (Hetzner CPX22 or DigitalOcean 2 vCPU/4 GB, about $24/month) is cheaper in cash, but then
  you run MySQL, backups, security patches and PDF-rendering dependencies yourself — on a system that
  holds client payment and billing records, where that trade-off is a real one.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Invoice Ninja runs in a project RAD manages for you and you expect to come back to it — a break
between courses, a seasonal lull, or simply not knowing yet whether you'll need it next
month — this is the better option, and it costs almost nothing.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

Deleting a RAD-managed project unlinks its billing first, then asks Google to delete the
project outright: Google's own 30-day recoverable soft delete. Unlike deleting Invoice Ninja as a
single module, this does not tear down the Cloud Run/GKE service, Cloud SQL database, NFS file server and networking one by one — the whole project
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
delete the project, even though the project itself is recoverable for 30 days. Invoice Ninja's own nightly export of the database and uploaded documents is kept in that bucket; copy it out first if you want a restorable snapshot beyond the project's own 30 days.

### Pay only while you use it, the other way: delete and redeploy

In your own project, or once the 30-day window above has passed, the fallback is to delete
Invoice Ninja outright and redeploy it later.

- **What a redeploy costs:** the module fee again (builds are included) — the module fee shown above.
- **When it's worth it:** deleting saves money only once Invoice Ninja would otherwise sit unused
  for about 3 days or more in your own project (about 3 days or more in a RAD-managed one). The database and NFS file server are most of the running cost here, so deleting Invoice Ninja alone saves the whole bill above unless something else in the project shares them.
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

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; RAD fees and the daily-credit estimate from [radmodules.dev/pricing](https://radmodules.dev/pricing); [Google Cloud: delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanism; [Invoice Ninja pricing](https://invoiceninja.com/pricing-plans/) for the hosted Ninja Pro/Enterprise comparison. Prices change; check each source before relying on a figure.

---

## 1. Module Overview

Invoice Ninja is a professional open-source invoicing and billing platform used by freelancers and small businesses. It provides quotes, invoices, receipts, client payments, recurring billing, expense tracking, time tracking, project management, and a self-service client portal. `InvoiceNinja CloudRun` is a **wrapper module** built on top of `App CloudRun`. It uses `App CloudRun` for all GCP infrastructure provisioning and injects Invoice Ninja-specific application configuration, database initialisation, and storage configuration via `InvoiceNinja Common`.

**Key Capabilities:**
*   **Compute**: Cloud Run v2 (Gen2), Laravel PHP + nginx container, 2 vCPU / 2 Gi by default. `min_instance_count = 0` by default (scale-to-zero, same as the `App_CloudRun` foundation default) — override to `1` to keep an instance warm and avoid cold-start latency on invoice processing.
*   **Data Persistence**: Cloud SQL **MySQL 8.0** (not PostgreSQL). GCS volumes via GCS Fuse for shared invoice PDFs, client logos, and uploaded documents. NFS optionally enabled for shared persistent storage.
*   **PDF Generation**: Invoice Ninja bundles snappdf (headless Chromium) at `/usr/bin/chromium`. PDF generation is CPU and memory intensive — 2 vCPU / 2 Gi is the recommended minimum.
*   **Security**: Inherits Cloud Armor WAF, IAP, Binary Authorization, and VPC Service Controls from `App CloudRun`. The `APP_KEY` secret is auto-generated by `InvoiceNinja Common` and stored in Secret Manager.
*   **Queue & Cache**: Redis **enabled by default** (`enable_redis = true`) — Invoice Ninja uses Redis for `QUEUE_CONNECTION`, `CACHE_DRIVER`, and `SESSION_DRIVER`. Background PDF generation and email queuing require Redis in production.
*   **CI/CD**: Prebuilt `invoiceninja/invoiceninja:5.14.1-1` image deployed by default (`container_image_source = 'prebuilt'`). Cloud Build custom image pipeline available.
*   **Reliability**: Health probes target `/` with a generous 90-second initial delay and 30-retry failure threshold to accommodate Invoice Ninja's PHP initialisation and first-boot database migrations.

**Project & Application Identity**

| Variable | Group | Type | Default | Description |
|---|---|---|---|---|
| `project_id` | 1 | `string` | — | GCP project ID. **Required.** |
| `tenant_id` | 2 | `string` | `'demo'` | Short suffix appended to all resource names. |
| `support_users` | 2 | `list(string)` | `[]` | Email recipients for monitoring alerts. |
| `resource_labels` | 2 | `map(string)` | `{}` | Labels applied to all provisioned resources. |
| `application_name` | 3 | `string` | `'invoiceninja'` | Base resource name. Do not change after initial deployment. |
| `application_display_name` | 3 | `string` | `'Invoice Ninja'` | Human-readable name shown in the GCP Console. |
| `application_description` | 3 | `string` | `'Invoice Ninja - Open-source invoicing platform'`. Not shown in the form: this setting has no effect; it is not shown anywhere. | Cloud Run service description. |
| `application_version` | 3 | `string` | `"latest"` | Release to install. `latest`, and the older saved value `5`, install the tested release 5.14.1-1. You can also enter an exact 5.x release. |

**Wrapper architecture:** `InvoiceNinja CloudRun` calls `InvoiceNinja Common` to build an `application_config` object containing Invoice Ninja-specific environment variables, probe configuration, and the `db-init` and `artisan-migrate` job definitions. The module injects `DB_CONNECTION=mysql` and the snappdf PDF generator configuration automatically. `module_storage_buckets` carries the GCS storage bucket provisioned by `InvoiceNinja Common`. `scripts_dir` is resolved to `abspath("${module.invoiceninja_app.path}/scripts")` at apply time.

**MySQL note:** Invoice Ninja requires **MySQL 8.0**, not PostgreSQL. `database_type = "MYSQL_8_0"` is the default and should not be changed.

---

## 2. IAM & Access Control

`InvoiceNinja_CloudRun` delegates all IAM provisioning to `App_CloudRun`. The Cloud Run SA, Cloud Build SA, IAP service agent, and password rotation role sets are identical to those in App_CloudRun.

**Application secret:** `InvoiceNinja Common` auto-generates the `APP_KEY` secret (Laravel application encryption key — a base64-encoded 32-byte random value, stored as `base64:<value>`) in Secret Manager and exposes it both via its own `secret_ids` output and embedded in `config.secret_environment_variables`. The `InvoiceNinja_CloudRun` variant, however, does not consume either of those directly for the service container — it computes the same secret ID itself (`secret-<resource_prefix>-<app>-app-key`) into its own `module_secret_env_vars` local, specifically to avoid a Terraform "known after apply" dependency cycle that would otherwise occur when the secret is replaced. The net effect is the same: `APP_KEY` reaches the container only as a Secret Manager reference, never as a plaintext environment variable.

**Database initialisation identity:** The `db-init` and `artisan-migrate` Cloud Run Jobs run under the Cloud Run SA. They connect to Cloud SQL MySQL via the Auth Proxy Unix socket (since `enable_cloudsql_volume = true` by default), using `DB_HOST` (the socket path under `/cloudsql`), `DB_USER`, and `ROOT_PASSWORD` (from Secret Manager).

**120-second IAM propagation delay:** Inherited from `App CloudRun` — the Invoice Ninja service is not deployed until the delay completes, preventing secret-read failures on the first revision start.

---

## 3. Core Service Configuration

### A. Compute (Cloud Run)

Invoice Ninja is a Laravel PHP application with bundled Chromium for PDF generation. Both components impose significant resource requirements. `InvoiceNinja CloudRun` exposes `cpu_limit` and `memory_limit` as dedicated top-level variables.

**Scale-to-zero is enabled by default** (`min_instance_count = 0`, matching the `App_CloudRun` foundation default). Invoice Ninja's cold start involves PHP-FPM initialisation, Laravel bootstrap, and optional database migration — this can take 20–40 seconds. Set `min_instance_count = 1` to keep an instance warm and avoid this cold-start latency in production.

**Startup CPU Boost** is always enabled (hardcoded in `App CloudRun`).

**Container image:** `container_image_source` defaults to `'prebuilt'`, deploying the official `invoiceninja/invoiceninja:5.14.1-1` image directly. Set to `'custom'` to build a modified image using Cloud Build with a custom Dockerfile from `InvoiceNinja_Common`.

| Variable | Group | Default | Description |
|---|---|---|---|
| `deploy_application` | 4 | `true` | Set `false` for infrastructure-only deployment (SQL, storage, secrets). |
| `container_image_source` | 4 | `'prebuilt'` | `'prebuilt'` deploys the official image. `'custom'` builds via Cloud Build. |
| `container_image` | 4 | `""` | Override image URI. Leave empty for the default Invoice Ninja image. |
| `min_instance_count` | 4 | `0` | Minimum running instances (scale-to-zero by default). Set `1` to avoid cold-start latency on invoice processing. |
| `max_instance_count` | 4 | `1` | Maximum running instances. Acts as a cost ceiling. Default 1: every container runs Invoice Ninja's scheduler, so with more than one recurring invoices and reminders can be handled more than once. |
| `cpu_limit` | 4 | `'2000m'` | CPU per instance. 2 vCPU minimum for PDF generation with Chromium. |
| `memory_limit` | 4 | `'2Gi'` | Memory per instance. 2 Gi minimum for Chromium; 4 Gi recommended for production. |
| `container_port` | 4 | `80` | Invoice Ninja listens on port 80 via nginx. |
| `execution_environment` | 4 | `'gen2'` | Gen2 required for NFS mounts and GCS Fuse. |
| `timeout_seconds` | 4 | `300` | Max request duration. Increase for PDF generation or report exports. |
| `enable_cloudsql_volume` | 4 | `true` | Mounts Cloud SQL Auth Proxy socket. |
| `cpu_always_allocated` | 4 | `false` | Request-based billing by default (cost-first, pairs with `min_instance_count=0`). The Laravel queue and scheduler inside the container stop when idle; the Cloud Scheduler job (`scheduler_schedule`, §3.E) wakes the site and runs the work that is due. Set `true` with `min_instance_count >= 1` for continuous operation. |
| `traffic_split` | 4 | `[]` | Percentage-based canary/blue-green traffic allocation. |
| `service_annotations` | 4 | `{}` | Advanced Cloud Run annotations. |
| `service_labels` | 4 | `{}` | Labels applied to the Cloud Run service. |

**Differences from `App CloudRun` defaults:**

| Variable | `App CloudRun` | `InvoiceNinja CloudRun` | Reason |
|---|---|---|---|
| `container_port` | `8080` | `80` | Invoice Ninja uses nginx on port 80. |
| `cpu_limit` | `'1000m'` | `'2000m'` | snappdf Chromium PDF generation requires ≥2 vCPU for reliable operation. |
| `memory_limit` | `'512Mi'` | `'2Gi'` | Chromium process requires 1–2 Gi on top of the PHP-FPM memory footprint. |
| `container_image_source` | `'custom'` | `'prebuilt'` | The official `invoiceninja/invoiceninja` image is production-ready without customisation. |
| `enable_image_mirroring` | `false` | `true` | Invoice Ninja mirrors its base image to Artifact Registry by default. |

### B. Database (Cloud SQL — MySQL 8.0)

Invoice Ninja requires **MySQL 8.0**. PostgreSQL, SQL Server, and other engines are unsupported and will cause Invoice Ninja to fail at startup with a database driver error.

**Unix socket connection:** `enable_cloudsql_volume` defaults to `true`. `App CloudRun` injects the Auth Proxy sidecar and sets `DB_HOST` to the socket path under `/cloudsql`. Invoice Ninja reads this via the standard `DB_*` environment variables.

| Variable | Group | Default | Description |
|---|---|---|---|
| `database_type` | 12 | `'MYSQL_8_0'` | Cloud SQL engine. **Must remain `MYSQL_8_0`** — Invoice Ninja does not support PostgreSQL. |
| `application_database_name` | 12 | `'invoiceninja'` | MySQL database name. **Do not change after initial deployment.** |
| `application_database_user` | 12 | `'invoiceninja'` | MySQL application user. Password auto-generated and stored in Secret Manager. |
| `database_password_length` | 12 | `32` | Auto-generated password length. Range: 16–64. |
| `enable_auto_password_rotation` | 12 | `false` | Automated zero-downtime password rotation. |
| `rotation_propagation_delay_sec` | 12 | `90` | Seconds to wait after rotation before restarting the service. |

### C. Storage (NFS & GCS)

**NFS is enabled by default** (`enable_nfs = true`). Invoice Ninja stores uploaded documents, client logos, invoice PDFs, and other assets on the NFS share so that all Cloud Run instances access a consistent filesystem. Requires `execution_environment = 'gen2'`.

**GCS storage bucket:** A `data` GCS bucket is provisioned by default via `storage_buckets`. GCS Fuse volumes can be configured separately to mount buckets directly into the container for document storage.

| Variable | Group | Default | Description |
|---|---|---|---|
| `enable_nfs` | 11 | `true` | Provisions NFS for shared document and file storage. Requires `gen2`. |
| `nfs_mount_path` | 11 | `'/mnt/nfs'` | Container path where the NFS share is mounted. |
| `create_cloud_storage` | 11 | `true` | Set `false` to skip GCS bucket creation. |
| `storage_buckets` | 11 | `[{ name_suffix = "data" }]` | GCS buckets to provision. |
| `gcs_volumes` | 11 | `[]` | GCS buckets to mount via GCS Fuse (requires `gen2`). Each entry: `name`, `bucket_name`, `mount_path`, `readonly`, `mount_options`. |
| `manage_storage_kms_iam` | 11 | `false` | Creates a CMEK KMS keyring/key and enables CMEK on all storage buckets. |
| `enable_artifact_registry_cmek` | 11 | `false` | Creates Artifact Registry KMS key for at-rest image encryption. |

### D. Networking

Cloud Run uses Direct VPC Egress to reach Cloud SQL's internal IP. Because `enable_cloudsql_volume = true` is the default, the Auth Proxy sidecar handles the Cloud SQL connection via Unix socket. Invoice Ninja needs outbound internet access for SMTP email delivery — ensure `vpc_egress_setting = 'PRIVATE_RANGES_ONLY'` to allow direct public egress.

| Variable | Group | Default | Description |
|---|---|---|---|
| `ingress_settings` | 5 | `'all'` | `'all'` — public internet; `'internal'` — VPC only; `'internal-and-cloud-load-balancing'` — forces traffic through the HTTPS Load Balancer. The Cloud Scheduler call for recurring invoices and reminders (`scheduler_schedule`) needs `'all'`. |
| `vpc_egress_setting` | 5 | `'PRIVATE_RANGES_ONLY'` | Routes only RFC 1918 traffic via VPC. `'ALL_TRAFFIC'` routes all egress via VPC. |

### E. Initialization & Bootstrap

Two Cloud Run Jobs are provisioned by `InvoiceNinja Common`:

**1. `db-init`** — Uses the `mysql:8.0-debian` image. Idempotent operations:
1. Connects to Cloud SQL MySQL via the Auth Proxy Unix socket.
2. Creates the `invoiceninja` database user with the password from Secret Manager.
3. Creates the `invoiceninja` database if it does not exist.
4. Grants the `invoiceninja` user full privileges on the database.

**2. `artisan-migrate`** — Uses the Invoice Ninja application image. Runs Laravel database migrations including initial schema creation and seed data (`artisan migrate` and `artisan db:seed`). Depends on `db-init` completing successfully. `execute_on_apply = true` so it runs on every deployment to apply schema changes from version upgrades.

**Timed work:** recurring invoices, reminders, automatic payments and overdue notices are started by a Cloud Scheduler job named `<service>-webcron`, not by a Cloud Run Job. It calls Invoice Ninja's `/webcron` address with a generated key from Secret Manager. Keep the default of every minute: Invoice Ninja only starts what is due in the current minute. The key is part of the address, so it appears in the request log; it can only start the schedule.

Additional recurring cron jobs can be defined via `cron_jobs`:

| Variable | Group | Default | Description |
|---|---|---|---|
| `initialization_jobs` | 13 | `[]` | One-shot Cloud Run Jobs. `InvoiceNinja Common` supplies the default `db-init` and `artisan-migrate` jobs. |
| `cron_jobs` | 13 | `[]` | Recurring jobs triggered by Cloud Scheduler. |
| `scheduler_schedule` | 13 | `'* * * * *'` | How often Cloud Scheduler calls `/webcron` (cron expression, UTC). The call wakes the site and runs the work that is due: recurring invoices, reminders, automatic payments and overdue notices. Keep every minute. Empty switches it off. Needs `ingress_settings = 'all'`. |

---

## 4. Advanced Security

### A. Cloud Armor WAF

When `enable_cloud_armor = true`, a Global HTTPS Load Balancer with a Cloud Armor WAF policy (OWASP Top 10, adaptive DDoS, 500 req/min rate limiting) is provisioned in front of Cloud Run.

| Variable | Group | Default | Description |
|---|---|---|---|
| `enable_cloud_armor` | 10 | `false` | Provisions Global HTTPS LB + Cloud Armor WAF. Required for custom domains, CDN, and DDoS protection. |
| `admin_ip_ranges` | 10 | `[]` | CIDR ranges exempted from WAF rules (e.g., office VPN, CI/CD egress IPs). |

### B. Identity-Aware Proxy (IAP)

When `enable_iap = true`, Cloud Run's native IAP integration is enabled directly on the service. Useful for restricting Invoice Ninja access to authenticated employees in internal billing workflows.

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

Invoice Ninja secrets are stored in Secret Manager and injected natively by Cloud Run at revision start — plaintext is never written to state.

**Auto-generated secrets:** `InvoiceNinja Common` generates the `APP_KEY` (Laravel encryption key) and injects it via `secret_environment_variables`. The `DB_PASSWORD` and `ROOT_PASSWORD` secrets are provisioned automatically by `App CloudRun`.

| Variable | Group | Default | Description |
|---|---|---|---|
| `secret_environment_variables` | 6 | `{}` | Map of env var name → Secret Manager secret ID. Resolved at runtime. (e.g., `{ MAIL_PASSWORD = "smtp-password-secret" }`) |
| `secret_rotation_period` | 6 | `'2592000s'` | Frequency at which Secret Manager emits rotation notifications. Default: 30 days. |
| `secret_propagation_delay` | 6 | `30` | Seconds to wait after secret creation before dependent resources proceed. |

---

## 5. Traffic & Ingress

### A. HTTPS Load Balancer

When `enable_cloud_armor = true`, a Global HTTPS Load Balancer backed by a Serverless NEG is provisioned. Traffic flows: Internet → Cloud Armor → Global HTTPS LB → Serverless NEG → Cloud Run.

Setting `ingress_settings = 'internal-and-cloud-load-balancing'` forces all Invoice Ninja traffic through the LB, preventing direct `*.run.app` URL access.

### B. Cloud CDN

When `enable_cdn = true` (requires `enable_cloud_armor = true`), Cloud CDN is attached to the HTTPS Load Balancer backend. Invoice Ninja serves a mix of static assets and dynamic invoice data. Cloud CDN is well-suited for Invoice Ninja's CSS, JS, and logo assets. Ensure invoice PDF and client portal responses include appropriate `Cache-Control` headers before enabling CDN for API paths.

| Variable | Group | Default | Description |
|---|---|---|---|
| `enable_cdn` | 10 | `false` | Enables Cloud CDN on the HTTPS LB backend. Only effective when `enable_cloud_armor = true`. |
| `max_images_to_retain` | 10 | `7` | Maximum recent container images to keep in Artifact Registry. |
| `delete_untagged_images` | 10 | `true` | Automatically deletes untagged (dangling) images from Artifact Registry. |
| `image_retention_days` | 10 | `30` | Days after which images are eligible for deletion. |

### C. Custom Domains

Custom domains are attached to the Global HTTPS Load Balancer via `application_domains`. Google-managed SSL certificates are provisioned automatically. DNS must point to the load balancer IP after apply.

| Variable | Group | Default | Description |
|---|---|---|---|
| `application_domains` | 10 | `[]` | Custom domain names for the HTTPS LB. Google-managed SSL certificates provisioned per domain. (e.g., `['invoices.example.com']`) |

---

## 6. CI/CD & Delivery

### A. Cloud Build Triggers

When `enable_cicd_trigger = true`, a Cloud Build GitHub connection and push trigger are provisioned. Since `container_image_source = 'prebuilt'` is the default, CI/CD triggers are most useful when switching to `'custom'` to build a modified Invoice Ninja image with company-specific theme files or plugins.

| Variable | Group | Default | Description |
|---|---|---|---|
| `enable_cicd_trigger` | 8 | `false` | Provisions a Cloud Build GitHub trigger. |
| `github_repository_url` | 8 | `""` | Full HTTPS URL of the GitHub repository. |
| `github_token` | 8 | `""` | GitHub PAT (`repo`, `admin:repo_hook` scopes). Required on first apply. Sensitive. |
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

`min_instance_count = 0` by default (scale-to-zero, matching the `App_CloudRun` foundation default) — set to `1` to keep an instance warm at all times. `max_instance_count = 1` by default: every container runs Invoice Ninja's scheduler, so with more than one, recurring invoices and reminders can be handled more than once. Both values are user-configurable; raise the maximum only if you accept that.

Recurring invoices and reminders do not need a warm instance: the Cloud Scheduler job wakes the site and runs the work that is due (`scheduler_schedule`, §3.E).

Sessions and queues are stored in Redis when `enable_redis = true`, so they are shared if you do run more than one instance. The scheduler is not: each instance runs its own.

### B. Traffic Splitting

Traffic splitting is supported via `traffic_split`. Invoice Ninja's Redis-backed sessions and queues are shared across instances, making canary deployments safe — existing client sessions persist regardless of which instance handles subsequent requests.

### C. Health Probes & Uptime Monitoring

Invoice Ninja does not expose a dedicated health endpoint. Both startup and liveness probes target `/` (the Invoice Ninja login or dashboard page), which returns `HTTP 200` when the application is fully initialised.

The table below lists `var.startup_probe`'s declared default — **but `startup_probe` is currently inert.** `InvoiceNinja_CloudRun/main.tf`'s `locals.invoiceninja_module` unconditionally merges a hardcoded override *after* `module.invoiceninja_app.config`, so whatever value is supplied for `var.startup_probe` is silently discarded at apply time. The probe actually deployed is:

```hcl
startup_probe = {
  enabled               = true
  type                  = "TCP"   # port-open check — Cloud Run health checks arrive over plain HTTP
  path                  = "/"     # ignored for a TCP probe
  initial_delay_seconds = 60
  timeout_seconds       = 10
  period_seconds        = 15
  failure_threshold     = 36
}
```

i.e. **TCP / 60s initial delay / 36 retries** (540 seconds of total tolerance), not the HTTP/90s/30-retry default shown in the Inputs table. Do not rely on changing `startup_probe` to alter the deployed probe type or timing — edit the hardcoded block in `main.tf` instead. `liveness_probe` is also hardcoded in the same merge, but to the identical values its variable declares (`HTTP` / `/` / 120s initial delay / 10s timeout / 30s period / 3 failures), so — unlike `startup_probe` — its documented default does match what is deployed.

| Variable | Group | Default | Description |
|---|---|---|---|
| `startup_probe` | 14 | `{ enabled=true, type="HTTP", path="/", initial_delay_seconds=90, timeout_seconds=10, period_seconds=15, failure_threshold=30 }` | **Inert** — `main.tf` unconditionally overrides this to a hardcoded `TCP` probe (`initial_delay_seconds=60`, `failure_threshold=36`) regardless of this variable's value. See above. |
| `liveness_probe` | 14 | `{ enabled=true, type="HTTP", path="/", initial_delay_seconds=120, timeout_seconds=10, period_seconds=30, failure_threshold=3 }` | Liveness probe. Container is restarted after `failure_threshold` consecutive failures. `main.tf` hardcodes this to the same values, so the declared default matches the deployed probe. |
| `uptime_check_config` | 14 | `{ enabled=false, path="/" }` | Cloud Monitoring uptime check (disabled by default). When enabled, alerts notify `support_users` if unreachable. |
| `alert_policies` | 14 | `[]` | Cloud Monitoring metric alert policies. |

### D. Auto Password Rotation

When `enable_auto_password_rotation = true`, a zero-downtime password rotation pipeline is provisioned:

1. Secret Manager emits a rotation notification at every `secret_rotation_period` interval.
2. Eventarc fires a Cloud Run rotation Job.
3. The job generates a new password, updates the Cloud SQL MySQL user, writes a new secret version.
4. After `rotation_propagation_delay_sec` seconds, the job restarts the Invoice Ninja service.

| Variable | Group | Default | Description |
|---|---|---|---|
| `enable_auto_password_rotation` | 12 | `false` | Enables automated password rotation. |
| `rotation_propagation_delay_sec` | 12 | `90` | Seconds to wait after writing the new secret before restarting the service. |

---

## 8. Integrations

### A. Redis Queue & Cache

Redis is **required for production Invoice Ninja deployments** (`enable_redis = true` by default). Invoice Ninja uses Redis for three critical functions:

- **`QUEUE_CONNECTION=redis`** — Background job processing including PDF generation, email delivery, and webhook dispatching. Without Redis, these operations block the HTTP request cycle causing timeouts.
- **`CACHE_DRIVER=redis`** — Application-level caching for settings, company data, and tax calculations.
- **`SESSION_DRIVER=redis`** — Session storage ensuring users remain logged in across multiple Cloud Run instances.

When `enable_redis = true` and `redis_host` is not provided, the module defaults to using the NFS server IP as the Redis host (a lightweight Redis instance co-located on the NFS GCE VM). For production deployments, point `redis_host` at a dedicated Google Cloud Memorystore for Redis instance.

| Variable | Group | Default | Description |
|---|---|---|---|
| `enable_redis` | 21 | `true` | Enables Redis. Required for background PDF generation and email queuing in production. |
| `redis_host` | 21 | `""` | Redis server hostname or IP. Leave blank to use the NFS server IP. |
| `redis_port` | 21 | `'6379'` | Redis server TCP port (string). |
| `redis_auth` | 21 | `""` | Redis AUTH password. Hidden in plans and logs, but a copy can be stored in the Terraform state. |

### B. SMTP & Email

Invoice Ninja sends transactional email for invoice delivery to clients, quote approvals, payment confirmations, and recurring invoice notifications. SMTP must be configured before going live.

**Invoice Ninja-specific variables** (Group 23):

| Variable | Group | Default | Description |
|---|---|---|---|
| `invoiceninja_admin_email` | 23 | `'admin@example.com'` | Administrator email address for login and system notifications. |
| `mail_from_name` | 23 | `'Invoice Ninja'` | Display name shown as the sender on outgoing emails. |
| `mail_from_address` | 23 | `'ninja@example.com'` | Sender email address. Should match your verified sending domain. |

SMTP credentials (host, port, user, password) are passed via `environment_variables` and `secret_environment_variables`:

```hcl
environment_variables = {
  MAIL_MAILER = "smtp"
  MAIL_HOST   = "smtp.mailgun.org"
  MAIL_PORT   = "587"
  MAIL_USERNAME = "postmaster@mg.example.com"
}

secret_environment_variables = {
  MAIL_PASSWORD = "invoiceninja-smtp-password"
}
```

### C. PDF Generation (snappdf / Chromium)

Invoice Ninja bundles snappdf with a headless Chromium executable at `/usr/bin/chromium`. The following environment variables are set automatically by `InvoiceNinja Common`:

- `PDF_GENERATOR=snappdf`
- `SNAPPDF_EXECUTABLE_PATH=/usr/bin/chromium`

**CPU and memory requirements for PDF generation:** Chromium spawns a separate process for each PDF render. Under concurrent load (multiple clients viewing invoices simultaneously), each PDF generation can consume up to 500 MB of RAM and 1 vCPU. The default 2 vCPU / 2 Gi allocation supports approximately 2–4 concurrent PDF renders. Increase `memory_limit` to `'4Gi'` for high-volume invoice environments.

### D. Backup Import & Recovery

When `enable_backup_import = true`, a dedicated Cloud Run Job restores an existing database backup into the provisioned Cloud SQL MySQL instance during apply.

| Variable | Group | Default | Description |
|---|---|---|---|
| `backup_schedule` | 7 | `'0 2 * * *'` | Cron expression (UTC) for automated daily backups. |
| `backup_retention_days` | 7 | `7` | Days to retain backup files in GCS. |
| `enable_backup_import` | 7 | `false` | Triggers a one-time restore on apply. Set `false` after a successful import. **Restores only into an empty database,** so restore into a new site. On a site with data the import stops, nothing is changed, and the update fails; the error in the job's log names the one-time permission that replaces the data on purpose. |
| `restore_data_keys` | `{}` | map of key name to value | Only at the first deployment of a site you restore into: the keys of the site that made the backup. See below. |
| `backup_source` | 7 | `'gcs'` | `'gcs'` (the backups bucket) or `'gdrive'` (Google Drive). |
| `backup_uri` | 7 | `""` | Not used. The import reads `backup_file` from the module's backups bucket. |
| `backup_format` | 7 | `'sql'` | Backup file format. Options: `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`. |

**Keys after a restore.** Part of what this application keeps is stored under a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `APP_KEY`: the credentials of payment gateways and the other encrypted fields saved in Invoice Ninja. It is not in a backup. Each backup notes a fingerprint of it, and a restore into a site with another key stops before it changes anything and says how to go on. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { APP_KEY = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_CloudRun guide, "Keys after a restore".

### E. Observability & Alerting

A Cloud Monitoring uptime check polls the Invoice Ninja endpoint from multiple global locations. Custom alert policies can monitor Cloud Run metrics (latency, error rate, instance count) and notify `support_users`.

| Variable | Group | Default | Description |
|---|---|---|---|
| `uptime_check_config` | 14 | `{ enabled=false, path="/" }` | Uptime check configuration. Disabled by default. |
| `alert_policies` | 14 | `[]` | Metric alert policies. |
| `support_users` | 2 | `[]` | Email addresses notified by uptime and alert policy triggers. |

---

## 9. Platform-Managed Behaviours

The following behaviours are applied automatically by `InvoiceNinja CloudRun` regardless of variable values.

| Behaviour | Implementation | Detail |
|---|---|---|
| **MySQL 8.0 required** | `database_type = "MYSQL_8_0"` default | Invoice Ninja's Laravel application exclusively targets MySQL. |
| **APP_KEY auto-generated** | `InvoiceNinja Common` generates and injects via `secret_environment_variables` | A base64-encoded 32-byte random Laravel encryption key is generated once and stored in Secret Manager. It is NOT regenerated on subsequent applies. |
| **Timed work on an idle site** | Cloud Scheduler job `<service>-webcron`, `scheduler_schedule = '* * * * *'` | Calls `/webcron` with a generated key. Runs recurring invoices, reminders, automatic payments and overdue notices also when nobody uses the site. Created only while `scheduler_schedule` is not empty. |
| **snappdf PDF generator** | `PDF_GENERATOR=snappdf` and `SNAPPDF_EXECUTABLE_PATH=/usr/bin/chromium` injected automatically | Chromium is bundled in the `invoiceninja/invoiceninja:5.14.1-1` container. |
| **TRUSTED_PROXIES** | Leave unset | Set at start: Google's load balancers, the address Cloud Run requests arrive from, and the site's own public address. Invoice Ninja then sees each visitor's own address and `https`. A value of your own is kept. With `*`, all visitors behind a load balancer count as one. |
| **DB_CONNECTION=mysql** | Injected automatically | Laravel database driver selection. |
| **Redis required for queues** | `enable_redis = true` default | Invoice Ninja background jobs (PDF generation, email) fail silently or time out without Redis. |
| **Default db-init + artisan-migrate jobs** | Supplied by `InvoiceNinja Common` when `initialization_jobs = []` | MySQL database, user, and schema are created automatically. `artisan-migrate` runs on every apply to handle version upgrades. |
| **NFS enabled by default** | `enable_nfs = true` default | Invoice Ninja stores document uploads, client logos, and generated PDFs in the container filesystem. Without NFS, these files are lost on each new revision. |
| **min_instance_count = 0** | Default (matches `App_CloudRun`) | Invoice Ninja scales to zero by default; set `min_instance_count = 1` to keep an instance warm and avoid cold-start latency on client invoice delivery. |

---

## 10. Exploring with the GCP Console

After deployment, navigate to these locations in the GCP Console to explore the Invoice Ninja infrastructure.

**Cloud Run Service**
- Navigate to **Cloud Run** → select the `invoiceninja-<deployment-id>` service.
- **Revisions tab**: shows all deployed revisions, traffic allocation, and container image digests. Each `artisan-migrate` run creates a new revision.
- **Logs tab**: stream application logs. Filter for `severity=ERROR` to find PHP exceptions and failed queue jobs. Look for `Laravel` log entries and Chromium crash messages.
- **Metrics tab**: view request count, request latency, container instance count, CPU utilisation, and memory utilisation. Watch memory usage during PDF generation — spikes above 1.8 Gi indicate headroom pressure.
- **YAML tab**: inspect the full Cloud Run service configuration including all environment variables (plaintext only — secrets show as references), volume mounts, and probe configuration.

**Cloud Run Jobs**
- Navigate to **Cloud Run** → **Jobs**. Look for:
  - `invoiceninja-<deployment-id>-db-init` — the MySQL database initialisation job.
  - `invoiceninja-<deployment-id>-artisan-migrate` — the Laravel migration job.
- Select a job and click **Executions** to see the history of each run, exit codes, and log output.
- Click an individual execution to stream its logs — look for Laravel's migration output confirming tables created or skipped.

**Cloud SQL**
- Navigate to **SQL** → select the Cloud SQL MySQL 8.0 instance (output `database_instance_name`, normally a shared one such as `cloudsql-<resource_prefix>-mysql`).
- **Overview**: shows CPU, memory, and storage usage. Invoice Ninja's query pattern is read-heavy (report generation) — monitor read IOPS.
- **Connections tab**: confirms active connections from the Cloud Run Auth Proxy. Each Cloud Run instance maintains a pool of connections via the sidecar.
- **Databases**: verify the `invoiceninja` database exists and was created by the `db-init` job.
- **Users**: verify the `invoiceninja` user exists with appropriate privileges.
- **Backups**: view automated backup snapshots and their retention status.

**Secret Manager**
- Navigate to **Security** → **Secret Manager**.
- Find the following secrets (prefix varies by deployment):
  - `secret-<database instance>-<service name>` — the Invoice Ninja MySQL user password.
  - `secret-<database instance>-root-password` — the MySQL root password used by `db-init`.
  - `secret-<resource_prefix>-invoiceninja-app-key` — the Laravel `APP_KEY` encryption key.
  - a secret ending in `-webcron-secret`: the key of the `/webcron` address (`WEBCRON_SECRET`), used by the Cloud Scheduler job. It exists only while `scheduler_schedule` is not empty.
- Click any secret to view versions, access history, and rotation configuration.
- **Versions tab**: confirm the latest version is `ENABLED`. A `DESTROYED` or `DISABLED` version causes Invoice Ninja to fail at startup with a secret access error.

**Cloud Storage**
- Navigate to **Cloud Storage** → **Buckets**.
- Find the `gcs-<service name>-storage` bucket provisioned for Invoice Ninja document storage.
- Browse the bucket contents to see uploaded client logos, invoice attachments, and generated PDF files.
- Check **Lifecycle** rules: the module adds one that removes replaced or deleted object versions after 30 days. Backup retention is not a lifecycle rule; the backup job removes its own old archives.

**Artifact Registry**
- Navigate to **Artifact Registry** → **Repositories**.
- Find the repository for this deployment. The `invoiceninja/invoiceninja:5.14.1-1` image (or a custom build) is stored here after mirroring.
- View image tags, digest values, and vulnerability scan results.
- Check that the cleanup policy is removing untagged images and images beyond `max_images_to_retain`.

**Monitoring**
- Navigate to **Monitoring** → **Uptime checks** to view the Invoice Ninja endpoint uptime status from global probe locations.
- Navigate to **Monitoring** → **Alerting** to view configured alert policies for this deployment. Alerts fire to `support_users` when the uptime check fails.
- Navigate to **Monitoring** → **Dashboards** → select the Cloud Run dashboard for per-service metrics.

---

## 11. Exploring with gcloud

Use these commands to inspect and troubleshoot the Invoice Ninja deployment from the command line. Replace `PROJECT_ID`, `REGION`, and `SERVICE_NAME` with your actual values (see [App_CloudRun](App_CloudRun.md#finding-your-sites-names)).

**Inspect the Cloud Run service**
```bash
# List all Cloud Run services in the project
gcloud run services list \
  --project=PROJECT_ID \
  --region=REGION \
  --format="table(metadata.name,status.url,status.conditions[0].status)"

# Describe the Invoice Ninja service in full detail
gcloud run services describe SERVICE_NAME \
  --project=PROJECT_ID \
  --region=REGION \
  --format=yaml

# Show the current revision serving traffic
gcloud run revisions list \
  --service=SERVICE_NAME \
  --project=PROJECT_ID \
  --region=REGION \
  --format="table(metadata.name,status.conditions[0].type,spec.containers[0].image)"
```

**Stream and filter Cloud Run logs**
```bash
# Tail Invoice Ninja application logs
gcloud logging read \
  'resource.type="cloud_run_revision" AND resource.labels.service_name="SERVICE_NAME"' \
  --project=PROJECT_ID \
  --limit=100 \
  --format="table(timestamp,severity,textPayload)" \
  --freshness=1h

# Filter for errors only
gcloud logging read \
  'resource.type="cloud_run_revision" AND resource.labels.service_name="SERVICE_NAME" AND severity>=ERROR' \
  --project=PROJECT_ID \
  --limit=50 \
  --format="table(timestamp,textPayload)"

# Watch for Chromium/PDF generation events
gcloud logging read \
  'resource.type="cloud_run_revision" AND resource.labels.service_name="SERVICE_NAME" AND textPayload=~"pdf|chromium|snappdf"' \
  --project=PROJECT_ID \
  --limit=20 \
  --format="table(timestamp,textPayload)"
```

**Inspect Cloud Run Jobs (db-init, artisan-migrate)**
```bash
# List all Cloud Run jobs
gcloud run jobs list \
  --project=PROJECT_ID \
  --region=REGION \
  --format="table(metadata.name,status.conditions[0].type)"

# View recent executions of the artisan-migrate job
gcloud run jobs executions list \
  --job=SERVICE_NAME-artisan-migrate \
  --project=PROJECT_ID \
  --region=REGION \
  --format="table(metadata.name,status.conditions[0].type,status.conditions[0].lastTransitionTime)"

# Stream logs from the most recent artisan-migrate execution
gcloud logging read \
  'resource.type="cloud_run_job" AND resource.labels.job_name="SERVICE_NAME-artisan-migrate"' \
  --project=PROJECT_ID \
  --limit=100 \
  --format="table(timestamp,textPayload)" \
  --freshness=1d
```

**Inspect Cloud SQL**
```bash
# List all Cloud SQL instances in the project
gcloud sql instances list \
  --project=PROJECT_ID \
  --format="table(name,databaseVersion,state,ipAddresses[0].ipAddress)"

# Describe the Invoice Ninja MySQL instance
gcloud sql instances describe INSTANCE_NAME \
  --project=PROJECT_ID \
  --format="yaml(name,databaseVersion,state,settings.tier,settings.dataDiskSizeGb,settings.ipConfiguration)"

# List databases on the instance
gcloud sql databases list \
  --instance=INSTANCE_NAME \
  --project=PROJECT_ID

# List Cloud SQL users
gcloud sql users list \
  --instance=INSTANCE_NAME \
  --project=PROJECT_ID \
  --format="table(name,host,passwordPolicy.status)"

# Check current active connections
gcloud sql operations list \
  --instance=INSTANCE_NAME \
  --project=PROJECT_ID \
  --limit=10 \
  --format="table(name,operationType,status,startTime)"
```

**Inspect Secret Manager**
```bash
# List all secrets for this deployment
gcloud secrets list \
  --project=PROJECT_ID \
  --filter="name~invoiceninja" \
  --format="table(name,replication.automatic,createTime)"

# Check the APP_KEY secret versions
gcloud secrets versions list app-key-SECRET_NAME \
  --project=PROJECT_ID \
  --format="table(name,state,createTime)"

# Access the APP_KEY value (requires secretAccessor role — use with care)
gcloud secrets versions access latest \
  --secret=APP_KEY_SECRET_NAME \
  --project=PROJECT_ID
```

**Inspect GCS storage**
```bash
# List storage buckets for this deployment
gcloud storage ls --project=PROJECT_ID | grep invoiceninja

# List top-level objects in the data bucket
gcloud storage ls gs://BUCKET_NAME/

# Check bucket IAM bindings
gcloud storage buckets get-iam-policy gs://BUCKET_NAME

# View lifecycle rules
gcloud storage buckets describe gs://BUCKET_NAME \
  --format="json(lifecycle)"
```

**Inspect Artifact Registry images**
```bash
# List images in the repository
gcloud artifacts docker images list \
  REGION-docker.pkg.dev/PROJECT_ID/REPO_NAME/invoiceninja \
  --project=PROJECT_ID \
  --format="table(image,tags,createTime)"

# Show vulnerability scan results
gcloud artifacts docker images scan \
  REGION-docker.pkg.dev/PROJECT_ID/REPO_NAME/invoiceninja:5 \
  --project=PROJECT_ID \
  --format="json"
```

**Check Memorystore Redis (if using a dedicated instance)**
```bash
# List Redis instances
gcloud redis instances list \
  --region=REGION \
  --project=PROJECT_ID \
  --format="table(name,host,port,state,memorySizeGb,authEnabled)"

# Describe a specific Redis instance
gcloud redis instances describe REDIS_INSTANCE_NAME \
  --region=REGION \
  --project=PROJECT_ID
```

**Uptime checks and alerting**
```bash
# List uptime checks for this project
gcloud monitoring uptime list-configs \
  --project=PROJECT_ID \
  --format="table(displayName,monitoredResource.labels.host,period,timeout)"

# List alert policies
gcloud alpha monitoring policies list \
  --project=PROJECT_ID \
  --format="table(displayName,enabled,conditions[0].conditionThreshold.filter)"
```

---

## 12. Variable Reference

All user-configurable variables exposed by `InvoiceNinja CloudRun`, sorted by UI group then order.

| Variable | Group | Default | Description |
|---|---|---|---|
| `project_id` | 1 | — | GCP project ID. **Required.** |
| `region` | 1 | `'us-central1'` | GCP region for resource deployment. |
| `tenant_id` | 2 | `'demo'` | Short suffix appended to all resource names. |
| `support_users` | 2 | `[]` | Email addresses for monitoring alerts. |
| `resource_labels` | 2 | `{}` | Labels applied to all provisioned resources. |
| `application_name` | 3 | `'invoiceninja'` | Base resource name. Do not change after initial deployment. |
| `application_display_name` | 3 | `'Invoice Ninja'` | Human-readable name shown in the GCP Console. |
| `application_description` | 3 | `'Invoice Ninja - Open-source invoicing platform'`. Not shown in the form: this setting has no effect; it is not shown anywhere. | Service description. |
| `application_version` | 3 | `"latest"` | Release to install. `latest`, and the older saved value `5`, install the tested release 5.14.1-1. You can also enter an exact 5.x release. |
| `deploy_application` | 4 | `true` | Set `false` for infrastructure-only deployment. |
| `container_image_source` | 4 | `'prebuilt'` | `'prebuilt'` (official image) or `'custom'` (Cloud Build). |
| `container_image` | 4 | `""` | Override image URI. Leave empty for the default Invoice Ninja image. |
| `min_instance_count` | 4 | `0` | Minimum instances (scale-to-zero by default). Set `1` to keep Invoice Ninja warm. |
| `max_instance_count` | 4 | `1` | Maximum instances. Acts as cost ceiling. Default 1: every container runs Invoice Ninja's scheduler, so with more than one recurring invoices and reminders can be handled more than once. |
| `cpu_limit` | 4 | `'2000m'` | CPU per instance. 2 vCPU minimum for PDF generation. |
| `memory_limit` | 4 | `'2Gi'` | Memory per instance. 2 Gi minimum for Chromium. |
| `container_port` | 4 | `80` | Invoice Ninja's nginx port. |
| `execution_environment` | 4 | `'gen2'` | Gen2 required for NFS mounts and GCS Fuse. |
| `timeout_seconds` | 4 | `300` | Max request duration. Increase for PDF generation. |
| `enable_cloudsql_volume` | 4 | `true` | Mounts Cloud SQL Auth Proxy Unix socket. |
| `cpu_always_allocated` | 4 | `false` | Request-based billing by default. See §3.A for the queue and scheduler, and `scheduler_schedule` for timed work. |
| `cloudsql_volume_mount_path` | 4 | `'/cloudsql'` | Container path for the Auth Proxy Unix socket. |
| `container_protocol` | 4 | `'http1'` | `'http1'` or `'h2c'`. |
| `enable_image_mirroring` | 4 | `true` | Mirrors the Invoice Ninja image into Artifact Registry. |
| `traffic_split` | 4 | `[]` | Canary/blue-green traffic allocation. |
| `max_revisions_to_retain` | 4 | `7` | Maximum Cloud Run revisions to keep. |
| `service_annotations` | 4 | `{}` | Advanced Cloud Run annotations. |
| `service_labels` | 4 | `{}` | Labels applied to the Cloud Run service. |
| `ingress_settings` | 5 | `'all'` | `'all'`, `'internal'`, or `'internal-and-cloud-load-balancing'`. |
| `vpc_egress_setting` | 5 | `'PRIVATE_RANGES_ONLY'` | `'PRIVATE_RANGES_ONLY'` or `'ALL_TRAFFIC'`. |
| `enable_iap` | 5 | `false` | Enables IAP natively on the Cloud Run service. |
| `iap_authorized_users` | 5 | `[]` | Users/SAs granted IAP access. |
| `iap_authorized_groups` | 5 | `[]` | Google Groups granted IAP access. |
| `environment_variables` | 6 | `{}` | Plain-text env vars. Use for SMTP host, port, username, and Mail configuration. |
| `secret_environment_variables` | 6 | `{}` | Secret Manager references (e.g., `{ MAIL_PASSWORD = "smtp-password-secret" }`). |
| `explicit_secret_values` | 6 | `{}` | Raw sensitive values written directly into Secret Manager during deployment. |
| `secret_propagation_delay` | 6 | `30` | Seconds to wait after secret creation. |
| `secret_rotation_period` | 6 | `'2592000s'` | Secret Manager rotation notification frequency. |
| `backup_schedule` | 7 | `'0 2 * * *'` | Cron expression (UTC) for automated backups. |
| `backup_retention_days` | 7 | `7` | Days to retain backup files in GCS. |
| `enable_backup_import` | 7 | `false` | Triggers a one-time restore on apply. **Restores only into an empty database,** so restore into a new site. On a site with data the import stops, nothing is changed, and the update fails; the error in the job's log names the one-time permission that replaces the data on purpose. |
| `backup_source` | 7 | `'gcs'` | `'gcs'` (the backups bucket) or `'gdrive'` (Google Drive). |
| `backup_uri` | 7 | `""` | Not used. The import reads `backup_file` from the module's backups bucket. |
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
| `max_images_to_retain` | 10 | `7` | Maximum recent container images to keep in Artifact Registry. |
| `delete_untagged_images` | 10 | `true` | Automatically deletes untagged images from Artifact Registry. |
| `image_retention_days` | 10 | `30` | Days after which images are eligible for deletion. |
| `create_cloud_storage` | 11 | `true` | Set `false` to skip GCS bucket creation. |
| `storage_buckets` | 11 | `[{ name_suffix = "data" }]` | GCS buckets to provision. |
| `enable_nfs` | 11 | `true` | Provisions NFS shared storage. Requires `gen2`. |
| `nfs_mount_path` | 11 | `'/mnt/nfs'` | Container path where NFS is mounted. |
| `nfs_instance_name` | 9 | `""` | Name of an existing NFS GCE VM. Leave empty to auto-discover. |
| `nfs_instance_base_name` | 9 | `'app-nfs'` | Base name for inline NFS VM. Deployment ID is appended. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |
| `gcs_volumes` | 11 | `[]` | GCS buckets to mount via GCS Fuse. |
| `manage_storage_kms_iam` | 11 | `false` | Creates CMEK KMS key and enables CMEK on storage buckets. |
| `enable_artifact_registry_cmek` | 11 | `false` | Creates Artifact Registry KMS key for at-rest image encryption. |
| `database_type` | 12 | `'MYSQL_8_0'` | Cloud SQL engine. Must remain `MYSQL_8_0` for Invoice Ninja. |
| `application_database_name` | 12 | `'invoiceninja'` | MySQL database name. Do not change after initial deployment. |
| `application_database_user` | 12 | `'invoiceninja'` | MySQL application user. |
| `database_password_length` | 12 | `32` | Auto-generated password length. Range: 16–64. |
| `enable_auto_password_rotation` | 12 | `false` | Automated zero-downtime password rotation. |
| `rotation_propagation_delay_sec` | 12 | `90` | Seconds to wait after rotation before restarting the service. |
| `initialization_jobs` | 13 | `[]` | One-shot Cloud Run Jobs. Leave empty for default `db-init` and `artisan-migrate`. |
| `cron_jobs` | 13 | `[]` | Recurring scheduled Cloud Run Jobs. |
| `scheduler_schedule` | 13 | `'* * * * *'` | How often Cloud Scheduler calls `/webcron` to run recurring invoices, reminders, automatic payments and overdue notices. Empty switches it off. |
| `startup_probe` | 14 | `{ path="/", initial_delay_seconds=90, failure_threshold=30, ... }` | **Inert** — declared default shown here is never deployed; `main.tf` unconditionally overrides to a hardcoded `type="TCP"`, `initial_delay_seconds=60`, `failure_threshold=36` probe. See §7C. |
| `liveness_probe` | 14 | `{ path="/", initial_delay_seconds=120, failure_threshold=3, ... }` | Liveness probe. `main.tf` hardcodes this to the same values as the declared default, so it is effectively always this. |
| `uptime_check_config` | 14 | `{ enabled=false, path="/" }` | Cloud Monitoring uptime check (disabled by default). |
| `alert_policies` | 14 | `[]` | Cloud Monitoring metric alert policies. |
| `enable_redis` | 21 | `true` | **Enabled by default.** Required for PDF generation and email queuing. |
| `redis_host` | 21 | `""` | Redis hostname/IP. Defaults to NFS server IP when empty. |
| `redis_port` | 21 | `'6379'` | Redis TCP port (string). |
| `redis_auth` | 21 | `""` | Redis AUTH password. Sensitive. |
| `enable_vpc_sc` | 22 | `false` | Registers API calls within the project's VPC-SC perimeter. |
| `vpc_cidr_ranges` | 22 | `[]` | VPC subnet CIDR ranges for VPC-SC access level. |
| `vpc_sc_dry_run` | 22 | `true` | Logs VPC-SC violations without blocking. Set `false` to enforce. |
| `organization_id` | 22 | `""` | GCP Organization ID for VPC-SC. Auto-discovered when empty. |
| `enable_audit_logging` | 22 | `false` | Enables detailed Cloud Audit Logs. |
| `invoiceninja_admin_email` | 23 | `'admin@example.com'` | Administrator email for login and notifications. |
| `mail_from_name` | 23 | `'Invoice Ninja'` | Display name for outgoing emails. |
| `mail_from_address` | 23 | `'ninja@example.com'` | Sender email address for outgoing emails. |

---

## 13. Outputs

| Output | Description |
|---|---|
| `service_name` | Name of the Cloud Run service. |
| `service_url` | Public URL of the Cloud Run service. |
| `service_location` | GCP region where the Cloud Run service is deployed. |
| `project_id` | GCP project ID. |
| `deployment_id` | Deployment ID suffix used in resource names. |
| `database_instance_name` | Name of the Cloud SQL MySQL instance. |
| `database_name` | Name of the application database. |
| `database_user` | Name of the application database user. |
| `database_password_secret` | Secret Manager secret name for the database password. |
| `storage_buckets` | Created GCS storage buckets. |
| `container_image` | Container image used for the deployment. |
| `cicd_enabled` | Whether the CI/CD pipeline is enabled. |
| `github_repository_url` | GitHub repository URL connected for CI/CD. |
| `admin_password_secret` | Secret Manager secret with the generated first password of the administrator (sign in with invoiceninja_admin_email, default admin@example.com). |

---

## 14. Configuration Pitfalls & Sensible Defaults

> Risk levels: **Critical** (data loss, full outage, security breach) — **High** (service unavailable or significant degradation) — **Medium** (degraded function or increased cost) — **Low** (minor impact).

| Variable | Sensible Default | Risk | Consequence of Incorrect Value |
|---|---|---|---|
| `project_id` | _(required)_ | **Critical** | No default — deployment fails immediately. |
| `database_type` | `"MYSQL_8_0"` | **Critical** | Invoice Ninja's Laravel application exclusively uses MySQL. Setting to `POSTGRES` causes Invoice Ninja to fail at startup with a PDO driver error. |
| `application_database_name` | `"invoiceninja"` | **Critical** | Immutable after first deployment. Changing this causes Terraform to recreate the database, destroying all invoice, client, and payment data. |
| `application_database_user` | `"invoiceninja"` | **Critical** | Immutable after first deployment. Changing this recreates the MySQL user, invalidating stored credentials and breaking the application. |
| `memory_limit` | `"2Gi"` | **High** | Invoice Ninja spawns a Chromium process for each PDF render. Under 1 Gi, Chromium OOM-kills during PDF generation, returning blank PDFs or 500 errors to clients. Minimum for Chromium is approximately 512 Mi per concurrent render. |
| `cpu_limit` | `"2000m"` | **High** | Below 1 vCPU, Chromium PDF rendering slows dramatically and may time out. `timeout_seconds` may need to be increased alongside any CPU reduction. |
| `enable_redis` | `true` | **Critical** | Invoice Ninja REQUIRES Redis for background queue processing. Without Redis, invoice PDF generation and email delivery are synchronous — they block the HTTP request, cause timeouts, and fail under concurrent load. Disabling Redis in production makes the invoice delivery workflow unreliable. |
| `redis_host` | `""` (auto-resolves to NFS IP) | **High** | If `enable_nfs = false` and `redis_host` remains empty with `enable_redis = true`, Invoice Ninja cannot connect to Redis at startup. The application will start but queue jobs will fail silently. |
| `enable_nfs` | `true` | **High** | Invoice Ninja writes uploaded documents, client logos, and cached data to the container filesystem. Without NFS, files uploaded on one instance are invisible to others, and all user uploads are lost on each new Cloud Run revision deployment. |
| `min_instance_count` | `0` (default) — set `1` for production | **Medium** | The default scale-to-zero causes cold starts. Invoice Ninja's PHP-FPM initialisation + database migration check takes 10–30 seconds. Clients accessing invoice links during cold start receive timeout errors. |
| `scheduler_schedule` | `"* * * * *"` | **High** | Empty, or an `ingress_settings` value other than `"all"`, means that recurring invoices, reminders, automatic payments and overdue notices wait until somebody opens the site. A rarer schedule misses work: Invoice Ninja only starts what is due in the current minute. |
| `container_image_source` | `"prebuilt"` | **Low** | The official `invoiceninja/invoiceninja` image is production-ready. Switching to `"custom"` requires a valid Dockerfile in `InvoiceNinja_Common/scripts/` — if the build fails, no new revision is deployed. |
| `invoiceninja_admin_email` | `"admin@example.com"` | **Medium** | The admin email must be a valid, accessible address. Using the default placeholder prevents the administrator from receiving system notifications and blocks initial password reset flows. |
| `mail_from_address` | `"ninja@example.com"` | **High** | Invoice delivery emails sent from an unverified domain are likely rejected by client mail servers or marked as spam. Configure a verified sender domain before sending invoices to clients. |
| `backup_retention_days` | `7` | **Medium** | Seven days is insufficient for billing data. Invoice and payment records are legally required to be retained in many jurisdictions. Increase to 90+ days for production deployments. |
| `enable_cloud_armor` | `false` | **Medium** | Without Cloud Armor, the Invoice Ninja admin panel and client portal are exposed to bot traffic. Invoice Ninja admin credentials can be targeted by credential stuffing attacks. |
| `timeout_seconds` | `300` | **Medium** | PDF generation for complex multi-line invoices with custom branding can take 10–30 seconds under load. Report exports over large date ranges may exceed 300 seconds. Increase to `600` for high-volume deployments. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | **Medium** | Invoice Ninja needs to reach external SMTP servers for email delivery. `PRIVATE_RANGES_ONLY` permits direct public egress for SMTP. Setting `"ALL_TRAFFIC"` with a restrictive VPC firewall blocks outbound SMTP. |

---

## 15. Destroying Resources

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

- [Hands-on lab: InvoiceNinja on Cloud Run](../labs/InvoiceNinja_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Invoice Ninja GKE Module — Configuration Guide](InvoiceNinja_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [InvoiceNinja Common Shared Configuration Module](InvoiceNinja_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [Dolibarr on Google Cloud Run](Dolibarr_CloudRun.md), [Kimai on Google Cloud Run](Kimai_CloudRun.md), [Docuseal on Google Cloud Run](Docuseal_CloudRun.md), [Nextcloud on Google Cloud Run](Nextcloud_CloudRun.md) in the **Small Business Suite** solution.
