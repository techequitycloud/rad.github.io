---
title: "WordPress on Google Cloud Run"
description: "Configuration reference for deploying WordPress on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# WordPress on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Wordpress_CloudRun.png" alt="WordPress on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

WordPress is the world's most popular content management system, powering over 43% of all websites globally. This module deploys WordPress on **Cloud Run v2** on top of the [App_CloudRun](App_CloudRun.md) foundation, which provisions and manages the shared Google Cloud infrastructure.

This guide focuses on the cloud services WordPress uses and how to explore and operate them from the Google Cloud Console and the command line. For the mechanics common to every Cloud Run application — service identity, ingress and load balancing, scaling and concurrency, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the deployment lifecycle — refer to the [App_CloudRun foundation guide](App_CloudRun.md) rather than repeating them here.

---

## What WordPress costs on RAD, and how that compares

**Running WordPress on Cloud Run in your own Google Cloud project costs about $83.61/month in Google Cloud charges**, on top of a one-off 110-credit RAD module fee charged once at deploy time. WordPress needs a MySQL database and a shared NFS/cache file server for uploads and sessions, which together are most of the $83.61 above. In a RAD-managed project the module fee drops to 99 credits (10% lower) and the running cost is metered hourly in credits instead of billed directly by Google — see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below for the one RAD-managed advantage a self-hosted VPS cannot match — or see the [GKE guide](Wordpress_GKE.md) if you'd rather run it on Kubernetes.

### What you pay on RAD

| | Own project | RAD-managed project |
|---|---|---|
| Module fee (one-off) | 110 credits | 99 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | $83.61/month, billed by Google at list price | ~67 credits/day, metered at list price plus RAD's margin |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 2 GiB (scaleToZero) | $13.16 |
| Cloud SQL for MySQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | $51.02 |
| NFS/cache file server (small VM) | $13.43 |
| Cloud NAT and networking | $5.00 |
| Cloud Storage (add-ons, backups) | $1.00 |
| **Total** | **$83.61** |

### How it compares

- WordPress.com, run by Automattic, is the official hosted version of the same software: its [pricing page](https://wordpress.com/pricing/) (checked 8 October 2026) lists Personal at $4/mo, Premium at $8/mo, Business at $25/mo and Commerce at $45/mo on monthly billing (cheaper on annual terms) — all under RAD's $83.61/month running cost, but on a shared multi-tenant platform with plugin/theme restrictions below the Business tier.
- RAD's module instead gives you a dedicated Cloud Run service, your own Cloud SQL database and full plugin/theme freedom from the start, which is what the extra cost above WordPress.com buys.
- A bare-VPS alternative also works: a DigitalOcean or Hetzner 2 vCPU/4GB box at about $24/mo, or a GCP Compute Engine e2-standard-2 at about $49/mo, can self-host WordPress and MySQL together — cheaper than either RAD or WordPress.com in cash terms, with none of the managed backups, patching or monitoring either provides.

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
you've customised WordPress and want to keep that work, copy a backup out (to Google Drive, or a
bucket outside the project) before deleting. For a default install with nothing irreplaceable in it,
this does not matter.

### Pay only while you use it, the other way: delete and redeploy

In your own project, or once 30 days have passed on a RAD-managed one, there is no free pause —
deleting removes the resources for good, and bringing WordPress back means redeploying from
scratch. That costs 110 credits (the module fee; builds are included).

Deleting only saves money once WordPress would otherwise sit unused long enough to clear that
redeploy cost against its own running cost — for WordPress, that's about 5 days or more.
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

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; [radmodules.dev/pricing](https://radmodules.dev/pricing) for RAD's own fees and daily-credit estimates; [Google's project delete/restore documentation](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore claims. WordPress.com plan prices from [wordpress.com/pricing](https://wordpress.com/pricing/), checked 8 October 2026.

## 1. Overview

WordPress runs as a PHP/Apache container on Cloud Run v2. The deployment wires together a focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | PHP/Apache service, 1 vCPU / 2 GiB by default, request-based autoscaling |
| Database | Cloud SQL for MySQL 8.0 | Required — WordPress does not support PostgreSQL |
| Shared files | Filestore (NFS) | `wp-content` directory (uploads, plugins, themes) shared across all instances |
| Object storage | Cloud Storage | A dedicated `wp-uploads` media bucket |
| Cache | Redis | Endpoint supplied by default; used only after you install an object-cache plugin |
| Secrets | Secret Manager | Auto-generated database password and eight WordPress authentication keys and salts |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL, optional external HTTPS load balancer + custom domain |

**Sensible defaults worth knowing up front:**

- **MySQL 8.0 is mandatory.** Selecting PostgreSQL or `NONE` breaks startup.
- **NFS is required for a functional site.** WordPress stores uploaded media, installed plugins, and active themes under `wp-content/`. Without a shared NFS volume, each Cloud Run revision wipes all plugins, themes, and uploads — making WordPress on Cloud Run non-functional for any real site.
- **The startup probe is TCP, not HTTP.** WordPress may not yet respond to HTTP requests during database initialisation on first boot; a TCP probe only checks that Apache's port is open.
- **`WP_HOME` and `WP_SITEURL` are auto-set** from the predicted Cloud Run service URL (`CLOUDRUN_SERVICE_URL`), so WordPress generates correct absolute links and avoids redirect loops.
- **Upgrade WordPress with `application_version`, not from its admin page.** WordPress core lives on the container's own disk; only `wp-content` is on the shared volume. A core update made inside WordPress would be undone by the next restart, while its database stays upgraded. The module therefore turns core updates off inside WordPress, automatic and manual, and says so on **Dashboard → Updates**. Plugin, theme and translation updates still work there and are kept.
- **You are responsible for security releases of WordPress itself.** They no longer install by themselves. When [wordpress.org](https://wordpress.org/news/category/releases/) announces one, set `application_version` to that exact release (for example `7.2`) and apply; the image is rebuilt and the site restarts on it. Never set an older release than the one the site already ran. To go back to WordPress's own update behaviour, set `WORDPRESS_ALLOW_CORE_UPDATES = "true"` in `environment_variables`, knowing that updates then last only until the next restart.
- **Redis: keep it reachable once a cache plugin is enabled.** With *Redis Object Cache* enabled, WordPress shows an error page if Redis cannot be reached. Disable the cache in the plugin, or delete `wp-content/object-cache.php`, before removing Redis. Keys are prefixed per installation and *Flush Cache* clears only this site's keys, so sites and other applications can share one Redis. Other object-cache plugins were not tested and may clear all of it.
- **The database upgrade is WordPress's own step.** After a new release is deployed, WordPress upgrades its tables when an administrator next opens `/wp-admin` and confirms *Update WordPress Database*. The `db-init` job only creates the database and user.
- The WordPress **authentication keys and salts** are auto-generated and stored in Secret Manager; you never set them in plain text.
- **Cloud Run gen2 is required** for NFS volume mounts.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names are reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the WordPress service

WordPress runs as a Cloud Run v2 service that autoscales by request load between the minimum and maximum instance counts. Each deployment creates an immutable revision; traffic can be split across revisions for safe rollouts.

- **Console:** Cloud Run → select the service for revisions, traffic, logs, and metrics.
- **CLI:**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

See [App_CloudRun](App_CloudRun.md) for scaling, concurrency, execution environment, and traffic splitting.

### B. Cloud SQL for MySQL 8.0

WordPress stores all site data (posts, users, settings, comments) in a managed Cloud SQL for MySQL 8.0 instance. The service connects privately through the **Cloud SQL Auth Proxy** over a Unix socket (no public IP). On first deploy an initialisation Job creates the application database and user.

- **Console:** SQL → select the instance for connections, backups, flags, metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database, user, and password secret are in the [Outputs](#5-outputs). See [App_CloudRun](App_CloudRun.md) for the connection model, backups, and password rotation.

### C. Filestore (NFS) and Cloud Storage

WordPress's `wp-content` directory is mapped onto a **Filestore (NFS)** share mounted into the service so all instances share the same plugins, themes, and uploaded media. A dedicated **Cloud Storage** bucket (`wp-uploads`) is also provisioned for media assets.

- **Console:** Filestore → Instances; Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<media-bucket>/        # bucket name is in the Outputs
  ```

See [App_CloudRun](App_CloudRun.md) for the NFS mount, GCS Fuse, and CMEK.

### D. Redis object cache

The module supplies a Redis endpoint (`WP_REDIS_HOST`, `WP_REDIS_PORT`) and the PHP `redis` extension, but **WordPress caches nothing in Redis until you install and enable an object-cache plugin**, for example *Redis Object Cache*. When `redis_host` is left empty and NFS is enabled, the NFS server IP is used as the Redis endpoint (the default shared deployment model).

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager

The WordPress database password and the eight WordPress authentication keys and salts are stored in Secret Manager and injected into the service at runtime; plaintext values never appear in Terraform state.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  # List all secrets belonging to this deployment:
  gcloud secrets list --project "$PROJECT" --filter="name~<resource-prefix>"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md) for injection and rotation details.

### F. Networking & ingress

The service is reachable at its `run.app` URL by default. An external HTTPS load balancer with a custom domain, Cloud CDN, and Cloud Armor can be layered on; ingress settings and VPC egress control connectivity.

- **Console:** Cloud Run (service URL); Network services → Load balancing.
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging & Monitoring

Container logs flow to Cloud Logging; Cloud Run and Cloud SQL metrics flow to Cloud Monitoring, with optional uptime checks and alert policies.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. WordPress Application Behaviour

- **First-deploy database setup.** An initialisation Job using the `mysql:8.0-debian` image creates the WordPress database and user before the service starts. It runs on every `tofu apply` because it is idempotent — it safely skips steps that are already complete.
- **Authentication keys and salts.** Eight 64-character WordPress security secrets (auth key, secure auth key, logged-in key, nonce key, and their corresponding salts) are generated automatically on first deploy and stored in Secret Manager. Rotating these secrets immediately invalidates all active browser sessions — every logged-in user will be signed out.
- **Site URL auto-resolution.** `CLOUDRUN_SERVICE_URL` is always injected by the foundation with the correct Cloud Run URL. `wp-config-docker.php` reads this to set `WP_HOME` and `WP_SITEURL` so WordPress generates correct absolute links and avoids redirect loops behind Cloud Run.
- **PHP configuration baked at build time.** `php_memory_limit`, `upload_max_filesize`, and `post_max_size` are applied to the container image at Cloud Build time. Changing them triggers a new image build and revision.
- **Health probe design.** The TCP startup probe confirms Apache is listening before HTTP checks begin; the high `failure_threshold` (20 × 15 s = 300 s) accommodates the `db-init` job and WordPress's initialisation phase. The liveness probe polls `/wp-admin/install.php` — which returns HTTP 200 whether WordPress is freshly installed or already configured — with a 300-second initial delay.
- **WordPress scheduled tasks.** Cloud Run is invoked on-demand, so `wp-cron` pseudo-cron may not fire on schedule if there is no traffic. For reliable scheduled execution, disable `wp-cron` via `environment_variables` and configure a `cron_jobs` entry:

  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

### After a restore into a new site: pictures and links in old posts

Without a domain of your own, a new site has a new address. The restored site itself uses it, but
WordPress stores complete addresses inside posts, so the pictures and links in posts written before the
restore still point to the **old** site. Everything looks right as long as the old site runs. On the day it
is deleted, those pictures disappear, although the files are on the new site too. With your own domain, set
on the new site, nothing has to be done.

Before you delete the old site:

1. Take a backup of the new site.
2. In its admin pages, add the plugin **Better Search Replace** and activate it.
3. Open **Tools → Better Search Replace**. Search for the old address, for example
   `https://OLD-ADDRESS`, and replace it with the new one, both without a slash at the end. Select all tables.
4. Run it once with **Run as dry run** ticked and look at the number of places found, then without.
5. Open a few old posts and look where their pictures come from.

Do not replace the address with plain SQL: WordPress keeps some settings as lists that contain the length of
each text, and such a list is lost when the length changes. The plugin rewrites them correctly.

### Setting up a new site: the setup password

WordPress has no administrator until someone completes its setup page, and whoever does that owns the site. So this module asks
for a **setup password** first. You need it once:

1. Read the secret that the output `setup_password_secret` names (it ends in `-setup-password`), for example in the Google Cloud
   console under **Secret Manager**.
2. Open `/wp-admin/install.php` on your site, enter the setup password, and choose your own administrator name and password.

Sites that are already set up need nothing and notice nothing. The page also asks for the password if the database is empty for a
moment, for example during a restore. This protection is part of the image this module builds; an image of your own does not have it.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings specific to or notable for WordPress are listed; every other input is inherited from [App_CloudRun](App_CloudRun.md) with its standard behaviour.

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
| `application_name` | `wordpress` | Base name for resources. Do not change after first deploy. |
| `display_name` | `Wordpress` | Friendly name shown in the Console. Note: this module uses `display_name` (not `application_display_name`). |
| `description` | `Wordpress CMS on Cloud Run`. Not shown in the form: this setting has no effect; it is not shown anywhere. | Service description. |
| `application_version` | `latest` | WordPress release to build. `latest` installs the release this module is tested with (7.2); set an exact version (e.g. `7.2`) to choose your own. |
| `php_memory_limit` | `512M` | PHP `memory_limit` baked at build time. Increase for heavy plugin workloads. |
| `upload_max_filesize` | `64M` | Maximum size of a single file upload. Must be ≤ `post_max_size`. |
| `post_max_size` | `64M` | Maximum size of all POST data. Must be ≥ `upload_max_filesize`. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `1000m` | CPU per instance. |
| `memory_limit` | `2Gi` | Memory per instance; 2 GiB recommended for WordPress with plugins. |
| `min_instance_count` | `0` | Minimum instances (scale-to-zero by default). Set to `1` to eliminate cold starts. |
| `max_instance_count` | `1` | Maximum instances. Increase only after verifying all plugins handle concurrent access correctly and NFS is enabled. |
| `container_port` | `80` | WordPress/Apache listens on port 80. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy for socket connections. Required. |
| `execution_environment` | `gen2` | Cloud Run gen2 is required for NFS mounts. |
| `traffic_split` | `[]` | Split traffic across revisions for staged rollouts. |
| `max_revisions_to_retain` | `7` | How many old revisions to keep. |

### Group 5 — Access & Ingress Control

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in via Identity-Aware Proxy. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access through IAP. |
| `ingress_settings` | `all` | Which networks may reach the service. Consider `internal-and-cloud-load-balancing` when using Cloud Armor. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | How outbound traffic is routed through the VPC connector. |

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. `WORDPRESS_TABLE_PREFIX`, `WORDPRESS_DEBUG`, and Redis vars are set automatically. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. Eight WordPress auth secrets are injected automatically. |
| `secret_propagation_delay` / `secret_rotation_period` | _(set)_ | Replication wait / rotation cadence. |

### Group 7 — Backup & Restore

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore from a backup on deploy. **Restores only into an empty database,** so restore into a new site. On a site with data the import stops, nothing is changed, and the update fails; the error in the job's log names the one-time permission that replaces the data on purpose. |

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
| `enable_cdn` | `false` | Enable Cloud CDN on the LB backend. Requires `enable_cloud_armor = true`. |
| `enable_cloud_armor` / `admin_ip_ranges` | off | Attach a WAF policy / restrict privileged access. Strongly recommended for public WordPress sites. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(set)_ | Artifact Registry cleanup policy. |

### Group 11 — Storage & Filesystem

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `true` | Shared Filestore volume for WordPress `wp-content` (keep enabled). |
| `nfs_mount_path` | `/var/www/html/wp-content` | Mount path inside the container. WordPress reads and writes `wp-content` here directly. |
| `create_cloud_storage` / `storage_buckets` / `gcs_volumes` | _(set)_ | Media bucket / additional buckets / GCS Fuse mounts. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | Fixed — do not change. WordPress requires MySQL. |
| `db_name` | `wp` | Database name. Note: this module uses `db_name` (not `application_database_name`). Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `wp` | Application user. Note: this module uses `db_user` (not `application_database_user`). Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off | DB password rotation. |
| `db_host_env_var_name` / `db_name_env_var_name` / `db_user_env_var_name` / `db_port_env_var_name` / `service_url_env_var_name` | `""` | Additional env var names for connection details. |

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` job. |
| `cron_jobs` | `[]` | Recurring Cloud Run Jobs. Use to replace `wp-cron` for reliable scheduled task execution. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | TCP, 30s delay, threshold 20 | TCP startup probe — avoids HTTP failures during database initialisation. Do not reduce `failure_threshold` below 10. |
| `liveness_probe` | HTTP `/wp-admin/install.php`, 300s delay | 300-second initial delay accommodates first-boot database setup. |
| `uptime_check_config` | disabled, path `/` | Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Metric alert policies. |

### Group 21 — Redis Cache

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `true` | Use Redis for WordPress object caching. |
| `redis_host` | `""` | Leave empty to use the NFS server IP; set explicitly for a dedicated Memorystore instance. |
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

Returned on a successful deployment — the quickest way to locate and explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Cloud Run service name. |
| `service_url` | Default `run.app` URL of the service. |
| `service_location` | Region the service runs in. |
| `stage_services` | Stage-specific service URLs (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | External HTTPS load balancer IP / URL (when enabled). |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` / `database_user` | Application database name / user. |
| `setup_password_secret` | Secret with the setup password, needed once to set up a new site. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint / port (sensitive). |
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

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `database_type` | `MYSQL_8_0` | Critical | WordPress requires MySQL; PostgreSQL/`NONE` breaks startup. |
| `enable_nfs` | `true` | Critical | Without NFS, every new Cloud Run revision wipes all plugins, themes, and media uploads — WordPress is non-functional for any real site. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. **Restores only into an empty database,** so restore into a new site. On a site with data the import stops, nothing is changed, and the update fails; the error in the job's log names the one-time permission that replaces the data on purpose. |
| `execution_environment` | `gen2` | High | NFS mounts require Cloud Run gen2; switching to gen1 causes a volume mount error and service startup failure. |
| `container_image_source` | `custom` | High | The custom WordPress image wires the Cloud SQL socket, database settings and PHP limits. Using `prebuilt` with the vanilla WordPress image breaks Cloud SQL socket connectivity. |
| `nfs_mount_path` | `/var/www/html/wp-content` (do not change) | High | The share is mounted directly over `wp-content`. Any other path leaves uploads, plugins and themes on the container's own disk, and they are lost on restart. |
| `startup_probe` | TCP (default) | High | An HTTP probe may fail during first-boot database initialisation. Do not reduce `failure_threshold` below 10. |
| `memory_limit` | `2Gi` | High | WordPress with popular plugins (WooCommerce, Elementor) requires at least 2 GiB; insufficient memory causes PHP fatal errors. |
| `enable_redis` | `true` | Medium | Multiple instances with isolated in-memory caches cause redundant database queries. |
| `redis_host` | `""` (NFS IP) or explicit | High | No valid Redis endpoint if Redis is on, NFS is off, and no host is set. |
| `enable_cloud_armor` | enable for public sites | High | WordPress login pages (`/wp-login.php`, `xmlrpc.php`) are prime brute-force targets. |
| `php_memory_limit` | `512M` | Medium | Must be within `memory_limit`; setting it higher than the container limit causes an OOM kill instead of a PHP error. |
| `min_instance_count` | `1` | Medium | `0` causes cold-start delays and may cause visible errors for the first visitor after idle. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for e-commerce or content-heavy sites. |
| `enable_iap` / `enable_cloud_armor` | enable for admin access | Medium | The WordPress admin panel is otherwise publicly reachable. |

---

For the foundation behaviour referenced throughout — service identity, scaling and
concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_CloudRun](App_CloudRun.md)**. WordPress-specific application configuration shared
with the GKE variant is described in **[Wordpress_Common](Wordpress_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: WordPress on Cloud Run](../labs/Wordpress_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [WordPress on GKE Autopilot](Wordpress_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [WordPress Common — Shared Application Configuration](Wordpress_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [Matomo on Google Cloud Run](Matomo_CloudRun.md), [Shlink on Google Cloud Run](Shlink_CloudRun.md), [Listmonk on Google Cloud Run](Listmonk_CloudRun.md) in the **Business Website & Blog** solution.
