---
title: "Moodle on Google Cloud Run"
description: "Configuration reference for deploying Moodle on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Moodle on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Moodle_CloudRun.png" alt="Moodle on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Moodle is the world's most popular open-source Learning Management System (LMS),
used by universities, schools, corporations, and online training providers worldwide.
This module deploys Moodle on **Cloud Run v2** on top of the
[App_CloudRun](App_CloudRun.md) foundation, which provisions and manages the shared
Google Cloud infrastructure.

This guide focuses on the cloud services Moodle uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics common to
every Cloud Run application — service identity, ingress and load balancing, scaling
and concurrency, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service
Controls, backups, and the deployment lifecycle — refer to the
[App_CloudRun foundation guide](App_CloudRun.md) rather than repeating them here.

---

## What Moodle costs on RAD, and how that compares

**Running Moodle in your own GCP project costs about $83.61/month in Google Cloud charges; RAD's module fee is a one-time 110 credits (or 99 credits in a RAD-managed project), covering setup and support -- not the ongoing cloud bill, which Google bills you directly in your own project or RAD meters hourly in credits in a RAD-managed one.**
Or see the GKE guide for the alternative deployment target; either way, if you deploy into a RAD-managed project you can pause the whole thing for free when you are not using it -- see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below.

### What you pay on RAD

| | Your own project | RAD-managed project |
|---|---|---|
| Module fee | 110 credits, once | 99 credits, once (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | ~$83.61/month, billed to your own billing account at Google's list price | ~67 credits/day, metered hourly by RAD at list price plus margin |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 2 GiB (scaleToZero) | $13.16 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | $51.02 |
| NFS/cache file server (small VM) | $13.43 |
| Cloud NAT and networking | $5.00 |
| Cloud Storage (add-ons, backups) | $1.00 |
| **Total** | **$83.61** |

### How it compares

- There is no verified official managed SaaS for Moodle to compare against, so the honest baseline is a bare VPS: Hetzner CPX22 (2 vCPU/4GB) runs about **$24/month**, a DigitalOcean 2 vCPU/4GB Droplet is also **$24/month**, and a GCP Compute Engine e2-standard-2 (2 vCPU/8GB) is about **$49/month** -- plus the admin's own time for backups, security patches and upgrades, which RAD's managed Cloud SQL, Secret Manager and monitoring cover for you.
- RAD is not meant to be cheaper than a VPS in cash terms, and usually is not -- for an institution's learning management system, the real argument is what RAD manages for you (backups, patching, secrets, monitoring) rather than the sticker price.
- Either way, this is an institution's learning management system, so the running cost above is what actually drives the bill, not the module fee -- and that running cost is the one you can pause (see below).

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

In your own project (or once you are past the 30-day restore window above), the alternative is
to delete Moodle outright and redeploy it later. A redeploy costs the module fee again (builds are included) -- 110 credits.

Deleting saves money only once Moodle would otherwise sit unused long enough to clear that
redeploy cost against its own daily running cost -- against the own-project total above, that
works out to about 4 days or more. Most of the running cost here is usually the database and the shared file/cache VM; they stop only when nothing else in the project uses them, so deleting this app while something else shares the project saves only this app's own compute part.

**Keep data first:** nightly backups go to a bucket inside the deployment and are deleted with
it, so copy the latest backup out before deleting if you want to keep it.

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

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; radmodules.dev/pricing for RAD's own fees and daily-credit estimates; https://cloud.google.com/resource-manager/docs/delete-restore-projects for the pause/restore mechanics.

## 1. Overview

Moodle runs as a PHP 8.3/Apache container on Cloud Run v2. The deployment wires
together a focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | PHP 8.3/Apache service, 1 vCPU / 2 GiB by default, request-based autoscaling |
| Database | Cloud SQL for PostgreSQL 15 | Required — Moodle does not support MySQL in this deployment |
| Shared files | Filestore (NFS) | Moodle `moodledata` directory shared across all instances; mandatory |
| Object storage | Cloud Storage | A data bucket and any additional user-defined buckets |
| Cache & sessions | Redis | Enabled by default; required for multi-instance PHP session consistency |
| Secrets | Secret Manager | Auto-generated cron password, SMTP password, and database password |
| Scheduler | Cloud Scheduler | Auto-provisioned cron job (every minute) against `/admin/cron.php` |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL, optional external HTTPS load balancer + custom domain |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** The database engine is fixed and `MOODLE_DB_TYPE =
  "pgsql"` is hardcoded; selecting MySQL or `NONE` breaks startup.
- **NFS is mandatory.** The Moodle `moodledata` directory must be a shared writable
  filesystem accessible across all instances. `enable_nfs` defaults to `true` and
  requires `execution_environment = "gen2"`.
- **The startup probe is HTTP targeting `/health.php`.** Unlike some PHP applications
  that issue HTTP→HTTPS redirects, Apache in this deployment binds on port 8080
  without redirect, so an HTTP probe against `/health.php` returns 200 directly.
- **Redis is enabled by default.** Without a shared session store, users are logged
  out when a request reaches a different Cloud Run instance.
- **A Cloud Scheduler job is auto-provisioned.** It fires every minute to
  `/admin/cron.php` using a secure, auto-generated cron password stored in Secret
  Manager.
- The **cron password** and **SMTP password** are generated automatically and stored
  in Secret Manager; you never set them in plain text.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names are
reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the Moodle service

Moodle runs as a stateless Cloud Run v2 service. Request-based autoscaling adds
instances under load and, with `min_instance_count = 0`, scales to zero between
sessions (development) or keeps a warm instance when set to `1` (production).

- **Console:** Cloud Run → select the Moodle service for logs, revisions, metrics,
  and configuration.
- **CLI:**
  ```bash
  gcloud run services list --region "$REGION" --project "$PROJECT"
  gcloud run services describe <service-name> --region "$REGION" --project "$PROJECT"
  gcloud run revisions list --service <service-name> --region "$REGION" --project "$PROJECT"
  # Stream recent logs:
  gcloud logging read \
    'resource.type="cloud_run_revision" AND resource.labels.service_name="<service-name>"' \
    --project "$PROJECT" --limit 50 --order asc
  ```

See [App_CloudRun](App_CloudRun.md) for scaling, concurrency, and traffic
split details.

### B. Cloud SQL for PostgreSQL 15

Moodle stores all application data (courses, users, grades, activity logs) in a
managed Cloud SQL for PostgreSQL 15 instance. Each Cloud Run instance connects
privately through the **Cloud SQL Auth Proxy** sidecar over a Unix socket, so no
public IP is exposed. On first deploy an initialization job creates the database and
user and enables the `pg_trgm` extension for Moodle's full-text search.

- **Console:** SQL → select the instance for connections, backups, flags, and
  metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database name, user, and the Secret Manager secret holding the
password are all surfaced in the [Outputs](#5-outputs). For the connection model,
automated backups, and password rotation, see
[App_CloudRun](App_CloudRun.md).

### C. Filestore (NFS) and Cloud Storage

Moodle's `moodledata` directory is written to a **Filestore (NFS)** share mounted
into every Cloud Run instance so all instances see the same uploaded files, course
materials, and user submissions. A dedicated **Cloud Storage** data bucket is also
provisioned; the service account is granted access automatically.

> NFS volume mounts require `execution_environment = "gen2"` (the default).

- **Console:** Filestore → Instances for the NFS share; Cloud Storage → Buckets for
  the data bucket.
- **CLI:**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/          # bucket name is in the Outputs
  ```

See [App_CloudRun](App_CloudRun.md) for NFS provisioning, GCS Fuse, and
CMEK options.

### D. Redis cache

Redis backs Moodle's PHP session handling and application cache. When no external
Redis host is configured and NFS is enabled, the NFS host IP is used as the Redis
endpoint — suitable for development. For production with multiple instances, set
`redis_host` to a Cloud Memorystore instance IP.

Moodle keeps sign-in sessions in Redis, and the default Redis is shared by every
application of the tenant. Each installation therefore uses its own key prefix, built from
its database name and its generated cron password, so one site never accepts another
site's sign-ins. Rotating the cron password signs everyone out once. Do not set
`session_redis_prefix` to the same value on two sites.

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager

The Moodle cron password and SMTP password are generated automatically by
`Moodle_Common` and stored as Secret Manager secrets. The database password is
generated and managed by the foundation. All three are injected into Cloud Run
instances at runtime; plaintext never appears in configuration files.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

The database password secret name is in the [Outputs](#5-outputs). The SMTP password secret is
not used: enter your mail server and its password in Moodle's admin pages (see *Outgoing mail*
below).

See [App_CloudRun](App_CloudRun.md) for rotation details.

### F. Cloud Scheduler

A Cloud Scheduler job is auto-provisioned on every deployment to drive Moodle's
internal task queue. It fires every minute and authenticates using the auto-generated
`MOODLE_CRON_PASSWORD`.

- **Console:** Cloud Scheduler → Jobs.
- **CLI:**
  ```bash
  gcloud scheduler jobs list --project "$PROJECT"
  gcloud scheduler jobs describe <job-name> --location "$REGION" --project "$PROJECT"
  # Manually trigger a cron run:
  gcloud scheduler jobs run <job-name> --location "$REGION" --project "$PROJECT"
  ```

### G. Networking & ingress

By default Moodle is accessible via the Cloud Run-managed `run.app` URL. An optional
HTTPS load balancer with Cloud Armor and a custom domain can be enabled. Setting
`application_domains` automatically injects `MOODLE_REVERSE_PROXY = "true"` and
`ENABLE_REVERSE_PROXY = "TRUE"` so Moodle generates correct HTTPS URLs behind the
load balancer.

- **Console:** Cloud Run → select the service → Networking; Network services → Load
  balancing (if using Cloud Armor).
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --project "$PROJECT" \
    --format="value(status.url)"
  gcloud compute forwarding-rules list --project "$PROJECT"     # if LB is enabled
  ```

See [App_CloudRun](App_CloudRun.md) for custom domains, Cloud
CDN, and static IP details.

### H. Cloud Logging & Monitoring

Cloud Run instance stdout/stderr flow to Cloud Logging; request metrics and Cloud SQL
metrics flow to Cloud Monitoring. Optional uptime checks and alert policies are
available.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read \
    'resource.type="cloud_run_revision" AND resource.labels.service_name="<service-name>"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Moodle Application Behaviour

- **First-deploy database setup.** Two initialization jobs run before the Cloud Run
  service becomes live. The `db-init` job creates the Moodle database and user,
  enables the `pg_trgm` extension, and grants privileges (idempotent, safe to
  re-run). The `nfs-init` job creates the required Moodle subdirectories (`filedir`,
  `temp`, `cache`, `localcache`) on the NFS share and sets `www-data` ownership.
- **Automatic cron scheduling.** A Cloud Scheduler job calls `/admin/cron.php` every
  minute. It sends the cron password in the body of a POST request, not in the address,
  because addresses are written to the request logs. This drives all Moodle
  scheduled tasks: course backups, email notifications, badge processing, and
  activity completions. The job is always created and cannot be disabled.
- **Health path.** Startup and liveness probes use HTTP `/health.php`, which returns
  HTTP 200 when PHP is operational. The startup probe allows up to 10 minutes
  (`failure_threshold = 20`, `period_seconds = 30`) for first-boot schema creation
  and plugin registration.
- **Outgoing mail.** Set your mail server in Moodle: sign in as the administrator and open
  *Site administration → Server → Email → Outgoing mail configuration*. The values are kept in the
  database. The `MOODLE_SMTP_*` variables and the generated SMTP password have no effect. Use port
  587 or 465; Google Cloud blocks port 25.
- **`wwwroot` resolution.** Moodle's `config.php` resolves `wwwroot` from the
  `APP_URL` environment variable, falling back to `CLOUDRUN_SERVICE_URL`. When
  `application_domains` is set, `MOODLE_REVERSE_PROXY` and `ENABLE_REVERSE_PROXY`
  are automatically set to `"true"` / `"TRUE"` so Moodle generates correct HTTPS
  URLs behind the load balancer.
- **Scale-to-zero.** `min_instance_count = 0` is the default; the first request
  after idle will cold-start the PHP/Apache container. Set `min_instance_count = 1`
  in production to eliminate cold-start latency for students.
- **Admin login.** The administrator is `admin`; the password is in Secret Manager
  (`…-admin-password`). The address is `admin@example.com` until you change it in the
  administrator's profile in Moodle.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Moodle are listed; every other input is
inherited from [App_CloudRun](App_CloudRun.md) with its standard behaviour and
defaults.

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
| `resource_labels` | `{}` | Labels applied to all resources for cost/ownership tracking. |

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `moodle` | Base name for resources. Do not change after first deploy. |
| `display_name` | `Moodle LMS` | Friendly name shown in the Console. |
| `description` | `Moodle LMS - Online learning and course management platform` | Service description annotation. |
| `application_version` | `4.5.17` | Moodle release to build and run (a tag of the Moodle repository without the `v`; `latest` means the tested release). Setting a higher release upgrades the database in the `moodle-install` job; visitors see a maintenance page meanwhile. Take a backup first: Moodle cannot be downgraded, and a lower release is refused by that job. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `1000m` | CPU per instance. Increase to `2000m` for production with concurrent students. |
| `memory_limit` | `2Gi` | Memory per instance; 2 GiB provides headroom for PHP with OPcache. |
| `cpu_always_allocated` | `false` | Cost-first cold-start default (request-based billing, paired with `min_instance_count = 0`). In-container Moodle cron stops, but Moodle officially supports external cron — Cloud Scheduler drives `admin/cli/cron.php` while the service scales to zero, so there is no feature loss. Set `true` together with `min_instance_count >= 1` to restore continuous always-on operation. |
| `min_instance_count` | `0` | Minimum live instances. Set to `1` to eliminate cold-start latency. |
| `max_instance_count` | `3` | Maximum concurrent instances. |
| `container_port` | `8080` | Moodle/Apache listens on port 8080. |
| `execution_environment` | `gen2` | Required for NFS volume mounts. |
| `timeout_seconds` | `300` | Maximum request duration; increase up to 3600 for large file uploads. |
| `enable_image_mirroring` | `false` | Disabled — Moodle uses a custom Dockerfile with no external prebuilt image. |

### Group 5 — Networking

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | `"all"` allows public internet traffic. Use `"internal-and-cloud-load-balancing"` when Cloud Armor is in front. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Routes only RFC 1918 traffic via the VPC connector. |

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. They cannot replace the `MOODLE_*` values that the module sets; outgoing mail and the administrator's address are set in Moodle. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |

### Group 7 — Backup & Recovery

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise to 30–90 for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` | restore options | Restore from a backup on deploy. |

### Group 8 — CI/CD & GitHub Integration

Standard App_CloudRun Cloud Build / Cloud Deploy integration — see
[App_CloudRun](App_CloudRun.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 9 — Custom SQL Scripts

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — run SQL from a GCS bucket after provisioning. Use
this to install additional PostgreSQL extensions or seed data. See
[App_CloudRun](App_CloudRun.md).

### Group 10 — Security, Storage & Images

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attach a Cloud Armor WAF + HTTPS load balancer. |
| `application_domains` | `[]` | Custom domain names; also activates `MOODLE_REVERSE_PROXY = "true"`. |
| `enable_cdn` | `false` | Enable Cloud CDN on the load balancer. |
| `create_cloud_storage` | `true` | Provision the data bucket. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Additional GCS buckets to provision. |

### Group 11 — Filesystem (NFS) & Cloud Storage

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `true` | Shared Filestore volume for Moodle `moodledata` (keep enabled — required for all deployments). |
| `nfs_mount_path` | `/mnt/nfs` | Container path where the NFS share is mounted; injected as `MOODLE_DATA_DIR`. |
| `gcs_volumes` | `[]` | GCS Fuse volume mounts for themes or plugins. |

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixed at PostgreSQL 15 — do not change. |
| `db_name` | `moodle` | Database name. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `moodle` | Application database user. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | Generated password length. |
| `enable_auto_password_rotation` | `false` | Zero-downtime DB password rotation. |

### Group 13 — Jobs

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` and `nfs-init` jobs. |
| `cron_jobs` | `[]` | Supplemental Cloud Run Jobs triggered by Cloud Scheduler (the Moodle cron scheduler job is always created separately). |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/health.php`, 20 failures × 30 s | Up to 10 minutes for Moodle to complete first-boot setup. |
| `liveness_probe` | HTTP `/health.php`, 120 s initial delay | Periodic health check after startup. |
| `uptime_check_config` | disabled, path `/` | Optional Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Optional metric alert policies. |

### Group 21 — Redis Cache

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `true` | Use Redis for PHP sessions and Moodle application cache. |
| `redis_host` | `""` | Leave empty to use the NFS host IP (development only); set to a Cloud Memorystore IP for production. |
| `redis_port` | `6379` | Redis port (string type). |
| `redis_auth` | `""` | Optional Redis auth password (sensitive). |

### Group 22 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter (requires `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | Access level CIDRs / dry-run mode. |
| `enable_audit_logging` | `false` | Detailed Cloud Audit Logs. |

---

## 5. Outputs

These values are returned on a successful deployment and are the quickest way to
locate and explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Cloud Run service name. |
| `service_url` | Default `run.app` URL to reach Moodle. |
| `service_location` | Cloud Run service region. |
| `stage_services` | URLs of stage-specific service revisions (when Cloud Deploy is enabled). |
| `load_balancer_ip` | External load balancer IP (when Cloud Armor + custom domain is enabled). |
| `load_balancer_url` | HTTPS URL via the load balancer. |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` | Application database name. |
| `database_user` | Application database user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB host (sensitive) / port. |
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `nfs_server_ip` | Private IP of the Filestore NFS server (sensitive). |
| `nfs_instance_tags` | GCE network tags on the NFS instance. |
| `nfs_mount_path` | Container path where the NFS share is mounted. |
| `nfs_share_path` | Export path on the NFS server. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `uptime_check_names` | Names of the Cloud Monitoring uptime checks. |
| `initialization_jobs` / `nfs_setup_job` | Names of the setup and NFS init jobs. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details (repo, trigger, registry). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |
| `admin_password_secret` | Secret Manager secret holding the generated password of the Moodle administrator (username \"admin\"). Read it with: `gcloud secrets versions access latest --secret=<this value>` |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `database_type` | `POSTGRES_15` | Critical | Moodle requires PostgreSQL; `MOODLE_DB_TYPE = "pgsql"` is hardcoded — any other engine breaks startup. |
| `enable_nfs` | `true` | Critical | Moodle has no other place for its uploaded files. Without it the deployment is refused. |
| `execution_environment` | `gen2` (default) | Critical | NFS volume mounts are not supported in gen1; the service will not start with NFS enabled. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. |
| `enable_redis` | `true` | High | Without a shared session store, users on multi-instance deployments are logged out on each new instance. |
| `redis_host` | `""` (NFS) or explicit | High | No valid endpoint if Redis is on but NFS is off and no host is set. |
| `memory_limit` | `2Gi` | High | Too little memory causes PHP OOM during course imports or large file uploads. |
| `min_instance_count` / `cpu_always_allocated` | `1` / `true` for production | High | Both default `0` / `false` (cost-first cold-start): the service scales to zero and CPU is billed only per-request. `0` causes cold-start delays on the first request after idle, including the per-minute Cloud Scheduler hit to `admin/cli/cron.php` — Moodle officially supports this external-cron pattern, so scheduled tasks still run correctly (no feature loss), just with occasional added latency. Set both to `1` / `true` to eliminate cold starts and restore continuous operation. |
| `nfs_mount_path` | `/mnt/nfs` | High | Must match `MOODLE_DATA_DIR`; changing after first deploy moves the data root and breaks the installation. |
| `application_domains` + `MOODLE_REVERSE_PROXY` | set together | High | Without the reverse proxy flags, Moodle generates HTTP URLs behind an HTTPS load balancer, breaking links and logins. |
| `enable_cloud_armor` / `enable_iap` | enable for admin-facing | Medium | The admin UI is otherwise publicly reachable. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |
| `max_revisions_to_retain` | `7` | Low | Unlimited retained revisions can accumulate over time. |

---

For the foundation behaviour referenced throughout — service identity, ingress and
load balancing, scaling and concurrency, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image lifecycle — see
**[App_CloudRun](App_CloudRun.md)**. Moodle-specific shared configuration is
described in **[Moodle_Common](Moodle_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Moodle on Cloud Run](../labs/Moodle_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Moodle on GKE Autopilot](Moodle_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [Moodle Common — Shared Application Configuration](Moodle_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [Nextcloud on Google Cloud Run](Nextcloud_CloudRun.md), [OnlyOffice on Google Cloud Run](OnlyOffice_CloudRun.md), [Synapse on Google Cloud Run](Synapse_CloudRun.md), [Element on Google Cloud Run](Element_CloudRun.md) in the **Learning Management Platform** solution.
