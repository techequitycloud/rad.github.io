---
title: "n8n on Google Cloud Run"
description: "Configuration reference for deploying n8n on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# n8n on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/N8N_CloudRun.png" alt="n8n on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

n8n is a fair-code workflow automation platform that connects APIs, databases, and
services with a visual node editor. This module deploys n8n on **Cloud Run v2**
on top of the [App_CloudRun](App_CloudRun.md) foundation, which provisions and
manages the shared Google Cloud infrastructure.

This guide focuses on the cloud services n8n uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics common to
every Cloud Run application — service identity, ingress and load balancing, scaling
and concurrency, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service
Controls, backups, and the deployment lifecycle — refer to the
[App_CloudRun foundation guide](App_CloudRun.md) rather than repeating them here.

---

## What N8N costs on RAD, and how that compares

**Running N8N in your own GCP project costs about $117.79/month in Google Cloud charges; RAD's module fee is a one-time 110 credits (or 99 credits in a RAD-managed project), covering setup and support -- not the ongoing cloud bill, which Google bills you directly in your own project or RAD meters hourly in credits in a RAD-managed one.**
Or see the GKE guide for the alternative deployment target; either way, if you deploy into a RAD-managed project you can pause the whole thing for free when you are not using it -- see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below.

### What you pay on RAD

| | Your own project | RAD-managed project |
|---|---|---|
| Module fee | 110 credits, once | 99 credits, once (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | ~$117.79/month, billed to your own billing account at Google's list price | ~85 credits/day, metered hourly by RAD at list price plus margin |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 1 GiB (alwaysOn) | $47.34 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | $51.02 |
| NFS/cache file server (small VM) | $13.43 |
| Cloud NAT and networking | $5.00 |
| Cloud Storage (add-ons, backups) | $1.00 |
| **Total** | **$117.79** |

### How it compares

- n8n's own official managed cloud (n8n Cloud) starts at **€20/month** billed annually for the Starter plan (2,500 workflow executions) (source: https://n8n.io/pricing), run by the project itself with no infrastructure to operate -- the comparison that matters here is less the sticker price and more whether you want the vendor's own cloud or your own GCP project with RAD managing it.
- Running it yourself on a bare VPS sized to this workload (a smaller box is enough -- Hetzner CX11-class or a DigitalOcean 1 vCPU/1-2GB Droplet runs **$6-12/month** -- but it still needs someone to patch it, back it up and watch it, which RAD's managed Cloud SQL, Secret Manager and monitoring cover for you) is the cheaper-again option in cash terms, since this module's own footprint is small -- but you are back to patching and backing it up yourself.
- Either way, this is a team's workflow-automation backbone, so the running cost above is what actually drives the bill, not the module fee -- and that running cost is the one you can pause (see below).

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
to delete N8N outright and redeploy it later. A redeploy costs the module fee again (builds are included) -- 110 credits.

Deleting saves money only once N8N would otherwise sit unused long enough to clear that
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

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; radmodules.dev/pricing for RAD's own fees and daily-credit estimates; https://cloud.google.com/resource-manager/docs/delete-restore-projects for the pause/restore mechanics; https://n8n.io/pricing for the named competitor's price.

## 1. Overview

n8n runs as a Node.js container on Cloud Run v2. The deployment wires together a
focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Node.js service, 1 vCPU / 1 GiB by default, always-on (instance-based billing, `min_instance_count = 1`) so cron/schedule triggers and queue execution fire without an inbound request |
| Database | Cloud SQL for PostgreSQL 15 | Required — n8n uses PostgreSQL for all workflow and credential data |
| Shared files | Filestore (NFS) | Binary file data shared across all instances; also serves as the default Redis endpoint |
| Object storage | Cloud Storage | A dedicated data bucket |
| Queue & coordination | Redis | Address passed to n8n; used only if you set up queue mode yourself |
| Secrets | Secret Manager | Auto-generated encryption key, password of the first owner, and SMTP password placeholder |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL, optional external HTTPS load balancer + custom domain |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** The database engine is fixed; selecting any other
  engine or `NONE` breaks startup.
- **One copy of n8n runs.** Without queue mode, several copies can run the same trigger more
  than once: with two copies, n8n 2.4.7 ran every schedule twice. The module therefore runs one
  instance unless `environment_variables` sets `EXECUTIONS_MODE = "queue"`.
- **The first owner is created for you.** The `n8n-prepare` job creates it from `admin_email`
  and a generated password before the site is public. Read the password from the secret named in
  the `admin_password_secret` output. A site that already has an owner is not changed.
- **`/metrics` is off.** It has no sign-in, so it would be public. Set `N8N_METRICS = "true"` in
  `environment_variables` only if the site is not reachable from the internet.
- **The encryption key is irreplaceable.** `N8N_ENCRYPTION_KEY` is generated once
  and stored in Secret Manager. All workflow credentials are encrypted with it. If
  the key is rotated or deleted, every saved credential becomes permanently
  unreadable.
- **`min_instance_count` defaults to `1`.** n8n keeps one instance warm so
  webhooks and the scheduler/queue trigger without cold-start delay. Set it to `0`
  only if occasional webhook latency on cold start is acceptable.
- **`WEBHOOK_URL` and `N8N_EDITOR_BASE_URL` are pre-set** to the predicted Cloud
  Run service URL so webhooks resolve correctly from first start. If a custom domain
  is added later, redeploy to update these values.
- **Gen2 execution environment is required** for NFS mounts. `execution_environment`
  defaults to `"gen2"`.
- The **SMTP password** secret is seeded with a dummy value; update it in Secret
  Manager before configuring email sending.

---


**Its own Redis databases.** On the tenant's shared Redis this site uses its own block of ten
databases; the platform gives the first as `RAD_REDIS_DATABASE`. Until 2026-12-26 it used
database 0, which every other site of this app in the tenant used too, so one site could
read the other's cache and take its queued jobs. At the first update after that date the site
moves to its own databases, and what was in the old one is left behind, once: users may have to
sign in again, and a job that was waiting at that moment does not run. With `redis_host` set
(a Redis of your own) nothing changes.

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names are
reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the n8n service

n8n runs as a Cloud Run v2 service that autoscales by request load between the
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

n8n stores all workflow definitions, execution history, and encrypted credentials
in a managed Cloud SQL for PostgreSQL 15 instance. The service connects privately
through the **Cloud SQL Auth Proxy** over a Unix socket (no public IP). The
`entrypoint.sh` script translates the platform-injected `DB_*` variables to
n8n-native `DB_POSTGRESDB_*` variables at runtime. On first deploy an
initialization Job creates the application database and user.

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

Binary files uploaded to or produced by workflows are written to a **Filestore
(NFS)** share mounted into the service so all instances share the same data
(`N8N_DEFAULT_BINARY_DATA_MODE=filesystem`). The NFS host IP also serves as the
default Redis endpoint when no explicit `redis_host` is configured. A dedicated
**Cloud Storage** bucket is provisioned for broader data persistence.

- **Console:** Filestore → Instances; Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/        # bucket name is in the Outputs
  ```

See [App_CloudRun](App_CloudRun.md) for the NFS mount, GCS Fuse, and CMEK.

### D. Redis

The module passes a Redis address to n8n, but n8n uses Redis only in **queue mode**. This
module does not set queue mode up: it sets no `EXECUTIONS_MODE` and starts no workers, so n8n
runs in its default mode and does not use Redis. To build queue mode yourself, set
`EXECUTIONS_MODE = "queue"` in `environment_variables` and run the n8n workers; that has not
been tested with this module. When no Redis host is set and NFS is enabled, the address is the
NFS server's IP.

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager

The n8n encryption key and the SMTP password placeholder are stored in Secret
Manager and injected into the service at runtime.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  # Update the SMTP password with the real credential:
  echo -n "my-real-smtp-password" | \
    gcloud secrets versions add <smtp-secret-name> --data-file=- --project "$PROJECT"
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

## 3. n8n Application Behaviour

- **First-deploy database setup.** An initialization Job (`db-init`) uses
  `postgres:15-alpine` to create the n8n database and user before the service
  starts. It is idempotent.
- **Environment variable translation.** `entrypoint.sh` maps `DB_HOST`, `DB_NAME`,
  `DB_USER`, and `DB_PASSWORD` (injected by the platform) to the n8n-native
  `DB_POSTGRESDB_*` equivalents at container startup.
- **Owner account.** `n8n-prepare` runs after `db-init` and creates the first owner if the site
  has none. After that, n8n manages the password; changing the secret does not change it.
- **Version updates.** Changing `application_version` builds an image with that n8n release, and
  n8n upgrades its database at the first start. Back up the database first: n8n does not support
  going back to an older release on an upgraded database.
- **Webhook URL stability.** `WEBHOOK_URL` and `N8N_EDITOR_BASE_URL` are set to the
  predicted Cloud Run service URL before deployment. Adding a custom domain later
  requires a redeploy to update these values.
- **Scale-to-zero and webhooks.** `min_instance_count` defaults to `1`, keeping an
  instance warm for webhook workloads. Setting it to `0` means no instance is
  running when idle — external services calling webhooks will experience cold-start
  latency and timeouts if the calling service has a short timeout.
- **Binary data storage.** `N8N_DEFAULT_BINARY_DATA_MODE=filesystem` directs n8n
  to write binary files to the NFS-mounted filesystem rather than the database,
  which is required for multi-instance deployments.
- **Health path.** Startup and liveness probes target the n8n root (`/`), which
  returns HTTP 200 only once the application is fully initialised. The startup probe
  uses a 120-second initial delay for first-boot setup.
- **Encryption key criticality.** `N8N_ENCRYPTION_KEY` encrypts all workflow
  credentials. If it changes, all saved credentials become permanently unreadable.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for n8n are listed; every other input is
inherited from [App_CloudRun](App_CloudRun.md) with its standard behaviour.

### Group 1 — Project & Identity

| Variable | Default | Description |
|---|---|---|
| `project_id` | _(required)_ | Target Google Cloud project. |
| `region` | `us-central1` | Region for the service and regional resources. |
| `tenant_id` | `demo` | Short suffix that makes resource names unique per environment. |
| `support_users` | `[]` | Emails granted project access and monitoring alerts. |
| `resource_labels` | `{}` | Labels applied to all resources. |

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `n8n` | Base name for resources. Do not change after first deploy. |
| `display_name` | `N8N Workflow Automation` | Friendly name shown in the Console. |
| `description` | _(set)_ | Cloud Run service description. |
| `application_version` | `2.49.9` | The n8n release to install: an exact version, 2.4.7 or newer. `latest` installs 2.49.9. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only without deploying the container. |
| `cpu_limit` | `1000m` | CPU per instance. |
| `memory_limit` | `1Gi` | Memory per instance. |
| `min_instance_count` | `1` | Minimum instances. Keeps an instance warm for webhook workloads by default; set `0` to scale to zero. |
| `cpu_always_allocated` | `true` | CPU allocated at all times (instance-based billing) — n8n's cron/schedule triggers and queue execution fire without an inbound request. |
| `max_instance_count` | `1` | Used only with `EXECUTIONS_MODE = "queue"`; otherwise one copy runs. |
| `container_port` | `5678` | n8n listens on port 5678. |
| `execution_environment` | `gen2` | Cloud Run execution generation. Gen2 required for NFS mounts. |
| `timeout_seconds` | `300` | Max request duration in seconds. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy for socket connections. |
| `enable_image_mirroring` | `true` | Mirror the n8n image into Artifact Registry. |
| `traffic_split` | `[]` | Split traffic across revisions for staged rollouts. |
| `max_revisions_to_retain` | `7` | Number of old Cloud Run revisions to keep. |

### Group 5 — Access & Ingress Control

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | Which networks may reach the service (`all` / `internal` / `internal-and-cloud-load-balancing`). |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | How outbound traffic is routed through the VPC connector. |
| `enable_iap` | `false` | Require Google sign-in via Identity-Aware Proxy. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access through IAP. |

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | SMTP placeholder defaults | Extra non-secret settings. Core `N8N_*` and `DB_TYPE` values are set automatically. The default map includes `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SSL`, and `EMAIL_FROM` ready to override. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |
| `secret_propagation_delay` / `secret_rotation_period` | _(set)_ | Replication wait / rotation cadence. |

**Mail.** Fill in `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_SSL` and `EMAIL_FROM` in `environment_variables`; the start
script hands them to n8n under n8n's own names (`N8N_SMTP_*`). `SMTP_SSL` is `true` for port 465 and `false` for port 587,
where n8n switches to encryption by itself. `EMAIL_FROM` is needed when the user name is no mail address (SendGrid: `apikey`). Google Cloud blocks port 25 to outside servers. The password is `SMTP_PASSWORD`
(as a reference in `secret_environment_variables`) or a new version of the secret behind `N8N_SMTP_PASS`. Whoever sets
`N8N_SMTP_HOST` uses n8n's own names for all of them, and the names above are then ignored.

### Group 7 — Backup & Restore

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore from a backup on deploy. |
| `restore_data_keys` | `{}` | Only at the first deployment of a site you restore into: the keys of the site that made the backup. See below. |

**Keys after a restore.** Part of what this application keeps is stored under a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `N8N_ENCRYPTION_KEY`: all credentials saved in n8n. It is not in a backup made since this version; older ones hold it, see below. Each backup notes a fingerprint of it, and a restore into a site with another key stops before it changes anything and says how to go on. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { N8N_ENCRYPTION_KEY = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_CloudRun guide, "Keys after a restore".

**Older backups hold the key.** n8n writes its key in plain text into its own folder on the shared disk, and backups made
before this version copied that folder. The key is in such an archive as `nfs_files/n8n/.n8n/config`, beside the
database: whoever can read the archive can open every credential saved in n8n. Backups made since leave this one file
out, and the log of the backup job says so; n8n makes the file again at its next start. For the older ones:

- See which archives hold it: `gcloud storage cat gs://BUCKET/backups/backup-TIME.tar.gz | tar -tz | grep n8n/.n8n/config`
- Limit who can read the backups bucket, and any place you copied an archive to.
- Make a new backup first. Then delete the older archives you no longer need:
  `gcloud storage rm gs://BUCKET/backups/backup-TIME.tar.gz`. A deleted archive can still be brought back for a while,
  because the bucket keeps deleted files. The backup job also removes archives older than `backup_retention_days`,
  but it always keeps the newest three.
- If somebody who should not have read an archive may have done so, change the passwords and tokens of the accounts
  saved in n8n. Do not change `N8N_ENCRYPTION_KEY` itself: what is saved under it could no longer be read.

### Group 8 — CI/CD & Binary Authorization

Standard App_CloudRun Cloud Build / Cloud Deploy integration — see
[App_CloudRun](App_CloudRun.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 9 — Custom SQL

| Variable | Default | Description |
|---|---|---|
| `enable_custom_sql_scripts` / `custom_sql_scripts_bucket` / `custom_sql_scripts_path` / `custom_sql_scripts_use_root` | off | Run SQL from a GCS bucket after provisioning. |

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
| `enable_nfs` | `true` | Shared Filestore volume for binary file data. Requires `gen2`. |
| `nfs_mount_path` | `/mnt/nfs` | Mount path inside the container. |
| `nfs_instance_name` / `nfs_instance_base_name` | _(set)_ | Existing NFS instance / base name for an inline one. Of these, `nfs_instance_base_name` has no effect and is not shown in the form. |
| `create_cloud_storage` / `storage_buckets` / `gcs_volumes` | _(set)_ | Data bucket / additional buckets / GCS Fuse mounts. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixed — do not change. |
| `db_name` | `n8n_db` | PostgreSQL database name. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `n8n_user` | Application user. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off | DB password rotation. |
| `db_host_env_var_name` / `db_name_env_var_name` / `db_user_env_var_name` / `db_port_env_var_name` / `service_url_env_var_name` | _(set)_ | Names under which connection details are injected. |

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Your own setup jobs. They run in addition to `db-init` and `n8n-prepare`; a job with one of those names replaces it. |
| `cron_jobs` | `[]` | Recurring jobs triggered by Cloud Scheduler. n8n's built-in scheduler handles workflow triggers; use these for external operations. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` / `startup_probe_config` | HTTP `GET /`, 120s initial delay | Startup probe targets the n8n root. |
| `liveness_probe` / `health_check_config` | HTTP `GET /`, 30s initial delay | Liveness probe. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Optional Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Metric alert policies. |

### Group 21 — Redis Queue

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `true` | Pass a Redis address to n8n. Used only in queue mode, which the module does not set up. |
| `redis_host` | `""` | Redis endpoint. Leave empty to use the NFS host IP. |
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
| `admin_password_secret` | Secret with the generated password of the first owner. |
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

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `N8N_ENCRYPTION_KEY` | _(auto-generated, never rotate)_ | Critical | Rotating or deleting this key destroys all saved workflow credentials permanently. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `enable_nfs` | `true` | Critical | Without shared storage, binary files are not shared across instances and `filesystem` binary mode fails. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. |
| `max_instance_count` | `1` | High | More copies without queue mode can run the same trigger more than once; the module prevents it. |
| `redis_host` | `""` (NFS) or explicit | High | No valid endpoint if Redis is on but NFS is off and no host is set. |
| `min_instance_count` | `1` (default) for webhook workloads | High | Setting `0` causes cold-start timeouts on webhook calls from services with short timeouts. |
| `execution_environment` | `gen2` (default) | High | NFS mounts require Gen2; Gen1 instances cannot mount NFS volumes. |
| `memory_limit` | `4Gi` | High | Too little memory causes OOM during large workflow execution batches. |
| `enable_iap` / `enable_cloud_armor` | enable for production | Medium | The n8n editor is otherwise publicly reachable and exposes all saved credentials. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |

---

For the foundation behaviour referenced throughout — service identity, scaling and
concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_CloudRun](App_CloudRun.md)**. n8n-specific application configuration shared
with the GKE variant is described in **[N8N_Common](N8N_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: N8N on Cloud Run](../labs/N8N_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [n8n on GKE Autopilot](N8N_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [N8N Common — Shared Application Configuration](N8N_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [Mautic on Google Cloud Run](Mautic_CloudRun.md), [Listmonk on Google Cloud Run](Listmonk_CloudRun.md), [Matomo on Google Cloud Run](Matomo_CloudRun.md), [Shlink on Google Cloud Run](Shlink_CloudRun.md) in the **Marketing Automation Suite** solution.
