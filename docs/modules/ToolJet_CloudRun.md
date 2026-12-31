---
title: "ToolJet on Google Cloud Run"
description: "Configuration reference for deploying ToolJet on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# ToolJet on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/ToolJet_CloudRun.png" alt="ToolJet on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

ToolJet is an open-source, low-code platform for building and deploying internal
tools — dashboards, admin panels, CRUD apps, and workflows — with a drag-and-drop
builder over your own databases and APIs. This module deploys ToolJet on **Cloud Run
v2** on top of the [App_CloudRun](App_CloudRun.md) foundation, which provisions and
manages the shared Google Cloud infrastructure.

This guide focuses on the cloud services ToolJet uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics common to
every Cloud Run application — service identity, ingress and load balancing, scaling
and concurrency, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls,
backups, and the deployment lifecycle — refer to the
[App_CloudRun foundation guide](App_CloudRun.md) rather than repeating them here.

---

## What ToolJet costs on RAD, and how that compares

**Running ToolJet on Cloud Run in your own Google Cloud project costs about US$180.87/month in Google Cloud charges**, on top of a one-off 300-credit RAD module fee (US$30) charged once at deploy time. ToolJet assembles a full Postgres-backed internal-tools stack — a database plus a shared NFS file server for uploads — so its running cost sits above a stateless app's. In a RAD-managed project the module fee drops to 270 credits (10% lower) and the running cost is metered hourly in credits instead of billed directly by Google — see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below — or see the [GKE guide](ToolJet_GKE.md) if you'd rather run it on Kubernetes.

### What you pay on RAD

| | Own project | RAD-managed project |
|---|---|---|
| Module fee (one-off) | 300 credits | 270 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | US$180.87/month, billed by Google at list price | ~125 credits/day (about 3,750/month, US$375 at the top-up price), metered at list price plus RAD's margin |

10 credits cost US$1 on a one-off top-up, and less on a monthly plan.

**Default running cost in your own project**

| Resource (module default) | Per month |
|---|---|
| Cloud Run, 2x vCPU / 4 GiB (alwaysOn) | US$110.42 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| NFS/cache file server (small VM) | US$13.43 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| **Total** | **US$180.87** |


### How it compares

- ToolJet's own hosted **ToolJet Cloud** charges per **builder** seat: Basic is $23/builder/month (billed annually), Pro is $79/builder/month, and Team — its most popular tier — is $199/builder/month, with Enterprise by quote — verified on ToolJet's pricing page, 8 October 2026. A team of three builders on the Team plan is $597/month; RAD's own-project running cost is a flat ~US$181/month regardless of how many people build apps against it.
- A self-managed comparison, sized above the usual micro-VPS class for ToolJet's 2 vCPU / 4 GiB default: a GCP Compute Engine `e2-standard-4` (4 vCPU/16GB) runs roughly $98/month on its own, before a managed Postgres instance — plus your own time for backups, patching and certificate renewal, which RAD's managed Cloud SQL, Secret Manager and monitoring cover for you.
- RAD never claims to be cheaper than bare infrastructure in cash terms. The case for RAD is what's managed for you, plus the ability to pause ToolJet for free rather than paying for idle capacity (see below).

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
you've customised ToolJet and want to keep that work, copy a backup out (to Google Drive, or a
bucket outside the project) before deleting. For a default install with nothing irreplaceable in it,
this does not matter.

### Pay only while you use it, the other way: delete and redeploy

In your own project, or once 30 days have passed on a RAD-managed one, there is no free pause —
deleting removes the resources for good, and bringing ToolJet back means redeploying from
scratch. That costs about 303-306 credits in your own project, or about
273-276 credits in a RAD-managed one.

Deleting only saves money once ToolJet would otherwise sit unused long enough to clear that
redeploy cost against its own running cost — about 5 days or more in your own project
(about US$6.03 a day), or about 3 days or more in a RAD-managed one
(125 credits a day).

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

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; [radmodules.dev/pricing](https://radmodules.dev/pricing) for RAD's own fees and daily-credit estimates; [Google's project delete/restore documentation](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore claims; [ToolJet pricing](https://www.tooljet.com/pricing).

## 1. Overview

ToolJet runs as a single NestJS + React container on Cloud Run v2 — the backend API
and the compiled client are served from the same process (`SERVE_CLIENT = "true"`) on
port 80. The deployment wires together a focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Node.js service, 2 vCPU / 4 GiB by default; `min_instance_count = 1` keeps the in-process worker warm |
| Database | Cloud SQL for PostgreSQL 15 | Required — **two** databases on one instance (metadata + ToolJet Database) |
| ToolJet Database | PostgREST (in-pod sidecar) | Serves the second DB (`<service_name>_tjdb`) to app queries; signed with `PGRST_JWT_SECRET` |
| Cache & queue | Redis | Enabled by default; backs ToolJet's BullMQ queues; NFS VM co-hosts Redis when `redis_host` is empty |
| Secrets | Secret Manager | Auto-generated `SECRET_KEY_BASE`, `LOCKBOX_MASTER_KEY`, `PGRST_JWT_SECRET`; database password |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL; optional external HTTPS load balancer + custom domain |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** The database engine is fixed by the shared
  application layer; selecting any other engine breaks startup.
- **Two databases are created.** The first-deploy `db-init` job creates the metadata
  database and the second "ToolJet Database" (`<service_name>_tjdb`), and grants
  the shared application role the **`CREATEROLE`** attribute (ToolJet creates a role
  per workspace for PostgREST access).
- **Schema migrations run on start.** The container entrypoint runs
  `npm run db:migrate:prod` (TypeORM) **before** launching the server — ToolJet's
  `start:prod` does not migrate on its own.
- **`SECRET_KEY_BASE`, `LOCKBOX_MASTER_KEY`, and `PGRST_JWT_SECRET` are generated
  automatically** and stored in Secret Manager. These keys must never be rotated
  after first boot — rotating `LOCKBOX_MASTER_KEY` makes every stored datasource
  credential undecryptable, and rotating `SECRET_KEY_BASE` invalidates all sessions.
- **Redis is enabled by default** (`enable_redis = true`) and, with an empty
  `redis_host`, the foundation injects the NFS server VM's IP as `REDIS_HOST`
  (`enable_nfs = true` provisions that VM).
- **Always-on, min=1.** ToolJet runs an in-process background worker, so
  `cpu_always_allocated = true` and `min_instance_count = 1` keep one instance warm.
- **The administrator is created for you; sign-up is closed.** On a new site the `tooljet-prepare`
  job creates the administrator from `admin_email` with a generated password, and a first workspace,
  before the site is public. Read the password from the secret named in the `admin_password_secret`
  output (`gcloud secrets versions access latest --secret="<admin_password_secret>"`), sign in and
  change it. `DISABLE_SIGNUPS = "true"` ships on. A site that already has users is not changed.
- **Public ingress by default.** `ingress_settings = "all"` so the builder UI and
  any app webhooks are reachable; enabling IAP restricts access to Google identities.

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

### A. Cloud Run — the ToolJet service

ToolJet runs as a Cloud Run v2 service that autoscales by request load between the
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

See [App_CloudRun](App_CloudRun.md) for scaling, concurrency, execution environment,
and traffic splitting.

### B. Cloud SQL for PostgreSQL 15 — two databases

ToolJet stores all application data — apps, datasource configs, users, workspaces,
sessions — in a managed Cloud SQL for PostgreSQL 15 instance, and uses a **second
database** (`<service_name>_tjdb`) on the same instance for the built-in ToolJet Database
feature. The service connects privately through the **Cloud SQL Auth Proxy** over a
Unix socket; no public IP is exposed. On first deploy an initialization Job creates
both databases, the shared `CREATEROLE` role, the `pgcrypto` extension, and an
app-owned `postgrest` schema.

- **Console:** SQL → select the instance for connections, backups, flags, metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database, user, and password secret are in the
[Outputs](#5-outputs). See [App_CloudRun](App_CloudRun.md) for the connection model,
backups, and password rotation.

### C. Redis (queue & cache)

Redis is **enabled by default** and backs ToolJet's BullMQ queues (background jobs,
notifications, and the multiplayer editor). When `redis_host` is left empty and
`enable_nfs = true`, the NFS server VM's private IP is injected as `REDIS_HOST`; set
`redis_host` explicitly to point at a Memorystore instance instead.

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  # Confirm the injected host in the running revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### D. Secret Manager

Three cryptographic secrets are generated automatically and stored in Secret Manager:
`SECRET_KEY_BASE` (signs sessions), `LOCKBOX_MASTER_KEY` (encrypts all stored
datasource credentials), and `PGRST_JWT_SECRET` (signs the internal PostgREST JWTs).
The database password is managed separately by the foundation.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md) for injection and rotation details.

### E. Networking & ingress

The service is reachable at its `run.app` URL by default. An external HTTPS load
balancer with a custom domain, Cloud CDN, and Cloud Armor can be layered on; ingress
settings and VPC egress control connectivity. `TOOLJET_HOST` (which drives generated
links and OAuth redirect URIs) defaults to the computed service URL and can be
overridden via `environment_variables` for a custom domain.

- **Console:** Cloud Run (service URL); Network services → Load balancing.
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md).

### F. Cloud Storage & NFS

ToolJet stores apps, datasource configs, and uploads in PostgreSQL, so **no data
bucket is provisioned**. NFS is enabled by default only because its VM co-hosts Redis
when `redis_host` is empty; the ToolJet container itself is stateless.

- **Console:** Cloud Storage → Buckets; Compute Engine → VM instances (NFS server).
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud compute instances list --project "$PROJECT" --filter="labels.managed-by=services-gcp"
  ```

### G. Cloud Logging & Monitoring

Container logs flow to Cloud Logging; Cloud Run and Cloud SQL metrics flow to Cloud
Monitoring, with optional uptime checks and alert policies.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. ToolJet Application Behaviour

- **First-deploy database setup.** An initialization Job runs `db-init.sh` using
  `postgres:15-alpine`. It connects through the Cloud SQL Auth Proxy and idempotently
  creates the metadata database and the ToolJet Database, the shared `CREATEROLE`
  role, grants `cloudsqlsuperuser`, pre-creates `pgcrypto`, and resets the
  `postgrest` schema as app-owned. The job is safe to re-run.
- **Migrations run before the server starts.** `cloud-entrypoint.sh` runs
  `npm run db:migrate:prod` (TypeORM `migration:run`) first. ToolJet's `start:prod`
  is literally `node dist/src/main` and does **not** migrate — without the explicit
  step the metadata DB stays empty and every DB-backed action fails
  (`relation "user_sessions" does not exist`). The startup probe budget (30 × 15 s)
  absorbs this on first boot.
- **`SECRET_KEY_BASE`, `LOCKBOX_MASTER_KEY`, and `PGRST_JWT_SECRET` are immutable
  after first boot.** Changing `LOCKBOX_MASTER_KEY` permanently corrupts all stored
  datasource credentials; changing `SECRET_KEY_BASE` invalidates all sessions. Only
  touch them in a planned maintenance window.
- **First sign-in.** Open the service URL and sign in with `admin_email` and the password from the
  `admin_password_secret` output. There is no setup wizard to complete; invite other people from the
  workspace settings.
- **The ToolJet Database feature.** Apps can query a built-in no-code database
  (`<service_name>_tjdb`) exposed through a **PostgREST** sidecar container (`postgrest/postgrest`) in the same Cloud Run instance. It reconfigures a
  `postgrest` schema on every start as the app user — which is why `db-init` resets
  that schema to be app-owned.
- **Health path.** Startup, liveness, and readiness probes target `/` — a
  public, unauthenticated endpoint. Allow several minutes on first boot for the
  migration step.
- **Inspect job execution:**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

**ToolJet Database answers with error 409, "The schema must be one of the following: public".** Seen after an update to releases
before 13.3 that did not restart ToolJet, as soon as somebody made a new table. The tables and their rows are still there.
Restart ToolJet once: deploy a new revision, for example with `gcloud run services update SERVICE --update-labels=restarted=1`. Newer releases keep the settings.

**ToolJet Database answers "Insufficient privilege" in a restored site.** Seen when the backup was restored into a new site beside the
old one, on the same database server, with releases up to 13.3. All tables and rows are there; only the rights on them are missing.
Update the new site to a newer release: ToolJet gives them again when it starts. The old site is not changed.

**A site and its restored copy on one database server share a database role.** ToolJet derives the name of the role from the workspace, so
each of the two sites can read and change the other's tables in ToolJet Database. Keep both only as long as the same people own them.
Removing the old site does not take the new one's access away.
The setup job gives a site the role of another site's workspace only while `enable_backup_import` is `true`. Set it back to `false` after
the restore. This separates sites, not people: whoever may deploy on the same database server can also restore there. Where different
customers share a server, use PostgreSQL 16 or newer (the default is 17): in older versions a user that may create roles can also join them.

**Before a change of the ToolJet version**, try it on a copy of the site: ToolJet writes its function `postgrest.pre_config` again at each
start, and PostgreSQL refuses that if the new version gives it another return type or other argument names. ToolJet then does not start;
its log names the function.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for ToolJet are listed; every other input is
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
| `application_name` | `tooljet` | Base name for resources. Do not change after first deploy. |
| `display_name` | `ToolJet` | Human-readable name shown in the Console. |
| `application_version` | `latest` | ToolJet build to run. The module was built for the image that tooljet/tooljet-ce calls `latest` (a build of February 2025); no numbered tag names that build. `latest` means that tested build, fixed by its digest, so a site does not change on its own. To move to another build or release, take a backup, set its exact tag and apply. |
| `db_name` | `tooljet` | Metadata database name. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `tooljet` | Application database user (shared by both databases). Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_image_source` | `custom` | ToolJet ships as a thin custom build on `tooljet/tooljet-ce`. |
| `cpu_limit` | `2000m` | CPU per instance; 2 vCPU recommended. |
| `memory_limit` | `4Gi` | Memory per instance. |
| `container_resources` | `null` | Structured `{ cpu_limit, memory_limit, cpu_request, mem_request }` object; when set, overrides `cpu_limit`/`memory_limit`. |
| `min_instance_count` | `1` | Keeps the in-process worker warm; do not set `0` unless the worker is externalised. |
| `max_instance_count` | `5` | Autoscaling upper bound. |
| `cpu_always_allocated` | `true` | Required — ToolJet's background worker runs without an inbound request. |
| `container_port` | `80` | ToolJet serves the API + client on port 80. |
| `execution_environment` | `gen2` | Gen2 required for NFS and GCS Fuse mounts. |
| `timeout_seconds` | `300` | Maximum request duration (0–3600 seconds). |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy for socket connections. |
| `enable_image_mirroring` | `true` | Mirror the ToolJet image into Artifact Registry. |

### Group 5 — Access & Ingress Control

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | Public ingress for the builder UI and app endpoints. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Route only RFC 1918 traffic via VPC. |
| `enable_iap` | `false` | Require Google sign-in in front of ToolJet. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access through IAP. |

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. Do not set `SECRET_KEY_BASE`, `LOCKBOX_MASTER_KEY`, `PGRST_JWT_SECRET`, or `PG_*` here. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |
| `explicit_secret_values` | `{}` | Raw sensitive values written directly into Secret Manager during deployment, for values known at plan time. |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency. |

### Group 7 — Backup & Restore

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore from a backup on deploy. |
| `restore_data_keys` | `{}` | Only at the first deployment of a site you restore into: the keys of the site that made the backup. See below. |

> **The backup and ToolJet Database.** The backup also holds ToolJet Database, the tables people build in ToolJet
> (a second database of the site). Each workspace opens its tables with a database role of its own, which no backup
> can hold: a restored site makes the missing roles when it starts. Backups made before this do not hold these tables.

**Keys after a restore.** Part of what this application keeps is stored under a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `LOCKBOX_MASTER_KEY`: the credentials of the data sources saved in ToolJet. It is not in a backup. Each backup notes a fingerprint of it, and a restore into a site with another key stops before it changes anything and says how to go on. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { LOCKBOX_MASTER_KEY = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_CloudRun guide, "Keys after a restore".

### Group 8 — CI/CD & Binary Authorization

Standard App_CloudRun Cloud Build / Cloud Deploy integration — see
[App_CloudRun](App_CloudRun.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 9 — Load Balancer, CDN & Image Retention

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provision Global HTTPS LB + Cloud Armor WAF. |
| `admin_ip_ranges` | `[]` | CIDR ranges exempted from WAF rules. |
| `application_domains` | `[]` | Custom domain names for the HTTPS LB. |
| `enable_cdn` | `false` | Enable Cloud CDN on the HTTPS LB backend. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(set)_ | Artifact Registry cleanup policy. |

### Group 10 — Storage & Filesystem

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Create GCS buckets defined in `storage_buckets`. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | One `data` bucket is declared by default; ToolJet itself is stateless and does not use it. |
| `enable_nfs` | `true` | On by default; its VM co-hosts Redis when `redis_host` is empty. |
| `nfs_mount_path` | `/opt/tooljet/storage` | Mount path inside the container. |
| `gcs_volumes` | `[]` | GCS Fuse volume mounts (requires gen2). |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 11 — Custom SQL Scripts

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — run SQL from a GCS bucket after provisioning. See
[App_CloudRun](App_CloudRun.md).

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off | DB password rotation. |

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` job (both databases + `CREATEROLE` role). |
| `cron_jobs` | `[]` | Scheduled Cloud Scheduler + Cloud Run Jobs. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/`, 60 s delay, 30 × 15 s | Startup probe. Wide budget for first-boot migrations. |
| `liveness_probe` | HTTP `/`, 30 s period | Liveness probe. |
| `startup_probe_config` / `health_check_config` | _(set)_ | Alternative structured probes. |
| `uptime_check_config` | disabled | Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Metric alert policies. |

### Group 21 — Redis Cache & Queue

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `true` | Backs ToolJet's BullMQ queues. Forwarded unchanged. |
| `redis_host` | `""` | Leave empty to use the NFS server IP (requires `enable_nfs = true`), or set a Memorystore endpoint. |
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
| `service_name` | Cloud Run service name. |
| `service_url` | Default `run.app` URL of the service. |
| `service_location` | Region the service runs in. |
| `stage_services` | Stage-specific service URLs (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | External HTTPS load balancer IP / URL (when enabled). |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` / `database_user` | Metadata database name / user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint / port. |
| `storage_buckets` | Created Cloud Storage buckets (empty for ToolJet). |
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
| `admin_password_secret` | Secret Manager secret with the generated password of the first administrator (admin_email) |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_CloudRun](App_CloudRun.md) foundation engine, which validates values *and combinations* at plan time — a read replica without its primary, IAP with no authorized identities, a `gen1` runtime with NFS/GCS mounts, a `database_type` that does not match an enabled extension, an out-of-range `redis_port`/`backup_retention_days`. Invalid configuration fails the **plan** with a clear, named error before any resource is created, so most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `LOCKBOX_MASTER_KEY` (auto-generated) | Never rotate after first boot | Critical | Rotating it permanently corrupts every stored datasource credential — they cannot be decrypted and must all be re-entered. |
| `SECRET_KEY_BASE` (auto-generated) | Only rotate in a maintenance window | Critical | Rotating it invalidates all active sessions, forcing immediate re-login for everyone. |
| `PGRST_JWT_SECRET` (auto-generated) | Never rotate after first boot | Critical | Rotating it breaks the ToolJet Database query layer until every instance restarts and PostgREST is reconfigured. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. |
| App role `CREATEROLE` (set by `db-init`) | Leave as provisioned | High | Without it, ToolJet workspace creation fails `permission denied to create role`. |
| Schema migrations (entrypoint) | Leave as provisioned | High | Skipping `db:migrate:prod` leaves the metadata DB empty — the app boots and answers the `/` health probe but every DB-backed action fails. |
| `min_instance_count` | `1` | High | Setting `0` lets the in-process background worker be throttled to zero between requests, stalling queued jobs. |
| `cpu_always_allocated` | `true` | High | Request-based billing throttles the background worker between requests. |
| `memory_limit` | `4Gi` | High | The ToolJet server and its worker can OOM below ~2 GiB under load. |
| `ingress_settings` | `all` | High | `internal` blocks the builder UI and any external app callbacks. |
| `enable_redis` | `true` | Medium | With Redis off, BullMQ falls back and background features degrade. |
| `redis_host` | `""` (NFS) or explicit | Medium | Redis on but NFS off and no host set leaves `REDIS_HOST` blank. |
| `DISABLE_SIGNUPS` (auto-injected `"true"`) | Keep on after first admin | High | Opening sign-up lets anyone with the URL create an account. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |
| `enable_cloud_armor` | enable for production | Medium | The builder UI is publicly reachable without WAF protection. |

---

For the foundation behaviour referenced throughout — service identity, scaling and
concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_CloudRun](App_CloudRun.md)**. ToolJet-specific application configuration
shared with the GKE variant is described in **[ToolJet_Common](ToolJet_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: ToolJet on Cloud Run](../labs/ToolJet_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [ToolJet on GKE Autopilot](ToolJet_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [ToolJet Common — Shared Application Configuration](ToolJet_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [NocoDB on Google Cloud Run](NocoDB_CloudRun.md), [Hasura on Google Cloud Run](Hasura_CloudRun.md), [Metabase on Google Cloud Run](Metabase_CloudRun.md) in the **Low-code Internal Tools** solution.
