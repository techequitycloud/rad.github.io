---
title: "LangFlow on GKE Autopilot"
description: "Configuration reference for deploying LangFlow on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# LangFlow on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/LangFlow_GKE.png" alt="LangFlow on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

LangFlow is an open-source, low-code visual builder for AI agents and workflows,
built on LangChain — you assemble language-model chains, RAG pipelines, and agents by
dragging and wiring components on a canvas, then expose them as APIs. This module
deploys LangFlow on **GKE Autopilot** on top of the [App_GKE](App_GKE.md) foundation,
which provisions and manages the shared Google Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services LangFlow uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics that are
common to every GKE application — Workload Identity, ingress, autoscaling, CI/CD,
Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the
deployment lifecycle — refer to the [App_GKE foundation guide](App_GKE.md) rather than
repeating them here.

---

## What LangFlow costs on RAD, and how that compares

**LangFlow on RAD's GKE Autopilot module costs about US$97 a month in a Google Cloud project you own, plus a one-off 110-credit (US$11.00) module fee.** GKE suits LangFlow running flows continuously or beside other agent infrastructure; for the lowest cost, the [Cloud Run module](LangFlow_CloudRun.md) runs the same LangFlow for about US$84 a month. If you only need it occasionally, a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that US$97 becomes a few dollars a month instead. See **Pause it for free**, below.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 110 credits (US$11.00 at the top-up price) | 99.0 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$97 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **117 credits a day**, about 3,510 a month (about US$351 at the top-up price; estimated from Google list prices, and including the cluster fee) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

**Why the two columns differ.** The RAD-managed figure includes the GKE cluster's management fee (about US$73 a month) and the project's shared foundation. In your own project, Google's free tier covers the management fee of one cluster per billing account, which the own-project figure assumes. It is estimated from Google's list prices, because there is not yet enough RAD-managed GKE history to measure it, so the deploy confirmation does not quote it. A second GKE application in the same RAD-managed project shares the cluster and adds only its own pods.

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project
RAD manages, the database, file server and network are shared by every
application in the project, so a second application does not add a second
database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 1x vCPU / 2 GiB | US$39.68 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| Cloud NAT and networking | US$5.00 |
| Cloud Storage (add-ons, backups) | US$1.00 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **about US$97** |

### How it compares

- **DataStax's hosted LangFlow cloud account is free but usage-based**, with no published flat monthly price, so we don't quote one.
- **A Compute Engine e2-standard-2 (2 vCPU/8 GB, about US$49/month)** is the closer-sized self-managed comparison for the GKE pod's 1 vCPU/2 GiB plus Postgres, minus the managed database, backups and patching RAD includes.
- LLM provider calls are billed separately from the infrastructure either way.
- Or see the [Cloud Run guide](LangFlow_CloudRun.md) for the lower-cost option.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If LangFlow runs in **a project RAD manages for you**, you have a second option that
goes well beyond scaling to zero: **delete the whole project, and restore it within
30 days for close to nothing.** This suits LangFlow you only need occasionally — a
course project, a demo, a short-lived evaluation — far better than running it
continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then
  asks Google to delete the project. Google does not remove the project
  immediately: it keeps it, recoverable, for 30 days. Because billing is already
  unlinked, nothing is charged while it waits. Unlike deleting one module, this does
  not tear down Cloud SQL or LangFlow's own compute one by one — the whole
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
- **One real gap: the backup bucket does not survive.** LangFlow's nightly backups are
  written to a bucket inside the project, and that bucket keeps deleted objects for only 7
  days (Cloud Storage soft delete, as the module sets it), so do not count on it once you
  delete the project — even though the project itself is recoverable for 30 days. If you've
  customised LangFlow and want to keep that work, copy a backup out (to Google Drive, or a
  bucket outside the project) before you delete, the same as the redeploy workflow below.
  For a default installation with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

GKE keeps at least one pod running, so it never scales to zero on its own. The option above only applies to a RAD-managed project; **in your
own project, or once the 30-day window has passed, the way to stop paying is to
delete the deployment and deploy it again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included): 110 credits (US$11.00), because RAD
  recreates the project and shared services before LangFlow. Deleting saves money
  only once LangFlow would otherwise sit unused for about four days
  or more, both in your own project (about US$3.22 a day) and in
  a RAD-managed one (117 credits a day).
- **Delete everything LangFlow uses.** Most of the running cost is usually the database. It stops only when nothing else in the project uses it, so deleting LangFlow while something else shares the project saves only LangFlow's own compute part.
- **Keep your data first.** Nightly backups go to a bucket inside the deployment
  and are deleted with it, so copy the latest backup out before deleting if you
  want to keep it.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a LangFlow session for a class. Each
  participant gets LangFlow in their own Google Cloud project for 15 minutes to 24
  hours, within an allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place
  up front, or each participant pays for their own. Everything is deleted when the
  session ends, and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs LangFlow for a client
  from a ring-fenced wallet it funds, and settles with the client directly. If the
  wallet runs low, billing pauses and the data is kept, so nobody receives an
  unexpected charge. At the end of the engagement the partner hands the project
  over, and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES
and ZAR, by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog
API; RAD fees and the 87-credit daily estimate from
[radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore
projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for
the 30-day recovery window and what it says about Cloud Storage objects without soft
delete. Prices change; check each source before relying on a figure.

## 1. Overview

LangFlow runs as a single Python (FastAPI + React) web workload. The deployment wires
together a focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Python pods on port **7860**, 1 vCPU / 2 GiB by default, horizontally autoscaled |
| Database | Cloud SQL for PostgreSQL 15 | Required — LangFlow persists all flows, components, and credentials in Postgres |
| Object storage | Cloud Storage | A dedicated `data` bucket is provisioned by default; LangFlow's application state itself lives in PostgreSQL |
| Cache & queue | Redis (optional) | Not required by LangFlow; wired for forward compatibility only |
| Secrets | Secret Manager | Auto-generated `LANGFLOW_SECRET_KEY` and `LANGFLOW_SUPERUSER_PASSWORD`; database password |
| Ingress | Cloud Load Balancing | External LoadBalancer, optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** The database engine is fixed by the shared
  application layer (`database_type = "POSTGRES_15"`); selecting any other engine
  breaks startup.
- **`LANGFLOW_SECRET_KEY` is generated automatically** and stored in Secret Manager.
  It encrypts every stored credential embedded in a flow. It must never be rotated
  after first boot — rotating it permanently breaks all stored credentials, which
  then have to be re-entered in each flow.
- **The admin account is provisioned from a generated password.**
  `LANGFLOW_AUTO_LOGIN = "false"` turns on authentication; LangFlow creates the initial
  admin (`admin` by default) using the `LANGFLOW_SUPERUSER_PASSWORD` secret. Retrieve
  it from Secret Manager to log in.
- **The database connects via the Cloud SQL Auth Proxy sidecar** on `127.0.0.1`; the
  entrypoint composes `LANGFLOW_DATABASE_URL` over TCP with `sslmode=disable` (the
  proxy terminates TLS).
- **Session affinity is `ClientIP` by default.** LangFlow holds in-process session and
  flow-editor state; sticky routing keeps a client on the same pod.
- **A single pod by default** (`min_instance_count = 1`, `max_instance_count = 1`).
  GKE does not scale to zero; LangFlow's in-process state means a single replica is the
  safe default.
- **Flows and credentials live in PostgreSQL; uploaded files live on a block PVC.**
  `stateful_pvc_enabled = true` (the default) runs LangFlow as a StatefulSet with a
  per-pod PVC at `/data`, which the wrapper passes to LangFlow as `LANGFLOW_CONFIG_DIR` —
  the directory holding uploaded files. `stateful_fs_group = 1000` makes the PVC writable
  by LangFlow's non-root user. NFS is off by default. A `data` Cloud Storage bucket is
  also provisioned (`storage_buckets`).

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the LangFlow workload

LangFlow pods are scheduled on Autopilot, which bills for the CPU/memory the pods
actually request. Horizontal Pod Autoscaling sizes the deployment between the minimum
and maximum replica counts.

- **Console:** Kubernetes Engine → Workloads → select the LangFlow workload to see
  pods, revisions, and events. Kubernetes Engine → Services & Ingress shows the
  external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type
(Deployment vs StatefulSet) are managed.

### B. Cloud SQL for PostgreSQL 15

LangFlow stores all application data (flows, components, credentials, run history,
users) in a managed Cloud SQL for PostgreSQL 15 instance. Pods reach it privately
through the **Cloud SQL Auth Proxy** sidecar on `127.0.0.1`; no public IP is exposed.
On first deploy an initialization Job creates the application database, role, and
grants.

- **Console:** SQL → select the instance for connections, backups, flags, and metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT" --filter="name~langflow"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database name, user, and the Secret Manager secret holding the
password are all surfaced in the [Outputs](#5-outputs). For the connection model,
automated backups, and password rotation, see [App_GKE](App_GKE.md).

### C. Redis (optional — not used by LangFlow)

Redis is **disabled by default** and LangFlow does not require it; the `enable_redis`
inputs are wired for forward compatibility only. Leave `enable_redis = false` unless a
future feature needs it.

- **CLI (only if enabled):**
  ```bash
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- env | grep -i redis
  ```

### D. Secret Manager

Two secrets are generated automatically and stored in Secret Manager:
`LANGFLOW_SECRET_KEY` (encrypts all stored credentials) and
`LANGFLOW_SUPERUSER_PASSWORD` (the initial admin login password). They are delivered
to pods through the Secret Store CSI integration. The database password is managed
separately by the foundation.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~langflow"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

The database password secret name is in the [Outputs](#5-outputs). See
[App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### E. Networking & ingress

By default the workload is exposed through an external Cloud Load Balancing IP
(`service_type = LoadBalancer`). A custom domain with a Google-managed certificate can
be enabled, and a static IP can be reserved so the address survives redeploys.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and static IP details.

### F. Cloud Logging & Monitoring

Pod stdout/stderr flow to Cloud Logging; GKE and Cloud SQL metrics flow to Cloud
Monitoring. Optional uptime checks and alert policies are available.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. LangFlow Application Behaviour

- **First-deploy database setup.** An initialization Job runs `create-db-and-user.sh`
  using `postgres:15-alpine`. It waits for PostgreSQL, then idempotently creates the
  application role and database, sets ownership, and grants privileges on the database
  and `public` schema, then signals the Cloud SQL Auth Proxy sidecar to shut down
  (`POST /quitquitquit`) so the Job pod exits cleanly. It is safe to re-run.
- **Schema migrations on start.** LangFlow runs its **Alembic migrations on every
  container start**, so the tables are created and upgraded by the application itself —
  the `db-init` job only handles role/database/grants. Allow extra time on first boot.
- **`LANGFLOW_SECRET_KEY` is immutable after first boot.** It is generated once and
  written to Secret Manager. Changing it permanently breaks every stored credential
  embedded in a flow; they can no longer be decrypted. Only rotate during a planned
  maintenance window with a plan to re-enter credentials.
- **Initial admin account.** With `LANGFLOW_AUTO_LOGIN = "false"`, LangFlow creates the
  superuser (`admin` by default, set via `langflow_username`) using the
  `LANGFLOW_SUPERUSER_PASSWORD` secret. Retrieve the password and log in:
  ```bash
  gcloud secrets versions access latest \
    --secret=<langflow-password-secret> --project "$PROJECT"
  ```
- **Database URL is composed at runtime.** The entrypoint builds `LANGFLOW_DATABASE_URL`
  from the injected `DB_*` vars over TCP. On GKE `DB_HOST = 127.0.0.1` (the Auth Proxy
  sidecar) so `sslmode=disable` is used — do not set the DSN manually.
- **Health path.** Startup and liveness probes target **`/health`**, LangFlow's public
  liveness endpoint that returns `200` once the server is up. Allow time on first boot
  for the Alembic migrations before the pod becomes Ready.
- **Session affinity.** `session_affinity = ClientIP` keeps each client on the same pod
  — important because LangFlow keeps flow-editor state in-process.
- **Inspect job execution:**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<job-name>
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings
specific to or notable for LangFlow are listed; every other input is inherited from
[App_GKE](App_GKE.md) with its standard behaviour and defaults.

### Group 1 — Project & Identity

| Variable | Default | Description |
|---|---|---|
| `project_id` | _(required)_ | Target Google Cloud project. |
| `region` | `us-central1` | Region for the workload and regional resources. |

All other inputs follow standard App_GKE behaviour.

### Group 2 — Deployment Environment

| Variable | Default | Description |
|---|---|---|
| `tenant_id` | `demo` | Short suffix that makes resource names unique per environment. |
| `support_users` | `[]` | Emails granted project access and monitoring alerts. |
| `resource_labels` | `{}` | Labels applied to all resources for cost/ownership tracking. |

All other inputs follow standard App_GKE behaviour.

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `langflow` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `LangFlow` | Human-readable name shown in the Console. |
| `application_version` | `latest` | LangFlow image version tag; pins base image `1.10.2` when `latest`. Pin explicitly in production. |
| `langflow_username` | `admin` | Initial superuser (admin) username; the password is auto-generated in Secret Manager. |

All other inputs follow standard App_GKE behaviour.

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_image_source` | `custom` | LangFlow is built from the wrapped image via Cloud Build. |
| `min_instance_count` | `1` | Minimum replicas; GKE does not scale to zero. |
| `max_instance_count` | `1` | Keep at `1` — LangFlow holds in-process state. |
| `enable_vertical_pod_autoscaling` | `false` | Autopilot VPA for right-sizing. |
| `container_port` | `7860` | LangFlow listens on port 7860. |
| `container_resources` | `{ cpu_limit = "1000m", memory_limit = "2Gi" }` | Per-pod CPU/memory limits and requests. Raised from `1Gi` after a confirmed OOMKilled-during-boot bug — do not size below `2Gi`. |
| `timeout_seconds` | `300` | Maximum request duration (0–3600 seconds). |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar for connectivity. |
| `enable_image_mirroring` | `true` | Mirror the LangFlow base image into Artifact Registry before the custom build. |

All other inputs follow standard App_GKE behaviour.

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings merged over the LangFlow defaults. Do not set `LANGFLOW_SECRET_KEY`, `LANGFLOW_SUPERUSER_PASSWORD`, or `LANGFLOW_DATABASE_URL` here. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name (e.g. LLM provider API keys). |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency. |

All other inputs follow standard App_GKE behaviour.

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `gke_cluster_name` | `""` (auto-discovered) | Target Autopilot cluster (from Services_GCP). |
| `namespace_name` | `""` (auto-generated) | Kubernetes namespace for the workload. |
| `workload_type` | `null` | Resolves to `StatefulSet`, because `stateful_pvc_enabled` defaults to `true`. |
| `service_type` | `LoadBalancer` | How the Kubernetes Service is exposed. |
| `session_affinity` | `ClientIP` | Sticky routing for in-process flow-editor state. |
| `termination_grace_period_seconds` | `30` | Seconds to wait after SIGTERM before SIGKILL. |
| `enable_network_segmentation` | `false` | Create Kubernetes NetworkPolicy resources. |

All other inputs follow standard App_GKE behaviour.

### Group 7 — StatefulSet

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Keep on — the PVC at `stateful_pvc_mount_path` (`/data`) is LangFlow's config directory, where uploaded files live. Without the disk, and without NFS, LangFlow runs but every uploaded file is lost when the pod is replaced; files already on a disk you switch off are no longer found. |
| `stateful_pvc_size` / `stateful_pvc_mount_path` / `stateful_pvc_storage_class` | _(set)_ | Per-pod PVC sizing and mount; the mount path (default `/data`) is also passed as `LANGFLOW_CONFIG_DIR`. |
| `stateful_headless_service` / `stateful_pod_management_policy` / `stateful_update_strategy` | _(set)_ | StatefulSet behaviour (only if enabled). |

All other inputs follow standard App_GKE behaviour.

### Group 8 — Resource Quota

| Variable | Default | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Enforce a namespace ResourceQuota. |
| `quota_cpu_requests` / `quota_cpu_limits` | _(set)_ | CPU quota for the namespace. |
| `quota_memory_requests` / `quota_memory_limits` | _(set)_ | **Must use binary unit suffixes** (`4Gi`, `8192Mi`) — bare integers are treated as bytes. |

All other inputs follow standard App_GKE behaviour.

### Group 9 — Reliability Policies

| Variable | Default | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `false` | Enable to protect availability during node upgrades. |
| `pdb_min_available` | `1` | Minimum pods available during voluntary disruptions. |
| `enable_topology_spread` / `topology_spread_strict` | _(set)_ | Spread pods across zones/nodes. |

All other inputs follow standard App_GKE behaviour.

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe_config` | HTTP `/health` | Startup probe. Allow time for first-boot Alembic migrations. |
| `health_check_config` | HTTP `/health` | Liveness probe. |
| `uptime_check_config` | disabled (`enabled = false`, path `/`) | Optional Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Optional metric alert policies. |

All other inputs follow standard App_GKE behaviour.

### Group 11 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` job. |
| `cron_jobs` | `[]` | Scheduled Kubernetes CronJobs (none required by LangFlow). |
| `additional_services` | `[]` | Sidecar or helper services deployed alongside LangFlow. |

All other inputs follow standard App_GKE behaviour.

### Group 12 — CI/CD & Binary Authorization

Standard App_GKE Cloud Build / Cloud Deploy integration — see
[App_GKE](App_GKE.md). Key inputs: `enable_cicd_trigger`, `github_repository_url`,
`github_token`, `enable_cloud_deploy`, `enable_binary_authorization`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | NFS is off by default; uploaded files are on the block PVC. |
| `nfs_mount_path` | `/mnt/nfs` | Mount path inside the container (when NFS is enabled). |

All other inputs follow standard App_GKE behaviour.

### Group 14 — Cloud Storage & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Create GCS buckets defined in `storage_buckets`. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Buckets to provision — the default creates a dedicated `data` bucket. |
| `gcs_volumes` | `[]` | GCS Fuse volume mounts via the CSI driver. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(set)_ | Artifact Registry cleanup policy. |

All other inputs follow standard App_GKE behaviour.

### Group 15 — Redis Cache (optional)

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | Not used by LangFlow; wired for forward compatibility only. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | Redis connection settings (only if enabled). |

All other inputs follow standard App_GKE behaviour.

### Group 16 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixed — LangFlow requires PostgreSQL 15. |
| `application_database_name` | `langflowdb` | PostgreSQL database name. Immutable after first deploy. |
| `application_database_user` | `langflowuser` | Application database user. Immutable after first deploy. |
| `database_password_length` | `32` | Generated password length. |
| `enable_postgres_extensions` / `postgres_extensions` | off | Optional Postgres extensions. |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off | Zero-downtime DB password rotation. |

All other inputs follow standard App_GKE behaviour.

### Group 17 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron (UTC) of the backup: the CronJob `SERVICE-files-export` backs up the database, then the `/data` disk. |
| `backup_retention_days` | `7` | Retention; raise to 30–90 for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore from a backup on deploy. |
| `restore_data_keys` | `{}` | Only at the first deployment of a site you restore into: the keys of the site that made the backup. See below. |

**Keys after a restore.** Part of what this application keeps is stored under a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `LANGFLOW_SECRET_KEY`: the credentials and API keys saved in LangFlow (global variables, keys in flows). It is not in a backup made since this version; older ones hold it, see below. Each backup notes a fingerprint of it, and a restore into a site with another key stops before it changes anything and says how to go on. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { LANGFLOW_SECRET_KEY = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_GKE guide, "Keys after a restore".

**Older backups hold the key.** LangFlow writes its key in plain text into the file `secret_key` among its data, and backups made
before this version copied it. The key is in such an archive as `nfs_files/secret_key`, beside the
database: whoever can read the archive can open every credential saved in LangFlow. Backups made since leave this one file
out, and the log of the backup job says so; LangFlow makes the file again at its next start. For the older ones:

- See which archives hold it: `gcloud storage cat gs://BUCKET/backups/backup-TIME.tar.gz | tar -tz | grep nfs_files/secret_key`
- Limit who can read the backups bucket, and any place you copied an archive to.
- Make a new backup first. Then delete the older archives you no longer need:
  `gcloud storage rm gs://BUCKET/backups/backup-TIME.tar.gz`. A deleted archive can still be brought back for a while,
  because the bucket keeps deleted files. The backup job also removes archives older than `backup_retention_days`,
  but it always keeps the newest three.
- If somebody who should not have read an archive may have done so, change the passwords and tokens of the accounts
  saved in LangFlow. Do not change `LANGFLOW_SECRET_KEY` itself: what is saved under it could no longer be read.

**The backup holds the database and the disk.** LangFlow has a SQL database and a disk of its own
(`/data`, the uploaded files). `db-export` alone takes the database, not that disk. So there is one
schedule, the CronJob `SERVICE-files-export`: it backs up the database first, then takes a snapshot of
the disk and archives it. The two archives have the same name, `backups/backup-TIME.tar.gz` and
`disk-backups/backup-TIME.tar.gz`. The CronJob `SERVICE-db-export` stays, suspended; a job made from it
by hand backs up the database only. To back up now:
`kubectl -n NAMESPACE create job manual-1 --from=cronjob/SERVICE-files-export`. A restore into a new
site needs both archives in its backups bucket; the pod's first step `files-import` restores the disk
from the archive of the same name, and the pod does not start if it is missing (an empty object
`disk-backups/backup-TIME.none` lets it go on without the disk). See [App_GKE](App_GKE.md), Group 17.
Proven on Vaultwarden; not run on LangFlow.

All other inputs follow standard App_GKE behaviour.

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
| `network_tags` | `["nfsserver"]` | Node/pod network tags; `nfsserver` required when `enable_nfs = true`. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |

All other inputs follow standard App_GKE behaviour.

### Group 20 — Identity-Aware Proxy (IAP)

> **Warning:** Enabling IAP requires Google identity authentication for **all** inbound
> requests, including calls to LangFlow's programmatic API.

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in in front of LangFlow. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Required when IAP is enabled (sensitive). |

All other inputs follow standard App_GKE behaviour.

> A person allowed into one app with IAP also passes the Google sign-in of the other apps with IAP in the same project:
> have only one per project, or the same people in all. More in [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Group 21 — Cloud Armor

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attach a Cloud Armor (WAF) policy to the Ingress backend. |
| `admin_ip_ranges` | `[]` | CIDRs allowed privileged access. |
| `cloud_armor_policy_name` | `default-waf-policy` | Policy name. |
| `enable_cdn` | `false` | Enable Cloud CDN on the GKE Ingress backend. |

All other inputs follow standard App_GKE behaviour.

### Group 22 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter (requires `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | Access level CIDRs / dry-run mode. |
| `enable_audit_logging` | `false` | Detailed Cloud Audit Logs. |

All other inputs follow standard App_GKE behaviour.

---

## 5. Outputs

These values are returned on a successful deployment and are the quickest way to
locate and explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Kubernetes Service name. |
| `namespace` | Namespace the workload runs in. |
| `service_cluster_ip` | In-cluster ClusterIP. |
| `stage_service_cluster_ips` | Map of ClusterIPs for stage-specific services. |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `service_url` | URL to reach LangFlow. |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` | Application database name. |
| `database_user` | Application database user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint (127.0.0.1 via the Auth Proxy) / port. |
| `storage_buckets` | Created Cloud Storage buckets (the `data` bucket by default). |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `initialization_jobs` / `db_import_job` | Names of the setup and (optional) import jobs. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details (repo, trigger, registry). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | CI/CD GitHub details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `kubernetes_ready` | Whether the cluster/workload is ready. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |
| `admin_password_secret` | Secret Manager secret with the generated first password of the administrator (user name: langflow_username, default admin). |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_GKE](App_GKE.md) foundation engine plus a `validation.tf` guard that checks values *and combinations* at plan time — `min_instance_count > max_instance_count`, Redis enabled without a host source, IAP with no OAuth credentials, and `enable_cloudsql_volume = true` with `database_type = "NONE"`. Invalid configuration fails the **plan** with a clear, named error before any resource is created, so most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `LANGFLOW_SECRET_KEY` (auto-generated) | Never rotate after first boot | Critical | Rotating it permanently breaks every stored credential embedded in a flow — they cannot be decrypted and must be re-entered. |
| `application_database_name` / `application_database_user` | Set once | Critical | Immutable after first deploy; renaming recreates the DB/user and destroys all flows and credentials. |
| `database_type` | `POSTGRES_15` | Critical | LangFlow requires PostgreSQL 15; any other engine breaks startup. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid backup source fails the import job. Without the disk archive of the same name the pod does not start; on a site in use the restore step stops, because it never unpacks over files. |
| `quota_memory_requests` / `_limits` | binary units (`4Gi`, `8192Mi`) | Critical | Bare integers are bytes and block all pod scheduling in the namespace. |
| `LANGFLOW_SUPERUSER_PASSWORD` (auto-generated) | Retrieve from Secret Manager | High | This is the admin login; losing it means no way to sign in until it is reset. |
| `max_instance_count` | `1` | High | LangFlow keeps in-process session/flow state; scaling beyond 1 splits state across pods and causes inconsistent behaviour. |
| `session_affinity` | `ClientIP` | High | Without stickiness, requests route to different pods, disrupting the in-process flow editor. |
| `min_instance_count` | `1` | High | GKE requires min ≥ 1; the validation guard rejects values above `max_instance_count`. |
| `enable_cloudsql_volume` | `true` | High | The Auth Proxy sidecar is required for PostgreSQL connectivity; disabling it with a real database breaks all connections. |
| `container_port` | `7860` | High | LangFlow listens on 7860; a mismatched port fails all health probes. |
| `enable_iap` | only when API auth not needed externally | High | IAP puts Google sign-in in front of the whole service, including its programmatic API. |
| `container_resources.memory_limit` | ≥ `2Gi` | High | Confirmed OOMKilled-during-boot below 2 GiB — LangFlow loads all components and seeds starter projects before the server binds; `1Gi` killed the pod right as it was coming up. |
| `enable_pod_disruption_budget` | `true` | Medium | Disabling allows GKE to evict all pods simultaneously during maintenance. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC-SC, backups, and image building — see **[App_GKE](App_GKE.md)**. LangFlow-specific
application configuration shared with the Cloud Run variant is described in
**[LangFlow_Common](LangFlow_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: LangFlow on GKE Autopilot](../labs/LangFlow_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [LangFlow on Google Cloud Run](LangFlow_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [LangFlow Common — Shared Application Configuration](LangFlow_Common.md) — the configuration shared by both deployment targets.
