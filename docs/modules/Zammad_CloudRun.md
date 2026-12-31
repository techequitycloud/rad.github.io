---
title: "Zammad on Google Cloud Run"
description: "Configuration reference for deploying Zammad on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Zammad on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Zammad_CloudRun.png" alt="Zammad on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Zammad is an open-source helpdesk and customer support platform — a GDPR-compliant
alternative to Zendesk and Freshdesk. This module deploys Zammad on **Cloud Run v2**
on top of the [App_CloudRun](App_CloudRun.md) foundation, which provisions and
manages the shared Google Cloud infrastructure.

This guide focuses on the cloud services Zammad uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics common to
every Cloud Run application — service identity, ingress and load balancing, scaling
and concurrency, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service
Controls, backups, and the deployment lifecycle — refer to the
[App_CloudRun foundation guide](App_CloudRun.md) rather than repeating them here.

> **With the default settings, one Zammad container runs all the time.** Zammad's background jobs
> (fetching mail, escalations, triggers) run inside the container, so they need it to run and to have CPU
> when nobody visits. The defaults are therefore `min_instance_count = 1` and `cpu_always_allocated = true`.
> One instance is billed around the clock: about $116 a month for 2 CPUs and 4 GiB (list price, calculated,
> not taken from a bill).
> To let the site sleep when idle, set both `min_instance_count = 0` and `cpu_always_allocated = false`. That
> is much cheaper, but mail fetching, triggers and escalations then wait for the next visit.
> Measured on 25 December 2026, 25 minutes without a visitor each: with the sleeping settings the mail check,
> due every 30 seconds, had last run 11 minutes before; with the settings that are now the default it had run
> 15 seconds before. A site that saved its own values for these two settings keeps them,
> also a saved 0. A site that never saved a value gets the new default, and its cost, at its next update: set
> `min_instance_count = 0` and `cpu_always_allocated = false` before the update if you do not want that.

---

## What Zammad costs on RAD, and how that compares

**Running Zammad on Cloud Run in your own Google Cloud project costs about $186/month in Google Cloud charges with the default settings (one container always on), or about $101.98/month if you let the site sleep when idle**, on top of a one-off 110-credit RAD module fee charged once at deploy time. Zammad needs a PostgreSQL database and a shared NFS/cache file server for attachments, which together are most of the $101.98. In a RAD-managed project the module fee drops to 99 credits (10% lower) and the running cost is metered hourly in credits instead of billed directly by Google — see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below for the one RAD-managed advantage a self-hosted VPS cannot match — or see the [GKE guide](Zammad_GKE.md) if you'd rather run it on Kubernetes.

### What you pay on RAD

| | Own project | RAD-managed project |
|---|---|---|
| Module fee (one-off) | 110 credits | 99 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | About $186/month with the defaults, $101.98/month if the site sleeps when idle; billed by Google at list price | ~67 credits/day if the site sleeps when idle, more with the defaults; metered at list price plus RAD's margin |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

**Running cost in your own project, for a site that sleeps when idle**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| Cloud Run, 2x vCPU / 4 GiB with `min_instance_count = 0` and `cpu_always_allocated = false` (scaleToZero, not the default) | $31.53 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | $51.02 |
| NFS/cache file server (small VM) | $13.43 |
| Cloud NAT and networking | $5.00 |
| Cloud Storage (add-ons, backups) | $1.00 |
| **Total** | **$101.98** |

With the defaults (`min_instance_count = 1`, `cpu_always_allocated = true`) the Cloud Run line is about $116 (list price) instead of $31.53, which makes the total about $186 a month.

### How it compares

- Zammad, the vendor behind this open-source project, also sells a hosted cloud version: its [pricing page](https://zammad.com/en/pricing) (checked 8 October 2026) lists Starter v2 at €7-9/agent/month (up to 5 agents), Professional v2 at €16-18/agent/month (up to 35 agents) and Plus v2 at €25-27/agent/month (unlimited agents), excluding VAT.
- That per-agent pricing means Zammad's own cloud gets more expensive the more support staff you add — a 10-agent Professional team would run roughly €160-180/month (about $170-195) — while RAD's running cost (about $186/month with the defaults, $101.98/month if the site sleeps when idle) plus the one-off module fee doesn't change with headcount, which favours RAD once a support team grows past about ten agents.
- A bare-VPS alternative also works: a GCP Compute Engine e2-standard-2 (2 vCPU/8GB) at about $49/mo, or a similarly sized Hetzner/DigitalOcean box at about $24/mo, can self-host Zammad and Postgres together — cheaper than either RAD or Zammad's own cloud in cash terms, with none of the managed backups, patching or monitoring either provides.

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
you've customised Zammad and want to keep that work, copy a backup out (to Google Drive, or a bucket
outside the project) before deleting. For a default install with nothing irreplaceable in it, this
does not matter.

### Pay only while you use it, the other way: delete and redeploy

In your own project, or once 30 days have passed on a RAD-managed one, there is no free pause —
deleting removes the resources for good, and bringing Zammad back means redeploying from
scratch. That costs 110 credits (the module fee; builds are included).

Deleting only saves money once Zammad would otherwise sit unused long enough to clear that
redeploy cost against its own running cost — for Zammad, that's about 4 days or more for a site that sleeps when idle, and sooner with the always-on default.
Most of this running cost is usually the database and any shared file/cache VM — those stop only once nothing else in the project uses them, so deleting this app while something else shares the project saves only its own compute share.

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

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; [radmodules.dev/pricing](https://radmodules.dev/pricing) for RAD's own fees and daily-credit estimates; [Google's project delete/restore documentation](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore claims. Zammad hosted-cloud prices from [zammad.com/en/pricing](https://zammad.com/en/pricing), checked 8 October 2026.

## 1. Overview

Zammad runs as a Ruby on Rails (railsserver) container on Cloud Run v2. The
deployment wires together a focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Rails service, 2 vCPU / 4 GiB by default, one instance at most by default |
| Database | Cloud SQL for PostgreSQL 15 | Required — Zammad does not support MySQL |
| Attachment storage | Filestore (NFS) | Ticket attachments at `/opt/zammad/storage`, shared across all instances |
| Object storage | Cloud Storage | A dedicated `zammad-attachments` bucket, always provisioned |
| Cache & job queue | Redis | Enabled by default; required for ActionCable WebSocket pub/sub and Sidekiq |
| Secrets | Secret Manager | Database password and first administrator password managed automatically |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL, optional external HTTPS load balancer + custom domain |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is required.** MySQL is not supported and is rejected at plan time.
- **Redis is required.** Zammad uses Redis for real-time ticket updates (ActionCable)
  and background job processing (Sidekiq). Without it, Zammad fails to start.
- **A custom image is built via Cloud Build.** `container_image_source = "custom"` is
  the default — Cloud Build wraps the official `zammad/zammad` Docker Hub image with
  a GCP-specific `entrypoint.sh` that maps Foundation `DB_*` variables to Zammad's
  `POSTGRESQL_*` convention.
- **The startup probe targets `/`.** Zammad returns HTTP 200 there only once fully
  initialised. The probe is deliberately lenient (30 failure threshold) to
  accommodate first-boot schema migration.
- **Database migrations run on every instance start** (idempotent via `zammad-init`),
  so version upgrades apply schema changes automatically.
- **Generated administrator password.** The container creates the account at its start,
  before the site is public. The `admin_password_secret` output names the Secret Manager
  secret that holds the password of `admin@example.com`.
- **One container stays on by default** (`min_instance_count = 1`,
  `cpu_always_allocated = true`), so mail fetching, triggers and escalations run on an idle
  site. It is billed around the clock. Set `0` and `false` to let the site sleep: cheaper, but
  that work waits for the next visit, which also meets a 60–90-second cold start.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names are
reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the Zammad service

Zammad runs as a Cloud Run v2 service that scales by request load between the
minimum and maximum instance counts. The maximum is one by default: every container
runs Zammad's scheduler, and Zammad expects exactly one. It can be raised with
`max_instance_count`; mail fetching and timed jobs then run once per container. Each deployment creates an immutable revision;
traffic can be split across revisions for safe rollouts.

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

### B. Cloud SQL for PostgreSQL 15

Zammad stores all helpdesk data (tickets, users, channels, SLA records) in a managed
Cloud SQL for PostgreSQL 15 instance. The service connects privately through the
**Cloud SQL Auth Proxy** over a Unix socket — no public IP is exposed. On the first
deploy an initialization Job creates the application database and user. On every
subsequent instance start, `zammad-init` applies any pending schema migrations.

**Cloud Run TCP workaround:** Zammad's `docker-entrypoint.sh` checks PostgreSQL
readiness using a TCP bash socket. Because Cloud Run's `DB_HOST` is a Unix socket
path (not TCP-addressable), the custom `entrypoint.sh` uses the Cloud SQL private IP
(`DB_IP`) instead for this check.

- **Console:** SQL → select the instance for connections, backups, flags, metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database, user, and password secret are in the
[Outputs](#5-outputs). See [App_CloudRun](App_CloudRun.md) for the
connection model, backups, and password rotation.

### C. Filestore (NFS) and Cloud Storage

Ticket attachments and uploaded files are written to a **Filestore (NFS)** share
mounted at `/opt/zammad/storage` inside the service so all instances share the same
files. A dedicated **Cloud Storage** (`zammad-attachments`) bucket is also
provisioned automatically. Gen2 execution environment is required for NFS mounts.

- **Console:** Filestore → Instances; Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<attachments-bucket>/    # bucket name is in the Outputs
  ```

See [App_CloudRun](App_CloudRun.md) for the NFS mount, GCS Fuse, and CMEK.

### D. Redis cache and job queue

Redis is mandatory for Zammad and serves two critical roles:

1. **ActionCable pub/sub** — delivers real-time ticket updates to agents across
   multiple Cloud Run instances.
2. **Sidekiq** — processes background jobs (email dispatch, SLA notifications,
   LDAP sync, scheduler tasks).

When no external `redis_host` is configured and NFS is enabled, the NFS host IP is
used as the Redis endpoint. For production, use a dedicated Google Cloud Memorystore
for Redis instance and set `vpc_egress_setting = "ALL_TRAFFIC"` so Cloud Run can
reach its private IP.

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager

The database password and the first administrator password are stored in Secret Manager
and injected into the service at runtime. Zammad manages its own internal signing keys.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md) for injection and rotation details.

### F. Networking & ingress

The service is reachable at its `run.app` URL by default. An external HTTPS load
balancer with a custom domain, Cloud CDN, and Cloud Armor can be layered on. When
using Memorystore for Redis, `vpc_egress_setting` must be `"ALL_TRAFFIC"` so Redis
connections are routed through the VPC.

- **Console:** Cloud Run (service URL); Network services → Load balancing.
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging & Monitoring

Container logs flow to Cloud Logging; Cloud Run and Cloud SQL metrics flow to Cloud
Monitoring, with optional uptime checks and alert policies.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Zammad Application Behaviour

- **First-deploy database setup.** An initialization Job (`db-init`) runs before the
  service starts. It connects to Cloud SQL via the Auth Proxy and idempotently creates
  the Zammad database, user, and grants privileges. It is safe to re-run.
- **Migrations on every start.** The custom `entrypoint.sh` calls `zammad-init`
  (Rails DB migration + seed) before starting the railsserver on every instance start.
  Pending migrations are applied; already-run ones are skipped.
- **Variable bridging.** The Foundation module injects database credentials as
  `DB_HOST`, `DB_USER`, `DB_PASSWORD`, etc. The custom `entrypoint.sh` maps these
  to Zammad's `POSTGRESQL_*` convention, and uses `DB_IP` (Cloud SQL private IP) for
  the TCP readiness check because Cloud Run's `DB_HOST` is a Unix socket path.
- **WebSocket connectivity — real-time push does not actually work on Cloud Run.**
  The `zammad-websocket` (ActionCable) process starts on port 6042 alongside the
  railsserver, but Cloud Run only exposes the single declared `container_port` —
  clients cannot reach port 6042 directly, so the browser's ActionCable handshake
  never connects. The UI falls back to polling gracefully instead (documented in
  `Zammad_Common/scripts/entrypoint.sh`). `enable_redis = true` is still mandatory
  because Sidekiq (background jobs — email fetching, escalations, SLA calculations)
  depends on it regardless of ActionCable's reachability.
- **Health path.** Startup and liveness probes target `/`, which returns
  HTTP 200 only when Zammad is fully initialised. The startup probe allows up to
  510 seconds total (60-second initial delay, 30 retries at 15-second intervals) to
  accommodate first-boot schema migration.
- **Address of the site.** Zammad writes its own address into its mails. The container stores the address of the site at
  its start, as long as nobody has typed in another one at **Admin → Branding / System → Base**. With a domain name of your
  own, type it in there; it is then kept.
- **First administrator.** Sign in as `admin@example.com` with the password read by
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  The container creates the account at its start, before the site is public. A site that
  already has users is not changed: on an existing site, check the user list for accounts
  you do not know.
- **Email integration.** Configure SMTP after first login at **Admin → Channels →
  Email**. SMTP credentials can be injected via `secret_environment_variables`.
- **Inspect scheduled jobs:**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Zammad are listed; every other input is
inherited from [App_CloudRun](App_CloudRun.md) with its standard behaviour.

### Group 1 — Project & Identity

| Variable | Default | Description |
|---|---|---|
| `project_id` | _(required)_ | Target Google Cloud project. |
| `region` | `us-central1` | Region for the service and regional resources. |
| `elasticsearch_url` | `""` | Elasticsearch HTTP endpoint for full-text search. Leave empty to disable. |
| `elasticsearch_username` | `""` | Elasticsearch username. Leave empty when security is disabled. |

### Group 2 — Deployment Environment

| Variable | Default | Description |
|---|---|---|
| `tenant_id` | `demo` | Short suffix that makes resource names unique per environment. |
| `support_users` | `[]` | Emails granted project access and monitoring alerts. |
| `resource_labels` | `{}` | Labels applied to all resources. |

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `zammad` | Base name for resources. Do not change after first deploy. |
| `display_name` | `Zammad Helpdesk` | Friendly name shown in the Console. |
| `description` | _(set)_ | Service description. |
| `application_version` | `7.3.1` | Zammad image version tag; increment to trigger a new build. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_image_source` | `custom` | `custom` builds via Cloud Build (required for the GCP entrypoint); `prebuilt` skips the build. |
| `container_image` | `""` | Override container image URI. Leave empty for Cloud Build to manage. |
| `cpu_limit` | `2000m` | CPU per instance. 2 vCPU minimum for Zammad. |
| `memory_limit` | `4Gi` | Memory per instance. Minimum 2 GiB; 4 GiB recommended. |
| `container_port` | `3000` | Zammad railsserver port. Must match `ZAMMAD_RAILSSERVER_PORT`. |
| `execution_environment` | `gen2` | Gen2 required for NFS mounts and GCS Fuse. |
| `cpu_always_allocated` | `true` | The container keeps its CPU between requests, so the scheduler (mail fetching, triggers, escalations) can work without a visitor. Set `false` together with `min_instance_count = 0` to pay only while the site is used; mail fetching, triggers and escalations wait for the next visit. |
| `min_instance_count` | `1` | Minimum instances. One container runs, and is billed, around the clock, so the scheduler (mail fetching, triggers, escalations) keeps working on an idle site. Set `0` with `cpu_always_allocated = false` to let the site sleep when idle: cheaper, but mail fetching, triggers and escalations wait for the next visit. The always-on container costs about US$116 a month (2 CPUs, 4 GiB; list price, calculated). |
| `max_instance_count` | `1` | Maximum instances (cost ceiling). Default 1: every container runs Zammad's scheduler, and Zammad expects exactly one; with more, mail fetching and timed jobs run once per container. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy for socket connections. Do not disable. |
| `enable_image_mirroring` | `true` | Mirrors the Zammad Docker Hub image into Artifact Registry before deploy. |
| `traffic_split` | `[]` | Split traffic across revisions for staged rollouts. |
| `max_revisions_to_retain` | `7` | How many old revisions to keep. |

### Group 5 — Access & Ingress Control

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | Which networks may reach the service (`all` / `internal` / `internal-and-cloud-load-balancing`). |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Use `ALL_TRAFFIC` when Redis is hosted on Memorystore (private IP). |
| `enable_iap` | `false` | Require Google sign-in via Identity-Aware Proxy. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access through IAP. |

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. Core `POSTGRESQL_*` and `RAILS_*` values are set automatically. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name (e.g. for SMTP passwords). |
| `explicit_secret_values` | `{}` | Sensitive values to store and inject as secrets. |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency. |

### Group 7 — Backup & Restore

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore from a backup on deploy. |

### Group 8 — CI/CD & Binary Authorization

Standard App_CloudRun Cloud Build / Cloud Deploy integration — see
[App_CloudRun](App_CloudRun.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 9 — Custom SQL Scripts

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — run SQL from a GCS bucket after provisioning. See
[App_CloudRun](App_CloudRun.md).

### Group 10 — Domain, CDN, Cloud Armor & Image Retention

| Variable | Default | Description |
|---|---|---|
| `application_domains` | `[]` | Custom hostnames for the external load balancer. |
| `enable_cdn` | `false` | Enable Cloud CDN on the LB backend (suitable only for static assets). |
| `enable_cloud_armor` / `admin_ip_ranges` | off | Attach a WAF policy / restrict privileged access. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(set)_ | Artifact Registry cleanup policy. |

### Group 11 — Storage & Filesystem

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `true` | Shared Filestore volume for Zammad attachment storage. Requires Gen2. |
| `nfs_mount_path` | `/opt/zammad/storage` | Mount path inside the container. Must match Zammad's storage configuration. |
| `create_cloud_storage` / `storage_buckets` / `gcs_volumes` | _(set)_ | Additional buckets / GCS Fuse mounts. The `zammad-attachments` bucket is always created. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixed — do not change. Zammad requires PostgreSQL. |
| `db_name` | `zammad` | Database name. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `zammad` | Application user. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off | DB password rotation. |

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` job. Jobs you add run alongside the built-in ones; a job with the same name replaces the built-in one. |
| `cron_jobs` | `[]` | Recurring jobs triggered by Cloud Scheduler. Zammad handles its own internal scheduling; add custom maintenance jobs here. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` / `startup_probe_config` | `/`, 60s delay, 30 retries | Generous tolerance for first-boot schema migration. |
| `liveness_probe` / `health_check_config` | `/`, 60s delay | Restarts the container after 3 consecutive failures. |
| `uptime_check_config` | disabled | Cloud Monitoring uptime check targeting `/`; set `enabled = true` to provision it. |
| `alert_policies` | `[]` | Metric alert policies. |

### Group 21 — Redis Cache & Job Queue

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `true` | **Required.** Use Redis for ActionCable and Sidekiq. |
| `redis_host` | `""` | Leave empty to use the NFS host IP; set explicitly for Memorystore. |
| `redis_port` | `6379` | Redis port. |
| `redis_auth` | `""` | Optional Redis auth password (sensitive). |

### Group 22 — VPC Service Controls & Audit Logging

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
| `service_url` | Default `run.app` URL of the service. |
| `service_location` | Region the service runs in. |
| `stage_services` | Stage-specific service URLs (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | External HTTPS load balancer IP / URL (when enabled). |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` / `database_user` | Application database name / user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `admin_password_secret` | Secret Manager secret holding the first password of `admin@example.com`. |
| `database_host` / `database_port` | DB endpoint / port. |
| `storage_buckets` | Created Cloud Storage buckets (including `zammad-attachments`). |
| `network_name` / `network_exists` / `regions` | VPC network, presence, regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Monitoring status, channels, uptime checks. |
| `initialization_jobs` | Names of the setup jobs. |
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

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `database_type` | `POSTGRES_15` | Critical | Zammad requires PostgreSQL; MySQL is rejected at plan time. |
| `container_image_source` | `custom` (default) | Critical | Using `prebuilt` without the custom entrypoint means `DB_*` → `POSTGRESQL_*` mapping does not happen and all database connections fail on startup. |
| `enable_cloudsql_volume` | `true` | Critical | Disabling removes the Auth Proxy socket; all database connections fail. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid backup fails the import job. Restores only into an empty database. On a running site the import stops, nothing is changed, and the update fails. |
| `enable_redis` | `true` | Critical | Without Redis, ActionCable and Sidekiq fail to initialise; Zammad will not start. |
| `redis_host` | explicit or NFS IP | Critical | Empty with NFS disabled means no valid Redis endpoint — Zammad fails to start. |
| `memory_limit` | `4Gi` | High | Zammad OOMs during schema migration or under load below 2 GiB. |
| `nfs_mount_path` | `/opt/zammad/storage` | High | Changing this causes attachments to be written to ephemeral instance storage; existing NFS attachments become inaccessible. |
| `enable_nfs` | `true` | High | Without NFS, all uploaded attachments are lost on instance restart. |
| `cpu_always_allocated` | `true` (default) | High | `false` throttles CPU to ~0 between requests, which stops the in-process Sidekiq scheduler (mail fetching, triggers, escalations). Use `false` only together with `min_instance_count = 0`, when that work may wait for the next visit. |
| `min_instance_count` | `1` (default) | High | `0` stops the scheduler while nobody uses the site, and causes 60–90-second cold starts for the first agent to open a ticket. |
| ActionCable / port 6042 | not operator-configurable | Medium | Real-time WebSocket ticket updates never work on Cloud Run regardless of `enable_redis`/`session` settings — only the declared `container_port` is reachable, so the browser's ActionCable handshake cannot reach port 6042. The UI falls back to polling gracefully; do not rely on live push notifications. |
| `vpc_egress_setting` | `ALL_TRAFFIC` when using Memorystore | High | Memorystore Redis private IP may not be reachable with `PRIVATE_RANGES_ONLY`; Redis connections are refused. |
| `startup_probe.initial_delay_seconds` | `60` (or higher) | High | Too short causes restart loops while schema migration is running on first boot. |
| `max_instance_count` > 1 | keep `1`; configure Redis first if you raise it | Medium | Every container runs Zammad's scheduler, so mail fetching and timed jobs run once per container. Multiple instances without Redis also cause race conditions on ticket assignment and real-time state divergence. |
| `enable_iap` / `enable_cloud_armor` | enable for admin-facing | Medium | The Zammad admin UI is otherwise publicly reachable. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |
| `enable_cdn` | off (default) | Medium | Zammad's API responses are dynamic; CDN caching breaks ticket lists and real-time views unless `Cache-Control: no-cache` headers are set. |

---

For the foundation behaviour referenced throughout — service identity, scaling and
concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_CloudRun](App_CloudRun.md)**. Zammad-specific application configuration shared
with the GKE variant is described in **[Zammad_Common](Zammad_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Zammad on Cloud Run](../labs/Zammad_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Zammad on GKE Autopilot](Zammad_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [Zammad Common — Shared Application Configuration](Zammad_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [Elasticsearch on GKE Autopilot](Elasticsearch_GKE.md), [Snipe-IT on Google Cloud Run](SnipeIT_CloudRun.md), [BookStack on Google Cloud Run](BookStack_CloudRun.md), [GoAlert on Google Cloud Run](GoAlert_CloudRun.md) in the **IT Service Desk** solution.
