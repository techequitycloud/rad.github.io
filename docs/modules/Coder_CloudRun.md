---
title: "Coder on Google Cloud Run"
description: "Configuration reference for deploying Coder on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Coder on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Coder_CloudRun.png" alt="Coder on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Coder is an open-source, self-hosted platform for provisioning remote development environments (workspaces) defined as code with Terraform — developers get consistent, ready-to-code environments while platform teams keep source and dependencies on their own infrastructure. This module deploys the Coder control plane on **Cloud Run v2** on top of the [App_CloudRun](App_CloudRun.md) foundation, which provisions and manages the shared Google Cloud infrastructure.

This guide focuses on the cloud services Coder uses and how to explore and operate them from the Google Cloud Console and the command line. For the mechanics common to every Cloud Run application — service identity, ingress and load balancing, scaling and concurrency, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the deployment lifecycle — refer to the [App_CloudRun foundation guide](App_CloudRun.md) rather than repeating them here.

---

## What Coder costs on RAD, and how that compares

**Coder on RAD's Cloud Run module costs about US$167.44 a month in a Google Cloud project you own, plus a one-time 175-credit module fee (US$17.50).** Coder is the open-source control plane for provisioning remote, Terraform-defined development workspaces. GKE Autopilot suits Coder that must stay up, scale across pods, or run beside other Kubernetes workloads; for the lowest cost, this Cloud Run module is usually the right pick — see the [GKE guide](Coder_GKE.md) if you need the other.

If Coder is only needed occasionally — a demo, a trial, a seasonal or study workload — a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that US$167.44 becomes a few dollars a month instead. See **Pause it for free**, below.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 175 credits (US$17.50 at the top-up price) | 157.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$167.44 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **107 credits a day**, about 3,210 a month (about US$321 at the top-up price) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

10 credits cost US$1 on a one-off top-up, less on a plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| Cloud Run, 2x vCPU / 4 GiB (alwaysOn) | US$110.42 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| **Total** | **about US$167.44** |

### How it compares

- Run it yourself and a VPS running the Coder control plane and PostgreSQL yourself costs less in cash: sized to roughly 2 vCPU/4 GiB, a comparable VPS (Hetzner or DigitalOcean) runs about $24–48 a month, or a GCP `e2-standard-2`-class VM about $49 — plus your own time for backups, security patches and upgrades, which RAD's managed Cloud SQL, Secret Manager and monitoring cover for you.
- RAD never claims to be cheaper than bare infrastructure in cash terms — it usually is not. The difference is what RAD manages for you: patching, backups, secrets and monitoring, plus the ability to pause Coder for free rather than paying for idle capacity (see below).
- Most of the running cost above is the managed PostgreSQL database (and, where used, the shared file server) — the part a bare VPS comparison has to run and back up by hand.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Coder runs in **a project RAD manages for you**, you have a second option that goes well beyond scaling to zero: **delete the whole project, and restore it within 30 days for close to nothing.** This suits Coder that you only need occasionally far better than running it continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then asks Google to delete the project. Google does not remove the project immediately: it keeps it, recoverable, for 30 days. Because billing is already unlinked, nothing is charged while it waits. Unlike deleting one module, this does not tear down Cloud SQL or Cloud Run resources one by one — the whole project, and everything in it, simply stops.
- **Restoring is a check, not a rebuild.** Within 30 days, the project's owner can restore it. RAD asks Google to undelete the project and reattaches its billing account, then asks you to run **Update** on each deployment to confirm everything came back. Because nothing was individually destroyed, that Update finds the same resources already there — it is a check, not a rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **So a month of occasional use can cost a few dollars, not the US$321 a month of keeping it running.** Deploy Coder, use it, delete the project. Restore it next time you want it, confirm with Update, and delete it again when you're done. You pay only for the module fee once and whatever hours it was actually live.
- **What this needs.** You must own the project (not a bring-your-own one RAD only manages billing for), and you restore it yourself within the 30 days — after that, Google deletes it for good. Restoring is admitted like creating a new project: your purchased credit balance must still clear the tier's floor (100 credits for the sandbox tier most study and demo use fits). Google says most services are fully working again within 36 hours of a restore.
- **One real gap: the backup bucket does not survive.** Nightly backups are written to a bucket inside the project, and that bucket keeps deleted objects for only 7 days (Cloud Storage soft delete, as the module sets it), so do not count on it once you delete the project — even though the project itself is recoverable for 30 days. If you have customised Coder and want to keep that work, copy a backup out (to Google Drive, or a bucket outside the project) before you delete. For a default installation with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

Cloud Run keeps CPU always allocated, so it never scales to zero on its own. The option above only applies to a RAD-managed project; **in your own project, or once the 30-day window has passed, the way to stop paying is to delete the deployment and deploy it again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included): 175 credits (US$17.50) in your own project. Deleting saves money only once Coder would otherwise sit unused for about 4 days or more, whether in your own project or a RAD-managed one.
- **Most of the running cost is usually the database.** It stops only when nothing else in the project uses it, so deleting Coder while something else shares the project saves only this app's own compute part.
- **Keep your data first.** Nightly backups are written to a bucket inside the deployment and are deleted with it, so copy the latest backup out before deleting if you want to keep it.
- **Note your settings.** RAD does not recreate a deleted deployment for you; you enter the settings again when you deploy.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant gets the app in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own. Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs the app for a client from a ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low, billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the partner hands the project over and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR, by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; RAD's own fees and daily-credit estimates from [radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the 30-day recovery window and what it says about Cloud Storage objects without soft delete. Prices change; check each source before relying on a figure.

## 1. Overview

Coder runs as a single Go binary (`coder server`) in a container on Cloud Run v2. The deployment wires together a focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Go control-plane service, 2 vCPU / 4 GiB by default, always-allocated CPU |
| Database | Cloud SQL for PostgreSQL 15 | Required — Coder needs PostgreSQL 13+; MySQL is rejected at plan time |
| Object storage | Cloud Storage | A `storage` bucket provisioned automatically (available for operator use) |
| Image build | Cloud Build + Artifact Registry | Thin custom wrapper built FROM `ghcr.io/coder/coder` |
| Secrets | Secret Manager | Database password and the first owner's generated password |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL, optional external HTTPS load balancer + custom domain |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** Coder requires PostgreSQL 13+; a plan-time validation rejects MySQL engines.
- **The control plane is stateless.** All state — templates, workspaces, users, sessions, the build queue, and Coder's self-generated signing keys — lives in PostgreSQL. No NFS, no Redis, no Common-managed application secret.
- **`cpu_always_allocated = true` and `min_instance_count = 1`.** `coder server` runs built-in provisioner daemons in-process that continuously poll the database for pending workspace builds and terminate workspace agent connections — this background work stalls under request-based CPU throttling or scale-to-zero.
- **The connection URL is assembled at runtime.** The custom entrypoint builds `CODER_PG_CONNECTION_URL` (a `postgres://` URL with a URL-encoded password) from the Foundation-injected `DB_*` variables, preferring the private-IP TCP path with `sslmode=require` on Cloud Run.
- **`CODER_ACCESS_URL` is set automatically** from the injected Cloud Run service URL, so workspace/agent connection URLs and OAuth redirect URIs are correct out of the box.
- **A `db-init` job runs on every apply** to idempotently create the Coder database and role; Coder runs its own schema migrations on server boot.
- **Health probes target `/healthz`** (unauthenticated) with a 60-second initial delay for first-boot schema migration.
- The **database password** is generated automatically and stored in Secret Manager.
- **`application_version = "latest"` maps to a pinned tag** (`v2.24.1`) via the app-specific `CODER_VERSION` build ARG — Coder's GHCR tags are semver-prefixed.

> This module deploys the Coder **control plane**. Provisioning actual workspaces additionally requires a configured provisioner and a compute target (e.g. a Kubernetes cluster or a cloud VM template), set up post-deploy through Coder's template system.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names are reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the Coder service

Coder runs as a Cloud Run v2 service with always-allocated CPU and a warm minimum instance, so the in-process provisioner daemons keep polling for workspace builds even with no inbound requests. Each deployment creates an immutable revision; traffic can be split across revisions for safe rollouts.

- **Console:** Cloud Run → select the service for revisions, traffic, logs, and metrics.
- **CLI:**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

See [App_CloudRun](App_CloudRun.md) for scaling, concurrency, execution environment, and traffic splitting.

### B. Cloud SQL for PostgreSQL 15

Coder stores everything — users, organizations, templates, workspace state, provisioner job queue, and its signing keys — in a managed Cloud SQL for PostgreSQL 15 instance. The service connects over private IP with `sslmode=require` (Coder's URL-form DSN cannot carry the Unix-socket path); the `db-init` Job creates the application database and role on first deploy.

- **Console:** SQL → select the instance for connections, backups, flags, metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database, user, and password secret are in the [Outputs](#5-outputs). See [App_CloudRun](App_CloudRun.md) for the connection model, backups, and password rotation.

### C. Cloud Storage

A dedicated **Cloud Storage** bucket (suffix `storage`) is provisioned automatically. Coder does not require it for control-plane operation — the control plane keeps no files on disk — but it is available for template assets or operator use.

- **Console:** Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/        # bucket name is in the Outputs
  ```

### D. Cloud Build & Artifact Registry

`container_image_source = "custom"` triggers a Cloud Build that wraps `ghcr.io/coder/coder:<version>` with the cloud entrypoint and pushes the result to Artifact Registry (the base image is mirrored first, `enable_image_mirroring = true`).

- **Console:** Cloud Build → History; Artifact Registry → Repositories.
- **CLI:**
  ```bash
  gcloud builds list --project "$PROJECT" --limit 5
  gcloud artifacts docker images list <region>-docker.pkg.dev/$PROJECT/<repo> --limit 5
  ```

### E. Secret Manager

The deployment has two secrets: the first owner's generated password (output `admin_password_secret`) and the database password — stored in Secret Manager and injected at runtime as `DB_PASSWORD`, then URL-encoded into the connection URL by the entrypoint. Coder self-generates its signing keys and persists them in PostgreSQL, so no session/app secret exists to manage.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md) for injection and rotation details.

### F. Networking & ingress

The service is reachable at its `run.app` URL by default; the entrypoint exports that URL as `CODER_ACCESS_URL`, from which Coder builds workspace and agent connection URLs. An external HTTPS load balancer with a custom domain, Cloud CDN, and Cloud Armor can be layered on; ingress settings and VPC egress control connectivity.

- **Console:** Cloud Run (service URL); Network services → Load balancing.
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging & Monitoring

Container logs (structured, to STDOUT) flow to Cloud Logging; Cloud Run and Cloud SQL metrics flow to Cloud Monitoring, with optional uptime checks and alert policies.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Coder Application Behaviour

- **First-deploy database setup.** A `db-init` Job (`postgres:15-alpine`) connects as the `postgres` superuser and idempotently creates the Coder role (`LOGIN CREATEDB`), creates the database, grants all privileges, and reassigns ownership of schema `public` to the app role (Coder's migrations create all objects there). The job runs on every apply and is safe to re-run.
- **Migrations run on boot.** Coder applies its own schema migrations every time `coder server` starts — version upgrades need no manual migrate step. First boot against a fresh database takes longer; the startup probe allows up to ~8 minutes before giving up.
- **Runtime DSN assembly.** The cloud entrypoint builds `CODER_PG_CONNECTION_URL` from `DB_HOST`/`DB_IP`/`DB_USER`/`DB_PASSWORD`/`DB_NAME`: on Cloud Run it prefers the private IP with `sslmode=require` (the Cloud SQL socket path cannot live in a URL authority); the password is percent-encoded so special characters never break the URL. An explicitly provided `CODER_PG_CONNECTION_URL` wins.
- **Access URL.** `CODER_ACCESS_URL` is set from the injected `CLOUDRUN_SERVICE_URL`. Coder builds workspace/agent connection URLs and OAuth redirect URIs from it — if you front the service with a custom domain, set `CODER_ACCESS_URL` in `environment_variables` to that domain.
- **No key to manage.** Coder generates and persists its signing keys in PostgreSQL. Container recreation, scaling, and redeploys are safe; nothing desyncs.
- **The administrator exists before the site is reachable.** On a new site the container first starts Coder on `127.0.0.1` only, creates the owner account `admin_email` with a generated password, and then starts it for everybody. The output `admin_password_secret` names the secret with that password. If any account exists already, nothing is changed. The check runs at each start and makes it a little longer; without a clear answer from Coder the container restarts instead of opening an unclaimed site.
- **Workspace provisioning is a day-2 step.** The control plane alone runs no workspaces. Create a template (Terraform) pointing at a compute target — e.g. a GKE cluster or GCE VMs — and ensure the provisioner has credentials for it.
- **A workspace image needs `curl` on Cloud Run.** Each workspace downloads Coder's agent (47 MB) from the site. Cloud Run refuses an answer of more than 32 MiB, and only `curl` asks for the compressed one (17 MB). With an image that has only `wget`, and in a Windows workspace, the download fails with a 500 and the workspace never connects. The limit is Cloud Run's own; the GKE module does not run there (not tested).
- **After an update, open workspaces can be out of reach for up to `timeout_seconds`** (300, five minutes). Their connection stays with the old copy of Coder until Cloud Run ends it, although the page already says "connected". Raising the limit makes this wait longer; lowering it ends terminals more often.
- **Health path.** Startup, liveness, and readiness probes target `/healthz`, which Coder serves unauthenticated with HTTP 200 once the server is up.

Verification:

```bash
SERVICE_URL=$(gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)')
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthz"     # expect 200
curl -s "$SERVICE_URL/api/v2/buildinfo"                             # Coder version info
```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings specific to or notable for Coder are listed; every other input is inherited from [App_CloudRun](App_CloudRun.md) with its standard behaviour.

### Group 1 — Project & Identity

| Variable | Default | Description |
|---|---|---|
| `project_id` | _(required)_ | Target Google Cloud project. |
| `region` | `us-central1` | Region for the service and regional resources. |

All other inputs follow standard App_CloudRun behaviour.

### Group 2 — Deployment Environment

| Variable | Default | Description |
|---|---|---|
| `tenant_id` | `demo` | Short suffix that makes resource names unique per environment. |

All other inputs follow standard App_CloudRun behaviour.

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `coder` | Base name for resources. Do not change after first deploy. |
| `display_name` | `Coder` | Friendly name shown in the Console. |
| `application_version` | `latest` | Coder release tag; `latest` maps to the pinned `v2.24.1` via the `CODER_VERSION` build ARG. Increment to trigger a new image build and revision. |
| `admin_email` | `admin@example.com` | Sign-in email of the first administrator, created before a new site is public. No effect on a site that already has users. |

All other inputs follow standard App_CloudRun behaviour.

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `cpu_limit` | `2000m` | CPU per instance. |
| `memory_limit` | `4Gi` | Memory per instance; Coder requires at least 2Gi for reliable operation. |
| `min_instance_count` | `1` | Keep ≥ 1 — the in-process provisioner daemons must stay warm to pick up workspace builds. |
| `max_instance_count` | `1` | Keep at 1 — more than one instance is Coder's high-availability mode, which needs a premium licence. |
| `cpu_always_allocated` | `true` | Instance-based billing. Keep `true` — provisioner polling and agent connections stall under request-based throttling. Set `false` only for a UI-only evaluation. |
| `container_port` | `3000` | Coder's HTTP port (`CODER_HTTP_ADDRESS = 0.0.0.0:3000`). |
| `container_image_source` | `custom` | Required — the upstream image lacks the entrypoint that assembles the DB connection URL and access URL. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar; the entrypoint still connects over private-IP TCP because Coder's URL-form DSN cannot carry the socket path. |
| `enable_image_mirroring` | `true` | The GHCR base image is mirrored into Artifact Registry before the build. |

All other inputs follow standard App_CloudRun behaviour.

### Group 5 — Access & Ingress Control

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | Coder must be reachable by developers and workspace agents; restrict with IAP or Cloud Armor rather than internal-only ingress. |
| `enable_iap` | `false` | Require Google sign-in in front of Coder's own authentication. |

All other inputs follow standard App_CloudRun behaviour.

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra `CODER_*` configuration (e.g. `CODER_OIDC_*` for SSO, `CODER_ACCESS_URL` for a custom domain). `CODER_HTTP_ADDRESS`, `CODER_TELEMETRY_ENABLE=false`, and `CODER_VERBOSE=false` are pre-set by `Coder_Common`. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name (e.g. an OIDC client secret). |

All other inputs follow standard App_CloudRun behaviour.

### Groups 7–10 — Backup, CI/CD, Custom SQL, LB & CDN

Standard App_CloudRun behaviour — see [App_CloudRun](App_CloudRun.md). Key inputs: `backup_schedule`, `enable_backup_import`, `enable_cicd_trigger`, `enable_binary_authorization`, `enable_cloud_armor`, `application_domains`, `enable_cdn`.

### Group 11 — Storage & Filesystem

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | Not required — the control plane is stateless; all state lives in PostgreSQL. |
| `nfs_mount_path` | `/home/coder/data` | Only when `enable_nfs=true`. Must be a real directory — never a subpath of `/opt/coder`, which is the coder **binary** (a file); mounting over it prevents container start. |

All other inputs follow standard App_CloudRun behaviour.

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Coder requires PostgreSQL 13+ — MySQL is rejected by a plan-time validation. |
| `db_name` | `coder` | PostgreSQL database name. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `coder` | Application user. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | Generated password length (16–64); special characters are safe — the entrypoint URL-encodes the password. |

All other inputs follow standard App_CloudRun behaviour.

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` job (`postgres:15-alpine`). |
| `cron_jobs` | `[]` | Recurring jobs triggered by Cloud Scheduler. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/healthz`, 60s initial delay, 30 failures | Generous threshold (~8 min) for first-boot schema migration against a fresh Cloud SQL instance. |
| `liveness_probe` | HTTP `/healthz`, 60s initial delay | Liveness probe against Coder's unauthenticated health endpoint. |
| `uptime_check_config` | disabled, path `/` | Cloud Monitoring uptime check; point it at `/healthz` when enabling. |

All other inputs follow standard App_CloudRun behaviour.

### Group 21 — Redis / Group 22 — VPC-SC

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | Not required — sessions and the build queue live in PostgreSQL. |
| `enable_vpc_sc` | `false` | Standard perimeter enforcement — see [App_CloudRun](App_CloudRun.md). |

---

## 5. Outputs

Returned on a successful deployment — the quickest way to locate and explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Cloud Run service name. |
| `service_url` | Default `run.app` URL of the service (Coder's access URL). |
| `service_location` | Region the service runs in. |
| `stage_services` | Stage-specific service URLs (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | External HTTPS load balancer IP / URL (when enabled). |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` / `database_user` | Application database name / user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `admin_password_secret` | Secret Manager secret with the generated password of the first administrator (`admin_email`). |
| `database_host` / `database_port` | DB endpoint / port. |
| `storage_buckets` | Created Cloud Storage buckets (includes the `storage` bucket). |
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

Plan-time validations in `validation.tf` catch the worst combinations early: min/max instance ordering, Redis-without-a-host, non-PostgreSQL engines, and a Cloud SQL proxy sidecar with `database_type = "NONE"`.

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `database_type` | `POSTGRES_15` | Critical | Coder requires PostgreSQL 13+; MySQL is rejected at plan time. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `container_image_source` | `custom` | Critical | The upstream image cannot assemble `CODER_PG_CONNECTION_URL` from the Foundation `DB_*` vars — the server never connects to PostgreSQL. |
| `container_port` | `3000` | Critical | Must match `CODER_HTTP_ADDRESS = 0.0.0.0:3000`; a mismatch fails every health probe. |
| `cpu_always_allocated` | `true` | High | Under request-based billing the in-process provisioner daemons are throttled to ~0 between requests — workspace builds silently stall. |
| `min_instance_count` | `1` | High | At `0` the control plane scales to zero and no provisioner is polling — queued workspace builds wait until the next inbound request wakes an instance. |
| `memory_limit` | `4Gi` (≥ `2Gi`) | High | Below 2Gi the Go server risks OOM during workspace build bursts and template imports. |
| `application_version` | pinned tag (e.g. `v2.24.1`) | High | Coder's GHCR tags are semver-prefixed (`vX.Y.Z`); `latest` is mapped to a pin by the module — override only with a real tag. |
| `startup_probe` path / delay | `/healthz`, 60s | High | Pointing probes at an authenticated path returns 401/403 and the revision never becomes ready; cutting the threshold kills first boots mid-migration. |
| `CODER_ACCESS_URL` (via `environment_variables`) | service URL (auto) or custom domain | High | A wrong access URL breaks workspace agent connections and OAuth redirect URIs — set it explicitly when fronting with a custom domain. |
| `enable_nfs` / `nfs_mount_path` | `false` / real directory | High | NFS is unnecessary; if enabled, a mount under `/opt/coder` shadows the coder binary and the container cannot start. |
| `enable_redis` | `false` | Medium | Coder never reads Redis; enabling it provisions an endpoint nothing uses. |
| `enable_iap` / `enable_cloud_armor` | enable for private teams | Medium | Coder's own sign-in is what protects the site; these add a second barrier. IAP also keeps workspaces and the `coder` command out. |
| `enable_backup_import` | `false` unless restoring | Medium | Enabling without a valid `backup_file` fails the import job. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |

---

For the foundation behaviour referenced throughout — service identity, scaling and concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, backups, and image mirroring — see **[App_CloudRun](App_CloudRun.md)**. Coder-specific application configuration shared with the GKE variant is described in **[Coder_Common](Coder_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Coder on Cloud Run](../labs/Coder_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Coder on GKE Autopilot](Coder_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [Coder Common — Shared Application Configuration](Coder_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [code-server on Google Cloud Run](CodeServer_CloudRun.md), [Gitea on Google Cloud Run](Gitea_CloudRun.md), [Hoppscotch on Google Cloud Run](Hoppscotch_CloudRun.md) in the **Cloud Development Environments** solution.
