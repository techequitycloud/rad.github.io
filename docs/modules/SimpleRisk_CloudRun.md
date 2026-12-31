---
title: "SimpleRisk on Google Cloud Run"
description: "Configuration reference for deploying SimpleRisk on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# SimpleRisk on Google Cloud Run

SimpleRisk is a free, open-source governance, risk and compliance (GRC) platform.
Security and compliance teams use it to keep a risk register, score risks, plan
and track mitigations, run management reviews and keep an auditable history for
assessors. This module deploys SimpleRisk on **Cloud Run v2** on top of the
[App_CloudRun](App_CloudRun.md) foundation, which provisions and manages the
shared Google Cloud infrastructure.

This guide focuses on the cloud services SimpleRisk uses and how to explore and
operate them from the Google Cloud Console and the command line. For the
mechanics common to every Cloud Run application — service identity, ingress and
load balancing, scaling and concurrency, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, backups, and the deployment lifecycle —
refer to the [App_CloudRun foundation guide](App_CloudRun.md) rather than
repeating them here.

---

## What SimpleRisk costs on RAD, and how that compares

**Running SimpleRisk in your own GCP project costs about $70.19/month in Google Cloud charges; RAD's module fee is a one-time 75 credits (or 67.5 credits in a RAD-managed project), covering setup and support -- not the ongoing cloud bill, which Google bills you directly in your own project or RAD meters hourly in credits in a RAD-managed one.**
If you deploy into a RAD-managed project you can pause the whole thing for free when you are not using it -- see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below.

### What you pay on RAD

| | Your own project | RAD-managed project |
|---|---|---|
| Module fee | 75 credits, once | 67.5 credits, once (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | ~$70.19/month, billed to your own billing account at Google's list price | ~61 credits/day, metered hourly by RAD at list price plus margin |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 2 GiB (scaleToZero) | $13.16 |
| Cloud SQL for MySQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | $51.02 |
| Cloud NAT and networking | $5.00 |
| Cloud Storage (add-ons, backups) | $1.00 |
| **Total** | **$70.19** |

### How it compares

- SimpleRisk's own hosted edition starts at **$5,000/year** (about $417/month, Starter Package, SaaS or on-premise; source: https://www.simplerisk.com/pricing) for a flat-rate bundle of extras on top of the same open-source core -- priced for an organisation licensing support and add-ons, not a bare running-cost comparison.
- Running it yourself on a bare VPS is still the cheapest cash option -- Hetzner CPX22 (2 vCPU/4GB) runs about **$24/month**, a DigitalOcean 2 vCPU/4GB Droplet is also **$24/month**, and a GCP Compute Engine e2-standard-2 (2 vCPU/8GB) is about **$49/month** -- plus the admin's own time for backups, security patches and upgrades, which RAD's managed Cloud SQL, Secret Manager and monitoring cover for you -- but RAD's price is never meant to beat a VPS, only to replace the admin time a VPS still needs.
- A GRC register is updated periodically by a security team rather than queried continuously, so its own running cost matters more than raw throughput -- and the database behind it is the main standing cost.

### Pause it for free: delete a RAD-managed project, restore it when you need it

**This is the headline for a RAD-managed project.** Deleting a RAD-managed project first unlinks
its billing, then asks Google to delete the project outright -- Google's own 30-day recoverable
soft delete. Unlike deleting one module, this does not tear down Cloud SQL, any VM or the
compute resource one by one: the whole project simply stops, and nothing is charged while it
waits, because billing is already unlinked.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

Restoring, within 30 days and only by the project's owner, asks Google to undelete the project
and reattaches its billing account, then asks you to run Update on each deployment to confirm
everything came back. Because nothing was individually destroyed, that Update finds the same
resources already there -- it is a check, not a rebuild, and an Update never charges the module
fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.

What this needs: you must own the project (not one RAD only manages billing for), you must
restore it yourself within 30 days -- after that Google deletes it for good -- and restoring is
admitted like creating a new project, so your purchased credit balance must still clear the
tier's floor (100 credits for the sandbox tier most study/demo use fits). Google says most
services are fully working again within 36 hours of a restore.

**One real gap:** nightly backups are written to a bucket inside the project, and that bucket keeps
deleted objects for only 7 days (Cloud Storage soft delete, as the module sets it), so do not count
on it once you delete the project -- even though the project itself is recoverable for 30 days. If
you have customised the app and want to keep that work, copy a backup out (to Google Drive, or a
bucket outside the project) before deleting. For a default install with nothing irreplaceable in it,
this does not matter.

### Pay only while you use it, the other way: delete and redeploy

In your own project (or once you are past the 30-day restore window above), the alternative is to delete SimpleRisk outright and redeploy it later. A redeploy costs the module fee again (builds are included) -- 75 credits.

Deleting saves money only once SimpleRisk would otherwise sit unused long enough to clear that redeploy cost against its own daily running cost -- against the own-project total above, that works out to about 3 days or more. Most of the running cost here is usually the database; it stops only when nothing else in the project uses it, so deleting this app while something else shares the project saves only this app's own compute part.

**Keep data first:** nightly backups go to a bucket inside the deployment and are deleted with it, so copy the latest backup out before deleting if you want to keep it.

### Lab sessions and Managed Environments

- **Lab sessions, for training:** a trainer runs a session for a class. Each participant gets the
  app in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the
  trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own.
  Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies:** a partner runs the app for a client from a
  ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low,
  billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the
  partner hands the project over and the deployments become the client's own.
- Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR,
  by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; radmodules.dev/pricing for RAD's own fees and daily-credit estimates; https://cloud.google.com/resource-manager/docs/delete-restore-projects for the pause/restore mechanics; https://www.simplerisk.com/pricing for the named competitor's price.

## 1. Overview

SimpleRisk runs as a PHP application under Apache on Cloud Run v2. The
deployment wires together a focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Apache + PHP, 1 vCPU / 2 GiB by default; scale-to-zero by default |
| Database | Cloud SQL for MySQL 8.0 | Required — `SimpleRisk_Common` fixes the engine; holds the risk register, users and sessions |
| Object storage | Cloud Storage (GCS FUSE) | A `storage` bucket mounted at `/var/www/simplerisk/files` for uploaded files; a generic `data` bucket is also created but unused |
| Secrets | Secret Manager | The database password and the first administrator password |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL; optional external HTTPS load balancer + custom domain |

**Sensible defaults worth knowing up front:**

- **The vendor image is not used as shipped.** `simplerisk/simplerisk` is an
  all-in-one appliance that runs its own MySQL server inside the container and
  keeps every piece of state in Docker volumes — ephemeral on Cloud Run, so the
  stock image would come back with an empty risk register after every cold
  start, with no error. `SimpleRisk_Common` builds a wrapper image whose
  entrypoint points SimpleRisk at Cloud SQL instead (see
  [SimpleRisk_Common](SimpleRisk_Common.md)).
- **MySQL 8.0 is mandatory**, reached over the instance's **private IP**
  (`DB_IP`) — `enable_cloudsql_volume = false`, no Auth Proxy socket.
- **The administrator is created at deployment.** SimpleRisk has no default
  password; while it has no users, it lets the first visitor create the
  administrator. The `create-admin` setup job creates the user `admin`, with a
  generated password, before the site is created or updated.
- **Scale-to-zero is enabled by default** (`min_instance_count = 0`,
  `max_instance_count = 1`). Sessions are stored in the database, so raising
  `max_instance_count` does not log users out when requests land on different
  instances.
- **Pin an exact image tag.** SimpleRisk tags are dated build ids
  (`20260909-001`, the default), not semver.
- **NFS is not used** (`enable_nfs = false`); uploaded files go to the GCS FUSE
  volume.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names are
reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the SimpleRisk service

SimpleRisk runs as a Cloud Run v2 service that autoscales by request load between
the minimum and maximum instance counts. Each deployment creates an immutable
revision; traffic can be split across revisions for safe rollouts.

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

### B. Cloud SQL for MySQL 8.0

All SimpleRisk data — risks, assessments, mitigations, users, and PHP sessions —
lives in a managed Cloud SQL for MySQL 8.0 instance. The service connects to the
instance's **private IP over TCP**. On first deploy two jobs run in order:
`db-init` creates the application database and user, then `schema-load` loads
SimpleRisk's schema (`/simplerisk.sql`, shipped inside the vendor image).

- **Console:** SQL → select the instance for connections, backups, flags, metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database, user, and password secret are in the
[Outputs](#5-outputs). See [App_CloudRun](App_CloudRun.md) for the connection
model, backups, and password rotation.

### C. Cloud Storage

`SimpleRisk_Common` declares a `storage` bucket (public access prevention
enforced) and, with `enable_gcs_storage_volume = true`, mounts it with GCS FUSE at
`/var/www/simplerisk/files`, where SimpleRisk keeps uploaded files. The
Foundation's generic `data` bucket (`storage_buckets`) is also created but
SimpleRisk does not use it. Both are created only when
`create_cloud_storage = true`.

- **Console:** Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket-name>/
  ```

### D. Secret Manager

The module generates one secret, the first password of the user `admin` (named
by the `admin_password_secret` output). The database password is created by the
Foundation and injected as `DB_PASSWORD`; its secret name is the
`database_password_secret` output. Data-at-rest encryption (a SimpleRisk Extra)
is deliberately not enabled: it would introduce a key file on the container
filesystem, which is ephemeral on Cloud Run.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~simplerisk"
  ```

### E. Networking & ingress

The service is reachable at its `run.app` URL by default (`ingress_settings =
"all"`, `allUsers` invoker). An external HTTPS load balancer with a custom domain,
Cloud CDN, and Cloud Armor can be layered on with `enable_cloud_armor`.

- **Console:** Cloud Run (service URL); Network services → Load balancing.
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging & Monitoring

Container logs flow to Cloud Logging; Cloud Run and Cloud SQL metrics flow to
Cloud Monitoring. An uptime check is created only when `uptime_check_config`
is enabled **and** `min_instance_count >= 1` — a scale-to-zero service is not
probed.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. SimpleRisk Application Behaviour

- **What the wrapper entrypoint does on every boot.** It renders
  `/var/www/simplerisk/includes/config.php` from the vendor's
  `config.sample.php`, substituting the Foundation-injected `DB_IP`, `DB_PORT`,
  `DB_NAME`, `DB_USER` and `DB_PASSWORD` with PHP `str_replace` (a generated
  password containing `/`, `&` or `\` would break a `sed` substitution), and sets
  `USE_DATABASE_FOR_SESSIONS` to `true`. It then starts Apache. If `DB_IP`,
  `DB_NAME`, `DB_USER` or `DB_PASSWORD` is missing, the container exits rather than
  starting against nothing.
- **Port 80 serves the application.** The vendor image serves SimpleRisk only on
  443 and turns port 80 into an HTTP-to-HTTPS redirect, which behind Cloud Run's
  TLS termination is an infinite redirect loop. The wrapper rewrites the port-80
  virtual host to serve `/var/www/simplerisk` directly (keeping the vendor's
  security headers, deliberately dropping HSTS) and removes the 443 virtual host.
- **Two-stage init chain.** `db-init` (`mysql:8.0-debian`, up to 3 retries)
  creates the user and database, grants privileges and verifies the app user can
  connect. `schema-load` (app image, depends on `db-init`, up to 2 retries) counts
  the tables in the database and loads `/simplerisk.sql` only if there are none,
  then counts again to confirm the load landed. Both jobs are created with
  `execute_on_apply = true` and are safe to re-run. A fresh load produces about 154 tables.
- **Health check behaviour.** Startup and liveness probes are HTTP `GET /`
  (startup: 30s initial delay, 15s period, 20 failures allowed). Note that the
  page renders before SimpleRisk needs the database, so a passing probe does not
  prove the database connection works — use a login to check that.
  ```bash
  curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
  ```
- **First administrator.** The `create-admin` job (app image, after
  `schema-load`) creates the user `admin`, with `admin_email` as its address and
  a generated password. Read the password with
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  A site that already has users is left alone, so a password you choose is never
  changed. If the check is unclear, the deployment stops with an error.
- **Scheduled tasks.** The wrapper runs Apache only — the vendor's
  supervisord-managed `cron` is not started in the container. The module runs
  SimpleRisk's scheduler as a scheduled job instead: `simplerisk-cron` (a Cloud Run
  job triggered by Cloud Scheduler) runs `cron-once.php` from the image
  through the start script on the schedule in `scheduler_schedule` (default
  `*/15 * * * *`). It starts SimpleRisk's timed work, such as notification mails and
  scheduled reports. Set `scheduler_schedule = ""` to switch it off. Your own
  `cron_jobs` are added after it; an entry without `image` runs the app image.
- **Inspect job execution:**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for SimpleRisk are listed; every other input is
inherited from [App_CloudRun](App_CloudRun.md) with its standard behaviour.

### Group 1 — Project & Identity

| Variable | Default | Description |
|---|---|---|
| `project_id` | _(required)_ | Target Google Cloud project. |
| `tenant_id` | `demo` | Short suffix (1–7 lowercase alphanumerics) that makes resource names unique per environment. |
| `region` | `us-central1` | Region for the service and regional resources. |

### Group 2 — Deployment Environment

| Variable | Default | Description |
|---|---|---|
| `support_users` | `[]` | Emails granted project access and monitoring alerts. |
| `resource_labels` | `{}` | Labels applied to all resources. A `module` key is reserved by the foundation and is overwritten. |

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `simplerisk` | Base name for resources. Do not change after first deploy. |
| `display_name` | `SimpleRisk` | Human-readable name shown in the Console. |
| `description` | `SimpleRisk IT asset management on Cloud Run` | Cloud Run service description; the shipped wording is a leftover and purely cosmetic. |
| `application_version` | `20260909-001` | `simplerisk/simplerisk` tag, passed to the build as `SIMPLERISK_VERSION`. Dated build ids, not semver. |
| `php_memory_limit` | `512M` | Injected as the lowercase `memory_limit` env var. The vendor entrypoint that read it is replaced by the module's own, which does not. |
| `admin_email` | `admin@example.com` | Email address of the administrator `admin`. Used only when the `create-admin` job creates the account. |
| `enable_gcs_storage_volume` | `true` | GCS-FUSE-mount the `storage` bucket at `/var/www/simplerisk/files`. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_image_source` | `custom` | Builds the wrapper image via Cloud Build. `prebuilt` skips the wrapper — the stock image cannot use Cloud SQL. |
| `cpu_limit` | `1000m` | CPU per instance. |
| `memory_limit` | `2Gi` | Memory per instance. |
| `min_instance_count` | `0` | `0` enables scale-to-zero. |
| `max_instance_count` | `1` | Autoscaling upper bound. |
| `container_port` | `80` | Apache serves SimpleRisk on port 80. |
| `execution_environment` | `gen2` | Required for the GCS FUSE mount. |
| `timeout_seconds` | `300` | Max request duration (0–3600). |
| `enable_cloudsql_volume` | `false` | Keep `false` — the app connects to `DB_IP` over TCP. |
| `enable_image_mirroring` | `true` | Mirror the image into Artifact Registry. |
| `container_protocol` | `http1` | HTTP/1.1. |
| `service_annotations` | `{}` | Custom-namespace keys only; `run.googleapis.com/*` keys are rejected by the Cloud Run v2 API at apply time. |

### Group 5 — Access & Ingress Control

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | `internal-and-cloud-load-balancing` closes the public `run.app` URL. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Uppercase values (`ALL_TRAFFIC`), unlike `ingress_settings`. |
| `enable_iap` | `false` | Require Google sign-in; also removes the `allUsers` invoker binding. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access through IAP. |

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Merged over the module defaults (`DB_PORT = "3306"`, `memory_limit`); the Foundation's `DB_*` variables are kept. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Moves credential-looking `environment_variables` into Secret Manager. |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency. |

### Group 7 — Backup & Restore

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated database backup cron (UTC), run by Cloud Scheduler. |
| `backup_retention_days` | `7` | Days the backup job keeps its archives: after a new backup is complete it removes older ones and keeps the newest three. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore from a backup on deploy. **Restores only into an empty database,** so restore into a new site. On a site with data the import stops, nothing is changed, and the update fails; the error in the job's log names the one-time permission that replaces the data on purpose. |

### Group 8 — CI/CD & Binary Authorization

Standard App_CloudRun Cloud Build / Cloud Deploy integration — see
[App_CloudRun](App_CloudRun.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 9 — Custom SQL Scripts & NFS Instance

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — run SQL from a GCS bucket after provisioning. Do not
use them to alter SimpleRisk's own tables. `nfs_instance_name` and
`nfs_instance_base_name` apply only when `enable_nfs = true`. See
[App_CloudRun](App_CloudRun.md).

### Group 10 — Load Balancer, CDN & Image Retention

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provision Global HTTPS LB + Cloud Armor WAF. |
| `admin_ip_ranges` | `[]` | CIDR ranges allowed for privileged access. |
| `application_domains` | `[]` | Custom domain names for the HTTPS LB. |
| `enable_cdn` | `false` | Enable Cloud CDN on the HTTPS LB backend. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | Apply only to an inline-created Artifact Registry repository — no effect when images go to the `Services_GCP` shared repository. |

### Group 11 — Storage & Filesystem

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Create the `storage` bucket and the generic `data` bucket. |
| `enable_nfs` | `false` | Not needed by SimpleRisk. |
| `nfs_mount_path` | `/var/lib/simplerisk` | Only used when `enable_nfs = true`; SimpleRisk does not write there. |
| `gcs_volumes` | `[]` | Extra GCS FUSE mounts (the `storage` mount is added automatically). |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | Fixed by `SimpleRisk_Common`. |
| `db_name` / `db_user` | `simplerisk` | Passed to `SimpleRisk_Common`. Do not change after first deploy. |
| `database_password_length` | `32` | Generated password length (16–64). Changing it on a running deployment breaks authentication (see §6). |
| `enable_auto_password_rotation` | `false` | Automated password rotation. |
| `db_host_env_var_name` | `DB_IP` | Keep `DB_IP` — the entrypoint and `schema-load` read it. |

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` → `schema-load` → `create-admin` chain. Jobs you add run alongside the built-in ones; a job with the same name replaces the built-in one. |
| `scheduler_schedule` | `*/15 * * * *` | How often SimpleRisk's timed work runs, as the job `simplerisk-cron`: notification mails, scheduled reports. Each run is billed for at least one minute, so a shorter interval costs more. Empty switches it off. |
| `cron_jobs` | `[]` | Your own scheduled tasks, added after `simplerisk-cron`. An entry without `image` runs the app image. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `GET /`, 30s delay, 15s period, 20 retries | The vendor image's own health path. |
| `liveness_probe` | HTTP `GET /`, 60s delay, 30s period, 3 retries | Same path. |
| `uptime_check_config` | `{ enabled = false, path = "/" }` | Created only when enabled and `min_instance_count >= 1`. |
| `alert_policies` | `[]` | Metric alert policies. |

### Group 21 — Redis

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | SimpleRisk has no Redis integration. |

### Group 22 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter (requires an organization). |
| `vpc_sc_dry_run` | `true` | Log violations without blocking. |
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
| `load_balancer_ip` / `load_balancer_url` | External HTTPS load balancer IP / URL (when enabled). |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` / `database_user` | Application database name / user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint (sensitive) / port. |
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Monitoring status, channels, uptime checks. |
| `initialization_jobs` | Names of the setup jobs (`db-init`, `schema-load`, `create-admin`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `github_repository_url` / `cicd_configuration` | CI/CD status and details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |
| `admin_password_secret` | Secret Manager secret holding the first password of the user admin. |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_CloudRun](App_CloudRun.md) foundation engine, which validates values *and combinations* at plan time. Invalid configuration fails the **plan** with a clear, named error before any resource is created, so most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| First administrator password (`admin`) | Generated (`admin_password_secret`) | Medium | A restored database that has no users shows the create-administrator form to any visitor until the next deployment creates `admin`. A restored database with users keeps its own passwords. |
| `container_image_source` | `custom` | **Critical** | `prebuilt` deploys an image without the wrapper entrypoint; the stock image ignores Cloud SQL, runs its own MySQL in the container and loses all data on every cold start, silently. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | Leave unchanged after first deploy | **High** | Changing it writes a new password to Secret Manager without updating the Cloud SQL user, so the service and both jobs fail to authenticate. The HTTP probes stay green because `/` renders without the database. Re-run the `db-init` job (it runs `ALTER USER`) to resync. |
| `application_version` | An exact dated tag | **High** | A rebuild under an unchanged tag produces no Terraform diff and no new revision — the running service keeps the old image. |
| `initialization_jobs` | `[]` | **High** | A job of yours named `db-init` or `schema-load` replaces the built-in one; without `schema-load` a fresh database has no schema. |
| `db_host_env_var_name` | `DB_IP` | **High** | The entrypoint requires `DB_IP`; without it the container exits at start. |
| `enable_backup_import` | `false` unless restoring | **Critical** | Enabling without a valid `backup_file` fails the import job. **Restores only into an empty database,** so restore into a new site. On a site with data the import stops, nothing is changed, and the update fails; the error in the job's log names the one-time permission that replaces the data on purpose. |
| `min_instance_count` | `1` for production | Medium | Scale-to-zero adds cold-start latency, and no uptime check is created while it is `0`. |
| `enable_cloud_armor` | enable for production | Medium | The service is publicly reachable without WAF protection by default. |
| `service_annotations` | custom-namespace keys only | Low | `run.googleapis.com/*` keys pass the plan and fail at apply ("system annotations are not supported"). |

---

For the foundation behaviour referenced throughout — service identity, scaling and
concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_CloudRun](App_CloudRun.md)**. The SimpleRisk-specific application layer
is described in **[SimpleRisk_Common](SimpleRisk_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: SimpleRisk on Cloud Run](../labs/SimpleRisk_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [SimpleRisk Common — Shared Application Configuration](SimpleRisk_Common.md) — the application layer this module builds on.
