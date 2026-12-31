---
title: "Apache Superset on GKE Autopilot"
description: "Configuration reference for deploying Apache Superset on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Apache Superset on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Superset_GKE.png" alt="Apache Superset on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Apache Superset is an open-source data exploration and visualisation platform trusted
by organisations worldwide. This module deploys Superset on **GKE Autopilot** on top
of the [App_GKE](App_GKE.md) foundation, which provisions and manages the shared
Google Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services Superset uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics common to
every GKE application — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor,
IAP, Binary Authorization, VPC Service Controls, backups, and the deployment lifecycle
— refer to the [App_GKE foundation guide](App_GKE.md) rather than repeating them here.

---

## What Superset costs on RAD, and how that compares

**Superset on RAD's GKE Autopilot module costs about US$129.18 a month in a Google Cloud project you own, with a one-time 175-credit module fee (US$17.50, or 157.5 credits in a RAD-managed project, 10% lower).** GKE suits Superset that needs to sit beside other Kubernetes workloads or run a larger pod continuously; for the lowest cost, the [Cloud Run module](Superset_CloudRun.md) runs the same Superset for about US$83.31 a month instead, with a lower module fee to match. If you only need Superset occasionally — a reporting cycle, an analytics trial — a RAD-managed project can be deleted and restored within 30 days at no extra charge instead of paying for it to sit idle. See **Pause it for free**, below. Figures are as at 8 October 2026; sources are listed at the end of this section.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 175 credits (US$17.50 at the top-up price) | 157.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$129.18 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **137 credits a day**, about 4,110 a month (about US$411 at the top-up price; estimated from Google list prices, and including the cluster fee) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database and network are shared by every application in the project, so a second application does not add a second set of them.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 2x vCPU / 2 GiB | US$72.16 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| Cloud NAT and networking | US$5.00 |
| Cloud Storage (add-ons, backups) | US$1.00 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **US$129.18** |

### How it compares

- **Preset**, the managed hosting company founded by Superset's creator, charges **$20/user/month billed annually** (or $25/user/month monthly) on its Professional plan for unlimited users and workspaces, after a free Starter tier for up to 5 users (source: [preset.io/pricing](https://preset.io/pricing/)). A five-analyst team on Preset Professional runs $100-125/month before any add-ons; RAD's own-project figure is a flat infrastructure cost that does not move with headcount.
- A self-managed comparison: Hetzner CPX22 (2 vCPU/4GB) runs about $24/month, a DigitalOcean 2 vCPU/4GB Droplet is the same $24/month, and a GCP Compute Engine e2-standard-2 (2 vCPU/8GB) is about $49/month — cheaper, but Superset also needs a managed database, its own backups, and the shared cluster overhead you would then run by hand.
- Superset's own licensing is free either way — the comparison here is per-seat managed hosting (Preset) against flat infrastructure (RAD), not software cost.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Superset runs in a project RAD manages for you, deleting the whole project unlinks its billing first, then asks Google to delete the project outright — Google's own 30-day recoverable soft delete. Unlike deleting one module, this does not tear down Cloud SQL or the compute resource one by one: the whole project simply stops, and nothing is charged while it waits, because billing is already unlinked.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

Restoring, within 30 days and only by the project's owner, asks Google to undelete the project and reattaches its billing account, then asks you to run Update on each deployment to confirm everything came back. Because nothing was individually destroyed, that Update finds the same resources already there — it is a check, not a rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.

What this needs: you must own the project (not one RAD only manages billing for), you must restore it yourself within 30 days — after that Google deletes it for good — and restoring is admitted like creating a new project, so your purchased credit balance must still clear the tier's floor (100 credits for the sandbox tier most study/demo use fits). Google says most services are fully working again within 36 hours of a restore.

One real gap: nightly backups are written to a bucket inside the project, and that bucket keeps deleted objects for only 7 days (Cloud Storage soft delete, as the module sets it), so do not count on it once you delete the project — even though the project itself is recoverable for 30 days. If you have built dashboards or saved datasets you want to keep, copy a backup out (to Google Drive, or a bucket outside the project) before deleting. For a default install with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

In your own project, or once the 30-day restore window has passed, the alternative is to delete Superset outright and redeploy it later. A redeploy costs the module fee again (builds are included) — 175 credits (US$17.50) in your own project, or 157.5 credits in a RAD-managed one.

Deleting saves money only once Superset would otherwise sit unused long enough to clear that redeploy cost against its own daily running cost — against the own-project total above (about US$4.31 a day), that works out to about 5 days or more, or about 2 days or more in a RAD-managed one (137 credits a day). Most of the running cost here is the database and the GKE pod; they stop only when nothing else in the project uses them, so deleting Superset while something else shares the project saves only this app's own compute part.

Keep data first: nightly backups go to a bucket inside the deployment and are deleted with it, so copy the latest backup out before deleting if you want to keep it.

### Lab sessions and Managed Environments

- **Lab sessions, for training:** a trainer runs a session for a class. Each participant gets the app in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own. Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies:** a partner runs the app for a client from a ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low, billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the partner hands the project over and the deployments become the client's own.
- Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR, by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; [radmodules.dev/pricing](https://radmodules.dev/pricing) for RAD's own fees and daily-credit estimates; [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanics; [preset.io/pricing](https://preset.io/pricing/) for Preset's hosted Superset plans.

## 1. Overview

Superset runs as a Python/Gunicorn web workload. The deployment wires together a
focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Python/Gunicorn pods, 2 vCPU / 2 GiB by default, horizontally autoscaled |
| Database | Cloud SQL for PostgreSQL 15 | Required — stores dashboards, charts, datasets, and user settings |
| Object storage | Cloud Storage | A dedicated data bucket provisioned automatically |
| Cache & async queries | Redis | Optional and disabled by default; recommended for production multi-user deployments |
| Secrets | Secret Manager | Auto-generated `SUPERSET_SECRET_KEY` and database password |
| Ingress | Cloud Load Balancing | External LoadBalancer, optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is required.** Superset uses it as its metadata database for all
  dashboards, charts, datasets, and role definitions. MySQL is not supported.
- **`SUPERSET_SECRET_KEY` is auto-generated.** A 50-character random key is generated
  and stored in Secret Manager. It signs Flask sessions — rotating it invalidates all
  active user sessions. Treat it as immutable after the first deploy.
- **Two-phase initialisation runs automatically.** A `db-init` job creates the
  PostgreSQL database and user; then an `app-init` job runs schema migrations and
  creates the admin user. Both run on every deploy but are idempotent.
- **Session affinity is `ClientIP`.** Superset's Flask sessions benefit from sticky
  routing so requests from the same browser reach the same pod.
- **Redis is optional and disabled by default.** Without it only the web server runs:
  asynchronous queries are not available, and each web process keeps its own cache in
  memory. With `enable_redis = true` each container also runs a Celery worker.
- The health probe targets **`/health`** — Superset's Gunicorn readiness endpoint.

---


**Its own Redis databases.** On the tenant's shared Redis this site uses its own block of ten
databases; the platform gives the first as `RAD_REDIS_DATABASE`. Until 2026-12-26 it used
databases 0 and 1, which every other site of this app in the tenant used too, so one site could
read the other's cache and take its queued jobs. At the first update after that date the site
moves to its own databases, and what was in the old one is left behind, once: users may have to
sign in again, and a job that was waiting at that moment does not run. With `redis_host` set
(a Redis of your own) nothing changes.

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the Superset workload

Superset pods are scheduled on Autopilot, which bills for the CPU/memory the pods
actually request. Horizontal Pod Autoscaling sizes the deployment between the minimum
and maximum replica counts.

- **Console:** Kubernetes Engine → Workloads → select the Superset workload to see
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

Superset stores all metadata (dashboards, charts, datasets, users, roles, database
connections) in a managed Cloud SQL for PostgreSQL 15 instance. Pods connect privately
through the **Cloud SQL Auth Proxy** sidecar over a Unix socket, so no public IP is
exposed. On first deploy the `db-init` job creates the application database and user,
and the `app-init` job runs `superset db upgrade` to apply the schema.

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

### C. Cloud Storage

A dedicated **Cloud Storage** bucket is provisioned automatically for Superset data
exports and chart outputs. The workload service account is granted
access automatically.

- **Console:** Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/          # bucket name is in the Outputs
  ```

See [App_GKE](App_GKE.md) for GCS Fuse mounts and CMEK options.

### D. Redis cache and async query engine

Redis is optional (`enable_redis`, off by default). When it is on, it holds the dashboard
and query caches, and it is the queue of asynchronous SQL Lab queries, thumbnails and
cache warming. Each container then runs a Celery worker next to the web server, which
takes this work from the queue. The start script watches both; if one ends, the container
restarts. The worker is part of the same container, so there are no separate worker
pods and no separate autoscaler for them. Allow 1 GiB of memory on top.

To use asynchronous queries, also switch on **Asynchronous query execution** on the
database connection in Superset. Without Redis, all queries run synchronously and occupy
Gunicorn workers.

Alerts & Reports (scheduled reports, dashboards by e-mail) are not available, with or
without Redis. They need a browser, which the image does not have, and no beat process runs.

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager

The `SUPERSET_SECRET_KEY` and the database password are stored as Secret Manager
secrets and injected into pods at runtime; plaintext never appears in configuration.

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

Pod stdout/stderr flows to Cloud Logging; GKE and Cloud SQL metrics flow to Cloud
Monitoring. An optional uptime check against `/health` and optional alert
policies are available (disabled by default).

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Superset Application Behaviour

- **First-deploy database setup.** The `db-init` job creates the Superset database and
  user idempotently before the application starts. It runs with `postgres:15-alpine`
  and shuts down the Cloud SQL Auth Proxy sidecar via `quitquitquit` on completion.
- **Schema migrations on every deploy.** The `app-init` job runs `superset db upgrade`
  on each deploy, applying any pending Flask-AppBuilder and Superset schema changes
  automatically. This job then creates or updates the admin user with
  `superset fab create-admin`, and finally runs `superset init` to load default roles
  and permissions.
- **Startup sequence.** The `app-init` job depends on `db-init` completing
  successfully. Its 30-minute timeout accommodates slow first-run migrations on large
  or complex schemas. The startup probe allows up to 180 seconds (60 s initial delay,
  12 failure thresholds at 10 s intervals) for the Gunicorn worker pool to come up.
- **Flask secret key.** `SUPERSET_SECRET_KEY` signs Flask sessions and encrypts
  database connection credentials stored in Superset's metadata. Changing it after the
  first deploy invalidates all sessions and makes stored credentials unreadable. The
  key is auto-generated as a 50-character random string in Secret Manager.
- **Asynchronous queries.** With `enable_redis = true` each container runs a Celery worker
  that takes asynchronous SQL Lab queries, thumbnails and cache warming from the queue in
  Redis. Without Redis only the web server runs and asynchronous queries are not available.
- **No Alerts & Reports.** Scheduled reports and e-mailed dashboards do not run in this
  module: the image has no browser and there is no beat process.
- **Health path.** Readiness/liveness probes target `/health`, which returns HTTP 200
  when the Gunicorn worker pool is ready.
- **Admin login.** The user name is `admin`, unless you set `SUPERSET_ADMIN_USERNAME`. The
  first password is generated and stored in the Secret Manager secret named by the output
  `admin_password_secret`. Change it after the first sign-in.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Superset are listed; every other input is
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
| `application_name` | `superset` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `Apache Superset` | Friendly name shown in the Console. |
| `application_description` | _(set)_ | Workload description annotation. |
| `application_version` | `latest` | Superset release to run, as an exact tag of its image. `latest` means the tested release `6.1.0`, so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_resources` | `{ cpu_limit = "2000m", memory_limit = "2Gi" }` | CPU and memory per pod; 2 vCPU / 2 GiB minimum for Superset. |
| `container_port` | `8088` | Superset/Gunicorn listens on port 8088. |
| `container_image_source` | `custom` | `custom` builds the bundled Dockerfile (required for psycopg2); `prebuilt` uses an existing image. |
| `min_instance_count` | `1` | Minimum replicas. Keep ≥ 1 to avoid cold-start delays. |
| `max_instance_count` | `5` | Maximum replicas (autoscaler ceiling). |
| `timeout_seconds` | `600` | Request timeout; extended for long-running SQL queries. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar for socket connections. |
| `enable_vertical_pod_autoscaling` | `false` | Let Autopilot tune resource requests automatically. |

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. `SUPERSET_SECRET_KEY` is injected automatically. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | How the Service is exposed. |
| `session_affinity` | `ClientIP` | Sticky routing recommended for Superset Flask sessions. |
| `workload_type` | `null` | Auto-resolves to StatefulSet when per-pod storage is enabled. |
| `network_tags` | `['nfsserver']` | Node/pod tags for firewall rules. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |

### Group 7 — StatefulSet

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Enable PVC templates in a StatefulSet. Superset does not require per-pod storage. |
| `stateful_pvc_size` | `10Gi` | Storage size for each PVC when enabled. |
| `stateful_pvc_mount_path` | `/data` | Container mount path for the PVC. |
| `stateful_pvc_storage_class` | `standard-rwo` | Kubernetes StorageClass for PVCs. |

### Group 8 — Resource Quota

| Variable | Default | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Cap namespace CPU/memory/object counts. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Must use binary units (`4Gi`, `8192Mi`)** — bare integers are read as bytes and block all scheduling. |

### Group 9 — Reliability Policies

| Variable | Default | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `false` | Protect availability during node upgrades. |
| `pdb_min_available` | `1` | Raise `min_instance_count` above 1 if you need eviction headroom. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe_config` | HTTP `/health`, 60 s delay, 12 failures | Allows up to 180 s for the Gunicorn worker pool to initialise. |
| `health_check_config` | HTTP `/health`, 60 s delay | Liveness probe. |
| `uptime_check_config` | disabled, `/health` | Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Optional metric alert policies. |

### Group 11 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in two-phase db-init + app-init pipeline. |
| `cron_jobs` | `[]` | Recurring CronJobs — useful for cache warmup or report generation. |
| `additional_services` | `[]` | Sidecar or helper GKE services (e.g. Celery workers). |

### Group 12 — CI/CD & GitHub Integration

Standard App_GKE Cloud Build / Cloud Deploy integration — see
[App_GKE](App_GKE.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | Shared Filestore volume. Superset does not require NFS — state lives in PostgreSQL. |
| `nfs_mount_path` | `/mnt/nfs` | Mount path inside the container if NFS is enabled. |

### Group 14 — Cloud Storage & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provision the data bucket. |
| `storage_buckets` / `gcs_volumes` | _(set)_ | Additional buckets / GCS Fuse mounts. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 15 — Redis Cache

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | Enable Redis for the caches and for the queue of asynchronous work; each container then runs a Celery worker. Recommended for production. Allow 1 GiB more memory. Measured on Cloud Run with a few queries: about 1.1 GiB for the web server and the worker together. |
| `redis_host` | `""` | Redis hostname or IP. Empty uses the Redis on the tenant's NFS server. |
| `redis_port` | `"6379"` | Redis port (string in the GKE variant). |
| `redis_auth` | `""` | Optional Redis authentication password (sensitive). |

### Group 16 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixed — do not change. Superset requires PostgreSQL. |
| `application_database_name` | `superset_db` | Database name. Immutable after first deploy. |
| `application_database_user` | `superset_user` | Application user. Immutable after first deploy. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` | `false` | Zero-downtime DB password rotation. |

### Group 17 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise to 30–90 for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` | restore options | Restore from a backup on deploy. |
| `restore_data_keys` | `{}` | Only at the first deployment of a site you restore into: the keys of the site that made the backup. See below. |

**Keys after a restore.** Part of what this application keeps is stored under a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `SUPERSET_SECRET_KEY`: the passwords of the database connections saved in Superset. It is not in a backup. Each backup notes a fingerprint of it, and a restore into a site with another key stops before it changes anything and says how to go on. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { SUPERSET_SECRET_KEY = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_GKE guide, "Keys after a restore".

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
| `enable_iap` | `false` | Require Google sign-in in front of Superset. |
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
| `cloud_armor_policy_name` | _(set)_ | Policy name. |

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
| `stage_service_cluster_ips` | Map of ClusterIPs for stage-specific services. |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `service_url` | URL to reach Superset. |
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
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details. |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | GitHub repo details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `kubernetes_ready` | Whether the cluster/workload is ready. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |
| `admin_password_secret` | Secret Manager secret holding the initial Superset admin password for user 'admin'. |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `SUPERSET_SECRET_KEY` (auto-generated) | immutable after first deploy | Critical | Changing the key invalidates all active sessions and makes stored database connection credentials in Superset's metadata permanently unreadable. |
| `database_type` | `POSTGRES_15` | Critical | Superset requires PostgreSQL; changing breaks startup. |
| `enable_cloudsql_volume` | `true` | Critical | Disabling removes the Auth Proxy sidecar; all PostgreSQL connections fail. |
| `application_database_name` / `_user` | set once | Critical | Immutable after first deploy; renaming recreates the DB/user and destroys all dashboards and metadata. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. |
| `quota_memory_requests` / `_limits` | binary units | Critical | Bare integers are bytes and block all pod scheduling. |
| `enable_redis` | `true` for production | Medium | Without Redis no Celery worker runs: asynchronous queries are not available, and each web process keeps its own cache. Alerts & Reports are not available either way. |
| `redis_host` | set explicitly | High | Empty uses the Redis on the tenant's NFS server. A wrong address leaves the caches and the queue without a server. |
| `container_resources.memory_limit` | `2Gi` minimum | High | Under 1 GiB Gunicorn workers are OOM-killed during query execution. With `enable_redis = true` allow 1 GiB on top for the Celery worker. |
| `container_resources.cpu_limit` | `2000m` | High | Under 1000m the app-init migration job may time out in its 30-minute window. |
| `min_instance_count` | `1` | High | `0` causes scale-to-zero. While no pod runs, nothing takes asynchronous work from the queue. |
| `session_affinity` | `ClientIP` | High | Without stickiness, Flask session state is lost between requests on multi-replica deployments. |
| `startup_probe_config.failure_threshold` | `12` or higher | High | Reducing too far causes GKE to kill pods before Superset finishes database migrations. |
| `application_version` | `latest` (`6.1.0`) or an exact tag | Medium | Superset release to run, as an exact tag of its image. `latest` means the tested release `6.1.0`, so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. |
| `enable_iap` / `enable_cloud_armor` | enable for production | Medium | Without them, the Superset login form is publicly reachable. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |
| `pdb_min_available` vs `min_instance_count` | leave headroom | Medium | `1`/`1` can stall node upgrades. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC-SC, backups, and image mirroring — see **[App_GKE](App_GKE.md)**. Superset-specific
application configuration shared with the Cloud Run variant is described in
**[Superset_Common](Superset_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Superset on GKE Autopilot](../labs/Superset_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Apache Superset on Google Cloud Run](Superset_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [Superset Common — Shared Application Configuration](Superset_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [ClickHouse on GKE Autopilot](ClickHouse_GKE.md), [Kestra on GKE Autopilot](Kestra_GKE.md), [Metabase on GKE Autopilot](Metabase_GKE.md) in the **Analytics Warehouse** solution.
