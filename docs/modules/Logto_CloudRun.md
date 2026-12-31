---
title: "Logto on Google Cloud Run"
description: "Configuration reference for deploying Logto on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Logto on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Logto_CloudRun.png" alt="Logto on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Logto is an open-source, MPL-2.0-licensed identity provider — an Auth0 alternative
that speaks OIDC and OAuth 2.0 and ships with sign-in flows, social/enterprise
connectors, multi-tenancy, and an admin console. This module deploys Logto on
**Cloud Run v2** on top of the [App_CloudRun](App_CloudRun.md) foundation, which
provisions and manages the shared Google Cloud infrastructure.

This guide focuses on the cloud services Logto uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics common to
every Cloud Run application — service identity, ingress and load balancing, scaling
and concurrency, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls,
backups, and the deployment lifecycle — refer to the
[App_CloudRun foundation guide](App_CloudRun.md) rather than repeating them here.

---

## What Logto costs on RAD, and how that compares

**Logto on RAD's Cloud Run module costs about US$110 a month in your own project, with no per-user or per-MAU fee.** RAD charges 175 credits once per deployment in your own project (157.5 credits, 10% lower, in a project RAD manages). Builds are included in the price. Logto also deploys on GKE Autopilot for about US$150 a month — see the [GKE guide](Logto_GKE.md) if you need it to run there instead. If you only need it occasionally, a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that monthly figure becomes a few dollars instead — see **Pause it for free**, below.


### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 175 credits (US$17.50 at the top-up price) | 157.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$110 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **79 credits a day**, about 2,370 a month (about US$237 at the top-up price) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| Cloud Run, 2x vCPU / 4 GiB (warm) | US$39 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51 |
| NFS/cache file server (small VM) | US$13 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| **Total** | **about US$110** |

### How it compares

- **Auth0** (B2C) starts at **US$35 a month** on its Essentials plan for up to 500
  monthly active users, scaling with MAUs after that; its B2B Essentials plan starts at
  **US$150 a month**. A free tier covers up to 25,000 MAUs but drops most enterprise features.
- RAD's Logto module costs about US$110 a month in your own project — more than
  Auth0's entry tier at very low user counts, but it has **no MAU-based metering or per-tenant
  pricing tier to grow out of**, and you hold the user database and signing keys yourself
  rather than trusting a third party with every login.
- Self-managed comparison: Logto's 2 vCPU / 4 GiB footprint is close to a GCP Compute Engine
  e2-standard-2 (~US$49/month) or a larger Hetzner/DigitalOcean box, plus you would still need
  to run and patch PostgreSQL and the NFS/cache layer it depends on yourself.


### Pause it for free: delete a RAD-managed project, restore it when you need it

If Logto runs in **a project RAD manages for you**, you have a second option that goes
well beyond scaling to zero: **delete the whole project, and restore it within 30 days for
close to nothing.** This suits Logto you only need occasionally — evaluating it, a demo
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
- **So a month of occasional use can cost a few dollars, not the US$237 a month of keeping it running.**
  Deploy Logto, use it for a while, delete the project. Restore it next time you need it,
  confirm with Update, and delete it again when you're done. You pay only for the module fee once and whatever time it was actually live.
- **What this needs.** You must own the project (not one RAD only manages billing for), and
  you restore it yourself within the 30 days — after that, Google deletes it for good.
  Restoring is admitted like creating a new project: your purchased credit balance must still
  clear the tier's floor (100 credits for the sandbox tier most evaluation use fits). Google
  says most services are fully working again within 36 hours of a restore.
- **One real gap: nightly backups do not survive.** Backups and other generated files are written to
  a bucket inside the project, and that bucket keeps deleted objects for only 7 days (Cloud Storage
  soft delete, as the module sets it), so do not count on it once you delete the project — even
  though the project itself is recoverable for 30 days. If you have customised Logto and want to
  keep that work, copy a backup out (to Google Drive, or a bucket outside the project) before you
  delete. For a default installation with nothing irreplaceable in it, this does not matter.


### Pay only while you use it, the other way: delete and redeploy

The option above only applies to a RAD-managed project; **in your own project, or once the
30-day window has passed, the way to stop paying is to delete the deployment and deploy it
again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included) — 175 credits (US$17.50) in total. Deleting saves money
  only once Logto would otherwise sit unused long enough to clear that redeploy cost
  against its own running cost — about **5 days or more**, both in your own project
  (about US$3.66 a day) and in a RAD-managed one (79 credits a day).
- **Most of the running cost is usually shared.** For Logto that is the database and the shared file/cache VM. They stop only when nothing else in the project uses them, so deleting this app while something else shares the project saves only this app's own compute part.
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


**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; RAD fees and the daily-credit estimate from [radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanics and what it says about Cloud Storage objects without soft delete; [Auth0](https://auth0.com/pricing). Prices change; check each source before relying on a figure.


## 1. Overview

Logto runs as a Node.js container on Cloud Run v2. The deployment wires together a
focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Node.js service, 2 vCPU / 4 GiB by default; serverless autoscaling |
| Database | Cloud SQL for PostgreSQL 15 | Required — Logto does not support MySQL or other engines |
| Object storage | Cloud Storage | One bucket provisioned automatically; optional for Logto (all core state is in Postgres) |
| Secrets | Secret Manager | Only the database password — Logto has **no** external application secret (OIDC keys are DB-seeded) |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL; optional external HTTPS load balancer + custom domain |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** The database engine is fixed by the shared
  application layer; a plan-time guard rejects any non-PostgreSQL `database_type`.
- **The site is public, the admin console is private.** The site (port 3001) signs your
  users in. The console, where the first person who opens it becomes the administrator,
  is a second Cloud Run service, `<service-name>-console`, that only people with a right
  in the project can open, from their own computer (see §3).
- **There is no application secret to protect.** Logto generates its OIDC signing keys
  on first boot and stores them **in the database**. Nothing in Secret Manager needs to
  be guarded or rotated except the foundation-managed DB password. Protecting Logto's
  keys means protecting Cloud SQL.
- **`min_instance_count = 1` by default.** Logto is an identity provider on the request
  path of every login, so one instance is kept warm to avoid cold-start latency on
  OIDC requests. All state is in Postgres, so `0` (scale-to-zero) is data-safe if you
  prefer to trade cold starts for cost.
- **`cpu_always_allocated = false` (request-based billing).** CPU is billed only
  while serving. Signing in is not affected. Webhooks are delivered from a queue in the
  database by a timer, so on an idle site they wait until the next request.
- **The connection bypasses the Cloud SQL socket.** `enable_cloudsql_volume = true`
  still injects the Auth Proxy sidecar, but Logto's `slonik` driver cannot parse the
  Unix-socket DSN form — the entrypoint connects over the injected **private IP**
  (`DB_IP`) with `sslmode=no-verify` instead (encrypted; CA verification is skipped for
  the DB hop only).
- **No Redis.** Logto is Postgres-backed; `enable_redis` defaults to `false`.
- **`ENDPOINT` is derived from the service URL.** The entrypoint sets Logto's OIDC
  issuer and absolute URLs from the injected `CLOUDRUN_SERVICE_URL`; override `ENDPOINT`
  via `environment_variables` for a custom domain.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names are
reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the Logto service

Logto runs as a Cloud Run v2 service that autoscales by request load between the
minimum and maximum instance counts. Each deployment creates an immutable revision;
traffic can be split across revisions for safe rollouts. The published container port
is **3001** (Logto core / OIDC).

- **Console:** Cloud Run → select the service for revisions, traffic, logs, and
  metrics.
- **CLI:**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  # Confirm the injected DB_HOST / DB_IP / ENDPOINT on the running revision:
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

See [App_CloudRun](App_CloudRun.md) for scaling, concurrency, execution
environment, and traffic splitting.

### B. Cloud SQL for PostgreSQL 15

Logto stores everything — users, applications, connectors, OIDC signing keys, and
per-tenant roles — in a managed Cloud SQL for PostgreSQL 15 instance. On Cloud Run the
Auth Proxy sidecar is injected, but the app connects over the instance **private IP**
(`DB_IP`) with `sslmode=no-verify` because Logto's driver cannot use the socket DSN
form. On first deploy an initialization Job creates the application database and role
(with `CREATEROLE`, required for Logto's per-tenant RLS roles).

- **Console:** SQL → select the instance for connections, backups, flags, metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database (`logto`), user (`logto`), and password secret are in the
[Outputs](#5-outputs). See [App_CloudRun](App_CloudRun.md) for the connection
model, backups, and password rotation.

### C. Cloud Storage

One **Cloud Storage** bucket is provisioned automatically. Logto keeps all core state
in PostgreSQL, so this bucket is available for optional assets rather than required
runtime storage.

- **Console:** Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<bucket-name>/        # bucket name is in the Outputs
  ```

See [App_CloudRun](App_CloudRun.md) for GCS Fuse and CMEK options.

### D. Secret Manager

Logto has **no external application secret** — its OIDC signing keys are generated and
stored in the database on first boot. The only secret in play is the **database
password**, which the foundation generates and manages.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~logto"
  gcloud secrets versions access latest --secret=<database_password_secret> --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md) for injection and rotation details.

### E. Networking & ingress

The service is reachable at its `run.app` URL by default. Logto's OIDC issuer and all
absolute redirect URLs are built from `ENDPOINT`, which the entrypoint derives from the
service URL — so the browser-facing host, the issuer, and registered redirect URIs must
all agree. An external HTTPS load balancer with a custom domain, Cloud CDN, and Cloud
Armor can be layered on; set `ENDPOINT` to the custom domain when you do.

- **Console:** Cloud Run (service URL); Network services → Load balancing.
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging & Monitoring

Container logs flow to Cloud Logging; Cloud Run and Cloud SQL metrics flow to Cloud
Monitoring, with optional uptime checks and alert policies. The entrypoint prints a
`[cloud-entrypoint]` line reporting the resolved DB connection mode and `ENDPOINT` —
useful when diagnosing connection or issuer-URL problems.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Logto Application Behaviour

- **First-deploy database setup.** An initialization Job runs `db-init.sh` using
  `postgres:15-alpine`. It idempotently creates the application role **with
  `CREATEDB CREATEROLE`** (required for Logto's per-tenant RLS roles) and the
  application database, then grants privileges and transfers `public` schema ownership
  to the app role. The job is safe to re-run.
- **Schema and OIDC keys seeded on boot.** On start Logto runs
  `npm run cli db seed -- --swe` (`--swe` = seed-when-empty, idempotent) which creates
  its schema and generates the OIDC private signing keys **into the database** — only
  when the database is empty. These keys are not stored in Secret Manager; the database
  is their sole custodian. Wiping the database regenerates new keys and invalidates all
  previously issued tokens and registered clients.
- **No application secret to rotate.** There is no encryption key or JWT secret in
  Secret Manager — only the foundation-managed DB password.
- **Opening the admin console.** Run the command in the output `admin_console_command`
  on your own computer and open `http://localhost:3002`:
  ```bash
  gcloud run services proxy <service-name>-console --project "$PROJECT" --region "$REGION" --port 3002
  ```
  On a new site, do it straight away: the first person who opens the console creates the
  administrator account. Then register your applications there.
  - **Who can open it.** The module gives nobody the right. Project owners and editors
    have it already; give it to someone else with the role *Cloud Run Invoker*
    (`roles/run.invoker`) on the service `<service-name>-console`. Never give it to
    `allUsers`. Whoever gets in still needs a Logto administrator account.
  - **Port 3002 on your computer must be free.** The console answers at
    `http://localhost:3002` only.
  - **Cost and limits.** The console service starts when it is opened and stops again.
    While it runs it uses 1 vCPU and 1 GiB of the project's Cloud Run quota.
  - **The public address never answers for the console**, whatever name a request
    carries. Sites deployed before this change served the console on the public address
    too, where any visitor could create the administrator. After the update, open the
    console and check the list of administrators.
  - Leave `ADMIN_ENDPOINT` alone. It is `http://localhost:3002`; another value moves the
    console away from the tunnel.
- **`ENDPOINT` must match the browser-facing host.** Logto builds its OIDC issuer and
  redirect URLs from `ENDPOINT`; the entrypoint sets it from `CLOUDRUN_SERVICE_URL`.
  For a custom domain, set `ENDPOINT` in `environment_variables` before deploying.
- **Health path.** Startup, liveness, and readiness probes target `/api/status` — an
  unauthenticated endpoint that returns `200` once the core is up. The startup probe
  allows a wide first-boot window (60s initial delay + 30 retries) for the seed step.
  Verify it manually:
  ```bash
  curl -s "$(gcloud run services describe <service-name> --region "$REGION" \
    --format='value(status.url)')/api/status"
  ```
- **After a restore into a new site.** Logto uses one database account per tenant, and accounts are not in a
  backup. The `db-init` job makes them again for the new site, with passwords of their own, and leaves the old
  site's accounts alone. Its log then says "The database accounts of the tenants were set up for this site."
- **Inspect job execution:**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings
specific to or notable for Logto are listed; every other input is inherited from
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
| `application_name` | `logto` | Base name for resources. Do not change after first deploy. |
| `display_name` | `Logto` | Human-readable name shown in the Console. |
| `description` | `Logto - open-source Auth0-alternative identity provider (OIDC)` | Service description. |
| `application_version` | `latest` | Logto release to run, as an exact tag of its image. `latest` means the tested release `1.47.0`, so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_image_source` | `custom` | Logto is built as a thin wrapper `FROM svhd/logto` — keep `custom`. |
| `cpu_limit` | `2000m` | CPU per instance. |
| `memory_limit` | `4Gi` | Memory per instance; Logto needs at least 2 GiB for reliable operation. |
| `cpu_always_allocated` | `false` | Request-based billing. Signing in is not affected. Logto delivers webhooks from a queue in the database by a timer; with the default they wait until the next request. For work on time, set `true` with `min_instance_count = 1`. |
| `min_instance_count` | `1` | Keep 1 warm so OIDC/login requests never hit a cold start; `0` is data-safe (all state in Postgres). |
| `max_instance_count` | `5` | Cost ceiling; must be ≥ `min_instance_count`. |
| `container_port` | `3001` | Logto core listens on 3001. The admin console has a private service of its own (see §3). |
| `execution_environment` | `gen2` | Gen2 recommended. |
| `timeout_seconds` | `300` | Maximum request duration. |
| `enable_cloudsql_volume` | `true` | Injects the Auth Proxy sidecar; Logto still connects via `DB_IP` (socket DSN unsupported by slonik). |

### Group 5 — Access & Ingress Control

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | Public ingress so external OIDC clients and browsers can reach Logto. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Route only RFC 1918 traffic via VPC. |
| `enable_iap` | `false` | Require Google sign-in. **Blocks unauthenticated OIDC/login traffic** — leave off for a public IdP. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access through IAP. |

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. Set `ENDPOINT` here for a custom domain. Do not set `PORT` (Cloud Run reserves it) or `DB_URL` (composed by the entrypoint). |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. Logto needs none by default. |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |

### Group 7 — Backup & Restore

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated database backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore from a backup on deploy. |

### Group 8 — CI/CD & Binary Authorization

Standard App_CloudRun Cloud Build / Cloud Deploy integration — see
[App_CloudRun](App_CloudRun.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 9–11 — Load Balancer / Storage / Custom SQL

`enable_cloud_armor`, `application_domains`, `enable_cdn`, and the Artifact Registry
retention settings (Group 9); `create_cloud_storage`, `storage_buckets`, `enable_nfs`,
`gcs_volumes` (Group 10); and `enable_custom_sql_scripts` and friends (Group 11) all
follow standard [App_CloudRun](App_CloudRun.md) behaviour. NFS is off by default —
Logto needs no shared filesystem.

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `db_name` | `logto` | PostgreSQL database name. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `logto` | Application database user (granted `CREATEROLE`). Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | Generated password length. |

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` job. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/status`, 60s delay, 30 retries | Wide first-boot window for the seed step. |
| `liveness_probe` | HTTP `/api/status`, 60s delay, 30s period | Liveness probe. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Cloud Monitoring uptime check. Disabled by default; enable and set `path = "/api/status"` for production monitoring. |

### Group 21 — Redis Cache & Queue

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | Logto uses Postgres for all persistence — leave `false`. |

### Group 22 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter. |
| `enable_audit_logging` | `false` | Detailed Cloud Audit Logs. |

All other inputs follow standard [App_CloudRun](App_CloudRun.md) behaviour.

---

## 5. Outputs

Returned on a successful deployment — the quickest way to locate and explore the
running resources.

| Output | Description |
|---|---|
| `service_name` | Cloud Run service name. |
| `service_url` | Default `run.app` URL of the service (Logto core / OIDC endpoint). |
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

> **Inherited plan-time validation.** This module passes its configuration through the [App_CloudRun](App_CloudRun.md) foundation engine, which validates values *and combinations* at plan time — a non-PostgreSQL `database_type`, `min_instance_count > max_instance_count`, Redis enabled with no resolvable host, `enable_cloudsql_volume` with no database. Invalid configuration fails the **plan** with a clear, named error before any resource is created, so most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| Cloud SQL database | Back up; never wipe | Critical | Logto's OIDC signing keys live in the DB. Wiping it regenerates new keys and invalidates every issued token and registered client. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_type` | `POSTGRES_15` | Critical | MySQL/other engines are rejected at plan time; Logto only runs on PostgreSQL. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid backup file fails the import job. |
| `ENDPOINT` | Actual browser-facing host | High | A mismatched issuer breaks OIDC discovery, redirect URIs, and every OAuth callback. |
| `container_port` | `3001` | High | The core listens on 3001; a wrong port makes every probe and request fail. The admin console has a private service of its own. |
| `enable_iap` | `false` for a public IdP | High | IAP blocks all unauthenticated requests, including the OIDC/login flows Logto exists to serve. |
| `memory_limit` | `4Gi` (≥ 2 GiB) | High | Below ~2 GiB Logto is prone to OOM under load. |
| Who may call `<service-name>-console` | Named people only, never `allUsers` | Critical | The first person who opens the console of a new site becomes the administrator. |
| `enable_cloudsql_volume` | `true` | Medium | The proxy sidecar is injected for parity, but Logto connects via `DB_IP`; disabling it removes the sidecar without harming the app's private-IP path. |
| `min_instance_count` | `1` for production | Medium | Scale-to-zero (`0`) adds cold-start latency to the first login after idle (data-safe otherwise). |
| `enable_redis` | `false` | Low | Logto does not use Redis; enabling it wires an unused dependency. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |

---

For the foundation behaviour referenced throughout — service identity, scaling and
concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_CloudRun](App_CloudRun.md)**. Logto-specific application configuration shared
with the GKE variant is described in **[Logto_Common](Logto_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Logto on Cloud Run](../labs/Logto_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Logto on GKE Autopilot](Logto_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [Logto Common — Shared Application Configuration](Logto_Common.md) — the configuration shared by both deployment targets.
