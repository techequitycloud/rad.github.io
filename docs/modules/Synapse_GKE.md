---
title: "Synapse on GKE Autopilot"
description: "Configuration reference for deploying Synapse on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Synapse on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Synapse_GKE.png" alt="Synapse on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Synapse is the reference [Matrix](https://matrix.org/) homeserver — the open-source,
Apache 2.0-licensed Python server for the Matrix protocol, an open standard for
decentralized, federated real-time communication (secure chat and VoIP). This module
deploys Synapse on **GKE Autopilot** on top of the [App_GKE](App_GKE.md) foundation,
which provisions and manages the shared Google Cloud and Kubernetes infrastructure.
Users connect to the homeserver with a Matrix client such as the
[Element](https://element.io/) web app.

This guide focuses on the cloud services Synapse uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics common to
every GKE application — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor,
IAP, Binary Authorization, VPC Service Controls, backups, and the deployment lifecycle —
refer to the [App_GKE foundation guide](App_GKE.md) rather than repeating them here.

---

## What Synapse costs on RAD, and how that compares

**Synapse on RAD's GKE Autopilot module costs about US$149.81 a month in a Google Cloud project you own, with a one-time 175-credit module fee (US$17.50, or 157.5 credits in a RAD-managed project, 10% lower).** This is the lower-cost of the two ways to run Synapse on RAD — the [Cloud Run module](Synapse_CloudRun.md) runs the same homeserver for about US$180.87 a month, kept always-on with a correspondingly higher module fee. GKE is worth it here because a federated chat homeserver needs to stay reachable continuously, and Autopilot pods do that more cheaply than an always-on Cloud Run instance. If you only need a homeserver occasionally — a short-lived community, a test federation — a RAD-managed project can be deleted and restored within 30 days at no extra charge instead of paying for it to sit idle. See **Pause it for free**, below. Figures are as at 8 October 2026; sources are listed at the end of this section.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 175 credits (US$17.50 at the top-up price) | 157.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$149.81 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **141 credits a day**, about 4,230 a month (about US$423 at the top-up price; estimated from Google list prices, and including the cluster fee) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second set of them.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 2x vCPU / 4 GiB | US$79.35 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| NFS/cache file server (small VM) | US$13.43 |
| Cloud NAT and networking | US$5.00 |
| Cloud Storage (add-ons, backups) | US$1.00 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **US$149.81** |

### How it compares

- Element's own hosted offering for Matrix (Element Server Suite) does not publish a price — Enterprise and Sovereign tiers are quote-only — so no verified figure is named here.
- A self-managed comparison, sized up for an always-reachable federated chat server: a GCP Compute Engine e2-standard-2 (2 vCPU/8GB) runs about $49/month, while a 2 vCPU/4GB box from Hetzner or DigitalOcean runs about $24/month — before you add a managed database, backups, TLS and the ongoing work of keeping a federation-facing service patched and monitored around the clock, which RAD's Cloud SQL, Secret Manager and monitoring cover for you.
- Synapse is one of the heavier modules in this family because it must stay reachable continuously for federation; GKE Autopilot pods handle that more cheaply here than the Cloud Run always-on variant, which is the whole reason this guide costs less than its sibling.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Synapse runs in a project RAD manages for you, deleting the whole project unlinks its billing first, then asks Google to delete the project outright — Google's own 30-day recoverable soft delete. Unlike deleting one module, this does not tear down Cloud SQL, the NFS VM or the compute resource one by one: the whole project simply stops, and nothing is charged while it waits, because billing is already unlinked.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

Restoring, within 30 days and only by the project's owner, asks Google to undelete the project and reattaches its billing account, then asks you to run Update on each deployment to confirm everything came back. Because nothing was individually destroyed, that Update finds the same resources already there — it is a check, not a rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.

What this needs: you must own the project (not one RAD only manages billing for), you must restore it yourself within 30 days — after that Google deletes it for good — and restoring is admitted like creating a new project, so your purchased credit balance must still clear the tier's floor (100 credits for the sandbox tier most study/demo use fits). Google says most services are fully working again within 36 hours of a restore.

One real gap: nightly backups are written to a bucket inside the project, and that bucket keeps deleted objects for only 7 days (Cloud Storage soft delete, as the module sets it), so do not count on it once you delete the project — even though the project itself is recoverable for 30 days. If your rooms and message history matter to you, copy a backup out (to Google Drive, or a bucket outside the project) before deleting. For a default install with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

In your own project, or once the 30-day restore window has passed, the alternative is to delete Synapse outright and redeploy it later. A redeploy costs the module fee again (builds are included) — 175 credits (US$17.50) in your own project, or 157.5 credits in a RAD-managed one.

Deleting saves money only once Synapse would otherwise sit unused long enough to clear that redeploy cost against its own daily running cost — against the own-project total above (about US$4.99 a day), that works out to about 4 days or more, or about 2 days or more in a RAD-managed one (141 credits a day). Most of the running cost here is the GKE pod, the database and the NFS file server; they stop only when nothing else in the project uses them, so deleting Synapse while something else shares the project saves only this app's own compute part.

Keep data first: nightly backups go to a bucket inside the deployment and are deleted with it, so copy the latest backup out before deleting if you want to keep it.

### Lab sessions and Managed Environments

- **Lab sessions, for training:** a trainer runs a session for a class. Each participant gets the app in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own. Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies:** a partner runs the app for a client from a ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low, billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the partner hands the project over and the deployments become the client's own.
- Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR, by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; [radmodules.dev/pricing](https://radmodules.dev/pricing) for RAD's own fees and daily-credit estimates; [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanics. Element Server Suite's pricing page lists tiers but no published figures, so no competitor price is named.

## 1. Overview

Synapse runs as a Python web workload. The deployment wires together a focused set of
Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Python pods, 2 vCPU / 4 GiB by default, at least 1 replica |
| Database | Cloud SQL for PostgreSQL 15 | Required — Synapse does not support MySQL; database **must** use `C` collation |
| Object storage | Cloud Storage | A dedicated data bucket provisioned automatically |
| Persistent files | NFS (Filestore) | Signing key + media repository under the data directory; enabled by default |
| Secrets | Secret Manager | Auto-generated registration shared secret; database password |
| Ingress | Cloud Load Balancing | External LoadBalancer, optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory, with `C` collation.** The engine is fixed by the shared
  application layer, and the first-deploy `db-init` job creates the database with
  `LC_COLLATE='C' LC_CTYPE='C'` — Synapse refuses to start against any other collation.
- **Synapse self-manages its schema.** There is no separate migrate job; Synapse creates
  and upgrades its own schema automatically on every start.
- **The start script writes `homeserver.yaml` and the signing key once**, to the shared disk `/data`.
  It never makes a new key for a site with accounts: if the key is missing, or a known site has an
  empty database, Synapse does not start, nothing is changed and the log says what to restore. To go
  on with a new key on purpose, set `SYNAPSE_NEW_SIGNING_KEY = "true"` in `environment_variables`.
- **Set `server_name` before the first deploy.** It is the domain in every user ID
  (`@user:server_name`) and in federation. The default `matrix.local` works only as a private
  server. A site with accounts keeps its name; a different value is then ignored, with a note in the log.
- **The container port and all probes must be 8008.** Synapse's client + federation
  listener is set to `8008` in the generated config; the container port and the
  Kubernetes startup/liveness/readiness probes must all target `8008` or the pod never
  becomes Ready even though the homeserver is healthy.
- **At least 1 replica is maintained.** GKE does not scale to zero, which suits a
  federating homeserver that must stay reachable. A PodDisruptionBudget keeps it
  available through node upgrades.
- **Session affinity is `ClientIP` by default.** Keeps a client's requests on the same
  pod.
- **Redis is not used.** Synapse runs a single main process backed entirely by
  PostgreSQL.
- **The administrator is created before the site is public.** On a site without any account, the
  start script creates `admin` with the generated password from the Secret Manager secret ending in
  `-superuser-password`. Nobody can register. Create more users as this administrator, or with
  `register_new_matrix_user` and the registration shared secret.
- **One instance only.** Several Synapse main processes on one database damage it, so the module always
  runs one; `max_instance_count` has no effect.
- **Visitor addresses.** Sign-in limits use the address that Google recorded, so a visitor cannot forge
  it to block other people. The Synapse log goes to Cloud Logging.


---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the Synapse workload

Synapse pods are scheduled on Autopilot, which bills for the CPU/memory the pods
actually request. Horizontal Pod Autoscaling sizes the deployment between the minimum
and maximum replica counts.

- **Console:** Kubernetes Engine → Workloads → select the Synapse workload to see pods,
  revisions, and events. Kubernetes Engine → Services & Ingress shows the external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type
(Deployment vs StatefulSet) are managed.

### B. Cloud SQL for PostgreSQL 15

Synapse stores all homeserver state (accounts, rooms, events, device keys, federation
state) in a managed Cloud SQL for PostgreSQL 15 instance. Pods reach it privately through
the **Cloud SQL Auth Proxy** sidecar over a `127.0.0.1` loopback; no public IP is
exposed. On first deploy a `db-init` Job creates the application database **with `C`
collation** and the application user.

- **Console:** SQL → select the instance for connections, backups, flags, and metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  # Verify the mandatory collation:
  #   SELECT datname, datcollate, datctype FROM pg_database WHERE datname = '<db-name>';
  ```

The instance name, database, user, and the Secret Manager secret holding the password
are all surfaced in the [Outputs](#5-outputs). For the connection model, automated
backups, and password rotation, see [App_GKE](App_GKE.md).

### C. Cloud Storage & the persistent data directory

A dedicated **Cloud Storage** data bucket is provisioned automatically. Synapse's own
runtime state — `homeserver.yaml`, the `conf.d` overrides, the **signing key**, and the
media repository — lives under the data directory (`SYNAPSE_DATA_DIR = /data`), backed by
the NFS (Filestore) volume mounted at the configured mount path.

- **Console:** Cloud Storage → Buckets; Filestore → Instances.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl get pvc -n "$NAMESPACE"          # if using a StatefulSet PVC
  ```

See [App_GKE](App_GKE.md) for CMEK options and GCS Fuse mounts.

### D. Secret Manager

A **registration shared secret** is generated automatically and stored in Secret
Manager; it backs `register_new_matrix_user` for out-of-band account creation. The
database password is managed separately by the foundation. Secrets are materialised into
the namespace via the Secret Store CSI driver.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~synapse"
  kubectl get secrets -n "$NAMESPACE"
  ```

See [App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### E. Networking & ingress

By default the workload is exposed through an external Cloud Load Balancing IP. Matrix
client and federation traffic require public reachability. A custom domain with a
Google-managed certificate (the domain should match `server_name`) can be enabled, and a
static IP can be reserved so the address survives redeploys.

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

## 3. Synapse Application Behaviour

- **First-deploy database setup.** A `db-init` Job runs `db-init.sh` using
  `postgres:15-alpine`. It connects through the Cloud SQL Auth Proxy and idempotently
  creates the application role and the database **with `C` collation**
  (`LC_COLLATE='C' LC_CTYPE='C' TEMPLATE template0`). The job is safe to re-run.
- **No migrate job — schema self-managed.** Synapse creates and upgrades its schema on
  every start, so upgrading the application version applies schema changes without a
  separate migration step.
- **The start script writes `homeserver.yaml` and the signing key once**, to the shared disk `/data`.
  It never makes a new key for a site with accounts: if the key is missing, or a known site has an
  empty database, Synapse does not start, nothing is changed and the log says what to restore. To go
  on with a new key on purpose, set `SYNAPSE_NEW_SIGNING_KEY = "true"` in `environment_variables`.
- **Set `server_name` before the first deploy.** It is the domain in every user ID
  (`@user:server_name`) and in federation. The default `matrix.local` works only as a private
  server. A site with accounts keeps its name; a different value is then ignored, with a note in the log.
- **Container port and probes must be 8008.** The Deployment container port and the
  startup/liveness/readiness probes all target `8008`; a mismatch means the probe hits a
  dead port and the pod never becomes Ready.
- **Health path.** Probes default to `/` on 8008 — Synapse serves an unauthenticated
  landing page there; `/health` (returns `OK`) also works as a probe path. Confirm
  the client API is serving with `GET /_matrix/client/versions`:
  ```bash
  EXTERNAL_IP=$(kubectl get svc -n "$NAMESPACE" \
    -o jsonpath='{.items[?(@.spec.type=="LoadBalancer")].status.loadBalancer.ingress[0].ip}')
  curl -s "http://${EXTERNAL_IP}/_matrix/client/versions"
  ```
- **The administrator is created before the site is public.** On a site without any account, the
  start script creates `admin` with the generated password from the Secret Manager secret ending in
  `-superuser-password`. Nobody can register. Create more users as this administrator, or with
  `register_new_matrix_user` and the registration shared secret.
- **Create further users** with the same tool from inside a pod:
  ```bash
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- \
    register_new_matrix_user -c /data/homeserver.yaml -u alice -a http://localhost:8008
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings
specific to or notable for Synapse are listed; every other input is inherited from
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
| `application_name` | `synapse` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `Synapse Helpdesk` | Human-readable name. |
| `application_version` | `latest` | Synapse image tag; pin to a specific release (e.g. `v1.167.1`) in production. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_port` | `8008` | Synapse's client + federation listener. Probes must match this. |
| `min_instance_count` | `1` | Minimum replicas; keep at 1 so the homeserver is always reachable for federation. |
| `max_instance_count` | `5` | No effect: the module always runs one instance. |
| `server_name` | `matrix.local` | Domain in every user ID. Set it before the first deploy. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar for connections. |
| `container_image_source` | `custom` | Thin custom build `FROM matrixdotorg/synapse`. |
| `enable_image_mirroring` | `true` | Mirror the Synapse base image into Artifact Registry. |
| `enable_vertical_pod_autoscaling` | `false` | VPA for automatic request adjustment. |

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. Core `SYNAPSE_*` values are set automatically. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | External IP for Matrix client + federation traffic. |
| `workload_type` | `null` (auto) | `Deployment` or `StatefulSet`; when unset, resolves to `Deployment` unless `stateful_pvc_enabled = true` (then `StatefulSet`). |
| `session_affinity` | `ClientIP` | Sticky routing keeps a client on the same pod. |
| `network_tags` | `["nfsserver"]` | Required when `enable_nfs = true`. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `termination_grace_period_seconds` | `60` | Seconds to wait after SIGTERM before SIGKILL. |
| `enable_network_segmentation` | `false` | Create Kubernetes NetworkPolicy resources. |

### Group 7 — StatefulSet

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` (off) | Enable PVC templates — useful to give the signing key + media per-pod persistence. |
| `stateful_pvc_size` | `10Gi` | Per-pod PVC storage size. |
| `stateful_pvc_mount_path` | `/data` | Container mount path for the PVC (the Synapse data directory). |
| `stateful_pvc_storage_class` | `standard-rwo` | Kubernetes StorageClass for PVCs. |
| `stateful_headless_service` | `null` (auto) | Create a headless Service for stable pod DNS names. |
| `stateful_pod_management_policy` | `null` (→ `OrderedReady`) | Pod creation order. |
| `stateful_update_strategy` | `null` (auto) | Update strategy (`RollingUpdate` or `OnDelete`). |

### Group 9 — Reliability Policies

| Variable | Default | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protect availability during node upgrades. |
| `pdb_min_available` | `1` | Minimum pods available during voluntary disruptions. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/health` on 8008, 60s initial delay | Startup probe. Allow first-boot schema setup time. |
| `liveness_probe` | HTTP `/health` on 8008, 60s initial delay | Liveness probe. |
| `uptime_check_config` | disabled | Optional Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Optional metric alert policies. |

### Group 11 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in job: `db-init` (C-collation database + role). |
| `cron_jobs` | `[]` | Scheduled Kubernetes CronJobs. |
| `additional_services` | `[]` | Sidecar or helper services deployed alongside Synapse. |

### Group 12 — CI/CD & GitHub Integration

Standard App_GKE Cloud Build / Cloud Deploy integration — see [App_GKE](App_GKE.md).
Key inputs: `enable_cicd_trigger`, `github_repository_url`, `github_token`,
`enable_cloud_deploy`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `true` | Persistent NFS for the data directory (signing key + media). |
| `nfs_mount_path` | `/data` | Mount path inside the container. |

### Group 14 — Cloud Storage & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Create the configured GCS buckets. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Buckets to provision — the default creates the dedicated data bucket. |
| `gcs_volumes` | `[]` | GCS Fuse volume mounts via the CSI driver. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(set)_ | Artifact Registry cleanup policy. |

### Group 15 — Redis

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | Synapse uses a PostgreSQL-backed queue/cache — leave `false` unless externalizing. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | Redis endpoint (only when externalizing). |

### Group 16 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `application_database_name` | `synapse` | PostgreSQL database name. Immutable after first deploy. |
| `application_database_user` | `synapse` | Application database user. Immutable after first deploy. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` | `false` | Zero-downtime DB password rotation. |
| `rotation_propagation_delay_sec` | `90` | Seconds to wait after rotation before rolling-restarting pods. |

### Group 17 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise to 30–90 for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore a backup during deployment, only into an empty database. Set back to `false` afterwards. |
| `backup_uri` | `""` | Not used. The import reads `backup_file`, a file name in the backups bucket. |

### Group 18 — Custom SQL Scripts

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — run SQL from a GCS bucket after provisioning. See
[App_GKE](App_GKE.md).

### Group 19 — Custom Domain, Static IP & Networking

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provision Ingress for custom hostnames + managed certificate (should match `server_name`). |
| `application_domains` | `[]` | Hostnames to serve. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |
| `network_tags` | `["nfsserver"]` | Firewall tags; `nfsserver` required for NFS. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |

### Group 20 — Identity-Aware Proxy (IAP)

> **Warning:** Enabling IAP requires Google identity authentication for **all** inbound
> requests, including Matrix federation and external clients. Only enable IAP for
> admin-only/private homeservers that do not federate.

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in in front of Synapse. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Required when IAP is enabled (sensitive). |

> A person allowed into one app with IAP also passes the Google sign-in of the other apps with IAP in the same project:
> have only one per project, or the same people in all. More in [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Group 21 — Cloud Armor

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attach a Cloud Armor (WAF) policy to the Ingress backend. |
| `admin_ip_ranges` | `[]` | CIDRs allowed privileged access. |
| `cloud_armor_policy_name` | `default-waf-policy` | Policy name. |
| `enable_cdn` | `false` | Enable Cloud CDN on the GKE Ingress backend (useful for media). |

### Group 22 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter (requires `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | Access level CIDRs / dry-run mode. |
| `enable_audit_logging` | `false` | Detailed Cloud Audit Logs. |

---

## 5. Outputs

These values are returned on a successful deployment and are the quickest way to locate
and explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Kubernetes Service name. |
| `namespace` | Namespace the workload runs in. |
| `service_cluster_ip` | In-cluster ClusterIP. |
| `stage_service_cluster_ips` | Map of ClusterIPs for stage-specific services. |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `api_url` | URL to reach Synapse. |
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
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | CI/CD GitHub details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `kubernetes_ready` | Whether the cluster/workload is ready. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |
| `admin_password_secret` | Secret Manager secret with the generated first password of the administrator (user name: admin). |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_GKE](App_GKE.md) foundation engine, which validates values *and combinations* at plan time — a read replica without its primary, IAP with no authorized identities, a `gen1` runtime with NFS/GCS mounts, an out-of-range `redis_port`/`backup_retention_days`, ResourceQuota memory without a binary unit suffix. Invalid configuration fails the **plan** with a clear, named error before any resource is created, so most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `server_name` | Your domain, before the first deploy | Critical | It is in every user ID and cannot be changed on a site with accounts. `matrix.local` cannot federate. |
| Signing key persistence (`enable_nfs`) | `true` | Critical | Without a persistent `/data`, uploads are lost and Synapse does not start again after a restart. |
| Database collation (`db-init`) | `C` (automatic) | Critical | Synapse refuses to start against any non-`C` collation; do not bypass the `db-init` job. |
| `application_database_name` / `application_database_user` | Set once | Critical | Immutable after first deploy; renaming recreates the DB/user and destroys all data. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. |
| `container_port` / probe port | `8008` | High | Probes on any other port hit a dead port and the pod never becomes Ready even though Synapse is healthy. |
| Probe path | `/` (default) or `/health` | High | Pointing a probe at an authenticated Matrix API path returns 401/403 and the pod never becomes Ready. |
| `container_resources.memory_limit` | `4Gi` (≥ 2 GiB) | High | Below 2 GiB Synapse OOMs under real room/federation load. |
| `min_instance_count` | `1` | High | GKE requires min ≥ 1; keeping 1 ensures the homeserver is always reachable for federation. |
| `session_affinity` | `ClientIP` | High | Without stickiness, a client's requests scatter across pods, disrupting long-lived sync connections. |
| `enable_cloudsql_volume` | `true` | High | The Auth Proxy sidecar is required for PostgreSQL connectivity; disabling it is blocked by a plan-time validation guard. |
| `enable_iap` | only for private servers | High | IAP blocks federation and external clients; use only for admin-only deployments. |
| Rolling update on NFS-backed pods | `Recreate` (automatic) | High | Two pods against the same data directory + DB can contend; the foundation uses `Recreate` for NFS-backed apps. |
| `quota_memory_requests` / `_limits` | binary units (`4Gi`, `8192Mi`) | Critical | Bare integers are bytes and block all pod scheduling in the namespace. |
| `enable_pod_disruption_budget` | `true` | Medium | Disabling allows GKE to evict all pods simultaneously during maintenance. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC-SC, backups, and image mirroring — see **[App_GKE](App_GKE.md)**. Synapse-specific
application configuration shared with the Cloud Run variant is described in
**[Synapse_Common](Synapse_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Synapse on GKE Autopilot](../labs/Synapse_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Synapse on Google Cloud Run](Synapse_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [Synapse Common — Shared Application Configuration](Synapse_Common.md) — the configuration shared by both deployment targets.
