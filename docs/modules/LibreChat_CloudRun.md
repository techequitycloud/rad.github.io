---
title: "LibreChat on Google Cloud Run"
description: "Configuration reference for deploying LibreChat on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# LibreChat on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/LibreChat_CloudRun.png" alt="LibreChat on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

LibreChat is an open-source AI chat interface with 20,000+ GitHub stars that replicates and
extends the ChatGPT experience across 20+ LLM providers (OpenAI, Anthropic, Google Gemini,
Mistral, Groq, Ollama, and many more). This module deploys LibreChat on **Cloud Run v2**
on top of the [App_CloudRun](App_CloudRun.md) foundation, which provisions and manages the
shared Google Cloud infrastructure.

This guide focuses on the cloud services LibreChat uses and how to explore and operate them
from the Google Cloud Console and the command line. For the mechanics common to every Cloud Run
application — service identity, ingress and load balancing, scaling and concurrency, CI/CD,
Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the deployment
lifecycle — refer to the [App_CloudRun foundation guide](App_CloudRun.md) rather than repeating
them here.

---

## What LibreChat costs on RAD, and how that compares

**LibreChat on RAD's Cloud Run module costs about US$46 a month in a Google Cloud project you own, plus a one-off 75-credit (US$7.50) module fee.** LibreChat is free and open source, with no database of its own in this module — conversations and settings live on the shared file server — so you pay only for the compute and the LLM providers you connect, billed separately. If you only need it occasionally, a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that US$46 becomes a few dollars a month instead. See **Pause it for free**, below.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 75 credits (US$7.50 at the top-up price) | 67.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$46 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **34 credits a day**, about 1,020 a month (about US$102 at the top-up price) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project
RAD manages, the database, file server and network are shared by every
application in the project, so a second application does not add a second
database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| Cloud Run, 2x vCPU / 2 GiB (warm) | US$26.28 |
| NFS/cache file server (small VM) | US$13.43 |
| Cloud NAT and networking | US$5.00 |
| Cloud Storage (add-ons, backups) | US$1.00 |
| **Total** | **about US$46** |

### How it compares

- **No official hosted LibreChat SaaS exists** — it's a self-hosted ChatGPT-alternative UI by design, so there's no vendor price to compare against.
- **Sized to its 2 vCPU/2 GiB plus a shared file server, a Hetzner CPX22 or DigitalOcean 2 vCPU/4 GB Droplet (about US$24/month)** is cheaper in cash — but you then run the file store, backups and security patches yourself, and the LLM provider calls are billed separately either way.
- RAD's managed credentials (Secret Manager) and backups matter most once multiple people share one LibreChat instance rather than one person running it on a laptop.
- See the [GKE guide](LibreChat_GKE.md) for a deployment that stays available for a whole organisation.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If LibreChat runs in **a project RAD manages for you**, you have a second option that
goes well beyond scaling to zero: **delete the whole project, and restore it within
30 days for close to nothing.** This suits LibreChat you only need occasionally — a
course project, a demo, a short-lived evaluation — far better than running it
continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then
  asks Google to delete the project. Google does not remove the project
  immediately: it keeps it, recoverable, for 30 days. Because billing is already
  unlinked, nothing is charged while it waits. Unlike deleting one module, this does
  not tear down any VM or LibreChat's own compute one by one — the whole
  project, and everything in it, simply stops.
- **Restoring is a check, not a rebuild.** Within 30 days, the
  project's owner can restore it. RAD asks Google to undelete the project and
  reattaches its billing account, then asks you to run **Update** on each
  deployment to confirm everything came back. Because nothing was individually
  destroyed, that Update finds the same resources already there — it is a check,
  not a rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **What this needs.** You must own the project (not a bring-your-own one RAD only
  manages billing for), and you restore it yourself within the 30 days — after
  that, Google deletes it for good. Restoring is admitted like creating a new
  project: your purchased credit balance must still clear the tier's floor (100
  credits for the sandbox tier most study and demo use fits). Google says most
  services are fully working again within 36 hours of a restore.
- **One real gap: the backup bucket does not survive.** LibreChat's nightly backups are
  written to a bucket inside the project, and that bucket keeps deleted objects for only 7
  days (Cloud Storage soft delete, as the module sets it), so do not count on it once you
  delete the project — even though the project itself is recoverable for 30 days. If you've
  customised LibreChat and want to keep that work, copy a backup out (to Google Drive, or a
  bucket outside the project) before you delete, the same as the redeploy workflow below.
  For a default installation with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

This module keeps Cloud Run warm (at least one instance allocated) rather than scaling fully to zero, so some of its cost is already continuous. The option above only applies to a RAD-managed project; **in your
own project, or once the 30-day window has passed, the way to stop paying is to
delete the deployment and deploy it again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included): 75 credits (US$7.50), because RAD
  recreates the project and shared services before LibreChat. Deleting saves money
  only once LibreChat would otherwise sit unused for about six days
  or more in your own project (about US$1.52 a day), or about two days or more in
  a RAD-managed one (34 credits a day).
- **Delete everything LibreChat uses.** Most of the running cost is usually the shared file/cache VM. It stops only when nothing else in the project uses it, so deleting LibreChat while something else shares the project saves only LibreChat's own compute part.
- **Keep your data first.** Nightly backups go to a bucket inside the deployment
  and are deleted with it, so copy the latest backup out before deleting if you
  want to keep it.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a LibreChat session for a class. Each
  participant gets LibreChat in their own Google Cloud project for 15 minutes to 24
  hours, within an allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place
  up front, or each participant pays for their own. Everything is deleted when the
  session ends, and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs LibreChat for a client
  from a ring-fenced wallet it funds, and settles with the client directly. If the
  wallet runs low, billing pauses and the data is kept, so nobody receives an
  unexpected charge. At the end of the engagement the partner hands the project
  over, and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES
and ZAR, by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog
API; RAD fees and the 21-credit daily estimate from
[radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore
projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for
the 30-day recovery window and what it says about Cloud Storage objects without soft
delete. Prices change; check each source before relying on a figure.

## 1. Overview

LibreChat runs as a Node.js container on Cloud Run v2. The deployment wires together a focused
set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Node.js service, 2 vCPU / 2 GiB by default, request-based autoscaling |
| Database | MongoDB (in-pod `mongo:7` sidecar by default) | Cloud SQL is not used; a MongoDB of your own is possible; Firestore is not |
| Uploaded files | Shared disk (NFS) | In the folder `librechat-files`; the `uploads` bucket is created but not used by LibreChat |
| Secrets | Secret Manager | JWT keys, credential encryption keys, and MongoDB URI auto-generated |
| Cache & sessions | Redis (optional) | Required for multi-instance deployments to maintain session consistency |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL, optional external HTTPS load balancer + custom domain |

**Sensible defaults worth knowing up front:**

- **No Cloud SQL.** LibreChat uses MongoDB. By default `mongodb_uri` points at an **in-pod
  `mongo:7` sidecar** (`mongodb://127.0.0.1:27017/LibreChat`), added as an `additional_containers`
  entry in the same Cloud Run service, with its data directory on the shared NFS volume
  (`/data/db`). LibreChat does **not** work with Firestore, whose MongoDB interface does not answer
  commands that LibreChat sends when it starts. An empty `mongodb_uri` means Firestore, so the module
  refuses it before it creates anything.
- **The MongoDB sidecar makes the service a singleton.** Because its data lives on NFS at a
  single path, `min_instance_count = max_instance_count = 1` by default. Point at an external
  MongoDB (Atlas or self-hosted) to scale beyond one instance.
- **A Firestore database from an earlier version is never deleted.** Before this option was closed, the
  module created one when `mongodb_uri` was empty. Removing the site leaves it in the project: delete it
  yourself if it is there and empty.
- **JWT and credential secrets are auto-generated** on first deploy and stored in Secret Manager.
  Rotating `CREDS_KEY` or `CREDS_IV` after users have saved AI provider credentials renders all
  stored credentials undecryptable.
- **Scale-to-zero is disabled by default** (`min_instance_count = 1`). LibreChat cold starts
  can take 15–30 seconds due to MongoDB connection and asset loading.
- **Redis is disabled by default.** Enable it for any deployment with more than one instance —
  without Redis, session state is isolated per instance and users lose sessions on scale events.
- **Timeout defaults to 600 seconds.** Long-running AI responses over SSE streaming require a
  generous timeout.
- **`max_instance_count` defaults to `1`** in the Cloud Run variant. The default deployment
  embeds a MongoDB sidecar whose data directory lives on a single shared NFS volume; multiple
  instances writing to the same data directory can cause corruption. When pointing at an external
  MongoDB, increase this limit freely.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names are reported in
the deployment [Outputs](#5-outputs).

### A. Cloud Run — the LibreChat service

LibreChat runs as a Cloud Run v2 service that autoscales by request load between the minimum
and maximum instance counts. Each deployment creates an immutable revision; traffic can be split
across revisions for safe rollouts.

- **Console:** Cloud Run → select the service for revisions, traffic, logs, and metrics.
- **CLI:**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

See [App_CloudRun](App_CloudRun.md) for scaling, concurrency, execution environment,
and traffic splitting.

### B. MongoDB — the LibreChat database

LibreChat stores all chat history, user accounts, and configuration in MongoDB. By default an
official `mongo:7` container runs as an **in-pod sidecar** in the same Cloud Run service
(`additional_containers`), reachable by the main container at `127.0.0.1:27017`, with its data
directory (`/data/db`) on the shared NFS volume. Alternatively, point `mongodb_uri` at MongoDB Atlas or any self-hosted MongoDB instance accessible
from the VPC.

- **Console:** Cloud Run → the service's revision detail shows the `mongo` sidecar container.
- **CLI:**
  ```bash
  # Inspect the sidecar and its NFS-backed data directory:
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION" --format=json | jq '.spec.template.spec.containers'
  ```

Retrieve the MongoDB URI from Secret Manager to verify connectivity:

```bash
gcloud secrets list --project "$PROJECT" --filter="name~mongo-uri"
gcloud secrets versions access latest --secret=<mongo-uri-secret> --project "$PROJECT"
```

### C. Uploaded files

Pictures and documents that users upload are kept on the shared disk, in the folder
`librechat-files` (`enable_nfs = true`, the default). They survive restarts and updates. With
`enable_nfs = false` they stay inside the container and are lost at its next restart.

Files uploaded before this version were kept inside the container only. The first update removes
them, as every restart did before; the chats stay. On Cloud Run there is no way to save them.

The module also creates a Cloud Storage bucket with the suffix `uploads`. LibreChat does not use it.

### D. Secret Manager — auto-generated application secrets

LibreChat requires several cryptographic secrets that are generated automatically on first deploy
and never exposed in plain text.

| Secret suffix | Environment variable | Purpose |
|---|---|---|
| `creds-key` | `CREDS_KEY` | 32-byte hex AES-GCM key for saved provider credentials |
| `creds-iv` | `CREDS_IV` | 16-byte hex AES-GCM IV — paired with `CREDS_KEY` |
| `jwt-secret` | `JWT_SECRET` | Signs user access tokens |
| `jwt-refresh-secret` | `JWT_REFRESH_SECRET` | Signs long-lived refresh tokens |
| `mongo-uri` | `MONGO_URI` | MongoDB connection string |

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md) for injection and rotation details.

### E. Redis cache (optional)

Redis backs LibreChat's session management and real-time message queuing. It is required when
more than one instance is running — without it, each instance has isolated in-memory session
state and users lose sessions on scale events.

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### F. Networking & ingress

The service is reachable at its `run.app` URL by default. An external HTTPS load balancer with a
custom domain, Cloud CDN, and Cloud Armor can be layered on; ingress settings and VPC egress
control connectivity.

- **Console:** Cloud Run (service URL); Network services → Load balancing.
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging & Monitoring

Container logs flow to Cloud Logging; Cloud Run metrics flow to Cloud Monitoring, with optional
uptime checks and alert policies.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. LibreChat Application Behaviour

- **No database migration job.** LibreChat auto-migrates its MongoDB schema on first startup;
  no separate initialization job is needed.
- **In-pod MongoDB sidecar by default.** `mongodb_uri` defaults to
  `mongodb://127.0.0.1:27017/LibreChat`, pointing at an official `mongo:7` container added as an
  `additional_containers` entry in the same Cloud Run service; its data directory lives on the
  shared NFS volume, which is why the service defaults to a `min = max = 1` singleton.
- **No Firestore.** An empty `mongodb_uri` is refused with a message: LibreChat does not start on Firestore.
- **AI provider API keys.** LibreChat connects to AI provider APIs (OpenAI, Anthropic, etc.) at
  request time. Inject provider keys via `secret_environment_variables`, which references
  pre-existing Secret Manager secrets. Do not pass keys as plain `environment_variables` — they
  would appear in Cloud Run revision metadata and GCP audit logs.
- **Health path.** Both the startup and liveness probes target `/` (LibreChat's root), which
  returns HTTP 200 once the application is fully initialised and connected to MongoDB. The
  startup probe has a generous failure threshold to allow MongoDB connection establishment on
  first boot.
- **SSE and WebSocket continuity.** LibreChat uses Server-Sent Events (SSE) for streaming AI
  responses. Ensure `timeout_seconds` is set high enough (600 s default) to avoid truncating
  long AI responses mid-stream.
- **The administrator is created before the site is public.** On a site without any account, the
  start script creates `admin_email` (default `admin@example.com`) as administrator, with the
  generated password from the Secret Manager secret ending in `-admin-password`. LibreChat changes a
  password only through an e-mail, so without SMTP settings protect access to that secret. If the
  accounts cannot be read, nothing is changed and the site does not start.
- **Registration is closed on a new site.** An existing site keeps its setting: set
  `registration = "closed"` there, and check its accounts for strangers, administrators first. To let
  people register, set `registration = "open"`. `allow_registration = false` always closes it.
- **Automatically injected environment variables.** The following are always set by the module
  and do not need to be provided manually:

  | Variable | Value | Purpose |
  |---|---|---|
  | `HOST` | `0.0.0.0` | Bind on all interfaces inside the container |
  | `NODE_ENV` | `production` | Production optimisations |
  | `TRUST_PROXY` | `1` | Express reads `X-Forwarded-For` correctly behind Cloud Run ingress |
  | `APP_TITLE` | `var.app_title` | UI header title |
  | `DOMAIN_CLIENT` / `DOMAIN_SERVER` | service URL | OAuth redirect URIs and email links |
  | `ALLOW_REGISTRATION` | `var.allow_registration` | Self-registration flag |

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings specific
to or notable for LibreChat are listed; every other input is inherited from
[App_CloudRun](App_CloudRun.md) with its standard behaviour.

### Group 1 — Project & Identity

| Variable | Default | Description |
|---|---|---|
| `project_id` | _(required)_ | Target Google Cloud project. |
| `region` | `us-central1` | Region for the service and regional resources. |
| `firestore_mongodb_host` | `""` | Not used: LibreChat does not work with Firestore. |

### Group 2 — Deployment Environment

| Variable | Default | Description |
|---|---|---|
| `tenant_id` | `demo` | Short suffix that makes resource names unique per environment. |
| `support_users` | `[]` | Emails granted project access and monitoring alerts. |
| `resource_labels` | `{}` | Labels applied to all resources. |

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `librechat` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `LibreChat AI Chat` | Friendly name shown in the Console. |
| `application_description` | _(set)_ | Service description. |
| `application_version` | `latest` | LibreChat image version tag — **pin to a specific release in production**. |
| `mongodb_uri` | `mongodb://127.0.0.1:27017/LibreChat` | MongoDB connection URI (sensitive). Defaults to the in-pod `mongo:7` sidecar. Must not be empty. Enter the full address to use a MongoDB of your own. |
| `app_title` | `LibreChat` | Title shown in the LibreChat UI header and browser tab. |
| `registration` | `auto` | `auto`: closed on a new site, unchanged on an existing one; `closed`; `open`. |
| `admin_email` | `admin@example.com` | First administrator. Used only once, on a site without any account. |
| `allow_registration` | `true` | `false` closes the registration whatever `registration` says. |
| `allow_social_login` | `false` | Enable OAuth social login providers. Requires OAuth app configuration in `librechat.yaml`. |
| `allow_social_registration` | `null` | Allow account creation via social login. Defaults to the value of `allow_social_login`. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_image_source` | `custom` | `custom` (default) adds the start script that creates the administrator of a new site. With `prebuilt` the first visitor who registers becomes administrator. |
| `container_image` | `ghcr.io/danny-avila/librechat` | Container image URI. |
| `container_resources` | `{ cpu_limit = "2000m", memory_limit = "2Gi" }` | CPU and memory per instance; 2 vCPU / 2 GiB minimum. |
| `container_port` | `3080` | LibreChat's native HTTP port. |
| `execution_environment` | `gen2` | Gen2 required for NFS mounts and GCS Fuse. |
| `timeout_seconds` | `600` | Max request duration; increase for slow LLM backends or long AI responses. |
| `min_instance_count` | `1` | Minimum instances. Keep ≥ 1 to avoid cold starts and dropped SSE streams. |
| `max_instance_count` | `1` | Maximum instances. **Keep at `1` when using the embedded MongoDB sidecar.** |
| `enable_cloudsql_volume` | `false` | **Must remain `false`.** LibreChat does not use Cloud SQL. |
| `enable_image_mirroring` | `true` | Mirror GHCR image to Artifact Registry — avoids rate limits. |
| `traffic_split` | `[]` | Canary / blue-green traffic allocation across revisions. |

### Group 5 — Access & Ingress Control

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | `all` — public internet; `internal` — VPC only; `internal-and-cloud-load-balancing` — via HTTPS LB. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | How outbound traffic is routed through the VPC connector. |
| `enable_iap` | `false` | Require Google sign-in via Identity-Aware Proxy. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access through IAP. |

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. Core LibreChat vars are set automatically. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. **Use this for AI provider API keys.** |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency. |

### Group 7 — Backup & Restore

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated NFS backup cron (UTC). The job `SERVICE-files-export` runs while the application runs and does not touch the running MongoDB. With the built-in MongoDB the archive holds a **dump** (`helper_files/mongodb/dump.archive.gz`) and the files LibreChat keeps on the shared disk; the live database files are left out. See "The built-in MongoDB in a backup" below and [App_CloudRun](App_CloudRun.md). |
| `backup_retention_days` | `7` | Retention; raise for production/compliance. |

**The built-in MongoDB in a backup.** The MongoDB runs inside the site, where a job cannot reach it, and on Cloud Run it
has no processor time between requests, so it cannot make dumps on a timer either. The backup job therefore has a second
container with the same MongoDB image as the site. It copies the database files from the shared disk, which it has mounted
read-only, starts a MongoDB of its own on the copy (which repairs the copy from its journal, as after a power cut), runs
`validate` on every collection and dumps from that with `mongodump`. A copy that cannot be opened, or that has a collection
that is not valid, is taken again; after three tries the backup fails and no archive is stored. What the backup holds is
what the site had accepted when the job started; what is written while the job runs may or may not be in it.

- **Size limit: 1 GB of database files.** The copy lies in the memory of the job's second container, beside the MongoDB that
  checks it and the dump; that container has 4 GiB for it. A new site has about 300 MB of database files, most of it
  MongoDB's own journal. When the files are larger than 1 GB the backup fails and says so: at that size use a MongoDB of
  its own (`mongodb_uri`), which has its own backups.
- **Restore** follows the steps for a site without a SQL database in [App_CloudRun](App_CloudRun.md): a new site, the
  archive copied into its backups bucket, `enable_backup_import = true`. The restore job puts the files back, then its
  second container starts a MongoDB on the new site's empty folder, loads the dump, compares the number of documents with
  the backup and stops, all before the application starts. The accounts are in the database, so the **old** site's
  passwords apply.
- **API keys that users saved in LibreChat need the keys of the old site.** They are encrypted with `CREDS_KEY` /
  `CREDS_IV`, which each site generates for itself and which are not in a backup. A restore into a site with other
  keys stops before it changes anything and says so; give the new site the old keys at its first deployment
  (`restore_data_keys`, see "Keys after a restore" below). Restored without them, the saved keys cannot be read and
  must be entered again.
- An archive made before this (it holds the live database files and no dump) is still restored as files; the job says so.
- With an external MongoDB (`mongodb_uri` set) the job has no second container: that database is not in the backup.

### Group 8 — CI/CD & Binary Authorization

Standard App_CloudRun Cloud Build / Cloud Deploy integration — see
[App_CloudRun](App_CloudRun.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Do not switch `enable_cloud_deploy` on for a site with data yet: in many applications the stages work on the data of the main site.

### Group 9 — NFS Instance

| Variable | Default | Description |
|---|---|---|
| `nfs_instance_name` / `nfs_instance_base_name` | _(set)_ | Existing NFS instance / base name for an inline one. Of these, `nfs_instance_base_name` has no effect and is not shown in the form. |

### Group 10 — Domain, CDN, Cloud Armor & Image Retention

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provision Global HTTPS LB + Cloud Armor WAF. |
| `admin_ip_ranges` | `[]` | CIDRs exempted from WAF rules. |
| `application_domains` | `[]` | Custom hostnames for the external load balancer. |
| `enable_cdn` | `false` | Enable Cloud CDN on the LB backend. Requires `enable_cloud_armor = true`. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(set)_ | Artifact Registry cleanup policy. |

### Group 11 — Storage & Filesystem

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provision additional GCS buckets. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Extra buckets. LibreChat does not use them by itself. |
| `enable_nfs` | `true` | Shared Filestore volume; **required by the embedded MongoDB sidecar** (stores `/data/db`). Disable only when using an external MongoDB. |
| `nfs_mount_path` | `/mnt/nfs` | Mount path inside the container. |
| `gcs_volumes` | `[]` | GCS buckets to mount via GCS Fuse. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

On Cloud Run, do not add or remove an own bucket (`gcs_volumes`) while the site is in use: the old and the new version can then write to the data at the same time and damage it. Until a later release, make this choice when the site is first installed.

### Group 12 — Database / MongoDB

| Variable | Default | Description |
|---|---|---|
| `database_type` | `NONE` | **Fixed — do not change.** LibreChat does not use Cloud SQL. |
| `firestore_mongodb_database` | `LibreChat` | Not used: LibreChat does not work with Firestore. |
| `firestore_mongodb_username` | `""` | Not used: LibreChat does not work with Firestore. |
| `firestore_mongodb_password` | `""` | Not used: LibreChat does not work with Firestore. |

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty — LibreChat auto-migrates MongoDB on startup. Add custom setup tasks if needed. |
| `cron_jobs` | `[]` | Recurring jobs triggered by Cloud Scheduler (data cleanup, cache warming, etc.). |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` / `startup_probe_config` | `{ path="/", initial_delay_seconds=30, failure_threshold=10 }` | HTTP probe allowing time for MongoDB connection and asset load. |
| `liveness_probe` / `health_check_config` | `{ path="/", initial_delay_seconds=60, failure_threshold=3 }` | Liveness probe targeting LibreChat's root path. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Cloud Monitoring uptime check; disabled by default. |
| `alert_policies` | `[]` | Metric alert policies. |

### Group 21 — Redis

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | Enable Redis for session management. **Required for multi-instance deployments.** |
| `redis_host` | `""` | Redis endpoint. Required when `enable_redis = true`. |
| `redis_port` | `6379` | Redis port. |
| `redis_auth` | `""` | Optional Redis auth password (sensitive). |

### Group 22 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter (requires `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | Access level CIDRs / dry-run mode. |
| `enable_audit_logging` | `false` | Detailed Cloud Audit Logs. |

**Keys after a restore.** Part of what this application keeps is stored under keys that this module generates and keeps in secrets of the site (the output `data_key_secrets` names them) — `CREDS_KEY`: the API keys that users saved in LibreChat; `CREDS_IV`: the API keys that users saved in LibreChat (used together with CREDS_KEY). They are not in a backup. Each backup notes a fingerprint of each, and a restore into a site with other keys stops before it changes anything and says how to go on. Keep the values where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give them to the site you restore into at its first deployment: `restore_data_keys = { CREDS_KEY = "...", CREDS_IV = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_CloudRun guide, "Keys after a restore".

---

## 5. Outputs

Returned on a successful deployment — the quickest way to locate and explore the running
resources.

| Output | Description |
|---|---|
| `service_name` | Cloud Run service name. |
| `service_url` | Default `run.app` URL of the service. |
| `service_location` | Region the service runs in. |
| `stage_services` | Stage-specific service URLs (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | External HTTPS load balancer IP / URL (when enabled). |
| `storage_buckets` | Created Cloud Storage buckets (includes the uploads bucket). |
| `network_name` / `network_exists` / `regions` | VPC network, presence, regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Monitoring status, channels, uptime checks. |
| `initialization_jobs` | Names of any setup jobs that were run. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | CI/CD status and details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |
| `admin_password_secret` | Secret Manager secret with the generated first password of the administrator (sign in with admin_email, default admin@example.com). |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `CREDS_KEY` / `CREDS_IV` (auto-generated) | set once | Critical | AES-GCM keys for saved AI provider credentials. Rotating after users have saved keys destroys all stored credentials — every user must re-enter their API keys. |
| `mongodb_uri` | leave default (sidecar) or set explicitly | Critical | LibreChat requires MongoDB. The default in-pod `mongo:7` sidecar needs NFS enabled for its data directory; an empty `mongodb_uri` is refused; a wrong address stops the container at startup, and the site serves no traffic. |
| `enable_cloudsql_volume` | `false` | Critical | Must remain `false`. Enabling injects an unnecessary Cloud SQL Auth Proxy sidecar. |
| `database_type` | `NONE` | Critical | Setting to a SQL engine provisions an unused Cloud SQL instance at extra cost. |
| `secret_environment_variables` (AI keys) | use secrets | Critical | AI provider keys passed as plain `environment_variables` are visible in Cloud Run revision metadata and GCP audit logs. Always use Secret Manager references. |
| `registration` | `closed` on an existing site | High | On an existing site it stays open until you close it: anyone with the URL can create an account. |
| `enable_redis` | `true` for multi-instance | High | Without Redis, each instance has isolated in-memory session state; users lose sessions on scale events. |
| `redis_host` | explicit endpoint | High | Required when `enable_redis = true`. If empty, LibreChat cannot connect to Redis. |
| `max_instance_count` | `1` with embedded MongoDB | High | Multiple instances writing to the same NFS-backed MongoDB data directory can corrupt the database. Increase only when using an external MongoDB. |
| `enable_nfs` | `true` with embedded MongoDB | High | The embedded MongoDB sidecar stores its data dir (`/data/db`) on NFS. Disabling NFS removes durable storage and MongoDB data is lost on restart. |
| `timeout_seconds` | `600` | High | SSE streaming for long AI responses can exceed several minutes. Insufficient timeout truncates responses mid-stream. |
| `min_instance_count` | `1` | High | Scale-to-zero drops all in-flight SSE streams and causes cold-start latency on wakeup. |
| `JWT_SECRET` (auto-generated) | set once | High | Rotating invalidates all active sessions simultaneously. Plan rotation during a maintenance window. |
| `application_version` | pinned release | Medium | `latest` can introduce breaking MongoDB schema changes or API incompatibilities on unplanned upgrades. |
| `enable_iap` / `enable_cloud_armor` | enable for production | Medium | LibreChat is otherwise directly reachable from the public internet with only application-level login protecting it. |
| `execution_environment` | `gen2` | High | NFS mounts are not supported in gen1. Always use gen2 for NFS-enabled deployments. |

---

For the foundation behaviour referenced throughout — service identity, scaling and concurrency,
ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, backups,
and image mirroring — see **[App_CloudRun](App_CloudRun.md)**. LibreChat-specific application
configuration shared with the GKE variant is described in
**[LibreChat_Common](LibreChat_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: LibreChat on Cloud Run](../labs/LibreChat_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [LibreChat on GKE Autopilot](LibreChat_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [LibreChat Common — Shared Application Configuration](LibreChat_Common.md) — the configuration shared by both deployment targets.
