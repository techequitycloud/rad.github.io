---
title: "Odoo on Cloud Run"
description: "Configuration reference for deploying Odoo on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Odoo on Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Odoo_CloudRun.png" alt="Odoo on Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Odoo is a comprehensive open-source ERP suite with 12M+ users and modules spanning CRM,
accounting, inventory, manufacturing, HR, and eCommerce. This module deploys Odoo Community
Edition on **Cloud Run v2** on top of the [App_CloudRun](App_CloudRun.md) foundation, which
provisions and manages the shared Google Cloud infrastructure.

This guide focuses on the cloud services Odoo uses and how to explore and operate them from
the Google Cloud Console and the command line. For mechanics shared by every Cloud Run
application — Workload Identity, traffic management, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, backups, and the deployment lifecycle — refer to the
[App_CloudRun foundation guide](App_CloudRun.md) rather than repeating them here.

---

## What Odoo costs on RAD, and how that compares

**For a team of ten, Odoo on RAD's Cloud Run module costs about US$80–100 a month with no
per-user licence.** The same team pays about £220–410 a month on Odoo Online and about
£470 on Odoo.sh. A self-managed server is cheaper in cash, but then you run the database,
backups, security patches and upgrades yourself. Figures are as at 8 October 2026; sources
are listed at the end of this section.

If you only need it occasionally — studying for a certification, a demo, a seasonal
business — a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that US$84 becomes a few dollars a month instead. See **Pause it for free**,
below.

### What you pay on RAD

RAD deploys **Odoo Community Edition**, which is open source (LGPL), so there is no licence
fee per user. You pay for three things:

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 110 credits (US$11 at the top-up price) | 99 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$84 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **67 credits a day**, about 2,010 a month (about US$201 at the top-up price) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages,
the database, file server and network are shared by every application in the project, so a
second application does not add a second database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| Cloud SQL for PostgreSQL 17, 1 vCPU, 3.75 GB, zonal, 10 GB SSD | US$51 |
| NFS file server: an e2-small VM with 20 GB of disk | US$14 |
| Cloud Run, 1 vCPU and 2 GiB, scaling to zero, busy about 8 hours a day on 22 working days | US$13 (after Cloud Run's free tier) |
| Cloud NAT gateway and IP address | US$5 |
| Cloud Storage for add-ons and daily backups | US$1 |
| **Total** | **about US$84** |

Cloud SQL and Cloud Run cost the same in africa-south1 (Johannesburg); the VM costs about 10%
more. Two settings change the figure:

- **Scheduled actions need CPU that is always allocated.** Odoo runs its scheduled actions
  (fetching mail, recurring invoices, reminders) inside the web process. With the default
  `cpu_always_allocated = false` and `min_instance_count = 0` they run only while someone is
  using Odoo. Setting `cpu_always_allocated = true` and `min_instance_count = 1` keeps them
  running, and raises Cloud Run to about US$53, so the total becomes about US$124 a month.
- **Avoid Filestore for a small deployment.** The module uses a small NFS VM by default.
  Filestore's smallest instance is 1 TiB, which costs about US$164 a month on its own.

### How it compares, for ten internal users

| Option | Edition | Per month | Who runs it |
|---|---|---|---|
| Odoo Online, Standard plan | Enterprise | £220 (10 × £22, billed yearly; £180 in the first year) | Odoo. Custom modules are not allowed |
| Odoo Online, Custom plan | Enterprise | £410 (10 × £41, billed yearly) | Odoo. Adds Studio, the external API and multi-company |
| Odoo.sh, 1 worker, 20 GB, 1 staging branch | Enterprise | About £468 (£58 hosting + £410 Custom licence) | Odoo hosts; you manage your code |
| Enterprise on your own servers | Enterprise | £410 licence, plus the servers | You |
| Managed Community hosting (Cloudpepper Pro, medium server) | Community | €73 | The provider, on shared hosting |
| Your own server (Hetzner CPX22 or DigitalOcean 2 vCPU, 4 GB) | Community | €20, or US$24 plus US$7 for daily backups | You: operating system, PostgreSQL, backups, patches, upgrades |
| **RAD, Cloud Run, your own project** | Community | **About US$84**, plus US$11 once per deployment | RAD's automation, in your project |
| **RAD, Cloud Run, a RAD-managed project** | Community | **About 960 credits (US$77–96)** | RAD |
| RAD, GKE Autopilot | Community | See the [GKE guide](Odoo_GKE.md) | RAD |

Odoo's prices were read from odoo.com from the United Kingdom. Odoo sets prices by country,
and its prices in many African countries are lower, so check odoo.com/pricing from your own
country. What the table shows:

- **Licences grow with every user; RAD's cost grows with load.** Odoo's plans charge for each
  user with back-office access. RAD's cost is the infrastructure, which a growing team
  reaches only when it needs more capacity. At ten users RAD costs less than a quarter of the
  Odoo Online Custom plan, and the gap widens as the team grows.
- **Community is not Enterprise.** Enterprise adds full accounting, Studio, the mobile apps,
  Helpdesk, Field Service, Planning and other apps (see Odoo's edition comparison). If you need
  those, compare against Odoo Online or Odoo.sh: RAD's module deploys Community.
- **A cheap server is cheap until something breaks.** On RAD the database is Cloud SQL, with
  daily backups and seven days of point-in-time recovery, plus a nightly export of the
  database and files. Passwords are kept in Secret Manager, and logs and monitoring come from
  Google Cloud. On your own server, each of those is a job someone has to do.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Odoo runs in **a project RAD manages for you**, you have a second option that goes well
beyond scaling to zero: **delete the whole project, and restore it within 30 days for close to
nothing.** This suits Odoo you only need occasionally — studying for a certification, a demo
environment, a seasonal business — far better than running it continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then asks Google
  to delete the project. Google does not remove the project immediately: it keeps it, recoverable,
  for 30 days. Because billing is already unlinked, nothing is charged while it waits. Unlike
  deleting one module, this does not tear down Cloud SQL, the VM or Cloud Run one by one — the
  whole project, and everything in it, simply stops.
- **Restoring is a check, not a rebuild.** Within 30 days, the project's owner can
  restore it. RAD asks Google to undelete the project and reattaches its billing account, then
  asks you to run **Update** on each deployment to confirm everything came back. Because nothing
  was individually destroyed, that Update finds the same resources already there — it is a check,
  not a rebuild, and an Update never charges the module fee again. For Odoo on Cloud Run behind a
  small Services_GCP and Project_GCP, that normally costs **no credits**, since updates are included in the price (5 a month for each deployment), against the 120 credits a full redeploy costs.
- **So a month of occasional use can cost a few dollars, not the US$201 a month of keeping it running.** Deploy Odoo, use it for an
  evening, delete the project. Restore it next time you want it, confirm with Update, and delete
  it again when you're done. You pay only for the module fee once and whatever hours
  Odoo was actually live.
- **What this needs.** You must own the project (not a bring-your-own one RAD only manages
  billing for), and you restore it yourself within the 30 days — after that, Google deletes it
  for good. Restoring is admitted like creating a new project: your purchased credit balance must
  still clear the tier's floor (100 credits for the sandbox tier most study and demo use fits).
  Google says most services are fully working again within 36 hours of a restore.
- **One real gap: the backup bucket does not survive.** Odoo's nightly database and file backups are
  written to a bucket inside the project, and that bucket keeps deleted objects for only 7 days
  (Cloud Storage soft delete, as the module sets it), so do not count on it once you delete the
  project — even though the project itself is recoverable for 30 days. If you have made changes to
  Odoo you want to keep, copy a backup out (to Google Drive, or a bucket outside the project) before
  you delete, the same as the redeploy workflow below. For a default installation with nothing
  irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

Cloud Run already scales to zero between requests. The option above only applies to a
RAD-managed project; **in your own project, or once the 30-day window has passed, the way to
stop paying is to delete the deployment and deploy it again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included): 110 credits (US$11.00)
  and about an hour, because RAD recreates the project and shared services before Odoo.
  Deleting saves money if Odoo would otherwise sit unused for about four days or more, both in
  your own project (about US$2.80 a day) and in a RAD-managed one (67 credits a day).
- **Delete everything Odoo uses.** Most of the running cost is the database and file server.
  They stop only when nothing else in the project uses them, so deleting Odoo while other
  applications share the project saves only the Cloud Run part.
- **Keep your data first.** The nightly backups are written to a bucket inside the
  deployment, and that bucket is deleted with it. Before deleting, copy the latest backup to
  Google Drive, or to a bucket you keep.
- **Restore when you redeploy.** Deploy again with `enable_backup_import = true`,
  `backup_source = "gdrive"`, `backup_file` set to the Drive file ID and `backup_format` to
  `sql`, `tar` or `zip`. The import reads from Google Drive or from the new deployment's own
  backup bucket, so a copy kept elsewhere in Cloud Storage has to be uploaded there first.
  Check your attachments after the import.
- **Note your settings.** RAD does not recreate a deleted deployment for you; you enter the
  settings again when you deploy.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs an Odoo session for a class. Each participant
  gets Odoo in their own Google Cloud project for 15 minutes to 24 hours, within an allowance
  the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place up front, or each participant pays for
  their own. Everything is deleted when the session ends, and unused credits go back to the
  trainer. A three-hour session costs roughly 20 credits (US$2) per participant in builds and
  running cost, plus the module fee unless fees are waived for the session.
- **Managed Environments, for consultancies.** A partner runs Odoo for a client from a
  ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low,
  billing pauses and the data is kept, so nobody receives an unexpected charge. At the end of
  the engagement the partner hands the project over, and the deployments become the client's
  own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR,
by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API;
[Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects)
for the 30-day recovery window and what it says about Cloud Storage objects without soft delete;
RAD fees and the 32-credit daily estimate from [radmodules.dev/pricing](https://radmodules.dev/pricing);
[Odoo pricing](https://www.odoo.com/pricing), [Odoo.sh pricing](https://www.odoo.sh/pricing)
and [Odoo editions](https://www.odoo.com/page/editions);
[Cloudpepper](https://cloudpepper.io/pricing), [Hetzner Cloud](https://www.hetzner.com/cloud)
and [DigitalOcean](https://www.digitalocean.com/pricing/droplets). Prices change; check each
source before relying on a figure.

---

## 1. Overview

Odoo runs as a Python/PostgreSQL ERP workload. The deployment wires together a focused set of
Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Python/Odoo service; gen2 execution environment required for NFS mounts; scales to zero by default |
| Database | Cloud SQL for PostgreSQL | Required — Odoo does not support MySQL or SQL Server; PostgreSQL 17 by default, from the shared services |
| Shared files | NFS file server (Compute Engine VM) | Odoo's filestore, sessions, and extra-addons directories shared across all instances; a small e2-small VM by default, with Filestore available as an option |
| Object storage | Cloud Storage | A dedicated addons bucket (`odoo-addons`) for custom and community addons |
| Cache & sessions | Redis (optional) | Disabled by default; required when `max_instance_count > 1` to share session state |
| Secrets | Secret Manager | Auto-generated master password (`ODOO_MASTER_PASS`) and database password |
| Ingress | Cloud Run URL | Served on the service's `run.app` address; a global load balancer is added when Cloud Armor or Cloud CDN is enabled |

**Sensible defaults worth knowing up front:**

- **PostgreSQL is mandatory.** The database engine is fixed; selecting MySQL or `NONE` breaks
  startup.
- **NFS is required.** Without the shared NFS volume, Odoo's filestore (attachments,
  binary fields, compiled assets) is isolated to each instance and lost on restart.
- **Scale-to-zero is the default.** `min_instance_count = 0`. Cold starts on the Odoo service
  add 30–60 seconds plus schema migration time. Set `min_instance_count = 1` for production or
  any interactive workload.
- **Two init jobs run on every deploy.** `nfs-init` sets up NFS directory ownership and
  `db-init` creates the PostgreSQL database and user — both are idempotent.
- **The Odoo master password** is generated automatically and stored in Secret Manager; you
  never set it in plain text.
- **First boot is slow.** Odoo installs the base module and runs schema migrations on first
  start; the startup probe uses a **TCP** check (60s initial delay, 30s period, 3 retries —
  roughly 2.5 minutes total budget) since HTTP isn't reliable until after DB init completes.
- **`execution_environment = "gen2"` is required.** NFS volume mounts are only supported by
  the second-generation Cloud Run execution environment.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT`, `REGION`, and `SERVICE` are set to the values reported in the
[Outputs](#5-outputs).

### A. Cloud Run v2 — the Odoo service

The Odoo service runs as a Cloud Run v2 service in the `gen2` execution environment. Requests
to the service are routed through a Cloud Load Balancer.

- **Console:** Cloud Run → select the Odoo service to see revisions, traffic splits, logs,
  and metrics.
- **CLI:**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION"
  gcloud run services logs read "$SERVICE" --project "$PROJECT" --region "$REGION" --limit 100
  # Tail logs live:
  gcloud run services logs tail "$SERVICE" --project "$PROJECT" --region "$REGION"
  # Check Odoo health endpoint:
  curl -s -o /dev/null -w "%{http_code}" "https://<service-url>/web/health"
  # Expect: 200
  ```

See [App_CloudRun](App_CloudRun.md) for revision management, traffic splitting,
min/max instances, and concurrency settings.

### B. Cloud SQL for PostgreSQL

Odoo stores all ERP data (contacts, invoices, inventory, orders) in a managed Cloud SQL for
PostgreSQL instance (PostgreSQL 17 by default, provided by the shared services). Service instances connect privately through the **Cloud SQL Auth
Proxy** sidecar over a Unix socket, so no public IP is exposed. On first deploy the `db-init`
job creates the application database and user.

- **Console:** SQL → select the instance for connections, backups, flags, and metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  # Confirm database and user were created:
  gcloud sql databases list --instance=<instance-name> --project "$PROJECT"
  gcloud sql users list --instance=<instance-name> --project "$PROJECT"
  ```

The instance name, database name, user, and the Secret Manager secret holding the password
are all surfaced in the [Outputs](#5-outputs). For the connection model, automated backups,
and password rotation, see [App_CloudRun](App_CloudRun.md).

### C. NFS file server and Cloud Storage

Odoo's filestore (binary attachments, images, compiled assets), session data, and extra-addons
directories are written to an **NFS share** served by a small Compute Engine VM and mounted
into every service instance, so all revisions see the same files. Filestore can replace the VM,
but its smallest instance is 1 TiB. A dedicated **Cloud Storage** bucket (`odoo-addons`) is
also provisioned for custom and community addons.

- **Console:** Compute Engine → VM instances for the NFS server; Cloud Storage → Buckets for
  the addons bucket.
- **CLI:**
  ```bash
  gcloud compute instances list --project "$PROJECT"   # the NFS server VM
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<addons-bucket>/        # bucket name is in the Outputs
  # Confirm NFS subdirectories via a Cloud Run Jobs execution:
  gcloud run jobs execute "$SERVICE-nfs-init" --project "$PROJECT" --region "$REGION" --wait
  ```

See [App_CloudRun](App_CloudRun.md) for NFS provisioning, GCS Fuse, and CMEK
options.

### D. Redis cache (optional)

Redis backs Odoo's session store when multiple instances are running. Without Redis,
scale-to-zero and multiple instances both cause frequent session loss. Redis is disabled by
default; set `enable_redis = true` and `redis_host` to enable it.

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  # Confirm Redis environment variables injected into the running service:
  gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)' | grep -i redis
  ```

### E. Secret Manager

The Odoo master password (`ODOO_MASTER_PASS`) and the database password are stored as
Secret Manager secrets and injected into service instances at runtime; plaintext never
appears in configuration.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  # Retrieve the master password:
  gcloud secrets list --project "$PROJECT" --filter="name~master-password"
  gcloud secrets versions access latest --secret=<master-password-secret> --project "$PROJECT"
  # Retrieve the database password:
  gcloud secrets versions access latest --secret=<database-password-secret> --project "$PROJECT"
  ```

The database password secret name is in the [Outputs](#5-outputs). See
[App_CloudRun](App_CloudRun.md) for the CSI integration and rotation.

### F. Networking, ingress & load balancing

By default the Cloud Run service is fronted by a Cloud Load Balancer. A custom domain with a
Google-managed certificate and a static external IP can be enabled.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  gcloud compute forwarding-rules list --project "$PROJECT"
  gcloud compute addresses list --project "$PROJECT"
  gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" \
    --format='value(status.url)'
  ```

See [App_CloudRun](App_CloudRun.md) for custom domains, CDN, and static
IP details.

### G. Cloud Logging & Monitoring

Service stdout/stderr flow to Cloud Logging; Cloud Run metrics flow to Cloud Monitoring.
Optional uptime checks and alert policies are available.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting / Uptime checks.
- **CLI:**
  ```bash
  gcloud run services logs read "$SERVICE" --project "$PROJECT" --region "$REGION" --limit 50
  gcloud logging read \
    "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\"" \
    --project "$PROJECT" --limit 50
  # Watch for Odoo startup progress:
  gcloud run services logs tail "$SERVICE" --project "$PROJECT" --region "$REGION" \
    | grep -E "odoo.modules|http.server"
  ```

---

## 3. Odoo Application Behaviour

- **Two init jobs on every deploy.**
  - `nfs-init` — mounts the NFS share and creates `/mnt/filestore`, `/mnt/sessions`, and
    `/mnt/extra-addons` with ownership `101:101` (the Odoo process user). Must succeed
    before Odoo starts.
  - `db-init` — runs after `nfs-init` and idempotently creates the PostgreSQL database and
    application user. Both jobs are safe to re-run.
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job "$SERVICE-nfs-init" --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job "$SERVICE-db-init" --project "$PROJECT" --region "$REGION"
  ```
- **Set up once, never migrated.** The first start creates the database. Later starts leave it
  alone. Odoo cannot open a database from another major version, so if `application_version`
  no longer matches the database, the app refuses to start, says so in its log and changes
  nothing. Set the old version back, or migrate the database at [upgrade.odoo.com](https://upgrade.odoo.com) first.
- **Odoo master password.** An auto-generated 16-character alphanumeric password is stored in
  Secret Manager and injected as `ODOO_MASTER_PASS`. It protects the database management
  interface at `/web/database/manager`. Override it using `explicit_secret_values`:
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~master-password"
  gcloud secrets versions access latest --secret=<master-password-secret> --project "$PROJECT"
  ```
- **Scale-to-zero and cold starts.** The default `min_instance_count = 0` means the service
  scales down to zero when idle. Cold starts add 30–60 seconds for Python/Odoo initialisation
  on top of NFS mount time. Set `min_instance_count = 1` for any interactive-use deployment.
- **Multi-instance and session state.** Without Redis, multiple concurrent instances cannot
  share Odoo session state. Do not raise `max_instance_count` above `1` without enabling Redis
  and providing a `redis_host` value. Without Redis, session loss is frequent in multi-instance
  deployments.
- **SMTP for outbound email.** Odoo uses environment variables for its outbound mail transport.
  Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_SSL`, and `EMAIL_FROM` in
  `environment_variables` before going live; move `SMTP_PASSWORD` to
  `secret_environment_variables`.
- **Health probes.** The startup probe uses **TCP** (port 8069) with a 60-second initial delay.
  The liveness probe uses **HTTP** `GET /web/health` (requires HTTP 200). The liveness probe
  begins after 120 seconds. On first boot (schema creation), startup can take 2–10 minutes.
  ```bash
  curl -s -o /dev/null -w "%{http_code}" "https://<service-url>/web/health"
  # Expect: 200
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings specific
to or notable for Odoo are listed; every other input is inherited from
[App_CloudRun](App_CloudRun.md) with its standard behaviour and defaults.

### Group 1 — Project & Identity

| Variable | Default | Description |
|---|---|---|
| `project_id` | _(required)_ | Target Google Cloud project. |
| `region` | `us-central1` | Region for the workload and regional resources. |

### Group 2 — Deployment Environment

| Variable | Default | Description |
|---|---|---|
| `tenant_id` | `demo` | Short suffix that makes resource names unique per environment. |
| `support_users` | `[]` | Emails granted project access and monitoring alerts. |
| `resource_labels` | `{}` | Labels applied to all resources for cost/ownership tracking. |

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `odoo` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `Odoo ERP` | Friendly name shown in the Console. |
| `application_description` | `Odoo ERP on Cloud Run` | Service description annotation. |
| `application_version` | `20.0` | Odoo version for a new installation (for example `20.0`, `19.0`, `18.0`); selects the official `odoo:<version>` image. An existing database stays on the version that created it: if this names another major version, the update stops before the app is replaced and nothing is changed. Migrate the database first. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` / `memory_limit` | `1000m` / `1Gi` | Instance CPU and memory limits. **Raise to ≥ 2 vCPU / 4 GiB for production.** |
| `cpu_always_allocated` | `false` | When `true`, CPU is allocated at all times (instance-based billing) instead of only while serving a request. Odoo defaults to request-based billing, but it also runs an in-process cron (`max_cron_threads`) for scheduled actions — set `true` if you rely on those (recurring invoices/reminders), otherwise CPU throttles between requests and cron jobs stall. |
| `min_instance_count` | `0` | Minimum instances. Set to `1` to avoid cold starts for active users. |
| `max_instance_count` | `1` | Maximum instances. Do not raise above `1` without enabling Redis. |
| `container_port` | `8069` | Port Odoo listens on. Do not change unless the Odoo server is reconfigured. |
| `execution_environment` | `gen2` | Required for NFS volume mounts. Do not change. |
| `timeout_seconds` | `300` | Request handling timeout (5 minutes). |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar for socket connections. |

### Group 5 — Ingress & VPC

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | Traffic allowed to the service. Set to `internal-and-cloud-load-balancing` with Cloud Armor for production. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Sends only RFC-1918 traffic over VPC; public traffic exits via NAT. |
| `enable_iap` | `false` | Require Google sign-in in front of Odoo. Recommended for admin-only ERP deployments. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access when IAP is enabled. |

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Plain-text settings. Empty by default — set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_SSL`, and `EMAIL_FROM` here for outbound email. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name (e.g. `SMTP_PASSWORD`). |
| `explicit_secret_values` | `{}` | Sensitive values written to Secret Manager during deploy. Use to set a custom `ODOO_MASTER_PASS`. |

### Group 7 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise to 90+ for financial/compliance data. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore a PostgreSQL dump on deploy. |

### Group 8 — CI/CD & GitHub Integration

Standard App_CloudRun Cloud Build / Cloud Deploy integration — see
[App_CloudRun](App_CloudRun.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 9 — Custom SQL Scripts

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — run SQL from a GCS bucket after provisioning. See
[App_CloudRun](App_CloudRun.md).

### Group 10 — Cloud Armor, Domains & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attach a Cloud Armor (WAF) policy to the load balancer. Strongly recommended for any internet-facing Odoo deployment. |
| `admin_ip_ranges` | `[]` | CIDRs allowed privileged access. |
| `application_domains` | `[]` | Custom hostnames for the load balancer. |
| `enable_cdn` | `false` | Enable Cloud CDN on the load balancer backend. |
| `max_images_to_retain` | `7` | Maximum recent Artifact Registry images to keep. |

### Group 11 — Cloud Storage & NFS

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provision the addons bucket. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Additional buckets beyond the Odoo-managed `odoo-addons` bucket. |
| `enable_nfs` | `true` | Required — Odoo's filestore, sessions, and addons directories must reside on shared storage. |
| `nfs_mount_path` | `/mnt` | NFS mount path inside the container as seen by App_CloudRun. |
| `gcs_volumes` | `[]` | Additional GCS Fuse mounts. |

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixed — do not change to MySQL or `NONE`. |
| `application_database_name` | `odoo` | Database name. Immutable after first deploy. |
| `application_database_user` | `odoo` | Application user. Immutable after first deploy. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` | `false` | Zero-downtime DB password rotation. |

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `nfs-init` + `db-init` jobs. |
| `cron_jobs` | `[]` | User-defined scheduled tasks (Cloud Scheduler → Cloud Run Jobs). |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | `{ type = "TCP", initial_delay_seconds = 60 }` | TCP probe on port 8069; HTTP not available until after DB init. |
| `liveness_probe` | `{ type = "HTTP", path = "/web/health", initial_delay_seconds = 120 }` | HTTP check after 120 seconds; `/web/health` returns 200 only when Odoo has a live DB connection. |
| `uptime_check_config` | `{ enabled = false, path = "/" }` | Optional Cloud Monitoring uptime check; disabled by default. |
| `alert_policies` | `[]` | Optional metric alert policies. |

### Group 21 — Redis Cache

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | Enable Redis for session storage. Required when `max_instance_count > 1`. |
| `redis_host` | `""` | Redis endpoint. Required when `enable_redis = true`. |
| `redis_port` | `6379` | Redis port. |
| `redis_auth` | `""` | Optional Redis auth password (sensitive). |

### Group 22 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter (requires `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | `[]` / `true` | Access level CIDRs / dry-run mode. |
| `enable_audit_logging` | `false` | Detailed Cloud Audit Logs. |

---

## 5. Outputs

These values are returned on a successful deployment and are the quickest way to locate and
explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Cloud Run service name. |
| `service_url` | Primary URL for the Odoo service. |
| `service_location` | Cloud Run region. |
| `stage_services` | Map of service URLs for Cloud Deploy stage-specific revisions. |
| `load_balancer_ip` | External IP of the load balancer. |
| `load_balancer_url` | Custom-domain URL when a domain is configured. |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` | Application database name. |
| `database_user` | Application database user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` | Cloud SQL instance private IP (reachable via VPC egress — Cloud Run has no `127.0.0.1` proxy; the socket mount for `DB_HOST` lives at `/cloudsql/...`). **Sensitive.** |
| `database_port` | Database port. |
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Monitoring status, channels, and uptime checks. |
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
| `database_type` | `POSTGRES_15` | Critical | Odoo requires PostgreSQL exclusively; MySQL or `NONE` breaks startup. |
| `enable_nfs` | `true` | Critical | Without NFS, attachments and session data are isolated per instance and lost on restart. |
| `execution_environment` | `gen2` | Critical | NFS volume mounts are unsupported in `gen1`; the service will fail to start. |
| `application_database_name` / `_user` | set once | Critical | Immutable after first deploy; renaming recreates the DB/user and destroys all ERP data. |
| `memory_limit` | `≥ 4Gi` for production | Critical | Default `1Gi` can trigger Python OOM during module loading or large transaction processing. |
| `explicit_secret_values` (ODOO_MASTER_PASS) | strong, unique | Critical | The database manager at `/web/database/manager` is protected only by this password; a weak value exposes drop-database to anyone who can reach the URL. |
| `max_instance_count` with Redis disabled | `1` | High | Multiple instances without Redis continuously invalidate each other's sessions. |
| `enable_redis` | `true` when `max_instance_count > 1` | High | Without Redis, users are logged out when their request lands on a different instance. |
| `redis_host` | explicit endpoint | High | Required when `enable_redis = true`; empty causes session backend failures at startup. |
| `min_instance_count` | `1` for production | High | Scale-to-zero adds cold-start delays of 30–90 seconds and stops the Odoo background scheduler. |
| `cpu_always_allocated` | `true` if relying on Odoo's cron | High | Default `false` is request-based billing — CPU throttles to near-zero between requests **even with `min_instance_count = 1`**, so Odoo's in-process cron (`max_cron_threads`) that drives scheduled actions (recurring invoices/reminders) can stall or never run. Set `true` to keep CPU allocated for the cron worker. |
| `backup_retention_days` | `90` for production | High | Odoo contains financial records; 7 days is insufficient for most compliance requirements. |
| `application_version` | a published version (`20.0`, `19.0`, `18.0`) | High | Invalid version tag fails the Cloud Build step during image build. |
| `enable_iap` / `enable_cloud_armor` | enable for production | High | The Odoo database manager and admin portal should not be publicly reachable without authentication. |
| `ingress_settings` | `internal-and-cloud-load-balancing` with Cloud Armor | Medium | `all` exposes the Cloud Run URL directly, bypassing the WAF layer. |
| `timeout_seconds` | `900` for report-heavy deployments | Medium | Long Odoo reports or imports can exceed 5 minutes; the default `300` will return 504 for large report generation. |

---

For the foundation behaviour referenced throughout — IAM, traffic management, scaling,
CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, backups, and image mirroring — see
**[App_CloudRun](App_CloudRun.md)**. Odoo-specific application configuration shared with the
GKE variant is described in **[Odoo_Common](Odoo_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Odoo on Cloud Run](../labs/Odoo_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Odoo on GKE Autopilot](Odoo_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [Odoo Shared Application Configuration](Odoo_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [Metabase on Google Cloud Run](Metabase_CloudRun.md), [Paperless-ngx on Google Cloud Run](Paperless_CloudRun.md), [OnlyOffice on Google Cloud Run](OnlyOffice_CloudRun.md), [Passbolt on Google Cloud Run](Passbolt_CloudRun.md) in the **Integrated ERP Platform** solution.
