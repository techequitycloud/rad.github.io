---
title: "Grafana on Google Cloud Run"
description: "Configuration reference for deploying Grafana on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Grafana on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Grafana_CloudRun.png" alt="Grafana on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Grafana is the world's leading open-source observability and analytics platform,
used by 10M+ users at organisations including NASA, CERN, and Goldman Sachs. It
provides unified dashboards, alerting, and visualisation for metrics, logs, and
traces from over 100 data sources. This module deploys Grafana on **Cloud Run v2**
on top of the [App_CloudRun](App_CloudRun.md) foundation, which provisions and
manages the shared Google Cloud infrastructure.

This guide focuses on the cloud services Grafana uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics common to
every Cloud Run application — service identity, ingress and load balancing, scaling
and concurrency, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service
Controls, backups, and the deployment lifecycle — refer to the
[App_CloudRun foundation guide](App_CloudRun.md) rather than repeating them here.

---

## What Grafana costs on RAD, and how that compares

**Running Grafana on Cloud Run in your own Google Cloud project costs about $70.19/month in Google Cloud charges**, on top of a one-off 75-credit RAD module fee charged once at deploy time. Grafana is unusual on this list in having its own official hosted SaaS, run by Grafana Labs itself, which makes a direct comparison possible rather than a generic one. In a RAD-managed project the module fee drops to 67.5 credits (10% lower) and the running cost is metered hourly in credits instead of billed directly by Google — see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below for the one RAD-managed advantage a self-hosted VPS cannot match — or see the [GKE guide](Grafana_GKE.md) if you'd rather run it on Kubernetes.

### What you pay on RAD

| | Own project | RAD-managed project |
|---|---|---|
| Module fee (one-off) | 75 credits | 67.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | $70.19/month, billed by Google at list price | ~61 credits/day, metered at list price plus RAD's margin |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 2 GiB (scaleToZero) | $13.16 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | $51.02 |
| Cloud NAT and networking | $5.00 |
| Cloud Storage (add-ons, backups) | $1.00 |
| **Total** | **$70.19** |

### How it compares

- **Grafana Cloud's Free tier is $0/month** (usage-capped, 14-day retention), and its lowest paid tier, **Pro, starts at $19/month as a platform fee** plus usage-based charges on top (for example metrics billed from $6.50 per 1,000 series beyond the included allowance) — verified from Grafana's own pricing page, 8 October 2026.
- RAD's own-project running cost here is dashboards plus a dedicated Postgres database for Grafana's own state, which Grafana Cloud's hosted tiers fold into their usage pricing instead of billing as a separate Cloud SQL instance.
- A self-managed VPS alternative, sized to this module: Hetzner CPX22 (2 vCPU/4GB) runs about $24/mo, a DigitalOcean 2 vCPU/4GB Droplet is the same $24/mo, and a GCP Compute Engine e2-standard-2 (2 vCPU/8GB) is about $49/mo — cheaper than either Grafana Cloud's Pro tier or RAD's managed stack in sticker price, but with no managed backups or patching included.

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
you've customised Grafana and want to keep that work, copy a backup out (to Google Drive, or a
bucket outside the project) before deleting. For a default install with nothing irreplaceable in it,
this does not matter.

### Pay only while you use it, the other way: delete and redeploy

In your own project, or once 30 days have passed on a RAD-managed one, there is no free pause —
deleting removes the resources for good, and bringing Grafana back means redeploying from
scratch. That costs 75 credits (the module fee; builds are included).

Deleting only saves money once Grafana would otherwise sit unused long enough to clear that
redeploy cost against its own running cost — for Grafana, that's about 4 days or
more. Most of that running cost is usually the database (and, where this module uses one, the shared file-server VM or GKE cluster) — those stop only once nothing else in the project uses them, so deleting this app while something else shares the project saves only its own compute share.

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

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; [radmodules.dev/pricing](https://radmodules.dev/pricing) for RAD's own fees and daily-credit estimates; [Google's project delete/restore documentation](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore claims; [https://grafana.com/pricing/](https://grafana.com/pricing/) for the Grafana Cloud figures quoted above, verified 8 October 2026.

## 1. Overview

Grafana runs as a Go container on Cloud Run v2. The deployment wires together a
focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Go service, 1 vCPU / 2 GiB by default, request-based autoscaling |
| Database | Cloud SQL for PostgreSQL 15 | Required — Grafana requires a relational DB; SQLite is unsafe for multi-instance deployments |
| Object storage | Cloud Storage | A `grafana-data` bucket provisioned automatically |
| Optional shared storage | Filestore (NFS) | Disabled by default; enable to share dashboards or plugins across instances |
| Optional cache | Redis | Disabled by default; can be enabled for session storage |
| Secrets | Secret Manager | Database password managed by the foundation; admin credentials injected via env var |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL, optional external HTTPS load balancer + custom domain |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is required.** Grafana persists dashboards, users, alerts, and
  plugin state in a relational database. SQLite uses file locking that breaks under
  concurrent multi-instance writes; the module forces PostgreSQL.
- **`GF_DATABASE_TYPE=postgres` is injected automatically.** Without it Grafana
  falls back to SQLite even when all other `GF_DATABASE_*` variables are present.
- **No database init job is needed.** Grafana auto-migrates its schema on first
  startup when it connects to the provisioned PostgreSQL instance.
- **The admin password is generated** and kept in Secret Manager; the user is `admin`.
- **NFS is disabled by default** (`enable_nfs = false`). Enable it only when
  multiple instances need to share plugins or custom dashboard templates on a shared
  filesystem; requires `execution_environment = "gen2"`.
- **Redis is disabled by default** (`enable_redis = false`). Not required for core
  Grafana function.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names are
reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the Grafana service

Grafana runs as a Cloud Run v2 service that autoscales by request load between the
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

Grafana stores all application data (dashboards, users, organisations, alert rules,
plugin state) in a managed Cloud SQL for PostgreSQL 15 instance. The service
connects privately through the **Cloud SQL Auth Proxy** over a Unix socket. Grafana
auto-migrates its schema on startup — no separate init job is required.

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

### C. Cloud Storage

A dedicated `grafana-data` **Cloud Storage** bucket is provisioned automatically by
Grafana_Common. Additional GCS buckets can be declared via `storage_buckets`, and
GCS Fuse volumes can be mounted into the service via `gcs_volumes` (requires Gen2
execution environment).

- **Console:** Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<grafana-data-bucket>/    # bucket name is in the Outputs
  ```

See [App_CloudRun](App_CloudRun.md) for GCS Fuse, CMEK, and lifecycle
policies.

### D. Filestore (NFS) — optional

When `enable_nfs = true`, a **Filestore** NFS share is provisioned and mounted into
the service. This is useful when multiple instances need to share Grafana plugins or
custom dashboard templates. NFS is disabled by default because Grafana's persistent
state lives in PostgreSQL. Requires Gen2 execution environment.

- **Console:** Filestore → Instances.
- **CLI:**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  ```

### E. Secret Manager

The database password is stored in Secret Manager and injected into the service at
runtime. So is Grafana's first admin password, which the module generates.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md) for injection and rotation details.

### F. Networking & ingress

The service is reachable at its `run.app` URL by default. An external HTTPS load
balancer with a custom domain, Cloud CDN, and Cloud Armor can be layered on.
`ingress_settings` and `vpc_egress_setting` control which traffic sources reach the
service and how outbound traffic is routed.

- **Console:** Cloud Run (service URL); Network services → Load balancing.
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging & Monitoring

Container logs flow to Cloud Logging; Cloud Run and Cloud SQL metrics flow to Cloud
Monitoring. Grafana exposes `/api/health` as its health endpoint, targeted by both
startup and liveness probes, and by an optional uptime check.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Grafana Application Behaviour

- **Schema migration on startup.** Grafana connects to PostgreSQL and applies any
  pending schema migrations on first boot. No separate Cloud Run Job is required.
  The startup probe allows ~150 seconds total tolerance (`initial_delay_seconds=30`,
  `failure_threshold=12`, `period_seconds=10`).
- **Admin credential.** The module generates the password of the user `admin`, keeps it in Secret Manager and hands
  it to Grafana, which uses it only when it first creates the user. A new version of the secret does not change the
  password of a site that exists: change it in Grafana. To read the first password:
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~admin-password"
  gcloud secrets versions access latest --secret=<name from the list> --project "$PROJECT"
  ```
- **The key for passwords saved in data sources.** Grafana encrypts them in its database.
  - **A new site** uses a key of its own. The module generates it and keeps it in the secret that the output
    `data_key_secrets` names. It is not in a backup. Keep its value where you keep copies of your backups, and give it
    to a site you restore into at its first deployment: `restore_data_keys = { GRAFANA_OWN_KEY = "..." }`. With another
    key Grafana does not start, and its log says which key is missing.
  - **A site made before this version** keeps the key built into Grafana's public image, the same on every
    installation, because its passwords were stored under it. Whoever can read its database or a backup of it can get at
    them. So limit who can read the database, the backups bucket and every copy of a backup, and give each data source an
    account that can only read. A backup of such a site can be restored into any site.
  - The log of the container says at every start which of the two is in use (`[grafana-key]`). The choice is
    written into the database once (table `rad_grafana_key`): do not change it by hand.
  - From version 12.4 Grafana has a second key, for tokens such as those of Git Sync, also with a value built into the
    public image. A site with its own key uses that one here too, unless something was already stored under the built-in
    one; the log then says so. A site that kept the built-in key keeps it here as well: do not store a Git Sync token
    on such a site.
  - Do not set `GF_SECURITY_SECRET_KEY` on a site that already has data sources: their passwords can then not be read
    any more, and the page does not say why. Taking the setting out again repairs it, **unless** somebody has run
    `grafana cli admin secrets-migration re-encrypt` or `re-encrypt-data-keys` in between. Those commands do not
    take the old key, and the passwords are then lost and must be entered again.
- **`GF_DATABASE_TYPE` is injected automatically.** The module forces
  `GF_DATABASE_TYPE=postgres` into the environment. Do not override this in
  `environment_variables`.
- **Health endpoint.** Both startup and liveness probes target `/api/health`, which
  returns HTTP 200 when Grafana and its database connection are healthy. An uptime
  check against this path is enabled by default.
- **No scheduled jobs required.** Grafana has no mandatory CronJobs. Optional
  Cloud Scheduler-triggered jobs (e.g. snapshot export, cleanup) can be added via
  `cron_jobs`.
- **GCS Fuse data access.** The `grafana-data` bucket is provisioned automatically;
  it can be mounted as a GCS Fuse volume for direct filesystem access via
  `gcs_volumes`. Inspect scheduled jobs:
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Grafana are listed; every other input is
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
| `application_name` | `grafana` | Base name for resources. Do not change after first deploy. |
| `display_name` | `Grafana Dashboards` | Friendly name shown in the Console. |
| `description` | `Grafana - Open-source observability and analytics platform` | Service description. |
| `application_version` | `13.4.1` | Grafana image version tag. The first start of a newer version migrates the database (11.4.0 to 13.4.1 is tested); the way back is a backup made before. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `1000m` | CPU per instance. |
| `memory_limit` | `2Gi` | Memory per instance; Grafana loads dashboards into memory. |
| `min_instance_count` | `0` | Minimum instances. Scale-to-zero by default — Grafana's core is request/response, so it costs nothing when idle at the price of a cold start. Set to `1` (with `cpu_always_allocated = true`) if you enable in-process unified alerting, which must evaluate rules without an inbound request. |
| `max_instance_count` | `5` | Maximum instances. |
| `container_port` | `3000` | Grafana listens on port 3000. |
| `execution_environment` | `gen2` | Gen2 required for NFS mounts and GCS Fuse. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar for socket connections. |
| `enable_image_mirroring` | `true` | Mirror the Grafana image into Artifact Registry before deploy. |
| `cpu_always_allocated` | `false` | Request-based billing by default. Set `true` only if in-process alert-rule evaluation is enabled, so it can run on schedule without an inbound request. |
| `traffic_split` | `[]` | Split traffic across revisions for staged rollouts. |
| `max_revisions_to_retain` | `7` | How many old revisions to keep. |

### Group 5 — Access & Ingress Control

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | Which networks may reach the service (`all` / `internal` / `internal-and-cloud-load-balancing`). |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | How outbound traffic is routed through the VPC connector. |
| `enable_iap` | `false` | Require Google sign-in via Identity-Aware Proxy. Strongly recommended for internal deployments. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access through IAP. |

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret `GF_*` settings. `GF_DATABASE_TYPE=postgres` is injected automatically — do not override. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. The admin password is there already. Do not set `GF_SECURITY_SECRET_KEY` on a site that has data sources, see section 3. |
| `secret_propagation_delay` / `secret_rotation_period` | _(set)_ | Replication wait / rotation cadence. |

### Group 7 — Backup & Restore

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore a backup during deployment, only into an empty database. Set back to `false` afterwards. |
| `restore_data_keys` | `{}` | Only at the first deployment of a site you restore into: the key of the site that made the backup, see section 3. |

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
| `enable_cdn` | `false` | Enable Cloud CDN on the LB backend. |
| `enable_cloud_armor` / `admin_ip_ranges` | off | Attach a WAF policy / restrict privileged access. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(set)_ | Artifact Registry cleanup policy. |

### Group 11 — Storage & Filesystem

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provision the GCS buckets declared in `storage_buckets`. |
| `storage_buckets` | `[]` | Additional buckets (the `grafana-data` bucket is always created). |
| `enable_nfs` | `false` | Shared Filestore volume — enable when instances need to share plugins or templates. Requires Gen2. |
| `nfs_mount_path` | `/mnt/nfs` | Mount path inside the container. |
| `gcs_volumes` | `[]` | GCS Fuse volume mounts (requires Gen2). |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixed — do not change; PostgreSQL is required. |
| `db_name` | `grafana` | Database name. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `grafana` | Application user. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off | DB password rotation. |
| `db_host_env_var_name` / `db_name_env_var_name` / `db_user_env_var_name` / `db_port_env_var_name` / `service_url_env_var_name` | `""` | Additional env var names under which connection details are exposed. |

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty — Grafana auto-migrates its schema on startup. |
| `cron_jobs` | `[]` | Optional recurring Cloud Run Jobs triggered by Cloud Scheduler. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | `/api/health`, HTTP, 30s delay, 12 failures | HTTP startup probe against Grafana's health endpoint. |
| `liveness_probe` | `/api/health`, HTTP, 60s delay, 3 failures | Liveness probe. |
| `uptime_check_config` | disabled, `/api/health` | Cloud Monitoring uptime check. Enable for production monitoring. |
| `alert_policies` | `[]` | Metric alert policies. |

### Group 21 — Redis Cache

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | Enable Redis for session storage. Disabled by default — not required for core function. |
| `redis_host` | `""` | Redis endpoint. Leave blank to use the NFS server IP when NFS is enabled. |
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
| `database_host` / `database_port` | DB endpoint / port. |
| `storage_buckets` | Created Cloud Storage buckets (includes the `grafana-data` bucket). |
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
| `admin_password_secret` | Secret Manager secret with the generated first password of the administrator (user name: admin). |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| Admin password | generated by the module | Info | In Secret Manager; read it there for the first sign-in, then change it in Grafana. |
| `GF_AUTH_ANONYMOUS_ENABLED` (via `environment_variables`) | `false` (default) | Critical | Setting to `"true"` exposes all dashboards to unauthenticated users. |
| `database_type` | `POSTGRES_15` | Critical | PostgreSQL is required; overriding to SQLite causes data loss on every new revision — the SQLite file lives on ephemeral disk. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. |
| `GF_SERVER_ROOT_URL` (via `environment_variables`) | leave unset | Medium | The module gives Grafana the address of the site, for the links in alerts, invitations and sign-in through a provider, and marks the session cookie Secure on https. Set it only when people reach the site at another address than the output `service_url`. The log says which one is used (`[grafana-address]`). |
| `enable_iap` | `true` for internal | High | Without IAP the Grafana login page is publicly reachable on the internet. |
| `memory_limit` | `2Gi` | High | Below 512Mi Grafana OOMs on startup with large dashboard sets. |
| `min_instance_count` | `1` | High | Scale-to-zero adds cold-start latency and risks missed alert evaluations during the startup window. |
| `max_instance_count` | `1`–`3` | Medium | Multiple instances share PostgreSQL but not in-memory alert state — alerts can fire duplicates. |
| `enable_redis` | `false` (default) | Low | Enabling without a valid `redis_host` raises a validation error at plan time. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |
| `ingress_settings` | `internal-and-cloud-load-balancing` for private | High | The default `all` allows traffic from any source; restrict for internal-only deployments. |

---

For the foundation behaviour referenced throughout — service identity, scaling and
concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_CloudRun](App_CloudRun.md)**. Grafana-specific application configuration shared
with the GKE variant is described in **[Grafana_Common](Grafana_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Grafana on Cloud Run](../labs/Grafana_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Grafana on GKE Autopilot](Grafana_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [Grafana Common — Shared Application Configuration](Grafana_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [VictoriaMetrics on GKE Autopilot](VictoriaMetrics_GKE.md), [Loki on Google Cloud Run](Loki_CloudRun.md), [Uptime Kuma on Google Cloud Run](UptimeKuma_CloudRun.md), [GlitchTip on Google Cloud Run](GlitchTip_CloudRun.md) in the **Observability & On-call** solution.
