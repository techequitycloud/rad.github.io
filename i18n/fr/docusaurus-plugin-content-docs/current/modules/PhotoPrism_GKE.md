---
title: "PhotoPrism on GKE Autopilot"
description: "Configuration reference for deploying PhotoPrism on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/PhotoPrism_GKE.md @ 2ea88681 sha256:ce9486a87a69 -->

# PhotoPrism on GKE Autopilot {#photoprism-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/PhotoPrism_GKE.png" alt="PhotoPrism on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

PhotoPrism est une application auto-hébergée de gestion de photos et de vidéos alimentée par l'IA : elle parcourt, organise et partage une bibliothèque multimédia personnelle avec l'étiquetage automatique, la reconnaissance faciale et la recherche textuelle/visuelle complète, le tout servi à partir d'un unique binaire Go avec une base de données SQLite intégrée. Ce module déploie PhotoPrism sur **GKE Autopilot** au-dessus du socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par PhotoPrism et sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement — reportez-vous au [guide du module socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## What PhotoPrism costs on RAD, and how that compares {#what-photoprism-costs-on-rad-and-how-that-compares}

**Running PhotoPrism in your own Google Cloud project costs about US$45.68/month in infrastructure, plus a one-time module fee of 75 RAD credits** (sized at 1 vCPU / 2 GiB on GKE Autopilot pods). RAD charges the module fee once, at deploy time — never again on Update — and builds are included in the price; Google Cloud usage itself is billed to your own billing account at Google's list price. On a **RAD-managed** project the same resources are metered hourly in credits at list price plus RAD's margin — about 77 credits/day — and the module fee is 10% lower, at 67.50 credits. See "Pause it for free" below for how a RAD-managed PhotoPrism deployment can be stopped, at no running cost, until you need it again. (or see the [Cloud Run guide](PhotoPrism_CloudRun.md) for the lower-cost option)

### What you pay on RAD {#what-you-pay-on-rad}

| Item | Own project | RAD-managed project |
|---|---|---|
| Module fee | 75 credits (once) | 67.50 credits (once) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | ~$45.68/month, billed to your own billing account at Google's list price | ~77 credits/day, metered hourly at list price + RAD's margin |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| GKE Autopilot pod, 1x vCPU / 2 GiB | 39.68 |
| Cloud NAT and networking | 5 |
| Cloud Storage (add-ons, backups) | 1 |
| GKE cluster management fee\* | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **$45.68** |

\* Not included in the total above — it is shared across every GKE app running in the same project, so it is $0 if this is your only GKE cluster.

### How it compares {#how-it-compares}

- We could not verify a current, directly-comparable commercial SaaS price for this exact open-source project, so the honest comparison is a bare self-managed server: Hetzner CPX22 (2 vCPU/4GB, ~$24/mo), a DigitalOcean 2 vCPU/4GB Droplet (~$24/mo), or a GCP Compute Engine e2-standard-2 (2 vCPU/8GB, ~$49/mo).
- RAD is **not** claiming to beat a bare VPS on sticker price — it usually does not. What RAD adds for the same or a similar dollar figure is a managed database, Secret Manager-held credentials, monitoring, and one-click Update, none of which a bare VPS gives you for free.
- On a bare VPS you are the one applying OS/database security patches, taking and testing backups, and renewing certificates; RAD's managed Cloud SQL, Secret Manager and monitoring handle all three for you.

### Pause it for free: delete a RAD-managed project, restore it when you need it {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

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

### Pay only while you use it, the other way: delete and redeploy {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

The other lever, for an **own project** (or a RAD-managed one past its 30-day restore window),
is to delete PhotoPrism outright and redeploy it later. A redeploy costs the module fee again (builds are included) — **75 credits** in total for this module.

Deleting only saves money once PhotoPrism would otherwise sit unused long enough to clear that
redeploy cost against its own running cost — for this module, that is about 6 days or more of being idle,
based on its own US$45.68/month running cost above. Most of that running cost is
usually the database and any shared file/cache VM, and they stop only once nothing else in the
project uses them, so deleting this app alone saves only its own compute share if something else
shares the project.

**Keep data first:** nightly backups go to a bucket inside the deployment and are deleted with
it, so copy the latest backup out before deleting if you want to keep it.

### Lab sessions and Managed Environments {#lab-sessions-and-managed-environments}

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

## 1. Overview {#1-overview}

PhotoPrism runs as a single Go binary web workload, deployed as a
**StatefulSet with a block Persistent Volume Claim** rather than a stateless
Deployment. The deployment wires together a focused set of Google Cloud
services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | PhotoPrism pod on port 2342, StatefulSet by default |
| Database | None | Embedded SQLite (`PHOTOPRISM_DATABASE_DRIVER=sqlite`) — no Cloud SQL instance is provisioned |
| Block storage | Persistent Disk (block PVC) | `/photoprism` (SQLite database, cache, originals, imports) — **required**, gcsfuse cannot safely back SQLite |
| Object storage | Cloud Storage | A `storage` bucket is provisioned but only mounted via GCS FUSE if the block PVC is disabled |
| Secrets | Secret Manager | Auto-generated admin password (`PHOTOPRISM_ADMIN_PASSWORD`) |
| Ingress | Cloud Load Balancing | External LoadBalancer with a reserved static IP; optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **No database is ever provisioned.** `PhotoPrism_Common` hardcodes
  `database_type = "NONE"` and `enable_cloudsql_volume = false`; PhotoPrism
  manages its own SQLite files under `/photoprism/storage`. The GKE-level
  `database_type`/`application_database_*`/`enable_mysql_plugins`/etc.
  variables are all inert placeholders forwarded for foundation compatibility
  only.
- **Block PVC, not gcsfuse, is mandatory.** `stateful_pvc_enabled = true` by
  default, resolving `workload_type` to `StatefulSet` and mounting a
  `standard-rwo` (SSD) 20Gi Persistent Disk at `/photoprism`. gcsfuse cannot
  safely host SQLite or the media index, so the module automatically sets
  `enable_gcs_storage_volume = false` on the Common layer when the PVC is
  enabled, avoiding a double-mount at the same path.
- **Single replica, always.** `min_instance_count = 1`, `max_instance_count =
  1`. PhotoPrism serves one shared SQLite library from one writable volume —
  do not scale beyond 1.
- **Redis is forced off.** The GKE-level `enable_redis` variable defaults
  `true` (the App_GKE foundation default), but `PhotoPrism_GKE`'s `main.tf`
  hard-overrides it to `false` — PhotoPrism has no Redis integration, so no
  Memorystore/NFS Redis host is ever injected.
- **NFS is off by default** (`enable_nfs = false`). The block PVC is the
  durable store; NFS is not needed unless you add custom jobs/services that
  require shared filesystem access.
- **Admin password is auto-generated.** A 24-character password is created
  and stored in Secret Manager, then injected as the `PHOTOPRISM_ADMIN_PASSWORD`
  secret env var; the admin username is the plain `admin_username` variable
  (default `admin`).
- **Custom image build is a thin mirror, not app logic.** The build wraps the
  upstream `photoprism/photoprism` image (`FROM photoprism/photoprism:${PHOTOPRISM_VERSION}`)
  so the Foundation can mirror it into Artifact Registry; the app-specific
  build arg is `PHOTOPRISM_VERSION` (not the generic `APP_VERSION`), pinned to
  `261223` when `application_version = "latest"`.

---

## 2. Google Cloud Services & How to Explore Them {#2-google-cloud-services--how-to-explore-them}

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the PhotoPrism StatefulSet {#a-gke-autopilot--the-photoprism-statefulset}

PhotoPrism runs as a **StatefulSet** (not a Deployment) so its single pod gets
a stable identity and an ordered restart, matched to its single writable block
PVC. Autopilot bills for the CPU/memory the pod actually requests.

- **Console:** Kubernetes Engine → Workloads → select the PhotoPrism
  StatefulSet for pods, revisions, and events. Kubernetes Engine → Services &
  Ingress shows the external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc,statefulset -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type
(Deployment vs StatefulSet) are managed.

### B. Persistent block storage (Persistent Disk) {#b-persistent-block-storage-persistent-disk}

All PhotoPrism state — the SQLite database and cache (`/photoprism/storage`),
imported media (`/photoprism/originals`), and staged imports
(`/photoprism/import`) — lives on a single per-pod block PVC provisioned by
the StatefulSet at `/photoprism`, backed by the `standard-rwo` StorageClass
(Balanced Persistent Disk / SSD) by default, sized `20Gi`.

- **Console:** Kubernetes Engine → Storage → Persistent Volume Claims; Compute
  Engine → Disks.
- **CLI:**
  ```bash
  kubectl get pvc,pv -n "$NAMESPACE"
  gcloud compute disks list --project "$PROJECT" --filter="name~<service-name>"
  ```

See [App_GKE](App_GKE.md) for StatefulSet PVC provisioning, StorageClass
options, and the GKE `SSD_TOTAL_GB` quota caveat.

### C. Cloud Storage {#c-cloud-storage}

A dedicated **Cloud Storage** bucket (suffix `storage`) is provisioned by
default (`create_cloud_storage = true`), but it is only mounted into the pod
via GCS FUSE when the block PVC is disabled
(`stateful_pvc_enabled = false`) — in the default StatefulSet configuration
the bucket exists but is unused by the running container.

- **Console:** Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
  ```

See [App_GKE](App_GKE.md) for CMEK options and GCS Fuse CSI driver mounts.

### D. Secret Manager {#d-secret-manager}

One secret is generated automatically: the PhotoPrism admin password
(`secret-<prefix>-photoprism-admin-password`), injected into the container as
`PHOTOPRISM_ADMIN_PASSWORD`. On GKE, secrets are projected into pods via the
Secret Store CSI driver.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~photoprism-admin-password"
  gcloud secrets versions access latest --secret=<admin-password-secret-name> --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### E. Networking & ingress {#e-networking--ingress}

By default the workload is exposed through a `LoadBalancer` Service
(`service_type = "LoadBalancer"`) — PhotoPrism is a public-facing web UI, not
a database workload; switch to `ClusterIP` and `enable_custom_domain = false` for internal-only access, or
enable a custom domain (`enable_custom_domain = true` by default) via
the Kubernetes Gateway API with a Google-managed certificate.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get svc,gateway,httproute -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and static IP
details.

### F. Cloud Logging & Monitoring {#f-cloud-logging--monitoring}

Pod stdout/stderr flow to Cloud Logging; GKE metrics flow to Cloud
Monitoring. An optional uptime check (`uptime_check_config`, disabled by
default) and custom alert policies are available.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. PhotoPrism Application Behaviour {#3-photoprism-application-behaviour}

- **No init/db-create job.** `initialization_jobs` defaults to `[]` — there is
  no database to bootstrap. PhotoPrism creates and migrates its own SQLite
  schema on first boot, under the mounted block PVC.
- **Storage layout.** All state lives under the single mounted directory
  `/photoprism`: `PHOTOPRISM_STORAGE_PATH=/photoprism/storage` (SQLite
  database + cache), `PHOTOPRISM_ORIGINALS_PATH=/photoprism/originals`
  (imported/indexed media), `PHOTOPRISM_IMPORT_PATH=/photoprism/import`
  (staged imports).
- **Admin account.** `PHOTOPRISM_ADMIN_USER` is the plain `admin_username`
  variable (default `admin`); `PHOTOPRISM_ADMIN_PASSWORD` is the
  auto-generated Secret Manager value, injected as a secret env var.
  `PHOTOPRISM_AUTH_MODE = "password"` is set explicitly. Retrieve the
  password from Secret Manager before first login.
- **Site URL.** `PHOTOPRISM_SITE_URL` is empty by default — PhotoPrism
  tolerates this and falls back to the request host, but set `site_url` to
  the deployed URL for correctly generated absolute links.
- **fsGroup for the PVC.** PhotoPrism runs as UID 1000 / GID 2000; the
  StatefulSet sets `stateful_fs_group = 3000` (the upstream Helm chart's
  convention) so the mounted PVC is group-writable.
- **Health path.** Both startup and liveness probes are **HTTP**
  `GET /api/v1/status` (initial delay 15s / 10 retries for startup, 30s / 3
  retries for liveness) — no auth required. The Group-10 foundation-level
  `startup_probe_config`/`health_check_config` variables mirror the same
  path as generic defaults. {/* TODO: verify precedence if the two probe
  configuration surfaces (Common-level startup_probe/liveness_probe vs.
  Group-10 startup_probe_config/health_check_config) are set to conflicting
  values. */}
- **Scaling is pinned to one pod.** `min_instance_count = 1` and
  `max_instance_count = 1` — PhotoPrism keeps a single writable SQLite
  database and a single writable media volume; there is no multi-writer
  support.
- **Inspect the running config and storage:**
  ```bash
  kubectl get pods,pvc -n "$NAMESPACE"
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- env | grep PHOTOPRISM_
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  ```

---

## 4. Configuration Variables {#4-configuration-variables}

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for PhotoPrism are listed; every other input
is inherited from [App_GKE](App_GKE.md) with its standard behaviour and
defaults.

### Group 3 — Application Identity {#group-3--application-identity}

| Variable | Default | Description |
|---|---|---|
| `application_name` | `photoprism` | Base name for resources. Do not change after first deploy. |
| `application_version` | `latest` | `photoprism/photoprism` image tag used as the custom-build base; `latest` is pinned to a known-good tag (`261223`) at build time. |
| `admin_username` | `admin` | Initial admin account username (`PHOTOPRISM_ADMIN_USER`); the password is generated separately. |
| `site_url` | `""` | Public site URL (`PHOTOPRISM_SITE_URL`). Empty falls back to the request host; set once the external URL is known for correct absolute links. |

### Group 4 — Runtime & Scaling {#group-4--runtime--scaling}

| Variable | Default | Description |
|---|---|---|
| `cpu_limit` | `1000m` | CPU allocated to the PhotoPrism container. Indexing/thumbnailing is CPU-bound; raise for large libraries. |
| `memory_limit` | `2Gi` | Memory allocated to the container. PhotoPrism loads vector indexes into memory; 2Gi is the minimum that keeps face recognition/RAW support enabled — raise toward 4Gi for large collections. |
| `min_instance_count` | `1` | Keep at 1 to avoid cold starts during index loading. |
| `max_instance_count` | `1` | **Keep at 1** — single writable SQLite DB and media volume. |
| `container_port` | `2342` | Not forwarded to App_GKE; PhotoPrism always serves on 2342, fixed by `PhotoPrism_Common`. |
| `enable_cloudsql_volume` | `false` | No Cloud SQL Auth Proxy sidecar — PhotoPrism has no external database. |

### Group 7 — StatefulSet (block PVC) {#group-7--statefulset-block-pvc}

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | **Required.** gcsfuse cannot safely back SQLite/the media index; when true without an explicit `workload_type`, resolves to `StatefulSet` and disables the GCS FUSE storage volume automatically. |
| `stateful_pvc_size` | `20Gi` | Size the PVC to hold all collections plus overhead. |
| `stateful_pvc_mount_path` | `/photoprism` | PhotoPrism's data dir — covers `storage` (SQLite/cache) and `originals`. |
| `stateful_pvc_storage_class` | `standard-rwo` | Balanced PD (SSD) — draws the `SSD_TOTAL_GB` quota; see §6. |
| `stateful_fs_group` | `3000` | GID for pod-level `fsGroup`; PhotoPrism runs as UID 1000/GID 2000. |
| `stateful_pod_management_policy` | `null` → `OrderedReady` | Safe, ordered restarts for a stateful single-pod workload. |

### Group 10 — Health & Observability {#group-10--health--observability}

| Variable | Default | Description |
|---|---|---|
| `startup_probe` (Common) | HTTP `/api/v1/status`, 15s delay, 10 retries | Applied to the PhotoPrism container. |
| `liveness_probe` (Common) | HTTP `/api/v1/status`, 30s delay, 3 retries | Applied to the PhotoPrism container. |
| `uptime_check_config` | `enabled = false`, path `/api/v1/status` | Optional external uptime check; off by default. |

### Group 14 — Cloud Storage {#group-14--cloud-storage}

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Creates the `storage` bucket even though it is unused when the block PVC (default) is active. |
| `gcs_volumes` | `[]` | Additional GCS FUSE mounts beyond the (auto-managed) PhotoPrism storage volume. |

### Group 15 — Redis {#group-15--redis}

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `true` (var default) → **forced `false`** | `main.tf` hard-overrides this to `false` regardless of the value passed — PhotoPrism has no Redis integration. |

### Group 16 — Database Backend {#group-16--database-backend}

| Variable | Default | Description |
|---|---|---|
| `database_type` | `NONE` | Fixed — PhotoPrism has no SQL database (embedded SQLite only). All other `database_*`/`application_database_*`/MySQL-plugin variables in this group are inert, forwarded only for foundation compatibility. |

### Group 19 — Custom Domain, Static IP & Networking {#group-19--custom-domain-static-ip--networking}

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Kubernetes Gateway API + managed certificate. |
| `application_domains` | `[]` | Custom hostnames; required if `enable_custom_domain` is left `true` with no `LoadBalancer` fallback. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |

All other inputs follow standard [App_GKE](App_GKE.md) behaviour.

---

## 5. Outputs {#5-outputs}

These values are returned on a successful deployment and are the quickest way
to locate and explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Kubernetes Service name. |
| `namespace` | Namespace the workload runs in. |
| `service_cluster_ip` | In-cluster ClusterIP. |
| `stage_service_cluster_ips` | Map of ClusterIPs for stage-specific services. |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `service_url` | URL to reach PhotoPrism. |
| `photoprism_admin_password_secret_id` | Secret Manager secret ID holding the generated admin password. |
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `initialization_jobs` | Names of any custom initialization jobs. |
| `statefulset_name` | Name of the StatefulSet. |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details (repo, trigger, registry). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | CI/CD GitHub details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `kubernetes_ready` | Whether the cluster/workload is ready. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |

---

## 6. Configuration Pitfalls & Sensible Defaults {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service
> dégradé) — **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration
> par l'intermédiaire du moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs
> *et les combinaisons* au moment du plan — un paramètre `StatefulSet` forcé en même temps qu'un réglage
> sans état, IAP sans identités autorisées, `quota_memory_*`
> fourni sous forme d'entiers bruts, ou une valeur hors limites pour `container_port`/
> `backup_retention_days`. Une configuration invalide fait échouer le **plan** avec une
> erreur claire et explicite avant qu'aucune ressource ne soit créée, de sorte que la plupart des erreurs ci-dessous
> sont détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | Critical | Disabling it falls back to GCS FUSE, which cannot safely host SQLite or the media index — corruption risk. |
| `max_instance_count` | `1` | Critical | Scaling beyond 1 gives two pods a single writable SQLite DB and PVC — corruption/lock contention. |
| `stateful_pvc_storage_class` | `standard-rwo` (SSD) — consider `rad-hdd-rwo` (HDD) | Medium–High | `standard-rwo` draws the tight regional `SSD_TOTAL_GB` quota (500GB on Qwiklabs); a campaign of stateful apps can exhaust it around app #8. PhotoPrism does not need SSD IOPS for correctness, only for indexing/thumbnailing throughput — override to HDD (`-var stateful_pvc_storage_class=rad-hdd-rwo`) on quota-constrained projects. |
| `enable_redis` | Forced `false` in `main.tf` | Low | No action needed — the override is intentional and cannot be defeated by setting the variable `true`. |
| `create_cloud_storage` | `true` | Low | The `storage` bucket is created but unused while the block PVC is active; harmless, minor idle storage cost. |
| `PHOTOPRISM_ADMIN_PASSWORD` (auto-generated) | Retrieve before first login | Medium | Not knowing it locks you out of the first admin account until reset via the database. |
| `site_url` | Set to the deployed URL once known | Medium | Left empty, PhotoPrism falls back to the request host; absolute links/thumbnail URLs can be wrong behind a proxy or custom domain. |
| `stateful_fs_group` | `3000` | High | A mismatched or unset fsGroup can leave the PVC non-writable by PhotoPrism's UID 1000/GID 2000, blocking startup. |
| `quota_memory_requests` / `_limits` | binary units (`4Gi`, `8192Mi`) | Critical | Bare integers are treated as bytes and block all pod scheduling in the namespace. |
| `reserve_static_ip` | `true` | Medium | Without it, the external IP can change across redeploys, breaking DNS and `site_url`. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |

---

Pour le comportement du socle référencé tout au long de ce document — IAM et Workload
Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP,
Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, voir
**[App_GKE](App_GKE.md)**. La configuration de l'application spécifique à PhotoPrism
partagée avec la variante Cloud Run est décrite dans
**[PhotoPrism_Common](PhotoPrism_Common.md)**.

<!-- related-guides -->

## Related guides {#related-guides}

- [Hands-on lab: PhotoPrism on GKE Autopilot](../labs/PhotoPrism_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [PhotoPrism on Google Cloud Run](PhotoPrism_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [PhotoPrism Common — Shared Application Configuration](PhotoPrism_Common.md) — the configuration shared by both deployment targets.
