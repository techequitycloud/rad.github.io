---
title: "LangFlow on Google Cloud Run"
description: "Configuration reference for deploying LangFlow on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# LangFlow on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/LangFlow_CloudRun.png" alt="LangFlow on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

LangFlow is an open-source, low-code visual builder for AI agents and workflows,
built on LangChain — you assemble language-model chains, RAG pipelines, and agents by
dragging and wiring components on a canvas, then expose them as APIs. This module
deploys LangFlow on **Cloud Run v2** on top of the [App_CloudRun](App_CloudRun.md)
foundation, which provisions and manages the shared Google Cloud infrastructure.

This guide focuses on the cloud services LangFlow uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics common to
every Cloud Run application — service identity, ingress and load balancing, scaling
and concurrency, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls,
backups, and the deployment lifecycle — refer to the
[App_CloudRun foundation guide](App_CloudRun.md) rather than repeating them here.

---

## What LangFlow costs on RAD, and how that compares

**LangFlow on RAD's Cloud Run module costs about US$84 a month in a Google Cloud project you own, plus a one-off 75-credit (US$7.50) module fee.** LangFlow itself is free and open source, so this is the infrastructure cost of your own canvas, on top of whatever the LLM providers you wire into it charge separately. If you only need it occasionally — prototyping a flow, a workshop — a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that US$84 becomes a few dollars a month instead. See **Pause it for free**, below.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 75 credits (US$7.50 at the top-up price) | 67.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$84 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **67 credits a day**, about 2,010 a month (about US$201 at the top-up price) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project
RAD manages, the database, file server and network are shared by every
application in the project, so a second application does not add a second
database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| Cloud Run, 1x vCPU / 2 GiB (scaleToZero) | US$13.16 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| NFS/cache file server (small VM) | US$13.43 |
| Cloud NAT and networking | US$5.00 |
| Cloud Storage (add-ons, backups) | US$1.00 |
| **Total** | **about US$84** |

### How it compares

- **DataStax, which maintains LangFlow, offers a free hosted cloud account**, but publishes no fixed monthly price for it — it is usage/credit-based rather than a flat subscription, so we don't quote a number here.
- **Sized to LangFlow's own 1 vCPU/2 GiB plus its shared file server, a Hetzner CPX22 or DigitalOcean 2 vCPU/4 GB Droplet (about US$24/month)** could run LangFlow and Postgres together for less in cash terms — but you then run Postgres, backups, security patches and the file store yourself.
- Either way, the LLM provider calls LangFlow makes are billed separately by whichever model you wire in, on both RAD and a self-managed box.
- See the [GKE guide](LangFlow_GKE.md) for a deployment that stays available continuously.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If LangFlow runs in **a project RAD manages for you**, you have a second option that
goes well beyond scaling to zero: **delete the whole project, and restore it within
30 days for close to nothing.** This suits LangFlow you only need occasionally — a
course project, a demo, a short-lived evaluation — far better than running it
continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then
  asks Google to delete the project. Google does not remove the project
  immediately: it keeps it, recoverable, for 30 days. Because billing is already
  unlinked, nothing is charged while it waits. Unlike deleting one module, this does
  not tear down Cloud SQL, any VM or LangFlow's own compute one by one — the whole
  project, and everything in it, simply stops.
- **Restoring is a check, not a rebuild.** Within 30 days, the
  project's owner can restore it. RAD asks Google to undelete the project and
  reattaches its billing account, then asks you to run **Update** on each
  deployment to confirm everything came back. Because nothing was individually
  destroyed, that Update finds the same resources already there — it is a check,
  not a rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **What this needs.** You must own the project (not a bring-your-own one RAD only
  manages billing for), and you restore it yourself within the 30 days — after
  that, Google deletes it for good. Restoring is admitted like creating a new
  project: your purchased credit balance must still clear the tier's floor (100
  credits for the sandbox tier most study and demo use fits). Google says most
  services are fully working again within 36 hours of a restore.
- **One real gap: the backup bucket does not survive.** LangFlow's nightly backups are
  written to a bucket inside the project, and that bucket keeps deleted objects for only 7
  days (Cloud Storage soft delete, as the module sets it), so do not count on it once you
  delete the project — even though the project itself is recoverable for 30 days. If you've
  customised LangFlow and want to keep that work, copy a backup out (to Google Drive, or a
  bucket outside the project) before you delete, the same as the redeploy workflow below.
  For a default installation with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

Cloud Run already scales to zero between requests. The option above only applies to a RAD-managed project; **in your
own project, or once the 30-day window has passed, the way to stop paying is to
delete the deployment and deploy it again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included): 75 credits (US$7.50), because RAD
  recreates the project and shared services before LangFlow. Deleting saves money
  only once LangFlow would otherwise sit unused for about three days
  or more, both in your own project (about US$2.79 a day) and in
  a RAD-managed one (67 credits a day).
- **Delete everything LangFlow uses.** Most of the running cost is usually the database and the shared file/cache VM. They stop only when nothing else in the project uses it, so deleting LangFlow while something else shares the project saves only LangFlow's own compute part.
- **Keep your data first.** Nightly backups go to a bucket inside the deployment
  and are deleted with it, so copy the latest backup out before deleting if you
  want to keep it.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a LangFlow session for a class. Each
  participant gets LangFlow in their own Google Cloud project for 15 minutes to 24
  hours, within an allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place
  up front, or each participant pays for their own. Everything is deleted when the
  session ends, and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs LangFlow for a client
  from a ring-fenced wallet it funds, and settles with the client directly. If the
  wallet runs low, billing pauses and the data is kept, so nobody receives an
  unexpected charge. At the end of the engagement the partner hands the project
  over, and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES
and ZAR, by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog
API; RAD fees and the 32-credit daily estimate from
[radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore
projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for
the 30-day recovery window and what it says about Cloud Storage objects without soft
delete. Prices change; check each source before relying on a figure.

## 1. Overview

LangFlow runs as a single Python (FastAPI + React) container on Cloud Run v2. The
deployment wires together a focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Python service on port **7860**, 1 vCPU / 2 GiB by default, serverless autoscaling; scale-to-zero supported |
| Database | Cloud SQL for PostgreSQL 15 | Required — LangFlow persists all flows, components, and credentials in Postgres |
| Object storage | Cloud Storage | A `data` bucket is provisioned by default (`storage_buckets`) but left unmounted (`gcs_volumes = []`) — LangFlow keeps all application state in PostgreSQL |
| Cache & queue | Redis (optional) | Not required by LangFlow; wired for forward compatibility only |
| Secrets | Secret Manager | Auto-generated `LANGFLOW_SECRET_KEY` and `LANGFLOW_SUPERUSER_PASSWORD`; database password |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL; optional external HTTPS load balancer + custom domain |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** The database engine is fixed by the shared
  application layer (`database_type = "POSTGRES_15"`); selecting any other engine
  breaks startup.
- **`LANGFLOW_SECRET_KEY` is generated automatically** and stored in Secret Manager.
  It encrypts every stored credential embedded in a flow. It must never be rotated
  after first boot — rotating it permanently breaks all stored credentials, which
  then have to be re-entered in each flow.
- **The admin account is provisioned from a generated password.**
  `LANGFLOW_AUTO_LOGIN = "false"` turns on authentication; LangFlow creates the initial
  admin (`admin` by default) using the `LANGFLOW_SUPERUSER_PASSWORD` secret. Retrieve
  it from Secret Manager to log in.
- **Scale-to-zero is enabled by default** (`min_instance_count = 0`). Cold starts add
  several seconds of latency — plus first-boot Alembic migrations on a fresh instance.
  Set `min_instance_count = 1` to keep the canvas warm for interactive editing.
- **`max_instance_count = 1` by default.** LangFlow keeps in-process session and flow
  state; run a single instance unless you have externalised state and understand the
  implications.
- **Public ingress by default.** `ingress_settings = "all"` exposes the `run.app` URL.
  Enabling IAP places Google sign-in in front of the whole service, including its API.
- **NFS holds uploads, and the default GCS bucket is unmounted.** Flows, users and
  credentials live in PostgreSQL; NFS is on by default (`enable_nfs = true`, mounted at
  `/data` as LangFlow's config directory, where uploaded files are kept) and must stay
  on, while the auto-provisioned `data` bucket is not mounted into the container (`gcs_volumes = []`) — it exists for you to wire up only
  if a custom component needs object storage.
- **`LANGFLOW_DATABASE_URL` is composed at runtime** by the container entrypoint from
  the injected `DB_*` variables (TCP DSN, `sslmode=require` on Cloud Run) — you do not
  set it yourself.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names are
reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the LangFlow service

LangFlow runs as a Cloud Run v2 service that autoscales by request load between the
minimum and maximum instance counts. Each deployment creates an immutable revision;
traffic can be split across revisions for safe rollouts.

- **Console:** Cloud Run → select the service for revisions, traffic, logs, and
  metrics.
- **CLI:**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION" \
    --filter="metadata.name~langflow"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

See [App_CloudRun](App_CloudRun.md) for scaling, concurrency, execution
environment, and traffic splitting.

### B. Cloud SQL for PostgreSQL 15

LangFlow stores all application data (flows, components, credentials, run history,
users) in a managed Cloud SQL for PostgreSQL 15 instance. The service connects
privately over the instance **private IP** (the entrypoint composes a TCP DSN with
`sslmode=require`); the Cloud SQL Auth Proxy Unix socket is also mounted. On first
deploy an initialization Job creates the application database, role, and grants.

- **Console:** SQL → select the instance for connections, backups, flags, metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT" --filter="name~langflow"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database, user, and password secret are in the
[Outputs](#5-outputs). See [App_CloudRun](App_CloudRun.md) for the
connection model, backups, and password rotation.

### C. Redis (optional — not used by LangFlow)

Redis is **disabled by default** and LangFlow does not require it; the `enable_redis`
inputs are wired for forward compatibility only. Leave `enable_redis = false` unless a
future feature needs it.

- **CLI (only if enabled):**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### D. Secret Manager

Two secrets are generated automatically and stored in Secret Manager:
`LANGFLOW_SECRET_KEY` (encrypts all stored credentials) and
`LANGFLOW_SUPERUSER_PASSWORD` (the initial admin login password). The database
password is managed separately by the foundation.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~langflow"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md) for injection and rotation details.

### E. Networking & ingress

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

### F. Cloud Logging & Monitoring

Container logs flow to Cloud Logging; Cloud Run and Cloud SQL metrics flow to Cloud
Monitoring, with optional uptime checks and alert policies.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. LangFlow Application Behaviour

- **First-deploy database setup.** An initialization Job (`db-init`) runs the
  Foundation's generic `db-init.sh` script using `postgres:15-alpine`. It waits for
  PostgreSQL, then idempotently creates the application role and database, sets
  ownership, and grants privileges on the database. It is safe to re-run.
- **Schema migrations on start.** LangFlow runs its **Alembic migrations on every
  container start**, so the tables are created and upgraded by the application itself —
  the `db-init` job only handles role/database/grants. Allow extra time on first boot.
- **`LANGFLOW_SECRET_KEY` is immutable after first boot.** It is generated once and
  written to Secret Manager. Changing it permanently breaks every stored credential
  embedded in a flow; they can no longer be decrypted. Only rotate during a planned
  maintenance window with a plan to re-enter credentials.
- **Initial admin account.** With `LANGFLOW_AUTO_LOGIN = "false"`, LangFlow creates the
  superuser (`admin` by default, set via `langflow_username`) using the
  `LANGFLOW_SUPERUSER_PASSWORD` secret. Retrieve the password and log in:
  ```bash
  gcloud secrets versions access latest \
    --secret=<langflow-password-secret> --project "$PROJECT"
  ```
- **Database URL is composed at runtime.** The entrypoint builds `LANGFLOW_DATABASE_URL`
  from the injected `DB_*` vars over TCP (`DB_IP`, `sslmode=require` on Cloud Run) — do
  not set it manually unless you intend to override the whole DSN.
- **Health path.** Startup and liveness probes target **`/health`**, LangFlow's public
  liveness endpoint that returns `200` once the server is up. The default startup probe
  allows a 60-second initial delay plus a 60 × 10s (600s) failure window to cover
  first-boot component loading and Alembic migrations.
- **Inspect job execution:**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings
specific to or notable for LangFlow are listed; every other input is inherited from
[App_CloudRun](App_CloudRun.md) with its standard behaviour.

### Group 1 — Project & Identity

| Variable | Default | Description |
|---|---|---|
| `project_id` | _(required)_ | Target Google Cloud project. |
| `region` | `us-central1` | Region for the service and regional resources. |

All other inputs follow standard App_CloudRun behaviour.

### Group 2 — Deployment Environment

| Variable | Default | Description |
|---|---|---|
| `tenant_id` | `demo` | Short suffix that makes resource names unique per environment. |
| `support_users` | `[]` | Emails granted project access and monitoring alerts. |
| `resource_labels` | `{}` | Labels applied to all resources. |

All other inputs follow standard App_CloudRun behaviour.

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `langflow` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `LangFlow` | Human-readable name shown in the Console. |
| `application_version` | `latest` | LangFlow image version tag; pins base image `1.10.2` when `latest`. Pin explicitly in production. |
| `langflow_username` | `admin` | Initial superuser (admin) username; the password is auto-generated in Secret Manager. |

All other inputs follow standard App_CloudRun behaviour.

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_image_source` | `custom` | LangFlow is built from the wrapped image via Cloud Build. |
| `cpu_limit` | `1000m` | CPU per instance. |
| `memory_limit` | `2Gi` | Memory per instance; keep ≥ 1 GiB for the Python runtime. |
| `min_instance_count` | `0` | `0` enables scale-to-zero; set `1` to keep the canvas warm. |
| `max_instance_count` | `1` | Keep at `1` — LangFlow holds in-process state. |
| `container_port` | `7860` | LangFlow listens on port 7860. |
| `execution_environment` | `gen2` | Gen2 required for NFS/GCS Fuse mounts. |
| `timeout_seconds` | `300` | Maximum request duration (0–3600 seconds). |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy socket mount. |
| `enable_image_mirroring` | `true` | Mirrors the container image into Artifact Registry before deployment. |

All other inputs follow standard App_CloudRun behaviour.

### Group 5 — Access & Networking

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | `all` exposes the public `run.app` URL. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Route only RFC 1918 traffic via VPC. |
| `enable_iap` | `false` | Require Google sign-in in front of the whole service. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access through IAP. |

All other inputs follow standard App_CloudRun behaviour.

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings merged over the LangFlow defaults. Do not set `LANGFLOW_SECRET_KEY`, `LANGFLOW_SUPERUSER_PASSWORD`, or `LANGFLOW_DATABASE_URL` here. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name (e.g. LLM provider API keys). |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency. |

All other inputs follow standard App_CloudRun behaviour.

### Group 7 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated Cloud SQL backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore from a backup on deploy. |
| `restore_data_keys` | `{}` | Only at the first deployment of a site you restore into: the keys of the site that made the backup. See below. |

**Keys after a restore.** Part of what this application keeps is stored under a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `LANGFLOW_SECRET_KEY`: the credentials and API keys saved in LangFlow (global variables, keys in flows). It is not in a backup made since this version; older ones hold it, see below. Each backup notes a fingerprint of it, and a restore into a site with another key stops before it changes anything and says how to go on. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { LANGFLOW_SECRET_KEY = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_CloudRun guide, "Keys after a restore".

**Older backups hold the key.** LangFlow writes its key in plain text into the file `secret_key` among its data, and backups made
before this version copied it. The key is in such an archive as `nfs_files/secret_key`, beside the
database: whoever can read the archive can open every credential saved in LangFlow. Backups made since leave this one file
out, and the log of the backup job says so; LangFlow makes the file again at its next start. For the older ones:

- See which archives hold it: `gcloud storage cat gs://BUCKET/backups/backup-TIME.tar.gz | tar -tz | grep nfs_files/secret_key`
- Limit who can read the backups bucket, and any place you copied an archive to.
- Make a new backup first. Then delete the older archives you no longer need:
  `gcloud storage rm gs://BUCKET/backups/backup-TIME.tar.gz`. A deleted archive can still be brought back for a while,
  because the bucket keeps deleted files. The backup job also removes archives older than `backup_retention_days`,
  but it always keeps the newest three.
- If somebody who should not have read an archive may have done so, change the passwords and tokens of the accounts
  saved in LangFlow. Do not change `LANGFLOW_SECRET_KEY` itself: what is saved under it could no longer be read.

All other inputs follow standard App_CloudRun behaviour.

### Group 8 — CI/CD & Binary Authorization

Standard App_CloudRun Cloud Build / Cloud Deploy integration — see
[App_CloudRun](App_CloudRun.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 9 — Custom SQL Scripts & Initialization

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — run SQL from a GCS bucket after provisioning. See
[App_CloudRun](App_CloudRun.md).

### Group 10 — Load Balancer, CDN & Image Retention

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provision Global HTTPS LB + Cloud Armor WAF. |
| `admin_ip_ranges` | `[]` | CIDR ranges exempted from WAF rules. |
| `application_domains` | `[]` | Custom domain names for the HTTPS LB. |
| `enable_cdn` | `false` | Enable Cloud CDN on the HTTPS LB backend. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(set)_ | Artifact Registry cleanup policy. |

All other inputs follow standard App_CloudRun behaviour.

### Group 11 — Storage & Filesystem

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Create GCS buckets defined in `storage_buckets`. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | One `data` bucket is declared by default; extend the list for custom components. |
| `enable_nfs` | `true` | Must stay `true` on Cloud Run: the mount is LangFlow's config directory, where uploaded files live. Flows, users and credentials are in Cloud SQL either way. |
| `nfs_mount_path` | `/data` | Mount path inside the container (when NFS is enabled). |
| `gcs_volumes` | `[]` | GCS Fuse volume mounts (requires gen2). |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

All other inputs follow standard App_CloudRun behaviour.

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixed — LangFlow requires PostgreSQL 15. |
| `application_database_name` | `langflowdb` | PostgreSQL database name. Immutable after first deploy. |
| `application_database_user` | `langflowuser` | Application database user. Password auto-generated in Secret Manager. |
| `database_password_length` | `32` | Generated password length. |
| `enable_postgres_extensions` / `postgres_extensions` | off | Optional Postgres extensions. |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off | DB password rotation. |

All other inputs follow standard App_CloudRun behaviour.

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[{ name = "db-init", image = "postgres:15-alpine", script_path = "scripts/db-init.sh", execute_on_apply = true }]` | Built-in job that creates the application role, database, and grants on first deploy. Jobs you add run alongside the built-in ones; a job with the same name replaces the built-in one. |
| `cron_jobs` | `[]` | Scheduled Cloud Run jobs (none required by LangFlow). |
| `additional_services` | `[]` | Sidecar/helper services deployed alongside LangFlow. |

All other inputs follow standard App_CloudRun behaviour.

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/health`, 60s delay, 60 × 10s failure window | Startup probe. The generous 600s window past the 60s delay accounts for LangFlow's first boot (loading all components + seeding starter projects before uvicorn binds — 2–4 minutes) as well as first-boot Alembic migrations. |
| `liveness_probe` | HTTP `/health`, 30s delay | Liveness probe. |
| `startup_probe_config` | HTTP `/health`, enabled | App_CloudRun-level structured probe (parallel to `startup_probe`, which is passed to LangFlow_Common). |
| `health_check_config` | HTTP `/health`, enabled | App_CloudRun-level structured liveness probe (parallel to `liveness_probe`). |
| `uptime_check_config` | disabled | Cloud Monitoring uptime check; enable for production monitoring. |
| `alert_policies` | `[]` | Metric alert policies. |

All other inputs follow standard App_CloudRun behaviour.

### Group 21 — Redis Cache (optional)

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | Not used by LangFlow; wired for forward compatibility only. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | Redis connection settings (only if enabled). |

All other inputs follow standard App_CloudRun behaviour.

### Group 22 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter (requires `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | Access level CIDRs / dry-run mode. |
| `enable_audit_logging` | `false` | Detailed Cloud Audit Logs. |

All other inputs follow standard App_CloudRun behaviour.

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
| `database_host` / `database_port` | DB endpoint / port. |
| `storage_buckets` | Created Cloud Storage buckets (a `data` bucket by default). |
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
| `admin_password_secret` | Secret Manager secret with the generated first password of the administrator (user name: langflow_username, default admin). |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_CloudRun](App_CloudRun.md) foundation engine, which validates values *and combinations* at plan time — IAP with no authorized identities, a `gen1` runtime with NFS/GCS mounts, a `database_type` that does not match an enabled extension, an out-of-range `redis_port`/`backup_retention_days`, and more. Invalid configuration fails the **plan** with a clear, named error before any resource is created, so most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `LANGFLOW_SECRET_KEY` (auto-generated) | Never rotate after first boot | Critical | Rotating it permanently breaks every stored credential embedded in a flow — they cannot be decrypted and must be re-entered. |
| `application_database_name` / `application_database_user` | Set once | Critical | Immutable after first deploy; renaming recreates the DB/user and destroys all flows and credentials. |
| `database_type` | `POSTGRES_15` | Critical | LangFlow requires PostgreSQL 15; any other engine breaks startup. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid backup source fails the import job. |
| `LANGFLOW_SUPERUSER_PASSWORD` (auto-generated) | Retrieve from Secret Manager | High | This is the admin login; losing it means no way to sign in until it is reset. |
| `memory_limit` | `2Gi` | High | Values below 1 GiB risk OOM kills for the Python runtime under load. |
| `max_instance_count` | `1` | High | LangFlow keeps in-process session/flow state; scaling beyond 1 splits state across instances and causes inconsistent behaviour. |
| `enable_iap` | only when API auth not needed externally | High | IAP puts Google sign-in in front of the whole service, including its programmatic API. |
| `container_port` | `7860` | High | LangFlow listens on 7860; a mismatched port fails all health probes. |
| `min_instance_count` | `1` for interactive use | Medium | Scale-to-zero (`0`) adds cold-start latency plus first-boot migration time on a fresh instance. |
| `enable_cloudsql_volume` | `true` | Medium | Disabling removes the socket mount; the entrypoint then relies solely on the private-IP TCP path. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |
| `enable_cloud_armor` | enable for production | Medium | The UI and API are publicly reachable without WAF protection. |

---

For the foundation behaviour referenced throughout — service identity, scaling and
concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image building — see
**[App_CloudRun](App_CloudRun.md)**. LangFlow-specific application configuration shared
with the GKE variant is described in **[LangFlow_Common](LangFlow_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: LangFlow on Cloud Run](../labs/LangFlow_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [LangFlow on GKE Autopilot](LangFlow_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [LangFlow Common — Shared Application Configuration](LangFlow_Common.md) — the configuration shared by both deployment targets.
