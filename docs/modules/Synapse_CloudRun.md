---
title: "Synapse on Google Cloud Run"
description: "Configuration reference for deploying Synapse on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Synapse on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Synapse_CloudRun.png" alt="Synapse on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Synapse is the reference [Matrix](https://matrix.org/) homeserver — the open-source,
Apache 2.0-licensed Python server for the Matrix protocol, an open standard for
decentralized, federated real-time communication (secure chat and VoIP). This module
deploys Synapse on **Cloud Run v2** on top of the [App_CloudRun](App_CloudRun.md)
foundation, which provisions and manages the shared Google Cloud infrastructure. Users
connect to the homeserver with a Matrix client such as the [Element](https://element.io/)
web app.

This guide focuses on the cloud services Synapse uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics common to
every Cloud Run application — service identity, ingress and load balancing, scaling and
concurrency, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls,
backups, and the deployment lifecycle — refer to the
[App_CloudRun foundation guide](App_CloudRun.md) rather than repeating them here.

---

## What Synapse costs on RAD, and how that compares

**Synapse on RAD's Cloud Run module costs about US$180.87 a month in a Google Cloud project you own, with a one-time 300-credit module fee (US$30, or 270 credits in a RAD-managed project, 10% lower).** This configuration keeps the service running continuously rather than scaling to zero, since a federated chat homeserver needs to stay reachable for incoming federation traffic at any time — which is most of why this is RAD's more expensive messaging module. GKE Autopilot is the lower-cost option; see the [GKE guide](Synapse_GKE.md), at about US$149.81 a month with a correspondingly lower module fee. If you only need a homeserver occasionally — a short-lived community, a test federation — a RAD-managed project can be deleted and restored within 30 days at no extra charge instead of paying for it to sit idle. See **Pause it for free**, below. Figures are as at 8 October 2026; sources are listed at the end of this section.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 300 credits (US$30 at the top-up price) | 270 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$180.87 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **113 credits a day**, about 3,390 a month (about US$339 at the top-up price) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second set of them.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| Cloud Run, 2x vCPU / 4 GiB (alwaysOn) | US$110.42 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| NFS/cache file server (small VM) | US$13.43 |
| Cloud NAT and networking | US$5.00 |
| Cloud Storage (add-ons, backups) | US$1.00 |
| **Total** | **US$180.87** |

### How it compares

- Element's own hosted offering for Matrix (Element Server Suite) does not publish a price — Enterprise and Sovereign tiers are quote-only — so no verified figure is named here.
- A self-managed comparison, sized up for an always-on federated chat server: a GCP Compute Engine e2-standard-2 (2 vCPU/8GB) runs about $49/month, while a 2 vCPU/4GB box from Hetzner or DigitalOcean runs about $24/month — before you add a managed database, backups, TLS and the ongoing work of keeping a federation-facing service patched and monitored around the clock, which RAD's Cloud SQL, Secret Manager and monitoring cover for you.
- Synapse is the heaviest module in this family because it must stay reachable continuously for federation — unlike a dashboard or CMS that can scale to zero between visits, a homeserver has to answer at any hour, which is reflected in the alwaysOn running cost above rather than in the module fee.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Synapse runs in a project RAD manages for you, deleting the whole project unlinks its billing first, then asks Google to delete the project outright — Google's own 30-day recoverable soft delete. Unlike deleting one module, this does not tear down Cloud SQL, the NFS VM or the compute resource one by one: the whole project simply stops, and nothing is charged while it waits, because billing is already unlinked.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

Restoring, within 30 days and only by the project's owner, asks Google to undelete the project and reattaches its billing account, then asks you to run Update on each deployment to confirm everything came back. Because nothing was individually destroyed, that Update finds the same resources already there — it is a check, not a rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.

What this needs: you must own the project (not one RAD only manages billing for), you must restore it yourself within 30 days — after that Google deletes it for good — and restoring is admitted like creating a new project, so your purchased credit balance must still clear the tier's floor (100 credits for the sandbox tier most study/demo use fits). Google says most services are fully working again within 36 hours of a restore.

One real gap: nightly backups are written to a bucket inside the project, and that bucket keeps deleted objects for only 7 days (Cloud Storage soft delete, as the module sets it), so do not count on it once you delete the project — even though the project itself is recoverable for 30 days. If your rooms and message history matter to you, copy a backup out (to Google Drive, or a bucket outside the project) before deleting. For a default install with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

In your own project, or once the 30-day restore window has passed, the alternative is to delete Synapse outright and redeploy it later. A redeploy costs the module fee again (builds are included) — 300 credits (US$30.00) in your own project, or 270 credits in a RAD-managed one.

Deleting saves money only once Synapse would otherwise sit unused long enough to clear that redeploy cost against its own daily running cost — against the own-project total above (about US$6.03 a day), that works out to about 6 days or more, or about 3 days or more in a RAD-managed one (113 credits a day). Most of the running cost here is the always-on Cloud Run instance plus the database and NFS file server; they stop only when nothing else in the project uses them, so deleting Synapse while something else shares the project saves only this app's own compute part.

Keep data first: nightly backups go to a bucket inside the deployment and are deleted with it, so copy the latest backup out before deleting if you want to keep it.

### Lab sessions and Managed Environments

- **Lab sessions, for training:** a trainer runs a session for a class. Each participant gets the app in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own. Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies:** a partner runs the app for a client from a ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low, billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the partner hands the project over and the deployments become the client's own.
- Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR, by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; [radmodules.dev/pricing](https://radmodules.dev/pricing) for RAD's own fees and daily-credit estimates; [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanics. Element Server Suite's pricing page lists tiers but no published figures, so no competitor price is named.

## 1. Overview

Synapse runs as a Python container on Cloud Run v2. The deployment wires together a
focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Python homeserver, 2 vCPU / 4 GiB by default, kept warm (`min_instance_count = 1`) |
| Database | Cloud SQL for PostgreSQL 15 | Required — Synapse does not support MySQL; database **must** use `C` collation |
| Object storage | Cloud Storage | A dedicated data bucket provisioned automatically |
| Persistent files | NFS (Filestore) | Signing key + media repository under the data directory; enabled by default |
| Secrets | Secret Manager | Auto-generated registration shared secret; database password |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL; optional external HTTPS load balancer + custom domain |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory, with `C` collation.** The database engine is fixed by
  the shared application layer, and the first-deploy `db-init` job creates the database
  with `LC_COLLATE='C' LC_CTYPE='C'` — Synapse refuses to start against any other
  collation.
- **Synapse self-manages its schema.** There is no separate migrate job; Synapse creates
  and upgrades its own schema automatically on every start.
- **The start script writes `homeserver.yaml` and the signing key once**, to the shared disk `/data`.
  It never makes a new key for a site with accounts: if the key is missing, or a known site has an
  empty database, Synapse does not start, nothing is changed and the log says what to restore. To go
  on with a new key on purpose, set `SYNAPSE_NEW_SIGNING_KEY = "true"` in `environment_variables`.
- **Set `server_name` before the first deploy.** It is the domain in every user ID
  (`@user:server_name`) and in federation. The default `matrix.local` works only as a private
  server. A site with accounts keeps its name; a different value is then ignored, with a note in the log.
- **Listens on port 8008.** The client + federation HTTP listener is set in the
  generated config; health is served unauthenticated at `/health`.
- **Kept warm, not scaled to zero.** A homeserver maintains federation, background
  retention, and presence between requests, so `min_instance_count = 1` and
  `cpu_always_allocated = true` are the defaults. Scale-to-zero is a poor fit for a
  federating homeserver (a cold instance misses inbound federation traffic).
- **Redis is not used.** Synapse runs a single main process backed entirely by
  PostgreSQL.
- **The administrator is created before the site is public.** On a site without any account, the
  start script creates `admin` with the generated password from the Secret Manager secret ending in
  `-superuser-password`. Nobody can register. Create more users as this administrator, or with
  `register_new_matrix_user` and the registration shared secret.
- **One instance only.** Several Synapse main processes on one database damage it, so the module always
  runs one; `max_instance_count` has no effect.
- **Visitor addresses.** Sign-in limits use the address that Google recorded, so a visitor cannot forge
  it to block other people. The Synapse log goes to Cloud Logging.


---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names are
reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the Synapse service

Synapse runs as a Cloud Run v2 service. Each deployment creates an immutable revision;
traffic can be split across revisions for safe rollouts.

- **Console:** Cloud Run → select the service for revisions, traffic, logs, and metrics.
- **CLI:**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

See [App_CloudRun](App_CloudRun.md) for scaling, concurrency, execution environment, and
traffic splitting.

### B. Cloud SQL for PostgreSQL 15

Synapse stores all homeserver state (accounts, rooms, events, device keys, federation
state) in a managed Cloud SQL for PostgreSQL 15 instance. The service connects privately
through the **Cloud SQL Auth Proxy** over a Unix socket; no public IP is exposed. On
first deploy a `db-init` Job creates the application database **with `C` collation** and
the application user.

- **Console:** SQL → select the instance for connections, backups, flags, metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  # Verify the mandatory collation:
  #   SELECT datname, datcollate, datctype FROM pg_database WHERE datname = '<db-name>';
  ```

The instance name, database, user, and password secret are in the [Outputs](#5-outputs).
See [App_CloudRun](App_CloudRun.md) for the connection model, backups, and password
rotation.

### C. Cloud Storage & the persistent data directory

A dedicated **Cloud Storage** data bucket is provisioned automatically. Synapse's own
runtime state — `homeserver.yaml`, the `conf.d` overrides, the **signing key**, and the
media repository — lives under the data directory (`SYNAPSE_DATA_DIR = /data`), which is
backed by the NFS (Filestore) volume mounted at the configured mount path.

- **Console:** Cloud Storage → Buckets; Filestore → Instances.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  ```

See [App_CloudRun](App_CloudRun.md) for GCS Fuse, NFS, and CMEK options.

### D. Secret Manager

A **registration shared secret** is generated automatically and stored in Secret
Manager; it backs `register_new_matrix_user` for out-of-band account creation. The
database password is managed separately by the foundation.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~synapse"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md) for injection and rotation details.

### E. Networking & ingress

The service is reachable at its `run.app` URL by default. Matrix client and federation
traffic require public reachability, so `ingress_settings = "all"` is the default. An
external HTTPS load balancer with a custom domain (recommended for production), Cloud CDN
for media, and Cloud Armor can be layered on.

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

## 3. Synapse Application Behaviour

- **First-deploy database setup.** A `db-init` Job runs `db-init.sh` using
  `postgres:15-alpine`. It connects through the Cloud SQL Auth Proxy and idempotently
  creates the application role and the database **with `C` collation**
  (`LC_COLLATE='C' LC_CTYPE='C' TEMPLATE template0`), recreating an empty wrong-collation
  database if the foundation created one first. The job is safe to re-run.
- **No migrate job — schema self-managed.** Synapse creates and upgrades its schema on
  every start, so upgrading the application version applies schema changes without a
  separate migration step.
- **The start script writes `homeserver.yaml` and the signing key once**, to the shared disk `/data`.
  It never makes a new key for a site with accounts: if the key is missing, or a known site has an
  empty database, Synapse does not start, nothing is changed and the log says what to restore. To go
  on with a new key on purpose, set `SYNAPSE_NEW_SIGNING_KEY = "true"` in `environment_variables`.
- **Set `server_name` before the first deploy.** It is the domain in every user ID
  (`@user:server_name`) and in federation. The default `matrix.local` works only as a private
  server. A site with accounts keeps its name; a different value is then ignored, with a note in the log.
- **Health path.** The startup and liveness checks ask for `/health`, which answers `OK` without a
  login. Confirm the client API is serving with `GET /_matrix/client/versions`:
  ```bash
  curl -s "$(gcloud run services describe <service-name> --region "$REGION" \
    --format='value(status.url)')/_matrix/client/versions"
  ```
- **The administrator is created before the site is public.** On a site without any account, the
  start script creates `admin` with the generated password from the Secret Manager secret ending in
  `-superuser-password`. Nobody can register. Create more users as this administrator, or with
  `register_new_matrix_user` and the registration shared secret.
- **Create the first admin user** with the Matrix registration tool, using the shared
  secret from Secret Manager:
  ```bash
  register_new_matrix_user -c homeserver.yaml -u admin -a https://<your-domain>
  ```
- **Inspect job execution:**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings
specific to or notable for Synapse are listed; every other input is inherited from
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
| `application_name` | `synapse` | Base name for resources. Do not change after first deploy. |
| `display_name` | `Synapse Helpdesk` | Human-readable name shown in the Console. The packaged default is boilerplate carried over from a helpdesk-app template — override it. |
| `description` | _(set)_ | Service description. |
| `application_version` | `latest` | Synapse image tag; pin to a specific release (e.g. `v1.167.1`) in production. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `2000m` | CPU per instance; 2 vCPU recommended. |
| `memory_limit` | `4Gi` | Memory per instance; **minimum 2 GiB** for reliable operation. |
| `min_instance_count` | `1` | Keeps the homeserver warm for federation and background tasks. Do **not** set `0` for a federating server. |
| `max_instance_count` | `5` | No effect: the module always runs one instance. |
| `server_name` | `matrix.local` | Domain in every user ID. Set it before the first deploy. |
| `cpu_always_allocated` | `true` | Always-allocated CPU so background federation/retention keeps running between requests. |
| `container_port` | `8008` | Synapse's client + federation HTTP listener. |
| `execution_environment` | `gen2` | Gen2 required for NFS/GCS mounts. |
| `timeout_seconds` | `300` | Maximum request duration. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy for socket connections. |
| `container_image_source` | `custom` | Thin custom build `FROM matrixdotorg/synapse`. |
| `enable_image_mirroring` | `true` | Mirror the Synapse base image into Artifact Registry. |

### Group 5 — Access & Ingress Control

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | Required for public Matrix client and federation traffic. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Route only RFC 1918 traffic via VPC. |
| `enable_iap` | `false` | Require Google sign-in. **Blocks federation and external clients** — use only for admin-only/private homeservers. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access through IAP. |

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. Core `SYNAPSE_*` values are set automatically. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |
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

### Group 10 — Load Balancer, CDN & Image Retention

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provision Global HTTPS LB + Cloud Armor WAF. |
| `admin_ip_ranges` | `[]` | CIDR ranges exempted from WAF rules. |
| `application_domains` | `[]` | Custom domain names for the HTTPS load balancer. |
| `enable_cdn` | `false` | Enable Cloud CDN on the HTTPS LB backend (useful for media). |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | Artifact Registry cleanup policy. |

### Group 11 — Storage & Filesystem

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Create the GCS data bucket. |
| `enable_nfs` | `true` | Persistent NFS for the data directory (signing key + media). |
| `nfs_mount_path` | `/data` | Mount path inside the container. |
| `gcs_volumes` | `[]` | GCS Fuse volume mounts (requires gen2). |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `db_name` | `synapse` | PostgreSQL database name. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `synapse` | Application database user. Password auto-generated in Secret Manager. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off | DB password rotation. |

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in job: `db-init` (C-collation database + role). |
| `cron_jobs` | `[]` | Scheduled Cloud Scheduler + Cloud Run Jobs. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/health` 60s delay | Startup probe. |
| `liveness_probe` | HTTP `/health` | Liveness probe. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Optional Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Metric alert policies. |

### Group 21 — Redis

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | Synapse uses a PostgreSQL-backed queue/cache — leave `false` unless externalizing. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | Redis endpoint (only when externalizing). |

### Group 22 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter (requires `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | Access level CIDRs / dry-run mode. |
| `enable_audit_logging` | `false` | Detailed Cloud Audit Logs. |

---

## 5. Outputs

Returned on a successful deployment — the quickest way to locate and explore the running
resources.

| Output | Description |
|---|---|
| `service_name` | Cloud Run service name. |
| `api_url` | Default `run.app` URL of the service. |
| `service_location` | Region the service runs in. |
| `stage_services` | Stage-specific service URLs (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | External HTTPS load balancer IP / URL (when enabled). |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` / `database_user` | Application database name / user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint / port. |
| `storage_buckets` | Created Cloud Storage buckets. |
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

> **Inherited plan-time validation.** This module passes its configuration through the [App_CloudRun](App_CloudRun.md) foundation engine, which validates values *and combinations* at plan time — a read replica without its primary, IAP with no authorized identities, a `gen1` runtime with NFS/GCS mounts, an out-of-range `redis_port`/`backup_retention_days`. Invalid configuration fails the **plan** with a clear, named error before any resource is created, so most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `server_name` | Your domain, before the first deploy | Critical | It is in every user ID and cannot be changed on a site with accounts. `matrix.local` cannot federate. |
| Signing key persistence (`enable_nfs`) | `true` | Critical | Without a persistent `/data`, uploads are lost and Synapse does not start again after a restart. |
| Database collation (`db-init`) | `C` (automatic) | Critical | Synapse refuses to start against any non-`C` collation; do not bypass the `db-init` job. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. |
| `min_instance_count` | `1` | High | Scale-to-zero leaves a federating homeserver cold — it misses inbound federation traffic and background tasks stall. |
| `cpu_always_allocated` | `true` | High | Request-based billing throttles CPU to ~0 between requests, stalling background retention and federation retries. |
| `memory_limit` | `4Gi` (≥ 2 GiB) | High | Below 2 GiB Synapse OOMs under real room/federation load. |
| `ingress_settings` | `all` | High | `internal` blocks Matrix clients and all federation. |
| `enable_iap` | only for private servers | High | IAP blocks federation and external clients; use only for admin-only deployments. |
| `container_port` | `8008` | High | Synapse listens on 8008; a mismatched port makes the probe hit a dead port and the revision never becomes Ready. |
| Probe path | `/health` (default) | High | Pointing `startup_probe`/`liveness_probe` at an authenticated Matrix API path returns 401/403 and the revision never becomes Ready. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |
| `enable_cdn` | enable for media-heavy servers | Medium | Media downloads are served directly from the instance without CDN offload. |

---

For the foundation behaviour referenced throughout — service identity, scaling and
concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC-SC, backups, and image mirroring — see **[App_CloudRun](App_CloudRun.md)**.
Synapse-specific application configuration shared with the GKE variant is described in
**[Synapse_Common](Synapse_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Synapse on Cloud Run](../labs/Synapse_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Synapse on GKE Autopilot](Synapse_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [Synapse Common — Shared Application Configuration](Synapse_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [Element on Google Cloud Run](Element_CloudRun.md), [Vaultwarden on Google Cloud Run](Vaultwarden_CloudRun.md), [Headscale on Google Cloud Run](Headscale_CloudRun.md) in the **Secure Team Communications** solution.
