---
title: "PocketBase on GKE Autopilot"
description: "Configuration reference for deploying PocketBase on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# PocketBase on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/PocketBase_GKE.png" alt="PocketBase on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

PocketBase is an open-source backend in a single file — an embedded SQLite database with
a realtime REST API, built-in authentication, file storage, and an admin dashboard. This
module deploys PocketBase on **GKE Autopilot** on top of the [App_GKE](App_GKE.md)
foundation, which provisions and manages the shared Google Cloud and Kubernetes
infrastructure.

This guide focuses on the cloud services PocketBase uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics common to every
GKE application — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, backups, and the deployment lifecycle — refer to the
[App_GKE foundation guide](App_GKE.md) rather than repeating them here.

---

## What PocketBase costs on RAD, and how that compares

**Running PocketBase in your own Google Cloud project costs about US$42.08/month in infrastructure, plus a one-time module fee of 75 RAD credits** (sized at 1 vCPU / 1 GiB on GKE Autopilot pods). RAD charges the module fee once, at deploy time — never again on Update — and builds are included in the price; Google Cloud usage itself is billed to your own billing account at Google's list price. On a **RAD-managed** project the same resources are metered hourly in credits at list price plus RAD's margin — about 75 credits/day — and the module fee is 10% lower, at 67.50 credits. See "Pause it for free" below for how a RAD-managed PocketBase deployment can be stopped, at no running cost, until you need it again. (or see the [Cloud Run guide](PocketBase_CloudRun.md) for the lower-cost option)

### What you pay on RAD

| Item | Own project | RAD-managed project |
|---|---|---|
| Module fee | 75 credits (once) | 67.50 credits (once) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | ~$42.08/month, billed to your own billing account at Google's list price | ~75 credits/day, metered hourly at list price + RAD's margin |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| GKE Autopilot pod, 1x vCPU / 1 GiB | 36.08 |
| Cloud NAT and networking | 5 |
| Cloud Storage (add-ons, backups) | 1 |
| GKE cluster management fee\* | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **$42.08** |

\* Not included in the total above — it is shared across every GKE app running in the same project, so it is $0 if this is your only GKE cluster.

### How it compares

- We could not verify a current, directly-comparable commercial SaaS price for this exact open-source project, so the honest comparison is a bare self-managed server: Hetzner CPX22 (2 vCPU/4GB, ~$24/mo), a DigitalOcean 2 vCPU/4GB Droplet (~$24/mo), or a GCP Compute Engine e2-standard-2 (2 vCPU/8GB, ~$49/mo). This app's own footprint (1 vCPU or less, 1 GiB or less) is smaller than any of those classes, so a bare self-managed box sized to match would cost less than the figures above — but you would still own every patch, backup and security update yourself.
- RAD is **not** claiming to beat a bare VPS on sticker price — it usually does not. What RAD adds for the same or a similar dollar figure is a managed database, Secret Manager-held credentials, monitoring, and one-click Update, none of which a bare VPS gives you for free.
- On a bare VPS you are the one applying OS/database security patches, taking and testing backups, and renewing certificates; RAD's managed Cloud SQL, Secret Manager and monitoring handle all three for you.

### Pause it for free: delete a RAD-managed project, restore it when you need it

This is the headline option on a **RAD-managed** project, and it is free while paused. Deleting
a RAD-managed project first unlinks its billing, then asks Google to delete the project itself —
Google's own 30-day recoverable soft delete. Unlike deleting a single module, this does not tear
down the database, any VM, or the compute resource one at a time: the whole project simply
stops, and because billing is already unlinked, nothing is charged while it waits.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

Restoring — within 30 days, and only by the project's owner — asks Google to undelete the
project and reattaches its billing account, then asks you to run Update on each deployment to
confirm everything came back. Because nothing was individually destroyed, that Update finds the
same resources already there: it is a check, not a rebuild, and an Update never charges the
module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits. What this needs: you must own the project (not merely have
RAD manage its billing), you must restore it yourself within the 30 days — after that Google
deletes it for good — and restoring is admitted like creating a new project, so your purchased
credit balance must still clear the tier's floor (100 credits for the sandbox tier most study and
demo use fits). Google says most services are fully working again within 36 hours of a restore.

**One real gap:** nightly backups are written to a bucket inside the project, and that bucket keeps
deleted objects for only 7 days (Cloud Storage soft delete, as the module sets it), so do not count
on the backup bucket once you delete the project — even though the project itself is recoverable for
30 days. If you have customised this deployment and want to keep that work, copy a backup out (to
Google Drive, or a bucket outside the project) before deleting. For a default install with nothing
irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

The other lever, for an **own project** (or a RAD-managed one past its 30-day restore window),
is to delete PocketBase outright and redeploy it later. A redeploy costs the module fee again (builds are included) — **75 credits** in total for this module.

Deleting only saves money once PocketBase would otherwise sit unused long enough to clear that
redeploy cost against its own running cost — for this module, that is about 6 days or more of being idle,
based on its own US$42.08/month running cost above. Most of that running cost is
usually the database and any shared file/cache VM, and they stop only once nothing else in the
project uses them, so deleting this app alone saves only its own compute share if something else
shares the project.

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
- Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR, by
  card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; [radmodules.dev/pricing](https://radmodules.dev/pricing) for RAD's own fees and daily-credit estimates; [Resource Manager: delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanics.

## 1. Overview

PocketBase runs as a single self-contained Go binary. On GKE it is scheduled as a
**StatefulSet** with a block Persistent Volume so its embedded SQLite database gets reliable
POSIX file locking. The deployment wires together a deliberately minimal set of services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Single Go binary as a **StatefulSet** pod, 1 vCPU / 1 GiB by default, port **8090** |
| Database | **Embedded SQLite** | No Cloud SQL — the database lives on a block PVC at `/pb_data` |
| Persistent storage | Persistent Disk (block PVC) | A per-pod ReadWriteOnce PVC (20 GiB default) mounted at `/pb_data` |
| Cache & queue | **None** | PocketBase uses no Redis; `enable_redis = false` |
| Secrets | Secret Manager | The first administrator password; all other auth lives inside SQLite |
| Ingress | Cloud Load Balancing | `LoadBalancer` by default (external); PocketBase is a public-facing backend-as-a-service, not an internal-only workload |

**Sensible defaults worth knowing up front:**

- **The database is embedded SQLite — there is no Cloud SQL.** PocketBase stores every
  record, auth token, and uploaded file under `/pb_data`, which is a **block PVC** on GKE.
- **StatefulSet + block PVC by default.** `stateful_pvc_enabled = true` — with no explicit
  `workload_type` this auto-resolves to `StatefulSet`. Block storage gives SQLite the
  reliable file locking it needs (SQLite over GCS FUSE is unreliable for locking, which is
  why GKE uses a PVC while Cloud Run uses FUSE).
- **The PVC mounts at `/pb_data`** (20 GiB default). The Common layer sets
  `enable_gcs_storage_volume = false` when the PVC is enabled, so there is no double-mount
  at the same path.
- **Single replica.** SQLite is single-writer and the PVC is ReadWriteOnce, so both
  `min_instance_count` and `max_instance_count` default to `1`. Do not raise
  `max_instance_count`.
- **`service_type = LoadBalancer` by default** (external access). PocketBase is a
  public-facing backend-as-a-service with an admin dashboard and REST API, so it is
  reachable from outside the cluster out of the box; set `service_type = "ClusterIP"`
and `enable_custom_domain = false` if you want it internal-only, or add a custom domain + managed certificate.
- **Generated administrator password.** The container creates the administrator
  `admin@example.com` at its start, before the site is public. The `admin_password_secret`
  output names the Secret Manager secret that holds the password. PocketBase issues and
  stores all other auth itself.
- **No Redis, no NFS.** All state is the single `/pb_data` PVC.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other identifiers
are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the PocketBase workload

PocketBase runs as a **StatefulSet** pod on Autopilot, which bills for the CPU/memory the
pod requests. The StatefulSet gives the pod a stable identity and binds it to its `/pb_data`
PVC across restarts.

- **Console:** Kubernetes Engine → Workloads → select the PocketBase StatefulSet to see the
  pod, revisions, and events. Kubernetes Engine → Services & Ingress shows how it is exposed.
- **CLI:**
  ```bash
  kubectl get statefulset,pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type (Deployment vs
StatefulSet) are managed.

### B. Database — embedded SQLite (no Cloud SQL)

There is **no Cloud SQL instance**. PocketBase's database is a set of SQLite files on the
block PVC at `/pb_data`. To inspect or back up the database you work with the PVC contents,
not a SQL endpoint.

- **Console:** Kubernetes Engine → Storage → Persistent Volume Claims → the PocketBase PVC.
- **CLI:**
  ```bash
  # List the PVC bound to the PocketBase pod:
  kubectl get pvc -n "$NAMESPACE"
  # Inspect / copy the SQLite database out of the running pod for backup:
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- ls -la /pb_data
  kubectl cp "$NAMESPACE"/<pod-name>:/pb_data/data.db ./pb_data-backup.db
  ```

### C. Cloud Storage / Persistent storage — the `/pb_data` volume

On GKE the `/pb_data` directory — the SQLite database, uploaded files, and settings — is a
**block PVC** (ReadWriteOnce, 20 GiB default), not a GCS bucket. A Cloud Storage data bucket
is still declared by the Common layer, but on GKE the PVC is authoritative and the FUSE mount
is disabled to avoid a double-mount.

- **Console:** Kubernetes Engine → Storage; Compute Engine → Disks (the backing PD).
- **CLI:**
  ```bash
  kubectl get pvc,pv -n "$NAMESPACE"
  kubectl describe pvc -n "$NAMESPACE" <pvc-name>          # size, StorageClass, bound PV
  ```

See [App_GKE](App_GKE.md) for StatefulSet PVC templates, StorageClasses, and CMEK options.

### D. Secret Manager

Secret Manager holds the **first administrator password** (output `admin_password_secret`);
all other PocketBase auth is stored inside SQLite. You can inject your own secrets (for
example, SMTP credentials or external backup keys) via `secret_environment_variables`.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~pocketbase"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for the Secret Store CSI integration.

### E. Networking & ingress

By default the workload is exposed via a `LoadBalancer` Service (external), reflecting
PocketBase's role as a public-facing backend-as-a-service. To make it internal-only, set `service_type = ClusterIP`
and `enable_custom_domain = false`; a custom domain with a Google-managed certificate is also
available, and a static IP can be reserved so the address survives redeploys.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and static IP details.

### F. Cloud Logging & Monitoring

Pod stdout/stderr flow to Cloud Logging; GKE metrics flow to Cloud Monitoring. Optional
uptime checks and alert policies are available.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. PocketBase Application Behaviour

- **No first-deploy database job.** PocketBase creates its own SQLite database, system
  collections, and schema on first start under `/pb_data`. There is no `db-init` job to run
  or monitor.
- **Migrations apply automatically on start.** PocketBase runs any pending schema migrations
  itself on every startup, so upgrading `application_version` applies schema changes with no
  separate migration step. Always back up the PVC before a version bump.
- **From 0.22 to 0.43: read this before you update.** `latest` was 0.22.21 before and is 0.43.3 now, so the next update
  of an existing site moves it.
  - **What comes over by itself:** records, files, users, and administrators with their passwords. Before the first start
    of the new version the container copies the old database to a folder `before-0.23-<time>` in `/pb_data`.
  - **What does not:** apps and scripts written for 0.22. Administrators are now records of the collection `_superusers`:
    `/api/admins/...` no longer exists, sign-in is `/api/collections/_superusers/auth-with-password`. The JavaScript
    library must be 0.22 or newer, and your own hooks and migrations must be adapted
    ([the makers' list](https://pocketbase.io/v023upgrade/jsvm/)).
  - **To stay on 0.22 for a while,** set `application_version` to `0.22.32` before you update. That is the newest 0.22 this
    image offers. It does not have later security repairs: accounts taken over through a sign-in with another provider
    (repaired in 0.22.42) and a crash that a visitor can cause (0.22.48). So plan the move.
  - **The way back:** 0.22 cannot use a database that 0.43 has changed, and the container then does not start. Everything
    written since the update is lost. `NAME` is the StatefulSet.
    1. `kubectl scale statefulset NAME -n "$NAMESPACE" --replicas=0`, and wait until the pod is gone.
    2. Start a helper pod with the site's own image, the command `sleep 1800`, requests of 250m and 512Mi, and the volume
       claim `data-NAME-0` at `/pb_data`. In it, take the newest `before-0.23-*` folder that holds `complete.txt`, delete
       `data.db*` and `auxiliary.db*` in `/pb_data`, and copy `data.db*` from the folder to their place. Delete the pod.
    3. Update with `application_version = "0.22.32"`. It ends as successful, but **the site stays off**: an update leaves the
       number of pods alone.
    4. `kubectl scale statefulset NAME -n "$NAMESPACE" --replicas=1`. The site is back after about 2 minutes.
  - The copy may be deleted once you are content. It holds all your records.
  - **Where the program comes from:** in October 2026 the project moved from GitHub to
    [its own site](https://ganigeorgiev.com/pocketbase/pocketbase). The image takes the program from there. For 0.43.3 the
    build compares it with a checksum written in this module and stops if it differs.
- **First administrator.** Sign in as `admin@example.com` with the password read by
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  The container creates the account at its start, before the site is public. A site that
  already has users is not changed: on an existing site, check the user list for accounts
  you do not know.
  The dashboard is at `/_/`.
- **The `/pb_data` PVC is the only durable state.** The SQLite database, uploaded files, and
  settings all live on the block PVC. It survives pod restarts and rescheduling; protect it
  and back it up on a schedule.
- **Single-replica StatefulSet.** SQLite serialises writes through one file and the PVC is
  ReadWriteOnce. `min_instance_count` and `max_instance_count` both default to `1`; do not
  raise `max_instance_count`.
- **Health path.** Startup and liveness probes target `/api/health`, PocketBase's public,
  unauthenticated endpoint (returns HTTP `200` / `{"code":200,"message":"API is healthy."}`).
  First boot is fast because there is no external DB to wait on.
- **Verify runtime state:**
  ```bash
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- \
    wget -qO- http://127.0.0.1:8090/api/health
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- env | sort
  ```

**Links in mails.** PocketBase puts its Application URL into its mails. The container stores the address of the site there at
every start, as long as nobody has typed in another one at **Settings → Application**. With a domain name of your own,
type it in there; it is then kept. The mail server is set at **Settings → Mail settings**.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings
specific to or notable for PocketBase are listed; every other input is inherited from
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
| `resource_labels` | `{}` | Labels applied to all resources. |

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `pocketbase` | Base name for resources. Do not change after first deploy. |
| `application_version` | `latest` | Image tag; `latest` resolves to the pinned `0.43.3` build ARG. Pin an explicit release in production. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `1000m` | CPU per pod; 1 vCPU is comfortable for the single Go binary. |
| `memory_limit` | `1Gi` | Memory per pod; PocketBase is lightweight. |
| `min_instance_count` | `1` | Keep at 1 — GKE requires min ≥ 1 and SQLite is single-writer. |
| `max_instance_count` | `1` | **Do not raise.** SQLite + ReadWriteOnce PVC are single-writer; >1 corrupts data. |
| `container_port` | `8090` | PocketBase listens on 8090 (HTTP API + admin UI). |
| `enable_cloudsql_volume` | `false` | No Cloud SQL Auth Proxy — PocketBase uses no external DB. |
| `enable_image_mirroring` | `true` | Mirror/build the PocketBase image into Artifact Registry. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | External by default (PocketBase is public-facing); use `ClusterIP` and `enable_custom_domain = false` for internal-only access. |
| `workload_type` | `null` → `StatefulSet` | Auto-resolves to StatefulSet because `stateful_pvc_enabled = true`. |
| `session_affinity` | `None` | Single replica, so stickiness is unnecessary. |

### Group 7 — StatefulSet

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | **Strongly recommended** — gives the SQLite DB durable block storage with reliable locking. |
| `stateful_pvc_size` | `20Gi` | Size the PVC for the SQLite DB plus uploaded files and overhead. |
| `stateful_pvc_mount_path` | `/pb_data` | Must be PocketBase's data directory — do not change. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/health`, 15s delay | Startup probe; fast because there is no external DB to wait on. |
| `liveness_probe` | HTTP `/api/health`, 30s delay | Liveness probe against the public health endpoint. |
| `uptime_check_config` | disabled, path `/api/health` | Optional Cloud Monitoring uptime check. |

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | NFS is off — PocketBase persists everything to the `/pb_data` PVC. |

### Group 16 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `db_name` / `db_user` | _(empty)_ | Inert — PocketBase uses an embedded SQLite database; no Cloud SQL role/database is created. |

### Group 19 — Custom Domain, Static IP & Networking

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provision Ingress for custom hostnames + managed certificate (serves only when `application_domains` is set). |
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |

All other inputs follow standard [App_GKE](App_GKE.md) behaviour.

---

## 5. Outputs

These values are returned on a successful deployment and are the quickest way to locate and
explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Kubernetes Service name. |
| `namespace` | Namespace the workload runs in. |
| `service_cluster_ip` | In-cluster ClusterIP. |
| `stage_service_cluster_ips` | Map of ClusterIPs for stage-specific services. |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `service_url` | URL to reach PocketBase. |
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `initialization_jobs` | Names of any custom setup jobs (none by default). |
| `statefulset_name` | Name of the PocketBase StatefulSet. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details (repo, trigger, registry). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | CI/CD GitHub details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `kubernetes_ready` | Whether the cluster/workload is ready (false on the first apply of a new inline cluster). |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |
| `admin_password_secret` | Secret Manager secret holding the first password of `admin@example.com`. |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the
> [App_GKE](App_GKE.md) foundation engine, which validates values *and combinations* at plan
> time — a `Deployment` workload type alongside `stateful_pvc_enabled = true`, bare-integer
> ResourceQuota memory values, IAP with no authorized identities, out-of-range probe or
> retention values. Invalid configuration fails the **plan** with a clear, named error before
> any resource is created, so most mistakes below are caught up front rather than at apply or
> runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `max_instance_count` | `1` (never raise) | Critical | SQLite is single-writer and the PVC is ReadWriteOnce; a second replica cannot mount the volume and concurrent writers corrupt the database. |
| `stateful_pvc_enabled` | `true` | Critical | Without a block PVC, SQLite falls back to GCS FUSE-style storage with unreliable locking → database corruption. |
| The `/pb_data` PVC | Never delete; back up | Critical | The PVC **is** the database and file store — deleting it destroys all data. |
| `stateful_pvc_mount_path` | `/pb_data` (fixed) | Critical | Mounting the PVC anywhere else leaves PocketBase writing its DB to ephemeral pod storage, lost on restart. |
| First administrator password (`admin@example.com`) | Generated (`admin_password_secret`) | Medium | The secret keeps the first password only; it does not follow a password you choose in PocketBase. |
| `application_version` bump | Back up the PVC first | High | PocketBase auto-migrates the schema on start; an interrupted upgrade can leave the SQLite DB mid-migration. |
| `workload_type` | leave `null` (auto StatefulSet) | High | Forcing `Deployment` with `stateful_pvc_enabled = true` fails the plan-time validation. |
| `service_type` | `LoadBalancer` (external, the default) or `ClusterIP` (internal) | High | Switching to `ClusterIP` when external access is needed leaves the app unreachable from outside the cluster. |
| `enable_iap` | Only for private deployments | High | IAP blocks all unauthenticated requests, including public API clients and the admin UI. |
| `stateful_pvc_size` | `20Gi` (raise for heavy file uploads) | Medium | Too small a PVC fills up as uploaded files accumulate, and PVCs cannot always be shrunk. |
| `memory_limit` | `1Gi` | Low | PocketBase is lightweight; over-provisioning only adds cost on Autopilot. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity, autoscaling,
ingress and certificates, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, backups, and
image mirroring — see **[App_GKE](App_GKE.md)**. PocketBase-specific application configuration
shared with the Cloud Run variant is described in **[PocketBase_Common](PocketBase_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: PocketBase on GKE Autopilot](../labs/PocketBase_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [PocketBase on Google Cloud Run](PocketBase_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [PocketBase Common — Shared Application Configuration](PocketBase_Common.md) — the configuration shared by both deployment targets.
