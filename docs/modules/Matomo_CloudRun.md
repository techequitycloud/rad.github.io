---
title: "Matomo on Google Cloud Run"
description: "Configuration reference for deploying Matomo on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Matomo on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Matomo_CloudRun.png" alt="Matomo on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Matomo is the leading open-source web analytics platform — a privacy-focused, self-hosted alternative to Google Analytics used by over a million websites. This module deploys Matomo on **Cloud Run v2** on top of the [App_CloudRun](App_CloudRun.md) foundation, which provisions and manages the shared Google Cloud infrastructure.

This guide focuses on the cloud services Matomo uses and how to explore and operate them from the Google Cloud Console and the command line. For the mechanics common to every Cloud Run application — service identity, ingress and load balancing, scaling and concurrency, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the deployment lifecycle — refer to the [App_CloudRun foundation guide](App_CloudRun.md) rather than repeating them here.

---

## What Matomo costs on RAD, and how that compares

**Matomo on RAD's Cloud Run module costs about US$84 a month in your own project, with no per-pageview fee.** RAD charges 75 credits once per deployment in your own project (67.5 credits, 10% lower, in a project RAD manages). Builds are included in the price. Matomo also deploys on GKE Autopilot for about US$110 a month — see the [GKE guide](Matomo_GKE.md) if you need it to run there instead. If you only need it occasionally, a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that monthly figure becomes a few dollars instead — see **Pause it for free**, below.


### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 75 credits (US$7.50 at the top-up price) | 67.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$84 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **67 credits a day**, about 2,010 a month (about US$201 at the top-up price) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| Cloud Run, 1x vCPU / 2 GiB (scaleToZero) | US$13 |
| Cloud SQL for MySQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51 |
| NFS/cache file server (small VM) | US$13 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| **Total** | **about US$84** |

### How it compares

- Matomo's own hosted "Matomo Cloud" offers paid plans, but its price depends on a
  traffic-tier selector with no fixed figure published, so no single number can be quoted
  reliably here — check [matomo.org/pricing](https://matomo.org/pricing) for your own traffic
  volume before comparing.
- **Google Analytics is free**, which is the real alternative most sites start from. RAD's
  Matomo module costs about US$84 a month in your own project, and the case for
  paying for it is not price — it is owning 100% of your visitor data, with no sampling and no
  data shared with Google, which matters for GDPR/CCPA-sensitive sites.
- Self-managed comparison: at 1 vCPU / 2 GiB with a MySQL database,
  a Hetzner CPX22 or DigitalOcean 2 vCPU/4 GB droplet (~US$24/month) is in range, plus you run
  MySQL, backups and upgrades yourself.


### Pause it for free: delete a RAD-managed project, restore it when you need it

If Matomo runs in **a project RAD manages for you**, you have a second option that goes
well beyond scaling to zero: **delete the whole project, and restore it within 30 days for
close to nothing.** This suits Matomo you only need occasionally — evaluating it, a demo
environment, a seasonal or intermittent workload — far better than running it continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then asks Google
  to delete the project. Google does not remove the project immediately: it keeps it,
  recoverable, for 30 days. Because billing is already unlinked, nothing is charged while it
  waits. Unlike deleting one module, this does not tear down the database, any VM or the
  compute resource one by one — the whole project, and everything in it, simply stops.
- **Restoring is a check, not a rebuild.** Within 30 days, the project's owner can
  restore it. RAD asks Google to undelete the project and reattaches its billing account, then
  asks you to run **Update** on each deployment to confirm everything came back. Because
  nothing was individually destroyed, that Update finds the same resources already there — it
  is a check, not a rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **So a month of occasional use can cost a few dollars, not the US$201 a month of keeping it running.**
  Deploy Matomo, use it for a while, delete the project. Restore it next time you need it,
  confirm with Update, and delete it again when you're done. You pay only for the module fee once and whatever time it was actually live.
- **What this needs.** You must own the project (not one RAD only manages billing for), and
  you restore it yourself within the 30 days — after that, Google deletes it for good.
  Restoring is admitted like creating a new project: your purchased credit balance must still
  clear the tier's floor (100 credits for the sandbox tier most evaluation use fits). Google
  says most services are fully working again within 36 hours of a restore.
- **One real gap: nightly backups do not survive.** Backups and other generated files are written to
  a bucket inside the project, and that bucket keeps deleted objects for only 7 days (Cloud Storage
  soft delete, as the module sets it), so do not count on it once you delete the project — even
  though the project itself is recoverable for 30 days. If you have customised Matomo and want to
  keep that work, copy a backup out (to Google Drive, or a bucket outside the project) before you
  delete. For a default installation with nothing irreplaceable in it, this does not matter.


### Pay only while you use it, the other way: delete and redeploy

The option above only applies to a RAD-managed project; **in your own project, or once the
30-day window has passed, the way to stop paying is to delete the deployment and deploy it
again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included) — 75 credits (US$7.50) in total. Deleting saves money
  only once Matomo would otherwise sit unused long enough to clear that redeploy cost
  against its own running cost — about **3 days or more**, both in your own project
  (about US$2.79 a day) and in a RAD-managed one (67 credits a day).
- **Most of the running cost is usually shared.** For Matomo that is the database and the shared file/cache VM. They stop only when nothing else in the project uses them, so deleting this app while something else shares the project saves only this app's own compute part.
- **Keep your data first.** Nightly backups go to a bucket inside the deployment and are
  deleted with it, so copy the latest backup out before deleting if you want to keep it.


### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant gets
  the app in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the
  trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own.
  Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs the app for a client from a
  ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low,
  billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the
  partner hands the project over and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR, by
card, bank transfer or mobile money.


**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; RAD fees and the daily-credit estimate from [radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanics and what it says about Cloud Storage objects without soft delete. Prices change; check each source before relying on a figure.


## 1. Overview

Matomo runs as a PHP/Apache container (the official Matomo image with this module's start script) on Cloud Run v2. The deployment wires together a focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | PHP/Apache service, 1 vCPU / 2 GiB by default, request-based autoscaling |
| Database | Cloud SQL for MySQL 8.0 | Required — Matomo supports only MySQL/MariaDB |
| Shared files | Filestore (NFS) | Persists the Matomo document root `/var/www/html` (gen2 required) |
| Object storage | Cloud Storage | A dedicated `matomo-data` bucket provisioned automatically |
| Cache | Redis | Address passed to the container only; Matomo does not use it unless you configure it |
| Secrets | Secret Manager | Database password, first owner's password and configuration key, all generated |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL, optional external HTTPS load balancer + custom domain |

**Sensible defaults worth knowing up front:**

- **MySQL 8.0 is mandatory.** Matomo requires MySQL/MariaDB; PostgreSQL is not supported.
- **The image is built by Cloud Build** from the official `matomo:<application_version>` image. It adds a start script that installs, updates and repairs the site and keeps the web installer closed.
- **The database connection is TCP over the VPC, not a socket.** `enable_cloudsql_volume = false` by default: the Foundation injects the Cloud SQL instance's private IP as `MATOMO_DATABASE_HOST`, and Matomo's PHP client connects directly over the private network. There is no Auth Proxy socket sidecar.
- **`MATOMO_DATABASE_*` env vars carry the database settings.** Host, username, database name, and password are injected by the Foundation; `MATOMO_DATABASE_ADAPTER=mysql` and `MATOMO_DATABASE_TABLES_PREFIX=matomo_` are set by `Matomo_Common`.
- **NFS persists the document root.** `nfs_mount_path` defaults to `/var/www/html`, where Matomo keeps `config.ini.php`, installed plugins, and generated assets. The start script copies Matomo to an empty volume.
- **A `db-init` job runs on every apply** to idempotently create the Matomo MySQL database and user.
- **Scale-to-zero by default.** `min_instance_count = 0` and `max_instance_count = 1`; cold starts take 10–30 seconds. Set `min_instance_count = 1` for always-on production.
- The database password, the first owner's password and the key of the configuration copy are generated automatically and stored in Secret Manager.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names are reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the Matomo service

Matomo runs as a Cloud Run v2 service that autoscales by request load between the minimum and maximum instance counts. Each deployment creates an immutable revision; traffic can be split across revisions for safe rollouts.

- **Console:** Cloud Run → select the service for revisions, traffic, logs, and metrics.
- **CLI:**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

See [App_CloudRun](App_CloudRun.md) for scaling, concurrency, execution environment, and traffic splitting.

### B. Cloud SQL for MySQL 8.0

Matomo stores all analytics data (visits, reports, users, site configuration) in a managed Cloud SQL for MySQL 8.0 instance. The service connects over the instance's **private IP** across the VPC (no public IP, no proxy socket): the Foundation injects the private IP as `MATOMO_DATABASE_HOST`. On first deploy a `db-init` Job creates the application database and user.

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

Matomo's document root `/var/www/html` — configuration (`config.ini.php`), installed plugins, and generated assets — is written to a **Filestore (NFS)** share mounted into the service so it survives restarts and scale-from-zero. A dedicated **Cloud Storage** bucket (`matomo-data`) is also provisioned automatically. The gen2 execution environment is required for NFS mounts.

- **Console:** Filestore → Instances; Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/        # bucket name is in the Outputs
  ```

See [App_CloudRun](App_CloudRun.md) for the NFS mount, GCS Fuse, and CMEK.

### D. Redis cache

The module passes `REDIS_HOST` and `REDIS_PORT` to the container, but Matomo does not use them by itself. To use Redis as Matomo's cache, configure the `[Cache]` section of `config.ini.php`.

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager

The database password, the first owner's password (`-admin-password`) and the key of the configuration copy (`-config-key`) are stored in Secret Manager and injected at runtime.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md) for injection and rotation details.

### F. Networking & ingress

The service is reachable at its `run.app` URL by default. An external HTTPS load balancer with a custom domain, Cloud CDN, and Cloud Armor can be layered on; ingress settings and VPC egress control connectivity. The tracking snippet you embed in your websites points at this URL (or your custom domain).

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

## 3. Matomo Application Behaviour

- **First-deploy database setup.** A `db-init` Job (image `mysql:8.0-debian`) connects to Cloud SQL — preferring the Auth Proxy Unix socket when mounted, falling back to a TCP connection over the private IP — and idempotently creates the Matomo database, creates the application user, and grants full privileges. It also verifies the application user can connect, which both catches credential problems early and warms MySQL 8's `caching_sha2_password` auth cache so the PHP client's subsequent TCP connections use the fast auth path. The job runs on every apply and is safe to re-run.
- **Installation without the web installer.** The `matomo-setup` job creates the tables, the first owner and a first website named "My website". Sign in as `admin` with the password from the Secret Manager secret that ends in `-admin-password`, then change the password, the e-mail address and the website's name and address. To choose other values before the first deployment, set `MATOMO_ADMIN_USER`, `MATOMO_ADMIN_EMAIL`, `MATOMO_FIRST_SITE_NAME` and `MATOMO_FIRST_SITE_URL` in `environment_variables`. The generated password is used only for a database without tables. A site that already has an owner keeps its users and passwords.
- **The web installer is always closed.** The image answers 503 while `config/config.ini.php` is missing or incomplete. Without this, Matomo shows its installer to every visitor, with a link that deletes all tables.
- **A lost configuration is restored.** Each start keeps an encrypted copy of `config.ini.php` in the database; its key is in the secret that ends in `-config-key`. If the file or the whole shared disk is lost, the next start copies the program again and restores the file. If there is no copy yet, a new file is written: all data stays, but API tokens must be created again, and settings that were only in the old file (mail server, trusted hosts, extra plugins) must be set again.
- **When the start stops.** If the database cannot be reached, a query fails, or the database is empty although the site was installed before, the container stops and changes nothing. The reason is in the log, in lines that start with `[matomo-setup]`.
- **Updates.** Applying a newer `application_version` updates the program on the shared disk and then the database. During the update, which takes a few minutes, the site answers 503 and does not count visits. A site last updated before 26 December 2026 may answer 500 instead of 503 during its next update; the stored data is not affected. Plugins, logos and settings you added stay. An older release is never installed over a newer one. The next major version (5 to 6) needs `allow_matomo_major_upgrade = true`; check your plugins and back up first. The log shows the time just before each database upgrade, for a point-in-time restore of Cloud SQL.
- **Visitor addresses.** Matomo stores the address that Google's front end reports. A visitor cannot choose it with a forged `X-Forwarded-For` header. Do not add `proxy_client_headers` to `config.ini.php`.
- **Database connection is plain TCP.** With `enable_cloudsql_volume = false`, Matomo's PHP MySQL client connects to the Cloud SQL private IP over the VPC. The `MATOMO_DATABASE_ADAPTER=mysql` and `MATOMO_DATABASE_TABLES_PREFIX=matomo_` env vars are set by `Matomo_Common`.
- **Report archiving.** Out of the box Matomo processes reports on page view (browser-triggered archiving), which suits low-to-medium traffic and the module's scale-to-zero default. For high-traffic sites, schedule `console core:archive` via the `cron_jobs` input so report processing runs as a Cloud Run Job instead of inside visitor requests.
- **Health path.** The startup probe waits up to about 10 minutes for the port, which covers the first copy of the program. The liveness probe requests `/`, which answers 200 once Matomo is installed.
- **PHP settings.** `php_memory_limit`, `upload_max_filesize` and `post_max_size` are applied on each start.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings specific to or notable for Matomo are listed; every other input is inherited from [App_CloudRun](App_CloudRun.md) with its standard behaviour.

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
| `application_name` | `matomo` | Base name for resources. Do not change after first deploy. |
| `display_name` | `Matomo` | Friendly name shown in the Console. |
| `application_version` | `6-apache` | Tag of the official Matomo image to build on. `6-apache` is the newest Matomo 6, `5-apache` the newest Matomo 5. |
| `allow_matomo_major_upgrade` | `false` | Allows an existing site to move to the next major Matomo version. |
| `php_memory_limit` / `upload_max_filesize` / `post_max_size` | `512M` / `64M` / `64M` | PHP tuning build args — only effective with `container_image_source = "custom"`. |

All other inputs in this group follow standard App_CloudRun behaviour.

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_image_source` | `custom` | Builds this module's image. `prebuilt` deploys the image in `container_image`; with an empty value or the official Matomo image, this module's image is still used. |
| `container_image` | `""` | Leave empty to use `matomo:<application_version>`. |
| `cpu_limit` | `1000m` | CPU per instance; 1 vCPU minimum for Matomo. |
| `memory_limit` | `2Gi` | Memory per instance; 2 GiB recommended for report generation. |
| `min_instance_count` | `0` | Scale-to-zero; set `1` for always-on production. |
| `max_instance_count` | `1` | Keep at 1 unless shared NFS + session affinity are confirmed multi-instance-safe. |
| `container_port` | `80` | Matomo runs on Apache, which listens on port 80. |
| `enable_cloudsql_volume` | `false` | Matomo connects over TCP private IP (`MATOMO_DATABASE_HOST`) — no proxy socket. |
| `execution_environment` | `gen2` | Required for the NFS mount. |
| `enable_image_mirroring` | `true` | Mirror the image into Artifact Registry to avoid Docker Hub rate limits. |

All other inputs follow standard App_CloudRun behaviour.

### Group 5 — Access & Ingress Control

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in via Identity-Aware Proxy. Note: IAP in front of Matomo also blocks the public tracking endpoint. |
| `ingress_settings` | `all` | Which networks may reach the service. Trackers on public websites need `all` (or LB-fronted). |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Private-IP traffic (including Cloud SQL) routes via the VPC. |

All other inputs follow standard App_CloudRun behaviour.

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra plain env vars. `MATOMO_DATABASE_ADAPTER` and `MATOMO_DATABASE_TABLES_PREFIX` are injected automatically; the `MATOMO_DATABASE_HOST/USERNAME/DBNAME/PASSWORD` set comes from the Foundation. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |

All other inputs follow standard App_CloudRun behaviour.

### Group 7 — Backup & Restore

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore from a backup on deploy. `backup_file` is a file name in the backups bucket; `backup_uri` is not used. **Restores only into an empty database,** so restore into a new site. On a site with data the import stops, nothing is changed, and the update fails; the error in the job's log names the one-time permission that replaces the data on purpose. |

### Groups 8–10 — CI/CD, Custom SQL, Domain & Cloud Armor

Standard App_CloudRun behaviour — see [App_CloudRun](App_CloudRun.md). Key inputs: `enable_cicd_trigger`, `enable_cloud_deploy`, `enable_binary_authorization`, `enable_custom_sql_scripts`, `application_domains`, `enable_cdn`, `enable_cloud_armor`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 11 — Storage & Filesystem

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `true` | Shared Filestore volume for the Matomo document root. Requires gen2. |
| `nfs_mount_path` | `/var/www/html` | Matomo's document root — config, plugins, and assets persist here. |
| `create_cloud_storage` / `storage_buckets` | `[{ name_suffix = "data" }]` | Additional buckets; the `matomo-data` bucket is always provisioned automatically. |

All other inputs follow standard App_CloudRun behaviour.

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | Matomo requires MySQL — do not change to PostgreSQL. |
| `db_name` | `matomo` | MySQL database name. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `matomo` | Application user. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` | `false` | Automated DB password rotation. |

All other inputs follow standard App_CloudRun behaviour.

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` job (`mysql:8.0-debian`). |
| `cron_jobs` | `[]` | Recurring jobs — the natural home for a scheduled `console core:archive` on high-traffic sites. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | TCP, first check at once, then every second, 600 attempts | Generous threshold for the first-boot document-root copy. |
| `liveness_probe` | HTTP `/`, 300s initial delay, 60s period, 3 failures | Matomo serves 200/302 on `/` once PHP and Apache are up. |
| `uptime_check_config` | disabled, path `/` | Cloud Monitoring uptime check — off by default; enable for production. |
| `alert_policies` | `[]` | Metric alert policies. |

### Group 21 — Redis Cache

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `true` | Passes the Redis address to the container. Matomo does not use it by itself. |
| `redis_host` | `""` | Redis endpoint. Leave empty to use the NFS host IP. |
| `redis_port` | `6379` | Redis port. |
| `redis_auth` | `""` | Optional Redis auth password (sensitive). |

### Group 22 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter. |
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
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint / port. |
| `storage_buckets` | Created Cloud Storage buckets (includes the `matomo-data` bucket). |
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
| `database_type` | `MYSQL_8_0` | Critical | Matomo supports only MySQL/MariaDB; any other engine breaks the installation. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `enable_nfs` | `true` | Critical | Without the persistent document root, plugins and files you added are lost on every restart. Only `config.ini.php` is restored from the database. |
| `nfs_mount_path` | `/var/www/html` | Critical | Mounting anywhere else leaves the document root on ephemeral disk. |
| `container_port` | `80` | Critical | Apache listens on 80; mismatching it fails all health probes. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. **Restores only into an empty database,** so restore into a new site. On a site with data the import stops, nothing is changed, and the update fails; the error in the job's log names the one-time permission that replaces the data on purpose. |
| `execution_environment` | `gen2` | High | NFS mounts require gen2; gen1 cannot mount Filestore. |
| `enable_cloudsql_volume` | `false` | High | Matomo is wired for TCP via `MATOMO_DATABASE_HOST` (private IP); flipping to the socket without rewiring the host env leaves Matomo pointing at an unreachable host. |
| `application_version` | Apache variant tag (e.g. `6-apache`) | High | The fpm/alpine variants have no Apache and don't serve HTTP on port 80. |
| `max_instance_count` | `1` | High | Multiple instances against the same NFS document root are not validated for Matomo session/config safety. |
| `memory_limit` | `2Gi` | High | Too little memory fails PHP report generation and archive processing. |
| `min_instance_count` | `0` (dev) / `1` (prod) | Medium | `0` adds a 10–30 s cold start for the first tracked pageview after idle. |
| `cron_jobs` (core:archive) | set for high traffic | Medium | Browser-triggered archiving slows visitor-facing requests on busy sites. |
| `enable_iap` | `false` for public trackers | Medium | IAP in front of the service blocks the tracking endpoint your websites call. |
| `uptime_check_config.enabled` | `true` for prod | Low | No external availability signal; failures surface only via user reports. |

---

For the foundation behaviour referenced throughout — service identity, scaling and concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, backups, and image mirroring — see **[App_CloudRun](App_CloudRun.md)**. Matomo-specific application configuration shared with the GKE variant is described in **[Matomo_Common](Matomo_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Matomo on Cloud Run](../labs/Matomo_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Matomo on GKE Autopilot](Matomo_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [Matomo Common — Shared Application Configuration](Matomo_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [Mautic on Google Cloud Run](Mautic_CloudRun.md), [Listmonk on Google Cloud Run](Listmonk_CloudRun.md), [Shlink on Google Cloud Run](Shlink_CloudRun.md), [Mixpost on Google Cloud Run](Mixpost_CloudRun.md) in the **Marketing Automation Suite** solution.
