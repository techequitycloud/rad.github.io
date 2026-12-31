---
title: "Twenty CRM on GKE Autopilot"
description: "Configuration reference for deploying Twenty CRM on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Twenty CRM on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Twenty_GKE.png" alt="Twenty CRM on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Twenty is an open-source CRM with 25,000+ GitHub stars, built as a modern,
developer-friendly alternative to Salesforce and HubSpot. This module deploys
Twenty on **GKE Autopilot** on top of the [App_GKE](App_GKE.md) foundation, which
provisions and manages the shared Google Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services Twenty uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics common to
every GKE application — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor,
IAP, Binary Authorization, VPC Service Controls, backups, and the deployment lifecycle
— refer to the [App_GKE foundation guide](App_GKE.md) rather than repeating them here.

---

## What Twenty costs on RAD, and how that compares

**Running Twenty on GKE Autopilot in your own Google Cloud project costs about US$106.53/month in Google Cloud charges** (about US$179.53 if this isn't your only Autopilot cluster), on top of a one-off 175-credit RAD module fee (US$17.50) — higher than the Cloud Run module's fee because this variant also runs its own shared NFS volume on GKE. GKE Autopilot suits Twenty that must stay up, scale across pods, or run beside other Kubernetes workloads; for the lowest cost, see the [Cloud Run guide](Twenty_CloudRun.md) instead. In a RAD-managed project the module fee drops to 157.5 credits (10% lower) — see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below.

### What you pay on RAD

| | Own project | RAD-managed project |
|---|---|---|
| Module fee (one-off) | 175 credits | 157.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | US$106.53/month, billed by Google at list price | ~122 credits/day (about 3,660/month, US$366 at the top-up price), metered at list price plus RAD's margin |

10 credits cost US$1 on a one-off top-up, and less on a monthly plan.

**Default running cost in your own project**

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 1x vCPU / 1 GiB | US$36.08 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| NFS/cache file server (small VM) | US$13.43 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| **Total** | **US$106.53** |


*The GKE cluster management fee is excluded from the total above because it is shared across every GKE app in the project — $0 if this is the only one, otherwise roughly $73/month split across however many you run.*

### How it compares

- Twenty's own hosted cloud charges per user: Pro is $9/user/month and Organization $19/user/month (billed yearly) — verified on Twenty's pricing page, 8 October 2026. RAD's own-project running cost is a flat ~US$107/month regardless of headcount.
- Salesforce and HubSpot, the incumbents Twenty is built to replace, start their paid CRM tiers well above $25-50/user/month.
- A self-managed VPS comparison, sized to Twenty's 1 vCPU / 1 GiB default: a Hetzner CPX22 or DigitalOcean 2 vCPU/4GB Droplet runs about $24/month — plus your own time for backups and patching that RAD's managed stack covers, and a Kubernetes control plane this comparison doesn't have to run at all.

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
you've customised Twenty and want to keep that work, copy a backup out (to Google Drive, or a bucket
outside the project) before deleting. For a default install with nothing irreplaceable in it, this
does not matter.

### Pay only while you use it, the other way: delete and redeploy

In your own project, or once 30 days have passed on a RAD-managed one, there is no free pause —
deleting removes the resources for good, and bringing Twenty back means redeploying from
scratch. That costs about 178-181 credits in your own project, or about
160.5-163.5 credits in a RAD-managed one.

Deleting only saves money once Twenty would otherwise sit unused long enough to clear that
redeploy cost against its own running cost — about 5 days or more in your own project
(about US$3.55 a day), or about 2 days or more in a RAD-managed one
(122 credits a day).

Keep data first: nightly backups go to a bucket inside the deployment and are deleted with it,
so copy the latest backup out before deleting if you want to keep it.
Uploaded files are in the bucket `gcs-<application_name><prefix>-storage`, which is also deleted
with the deployment. Copy them out too if you want to keep them.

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

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; [radmodules.dev/pricing](https://radmodules.dev/pricing) for RAD's own fees and daily-credit estimates; [Google's project delete/restore documentation](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore claims; [Twenty pricing](https://twenty.com/pricing).

## 1. Overview

Twenty runs as a Node.js workload. The deployment wires together a focused set of
Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Node.js pods, 1 vCPU / 1 GiB by default, horizontally autoscaled |
| Database | Cloud SQL for PostgreSQL 15 | Required — Twenty does not support MySQL |
| Object storage | Cloud Storage | A dedicated storage bucket, always created and mounted by default for uploaded files |
| Background jobs | Redis (optional) | bull-mq when enabled; pg-boss (PostgreSQL-backed) by default with no extra infra |
| Secrets | Secret Manager | Auto-generated app secret (`APP_SECRET` / `ENCRYPTION_KEY`), first administrator password, and database password |
| Ingress | Cloud Load Balancing | External LoadBalancer, optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** The database engine is fixed; selecting MySQL or
  `NONE` breaks startup.
- **Redis is enabled by default.** Twenty v0.4+ hardcodes Redis for session and cache
  storage — without a valid Redis connection Twenty fails to start. When `redis_host`
  is left empty, the platform NFS VM IP is used (requires `enable_nfs = true` or an
  explicit `redis_host`).
- **pg-boss is the job queue when Redis is disabled.** It requires no additional
  infrastructure and uses the PostgreSQL database directly.
- **Uploaded files are kept in a Cloud Storage bucket.** The bucket
  `gcs-<application_name><prefix>-storage` is mounted at
  `/app/packages/twenty-server/.local-storage` by default, so profile pictures and
  attachments survive a restart.
- **Four init jobs run before the server starts.** `db-init` creates the database and
  user; `twenty-migrate` runs TypeORM schema migrations; `twenty-verify` is a guard job
  that fails the apply if the `core` schema has no tables, catching a raced/failed
  migration loudly instead of shipping a healthy pod against an empty database;
  `create-admin` creates the first administrator.
  Database migrations are disabled in the main container
  (`DISABLE_DB_MIGRATIONS=true`) to keep cold starts fast after the first boot.
- **`SERVER_URL` and `FRONT_BASE_URL` must be set manually.** Without them, API links,
  CORS, and email invitations are broken.
- The **APP_SECRET / ENCRYPTION_KEY** is generated automatically and stored in Secret
  Manager; you never set it in plain text.
- **Generated administrator password.** The `create-admin` setup job creates the account
  before the site is created or updated. The `admin_password_secret` output names the Secret
  Manager secret that holds the password of `admin@example.com`.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the Twenty workload

Twenty pods are scheduled on Autopilot, which bills for the CPU/memory the pods
actually request. Horizontal Pod Autoscaling sizes the deployment between the minimum
and maximum replica counts.

- **Console:** Kubernetes Engine → Workloads → select the Twenty workload to see pods,
  revisions, and events. Kubernetes Engine → Services & Ingress shows the external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type
(Deployment vs StatefulSet) are managed.

### B. Cloud SQL for PostgreSQL 15

Twenty stores all application data (contacts, pipelines, custom objects) in a managed
Cloud SQL for PostgreSQL 15 instance. Pods reach it privately through the **Cloud SQL
Auth Proxy** sidecar over a Unix socket, so no public IP is exposed. On first deploy
four initialization Jobs run in sequence: `db-init` creates the database and user,
`twenty-migrate` runs schema migrations using Twenty's own entrypoint,
`twenty-verify` guards against an empty schema by failing the apply if migrations
did not actually create any tables, and `create-admin` creates the first administrator.

- **Console:** SQL → select the instance for connections, backups, flags, and metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database name, user, and the Secret Manager secret holding the
password are all surfaced in the [Outputs](#5-outputs). For the connection model,
automated backups, and password rotation, see [App_GKE](App_GKE.md).

### C. Cloud Storage (file storage)

The **Cloud Storage** bucket `gcs-<application_name><prefix>-storage` is always created. By default
it is mounted into the pod at `/app/packages/twenty-server/.local-storage` with GCS Fuse.
Twenty keeps `STORAGE_TYPE=local` and writes uploaded files (profile pictures,
attachments) to that path, so they are stored in the bucket and survive a restart.
Tested on a real site on 25 December 2026: with the old code an uploaded file was gone
after a restart (HTTP 404); with the mount it was still there, identical, after a restart
and after a second apply.

Your own `gcs_volumes` are added to the default mount. The default mount is left out only
in these cases:

- `enable_gcs_storage = true`. Twenty then uses the GCS S3-compatible API
  (`STORAGE_TYPE=s3`) on the same bucket. This needs HMAC keys (see the note below).
- One of your `gcs_volumes` entries has the same `mount_path`.
- The shared disk: `enable_nfs = true` with `nfs_mount_path` at that path.
- A persistent disk: `stateful_pvc_enabled = true` with `stateful_pvc_mount_path` at that path.

In the last three cases uploaded files live on that mount instead. These rules were
checked in a plan, not on a running site.

With `create_cloud_storage = false` the module creates no bucket but still mounts
`gcs-<application_name><prefix>-storage`. Create a bucket with that name first, or the
site does not start (from the code, not tested).

**Updating an existing deployment:** files uploaded before the update are inside the
pod, not in the bucket. The update replaces the pod and those files are lost.
Nothing copies them. Download them from Twenty before you apply the update.

- **Console:** Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/       # bucket name is in the Outputs
  ```

Note: when `enable_gcs_storage = true`, you must supply GCS HMAC keys via
`secret_environment_variables` (`STORAGE_S3_ACCESS_KEY_ID` and
`STORAGE_S3_SECRET_ACCESS_KEY`). Generate them in the Console under Cloud Storage →
Settings → Interoperability.

### D. Redis (background jobs)

Redis backs Twenty's session and cache storage in v0.4+ and, when enabled, switches
background processing to **bull-mq**. Without Redis, Twenty uses **pg-boss** (a
PostgreSQL-backed job queue) with no additional infrastructure. When `redis_host` is
empty and `enable_nfs = true`, the NFS VM IP is used as the Redis host.

The background worker runs beside the server in the same container and consumes the bull-mq queue;
no extra service is needed.

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager

The Twenty app secret (`APP_SECRET` / `ENCRYPTION_KEY`), the first administrator password
(used only by the `create-admin` job) and the database password are
stored as Secret Manager secrets and injected into pods at runtime via Workload
Identity; plaintext never appears in configuration.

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
Monitoring. Optional uptime checks and alert policies are available.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Twenty Application Behaviour

- **First-deploy database setup.** Four initialization Jobs run sequentially before
  the application starts:
  1. `db-init` — connects to Cloud SQL via the Auth Proxy Unix socket, creates the
     PostgreSQL database and user, grants privileges, and installs the `uuid-ossp`
     extension. It is idempotent and safe to re-run.
  2. `twenty-migrate` — runs Twenty's own entrypoint (`twenty-entrypoint.sh`) with
     `DISABLE_DB_MIGRATIONS=false`, executing TypeORM schema migrations. `max_retries = 3` because a fresh tenant's Cloud SQL
     instance can still be settling when this job races in.
  3. `twenty-verify` — depends on `twenty-migrate` completing and **fails the apply**
     if the `core` schema has no tables. This exists because an init-job failure does
     NOT fail the module apply on its own — without this guard, a raced or failed
     `twenty-migrate` could silently leave the app running against an EMPTY database
     (every backend query then dies with `relation "core.keyValuePair" does not
     exist"`, and the UI shows "Unable to Reach Back-end"). This is also one of two
     modules (with `CalDiy_GKE`) that surfaced a 3-tier `depends_on_jobs` ordering fix
     in `App_GKE` — a job depending on another dependent job (not just a base-tier job
     like `db-init`) could previously race and finish before its prerequisite.
  4. `create-admin` — runs after `twenty-verify`. If Twenty has no user, it creates
     `admin@example.com` and a workspace named "Twenty", which you can rename.
     The workspace is only finished when that owner signs in for the first time and
     confirms its name. Until then every record call of the API answers 500
     "No data sources found", so sign in once before you connect anything to the API.
  Inspect them after deploy:
  ```bash
  kubectl get jobs -n "$NAMESPACE" --sort-by=.metadata.creationTimestamp
  kubectl logs -n "$NAMESPACE" job/<service-name>-db-init
  kubectl logs -n "$NAMESPACE" job/<service-name>-twenty-migrate
  kubectl logs -n "$NAMESPACE" job/<service-name>-twenty-verify
  ```
- **First administrator.** Sign in as `admin@example.com` with the password read by
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  The `create-admin` setup job creates the account before the site is created or updated. A
  site that already has users is not changed: on an existing site, check the user list for
  accounts you do not know.
- **Migrations disabled on normal boot.** The main container runs with
  `DISABLE_DB_MIGRATIONS=true` so migrations only run via the `twenty-migrate` job.
  This reduces cold-start time from several minutes to seconds on subsequent boots.
- **Background jobs.** When Redis is disabled (pg-boss mode), background jobs — email
  sending, webhook delivery, data sync — are processed by the main Twenty service.
  The background worker runs beside the server in the same container and is
  restarted if it stops.
  Verify job processing:
  ```bash
  kubectl get pods -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/"$SERVICE" | grep -iE "worker|ERROR"
  ```
- **Health path.** The startup probe polls `/healthz` with a 120-second initial delay
  and up to 40 failures (10 minutes total) to accommodate first-boot migrations. The
  liveness probe polls `/healthz` with a 30-second initial delay.
- **`SERVER_URL` is required.** Without it, Twenty generates broken API links, CORS
  errors occur on all API calls, and email invitations fail. Set it via
  `environment_variables`:
  ```bash
  environment_variables = {
    SERVER_URL     = "https://crm.example.com"
    FRONT_BASE_URL = "https://crm.example.com"
  }
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings
specific to or notable for Twenty are listed; every other input is inherited from
[App_GKE](App_GKE.md) with its standard behaviour and defaults.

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
| `application_name` | `twenty` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `Twenty CRM` | Friendly name shown in the Console. |
| `application_description` | _(set)_ | Workload description annotation. |
| `application_version` | `latest` | Twenty image version tag. **Pin to a specific version for production** (e.g., `0.50.0`). |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_image_source` | `custom` | `custom` (Cloud Build) or `prebuilt` (existing image URI). |
| `container_image` | `""` | Override image URI. Leave empty for Cloud Build to manage. |
| `container_resources` | `{ cpu_limit="1000m", memory_limit="2Gi" }` | Pod CPU/memory limits and optional requests. `2Gi` leaves room for the server and the worker. |
| `min_instance_count` | `1` | Minimum replicas. Keep ≥ 1 to avoid cold-start on webhook/job workloads. |
| `max_instance_count` | `3` | Maximum replicas (autoscaler ceiling). |
| `container_port` | `3000` | Twenty listens on port 3000. Do not change unless using a custom image. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar for Unix socket connections. |
| `enable_image_mirroring` | `true` | Mirror the Twenty image into Artifact Registry. |
| `enable_vertical_pod_autoscaling` | `false` | Let Autopilot tune resource requests automatically. |

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Plain-text settings. **Set `SERVER_URL` and `FRONT_BASE_URL` here.** |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. Use for `STORAGE_S3_ACCESS_KEY_ID` and `STORAGE_S3_SECRET_ACCESS_KEY` when GCS storage is enabled. |
| `enable_auto_password_rotation` | `false` | Zero-downtime DB password rotation. |
| `rotation_propagation_delay_sec` | `90` | Seconds to wait after rotation before restarting pods. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | How the Service is exposed. |
| `workload_type` | `null` | Auto-resolves to `StatefulSet` when `stateful_pvc_enabled = true`. |
| `session_affinity` | `None` | `None` (round-robin) or `ClientIP` (sticky). Twenty uses JWT (stateless) — sticky sessions are not required. |
| `gke_cluster_name` | `""` | Target cluster. Auto-discovered if empty. |
| `prereq_gke_subnet_cidr` | `10.201.0.0/24` | CIDR for inline GKE subnet. Must be unique per deployment sharing the same VPC. |
| `namespace_name` | `""` | Kubernetes namespace. Auto-generated if empty. |
| `network_tags` | `[]` | Node/pod tags for firewall rule targeting. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `additional_services` | `[]` | Additional Kubernetes Deployments. Not needed for background jobs. |

### Group 7 — Pod Disruption & Topology

| Variable | Default | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `false` | Protect availability during node upgrades. Enable when `max_instance_count > 1`. |
| `pdb_min_available` | `1` | Raise `min_instance_count` above 1 if you need eviction headroom. |
| `enable_topology_spread` | `false` | Spread pods across zones. Recommended for production. |

### Group 8 — Resource Quota

| Variable | Default | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Cap namespace CPU/memory/object counts. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Must use binary units (`4Gi`, `8192Mi`)** — bare integers are read as bytes and block scheduling. |

### Group 11 — Cloud Storage & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `enable_gcs_storage` | `false` | Switch Twenty to the S3-compatible API (`STORAGE_TYPE=s3`) on the storage bucket. Needs HMAC keys. The default uploads mount is then not added. |
| `create_cloud_storage` | `true` | Provision additional `storage_buckets` entries. |
| `storage_buckets` | `[]` | Additional GCS buckets beyond the auto-provisioned storage bucket. |
| `gcs_volumes` | `[]` | GCS Fuse mounts. Your own entries are added to the default uploads mount. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 12 — CI/CD & GitHub Integration

Standard App_GKE Cloud Build / Cloud Deploy integration — see
[App_GKE](App_GKE.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 13 — NFS

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | NFS (Filestore) volume. Not required for Twenty; enable only when using NFS IP as the Redis host. |
| `nfs_mount_path` | `/mnt/nfs` | Mount path inside the container. |

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init`, `twenty-migrate`, `twenty-verify`, and `create-admin` jobs. Jobs you add run alongside them; a job with the same name replaces the built-in one. |
| `cron_jobs` | `[]` | Additional recurring Kubernetes CronJobs. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe_config` | HTTP `/healthz`, 120s delay, 40 failures | Probes `/healthz`; allows up to ~10 minutes for first-boot migrations. |
| `health_check_config` | HTTP `/healthz`, 30s delay | Liveness probe. |
| `uptime_check_config` | disabled, path `/healthz` | Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Optional metric alert policies. |

### Group 15 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixed — do not change. Options: `POSTGRES_15`, `POSTGRES_14`, `POSTGRES_13`. |
| `application_database_name` | `twenty` | Database name. Immutable after first deploy. |
| `application_database_user` | `twenty` | Application user. Immutable after first deploy. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_postgres_extensions` | `false` | Install additional PostgreSQL extensions during `db-init`. |
| `postgres_extensions` | `[]` | List of extensions to install (e.g., `['pgvector', 'pg_trgm']`). |

### Group 16 — Stateful Workload (PVC)

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `false` | Creates a PVC and auto-selects StatefulSet. Setting `workload_type = "Deployment"` alongside this fails at plan time. |
| `stateful_pvc_size` | `10Gi` | PVC size. |
| `stateful_pvc_mount_path` | `/data` | Container path where the PVC is mounted. |

### Group 17 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise to 30–90 for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` | restore options | Restore from a backup on deploy. |
| `restore_data_keys` | `{}` | Only at the first deployment of a site you restore into: the keys of the site that made the backup. See below. |

**Keys after a restore.** Part of what this application keeps is stored under a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `ENCRYPTION_KEY`: the credentials of the accounts connected to Twenty (mail and calendar) and other values it keeps encrypted. It is not in a backup. Each backup notes a fingerprint of it, and a restore into a site with another key stops before it changes anything and says how to go on. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { ENCRYPTION_KEY = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_GKE guide, "Keys after a restore".

### Group 18 — Custom SQL Scripts

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — run SQL from a GCS bucket after provisioning. See
[App_GKE](App_GKE.md).

### Group 19 — Custom Domain, Static IP & Networking

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provision Ingress for custom hostnames + managed certificate. |
| `application_domains` | `[]` | Hostnames to serve. Must match `SERVER_URL`. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |

### Group 20 — Identity-Aware Proxy (IAP)

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in in front of Twenty. Useful for internal CRM access. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Required when IAP is enabled (sensitive). |
| `iap_support_email` | `""` | Shown on the OAuth consent screen. Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

> A person allowed into one app with IAP also passes the Google sign-in of the other apps with IAP in the same project:
> have only one per project, or the same people in all. More in [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Group 21 — Redis & Cloud Armor

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `true` | Enable Redis. Required for Twenty v0.4+; disabling forces pg-boss. |
| `redis_host` | `""` | Redis endpoint. When empty, the NFS VM IP is used (requires `enable_nfs = true`). |
| `redis_port` | `6379` | Redis port. |
| `redis_auth` | `""` | Optional Redis auth password (sensitive). |
| `enable_cloud_armor` | `false` | Attach a Cloud Armor (WAF) policy to the Ingress backend. |
| `admin_ip_ranges` | `[]` | CIDRs allowed privileged access. |
| `cloud_armor_policy_name` | _(set)_ | Policy name. |

### Group 22 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter (requires explicit `organization_id`). |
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
| `service_url` | URL to reach Twenty. |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` | Application database name. |
| `database_user` | Application database user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `admin_password_secret` | Secret Manager secret holding the first password of `admin@example.com`. |
| `database_host` / `database_port` | DB endpoint (127.0.0.1 via the Auth Proxy) / port. |
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `initialization_jobs` / `db_import_job` | Names of the setup and (optional) import jobs. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details (repo, trigger, registry). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | CI/CD repo details. |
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
| `SERVER_URL` / `FRONT_BASE_URL` (in `environment_variables`) | public URL of deployment | Critical | API links are broken, CORS errors block all requests, email invitations fail. Set before first use. |
| `database_type` | `POSTGRES_15` | Critical | Twenty requires PostgreSQL; MySQL or `NONE` breaks schema migrations and startup. |
| `application_database_name` / `_user` | set once | Critical | Immutable after first deploy; renaming recreates the DB/user and destroys data. |
| `enable_cloudsql_volume` | `true` | Critical | Twenty connects via the Auth Proxy Unix socket; disabling removes the socket and breaks all DB connections. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. Restores only into an empty database. On a running site the import stops, nothing is changed, and the update fails. |
| `quota_memory_requests` / `_limits` | binary units | Critical | Bare integers are bytes and block all scheduling. |
| `APP_SECRET` / `ENCRYPTION_KEY` (auto-generated) | do not rotate manually | Critical | Rotating the secret invalidates all active JWT sessions, immediately logging out every user. |
| `enable_redis` | `true` (required in v0.4+) | High | Without Redis, Twenty v0.4+ fails to start; session and cache storage are hardcoded to Redis. |
| `redis_host` | explicit host or `enable_nfs = true` | High | When `enable_redis = true` and `redis_host` is empty with no NFS VM, the Redis URL is empty and Twenty fails to connect. |
| `create_cloud_storage` | `true` | High | With `false` the module creates no bucket but still mounts `gcs-<application_name><prefix>-storage` for uploaded files. Without a bucket of that name the site does not start (from the code, not tested). |
| `STORAGE_S3_ACCESS_KEY_ID` / `SECRET_ACCESS_KEY` | via `secret_environment_variables` | High | When GCS storage is enabled, HMAC keys are not auto-generated; all file operations fail without them. |
| `container_resources.memory_limit` | `2Gi` | High | The server and the background worker share this limit; below it they are OOM-killed under load. |
| `application_version` | pinned version (e.g., `0.50.0`) | High | `latest` resolves to a different image on each Cloud Build run, making rollbacks unpredictable. |
| `prereq_gke_subnet_cidr` | unique per deployment | High | Overlapping CIDRs with an existing subnet fail GKE node pool provisioning. |
| `min_instance_count` | `1` | Medium | `0` stops background jobs while nobody uses the site. |
| `enable_iap` / `enable_cloud_armor` | enable for non-public deployments | Medium | The CRM interface is otherwise publicly reachable. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |
| `pdb_min_available` vs `min_instance_count` | leave headroom | Medium | `1`/`1` can stall node upgrades (single pod cannot be evicted). |
| `organization_id` | set explicitly for VPC-SC | Medium | VPC-SC perimeter is not activated without this — `enable_vpc_sc = true` has no effect. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC-SC, backups, and image mirroring — see **[App_GKE](App_GKE.md)**. Twenty-specific
application configuration shared with the Cloud Run variant is described in
**[Twenty_Common](Twenty_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Twenty on GKE Autopilot](../labs/Twenty_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Twenty CRM on Google Cloud Run](Twenty_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [Twenty Common — Shared Application Configuration](Twenty_Common.md) — the configuration shared by both deployment targets.
