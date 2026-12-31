---
title: "Wiki.js on GKE Autopilot"
description: "Configuration reference for deploying Wiki.js on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Wiki.js on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Wikijs_GKE.png" alt="Wiki.js on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Wiki.js is a powerful open-source wiki platform designed for teams that need modern,
fast knowledge management with Git-backed version control and a clean writing
experience. This module deploys Wiki.js on **GKE Autopilot** on top of the
[App_GKE](App_GKE.md) foundation, which provisions and manages the shared Google
Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services Wiki.js uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics that are
common to every GKE application — Workload Identity, ingress, autoscaling, CI/CD,
Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the
deployment lifecycle — refer to the [App_GKE foundation guide](App_GKE.md) rather
than repeating them here.

---

## What Wiki.js costs on RAD, and how that compares

**Running Wiki.js on GKE Autopilot pods in your own Google Cloud project costs about $110.13/month in Google Cloud charges**, on top of a one-off 110-credit RAD module fee charged once at deploy time. Wiki.js needs a PostgreSQL database and a shared NFS/cache file server behind it, which together are most of the $110.13 above. In a RAD-managed project the module fee drops to 99 credits (10% lower) and the running cost is metered hourly in credits instead of billed directly by Google — see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below for the one RAD-managed advantage a self-hosted VPS cannot match — or see the [Cloud Run guide](Wikijs_CloudRun.md) for the lower-cost option.

### What you pay on RAD

| | Own project | RAD-managed project |
|---|---|---|
| Module fee (one-off) | 110 credits | 99 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | $110.13/month, billed by Google at list price | ~129 credits/day, metered at list price plus RAD's margin |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| GKE Autopilot pod, 1x vCPU / 2 GiB | $39.68 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | $51.02 |
| NFS/cache file server (small VM) | $13.43 |
| Cloud NAT and networking | $5.00 |
| Cloud Storage (add-ons, backups) | $1.00 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **$110.13** |

*The GKE cluster management fee is excluded from the total above because it is shared across every GKE app in the project — $0 if this is the only one, otherwise roughly $73/month split across however many you run.*

### How it compares

- Wiki.js has no official hosted SaaS version of its own — like most self-hosted wikis it only ships as software you run yourself, so the comparison is "manage a VPS" vs "let RAD manage the same stack," not RAD-vs-a-subscription.
- A self-managed comparison: Hetzner CPX22 (2 vCPU/4GB) runs about $24/mo, a DigitalOcean 2 vCPU/4GB Droplet is the same $24/mo, and a GCP Compute Engine e2-standard-2 (2 vCPU/8GB) is about $49/mo — any of those is enough to run Wiki.js and its Postgres database together in Docker Compose on one box, at a lower sticker price than RAD's managed stack.
- What that price doesn't include: backups, security patches, TLS renewal, and disk-full 2am pages, all of which RAD's managed Cloud SQL, Secret Manager and monitoring absorb for you.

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
you've customised Wiki.js and want to keep that work, copy a backup out (to Google Drive, or a
bucket outside the project) before deleting. For a default install with nothing irreplaceable in it,
this does not matter.

### Pay only while you use it, the other way: delete and redeploy

In your own project, or once 30 days have passed on a RAD-managed one, there is no free pause —
deleting removes the resources for good, and bringing Wiki.js back means redeploying from
scratch. That costs 110 credits (the module fee; builds are included).

Deleting only saves money once Wiki.js would otherwise sit unused long enough to clear that
redeploy cost against its own running cost — for Wiki.js, that's about 4 days or more.
Most of this running cost is usually the database and any shared file/cache VM — those stop only once nothing else in the project uses them, so deleting this app while something else shares the project saves only its own compute share.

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

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; [radmodules.dev/pricing](https://radmodules.dev/pricing) for RAD's own fees and daily-credit estimates; [Google's project delete/restore documentation](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore claims.

## 1. Overview

Wiki.js runs as a Node.js web workload. The deployment wires together a focused set
of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Node.js pods, 1 vCPU / 2 GiB by default, horizontally autoscaled |
| Database | Cloud SQL for PostgreSQL 15 | Required — Wiki.js uses PostgreSQL with the `pg_trgm` extension for full-text search |
| Shared files | Filestore (NFS) | Uploaded assets shared across all replicas |
| Object storage | Cloud Storage | A dedicated `wikijs-storage` bucket, mountable via GCS Fuse at `/wiki-storage` |
| Cache (optional) | Redis | Disabled by default; enable for session caching in multi-replica deployments |
| Secrets | Secret Manager | Auto-generated database password |
| Ingress | Cloud Load Balancing | External LoadBalancer, optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** The database engine is fixed; using MySQL or `NONE`
  breaks startup. The `pg_trgm` extension is installed automatically and is required
  for Wiki.js full-text search.
- **NFS is enabled by default.** With more than one replica, a shared NFS volume is
  required so all pods see the same uploaded files.
- **Port 3000.** Wiki.js binds to port 3000, not the conventional 80 or 8080.
- **Session affinity is `ClientIP`.** Wiki.js maintains in-memory session context;
  sticky routing keeps requests from one user on the same pod.
- **The database is bootstrapped on first deploy** by a `db-init` job that creates
  the PostgreSQL user, database, and schema. The startup probe uses `/healthz` with a
  60-second initial delay to allow this.
- **Asset storage path matters.** `HA_STORAGE_PATH=/wiki-storage` tells Wiki.js where
  to write uploads. The NFS or GCS Fuse volume must be mounted at the same path.

- **The administrator is created for you.** On a new site the `wiki-prepare` job creates it from `admin_email` with a
  generated password before the site is public. Read the password from the secret named in the `admin_password_secret`
  output:

  ```bash
  gcloud secrets versions access latest --project="$PROJECT" --secret="<admin_password_secret>"
  ```

  Change it in Wiki.js afterwards if you like; the module never resets it.
- **Updating a site you already use.** Nothing changes and there is nothing to prepare: the job leaves a site that is set up
  alone, and your administrator and password stay. The new secret is not used there. Before this version anybody could open
  the setup page of a new site, so look under **Administration → Users** for accounts you do not know.
- **The setup page never opens to the public.** Completing it deletes all users, so Wiki.js does not start when its settings
  are missing. The reason is in the log. Restore the database from a backup, then deploy again.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the Wiki.js workload

Wiki.js pods are scheduled on Autopilot, which bills for the CPU/memory the pods
actually request. Horizontal Pod Autoscaling sizes the deployment between the minimum
and maximum replica counts.

- **Console:** Kubernetes Engine → Workloads → select the Wiki.js workload to see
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

Wiki.js stores all application data (pages, users, navigation, search index) in a
managed Cloud SQL for PostgreSQL 15 instance. The `pg_trgm` extension is installed
at provisioning time and powers Wiki.js's native full-text search. Pods reach the
database privately through the **Cloud SQL Auth Proxy** sidecar over a Unix socket,
so no public IP is exposed. On first deploy an initialization Job creates the
application database and user.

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
automated backups, and password rotation, see [App_GKE](App_GKE.md).

### C. Filestore (NFS) and Cloud Storage

Uploaded assets are written to a **Filestore (NFS)** share mounted into every pod so
all replicas see the same files. A dedicated **Cloud Storage** bucket (`wikijs-storage`)
is also provisioned for persistent asset storage; it can be mounted at `/wiki-storage`
via the GCS Fuse CSI driver.

- **Console:** Filestore → Instances for the NFS share; Cloud Storage → Buckets for
  the storage bucket.
- **CLI:**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/       # bucket name is in the Outputs
  # Confirm the NFS share is mounted inside a pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- df -h | grep -i nfs
  ```

See [App_GKE](App_GKE.md) for NFS provisioning, GCS Fuse, and CMEK options.

### D. Redis cache (optional)

Redis is disabled by default. When enabled, it provides session caching across
replicas. Set `enable_redis = true` and supply `redis_host` to activate.

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager

The database password is stored as a Secret Manager secret and injected into pods at
runtime; plaintext never appears in configuration.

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

## 3. Wiki.js Application Behaviour

- **First-deploy database setup.** An initialization Job (`db-init`) uses the
  `postgres:15-alpine` image to connect through the Cloud SQL Auth Proxy, idempotently
  create the `wikijs` database and user, and grant the required privileges. The
  `pg_trgm` PostgreSQL extension is then installed by the foundation as part of the
  `enable_postgres_extensions = true` / `postgres_extensions = ["pg_trgm"]`
  configuration supplied by `Wikijs_Common`. The job is safe to re-run.
- **Schema migration on first start.** Wiki.js connects to PostgreSQL on startup and
  runs its own internal schema migration. This is why the startup probe carries a
  60-second initial delay — allow time for the database schema to be fully initialised
  before health checks begin.
- **Asset storage path.** Wiki.js writes uploaded files to the path set by
  `HA_STORAGE_PATH` (default `/wiki-storage`). The NFS mount path and this variable
  must point to the same physical location. With `enable_nfs = true`, mount the NFS
  share at `/wiki-storage` or change `nfs_mount_path` and `HA_STORAGE_PATH` together.
- **Health endpoint.** Both the startup and liveness probes use `/healthz`, which
  returns HTTP 200 only once Wiki.js is running and connected to PostgreSQL. Do not
  replace this with `/` — the UI path is slow to render and may return errors during
  startup.
- **Session affinity.** `session_affinity = "ClientIP"` is the default. Wiki.js
  maintains in-memory session context; sticky routing keeps a browser session on the
  same pod.
- **Redis is optional.** Wiki.js does not require Redis for core operation. Enable it
  when you want application-level session caching in multi-replica deployments.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Wiki.js are listed; every other input is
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
| `application_name` | `wikijs` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `Wiki.js` | Friendly name shown in the Console. |
| `application_description` | _(set)_ | Workload description annotation. |
| `application_version` | `2.5.311` | Wiki.js image version tag; increment to roll out a new version. |
| `admin_email` | `admin@example.com` | Sign-in email of the first administrator. Only used on a new site. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_image_source` | `custom` | `custom` builds via Cloud Build; `prebuilt` uses an existing image URI. |
| `container_image` | `requarks/wiki:2` | Upstream Docker Hub image used as the Cloud Build base. |
| `container_resources` | `{ cpu_limit = "1000m", memory_limit = "2Gi" }` | Resource requests/limits per pod. |
| `container_port` | `3000` | Wiki.js Node.js server port — do not change. |
| `min_instance_count` | `1` | Minimum replicas (keep ≥ 1 to avoid cold starts). |
| `max_instance_count` | `3` | Maximum replicas (autoscaler ceiling). |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar for Unix socket connections. |
| `enable_image_mirroring` | `true` | Mirror `requarks/wiki:2` from Docker Hub into Artifact Registry. |
| `enable_vertical_pod_autoscaling` | `false` | Let Autopilot tune resource requests automatically. |

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{ DB_TYPE="postgres", DB_PORT="5432", DB_USER="wikijs", DB_NAME="wikijs", DB_SSL="false", HA_STORAGE_PATH="/wiki-storage" }` | Pre-populated with Wiki.js DB connectivity settings. Core values — do not remove. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. `DB_PASS` is wired automatically. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | How the Service is exposed. |
| `session_affinity` | `ClientIP` | Sticky routing for in-memory session context. |
| `workload_type` | `null` | Auto-resolves to Deployment; set `StatefulSet` for per-pod storage. |
| `network_tags` | `["nfsserver"]` | Required for NFS connectivity — do not remove. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |

### Group 7 — StatefulSet Configuration

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Enable PVC templates in a StatefulSet. |
| `stateful_pvc_size` | `10Gi` | Storage size per PVC. |
| `stateful_pvc_mount_path` | `/data` | Mount path inside each pod. |
| `stateful_pvc_storage_class` | `standard-rwo` | Kubernetes StorageClass for PVCs. |

### Group 8 — Resource Quota

| Variable | Default | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Cap namespace CPU/memory/object counts. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Must use binary units (`4Gi`, `8192Mi`)** — bare integers are read as bytes and block all scheduling. |

### Group 9 — Reliability Policies

| Variable | Default | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protect availability during node upgrades. |
| `pdb_min_available` | `1` | Raise `min_instance_count` above 1 if you need eviction headroom. |
| `enable_topology_spread` | `false` | Spread pods across zones. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe_config` | HTTP `/healthz`, 60 s initial delay | Startup probe — generous delay for first-boot DB migration. |
| `health_check_config` | HTTP `/healthz`, 60 s initial delay | Liveness probe. |
| `uptime_check_config` | disabled, path `/` | Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Metric alert policies. |

### Group 11 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` job from `Wikijs_Common`. |
| `cron_jobs` | `[]` | Recurring Kubernetes CronJobs (e.g. scheduled exports or backups). |
| `additional_services` | `[]` | Sidecar or helper Deployments alongside Wiki.js. |

### Group 12 — CI/CD & GitHub Integration

Standard App_GKE Cloud Build / Cloud Deploy integration — see
[App_GKE](App_GKE.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `true` | Shared Filestore volume for Wiki.js assets (keep enabled for multi-replica). |
| `nfs_mount_path` | `/mnt/nfs` | Mount path inside the container — must align with `HA_STORAGE_PATH`. |

### Group 14 — Cloud Storage & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provision the storage bucket. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Additional GCS buckets beyond the `wikijs-storage` bucket. |
| `gcs_volumes` | `[]` | Mount the `wikijs-storage` bucket via GCS Fuse at `/wiki-storage`. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 15 — Redis Cache

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | Enable Redis for session caching (optional for Wiki.js). |
| `redis_host` | `""` | Redis endpoint. Required when `enable_redis = true` **unless** `enable_nfs = true`, in which case the NFS server IP is used as the default Redis host. `enable_nfs` defaults to `true` for this module, so `redis_host` is not actually required in the default configuration. |
| `redis_port` | `6379` | Redis port. |
| `redis_auth` | `""` | Optional Redis auth password (sensitive). |

### Group 16 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixed — do not change. Wiki.js requires PostgreSQL. |
| `application_database_name` | `wikijs` | Database name. Immutable after first deploy; must match `DB_NAME`. |
| `application_database_user` | `wikijs` | Application user. Immutable after first deploy; must match `DB_USER`. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_postgres_extensions` | `true` | Install extensions — required for `pg_trgm`. |
| `postgres_extensions` | `["pg_trgm"]` | Required for full-text search. Do not remove. |
| `enable_auto_password_rotation` | `false` | Zero-downtime DB password rotation. |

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
| `enable_iap` | `false` | Require Google sign-in in front of Wiki.js. |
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
| `service_url` | URL to reach Wiki.js. |
| `admin_password_secret` | Secret with the generated password of the first administrator. |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` | Application database name. |
| `database_user` | Application database user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint (127.0.0.1 via the Auth Proxy) / port. |
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `initialization_jobs` / `db_import_job` | Names of the setup and (optional) import jobs. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details (repo, trigger, registry). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | GitHub repo details. |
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
| `database_type` | `POSTGRES_15` | Critical | Wiki.js requires PostgreSQL; MySQL/`NONE` breaks startup. |
| `application_database_name` / `DB_NAME` | both `wikijs` | Critical | Mismatch: `db-init` creates a different database than Wiki.js connects to — crash loop. Immutable after first deploy. |
| `enable_postgres_extensions` / `postgres_extensions` | `true` / `["pg_trgm"]` | Critical | Removing `pg_trgm` disables all full-text search with a function-not-found error. |
| `quota_memory_requests` / `_limits` | binary units (`Gi`, `Mi`) | Critical | Bare integers are bytes — blocks all pod scheduling. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. |
| `enable_cloudsql_volume` | `true` | Critical | Disabling removes the Auth Proxy sidecar — all PostgreSQL connections fail. |
| `application_database_user` / `DB_USER` | both `wikijs` | High | Mismatch: grants are created for one user but Wiki.js authenticates as another — auth failure. |
| `enable_nfs` | `true` | High | Without shared storage, uploads written by one pod are invisible to others and lost on restart. |
| `nfs_mount_path` + `HA_STORAGE_PATH` | both `/wiki-storage` | High | If the NFS mount path and `HA_STORAGE_PATH` disagree, Wiki.js writes to the pod's ephemeral disk. |
| `container_resources.memory_limit` | `2Gi` | High | Below `1Gi` Wiki.js is OOM-killed on startup or under load. |
| `startup_probe_config.initial_delay_seconds` | `60` | High | Too low — Wiki.js is killed before first-boot schema migration completes. |
| `min_instance_count` | `1` | High | Scale-to-zero causes 15–30 s cold starts and in-flight DB reconnection. |
| `session_affinity` | `ClientIP` | High | Without stickiness, multi-replica deployments lose in-memory session context. |
| `application_version` | `2.5.311` | High | Wiki.js 2.x and 3.x have incompatible schemas. Test upgrades in staging. |
| `network_tags` | `["nfsserver"]` | High | Removing the tag breaks the NFS firewall rule — mount fails. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_iap` / `enable_cloud_armor` | enable for internal wikis | Medium | The Wiki.js login page is otherwise publicly reachable. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |
| `pdb_min_available` vs `min_instance_count` | leave headroom | Medium | `1`/`1` can stall node upgrades (single pod cannot be evicted). |
| `enable_redis` | `false` unless needed | Low | Wiki.js does not require Redis for core operation. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC-SC, backups, and image mirroring — see **[App_GKE](App_GKE.md)**. Wiki.js-specific
application configuration shared with the Cloud Run variant is described in
**[Wikijs_Common](Wikijs_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Wiki.js on GKE Autopilot](../labs/Wikijs_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Wiki.js on Google Cloud Run](Wikijs_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [Wikijs Common — Shared Application Configuration](Wikijs_Common.md) — the configuration shared by both deployment targets.
