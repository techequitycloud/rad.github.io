---
title: "Twenty CRM on Google Cloud Run"
description: "Configuration reference for deploying Twenty CRM on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Twenty CRM on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Twenty_CloudRun.png" alt="Twenty CRM on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Twenty is an open-source CRM with 25,000+ GitHub stars, built as a modern,
developer-friendly alternative to Salesforce and HubSpot. This module deploys
Twenty on **Cloud Run v2** on top of the [App_CloudRun](App_CloudRun.md) foundation,
which provisions and manages the shared Google Cloud infrastructure.

This guide focuses on the cloud services Twenty uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics common to
every Cloud Run application — service identity, ingress and load balancing, scaling
and concurrency, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls,
backups, and the deployment lifecycle — refer to the
[App_CloudRun foundation guide](App_CloudRun.md) rather than repeating them here.

---

## What Twenty costs on RAD, and how that compares

**Running Twenty on Cloud Run in your own Google Cloud project costs about US$83.61/month in Google Cloud charges**, on top of a one-off 110-credit RAD module fee (US$11) charged once at deploy time. Twenty is a modern, open-source CRM positioned as an alternative to Salesforce and HubSpot, so the honest comparison is against per-seat SaaS pricing rather than a bare server. In a RAD-managed project the module fee drops to 99 credits (10% lower) and the running cost is metered hourly in credits — see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below — or see the [GKE guide](Twenty_GKE.md) if you'd rather run it on Kubernetes.

### What you pay on RAD

| | Own project | RAD-managed project |
|---|---|---|
| Module fee (one-off) | 110 credits | 99 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | US$83.61/month, billed by Google at list price | ~67 credits/day (about 2,010/month, US$201 at the top-up price), metered at list price plus RAD's margin |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan.

**Default running cost in your own project**

| Resource (module default) | Per month |
|---|---|
| Cloud Run, 1x vCPU / 2 GiB (scaleToZero) | US$13.16 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| NFS/cache file server (small VM) | US$13.43 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| **Total** | **US$83.61** |


### How it compares

- Twenty's own hosted cloud charges **per user, per month**: Pro is $9/user/month and Organization is $19/user/month, both billed yearly, with Enterprise from $50k/year for single-tenant isolation — verified on Twenty's pricing page, 8 October 2026. A five-person sales team on the Pro plan is $45/month and keeps growing with headcount; RAD's own-project running cost is a flat ~US$84/month whether the team has 5 users or 50.
- Salesforce and HubSpot, the incumbents Twenty is built to replace, start their paid CRM tiers well above $25-50/user/month, which is the gap Twenty (and RAD running it) exists to close.
- A self-managed VPS comparison, sized to Twenty's 1 vCPU / 2 GiB default: a Hetzner CPX22 or DigitalOcean 2 vCPU/4GB Droplet runs about $24/month — cheaper in cash terms, plus your own time for Postgres backups and patching, which RAD's managed Cloud SQL and Secret Manager cover.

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
you've customised Twenty and want to keep that work, copy a backup out (to Google Drive, or a bucket
outside the project) before deleting. For a default install with nothing irreplaceable in it, this
does not matter.

### Pay only while you use it, the other way: delete and redeploy

In your own project, or once 30 days have passed on a RAD-managed one, there is no free pause —
deleting removes the resources for good, and bringing Twenty back means redeploying from
scratch. That costs about 113-116 credits in your own project, or about
102-105 credits in a RAD-managed one.

Deleting only saves money once Twenty would otherwise sit unused long enough to clear that
redeploy cost against its own running cost — about 4 days or more in your own project
(about US$2.79 a day), or about 2 days or more in a RAD-managed one
(67 credits a day).

Keep data first: nightly backups go to a bucket inside the deployment and are deleted with it,
so copy the latest backup out before deleting if you want to keep it.
Uploaded files are in the bucket `gcs-<application_name><prefix>-storage`, which is also deleted
with the deployment. Copy them out too if you want to keep them.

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

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; [radmodules.dev/pricing](https://radmodules.dev/pricing) for RAD's own fees and daily-credit estimates; [Google's project delete/restore documentation](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore claims; [Twenty pricing](https://twenty.com/pricing).

## 1. Overview

Twenty runs as a Node.js container on Cloud Run v2. The deployment wires together a
focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Node.js service, 2 vCPU / 2 GiB by default, request-based autoscaling |
| Database | Cloud SQL for PostgreSQL 15 | Required — Twenty does not support MySQL |
| Object storage | Cloud Storage | A dedicated bucket, always created and mounted by default for uploaded files |
| Background jobs | Redis (optional) | bull-mq when enabled; pg-boss (PostgreSQL-backed) by default with no extra infra |
| Secrets | Secret Manager | Auto-generated app secret (`APP_SECRET` / `ENCRYPTION_KEY`), first administrator password, and database password |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL, optional external HTTPS load balancer + custom domain |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** Selecting MySQL or `NONE` breaks startup.
- **Redis is enabled by default.** Twenty v0.4+ hardcodes Redis for session and cache
  storage — without a valid Redis connection Twenty fails to start. When `redis_host`
  is left empty, the platform NFS VM IP is used (requires `enable_nfs = true` or an
  explicit `redis_host`).
- **pg-boss is the job queue when Redis is disabled.** It requires no additional
  infrastructure and uses the PostgreSQL database directly.
- **Uploaded files are kept in a Cloud Storage bucket.** The bucket
  `gcs-<application_name><prefix>-storage` is mounted at
  `/app/packages/twenty-server/.local-storage` by default, so profile pictures and
  attachments survive a restart.
- **Four init jobs run before the server starts.** `db-init` creates the database and
  user; `twenty-migrate` runs TypeORM schema migrations; `twenty-verify` is a guard job
  that fails the apply if the `core` schema has no tables, catching a raced/failed
  migration loudly instead of shipping a healthy service against an empty database;
  `create-admin` creates the first administrator.
  Database migrations are disabled in the main container
  (`DISABLE_DB_MIGRATIONS=true`) to keep cold starts fast after the first boot.
- **`SERVER_URL` and `FRONT_BASE_URL` must be set manually.** Without them, API links,
  CORS, and email invitations are broken.
- The **APP_SECRET / ENCRYPTION_KEY** is generated automatically and stored in Secret
  Manager; you never set it in plain text.
- **Generated administrator password.** The `create-admin` setup job creates the account
  before the site is created or updated. The `admin_password_secret` output names the Secret
  Manager secret that holds the password of `admin@example.com`.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names are
reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the Twenty service

Twenty runs as a Cloud Run v2 service that autoscales by request load between the
minimum and maximum instance counts. Each deployment creates an immutable revision;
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

Twenty stores all application data (contacts, pipelines, custom objects) in a managed
Cloud SQL for PostgreSQL 15 instance. The service connects privately through the
**Cloud SQL Auth Proxy** over a Unix socket (no public IP). On first deploy four
initialization Jobs run in sequence: `db-init` creates the database and user,
`twenty-migrate` runs schema migrations using Twenty's own entrypoint,
`twenty-verify` guards against an empty schema by failing the apply if migrations
did not actually create any tables, and `create-admin` creates the first administrator.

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

### C. Cloud Storage (file storage)

The **Cloud Storage** bucket `gcs-<application_name><prefix>-storage` is always created. By default
it is mounted into the container at `/app/packages/twenty-server/.local-storage` with GCS Fuse.
Twenty keeps `STORAGE_TYPE=local` and writes uploaded files (profile pictures,
attachments) to that path, so they are stored in the bucket and survive a restart.
Tested on a real site on 25 December 2026: with the old code an uploaded file was gone
after a restart (HTTP 404); with the mount it was still there, identical, after a restart
and after a second apply.

Your own `gcs_volumes` are added to the default mount. The default mount is left out only
in these cases:

- `enable_gcs_storage = true`. Twenty then uses the GCS S3-compatible API
  (`STORAGE_TYPE=s3`) on the same bucket. This needs HMAC keys (see the note below).
- One of your `gcs_volumes` entries has the same `mount_path`.
- The shared disk: `enable_nfs = true` with `nfs_mount_path` at that path.

In the last two cases uploaded files live on that mount instead. These rules were
checked in a plan, not on a running site.

With `create_cloud_storage = false` the module creates no bucket but still mounts
`gcs-<application_name><prefix>-storage`. Create a bucket with that name first, or the
site does not start (from the code, not tested).
On Cloud Run the mount needs `execution_environment = "gen2"`, which is the default (from the
code, not tested).

**Updating an existing deployment:** files uploaded before the update are inside the
container, not in the bucket. The update replaces the container and those files are lost.
Nothing copies them. Download them from Twenty before you apply the update.

- **Console:** Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/       # bucket name is in the Outputs
  ```

Note: when `enable_gcs_storage = true`, you must supply GCS HMAC keys via
`secret_environment_variables` (`STORAGE_S3_ACCESS_KEY_ID` and
`STORAGE_S3_SECRET_ACCESS_KEY`). Generate them in the Console under Cloud Storage →
Settings → Interoperability.

### D. Redis (background jobs)

Redis backs Twenty's session and cache storage in v0.4+ and, when enabled, switches
background processing to **bull-mq**. Without Redis, Twenty uses **pg-boss** (a
PostgreSQL-backed job queue) with no additional infrastructure. When `redis_host` is
empty and `enable_nfs = true`, the NFS VM IP is used as the Redis host.

The background worker runs beside the server in the same container and consumes the bull-mq queue;
no extra service is needed.

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager

The Twenty app secret (`APP_SECRET` / `ENCRYPTION_KEY`), the first administrator password
(used only by the `create-admin` job) and the database password are
stored in Secret Manager and injected into the service at runtime; plaintext never
appears in configuration.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md) for injection and rotation details.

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

Container logs flow to Cloud Logging; Cloud Run and Cloud SQL metrics flow to Cloud
Monitoring, with optional uptime checks and alert policies.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Twenty Application Behaviour

- **First-deploy database setup.** Four initialization Jobs run sequentially before
  the service starts:
  1. `db-init` — connects to Cloud SQL via the Auth Proxy Unix socket, creates the
     PostgreSQL database and user, grants privileges, and installs the `uuid-ossp`
     extension. It is idempotent and safe to re-run.
  2. `twenty-migrate` — runs Twenty's own entrypoint (`twenty-entrypoint.sh`) with
     `DISABLE_DB_MIGRATIONS=false`, executing TypeORM schema migrations. `max_retries = 3` because a fresh tenant's Cloud SQL instance
     can still be settling when this job races in.
  3. `twenty-verify` — a guard job (`depends_on_jobs = ["twenty-migrate"]`) that checks
     the `core` schema actually has tables and **fails the apply** if it doesn't. This
     exists because an init-job failure does NOT fail the module apply on its own — without
     this guard, a raced or failed `twenty-migrate` could silently ship a healthy-looking
     service pointed at an EMPTY database (every backend query then dies with
     `relation "core.keyValuePair" does not exist"`, and the UI shows "Unable to Reach
     Back-end").
  4. `create-admin` — runs after `twenty-verify`. If Twenty has no user, it creates
     `admin@example.com` and a workspace named "Twenty", which you can rename.
     The workspace is only finished when that owner signs in for the first time and
     confirms its name. Until then every record call of the API answers 500
     "No data sources found", so sign in once before you connect anything to the API.
  Inspect them after deploy:
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```
- **First administrator.** Sign in as `admin@example.com` with the password read by
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  The `create-admin` setup job creates the account before the site is created or updated. A
  site that already has users is not changed: on an existing site, check the user list for
  accounts you do not know.
- **Migrations disabled on normal boot.** The main container runs with
  `DISABLE_DB_MIGRATIONS=true` so migrations only run via the `twenty-migrate` job.
  This reduces cold-start time from several minutes to seconds on subsequent boots.
- **Background jobs.** When Redis is disabled (pg-boss mode), background jobs — email
  sending, webhook delivery, data sync — are processed by the main service. When Redis
  The background worker runs beside the server in the same container and is
  restarted if it stops.
  Inspect jobs:
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```
- **Health path.** The startup probe polls `/healthz` with a 120-second initial delay
  and up to 40 failures (~10 minutes) to accommodate first-boot migrations. The
  liveness probe polls `/healthz` with a 30-second initial delay.
- **`SERVER_URL` is required.** Without it, Twenty generates broken API links, CORS
  errors occur on all API calls, and email invitations fail. Set it via
  `environment_variables`:
  ```bash
  environment_variables = {
    SERVER_URL     = "https://crm.example.com"
    FRONT_BASE_URL = "https://crm.example.com"
  }
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings
specific to or notable for Twenty are listed; every other input is inherited from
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
| `application_name` | `twenty` | Base name for resources. Do not change after first deploy. |
| `display_name` | `Twenty CRM` | Friendly name shown in the Console. |
| `description` | _(set)_ | Service description. |
| `application_version` | `latest` | Twenty image version tag. **Pin to a specific version for production** (e.g., `0.50.0`). |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `1000m` | CPU per instance. 2 vCPU recommended for production. |
| `memory_limit` | `2Gi` | Memory per instance. Raise to `4Gi` for large datasets. |
| `min_instance_count` | `0` | Minimum instances. With `0`, background jobs wait until somebody uses the site. |
| `max_instance_count` | `3` | Maximum instances. |
| `cpu_always_allocated` | `false` | The background worker runs in this container. Set `true` with `min_instance_count = 1` to keep workflows, webhooks and mail sync running between visits. |
| `container_port` | `3000` | Twenty listens on port 3000. Do not change unless using a custom image. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar for Unix socket connections. |
| `execution_environment` | `gen2` | Gen2 required for VPC networking. |
| `container_image_source` | `custom` | `custom` (Cloud Build) or `prebuilt` (existing image URI). |
| `enable_image_mirroring` | `true` | Mirror the Twenty image into Artifact Registry. |
| `traffic_split` | `[]` | Canary/blue-green traffic allocation across revisions. |
| `max_revisions_to_retain` | `7` | How many old revisions to keep. |

### Group 5 — Access & Ingress Control

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in via Identity-Aware Proxy. Useful for internal CRM access. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access through IAP. |
| `ingress_settings` | `all` | Which networks may reach the service (all / internal / LB-only). |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | How outbound traffic is routed through the VPC connector. |

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Plain-text settings. **Set `SERVER_URL` and `FRONT_BASE_URL` here.** |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. Use for `STORAGE_S3_ACCESS_KEY_ID` and `STORAGE_S3_SECRET_ACCESS_KEY` when GCS storage is enabled. |
| `enable_auto_password_rotation` | `false` | Zero-downtime DB password rotation. |
| `rotation_propagation_delay_sec` | `90` | Seconds to wait after rotation before restarting the service. |

### Group 7 — Backup & Restore

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore from a backup on deploy. |
| `restore_data_keys` | `{}` | Only at the first deployment of a site you restore into: the keys of the site that made the backup. See below. |

**Keys after a restore.** Part of what this application keeps is stored under a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `ENCRYPTION_KEY`: the credentials of the accounts connected to Twenty (mail and calendar) and other values it keeps encrypted. It is not in a backup. Each backup notes a fingerprint of it, and a restore into a site with another key stops before it changes anything and says how to go on. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { ENCRYPTION_KEY = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_CloudRun guide, "Keys after a restore".

### Group 8 — CI/CD & Binary Authorization

Standard App_CloudRun Cloud Build / Cloud Deploy integration — see
[App_CloudRun](App_CloudRun.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`, `binauthz_evaluation_mode`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 9 — Custom SQL Scripts

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — run SQL from a GCS bucket after provisioning. See
[App_CloudRun](App_CloudRun.md).

### Group 10 — Domain, CDN, Cloud Armor & Image Retention

| Variable | Default | Description |
|---|---|---|
| `application_domains` | `[]` | Custom hostnames for the external load balancer. Must match `SERVER_URL`. |
| `enable_cdn` | `false` | Enable Cloud CDN on the LB backend. Requires `enable_cloud_armor = true`. |
| `enable_cloud_armor` / `admin_ip_ranges` | off | Attach a WAF policy / restrict privileged access. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(set)_ | Artifact Registry cleanup policy. |

### Group 11 — Storage & Filesystem

| Variable | Default | Description |
|---|---|---|
| `enable_gcs_storage` | `false` | Switch Twenty to the S3-compatible API (`STORAGE_TYPE=s3`) on the storage bucket. Needs HMAC keys. The default uploads mount is then not added. |
| `create_cloud_storage` / `storage_buckets` / `gcs_volumes` | _(set)_ | Additional buckets / GCS Fuse mounts. Your own `gcs_volumes` are added to the default uploads mount. |
| `enable_nfs` | `false` | NFS (Filestore) volume. Not required for Twenty; enable only when using NFS IP as the Redis host. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixed — do not change. Options: `POSTGRES_15`, `POSTGRES_14`, `POSTGRES_13`. |
| `db_name` | `twenty` | Database name. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `twenty` | Application user. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `db_host_env_var_name` / `db_name_env_var_name` / `db_user_env_var_name` / `db_port_env_var_name` / `service_url_env_var_name` | `""` | Optional additional env var names under which connection details are injected. |

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init`, `twenty-migrate`, `twenty-verify`, and `create-admin` jobs. Jobs you add run alongside them; a job with the same name replaces the built-in one. |
| `cron_jobs` | `[]` | Additional recurring Cloud Run jobs triggered by Cloud Scheduler. |
| `additional_services` | `[]` | Additional Cloud Run services. Not needed for background jobs. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` / `startup_probe_config` | HTTP `/healthz`, 120s delay, 40 failures | Probes `/healthz`; allows up to 12 minutes in total, of which the first 120s are a fixed wait at every start. The migrations run before the start in the `twenty-migrate` job. |
| `liveness_probe` / `health_check_config` | HTTP `/healthz`, 30s delay | Liveness probe. |
| `uptime_check_config` | disabled, path `/healthz` | Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Metric alert policies. |

### Group 21 — Redis Cache

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `true` | Enable Redis. Required for Twenty v0.4+; disabling forces pg-boss. |
| `redis_host` | `""` | Redis endpoint. When empty, the NFS VM IP is used (requires `enable_nfs = true`). |
| `redis_port` | `6379` | Redis port. |
| `redis_auth` | `""` | Optional Redis auth password (sensitive). |

### Group 22 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter (requires explicit `organization_id`). |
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
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Monitoring status, channels, uptime checks. |
| `initialization_jobs` | Names of the setup jobs. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details. |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | CI/CD repo details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `SERVER_URL` / `FRONT_BASE_URL` (in `environment_variables`) | public URL of deployment | Critical | API links are broken, CORS errors block all requests, email invitations fail. Set before first use. |
| `database_type` | `POSTGRES_15` | Critical | Twenty requires PostgreSQL; MySQL or `NONE` breaks schema migrations and startup. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `enable_cloudsql_volume` | `true` | Critical | Twenty connects via the Auth Proxy Unix socket; disabling removes the socket and breaks all DB connections. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. Restores only into an empty database. On a running site the import stops, nothing is changed, and the update fails. |
| `APP_SECRET` / `ENCRYPTION_KEY` (auto-generated) | do not rotate manually | Critical | Rotating the secret invalidates all active JWT sessions, immediately logging out every user. |
| `enable_redis` | `true` (required in v0.4+) | High | Without Redis, Twenty v0.4+ fails to start; session and cache storage are hardcoded to Redis. |
| `redis_host` | explicit host or `enable_nfs = true` | High | When `enable_redis = true` and `redis_host` is empty with no NFS VM, the Redis URL is empty and Twenty fails to connect. |
| `create_cloud_storage` | `true` | High | With `false` the module creates no bucket but still mounts `gcs-<application_name><prefix>-storage` for uploaded files. Without a bucket of that name the site does not start (from the code, not tested). |
| `STORAGE_S3_ACCESS_KEY_ID` / `SECRET_ACCESS_KEY` | via `secret_environment_variables` | High | When GCS storage is enabled, HMAC keys are not auto-generated; all file operations fail without them. |
| `memory_limit` | `2Gi` | High | Below 1 GiB the Node.js process is OOM-killed under load. |
| `application_version` | pinned version (e.g., `0.50.0`) | High | `latest` resolves to a different image on each Cloud Build run, making rollbacks unpredictable. |
| `container_port` | `3000` | High | Twenty's server listens on port 3000; any other value causes health checks to fail permanently. |
| `startup_probe` | HTTP `/healthz`, generous timeout | High | Too short a window stops the server before it is ready. The migrations run in the `twenty-migrate` job before that. |
| `min_instance_count` | `1` | High | `0` stops background jobs while nobody uses the site, and adds cold starts. |
| `cpu_always_allocated` | `true` if you rely on workflows or mail sync | High | With the default `false`, workflows, webhooks and mail sync stop between page visits. |
| `enable_iap` / `enable_cloud_armor` | enable for non-public deployments | Medium | The CRM interface is otherwise publicly reachable. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Medium | When Memorystore Redis is used, its private IP may require `ALL_TRAFFIC` for routing. |
| `organization_id` | set explicitly for VPC-SC | Medium | VPC-SC perimeter is not activated without this — `enable_vpc_sc = true` has no effect. |

---

For the foundation behaviour referenced throughout — service identity, scaling and
concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC-SC, backups, and image mirroring — see **[App_CloudRun](App_CloudRun.md)**. Twenty-
specific application configuration shared with the GKE variant is described in
**[Twenty_Common](Twenty_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Twenty on Cloud Run](../labs/Twenty_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Twenty CRM on GKE Autopilot](Twenty_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [Twenty Common — Shared Application Configuration](Twenty_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [Cal.com on Google Cloud Run](CalCom_CloudRun.md), [Listmonk on Google Cloud Run](Listmonk_CloudRun.md), [Chatwoot on Google Cloud Run](Chatwoot_CloudRun.md), [Metabase on Google Cloud Run](Metabase_CloudRun.md) in the **CRM & Sales Operations** solution.
