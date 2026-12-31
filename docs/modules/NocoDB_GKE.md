---
title: "NocoDB on GKE Autopilot"
description: "Configuration reference for deploying NocoDB on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# NocoDB on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/NocoDB_GKE.png" alt="NocoDB on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

NocoDB is an open-source Airtable alternative that transforms any database into a
smart spreadsheet with a no-code interface, REST and GraphQL APIs, and built-in
automations. This module deploys NocoDB on **GKE Autopilot** on top of the
[App_GKE](App_GKE.md) foundation, which provisions and manages the shared Google
Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services NocoDB uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics that are
common to every GKE application — Workload Identity, ingress, autoscaling, CI/CD,
Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the
deployment lifecycle — refer to the [App_GKE foundation guide](App_GKE.md) rather
than repeating them here.

---

## What NocoDB costs on RAD, and how that compares

**NocoDB on RAD's GKE Autopilot module costs about US$93–166 a month, with the module fee charged once in RAD credits.** GKE Autopilot suits NocoDB that must stay up, scale across pods or run beside other Kubernetes workloads; for the lowest cost, the [Cloud Run module](NocoDB_CloudRun.md) runs the same NocoDB for about US$69 a month. If you only need it occasionally — a demo, a seasonal project, something you're evaluating — a RAD-managed project can be deleted and restored within 30 days at no extra charge instead of paying for it to sit idle. See **Pause it for free**, below. Figures are as at 8 October 2026; sources are listed at the end of this section.

### What you pay on RAD

RAD deploys **NocoDB**, which is open source, so there is no licence fee per user. You pay for
three things:

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 110 credits (US$11 at the top-up price) | 99 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$93 a month** for the default configuration (table below) — more if this isn't your only Autopilot cluster | Metered hourly in credits; RAD publishes **115 credits a day**, about 3,450 a month (about US$345 at the top-up price; estimated from Google list prices, and including the cluster fee) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

**Why the two columns differ.** The RAD-managed figure includes the GKE cluster's management fee (about US$73 a month) and the project's shared foundation. In your own project, Google's free tier covers the management fee of one cluster per billing account, which the own-project figure assumes. It is estimated from Google's list prices, because there is not yet enough RAD-managed GKE history to measure it, so the deploy confirmation does not quote it. A second GKE application in the same RAD-managed project shares the cluster and adds only its own pods.

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second set of them.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 1x vCPU / 1 GiB | US$36.08 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **about US$93** (about US$166 if this isn't your only Autopilot cluster) |

### How it compares

| Option | Price | Who runs it |
|---|---|---|
| Airtable, Team plan | $20/user/month, billed annually | Airtable. Per-seat; what NocoDB is built to replace |
| Airtable, Business plan | $45/user/month, billed annually | Airtable |
| NocoDB Cloud, Plus | about $12-15/month, unlimited seats | NocoDB Labs' own hosted plan for the same open-source project |
| NocoDB Cloud, Business | about $24-30/month, unlimited seats | NocoDB Labs |
| **RAD, Cloud Run, your own project** | **About US$69**, plus US$8 once per deployment | RAD's automation, in your project |
| **RAD, Cloud Run, a RAD-managed project** | **About 780 credits (US$62–78)** | RAD |
| RAD, GKE Autopilot | See the [GKE guide](NocoDB_GKE.md) | RAD |

**Airtable charges per seat; RAD's cost is the infrastructure, which does not grow with headcount.** A five-person team on Airtable's Team plan pays $100/month before any automation add-ons; the same team on RAD's own project pays a flat running cost regardless of how many people have logins. NocoDB Cloud's own unlimited-seat pricing is the closer like-for-like, since it is the same open-source project hosted by its maintainer — RAD's own-project figure sits below its Plus plan and its RAD-managed figure sits close to its Business plan, for infrastructure you can also inspect and move off at any time.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If NocoDB runs in **a project RAD manages for you**, you have a second option that goes well
beyond scaling to zero: **delete the whole project, and restore it within 30 days for close to
nothing.** This suits NocoDB you only need occasionally — a demo, an evaluation, a seasonal
project — far better than running it continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then asks Google to
  delete the project. Google does not remove the project immediately: it keeps it, recoverable,
  for 30 days. Because billing is already unlinked, nothing is charged while it waits. Unlike
  deleting one module, this does not tear down the database, the cluster or the compute resource
  one by one — the whole project, and everything in it, simply stops.
- **Restoring is a check, not a rebuild.** Within 30 days, the project's owner can restore
  it. RAD asks Google to undelete the project and reattaches its billing account, then asks you to
  run **Update** on each deployment to confirm everything came back. Because nothing was
  individually destroyed, that Update finds the same resources already there — it is a check, not a
  rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **So a month of occasional use can cost a few dollars, not the US$345 a month of keeping it running.** Deploy NocoDB, use
  it for a while, delete the project. Restore it next time you want it, confirm with Update, and
  delete it again when you're done. You pay only for the module fee once and whatever
  time NocoDB was actually live.
- **What this needs.** You must own the project (not a bring-your-own one RAD only manages billing
  for), and you restore it yourself within the 30 days — after that, Google deletes it for good.
  Restoring is admitted like creating a new project: your purchased credit balance must still clear
  the tier's floor (100 credits for the sandbox tier most study and demo use fits). Google says most
  services are fully working again within 36 hours of a restore.
- **One real gap: nightly backups don't survive.** Backups are written to a bucket inside the
  project, and that bucket keeps deleted objects for only 7 days (Cloud Storage soft delete, as the
  module sets it), so do not count on it once you delete the project — even though the project
  itself is recoverable for 30 days. If you've customised NocoDB and want to keep that work, copy a
  backup out (to Google Drive, or a bucket outside the project) before you delete. For a default
  installation with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

The option above only applies to a RAD-managed project; **in your own project, or once the 30-day
window has passed, the way to stop paying is to delete the deployment and deploy it again when you
need it.**

- **What a redeploy costs.** The module fee again (builds are included): 110 credits (US$11.00) in your own project, or 99
  credits in a RAD-managed one. Deleting saves money once NocoDB would otherwise sit unused for
  about 4 days or more in your own project (about US$3.10 a
  day), or about 1 day or more in a RAD-managed one (115 credits a
  day).
- **Most of the running cost is usually the database and any shared file/cache VM.** They stop only
  when nothing else in the project uses them, so deleting NocoDB while something else shares the
  project saves only this app's own compute part.
- **Keep your data first.** Nightly backups go to a bucket inside the deployment and are deleted
  with it, so copy the latest backup out before deleting if you want to keep it. Attachments are
  in the `uploads` bucket, which is also deleted with the deployment and is not in the nightly
  backup; copy them out too.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant gets
  NocoDB in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the
  trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own.
  Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs NocoDB for a client from a
  ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low, billing
  pauses and the data is kept, so nobody receives an unexpected charge. At the end the partner hands
  the project over and the deployments become the client's own.
- Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR, by
  card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the 30-day recovery window and what it says about Cloud Storage objects without soft delete; RAD fees and the daily-credit estimates from [radmodules.dev/pricing](https://radmodules.dev/pricing); [NocoDB pricing](https://nocodb.com/pricing); [Airtable pricing](https://airtable.com/pricing). Prices change; check each source before relying on a figure.

## 1. Overview

NocoDB runs as a Node.js workload. The deployment wires together a focused set of
Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Node.js pods, 1 vCPU / 1 GiB by default, horizontally autoscaled |
| Database | Cloud SQL for PostgreSQL 15 | Default engine; MySQL 8.0 also supported via `database_type` |
| Object storage | Cloud Storage | The `uploads` bucket is mounted at `/usr/app/data` and holds attachments (see below) |
| Cache (optional) | Redis | Disabled by default; required when running multiple replicas |
| Secrets | Secret Manager | Auto-generated JWT secret (`NC_AUTH_JWT_SECRET`), first administrator password, and database password |
| Ingress | Cloud Load Balancing | External LoadBalancer, optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is the default.** MySQL 8.0 is also supported; set `database_type`
  before first deploy.
- **NocoDB connects via private IP TCP, not the Auth Proxy socket.** The Cloud SQL
  Auth Proxy sidecar is enabled by default in the GKE variant (`enable_cloudsql_volume
  = true`), but NocoDB's internal URL constructor requires a TCP host — the private IP
  is used, not the Unix socket path.
- **NFS is disabled by default.** NocoDB has no shared-filesystem dependency.
  Attachments are kept in the `uploads` bucket, which the module mounts at
  `/usr/app/data` (see §2C).
- **Redis is disabled by default.** A single replica runs without Redis; enable it
  before scaling beyond one pod.
- **The JWT secret is generated automatically** and stored in Secret Manager. Do not
  rotate it after the first deploy — all existing sessions and API tokens would be
  immediately invalidated.
- **Generated administrator password.** NocoDB creates the account at its start, before the
  site is public. The `admin_password_secret` output names the Secret Manager secret that
  holds the password of `admin@example.com`.
- **NocoDB handles its own database migrations on first start.** No external init job
  is required, though a `db-init` job is still provided to create the database and user.
- **Health probes target `/api/v1/health`**, the dedicated health endpoint NocoDB
  exposes.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the NocoDB workload

NocoDB pods are scheduled on Autopilot, which bills for the CPU/memory the pods
actually request. Horizontal Pod Autoscaling sizes the deployment between the
minimum and maximum replica counts.

- **Console:** Kubernetes Engine → Workloads → select the NocoDB workload to see
  pods, revisions, and events. Kubernetes Engine → Services & Ingress shows the
  external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload
type (Deployment vs StatefulSet) are managed.

### B. Cloud SQL for PostgreSQL 15

NocoDB stores all application data (tables, views, automations, row data) in a
managed Cloud SQL for PostgreSQL 15 instance. Pods reach it over a private IP TCP
connection. On first deploy an initialization Job creates the application database
and user; NocoDB then runs its own schema migrations on startup.

- **Console:** SQL → select the instance for connections, backups, flags, and
  metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database name, user, and the Secret Manager secret holding the
password are all surfaced in the [Outputs](#5-outputs). For the connection model,
automated backups, and password rotation, see
[App_GKE](App_GKE.md).

### C. Cloud Storage — attachments are kept in the uploads bucket

`NocoDB_Common` declares a bucket named `gcs-<application_name><prefix>-uploads`
(`<prefix>` is the tenant ID followed by an 8-character hash) and mounts it at
`/usr/app/data` with GCS Fuse. NocoDB writes uploaded files under that path, so
attachments are kept in the bucket and are still there after a pod restart or a new rollout.
The `storage_buckets` variable provisions a second bucket (default `name_suffix =
"data"`); NocoDB does not use it.

- **What was tested.** On a GKE deployment on 25 December 2026, an attached file
  was still there, identical, after a restart and a second apply. That files are
  lost without the mount is NocoDB's documented default; we did not test it.
- **Existing deployments: download your attachments before you update.** Files
  uploaded before this change are inside the pod. The update replaces the
  pod and they are lost. Nothing copies them into the bucket. Download them
  from NocoDB first and attach them again afterwards.
- **Your own `gcs_volumes` are added to this mount.** One extra volume does not
  remove it.
- **The mount is left out only when something else sits at `/usr/app/data`:** one
  of your `gcs_volumes` entries with that `mount_path`, or
  the shared disk (`enable_nfs` with `nfs_mount_path = "/usr/app/data"`) or a
  persistent disk (`stateful_pvc_enabled` with `stateful_pvc_mount_path =
  "/usr/app/data"`).
  Attachments are then on that mount instead. Nothing copies files already in the
  bucket. This rule was checked in a plan, not on a running site.
- **With `create_cloud_storage = false`** the module creates no bucket but still
  mounts `gcs-<application_name><prefix>-uploads`. Create a bucket with that name
  first, or the site does not start (from the code, not tested).
- **Links to attachments are temporary.** NocoDB signs them, so a saved link stops
  working. Open the record again to get a new one.
- **More than one instance.** All instances mount the same bucket, so they see the
  same files. This was not tested.
- **`GCS_BUCKET_NAME` is not used.** It is injected with the name of the `uploads`
  bucket, but the entrypoint script never reads it (nor the GKE-only
  `GCS_BASE_URL`). NocoDB reaches the bucket through the mount, not through the Cloud Storage API.

To look at the buckets:

- **Console:** Cloud Storage → Buckets → select the provisioned bucket.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<bucket-name>/      # bucket name is in the Outputs
  ```

See [App_GKE](App_GKE.md) for CMEK and additional bucket options.

### D. Redis cache (optional)

Redis backs NocoDB's caching layer and, in multi-replica deployments, keeps cache
state consistent across pods. Redis is disabled by default; a `redis_host` must be
supplied when it is enabled.

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager

The NocoDB JWT secret (`NC_AUTH_JWT_SECRET`) and the database password are stored as
Secret Manager secrets and injected into pods at runtime; plaintext never appears
in configuration.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

The database password secret name is in the [Outputs](#5-outputs). See
[App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### F. Networking & ingress

By default the workload is exposed through an external Cloud Load Balancing IP. A
custom domain with a Google-managed certificate can be enabled, and a static IP can
be reserved so the address survives redeploys.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and
static IP details.

### G. Cloud Logging & Monitoring

Pod stdout/stderr flow to Cloud Logging; GKE and Cloud SQL metrics flow to Cloud
Monitoring. Optional uptime checks against `/api/v1/health` and alert policies are
available.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. NocoDB Application Behaviour

- **First-deploy database setup.** An initialization Job (`db-init`) creates the
  NocoDB database and user before the application starts. It is idempotent and safe
  to re-run.
- **Self-managed migrations.** NocoDB runs its own database schema migrations on
  first startup — there is no need to configure external migration jobs.
- **JWT secret.** `NC_AUTH_JWT_SECRET` is generated automatically and stored in
  Secret Manager. Do not rotate it after the first deploy; all existing sessions and
  API tokens are immediately invalidated if the secret changes.
- **First administrator.** Sign in as `admin@example.com` with the password read by
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  NocoDB creates the account at its start, before the site is public. A site that already
  has users is not changed: on an existing site, check the user list for accounts you do not
  know.
  Visitors can still create ordinary accounts.
- **Attachments are kept in the `uploads` bucket.** The module mounts it at
  `/usr/app/data`. Files uploaded before this mount existed are inside the
  pod and are lost when an update replaces it — download them first (see §2C).
  The injected `GCS_BUCKET_NAME` env var is not read by the entrypoint script.
- **NC_DB_* environment variables.** The custom Dockerfile in `NocoDB_Common` maps
  the standard `DB_*` connection variables (injected by the foundation) to the
  `NC_DB_*` names NocoDB expects. When `container_image_source = "prebuilt"` the
  mapping is not applied — configure `NC_DB_*` variables manually via
  `environment_variables`.
- **Health path.** Readiness and liveness probes target `/api/v1/health`, which
  returns HTTP 200 when NocoDB is ready to accept requests.
- **Multi-replica sessions.** With more than one pod and no Redis, NocoDB cannot
  share session or cache state; users may be logged out when requests route to a
  different pod. Enable Redis and set `redis_host` before scaling above one replica.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for NocoDB are listed; every other input is
inherited from [App_GKE](App_GKE.md) with its standard behaviour and defaults.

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
| `application_name` | `nocodb` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `NocoDB` | Friendly name shown in the Console. |
| `application_description` | _(set)_ | Workload description annotation. |
| `application_version` | `latest` | NocoDB image version tag; pin to a specific version for production. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_resources` | `{ cpu_limit = "1000m", memory_limit = "1Gi" }` | CPU and memory limits for the NocoDB pod; minimum `1Gi` memory. |
| `min_instance_count` | `1` | Minimum replicas. Keep ≥ 1 to avoid cold-start delays. |
| `max_instance_count` | `10` | Maximum replicas (autoscaler ceiling). |
| `container_port` | `8080` | NocoDB listens on port 8080. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar (connects via private IP, not socket). |
| `enable_vertical_pod_autoscaling` | `false` | Let Autopilot tune resource requests automatically. |
| `container_image_source` | `custom` | `custom` builds via Cloud Build with NC_DB_* mapping; `prebuilt` deploys an existing image. |

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings injected into the container. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name for additional secrets. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | How the Service is exposed. |
| `session_affinity` | `ClientIP` | Sticky routing; recommended for consistent NocoDB session behaviour. |
| `workload_type` | `null` | Auto-resolves to `Deployment`; set `StatefulSet` only if per-pod storage is needed. |
| `network_tags` | `["nfsserver"]` | Node/pod tags; `nfsserver` is required if NFS is ever enabled. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |

### Group 7 — StatefulSet

StatefulSet options (PVC templates, headless service, pod management, update
strategy, fsGroup) — see [App_GKE](App_GKE.md). Not normally needed
for NocoDB, which stores state in PostgreSQL and GCS.

### Group 8 — Resource Quota

| Variable | Default | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Cap namespace CPU/memory/object counts. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Must use binary units (`4Gi`, `8192Mi`)** — bare integers are read as bytes and block all scheduling. |

### Group 9 — Reliability Policies

| Variable | Default | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protect availability during node upgrades. |
| `pdb_min_available` | `1` | Minimum pods available during voluntary disruptions. |
| `enable_topology_spread` | `false` | Spread pods across zones. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe_config` / `startup_probe` | `/api/v1/health` | HTTP probe, 30 s initial delay, 30 failures allowed. |
| `health_check_config` / `liveness_probe` | `/api/v1/health` | HTTP liveness probe. |
| `uptime_check_config` | disabled | Optional Cloud Monitoring uptime check against `/api/v1/health`. |
| `alert_policies` | `[]` | Optional metric alert policies. |

### Group 11 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` job. |
| `cron_jobs` | `[]` | Recurring Kubernetes CronJobs (e.g., custom data-sync tasks). |

### Group 12 — CI/CD & GitHub Integration

Standard App_GKE Cloud Build / Cloud Deploy integration — see
[App_GKE](App_GKE.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | NFS is not required for NocoDB. |
| `nfs_mount_path` | `/mnt/nfs` | Mount path if NFS is enabled. |

### Group 14 — Cloud Storage & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provision the GCS buckets defined in `storage_buckets`, and the `uploads` bucket that holds attachments — see §2C. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | GCS buckets to provision, in addition to the `uploads` bucket. |
| `gcs_volumes` | `[]` | Extra GCS Fuse mounts, added to the default `uploads` mount at `/usr/app/data`. An entry with that `mount_path` takes its place. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 15 — Redis Cache

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | Enable Redis. Required when running more than one replica. |
| `redis_host` | `""` | Redis host. Required when `enable_redis = true`. |
| `redis_port` | `6379` | Redis port. |
| `redis_auth` | `""` | Optional Redis auth password (sensitive). |

### Group 16 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES` | Default PostgreSQL; `MYSQL_8_0` also supported. Set before first deploy. |
| `application_database_name` | `nocodb` | Database name. Immutable after first deploy. |
| `application_database_user` | `nocodb` | Application user. Immutable after first deploy. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` | `false` | Zero-downtime DB password rotation. |
| `enable_postgres_extensions` / `postgres_extensions` | `false` / `[]` | Optional PostgreSQL extensions to install. |

### Group 17 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise to 30–90 for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore from a backup on deploy. |

### Group 18 — Custom SQL Scripts

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — run SQL from a GCS bucket after provisioning. See
[App_GKE](App_GKE.md).

### Group 19 — Custom Domain, Static IP & Networking

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provision Ingress for custom hostnames + managed certificate. |
| `application_domains` | `[]` | Hostnames to serve. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |

### Group 20 — Identity-Aware Proxy (IAP)

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in in front of NocoDB. Recommended for internal workspaces. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Required when IAP is enabled (sensitive). |
| `iap_support_email` | `""` | Shown on the OAuth consent screen. Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

> A person allowed into one app with IAP also passes the Google sign-in of the other apps with IAP in the same project:
> have only one per project, or the same people in all. More in [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Group 21 — Cloud Armor

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attach a Cloud Armor (WAF) policy to the Ingress backend. |
| `admin_ip_ranges` | `[]` | CIDRs allowed privileged access. |
| `cloud_armor_policy_name` | `default-waf-policy` | Policy name. |

### Group 22 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter (requires `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | Access level CIDRs / dry-run mode. |
| `enable_audit_logging` | `false` | Detailed Cloud Audit Logs. |

---

## 5. Outputs

These values are returned on a successful deployment and are the quickest way to
locate and explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Kubernetes Service name. |
| `namespace` | Namespace the workload runs in. |
| `service_cluster_ip` | In-cluster ClusterIP. |
| `stage_service_cluster_ips` | Map of ClusterIPs for stage-specific services (Cloud Deploy). |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `service_url` | URL to reach NocoDB. |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` | Application database name. |
| `database_user` | Application database user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `admin_password_secret` | Secret Manager secret holding the first password of `admin@example.com`. |
| `database_host` / `database_port` | DB endpoint (private IP) / port. |
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `initialization_jobs` / `db_import_job` | Names of the setup and (optional) import jobs. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | CI/CD status and details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `kubernetes_ready` | Whether the cluster/workload is ready. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `NC_AUTH_JWT_SECRET` | auto-generated (immutable) | Critical | Rotating after first deploy immediately invalidates all sessions and API tokens. |
| `application_database_name` / `_user` | set once | Critical | Immutable after first deploy; renaming recreates the DB/user and destroys data. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid backup file fails the import job. |
| `quota_memory_requests` / `_limits` | binary units | Critical | Bare integers are bytes and block all scheduling. |
| `container_resources.memory_limit` | `1Gi` | High | NocoDB's Node.js process is OOM-killed below 512 Mi; production workloads with many automations need 2 Gi. |
| `enable_redis` | `true` when >1 replica | High | Multiple pods without Redis cause session invalidation when requests route to different pods. |
| `redis_host` | explicit when Redis on | High | A missing host causes all Redis connections to fail on pod startup. |
| `min_instance_count` | `1` | High | `0` allows cold starts during which webhook callbacks time out and are dropped. |
| `max_instance_count` | keep low without Redis | Medium | Increasing above `1` without Redis causes session invalidation. |
| `enable_iap` / `enable_cloud_armor` | enable for internal | Medium | NocoDB is otherwise publicly reachable from the load-balancer IP. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |
| `pdb_min_available` vs `min_instance_count` | leave headroom | Medium | `1`/`1` can stall node upgrades (single pod cannot be evicted). |
| `application_version` | pin to specific tag | Medium | `latest` triggers uncontrolled upgrades on every container rebuild. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_GKE](App_GKE.md)**. NocoDB-specific application configuration shared with the
Cloud Run variant is described in **[NocoDB_Common](NocoDB_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: NocoDB on GKE Autopilot](../labs/NocoDB_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [NocoDB on Google Cloud Run](NocoDB_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [NocoDB Common — Shared Application Configuration](NocoDB_Common.md) — the configuration shared by both deployment targets.
