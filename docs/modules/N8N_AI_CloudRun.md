---
title: "N8N AI on Cloud Run"
description: "Configuration reference for deploying N8N AI on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# N8N AI on Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/N8N_AI_CloudRun.png" alt="N8N AI on Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

n8n is an open-source workflow automation platform with a visual node-based interface for
connecting services, running logic, and building AI-powered pipelines. This module deploys
n8n on **Cloud Run v2** alongside two companion AI services — **Qdrant** (vector database
for RAG and semantic search) and **Ollama** (local LLM inference for privacy-first AI) — on
top of the [App_CloudRun](App_CloudRun.md) foundation, which provisions and manages the
shared Google Cloud infrastructure.

This guide focuses on the cloud services n8n AI uses and how to explore and operate them from
the Google Cloud Console and the command line. For the mechanics common to every Cloud Run
application — service identity, ingress and load balancing, scaling and concurrency, CI/CD,
Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the deployment
lifecycle — refer to the [App_CloudRun foundation guide](App_CloudRun.md) rather than
repeating them here.

---

## What N8N_AI costs on RAD, and how that compares

**Running N8N_AI in your own GCP project costs about $101.98/month in Google Cloud charges if you let n8n sleep when idle, and about $186/month with the default, which keeps one n8n container on around the clock; RAD's module fee is a one-time 175 credits (or 157.5 credits in a RAD-managed project), covering setup and support -- not the ongoing cloud bill, which Google bills you directly in your own project or RAD meters hourly in credits in a RAD-managed one.**
Or see the GKE guide for the alternative deployment target; either way, if you deploy into a RAD-managed project you can pause the whole thing for free when you are not using it -- see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below.

### What you pay on RAD

| | Your own project | RAD-managed project |
|---|---|---|
| Module fee | 175 credits, once | 157.5 credits, once (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | ~$101.98/month if n8n sleeps when idle, about $186/month with the always-on default; billed to your own billing account at Google's list price | ~67 credits/day if n8n sleeps when idle, more with the default; metered hourly by RAD at list price plus margin |

**Running cost in your own project, for a site that sleeps when idle**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| Cloud Run, 2x vCPU / 4 GiB with `min_instance_count = 0` and `cpu_always_allocated = false` (scaleToZero, not the default) | $31.53 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | $51.02 |
| NFS/cache file server (small VM) | $13.43 |
| Cloud NAT and networking | $5.00 |
| Cloud Storage (add-ons, backups) | $1.00 |
| **Total** | **$101.98** |

**These figures are for a site that sleeps when idle** (`min_instance_count = 0` and `cpu_always_allocated = false`). That is not the default. By default one container runs, and is billed, around the clock, so the Cloud Run line and the total are higher. The other lines stay the same. The credits-a-day figure above is also for the sleeping site. Check the estimated cost in the **Deployment Confirmation** dialog before you deploy.

### How it compares

- There is no verified official managed SaaS for N8N_AI to compare against, so the honest baseline is a bare VPS: Hetzner CPX22 (2 vCPU/4GB) runs about **$24/month**, a DigitalOcean 2 vCPU/4GB Droplet is also **$24/month**, and a GCP Compute Engine e2-standard-2 (2 vCPU/8GB) is about **$49/month** -- plus the admin's own time for backups, security patches and upgrades, which RAD's managed Cloud SQL, Secret Manager and monitoring cover for you.
- RAD is not meant to be cheaper than a VPS in cash terms, and usually is not -- for a privacy-first AI automation stack (workflows + vector search + local LLM serving), the real argument is what RAD manages for you (backups, patching, secrets, monitoring) rather than the sticker price.
- Either way, this is a privacy-first AI automation stack (workflows + vector search + local LLM serving), so the running cost above is what actually drives the bill, not the module fee -- and that running cost is the one you can pause (see below).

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
to delete N8N_AI outright and redeploy it later. A redeploy costs the module fee again (builds are included) -- 175 credits.

Deleting saves money only once N8N_AI would otherwise sit unused long enough to clear that
redeploy cost against its own daily running cost -- against the own-project total above, that
works out to about 5 days or more for a site that sleeps when idle, and sooner with the always-on default. Most of the running cost here is usually the database and the shared file/cache VM; they stop only when nothing else in the project uses them, so deleting this app while something else shares the project saves only this app's own compute part.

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

n8n AI runs as a Node.js container on Cloud Run v2. The deployment wires together a focused
set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Node.js service, 2 vCPU / 4 GiB by default, request-based autoscaling |
| Database | Cloud SQL for PostgreSQL 15 | Required — n8n requires PostgreSQL; the engine is fixed |
| Shared files | Filestore (NFS) | Shared persistent volume for workflow data; default Redis host discovery |
| Object storage | Cloud Storage (GCS Fuse) | Shared AI data bucket mounted at `/mnt/gcs` |
| Cache & queue | Redis | Address passed to n8n; used only if you set up queue mode yourself |
| Vector database | Qdrant (companion Cloud Run service) | Internal-only Cloud Run service; not publicly accessible |
| LLM inference | Ollama (companion Cloud Run service) | Internal-only Cloud Run service; not publicly accessible |
| Secrets | Secret Manager | Auto-generated `N8N_ENCRYPTION_KEY` and `N8N_SMTP_PASS` |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL; optional HTTPS load balancer + custom domain via Cloud Armor |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** The database engine is fixed by the common configuration;
  `database_type` defaults to `POSTGRES_15`. Changing it to MySQL breaks n8n startup.
- **`N8N_ENCRYPTION_KEY` is auto-generated** and stored in Secret Manager. Back it up before
  destroying the module — credentials encrypted with one key cannot be decrypted with a
  different key.
- **Qdrant and Ollama are separate Cloud Run services**, deployed in the same project and
  accessible only from within the VPC. They are not publicly reachable.
- **GCS Fuse persistence** keeps Qdrant's vector index and Ollama's model weights durable
  across container restarts and new revisions.
- **One n8n container stays on by default** (`min_instance_count = 1`,
  `cpu_always_allocated = true`). n8n starts scheduled workflows from the running container, so
  without one they stop on an idle site. It is billed around the clock. Set `0` and `false` to let
  n8n sleep: cheaper, but scheduled workflows then wait for the next visit. A site that saved its own
  value, also a saved `0`, keeps it. A site that never saved one gets the new default, and its cost, at
  its next update: set `0` and `false` before the update if you do not want that.
- **One copy of n8n runs.** Without queue mode, several copies can run the same trigger more
  than once, so the module runs one unless `environment_variables` sets
  `EXECUTIONS_MODE = "queue"`. Redis is used only in that mode, which the module does not set up.
- **The first owner is created for you** from `admin_email` and a generated password, before the
  site is public. The password is in the secret named by the `admin_password_secret` output.
- **`/metrics` is off**, because it has no sign-in. `N8N_METRICS = "true"` in
  `environment_variables` turns it on; do that only if the site is not public.

---


**Its own Redis databases.** On the tenant's shared Redis this site uses its own block of ten
databases; the platform gives the first as `RAD_REDIS_DATABASE`. Until 2026-12-26 it used
database 0, which every other site of this app in the tenant used too, so one site could
read the other's cache and take its queued jobs. At the first update after that date the site
moves to its own databases, and what was in the old one is left behind, once: users may have to
sign in again, and a job that was waiting at that moment does not run. With `redis_host` set
(a Redis of your own) nothing changes.

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names are reported
in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the n8n AI service and AI companions

n8n runs as a Cloud Run v2 service. Qdrant and Ollama each run as separate companion Cloud
Run services in the same project, accessible only internally via VPC.

- **Console:** Cloud Run → select each service for revisions, traffic, logs, and metrics.
- **CLI:**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe n8nai-<tenant-id> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service n8nai-<tenant-id> --project "$PROJECT" --region "$REGION"
  ```

See [App_CloudRun](App_CloudRun.md) for scaling, concurrency, execution environment,
and traffic splitting.

### B. Cloud SQL for PostgreSQL 15

n8n stores all workflow definitions, execution history, and credentials in a managed Cloud
SQL for PostgreSQL 15 instance. The service connects privately through the **Cloud SQL Auth
Proxy** sidecar over a Unix socket. On first deploy an initialization Job creates the
application database and user.

- **Console:** SQL → select the instance for connections, backups, flags, and metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database name, user, and the Secret Manager secret holding the password
are all surfaced in the [Outputs](#5-outputs). For the connection model, automated backups,
and password rotation, see [App_CloudRun](App_CloudRun.md).

### C. Filestore (NFS) and Cloud Storage (GCS Fuse)

**Filestore (NFS)** provides a shared persistent volume mounted into the n8n service for
workflow data and credential persistence across instances. It also doubles as the default
Redis discovery host when `redis_host` is empty.

**Cloud Storage** is mounted via GCS Fuse into all three services (n8n, Qdrant, Ollama) for
AI-specific data persistence:

- Qdrant's vector index at `/mnt/gcs/qdrant`
- Ollama's model weights at `/mnt/gcs/ollama/models`
- n8n workflow data at `/home/node/.n8n`

- **Console:** Filestore → Instances; Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<ai-data-bucket>/   # bucket name is in the Outputs
  ```

See [App_CloudRun](App_CloudRun.md) for NFS mounts, GCS Fuse, and CMEK options.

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
  gcloud run services describe n8nai-<tenant-id> \
    --project "$PROJECT" --region "$REGION" \
    --format='yaml(spec.template.spec.containers[0].env)'
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  ```

### E. Qdrant — vector database

Qdrant provides high-performance vector similarity search for RAG pipelines, document
embeddings, and AI memory within n8n workflows. It runs as an internal-only companion Cloud
Run service, reachable from n8n via the `QDRANT_URL` environment variable.

- **Console:** Cloud Run → select the Qdrant service.
- **CLI:**
  ```bash
  gcloud run services describe qdrant-<tenant-id> --project "$PROJECT" --region "$REGION"
  # Confirm QDRANT_URL in the n8n service
  gcloud run services describe n8nai-<tenant-id> --project "$PROJECT" --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### F. Ollama — local LLM server

Ollama runs open-source language models (Llama 3, Mistral, Gemma) on your infrastructure,
enabling privacy-first AI inference without external API dependencies. It is an internal-only
Cloud Run service; `OLLAMA_HOST` is injected into n8n.

- **Console:** Cloud Run → select the Ollama service.
- **CLI:**
  ```bash
  gcloud run services describe ollama-<tenant-id> --project "$PROJECT" --region "$REGION"
  # Confirm OLLAMA_HOST in the n8n service
  gcloud run services describe n8nai-<tenant-id> --project "$PROJECT" --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### G. Secret Manager

The n8n encryption key and SMTP password are generated automatically and stored in Secret
Manager, then injected into the Cloud Run revision at runtime.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<encryption-key-secret> --project "$PROJECT"
  ```

The database password secret name is in the [Outputs](#5-outputs). See
[App_CloudRun](App_CloudRun.md) for injection and rotation details.

### H. Networking & ingress

The service is reachable at its `run.app` URL by default. An external HTTPS load balancer
with a custom domain (using Cloud Armor), Cloud CDN, and ingress/egress VPC controls can be
layered on. For public webhooks, `ingress_settings` must remain `"all"`.

- **Console:** Cloud Run (service URL); Network services → Load balancing.
- **CLI:**
  ```bash
  gcloud run services describe n8nai-<tenant-id> \
    --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md) for custom domains and static IPs.

### I. Cloud Logging & Monitoring

Container logs flow to Cloud Logging; Cloud Run and Cloud SQL metrics flow to Cloud
Monitoring. Optional uptime checks and alert policies are available.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read n8nai-<tenant-id> \
    --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. N8N AI Application Behaviour

> **The last minute can be missing after a crash.** The live database, with the collections of its Qdrant
> service (n8n itself uses Cloud SQL), lies in a Cloud Storage bucket, and the bucket receives changes a
> little later than the application writes them. Measured on PocketBase: a copy of the bucket was 53 seconds
> behind, and 7 of 115 records were missing after a restore from it. It was not measured on this application,
> which stores its data the same way. The same applies to every nightly backup, which copies the bucket.

- **First-deploy database setup.** An initialization Job connects to Cloud SQL through the
  Auth Proxy Unix socket and creates the `n8n_db` PostgreSQL database and `n8n_user` user,
  grants full privileges, then shuts down the proxy cleanly. The job is idempotent and safe
  to re-run.
- **Encryption key.** `N8N_ENCRYPTION_KEY` is auto-generated on first deploy and stored in
  Secret Manager. **Back up this secret before destroying the module.** All n8n credentials
  (API keys, OAuth tokens, workflow passwords) are encrypted with this key; they cannot be
  decrypted after a re-deploy with a different key.
- **Health probes.** The startup probe targets `GET /` on port 5678 with a 120-second initial
  delay, giving n8n time to connect to PostgreSQL and load workflow state. Cloud Run will not
  route traffic until the startup probe succeeds.
- **Webhook and editor URLs.** `WEBHOOK_URL` and `N8N_EDITOR_BASE_URL` are set to the
  predicted service URL before the revision is deployed so webhooks work without a post-deploy
  re-apply.
- **Version updates.** Changing `application_version` builds an image with that n8n release, and
  n8n upgrades its database at the first start. Back up the database first: n8n does not support
  going back to an older release.
- **Scale-to-zero and cold starts.** By default one instance stays on, so there is no cold
  start after an idle period. With `min_instance_count = 0` and `cpu_always_allocated = false`,
  instances shut down when idle. Schedule triggers then wait for the next visit, and the first
  request triggers a cold start that includes n8n initializing against the database — this can
  take 30–60 seconds.
- **SMTP password.** `N8N_SMTP_PASS` is auto-generated as a placeholder. Replace the secret
  value in Secret Manager with real SMTP credentials before enabling email sending.
- **Inspect Cloud Run Jobs:**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings
specific to or notable for n8n AI are listed; every other input is inherited from
[App_CloudRun](App_CloudRun.md) with its standard behaviour and defaults.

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
| `application_name` | `n8nai` | Base name for resources. **Do not change after first deploy.** |
| `application_display_name` | `N8N AI Starter Kit` | Friendly name shown in the Console. |
| `description` | _(set)_ | Service description annotation. |
| `application_version` | `2.49.9` | The n8n release to install: an exact version, 2.4.7 or newer. `latest` installs 2.49.9. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `2000m` | CPU per n8n instance. 2 vCPU recommended for AI workflows. |
| `memory_limit` | `4Gi` | Memory per n8n instance. 4 GiB minimum for AI workflows. |
| `min_instance_count` | `1` | Minimum instances. One container runs, and is billed, around the clock, so schedule triggers keep working on an idle site. Set `0` with `cpu_always_allocated = false` to let the site sleep when idle: cheaper, but scheduled workflows wait for the next visit. |
| `cpu_always_allocated` | `true` | The container keeps its CPU between requests, so schedule triggers can work without a visitor. Set `false` together with `min_instance_count = 0` to pay only while the site is used; scheduled workflows wait for the next visit. |
| `max_instance_count` | `1` | Used only with `EXECUTIONS_MODE = "queue"`; otherwise one copy runs. |
| `container_port` | `5678` | n8n listens on port 5678. Do not change. |
| `execution_environment` | `gen2` | Required for NFS mounts. Keep as `gen2`. |
| `timeout_seconds` | `300` | Max request duration; increase for long AI inference workflows. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar for socket connections. |
| `cloudsql_volume_mount_path` | `/cloudsql` | Filesystem path where the Cloud SQL Auth Proxy Unix socket is mounted. Only used when `enable_cloudsql_volume = true`. |
| `traffic_split` | `[]` | Split traffic across revisions for safe rollouts. |
| `max_revisions_to_retain` | `7` | Older revisions to keep in Artifact Registry. |

### Group 5 — Access & Ingress Control

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | Which networks may reach the service. **Must be `all` for public webhooks.** |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | How outbound traffic routes through VPC. |
| `enable_iap` | `false` | Require Google sign-in. **Note:** enabling IAP blocks public webhooks. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access when IAP is on. |

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | SMTP placeholders | Non-sensitive settings. Core n8n vars are auto-injected; do not set `N8N_PORT`, `DB_TYPE`, `DB_POSTGRESDB_*`, `N8N_ENCRYPTION_KEY`, `WEBHOOK_URL`, `QDRANT_URL`, or `OLLAMA_HOST`. |
| `secret_environment_variables` | `{}` | Secret Manager references. Use for external AI provider API keys. |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before deploy. |
| `secret_rotation_period` | `2592000s` | Rotation notification period (30 days). |

**Mail.** Fill in `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_SSL` and `EMAIL_FROM` in `environment_variables`; the start
script hands them to n8n under n8n's own names (`N8N_SMTP_*`). `SMTP_SSL` is `true` for port 465 and `false` for port 587,
where n8n switches to encryption by itself. `EMAIL_FROM` is needed when the user name is no mail address (SendGrid: `apikey`). Google Cloud blocks port 25 to outside servers. The password is `SMTP_PASSWORD`
(as a reference in `secret_environment_variables`) or a new version of the secret behind `N8N_SMTP_PASS`. Whoever sets
`N8N_SMTP_HOST` uses n8n's own names for all of them, and the names above are then ignored.

### Group 7 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise to 30–90 for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore from a backup on deploy. |
| `restore_data_keys` | `{}` | Only at the first deployment of a site you restore into: the keys of the site that made the backup. See below. |

**Keys after a restore.** Part of what this application keeps is stored under a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `N8N_ENCRYPTION_KEY`: the credentials saved in n8n (the accounts and API keys its workflows use). It is not in a backup made since this version; older ones hold it, see below. Each backup notes a fingerprint of it, and a restore into a site with another key stops before it changes anything and says how to go on. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { N8N_ENCRYPTION_KEY = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_CloudRun guide, "Keys after a restore".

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
`enable_binary_authorization`, `binauthz_evaluation_mode`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 9 — NFS & Custom SQL

| Variable | Default | Description |
|---|---|---|
| `nfs_instance_name` / `nfs_instance_base_name` | _(set)_ | Existing NFS instance / base name for an inline one. Of these, `nfs_instance_base_name` has no effect and is not shown in the form. |
| `enable_custom_sql_scripts` / `custom_sql_scripts_bucket` / `custom_sql_scripts_path` / `custom_sql_scripts_use_root` | off | Run SQL from a GCS bucket after provisioning. |

### Group 10 — Load Balancer, CDN & Image Retention

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attach a Cloud Armor HTTPS LB + WAF policy. |
| `application_domains` | `[]` | Custom hostnames; requires `enable_cloud_armor`. |
| `admin_ip_ranges` | `[]` | CIDRs with privileged access. |
| `enable_cdn` | `false` | Cloud CDN on the LB backend. |
| `max_images_to_retain` | `7` | Max container images retained per revision. |
| `delete_untagged_images` | `true` | Purge dangling/untagged images from Artifact Registry. |
| `image_retention_days` | `30` | Age-based image deletion threshold. |

### Group 11 — Storage & Filesystem

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `true` | Shared Filestore volume for workflow data and Redis host discovery. |
| `nfs_mount_path` | `/mnt/nfs` | Mount path inside the container. |
| `create_cloud_storage` | `true` | Provision GCS buckets. |
| `storage_buckets` | `[]` | Additional buckets beyond the auto-provisioned AI data bucket. |
| `gcs_volumes` | `[]` | Additional GCS Fuse mounts. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixed — do not change. n8n requires PostgreSQL. |
| `db_name` | `n8n_db` | PostgreSQL database name. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `n8n_user` | Application user. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` | `false` | Zero-downtime DB password rotation. |
| `rotation_propagation_delay_sec` | `90` | Seconds after rotation to restart instances. |
| `db_host_env_var_name` / `db_name_env_var_name` / `db_user_env_var_name` / `db_port_env_var_name` / `service_url_env_var_name` | `""` | Aliases for connection details injected as additional env vars. |

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Your own setup jobs. They run in addition to `db-init` and `n8n-prepare`; a job with one of those names replaces it. |
| `cron_jobs` | `[]` | Scheduled Cloud Run Jobs for workflow exports or maintenance. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/` — 120s delay | n8n startup probe; allows DB connect + workflow load. |
| `liveness_probe` | HTTP `/` — 30s delay | n8n liveness probe. |
| `startup_probe_config` | TCP — enabled | App_CloudRun-standard startup probe. |
| `health_check_config` | HTTP — enabled | App_CloudRun-standard liveness probe. |
| `uptime_check_config` | disabled — `/` | Cloud Monitoring uptime check; disabled by default — enable it once the endpoint is publicly reachable. |
| `alert_policies` | `[]` | Optional metric alert policies. |

### Group 21 — Redis

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `true` | Pass a Redis address to n8n. Used only in queue mode, which the module does not set up. |
| `redis_host` | `""` | Leave empty to use the NFS server IP; set explicitly for a Memorystore instance. |
| `redis_port` | `6379` | Redis port. |
| `redis_auth` | `""` | Optional Redis auth password (sensitive). |

### Group 22 — AI Components

| Variable | Default | Description |
|---|---|---|
| `enable_ai_components` | `true` | Master toggle. Set `false` to deploy n8n without Qdrant or Ollama. |
| `enable_qdrant` | `true` | Deploy Qdrant as an internal Cloud Run service. |
| `qdrant_version` | `v1.21.0` | Qdrant image tag. Pin to a specific version for production stability. |
| `enable_ollama` | `true` | Deploy Ollama as an internal Cloud Run service. |
| `ollama_version` | `0.40.25` | Ollama image tag. Pin to a specific version for production stability. |
| `ollama_model` | `llama3.2` | Declared default model. Note: this variable is not currently forwarded to the Ollama service — models must be pulled separately at the Ollama API level. |

### Group 23 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter (requires `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | Access level CIDRs / dry-run mode. |
| `organization_id` | `""` | Required when `enable_vpc_sc = true`. |
| `enable_audit_logging` | `false` | Detailed Cloud Audit Logs. |

---

## 5. Outputs

These values are returned on a successful deployment and are the quickest way to locate and
explore the running resources.

| Output | Description |
|---|---|
| `admin_password_secret` | Secret with the generated password of the first owner. |
| `service_name` | Cloud Run service name for n8n. |
| `service_url` | Default `run.app` URL of the n8n service. |
| `service_location` | Region the service runs in. |
| `stage_services` | Stage-specific service URLs (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | External HTTPS LB IP / URL (when Cloud Armor is enabled). |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` / `database_user` | Application database name / user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint (sensitive) / port. |
| `storage_buckets` | Created Cloud Storage buckets (including the AI data bucket). |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Monitoring status, channels, uptime checks. |
| `initialization_jobs` | Names of the setup jobs. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details (repo, trigger, registry). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Connected repo details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `N8N_ENCRYPTION_KEY` (auto-generated) | Back up immediately | Critical | Changing after first run permanently destroys all saved n8n credentials. |
| `application_name` | `n8nai` — set once | Critical | Immutable after first deploy; renaming recreates all GCP resources with data loss. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_type` | `POSTGRES_15` | Critical | n8n requires PostgreSQL; changing to MySQL or NONE breaks startup. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job and blocks startup. |
| `enable_qdrant` | `true` | High | Active RAG workflows fail at runtime with connection errors if Qdrant is removed. |
| `enable_ollama` | `true` | High | Workflows using the local LLM node fail; only disable when using external AI providers exclusively. |
| `redis_host` | `""` (NFS) or explicit | High | When Redis is on but both `redis_host` and NFS are unset, n8n fails to start. |
| `memory_limit` | `4Gi` | High | AI workflows (embedding, vector search, LLM chaining) cause OOM kills below 4 GiB. |
| `ingress_settings` | `all` for public webhooks | High | `internal` or `internal-and-cloud-load-balancing` block external webhook delivery. |
| `max_instance_count` | `1` | High | More copies without queue mode can run the same trigger more than once; the module prevents it. |
| `min_instance_count` | `1` (default) | Medium | `0` stops schedule triggers while n8n is idle and causes cold-start delays (30–60s); webhooks miss the first event during warmup. |
| `enable_nfs` | `true` | High | Without NFS, workflow data is not shared across instances and Redis host discovery fails. |
| `enable_iap` | only with valid OAuth creds | High | Enabling without `iap_authorized_users` / `iap_authorized_groups` blocks all access. IAP also blocks public webhooks. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |
| `execution_environment` | `gen2` | High | `gen1` does not support NFS mounts; Filestore integration requires `gen2`. |

---

For the foundation behaviour referenced throughout — service identity, scaling and concurrency,
ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, backups,
and image mirroring — see **[App_CloudRun](App_CloudRun.md)**. n8n AI-specific application
configuration shared with the GKE variant is described in
**[N8N_AI_Common](N8N_AI_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: N8N_AI on Cloud Run](../labs/N8N_AI_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [N8N AI on GKE Autopilot](N8N_AI_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [N8N AI Common — Shared Application Configuration](N8N_AI_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [LiteLLM on Google Cloud Run](LiteLLM_CloudRun.md), [Langfuse on Google Cloud Run](Langfuse_CloudRun.md) in the **AI Automation Starter** solution.
