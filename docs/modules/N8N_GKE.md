---
title: "n8n on GKE Autopilot"
description: "Configuration reference for deploying n8n on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# n8n on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/N8N_GKE.png" alt="n8n on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

n8n is a fair-code workflow automation platform that connects APIs, databases, and
services with a visual node editor. This module deploys n8n on **GKE Autopilot**
on top of the [App_GKE](App_GKE.md) foundation, which provisions and manages the
shared Google Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services n8n uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics that are
common to every GKE application — Workload Identity, ingress, autoscaling, CI/CD,
Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the
deployment lifecycle — refer to the [App_GKE foundation guide](App_GKE.md) rather
than repeating them here.

---

## What N8N costs on RAD, and how that compares

**Running N8N in your own GCP project costs about $149.81/month in Google Cloud charges; RAD's module fee is a one-time 300 credits (or 270 credits in a RAD-managed project), covering setup and support -- not the ongoing cloud bill, which Google bills you directly in your own project or RAD meters hourly in credits in a RAD-managed one.**
If a lower running cost matters more than the deployment target, see the Cloud Run guide for the lower-cost option; otherwise, if you deploy into a RAD-managed project you can pause the whole thing for free when you are not using it -- see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below.

### What you pay on RAD

| | Your own project | RAD-managed project |
|---|---|---|
| Module fee | 300 credits, once | 270 credits, once (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | ~$149.81/month, billed to your own billing account at Google's list price | ~146 credits/day, metered hourly by RAD at list price plus margin |

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| GKE Autopilot pod, 2x vCPU / 4 GiB | $79.35 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | $51.02 |
| NFS/cache file server (small VM) | $13.43 |
| Cloud NAT and networking | $5.00 |
| Cloud Storage (add-ons, backups) | $1.00 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~$73 |
| **Total** | **$149.81** |

### How it compares

- n8n's own official managed cloud (n8n Cloud) starts at **€20/month** billed annually for the Starter plan (2,500 workflow executions) (source: https://n8n.io/pricing), run by the project itself with no infrastructure to operate -- the comparison that matters here is less the sticker price and more whether you want the vendor's own cloud or your own GCP project with RAD managing it.
- Running it yourself on a bare VPS is still the cheapest cash option -- Hetzner CPX22 (2 vCPU/4GB) runs about **$24/month**, a DigitalOcean 2 vCPU/4GB Droplet is also **$24/month**, and a GCP Compute Engine e2-standard-2 (2 vCPU/8GB) is about **$49/month** -- plus the admin's own time for backups, security patches and upgrades, which RAD's managed Cloud SQL, Secret Manager and monitoring cover for you -- but RAD's price is never meant to beat a VPS, only to replace the admin time a VPS still needs.
- Either way, this is a team's workflow-automation backbone, so the running cost above is what actually drives the bill, not the module fee -- and that running cost is the one you can pause (see below).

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
to delete N8N outright and redeploy it later. A redeploy costs the module fee again (builds are included) -- 300 credits.

Deleting saves money only once N8N would otherwise sit unused long enough to clear that
redeploy cost against its own daily running cost -- against the own-project total above, that
works out to about 6 days or more. Most of the running cost here is usually the database and the shared file/cache VM; they stop only when nothing else in the project uses them, so deleting this app while something else shares the project saves only this app's own compute part.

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

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; radmodules.dev/pricing for RAD's own fees and daily-credit estimates; https://cloud.google.com/resource-manager/docs/delete-restore-projects for the pause/restore mechanics; https://n8n.io/pricing for the named competitor's price.

## 1. Overview

n8n runs as a Node.js workload. The deployment wires together a focused set of
Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Node.js pods, 2 vCPU / 4 GiB by default, horizontally autoscaled |
| Database | Cloud SQL for PostgreSQL 15 | Required — n8n uses PostgreSQL for all workflow and credential data |
| Shared files | Filestore (NFS) | Binary file data shared across all replicas; also serves as the default Redis endpoint |
| Object storage | Cloud Storage | A dedicated data bucket |
| Queue & coordination | Redis | Address passed to n8n; used only if you set up queue mode yourself |
| Secrets | Secret Manager | Auto-generated encryption key, password of the first owner, and SMTP password placeholder |
| Ingress | Cloud Load Balancing | External LoadBalancer, optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** The database engine is fixed; selecting any other
  engine or `NONE` breaks startup.
- **One copy of n8n runs.** Without queue mode, several copies can run the same trigger more
  than once: with two copies, n8n 2.4.7 ran every schedule twice. The module therefore runs one
  replica unless `environment_variables` sets `EXECUTIONS_MODE = "queue"`.
- **The first owner is created for you.** The `n8n-prepare` job creates it from `admin_email`
  and a generated password before the site is public. Read the password from the secret named in
  the `admin_password_secret` output. A site that already has an owner is not changed.
- **`/metrics` is off.** It has no sign-in, so it would be public. Set `N8N_METRICS = "true"` in
  `environment_variables` only if the site is not reachable from the internet.
- **The encryption key is irreplaceable.** `N8N_ENCRYPTION_KEY` is generated once
  and stored in Secret Manager. All workflow credentials are encrypted with it. If
  the key is rotated or deleted, every saved credential becomes permanently
  unreadable.
- **Session affinity is `ClientIP`.** The editor uses WebSockets, so requests from
  a browser are pinned to one pod.
- **`WEBHOOK_URL` and `N8N_EDITOR_BASE_URL` are pre-set** to the expected service
  URL before deployment so webhooks resolve correctly from first start.
- The **SMTP password** secret is seeded with a dummy value; update it in Secret
  Manager before configuring email sending.

---


**Its own Redis databases.** On the tenant's shared Redis this site uses its own block of ten
databases; the platform gives the first as `RAD_REDIS_DATABASE`. Until 2026-12-26 it used
database 0, which every other site of this app in the tenant used too, so one site could
read the other's cache and take its queued jobs. At the first update after that date the site
moves to its own databases, and what was in the old one is left behind, once: users may have to
sign in again, and a job that was waiting at that moment does not run. With `redis_host` set
(a Redis of your own) nothing changes.

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the n8n workload

n8n pods are scheduled on Autopilot, which bills for the CPU/memory the pods
actually request. Horizontal Pod Autoscaling sizes the deployment between the
minimum and maximum replica counts. Session affinity pins editor sessions to a
single pod.

- **Console:** Kubernetes Engine → Workloads → select the n8n workload to see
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

n8n stores all workflow definitions, execution history, and encrypted credentials
in a managed Cloud SQL for PostgreSQL 15 instance. Pods reach it privately through
the **Cloud SQL Auth Proxy** sidecar over a Unix socket, so no public IP is
exposed. The `entrypoint.sh` script translates the platform-injected `DB_*`
variables to n8n-native `DB_POSTGRESDB_*` variables at runtime. On first deploy an
initialization Job creates the application database and user.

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

Binary files uploaded to or produced by workflows are written to a **Filestore
(NFS)** share mounted into every pod so all replicas see the same data
(`N8N_DEFAULT_BINARY_DATA_MODE=filesystem`). The NFS host IP also serves as the
default Redis endpoint when no explicit `redis_host` is configured. A dedicated
**Cloud Storage** bucket is provisioned for broader data persistence.

- **Console:** Filestore → Instances for the NFS share; Cloud Storage → Buckets for
  the data bucket.
- **CLI:**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/          # bucket name is in the Outputs
  # Confirm the share is mounted inside a pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- df -h | grep -i nfs
  ```

See [App_GKE](App_GKE.md) for NFS provisioning, GCS Fuse, and CMEK options.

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
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager

The n8n encryption key and the SMTP password placeholder are stored as Secret
Manager secrets and injected into pods at runtime; plaintext never appears in
configuration. The database password is managed separately by the foundation.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  # Update the SMTP password with the real credential:
  echo -n "my-real-smtp-password" | \
    gcloud secrets versions add <smtp-secret-name> --data-file=- --project "$PROJECT"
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

## 3. n8n Application Behaviour

- **First-deploy database setup.** An initialization Job (`db-init`) uses
  `postgres:15-alpine` to create the n8n database and user and grants privileges
  before the application starts. It is idempotent and safe to re-run.
- **Environment variable translation.** `entrypoint.sh` maps `DB_HOST`,
  `DB_NAME`, `DB_USER`, and `DB_PASSWORD` (injected by the platform) to the
  n8n-native `DB_POSTGRESDB_*` equivalents at container startup. The Cloud SQL
  Auth Proxy socket path is rewritten to a symlink that PostgreSQL drivers can
  locate.
- **Owner account.** `n8n-prepare` runs after `db-init` and creates the first owner if the site
  has none. After that, n8n manages the password; changing the secret does not change it.
- **Version updates.** Changing `application_version` builds an image with that n8n release, and
  n8n upgrades its database at the first start. Back up the database first: n8n does not support
  going back to an older release on an upgraded database.
- **Webhook URL stability.** `WEBHOOK_URL` and `N8N_EDITOR_BASE_URL` are set to
  the predicted service URL before deployment. If the external IP or custom domain
  changes, these values must be updated and the workload redeployed.
- **Binary data storage.** `N8N_DEFAULT_BINARY_DATA_MODE=filesystem` directs n8n
  to write binary files (attachments, downloads) to the NFS-mounted filesystem
  rather than the database, which is required for multi-replica deployments.
- **Health path.** Readiness/liveness probes target the n8n root (`/`), which
  returns HTTP 200 only once the application and database connection are fully
  initialised. The startup probe allows 120 seconds for first-boot setup.
- **Encryption key criticality.** `N8N_ENCRYPTION_KEY` encrypts all workflow
  credentials stored in the database. The key is generated once; if it changes, all
  saved credentials (API keys, passwords, tokens) become permanently unreadable.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for n8n are listed; every other input is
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
| `application_name` | `n8n` | Base name for resources. Do not change after first deploy. |
| `display_name` | `N8N Workflow Automation` | Friendly name shown in the Console. |
| `description` | _(set)_ | Workload description annotation. |
| `application_version` | `2.49.9` | The n8n release to install: an exact version, 2.4.7 or newer. `latest` installs 2.49.9. |
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `cpu_limit` | `2000m` | CPU per pod; 2 vCPU recommended for n8n workflow execution. |
| `memory_limit` | `4Gi` | Memory per pod. |
| `min_instance_count` | `1` | Minimum replicas. Keep 1: schedules and polling run inside the pod. |
| `max_instance_count` | `1` | Used only with `EXECUTIONS_MODE = "queue"`; otherwise one copy runs. |
| `container_port` | `5678` | n8n listens on port 5678. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar for socket connections. |
| `enable_image_mirroring` | `true` | Mirror the n8n image into Artifact Registry before deploy. |
| `timeout_seconds` | `300` | Max request duration in seconds. |

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | SMTP placeholder defaults | Extra non-secret settings. Core `N8N_*` and `DB_TYPE` values are set automatically. The default map includes `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SSL`, and `EMAIL_FROM` as empty/placeholder values ready to override with real credentials. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency (~30 days). |

**Mail.** Fill in `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_SSL` and `EMAIL_FROM` in `environment_variables`; the start
script hands them to n8n under n8n's own names (`N8N_SMTP_*`). `SMTP_SSL` is `true` for port 465 and `false` for port 587,
where n8n switches to encryption by itself. `EMAIL_FROM` is needed when the user name is no mail address (SendGrid: `apikey`). Google Cloud blocks port 25 to outside servers. The password is `SMTP_PASSWORD`
(as a reference in `secret_environment_variables`) or a new version of the secret behind `N8N_SMTP_PASS`. Whoever sets
`N8N_SMTP_HOST` uses n8n's own names for all of them, and the names above are then ignored.

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | How the Service is exposed. |
| `session_affinity` | `ClientIP` | Sticky routing required for n8n's WebSocket editor sessions. |
| `workload_type` | `null` | Auto-resolves to StatefulSet when per-pod storage is enabled. |
| `network_tags` | `['nfsserver']` | Node/pod tags; `nfsserver` is required for NFS connectivity. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `gke_cluster_name` | `""` | Leave empty for auto-discovery. |
| `namespace_name` | `""` | Leave empty to auto-generate. |
| `configure_service_mesh` | `false` | Enable Istio injection for the namespace. |
| `termination_grace_period_seconds` | `30` | Seconds to wait after SIGTERM before SIGKILL. |

### Group 7 — StatefulSet

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Enable PVC templates in the StatefulSet. Setting `true` auto-selects StatefulSet workload type. |
| `stateful_pvc_size` | `10Gi` | Storage size per PVC. |
| `stateful_pvc_mount_path` | `/data` | Mount path inside the container. |
| `stateful_pvc_storage_class` | `standard-rwo` | Kubernetes StorageClass for PVCs. |

### Group 9 — Reliability Policies

| Variable | Default | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protect availability during node upgrades. |
| `pdb_min_available` | `1` | Raise `min_instance_count` above 1 if you need eviction headroom. |
| `enable_topology_spread` | `false` | Spread pods across zones. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | HTTP `GET /` | Probes target the n8n root. Startup probe allows 120s initial delay. |
| `startup_probe_config` / `health_check_config` | _(set)_ | Structured probe objects forwarded to the foundation. |
| `uptime_check_config` | disabled | Optional Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Optional metric alert policies. |

### Group 11 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Your own setup jobs. They run in addition to `db-init` and `n8n-prepare`; a job with one of those names replaces it. |
| `cron_jobs` | `[]` | Scheduled CronJobs. n8n's built-in scheduler handles workflow triggers; use these for external operations (maintenance scripts, custom data jobs). |
| `additional_services` | `[]` | Sidecar or helper GKE services deployed alongside n8n. |

### Group 12 — CI/CD & GitHub Integration

Standard App_GKE Cloud Build / Cloud Deploy integration — see
[App_GKE](App_GKE.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `true` | Shared Filestore volume for binary file data (keep enabled for multi-replica). |
| `nfs_mount_path` | `/mnt/nfs` | Mount path inside the container. |
| `nfs_volume_name` | `nfs-data-volume` | Kubernetes volume name for the NFS mount. |
| `nfs_instance_name` | `""` | Name of an existing NFS GCE VM. Leave empty for auto-discovery. |
| `nfs_instance_base_name` | `app-nfs` | Base name for an inline NFS GCE VM when none exists. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

### Group 14 — Cloud Storage & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provision the data bucket. |
| `storage_buckets` / `gcs_volumes` | _(set)_ | Additional buckets / GCS Fuse mounts. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(set)_ | Artifact Registry cleanup policy. |

### Group 15 — Redis Queue

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `true` | Pass a Redis address to n8n. Used only in queue mode, which the module does not set up. |
| `redis_host` | `""` | Leave empty to use the NFS host IP; set explicitly when NFS is disabled. |
| `redis_port` | `6379` | Redis port. |
| `redis_auth` | `""` | Optional Redis auth password (sensitive). |

### Group 16 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `db_name` | `n8n_db` | PostgreSQL database name. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `n8n_user` | Application user. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` | `false` | Zero-downtime DB password rotation. |

### Group 17 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise to 30–90 for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` | restore options | Restore from a backup on deploy. |
| `restore_data_keys` | `{}` | Only at the first deployment of a site you restore into: the keys of the site that made the backup. See below. |

**Keys after a restore.** Part of what this application keeps is stored under a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `N8N_ENCRYPTION_KEY`: all credentials saved in n8n. It is not in a backup made since this version; older ones hold it, see below. Each backup notes a fingerprint of it, and a restore into a site with another key stops before it changes anything and says how to go on. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { N8N_ENCRYPTION_KEY = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_GKE guide, "Keys after a restore".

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

### Group 18 — Custom SQL Scripts

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — run SQL from a GCS bucket after provisioning. See
[App_GKE](App_GKE.md).

### Group 19 — Custom Domain, Static IP & Networking

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provision a Gateway for custom hostnames + managed certificate. |
| `application_domains` | `[]` | Hostnames to serve. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |

### Group 20 — Identity-Aware Proxy (IAP)

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in in front of n8n. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Required when IAP is enabled (sensitive). |
| `iap_support_email` | `""` | Shown on the OAuth consent screen. |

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
| `admin_password_secret` | Secret with the generated password of the first owner. |
| `service_name` | Kubernetes Service name. |
| `namespace` | Namespace the workload runs in. |
| `service_cluster_ip` | In-cluster ClusterIP. |
| `stage_service_cluster_ips` | Map of ClusterIPs for stage-specific services. |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `service_url` | URL to reach n8n. |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` | Application database name. |
| `database_user` | Application database user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint (via the Auth Proxy) / port. |
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `initialization_jobs` / `db_import_job` | Names of the setup and (optional) import jobs. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details (repo, trigger, registry). |
| `kubernetes_ready` | Whether the cluster/workload is ready. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `N8N_ENCRYPTION_KEY` | _(auto-generated, never rotate)_ | Critical | Rotating or deleting this key destroys all saved workflow credentials permanently. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `enable_nfs` | `true` | Critical | Without shared storage, binary files are not shared across replicas and `filesystem` binary mode fails. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. |
| `max_instance_count` | `1` | High | More copies without queue mode can run the same trigger more than once; the module prevents it. |
| `redis_host` | `""` (NFS) or explicit | High | No valid endpoint if Redis is on but NFS is off and no host is set. |
| `session_affinity` | `ClientIP` | High | Without stickiness, WebSocket editor sessions drop when routed to a different pod. |
| `min_instance_count` | `1` | High | `0` stops schedules and polling while no pod runs. |
| `memory_limit` | `4Gi` | High | Too little memory causes OOM during large workflow execution batches. |
| `enable_iap` / `enable_cloud_armor` | enable for production | Medium | The n8n editor is otherwise publicly reachable and exposes all saved credentials. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |
| `pdb_min_available` vs `min_instance_count` | leave headroom | Medium | `1`/`1` can stall node upgrades (single pod cannot be evicted). |

> **Note:** `enable_resource_quota` and the `quota_*` variables (Group 8) are
> declared in `N8N_GKE/variables.tf` to satisfy the repository's mirroring
> convention, but are never forwarded to `App_GKE` in `main.tf`/`n8n.tf` — each
> variable's own description states it has no effect on deployment in this
> module. They carry no operational risk here.

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_GKE](App_GKE.md)**. n8n-specific application configuration shared with the
Cloud Run variant is described in **[N8N_Common](N8N_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: N8N on GKE Autopilot](../labs/N8N_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [n8n on Google Cloud Run](N8N_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [N8N Common — Shared Application Configuration](N8N_Common.md) — the configuration shared by both deployment targets.
