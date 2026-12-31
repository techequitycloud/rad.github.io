---
title: "Gitea on Google Cloud Run"
description: "Configuration reference for deploying Gitea on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Gitea_CloudRun.md @ 2ea88681 sha256:e804adf2492d -->

# Gitea on Google Cloud Run {#gitea-on-google-cloud-run}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Gitea_CloudRun.png" alt="Gitea on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Gitea is a lightweight, self-hosted Git service and software forge (a community fork of Gogs, 45,000+ GitHub stars) that provides repository hosting, issue tracking, pull requests, code review, a package registry, and a built-in Actions CI/CD system from a single Go binary. This module deploys Gitea on **Cloud Run v2** on top of the [App_CloudRun](App_CloudRun.md) foundation, which provisions and manages the shared Google Cloud infrastructure.

This guide focuses on the cloud services Gitea uses and how to explore and operate them from the Google Cloud Console and the command line. For the mechanics common to every Cloud Run application — service identity, ingress and load balancing, scaling and concurrency, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the deployment lifecycle — refer to the [App_CloudRun foundation guide](App_CloudRun.md) rather than repeating them here.

---

## What Gitea costs on RAD, and how that compares {#what-gitea-costs-on-rad-and-how-that-compares}

**Running Gitea in your own Google Cloud project costs about US$83.61/month in Google Cloud charges, on top of a one-time 110-credit RAD module fee** (99 credits — 10% lower — in a RAD-managed project). Gitea is a lightweight, self-hosted Git service and source-code hosting platform (a community fork of Gogs) with 45,000+ GitHub stars. If you deploy into a RAD-managed project, you can pause the whole thing for free and pick it back up later — see "Pause it for free" below.

*Gitea is also available on GKE — see the [GKE guide](Gitea_GKE.md) if you need Kubernetes-based orchestration; this guide covers the lower-cost Cloud Run option.*

### What you pay on RAD {#what-you-pay-on-rad}

| | Own project | RAD-managed project |
|---|---|---|
| Module fee | **110 credits** (one-time) | **99 credits** (one-time, 10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | ~US$83.61/month, billed to your own Google billing account at list price | ~67 credits/day (~US$6.70/day), metered hourly at list price plus RAD's margin |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 2 GiB (scaleToZero) | US$13.16 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| NFS/cache file server (small VM) | US$13.43 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| **Total** | **US$83.61** |

### How it compares {#how-it-compares}

- **Gitea Cloud**'s Enterprise tier starts at US$9.50/user/month (1-year commitment required online; SAML SSO, audit logs, priority support) — verified at [https://about.gitea.com/pricing](https://about.gitea.com/pricing). For a team of five that is roughly US$47.50/month and climbing with headcount; RAD's own-project running cost is a flat ~US$83.61/month (Cloud Run) regardless of how many people use it, on an open-source instance you fully control.
- The honest trade here is cap vs. control, not price: a managed SaaS plan is cheaper at this scale, and RAD's running cost is what real Cloud SQL, compute and networking actually cost at Google's list price with nothing hidden in a bundled seat price.
- RAD is not claiming to be cheaper than a bare VPS in cash terms — it usually is not. The case for RAD is what's managed for you.

### Pause it for free: delete a RAD-managed project, restore it when you need it {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

If Gitea is running in a **RAD-managed project**, you can stop paying for it entirely without destroying
it. Deleting that project first unlinks its billing, then asks Google to delete the project outright —
Google's own 30-day recoverable soft delete. Unlike deleting the Gitea module on its own, this does not
tear down Cloud SQL, any VM or the compute resource one by one: the whole project simply stops, and nothing is
charged while it waits, because billing is already unlinked.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

Restoring, within 30 days and only by the project's owner, asks Google to undelete the project and reattaches
its billing account, then asks you to run Update on each deployment to confirm everything came back. Because
nothing was individually destroyed, that Update finds the same resources already there — it is a check, not a
rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits. The 99-credit module
fee is not charged again.

What this needs: you must own the project (not one RAD only manages billing for), you must restore it yourself
within 30 days — after that Google deletes it for good — and restoring is admitted like creating a new
project, so your purchased credit balance must still clear the tier's floor (100 credits for the sandbox tier
most study/demo use fits). Google says most services are fully working again within 36 hours of a restore.

One real gap: nightly backups are written to a bucket inside the project, and that bucket keeps
deleted objects for only 7 days (Cloud Storage soft delete, as the module sets it), so do not count
on it once you delete the project — even though the project itself is recoverable for 30 days. If
you have customised Gitea and want to keep that work, copy a backup out (to Google Drive, or a
bucket outside the project) before deleting. For a default install with nothing irreplaceable in it,
this does not matter.

### Pay only while you use it, the other way: delete and redeploy {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

If Gitea is in your own project (or more than 30 days have passed on a RAD-managed one), the way to stop
paying is to delete the deployment and redeploy later when you need it again.

A redeploy costs the module fee again (builds are included): 110 credits (US$11.00)
in your own project, or **99 credits** on a RAD-managed one.

Deleting only saves money once Gitea would otherwise sit unused long enough to clear that redeploy cost
against its own running cost: roughly **about 5 days or more** idle in your own project (against its
~US$83.61/month Google Cloud bill), or **about 4 days or more** idle in a RAD-managed project
(against its ~67 credits/day).

Most of Gitea's running cost is the database and the shared file/cache VM. They stop only when nothing else in the project uses them, so deleting this app while something else shares the project saves only this app's own compute share of the total above.

Keep data first: nightly backups go to a bucket inside the deployment and are deleted with it, so copy the
latest backup out before deleting if you want to keep it.

### Lab sessions and Managed Environments {#lab-sessions-and-managed-environments}

- **Lab sessions, for training:** a trainer runs a session for a class. Each participant gets the app in their
  own Google Cloud project for 15 minutes to 24 hours, within an allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer
  funds every place, or each participant pays for their own. Everything is deleted when the session ends and
  unused credits go back to the trainer.
- **Managed Environments, for consultancies:** a partner runs the app for a client from a ring-fenced wallet it
  funds, and settles with the client directly. If the wallet runs low, billing pauses and the data is kept, so
  nobody receives an unexpected charge. At the end the partner hands the project over and the deployments
  become the client's own.
- Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR, by card, bank
  transfer or mobile money.

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; radmodules.dev/pricing for RAD's own fees and daily-credit estimates; [Google's project delete/restore docs](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanics; [Gitea Cloud pricing](https://about.gitea.com/pricing) for the Gitea Cloud figures.

## 1. Overview {#1-overview}

Gitea runs as a single Go-binary container on Cloud Run v2. The deployment wires together a focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | 1 vCPU / 2 GiB by default, request-based billing, scale-to-zero |
| Database | Cloud SQL for PostgreSQL 15 | Repository metadata, users, issues, PRs — `GITEA__database__DB_TYPE = "postgres"` |
| Shared files | Filestore / NFS | Repositories, LFS objects, and attachments on the shared `/mnt/nfs` volume (gen2 required) |
| Object storage | Cloud Storage | A `data` bucket provisioned by the foundation, plus the automated-backup bucket |
| Secrets | Secret Manager | `SECRET_KEY`, `INTERNAL_TOKEN`, and the database password managed automatically |
| Container image | Artifact Registry + Cloud Build | Thin custom build over the official `gitea/gitea` image |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL, optional external HTTPS load balancer + custom domain |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is the wired engine.** `Gitea_Common` sets `GITEA__database__DB_TYPE = "postgres"`; do not switch `database_type` to MySQL.
- **The image is a near-stock custom build.** Cloud Build produces `FROM gitea/gitea:<version>` plus a small platform entrypoint. The entrypoint exists because Cloud Run does **not** interpolate `$(VAR)` env references — it composes `GITEA__database__{HOST,NAME,USER,SSL_MODE}` from the foundation-injected `DB_*` values at container start and picks the right Postgres SSL mode per connection hop.
- **DB user and name are tenant-prefixed.** The foundation creates the role and database as `gitea<tenant><hex>` and injects them as `DB_USER` / `DB_NAME`; the entrypoint maps them into Gitea. Never hardcode `gitea` in database settings.
- **TCP by default.** `enable_cloudsql_volume = false` — Gitea connects to the Cloud SQL private IP over TCP with `SSL_MODE = require` (the entrypoint switches to `disable` automatically on the Unix-socket or proxy-loopback paths).
- **All repository data lives on NFS.** `GITEA__server__APP_DATA_PATH` is set to the NFS mount (`/mnt/nfs`), so repositories, LFS, and attachments survive restarts and are shared across instances.
- **The first-run web installer is skipped.** All settings come from environment variables.
- **The first administrator is created before the site is public.** On a site
  without any account, `scripts/first-admin.sh` creates `admin_username`
  (default `siteadmin`) with the password from the Secret Manager secret that
  ends in `-admin-password`. It never changes an account that exists. If the
  accounts cannot be read, the web server does not start.
- **Registration is closed on a new site**; an administrator adds accounts. An
  existing site keeps its setting. The input `registration` decides:
  `auto`, `open` or `closed`.
  With `container_image_source = "prebuilt"` the script is missing: the first person
  to register is administrator.
- A **`db-init` job runs on every apply** to idempotently create the Gitea PostgreSQL role and database.
- **Health probes target `/api/healthz`** — Gitea's unauthenticated health endpoint.
- **Scale-to-zero, request-based billing.** `min_instance_count = 0`, `max_instance_count = 1`, `cpu_always_allocated = false`. Set `cpu_always_allocated = true` only if you rely on scheduled mirror sync, repository health cron, or timed webhook delivery.

---

## 2. Google Cloud Services & How to Explore Them {#2-google-cloud-services--how-to-explore-them}

All commands assume `PROJECT` and `REGION` are set. Service and resource names are reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the gitea service {#a-cloud-run--the-gitea-service}

Gitea runs as a Cloud Run v2 service that autoscales by request load between the minimum and maximum instance counts. Each deployment creates an immutable revision; traffic can be split across revisions for safe rollouts.

- **Console:** Cloud Run → select the service for revisions, traffic, logs, and metrics.
- **CLI:**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

See [App_CloudRun](App_CloudRun.md) for scaling, concurrency, execution environment, and traffic splitting.

### B. Cloud SQL for PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Gitea stores all relational data (users, repositories metadata, issues, pull requests, Actions state) in a managed Cloud SQL for PostgreSQL 15 instance, reached over the **private VPC IP** (no public endpoint). On first deploy a `db-init` Job creates the tenant-prefixed application role and database.

- **Console:** SQL → select the instance for connections, backups, flags, metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database, user, and password secret are in the [Outputs](#5-outputs). See [App_CloudRun](App_CloudRun.md) for the connection model, backups, and password rotation.

### C. Filestore (NFS) and Cloud Storage {#c-filestore-nfs-and-cloud-storage}

Repository data — bare Git repositories, LFS objects, and issue attachments — is written under `GITEA__server__APP_DATA_PATH` on an **NFS** share mounted into the service, so it persists across restarts and revisions. A **Cloud Storage** `data` bucket is also provisioned, and scheduled backups land in the foundation's backup bucket. The gen2 execution environment is required for NFS mounts.

- **Console:** Filestore → Instances (or Compute Engine → VM instances for the self-managed NFS server); Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/        # bucket name is in the Outputs
  ```

See [App_CloudRun](App_CloudRun.md) for the NFS mount, GCS Fuse, and CMEK.

### D. Secret Manager {#d-secret-manager}

Three secrets are managed automatically: the database password (injected as `GITEA__database__PASSWD`), Gitea's `SECRET_KEY` (encrypts sensitive stored data such as 2FA and OAuth2 tokens), and its `INTERNAL_TOKEN` (authenticates Gitea's own internal API calls). All are generated once and injected at runtime; plaintext never appears in configuration.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~gitea"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md) for injection and rotation details.

### E. Artifact Registry & Cloud Build {#e-artifact-registry--cloud-build}

The deployment builds a thin custom image (`FROM gitea/gitea:<application_version>` + the platform entrypoint) via Cloud Build and stores it in Artifact Registry. Incrementing `application_version` triggers a rebuild against the matching upstream tag.

- **Console:** Artifact Registry → Repositories; Cloud Build → History.
- **CLI:**
  ```bash
  gcloud artifacts repositories list --project "$PROJECT" --location "$REGION"
  gcloud builds list --project "$PROJECT" --limit 5
  ```

### F. Networking & ingress {#f-networking--ingress}

The service is reachable at its `run.app` URL by default. An external HTTPS load balancer with a custom domain, Cloud CDN, and Cloud Armor can be layered on; ingress settings and VPC egress control connectivity.

- **Console:** Cloud Run (service URL); Network services → Load balancing.
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging & Monitoring {#g-cloud-logging--monitoring}

Container logs flow to Cloud Logging; Cloud Run and Cloud SQL metrics flow to Cloud Monitoring, with optional uptime checks and alert policies.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Gitea Application Behaviour {#3-gitea-application-behaviour}

- **First-deploy database setup.** A `db-init` Job (`postgres:15-alpine`) waits for the Cloud SQL instance, then idempotently creates the tenant-prefixed application role (with `CREATEDB`), creates the Gitea database owned by that role, and grants privileges. The job runs on every apply (`execute_on_apply = true`, up to 3 retries) and is safe to re-run.
- **Runtime database wiring.** The platform entrypoint logs a line like `Gitea DB wired: host=… sslmode=… name=… user=…` on every start, then hands off to Gitea's stock entrypoint (which writes all `GITEA__*` env vars into `app.ini` and launches the server under s6). When `DB_HOST` starts with `/` it is treated as the Cloud SQL Auth Proxy socket directory (`SSL_MODE=disable`); a loopback host means a proxy sidecar (`disable`); anything else is the private IP over TCP (`SSL_MODE=require`).
- **Installer skipped.** `INSTALL_LOCK=true`; the first administrator is created by the start script (section 1).
- **Clone URLs come from `public_domain` / `public_url`.** These drive `GITEA__server__DOMAIN` and `GITEA__server__ROOT_URL`. The defaults (`localhost` / derived) produce wrong clone URLs and redirects — set them to the service's `run.app` host or your custom domain.
- **HTTPS clone only.** Cloud Run routes only the HTTP `container_port` (3000). The image's bundled SSH daemon is not reachable, so use HTTPS remotes (with a Gitea access token or password); SSH-based `git clone` is not available on this platform.
- **Gitea Actions.** The built-in Actions CI/CD server ships with Gitea, but job execution requires separate `act_runner` compute that this module does not provision.
- **Health path.** Startup and liveness probes target `/api/healthz`, which returns HTTP 200 without authentication once Gitea is serving.
- **Verification CLI:**
  ```bash
  SERVICE_URL=$(gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)')
  curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/healthz"
  ```

---

## 4. Configuration Variables {#4-configuration-variables}

Variables are grouped exactly as they appear on the deployment platform. Only settings specific to or notable for Gitea are listed; every other input is inherited from [App_CloudRun](App_CloudRun.md) with its standard behaviour.

### Group 1 — Project & Identity {#group-1--project--identity}

| Variable | Default | Description |
|---|---|---|
| `project_id` | _(required)_ | Target Google Cloud project. |
| `region` | `us-central1` | Region for the service and regional resources. |

### Group 2 — Deployment Environment {#group-2--deployment-environment}

| Variable | Default | Description |
|---|---|---|
| `tenant_id` | `demo` | Short suffix that makes resource names unique per environment. |
| `support_users` | `[]` | Emails granted project access and monitoring alerts. |
| `resource_labels` | `{}` | Labels applied to all resources. |

### Group 3 — Application Identity {#group-3--application-identity}

| Variable | Default | Description |
|---|---|---|
| `application_name` | `gitea` | Base name for resources. Do not change after first deploy. |
| `display_name` | `Gitea` | Friendly name shown in the Console. |
| `application_version` | `1` | Upstream `gitea/gitea` image tag the custom build is based on; increment (e.g. `1.24`) to upgrade. |

### Group 4 — Runtime & Scaling {#group-4--runtime--scaling}

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_image_source` | `custom` | `custom` builds the thin wrapper image (required); `prebuilt` deploys the stock image, which **does not work on Cloud Run** (no `$(VAR)` env interpolation for the DB wiring). |
| `cpu_limit` | `1000m` | CPU per instance. |
| `memory_limit` | `2Gi` | Memory per instance. |
| `container_port` | `3000` | Gitea's HTTP port (`GITEA__server__HTTP_PORT`). |
| `min_instance_count` | `0` | Scale-to-zero by default; set `1` to eliminate cold starts. |
| `max_instance_count` | `1` | Cost ceiling. |
| `cpu_always_allocated` | `false` | Request-based billing. Set `true` if you rely on scheduled mirror sync, repo health cron, or timed webhook delivery. |
| `enable_cloudsql_volume` | `false` | TCP to the Cloud SQL private IP (SSL required by the entrypoint). Set `true` for the Unix-socket Auth Proxy path. |
| `execution_environment` | `gen2` | Required for the NFS mount. |
| `enable_image_mirroring` | `true` | Mirror the base image into Artifact Registry to avoid Docker Hub rate limits. |

All other inputs follow standard App_CloudRun behaviour.

### Group 5 — Access & Ingress Control {#group-5--access--ingress-control}

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | Which networks may reach the service. |
| `enable_iap` | `false` | Require Google sign-in via Identity-Aware Proxy — note IAP in front of Gitea also gates `git` HTTP clients. |

All other inputs follow standard App_CloudRun behaviour.

### Group 6 — Environment Variables, Secrets & Public URL {#group-6--environment-variables-secrets--public-url}

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra env vars merged over the module defaults. Gitea itself is configured via `GITEA__<section>__<KEY>` names (e.g. `GITEA__mailer__SMTP_ADDR`, `GITEA__service__DISABLE_REGISTRATION`) |
| `registration` | `auto` | Who can create an account. `auto`: closed on a new site, unchanged on an existing one. `closed`: only an administrator adds accounts. `open`: everybody who knows the address. |
| `admin_username` | `siteadmin` | Name of the first administrator. Used once, on a site without any account. |
| `admin_email` | `admin@example.com` | Address of the first administrator. Used once; set your own. |
| `public_domain` | `localhost` | Sets `GITEA__server__DOMAIN` — drives clone URLs. Set to your real host. |
| `public_url` | `""` | Sets `GITEA__server__ROOT_URL`; empty derives `http://<public_domain>/`. Set to `https://<host>/` in production. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |

All other inputs follow standard App_CloudRun behaviour.

### Group 7 — Backup & Restore {#group-7--backup--restore}

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated database/NFS backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore from a backup on deploy. |
| `restore_data_keys` | `{}` | Only at the first deployment of a site you restore into: the keys of the site that made the backup. See below. |

**Keys after a restore.** Part of what this application keeps is stored under a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `GITEA__security__SECRET_KEY`: the two-factor secrets, the credentials of mirrors and sign-in sources, and the Actions secrets kept in Gitea. Gitea also writes this key into its settings file (`gitea/conf/app.ini` among its data), and that file is in the backup, because it holds a key and settings that exist nowhere else. **So whoever can read a backup can read what the key protects**: limit who can read the backups bucket and every copy. A restore does not take the key from that file. Each backup notes a fingerprint of it, and a restore into a site with another key stops before it changes anything and says how to go on. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { GITEA__security__SECRET_KEY = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_CloudRun guide, "Keys after a restore".

### Groups 8–11 — CI/CD, Custom SQL, Domain/CDN/WAF, Storage {#groups-811--cicd-custom-sql-domaincdnwaf-storage}

Standard App_CloudRun behaviour — see [App_CloudRun](App_CloudRun.md). Gitea-notable entries:

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `true` | **Keep enabled** — repositories, LFS, and attachments live on the NFS share. |
| `nfs_mount_path` | `/data` | Mount path; also becomes `GITEA__server__APP_DATA_PATH`. |
| `storage_buckets` | one `data` bucket | Foundation-provisioned GCS bucket. |
| `application_domains` | `[]` | Custom hostnames for the external LB — keep in sync with `public_domain`. |

### Group 12 — Database Backend {#group-12--database-backend}

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Gitea is wired for PostgreSQL — do not change. |
| `db_name` | `gitea` | Base database name; the foundation tenant-prefixes it and injects it as `DB_NAME`. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `gitea` | Base application user; tenant-prefixed and injected as `DB_USER`. The password is injected as `GITEA__database__PASSWD`. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` | `false` | Automated DB password rotation. |

All other inputs follow standard App_CloudRun behaviour.

### Group 13 — Jobs & Scheduled Tasks {#group-13--jobs--scheduled-tasks}

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` job (`postgres:15-alpine`). |
| `cron_jobs` | `[]` | Recurring jobs triggered by Cloud Scheduler. |

### Group 14 — Observability & Health {#group-14--observability--health}

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/healthz`, 30 s delay, 10 failures | Startup probe against Gitea's health endpoint. |
| `liveness_probe` | HTTP `/api/healthz`, 15 s delay | Liveness probe. |
| `uptime_check_config` | disabled, path `/` | Cloud Monitoring uptime check — enable for production. |
| `alert_policies` | `[]` | Metric alert policies. |

### Group 21 — Redis Cache {#group-21--redis-cache}

The Redis inputs (`enable_redis`, `redis_host`, `redis_port`, `redis_auth`) are declared for platform convention but are **not forwarded** by this module — Gitea does not use Redis here; setting them has no effect.

### Group 22 — VPC Service Controls & Audit Logging {#group-22--vpc-service-controls--audit-logging}

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter. |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | Access level CIDRs / dry-run mode. |
| `enable_audit_logging` | `false` | Detailed Cloud Audit Logs. |

---

## 5. Outputs {#5-outputs}

Returned on a successful deployment — the quickest way to locate and explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Cloud Run service name. |
| `service_url` | Default `run.app` URL of the service. |
| `service_location` | Region the service runs in. |
| `stage_services` | Stage-specific service URLs (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | External HTTPS load balancer IP / URL (when enabled). |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` / `database_user` | Tenant-prefixed application database name / user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint (sensitive) / port. |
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
| `admin_password_secret` | Secret Manager secret with the generated first password of the administrator (user name: admin_username, default siteadmin). |

## 6. Configuration Pitfalls & Sensible Defaults {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `database_type` | `POSTGRES_15` | Critique | Le module connecte `GITEA__database__DB_TYPE=postgres` ; un autre moteur empêche le démarrage. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_nfs` | `true` | Critique | Sans le partage NFS, les dépôts / LFS / pièces jointes résident sur un disque éphémère et disparaissent au redémarrage ou en cas de mise à l'échelle à zéro. |
| `container_image_source` | `custom` | Critique | L'image standard n'a pas de point d'entrée pour la plateforme ; Gitea essaie de joindre un hôte nommé littéralement `$(DB_HOST)` et ne démarre jamais. |
| `container_port` | `3000` | Critique | Une inéquation avec le port HTTP de Gitea fait échouer toutes les sondes. |
| Paramètres de base de données via env | ne jamais coder en dur `gitea` | Critique | Les véritables `DB_USER`/`DB_NAME` comportent un préfixe de locataire ; les coder en dur provoque l'échec `password authentication failed`. |
| `registration` | `closed` sur une forge privée | Élevé | Un site issu d'une ancienne version de module maintient l'inscription ouverte tant que vous ne définissez pas ceci. Vérifiez d'abord sa liste d'utilisateurs : la première personne inscrite est administrateur. |
| `public_domain` / `public_url` | hôte réel | Élevé | Les valeurs par défaut (`localhost`) génèrent des URL de clonage et des redirections incorrectes dans l'interface utilisateur. |
| `execution_environment` | `gen2` | Élevé | Les montages NFS nécessitent la gen2. |
| `enable_cloudsql_volume` | `false` (TCP) | Élevé | En mode socket, le point d'entrée s'adapte, mais des surcharges manuelles de `GITEA__database__HOST` non concordantes rompent la sélection du mode SSL. |
| `cpu_always_allocated` | `false`, ou `true` pour les miroirs/cron | Moyen | La facturation basée sur les requêtes bride les tâches de fond ; la synchronisation planifiée des miroirs et les webhooks programmés se figent en cas d'inactivité. |
| `min_instance_count` | `0` (ou `1` pour les équipes) | Moyen | La mise à l'échelle à zéro ajoute un démarrage à froid à la première opération `git` après une période d'inactivité. |
| `uptime_check_config` | activer pour la production | Moyen | Désactivé par défaut ; aucun signal de disponibilité externe. |
| `backup_retention_days` | `7` (à augmenter pour la prod) | Moyen | Trop court pour la conformité de rétention. |

---

Pour le comportement du socle mentionné tout au long de ce document — identité du service, mise à l'échelle et concurrence, entrée (ingress) et équilibrage de charge, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_CloudRun](App_CloudRun.md)**. La configuration applicative spécifique à Gitea partagée avec la variante GKE est décrite dans **[Gitea_Common](Gitea_Common.md)**.

<!-- related-guides -->

## Related guides {#related-guides}

- [Lab pratique : Gitea sur Cloud Run](../labs/Gitea_CloudRun.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Gitea sur GKE Autopilot](Gitea_GKE.md) — la même application sur Kubernetes, lorsque vous avez besoin de l'autre cible de déploiement.
- [Gitea Common — Shared Application Configuration](Gitea_Common.md) — la configuration partagée par les deux cibles de déploiement.
- Déployé aux côtés de [Woodpecker CI sur GKE Autopilot](Woodpecker_GKE.md), [Hoppscotch sur Google Cloud Run](Hoppscotch_CloudRun.md), [GlitchTip sur Google Cloud Run](GlitchTip_CloudRun.md) dans la solution **Source Control & CI/CD**.
