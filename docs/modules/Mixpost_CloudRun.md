---
title: "Mixpost on Google Cloud Run"
description: "Configuration reference for deploying Mixpost on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Mixpost on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Mixpost_CloudRun.png" alt="Mixpost on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Mixpost is an open-source, self-hosted social media scheduling and management
platform — a Buffer/Hootsuite alternative for composing, scheduling, publishing,
and analysing posts across multiple social accounts from one dashboard. It ships
as a single Laravel application (nginx + PHP-FPM + supervisord running the queue
worker and scheduler inside one container, the official `inovector/mixpost`
image). This module deploys Mixpost on **Cloud Run v2** on top of the
[App_CloudRun](App_CloudRun.md) foundation, which provisions and manages the
shared Google Cloud infrastructure.

This guide focuses on the cloud services Mixpost uses and how to explore and
operate them from the Google Cloud Console and the command line. For the
mechanics common to every Cloud Run application — service identity, ingress and
load balancing, scaling and concurrency, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, backups, and the deployment lifecycle —
refer to the [App_CloudRun foundation guide](App_CloudRun.md) rather than
repeating them here.

> **Scheduled posts also go out while nobody uses the site, at most about 5 minutes late.** Cloud Run stops
> the container when nobody visits, and Mixpost's own scheduler and queue worker stop with it. A small Cloud Run
> job started by Cloud Scheduler, `<service>-mixpost-publish`, therefore publishes the posts that are due every
> 5 minutes. The site still scales to zero. The job costs about US$10 a month at this interval (list price,
> calculated, not taken from a bill); `scheduler_schedule` changes the interval or turns the job off.
> The job only publishes. Mixpost refreshes the statistics of connected accounts only while the site is in use.
> To have everything on time, set `min_instance_count = 1` and `cpu_always_allocated = true`, and
> `scheduler_schedule = ""`. Then one instance runs and is billed all the time: about $105 a month for 2 CPUs and
> 2 GiB (list price, calculated, not taken from a bill).
>
> **An existing site gets this timed job at its next update, without you choosing it.** It costs about US$10 a month
> (list price, calculated). There are two ways to switch it off, before the update or later: set
> `scheduler_schedule` to empty, which removes the job, or to `0 0 29 2 *`, which lets it run only on 29 February.
>
> **Before you update an older site:** Mixpost also publishes posts whose planned time is long past, all at the next
> run (read in its code, 3.0.1). Look at the scheduled posts first and delete or re-plan the old ones, or set
> `scheduler_schedule = ""` for the update. If the form does not accept an empty
> value (not tested), use `0 0 29 2 *`: it next runs on 29 February 2028.

---

## What Mixpost costs on RAD, and how that compares

**Running Mixpost in your own GCP project costs about $98.82/month in Google Cloud charges; RAD's module fee is a one-time 110 credits (or 99 credits in a RAD-managed project), covering setup and support -- not the ongoing cloud bill, which Google bills you directly in your own project or RAD meters hourly in credits in a RAD-managed one.**
Or see the GKE guide for the alternative deployment target; either way, if you deploy into a RAD-managed project you can pause the whole thing for free when you are not using it -- see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below.

### What you pay on RAD

| | Your own project | RAD-managed project |
|---|---|---|
| Module fee | 110 credits, once | 99 credits, once (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | ~$98.82/month, billed to your own billing account at Google's list price | ~67 credits/day, metered hourly by RAD at list price plus margin |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| Cloud Run, 2x vCPU / 2 GiB (scaleToZero) | $28.37 |
| Cloud SQL for MySQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | $51.02 |
| NFS/cache file server (small VM) | $13.43 |
| Cloud NAT and networking | $5.00 |
| Cloud Storage (add-ons, backups) | $1.00 |
| **Total** | **$98.82** |

The table does not include the timed publishing job (`<service>-mixpost-publish`). At the default interval of 5 minutes it adds about $10 a month (list price, calculated, not taken from a bill), because each run is billed for at least one minute. Every 15 minutes costs a third of that. `scheduler_schedule` sets the interval; empty turns the job off.

### How it compares

- There is no verified official managed SaaS for Mixpost to compare against, so the honest baseline is a bare VPS: Hetzner CPX22 (2 vCPU/4GB) runs about **$24/month**, a DigitalOcean 2 vCPU/4GB Droplet is also **$24/month**, and a GCP Compute Engine e2-standard-2 (2 vCPU/8GB) is about **$49/month** -- plus the admin's own time for backups, security patches and upgrades, which RAD's managed Cloud SQL, Secret Manager and monitoring cover for you.
- RAD is not meant to be cheaper than a VPS in cash terms, and usually is not -- for a small team's social scheduling tool, the real argument is what RAD manages for you (backups, patching, secrets, monitoring) rather than the sticker price.
- Either way, this is a small team's social scheduling tool, so the running cost above is what actually drives the bill, not the module fee -- and that running cost is the one you can pause (see below).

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
to delete Mixpost outright and redeploy it later. A redeploy costs the module fee again (builds are included) -- 110 credits.

Deleting saves money only once Mixpost would otherwise sit unused long enough to clear that
redeploy cost against its own daily running cost -- against the own-project total above, that
works out to about 3 days or more. Most of the running cost here is usually the database and the shared file/cache VM; they stop only when nothing else in the project uses them, so deleting this app while something else shares the project saves only this app's own compute part.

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

Mixpost runs as a single, self-contained web container on Cloud Run v2 — no
separate build step, since the official prebuilt image is deployed directly.

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | nginx + PHP-FPM + supervisord container listening on port 80, 2 vCPU / 2 GiB by default; serverless autoscaling |
| Timed publishing job | Cloud Run job + Cloud Scheduler | `<service>-mixpost-publish` publishes the posts that are due every 5 minutes, also while the site is scaled to zero; set by `scheduler_schedule` |
| Database | Cloud SQL for MySQL 8.0 | Required and fixed — `Mixpost_Common` hardcodes `MYSQL_8_0` |
| Queue, cache & sessions | Redis | Enabled by default; drives `QUEUE_CONNECTION`/`CACHE_DRIVER`/`SESSION_DRIVER`; defaults to the co-located NFS server IP when no external host is given |
| Object storage | Cloud Storage | A `storage` bucket provisioned automatically by `Mixpost_Common` |
| Secrets | Secret Manager | Auto-generated Laravel `APP_KEY`; database password |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL; optional external HTTPS load balancer + custom domain |

**Sensible defaults worth knowing up front:**

- **MySQL 8.0 is mandatory.** `Mixpost_Common` sets `database_type = "MYSQL_8_0"`
  and `DB_CONNECTION = "mysql"` unconditionally; the `database_type` variable's
  face value is not actually forwarded from the application module for the
  Mixpost engine choice — only MySQL is supported.
- **The database is reached over a Cloud SQL Auth Proxy Unix socket, not TCP.**
  `enable_cloudsql_volume` defaults `false` on this module (unlike most
  MySQL/Laravel Cloud Run modules) — check the deployed revision if the app
  cannot reach the database; enabling it mounts the socket at
  `/cloudsql` and `db-init.sh` auto-detects the connection type
  (`-S <socket>` vs `-h <host> --get-server-public-key`).
- **Redis is on by default and effectively required.** `enable_redis = true`
  wires `QUEUE_CONNECTION`, `CACHE_DRIVER`, and `SESSION_DRIVER` to `redis`
  (falling back to `sync`/`file` only when disabled) — this merge happens in
  the Application module's own `main.tf` locals, not in `Mixpost_Common`. When
  `redis_host` is empty, the NFS server VM's IP is used as the Redis endpoint
  (requires `enable_nfs = true`).
- **`min_instance_count = 0`, `cpu_always_allocated = false` — cold-start,
  request-based billing.** Unlike the GKE variant (which defaults `min = 1` to
  keep the in-pod scheduler running continuously), the Cloud Run variant
  scales to zero between requests. Mixpost's own scheduler and queue worker stop
  with it, so the timed job `<service>-mixpost-publish` publishes the posts that
  are due every 5 minutes (`scheduler_schedule`). Statistics of connected
  accounts are refreshed only while the site is in use. To have everything on
  time, set `cpu_always_allocated = true` **and** `min_instance_count = 1`, and
  turn the job off with `scheduler_schedule = ""`.
- **NFS is enabled by default** (`enable_nfs = true`, `/mnt/nfs`) for shared
  media/file storage, and doubles as the default Redis host when `redis_host`
  is left blank.
- **`APP_KEY` is generated automatically** and stored in Secret Manager in
  Laravel's native `base64:<value>` format — never rotate it after first boot.
- **Laravel DB env mapping is hardcoded in `main.tf`.** `db_user_env_var_name =
  "DB_USERNAME"`, `db_name_env_var_name = "DB_DATABASE"`, and
  `service_url_env_var_name = "APP_URL"` are set in the Application module's
  `main.tf` (not operator-configurable) so the Foundation's tenant-scoped
  `DB_USER`/`DB_NAME`/service URL land on the environment variable names
  Laravel's `env()` actually reads.
- **Both health checks ask for the page `/`.** Mixpost answers it with a redirect to
  its login page, which Cloud Run accepts. The web server opens its port several
  seconds before the app answers, so a check of the port alone sent visitors to an
  error page after each start.
- **`container_image_source = "prebuilt"`** deploys `inovector/mixpost:<version>`
  directly; there is no custom Dockerfile build for this module.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names
are reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the Mixpost service

Mixpost runs as a Cloud Run v2 service that scales by request load between
the minimum and maximum instance counts. The maximum is one instance by default:
every container runs Mixpost's scheduler and queue workers, so with more than
one a scheduled post can be handled more than once. Each deployment creates an immutable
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

Mixpost stores all application data (social accounts, posts, media metadata,
users) in a managed Cloud SQL for MySQL 8.0 instance. On first deploy the
`db-init` initialization Job creates the application database (`utf8mb4`) and
user and grants privileges; the connection method (socket vs TCP) is
auto-detected from `$DB_HOST`.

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

A dedicated **Cloud Storage** `storage`-suffixed bucket is provisioned
automatically by `Mixpost_Common`. Additional buckets can be declared via
`storage_buckets`.

- **Console:** Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
  gcloud storage ls gs://<bucket-name>/        # bucket name is in the Outputs
  ```

See [App_CloudRun](App_CloudRun.md) for GCS Fuse and CMEK options.

### D. Redis (queue, cache & sessions)

Redis is **enabled by default** (`enable_redis = true`), driving
`QUEUE_CONNECTION`, `CACHE_DRIVER`, and `SESSION_DRIVER`. No dedicated
Memorystore instance is provisioned by this module — unless `redis_host` is
overridden to an external instance, Redis is expected at the NFS server VM's
IP (the same Compute Engine VM that serves NFS also runs Redis in this
repository's shared-infrastructure convention).

- **Console:** Memorystore → Redis (only if pointed at a managed instance);
  otherwise Compute Engine → VM instances for the NFS/Redis host.
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)' | grep -E 'QUEUE_CONNECTION|CACHE_DRIVER|SESSION_DRIVER'
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"
  ```

### E. Secret Manager

One Mixpost-specific secret is generated automatically: the Laravel `APP_KEY`
(`secret-<resource_prefix>-<application_name>-app-key`), a random 32-character
value base64-encoded in Laravel's native `base64:<value>` format. The database
password is managed separately by the foundation.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~mixpost"
  gcloud secrets versions access latest --secret=<app-key-secret-name> --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md) for injection and rotation details.

### F. Cloud Filestore (NFS)

**Enabled by default** (`enable_nfs = true`), mounted at `/mnt/nfs` for shared
media/upload persistence, and — when `redis_host` is left blank — also the
default Redis endpoint.

- **Console:** Filestore → Instances; or Compute Engine → VM instances if the
  Redis/NFS host is the repository's self-managed NFS VM.
- **CLI:**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"
  ```

### G. Networking & ingress

The service is reachable at its `run.app` URL by default. An external HTTPS
load balancer with a custom domain, Cloud CDN, and Cloud Armor can be layered
on; ingress settings and VPC egress control connectivity.

- **Console:** Cloud Run (service URL); Network services → Load balancing.
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md).

### H. Cloud Logging & Monitoring

Container logs flow to Cloud Logging; Cloud Run and Cloud SQL metrics flow to
Cloud Monitoring, with optional uptime checks and alert policies.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Mixpost Application Behaviour

- **First-deploy database setup.** The `db-init` initialization Job runs
  `db-init.sh` using `mysql:8.0-debian`. It auto-detects whether `$DB_HOST` is
  a Unix socket path (`-S`) or a TCP host (`-h ... --get-server-public-key`,
  needed because MySQL 8's `caching_sha2_password` refuses to send a password
  over what looks like an unencrypted connection), idempotently creates the
  application database with `utf8mb4`, creates the application user, and
  grants privileges. The job is safe to re-run (`execute_on_apply = true`,
  `max_retries = 1`).
- **No separate migration job.** The prebuilt `inovector/mixpost` image's
  built-in supervisord entrypoint runs `php artisan migrate --force` on every boot, so there is no distinct migrate init job —
  upgrading `application_version` applies schema changes automatically on next
  start.
- **`APP_KEY` is immutable after first boot.** Generated once by
  `Mixpost_Common` and written to Secret Manager as `base64:<32-char value>`.
  Rotating it invalidates encrypted session/cookie data and any encrypted
  database fields.
- **The first account is created for you.** While Mixpost has no account, every visitor gets its installation page and creates the only account. The job `first-account` therefore creates it before the site is public: sign-in email `mixpost_admin_email`, password generated and kept in Secret Manager (output `admin_password_secret`). The site does not start while it has no account. A site that already has an account is not changed. Change the password after the first sign-in.
- **Work on an idle site.** Cloud Run stops the container when nobody visits, and Mixpost's own scheduler
  stops with it. A Cloud Run job started by Cloud Scheduler, `<service-name>-mixpost-publish`, publishes the posts that are due
  every 5 minutes (`scheduler_schedule`). It does not start the site, so the site still scales to zero.
  The job starts in the middle of a minute, because the site's own scheduler starts at the full minute. This
  makes it less likely that both handle the same item, but does not rule it out. A run can take up to 4 minutes,
  so do not choose an interval shorter than 5 minutes.
  The job only publishes. Mixpost refreshes the statistics of connected accounts only while the site is in use.
  Inspect the job:
  ```bash
  gcloud scheduler jobs list --location "$REGION" --project "$PROJECT"
  gcloud run jobs executions list --job <service-name>-mixpost-publish --project "$PROJECT" --region "$REGION"
  ```
- **Health path.** The startup and the liveness probe are `HTTP` on `/`, which
  Mixpost answers with a redirect to its login page.
- **Addresses with `https`.** Cloud Run ends the encryption in front of the container.
  At start the module tells the image's web server to pass on how the visitor came, so
  Mixpost writes its own addresses with `https://`. Without it, browsers block the
  sign-in form.
- **Inspect job execution:**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```
- **Inspect the running configuration:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)' | grep -E 'DB_|APP_URL|QUEUE_CONNECTION'
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Mixpost are listed; every other input is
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
| `application_name` | `mixpost` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `Mixpost` | Human-readable name shown in the Console. |
| `application_description` | `Mixpost - Open-source social media management platform`. Not shown in the form: this setting has no effect; it is not shown anywhere. | Service description. |
| `application_version` | `latest` | `inovector/mixpost` image tag deployed directly (prebuilt, no custom build). |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_image_source` | `prebuilt` | Deploys `inovector/mixpost` directly; forwarded explicitly so the Foundation does not treat this as a custom build with no Dockerfile. |
| `container_image` | `""` | Override to a mirrored or custom image URI. |
| `cpu_limit` | `2000m` | 2 vCPU recommended. |
| `memory_limit` | `2Gi` | Mixpost requires at least 2Gi for media processing and queue workers. |
| `cpu_always_allocated` | `false` | Cold-start/request-based billing. Set `true` (with `min_instance_count >= 1`) to keep the Laravel scheduler/queue worker running continuously; otherwise the timed job (`scheduler_schedule`) publishes the posts that are due every 5 minutes. |
| `min_instance_count` | `0` | `0` enables scale-to-zero; set `1` to avoid cold starts. Scheduled posts do not need it (see `scheduler_schedule`). |
| `max_instance_count` | `1` | Cost ceiling. Default 1: every container runs Mixpost's scheduler and queue workers, so with more than one a scheduled post can be handled more than once. Raise it only if you accept that. |
| `container_port` | `80` | nginx + PHP-FPM serve plain HTTP on port 80. |
| `execution_environment` | `gen2` | Gen2 required for NFS and GCS Fuse mounts. |
| `timeout_seconds` | `300` | Maximum request duration (0–3600 seconds). |
| `enable_cloudsql_volume` | `false` | Cloud SQL Auth Proxy Unix socket. Enable for socket-based connections; `db-init.sh` auto-detects socket vs TCP either way. |
| `enable_image_mirroring` | `true` | Mirror the Mixpost image into Artifact Registry. |
| `traffic_split` | `[]` | Split traffic across revisions for staged rollouts. |
| `max_revisions_to_retain` | `7` | Declared for convention parity; not referenced by this module's deployment. |
| `container_protocol` | `http1` | `h2c` available if the app supports HTTP/2 cleartext. |
| `cloudsql_volume_mount_path` | `/cloudsql` | Mount path for the Cloud SQL Auth Proxy socket. |

### Group 5 — Access & Ingress Control

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | Public ingress for the Mixpost UI and any inbound social-platform webhooks. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Route only RFC 1918 traffic via VPC. |
| `enable_iap` | `false` | Require Google sign-in. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access through IAP. |

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. Core `APP_*`/`DB_*`/`MAIL_*` values are set automatically. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |
| `explicit_secret_values` | `{}` | Raw sensitive values written directly into Secret Manager during deployment. |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency. |

### Group 7 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore from a backup on deploy. **Restores only into an empty database,** so restore into a new site. On a site with data the import stops, nothing is changed, and the update fails; the error in the job's log names the one-time permission that replaces the data on purpose. |
| `restore_data_keys` | `{}` | Only at the first deployment of a site you restore into: the keys of the site that made the backup. See below. |

**Keys after a restore.** Part of what this application keeps is stored under a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `APP_KEY`: the access tokens of the connected social accounts and the other encrypted values in Mixpost. It is not in a backup. Each backup notes a fingerprint of it, and a restore into a site with another key stops before it changes anything and says how to go on. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { APP_KEY = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_CloudRun guide, "Keys after a restore".

### Group 8 — CI/CD & Binary Authorization

Standard App_CloudRun Cloud Build / Cloud Deploy integration — see
[App_CloudRun](App_CloudRun.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 9 — NFS Instance & Custom SQL

| Variable | Default | Description |
|---|---|---|
| `nfs_instance_name` / `nfs_instance_base_name` | _(set)_ | Existing NFS instance / base name for an inline one. Of these, `nfs_instance_base_name` has no effect and is not shown in the form. |
| `enable_custom_sql_scripts` / `custom_sql_scripts_bucket` / `custom_sql_scripts_path` / `custom_sql_scripts_use_root` | off | Run SQL from a GCS bucket after provisioning. See [App_CloudRun](App_CloudRun.md). |

### Group 10 — Cloud Armor, CDN & Image Retention

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provision Global HTTPS LB + Cloud Armor WAF. |
| `admin_ip_ranges` | `[]` | CIDR ranges exempted from WAF rules. |
| `application_domains` | `[]` | Custom domain names for the HTTPS LB. |
| `enable_cdn` | `false` | Enable Cloud CDN on the HTTPS LB backend. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(set)_ | Artifact Registry cleanup policy. |

### Group 11 — Storage & Filesystem

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Create GCS buckets defined in `storage_buckets`. |
| `storage_buckets` | `[{ name_suffix = "storage" }]` | The auto-provisioned bucket plus any additional buckets. |
| `enable_nfs` | `true` | On by default for shared media/uploads, and doubles as the default Redis host source. |
| `nfs_mount_path` | `/var/www/html/storage/app/public` | Mount path inside the container. |
| `gcs_volumes` | `[]` | GCS Fuse volume mounts (requires gen2). |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | Fixed by `Mixpost_Common`; not overridable to another engine. |
| `application_database_name` | `mixpost` | Database name. Immutable after first deploy. |
| `application_database_user` | `mixpost` | Application database user; password auto-generated in Secret Manager. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off | DB password rotation. |

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` job. |
| `scheduler_schedule` | `*/5 * * * *` | How often the job `<service>-mixpost-publish` publishes the posts that are due, as a cron expression. A scheduled post goes out at most about 5 minutes late. About US$10 a month at this interval (each run is billed for at least one minute); every 15 minutes costs a third. Empty turns it off, for example when one container always runs. The job only publishes; statistics of connected accounts are refreshed while the site is in use. |
| `cron_jobs` | `[]` | Your own timed jobs (Cloud Run jobs started by Cloud Scheduler). They are added after the built-in publishing job, which needs no entry here. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/`, 90s delay | No effect: `main.tf` sets the startup probe (HTTP `/`, 60s delay, `failure_threshold=36`). |
| `liveness_probe` | HTTP `/`, 120s delay, `failure_threshold=3` | Liveness probe; Mixpost answers `/` with a redirect to its login page. |
| `startup_probe_config` | HTTP `/`, 90s delay | Alternative structured probe (config-object default; superseded by the `startup_probe` override above for the actual Cloud Run revision). |
| `health_check_config` | HTTP `/`, 120s delay | Alternative structured liveness probe. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Cloud Monitoring uptime check; disabled by default. |
| `alert_policies` | `[]` | Metric alert policies. |

### Group 21 — Redis Cache & Queue

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `true` | Wires `QUEUE_CONNECTION`/`CACHE_DRIVER`/`SESSION_DRIVER` to `redis`; falls back to `sync`/`file` when disabled. |
| `redis_host` | `""` | Leave empty to use the NFS server IP (requires `enable_nfs = true`). |
| `redis_port` | `6379` | Redis port. |
| `redis_auth` | `""` | Optional Redis auth password (sensitive). |

### Group 22 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter (requires `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | Access level CIDRs / dry-run mode. |
| `enable_audit_logging` | `false` | Detailed Cloud Audit Logs. |

### Group 23 — Mixpost Application Settings

| Variable | Default | Description |
|---|---|---|
| `mixpost_admin_email` | `admin@example.com` | Sign-in email of the first account. The job `first-account` creates it with a generated password (Secret Manager, output `admin_password_secret`) before the site is public. Only used while the site has no account. |
| `mail_from_name` | `Mixpost` | Sender display name on outgoing emails (`MAIL_FROM_NAME`). |
| `mail_from_address` | `mixpost@example.com` | Sender address on outgoing emails (`MAIL_FROM_ADDRESS`); `MAIL_MAILER = "smtp"` is set automatically. |

All other inputs follow standard [App_CloudRun](App_CloudRun.md) behaviour.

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
| `admin_password_secret` | Secret Manager secret with the generated password of the first account (sign-in email: mixpost_admin_email) |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_CloudRun](App_CloudRun.md) foundation engine, which validates values *and combinations* at plan time — a read replica without its primary, IAP with no authorized identities, a `gen1` runtime with NFS/GCS mounts, an out-of-range `redis_port`/`backup_retention_days`. Invalid configuration fails the **plan** with a clear, named error before any resource is created, so most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `database_type` | `MYSQL_8_0` (fixed) | Critical | Not overridable to another engine; `Mixpost_Common` hardcodes MySQL regardless of this variable's face value. |
| `application_database_name` / `application_database_user` | Set once | Critical | Immutable after first deploy; renaming recreates the DB/user and orphans all data. |
| `APP_KEY` (auto-generated) | Never rotate after first boot | Critical | Rotating the Laravel key invalidates encrypted session/cookie data and any encrypted database fields. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. **Restores only into an empty database,** so restore into a new site. On a site with data the import stops, nothing is changed, and the update fails; the error in the job's log names the one-time permission that replaces the data on purpose. |
| `scheduler_schedule` | `*/5 * * * *`; empty only with `cpu_always_allocated = true` and `min_instance_count = 1` | High | If it is empty while the site scales to zero, scheduled posts go out only while somebody uses the site, with no error message. |
| `enable_redis` + `redis_host` / `enable_nfs` | `true` + NFS on, or an explicit `redis_host` | High | Enabling Redis with no host source (no `redis_host`, no NFS) leaves the Redis connection blank and the app fails to queue/cache/session correctly. |
| `enable_cloudsql_volume` | Match the app's DB connection expectations | High | This module defaults it `false` (TCP/private-IP); if `db-init` or the app cannot reach the DB, verify whether a socket (`true`) or TCP path is actually being used at the deployed revision. |
| `memory_limit` | `2Gi` | High | Mixpost requires at least 2Gi for media processing and queue workers; lower values risk OOM kills under concurrent load. |
| `mixpost_admin_email` | Set your own address before the first deployment | Medium | It is the sign-in email of the first account. Read the password from the secret named in the output `admin_password_secret` and change it after the first sign-in. |
| `min_instance_count` | `0` for cost, `1` for latency | Medium | Scale-to-zero (`0`) adds cold-start delay on the first request after idle. Scheduled posts still go out through the timed job. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |
| `enable_cloud_armor` | enable for production | Medium | The admin UI and login are publicly reachable without WAF protection. |

---

For the foundation behaviour referenced throughout — service identity, scaling
and concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_CloudRun](App_CloudRun.md)**. Mixpost-specific application configuration
(the `APP_KEY` secret, the `db-init` script, and the environment variables
merged into the container) is shared with the GKE variant via the internal
`Mixpost_Common` module, which is not deployed directly and does not yet have
its own configuration guide.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Mixpost on Cloud Run](../labs/Mixpost_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Mixpost on GKE Autopilot](Mixpost_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [Mixpost Common — Shared Application Configuration](Mixpost_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [Mautic on Google Cloud Run](Mautic_CloudRun.md), [Listmonk on Google Cloud Run](Listmonk_CloudRun.md), [Matomo on Google Cloud Run](Matomo_CloudRun.md), [Shlink on Google Cloud Run](Shlink_CloudRun.md) in the **Marketing Automation Suite** solution.
