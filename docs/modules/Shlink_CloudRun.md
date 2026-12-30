---
title: "Shlink on Google Cloud Run"
description: "Configuration reference for deploying Shlink on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Shlink on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Shlink_CloudRun.png" alt="Shlink on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Shlink is a self-hosted, open-source URL shortener with detailed visit analytics, QR code generation, and a full REST API. This module deploys Shlink on **Cloud Run v2** on top of the [App_CloudRun](App_CloudRun.md) foundation, which provisions and manages the shared Google Cloud infrastructure.

This guide focuses on the cloud services Shlink uses and how to explore and operate them from the Google Cloud Console and the command line. For the mechanics common to every Cloud Run application — service identity, ingress and load balancing, scaling and concurrency, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the deployment lifecycle — refer to the [App_CloudRun foundation guide](App_CloudRun.md) rather than repeating them here.

---

## What Shlink costs on RAD, and how that compares

**Running Shlink in your own GCP project costs about $67.80/month in Google Cloud charges; RAD's module fee is a one-time 75 credits (or 67.5 credits in a RAD-managed project), covering setup and support -- not the ongoing cloud bill, which Google bills you directly in your own project or RAD meters hourly in credits in a RAD-managed one.**
Or see the GKE guide for the alternative deployment target; either way, if you deploy into a RAD-managed project you can pause the whole thing for free when you are not using it -- see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below.

### What you pay on RAD

| | Your own project | RAD-managed project |
|---|---|---|
| Module fee | 75 credits, once | 67.5 credits, once (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | ~$67.80/month, billed to your own billing account at Google's list price | ~61 credits/day, metered hourly by RAD at list price plus margin |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| Cloud Run, 1x vCPU / 0.5 GiB (scaleToZero) | $10.78 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | $51.02 |
| Cloud NAT and networking | $5.00 |
| Cloud Storage (add-ons, backups) | $1.00 |
| **Total** | **$67.80** |

### How it compares

- Shlink's own footprint here (1x vCPU / 0.5 GiB) is smaller than this reference class, so an even cheaper VPS tier would do just as well, but sized to the smallest commonly-quoted class for comparison: Hetzner CPX22 (2 vCPU/4GB) runs about **$24/month**, a DigitalOcean 2 vCPU/4GB Droplet is also **$24/month**, and a GCP Compute Engine e2-standard-2 (2 vCPU/8GB) is about **$49/month** -- plus the admin's own time for backups, security patches and upgrades, which RAD's managed Cloud SQL, Secret Manager and monitoring cover for you -- but RAD's price is never meant to beat a VPS, only to replace the admin time a VPS still needs.
- A URL shortener answers simple redirects continuously but cheaply -- the database is the main standing cost here, not the shortener service itself.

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

In your own project (or once you are past the 30-day restore window above), the alternative is to delete Shlink outright and redeploy it later. A redeploy costs the module fee again (builds are included) -- 75 credits.

Deleting saves money only once Shlink would otherwise sit unused long enough to clear that redeploy cost against its own daily running cost -- against the own-project total above, that works out to about 4 days or more. Most of the running cost here is usually the database; it stops only when nothing else in the project uses it, so deleting this app while something else shares the project saves only this app's own compute part.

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

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; radmodules.dev/pricing for RAD's own fees and daily-credit estimates; https://cloud.google.com/resource-manager/docs/delete-restore-projects for the pause/restore mechanics.

## 1. Overview

Shlink runs as a PHP (RoadRunner) container on Cloud Run v2. The deployment wires together a deliberately small set of Google Cloud services — Shlink keeps **all** of its state in PostgreSQL, so there is no NFS share or object-storage bucket to manage:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | 1 vCPU / 512 MiB by default, scale-to-zero (`min_instance_count = 0`) |
| Database | Cloud SQL for PostgreSQL 15 | Required — holds short URLs, visits, tags, and API keys |
| DB connectivity | Cloud SQL Auth Proxy (Unix socket) | `enable_cloudsql_volume = true`; libpq-friendly socket, no public IP |
| Secrets | Secret Manager | Database password + auto-generated `INITIAL_API_KEY` |
| Cache / locks | Redis (optional) | Disabled by default; only useful for multi-instance caching/locking |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL, optional external HTTPS LB + custom domain |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is the supported engine** (`database_type = "POSTGRES_15"`, `DB_DRIVER = "postgres"`). Shlink connects through the Cloud SQL Auth Proxy Unix socket — libpq accepts the socket directory as its host, so no TCP/SSL configuration is needed.
- **`DB_USER` / `DB_NAME` are injected by the foundation** with tenant-scoped names and deliberately *not* set by the module — the `db-init` job creates that same user and database, so everything lines up automatically.
- **`INITIAL_API_KEY` is auto-generated** (32 characters), stored in Secret Manager, and injected as a secret env var. Shlink reads it on first start to bootstrap its first REST API key — you never create a key by hand.
- **Migrations run automatically on container start.** The official image handles schema install and upgrades; no separate migrate step exists.
- **Scale-to-zero by default.** Shlink is a stateless request/response app (redirects + REST API); it costs nothing when idle. The trade-off is a ~5–15 s cold start on the first request after idling.
- **Health probes target `/rest/health`** — a public, unauthenticated endpoint that returns HTTP 200 with `{"status":"pass"}`. Shlink has **no web homepage**; `/` returns 404 by design.
- **The short-URL host is set by itself.** The container works out `DEFAULT_DOMAIN` and `IS_HTTPS_ENABLED` from the site's address at each start, so short URLs carry the right host without a setting. Set `DEFAULT_DOMAIN` in `environment_variables` only to pin a domain of your own; that value wins.
- The **database password** is generated automatically and stored in Secret Manager, injected as `DB_PASSWORD`.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names are reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the Shlink service

Shlink runs as a Cloud Run v2 service that autoscales by request load between the minimum (0) and maximum (3) instance counts. Each deployment creates an immutable revision; traffic can be split across revisions for safe rollouts.

- **Console:** Cloud Run → select the service for revisions, traffic, logs, and metrics.
- **CLI:**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

See [App_CloudRun](App_CloudRun.md) for scaling, concurrency, execution environment, and traffic splitting.

### B. Cloud SQL for PostgreSQL 15

Shlink stores everything — short URLs, visit records, tags, domains, and API keys — in a managed Cloud SQL for PostgreSQL 15 instance. The service connects privately through the **Cloud SQL Auth Proxy** over a Unix socket (no public IP). On first deploy a `db-init` Job creates the application database and user.

- **Console:** SQL → select the instance for connections, backups, flags, metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database, user, and password secret are in the [Outputs](#5-outputs). See [App_CloudRun](App_CloudRun.md) for the connection model, backups, and password rotation.

### C. Secret Manager

Two secrets are managed automatically: the **database password** (created by the foundation, injected as `DB_PASSWORD`) and the **initial API key** (created by `Shlink_Common`, injected as `INITIAL_API_KEY`). Plaintext never appears in configuration.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~shlink"
  gcloud secrets versions access latest \
    --secret="$(gcloud secrets list --project "$PROJECT" \
      --filter='name~shlink AND name~initial-api-key' --format='value(name)' --limit=1)" \
    --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md) for injection and rotation details.

### D. Redis (optional)

Shlink can use Redis for caching and distributed locks — worthwhile only when running several instances concurrently. It is **disabled by default** (`enable_redis = false`); a single-digit `max_instance_count` deployment works fine without it.

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  ```

### E. Networking & ingress

The service is reachable at its `run.app` URL by default. An external HTTPS load balancer with a custom domain (the natural fit for a branded short domain such as `s.example.com`), Cloud CDN, and Cloud Armor can be layered on; ingress settings and VPC egress control connectivity.

- **Console:** Cloud Run (service URL); Network services → Load balancing.
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging & Monitoring

Container logs flow to Cloud Logging; Cloud Run and Cloud SQL metrics flow to Cloud Monitoring. An uptime check against `/rest/health` is provisioned by default, with a check-failure alert wired to `support_users`.

- **Console:** Logging → Logs Explorer; Monitoring → Uptime checks / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Shlink Application Behaviour

- **First-deploy database setup.** A `db-init` Job (image `postgres:15-alpine`) connects to Cloud SQL via the Auth Proxy socket and idempotently creates the application user and database, grants privileges (including `GRANT <user> TO postgres` so ownership can be set), and signals the proxy sidecar to shut down so the Job completes. The job runs on every apply and is safe to re-run.
- **Migrations on start.** Shlink's official image runs its database migrations automatically on every container start — first boot installs the schema, upgrades apply schema changes with no manual step. The startup probe allows up to ~300 s (`failure_threshold = 30` × 10 s) for first-boot migrations.
- **API-first — no homepage.** Shlink is a headless server: `/` returns **404 by design**. Everything is driven through the REST API (`/rest/v3/...`) using the `X-Api-Key` header, or through a separately hosted [shlink-web-client](https://app.shlink.io/) UI pointed at this server.
- **First-run access.** Retrieve the bootstrap API key from Secret Manager (see §2C) and use it immediately:
  ```bash
  API_KEY=$(gcloud secrets versions access latest --secret=<initial-api-key-secret> --project "$PROJECT")
  curl -s -X POST "<service-url>/rest/v3/short-urls" \
    -H "X-Api-Key: $API_KEY" -H "Content-Type: application/json" \
    -d '{"longUrl": "https://cloud.google.com/run"}'
  ```
- **`DEFAULT_DOMAIN` for a domain of your own.** Left empty, short URLs carry the `run.app` host. Behind a load balancer or custom domain, set it in `environment_variables` and update.
- **Geolocation is opt-in.** Visit geolocation needs a MaxMind GeoLite2 license: set `GEOLITE_LICENSE_KEY` in `environment_variables`. Without it, visits are still recorded — just not geolocated.
- **Scaling constraints.** Instances are stateless (all state in PostgreSQL), so scale-out is safe. If you raise `max_instance_count` well beyond the default 3 and rely on Shlink's cached counters/locks, enable Redis (`enable_redis = true`).
- **Health verification:**
  ```bash
  curl -s "<service-url>/rest/health"
  # {"status":"pass","version":"...","links":{...}}
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings specific to or notable for Shlink are listed; every other input is inherited from [App_CloudRun](App_CloudRun.md) with its standard behaviour.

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
| `application_name` | `shlink` | Base name for resources. Do not change after first deploy. |
| `display_name` | `Shlink` | Friendly name shown in the Console. |
| `application_version` | `stable` | Shlink image version tag (e.g. `4.4.0`); increment to trigger a new build. |
| `admin_username` | `shlink` | **Not used by Shlink** (it authenticates with API keys, not admin accounts). Retained for interface parity. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `1000m` | CPU per instance — 1 vCPU comfortably serves redirects and API calls. |
| `memory_limit` | `512Mi` | Memory per instance (gen2 minimum). |
| `min_instance_count` | `0` | **Scale-to-zero.** Costs nothing idle; first request after idle takes a ~5–15 s cold start. Set `1` for latency-sensitive links. |
| `max_instance_count` | `3` | Maximum instances. Enable Redis before raising this significantly. |
| `container_port` | `8080` | Shlink's native HTTP port. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy Unix socket — the libpq-friendly connection Shlink expects. |
| `enable_image_mirroring` | `true` | Mirrors the image into Artifact Registry to avoid Docker Hub rate limits. |
| `execution_environment` | `gen2` | Cloud Run gen2 (recommended). |

All other inputs follow standard App_CloudRun behaviour.

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Plain-text env vars. Notable Shlink options: `DEFAULT_DOMAIN` (only for a short domain of your own), `GEOLITE_LICENSE_KEY` (MaxMind key for visit geolocation). `DB_DRIVER=postgres`, `DB_PORT=5432` are injected automatically. |
| `secret_environment_variables` | `{}` | Extra Secret Manager references. `DB_PASSWORD` and `INITIAL_API_KEY` are wired automatically. |

All other inputs follow standard App_CloudRun behaviour.

### Group 6 — Access & Ingress Control

Standard IAP / ingress / VPC egress inputs (`enable_iap`, `ingress_settings`, `vpc_egress_setting`). Note that a shortener's redirect endpoints must stay publicly reachable — IAP in front of Shlink also gates every short link. All other inputs follow standard App_CloudRun behaviour.

### Groups 7–10 — Backup, CI/CD, Custom SQL, Domain & CDN

Standard App_CloudRun behaviour (`backup_schedule`, `enable_cicd_trigger`, `enable_binary_authorization`, `enable_custom_sql_scripts`, `application_domains`, `enable_cdn`, `enable_cloud_armor`, image-retention inputs). `application_domains` is where a branded short domain is attached. All inputs follow standard App_CloudRun behaviour.

### Group 11 — Storage & Filesystem

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | Shlink stores all data in PostgreSQL — no shared filesystem is needed. |
| `create_cloud_storage` / `gcs_volumes` | off / `[]` | No buckets are provisioned; Shlink needs none. |

All other inputs follow standard App_CloudRun behaviour.

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Shlink's supported Cloud SQL engine here — do not change. |
| `db_name` | `shlink` | Base database name (tenant-prefixed by the foundation). Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `shlink` | Base application user (tenant-prefixed). Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `db_password_env_var_name` | `DB_PASSWORD` | Pre-set — Shlink reads `DB_PASSWORD` directly. |

All other inputs follow standard App_CloudRun behaviour.

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` job (`postgres:15-alpine`). |
| `cron_jobs` | `[]` | Recurring jobs triggered by Cloud Scheduler. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/rest/health`, 30 s initial delay, `failure_threshold = 30` | Allows up to ~300 s for first-boot migrations. |
| `liveness_probe` | HTTP `/rest/health`, 30 s delay, period 30 s | `/rest/health` is unauthenticated, so liveness stays enabled. |
| `uptime_check_config` | disabled, path `/rest/health` | Cloud Monitoring uptime check + failure alert. |

All other inputs follow standard App_CloudRun behaviour.

### Group 21 — Redis Cache

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | Optional caching/locking for multi-instance setups; unnecessary at the default scale. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | Redis endpoint details when enabled. |

### Group 22 — VPC Service Controls & Audit Logging

Standard App_CloudRun behaviour (`enable_vpc_sc`, `vpc_cidr_ranges`, `vpc_sc_dry_run`, `organization_id`, `enable_audit_logging`).

---

## 5. Outputs

Returned on a successful deployment — the quickest way to locate and explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Cloud Run service name. |
| `api_url` | Default `run.app` URL of the service. |
| `health_check_url` | `<api_url>/rest/health` — curl it to confirm the deployment is live (Shlink has no homepage; `/` 404s). |
| `service_location` | Region the service runs in. |
| `stage_services` | Stage-specific service URLs (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | External HTTPS load balancer IP / URL (when enabled). |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` / `database_user` | Application database name / user (tenant-scoped). |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint / port. |
| `storage_buckets` | Created Cloud Storage buckets (empty — Shlink needs none). |
| `network_name` / `network_exists` / `regions` | VPC network, presence, regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Monitoring status, channels, uptime checks. |
| `initialization_jobs` | Names of the setup jobs (`db-init`). |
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
| `database_type` | `POSTGRES_15` | Critical | Shlink is wired for PostgreSQL here (`DB_DRIVER=postgres`); another engine breaks startup. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `environment_variables` `DB_USER` / `DB_NAME` | never set manually | Critical | Overrides the foundation's tenant-scoped names → `password authentication failed for user "shlink"`. Leave them unset. |
| `container_port` | `8080` | Critical | Shlink's native port; mismatching it fails all health probes. |
| `enable_cloudsql_volume` | `true` | Critical | Shlink expects the Auth Proxy Unix socket; disabling it breaks the DB connection path. |
| probe / uptime `path` | `/rest/health` | High | `/` returns **404 by design** — probing it kills healthy revisions. |
| `startup_probe` failure_threshold | `30` | High | Reducing it can kill the container before first-boot migrations complete. |
| `DEFAULT_DOMAIN` | empty, or a domain of your own | High | Empty is right on the `run.app` address. Behind a custom domain, short URLs carry the `run.app` host until it is set. |
| `enable_iap` | `false` for public links | High | IAP in front of Shlink gates every short-link redirect behind Google sign-in. |
| `max_instance_count` w/o Redis | `3` | Medium | Many instances without Redis lose shared caching/locking; enable `enable_redis` before scaling wide. |
| `min_instance_count` | `0` (default) or `1` | Medium | `0` is near-free but adds a ~5–15 s cold start to the first redirect after idle. |
| `GEOLITE_LICENSE_KEY` | set if analytics matter | Low | Without it visits are recorded but not geolocated. |
| `enable_nfs` / `create_cloud_storage` | `false` / off | Low | Wasted cost — Shlink keeps all state in PostgreSQL. |

---

For the foundation behaviour referenced throughout — service identity, scaling and concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, backups, and image mirroring — see **[App_CloudRun](App_CloudRun.md)**. Shlink-specific application configuration shared with the GKE variant is described in **[Shlink_Common](Shlink_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Shlink on Cloud Run](../labs/Shlink_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Shlink on GKE Autopilot](Shlink_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [Shlink Common — Shared Application Configuration](Shlink_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [Mautic on Google Cloud Run](Mautic_CloudRun.md), [Listmonk on Google Cloud Run](Listmonk_CloudRun.md), [Matomo on Google Cloud Run](Matomo_CloudRun.md), [Mixpost on Google Cloud Run](Mixpost_CloudRun.md) in the **Marketing Automation Suite** solution.
