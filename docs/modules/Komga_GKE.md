---
title: "Komga on GKE Autopilot"
description: "Configuration reference for deploying Komga on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Komga on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Komga_GKE.png" alt="Komga on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Komga is a free, open-source, self-hosted media server for comics, manga, and
digital book collections (Kotlin/Java, Spring Boot). It provides a clean web
reading UI, OPDS feeds, collections, read lists, and full-text search over your
library. This module deploys Komga on **GKE Autopilot** on top of the
[App_GKE](App_GKE.md) foundation, which provisions and manages the shared Google
Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services Komga uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics that are
common to every GKE application — Workload Identity, ingress, autoscaling, CI/CD,
Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the
deployment lifecycle — refer to the [App_GKE foundation guide](App_GKE.md) rather
than repeating them here.

---

## What Komga costs on RAD, and how that compares

**Komga on RAD's GKE Autopilot module costs about US$42 a month in a Google Cloud project you own, plus a one-off 40-credit (US$4.00) module fee.** GKE suits Komga running beside other Kubernetes workloads; for the lowest cost, the [Cloud Run module](Komga_CloudRun.md) runs the same Komga for about US$33 a month. If you only need it occasionally, a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that US$42 becomes a few dollars a month instead. See **Pause it for free**, below.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 40 credits (US$4.00 at the top-up price) | 36.0 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$42 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **75 credits a day**, about 2,250 a month (about US$225 at the top-up price; estimated from Google list prices, and including the cluster fee) |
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
| GKE Autopilot pod, 1x vCPU / 1 GiB | US$36.08 |
| Cloud NAT and networking | US$5.00 |
| Cloud Storage (add-ons, backups) | US$1.00 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **about US$42** |

### How it compares

- **No vendor sells a hosted Komga SaaS** — it is self-hosted by design.
- **Komga is light** (1 vCPU/1 GiB), so a small self-managed VPS (well under the usual 2 vCPU/4 GB, US$24/month comparison class) can run it directly, plus your own time for backups and patches; a GKE pod carries the cluster's own baseline cost regardless of how little the app itself needs.
- Or see the [Cloud Run guide](Komga_CloudRun.md) for the lower-cost option, which also scales to zero when nobody's reading.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Komga runs in **a project RAD manages for you**, you have a second option that
goes well beyond scaling to zero: **delete the whole project, and restore it within
30 days for close to nothing.** This suits Komga you only need occasionally — a
course project, a demo, a short-lived evaluation — far better than running it
continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then
  asks Google to delete the project. Google does not remove the project
  immediately: it keeps it, recoverable, for 30 days. Because billing is already
  unlinked, nothing is charged while it waits. Unlike deleting one module, this does
  not tear down Komga's own compute one by one — the whole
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
- **One real gap: the backup bucket does not survive.** Komga's nightly backups are written
  to a bucket inside the project, and that bucket keeps deleted objects for only 7 days
  (Cloud Storage soft delete, as the module sets it), so do not count on it once you delete
  the project — even though the project itself is recoverable for 30 days. If you've
  customised Komga and want to keep that work, copy a backup out (to Google Drive, or a
  bucket outside the project) before you delete, the same as the redeploy workflow below.
  For a default installation with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

GKE keeps at least one pod running, so it never scales to zero on its own. The option above only applies to a RAD-managed project; **in your
own project, or once the 30-day window has passed, the way to stop paying is to
delete the deployment and deploy it again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included): 40 credits (US$4.00), because RAD
  recreates the project and shared services before Komga. Deleting saves money
  only once Komga would otherwise sit unused for about four days
  or more, both in your own project (about US$1.40 a day) and in
  a RAD-managed one (75 credits a day).
- **Delete everything Komga uses.** Most of the running cost here is the compute itself and, on GKE, the cluster management fee once this project runs more than one cluster — so deleting Komga while something else shares the project and its cluster saves only Komga's own pod.
- **Keep your data first.** Nightly backups go to a bucket inside the deployment
  and are deleted with it, so copy the latest backup out before deleting if you
  want to keep it.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a Komga session for a class. Each
  participant gets Komga in their own Google Cloud project for 15 minutes to 24
  hours, within an allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place
  up front, or each participant pays for their own. Everything is deleted when the
  session ends, and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs Komga for a client
  from a ring-fenced wallet it funds, and settles with the client directly. If the
  wallet runs low, billing pauses and the data is kept, so nobody receives an
  unexpected charge. At the end of the engagement the partner hands the project
  over, and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES
and ZAR, by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog
API; RAD fees and the 67-credit daily estimate from
[radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore
projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for
the 30-day recovery window and what it says about Cloud Storage objects without soft
delete. Prices change; check each source before relying on a figure.

## 1. Overview

Komga runs as a single JVM pod, recommended as a StatefulSet with a block PVC. The
deployment wires together a minimal set of Google Cloud services — there is no
external database:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | JVM (Spring Boot) pod, 1 vCPU / 1 GiB by default; single replica |
| Database | None | Komga uses an embedded SQLite database under `/config` — no Cloud SQL instance is created |
| Object storage / block storage | Cloud Storage (GCS FUSE) or PVC | `stateful_pvc_enabled = true` (default) mounts a real block PVC at `/config`; disable it to use a GCS-FUSE-backed bucket instead |
| Secrets | Secret Manager | Generated password of the first administrator (`admin_email`) |
| Ingress | Cloud Load Balancing | External LoadBalancer, optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **No external database.** Komga stores its library index, users, reading
  progress, and settings in an embedded SQLite database — confirmed via upstream
  issue #1327 (open, unimplemented feature request for external DB support).
  `database_type = "NONE"`, `enable_redis` forced `false`.
- **Thin image on top of the official one.** `container_image_source = "custom"` builds
  it with Cloud Build `FROM gotson/komga`; its entrypoint creates the administrator. A
  deployment that still stores `prebuilt` keeps the official image, **without** the
  automatic administrator.
- **Block-storage PVC is the recommended layout.** `stateful_pvc_enabled = true` by
  default runs Komga as a StatefulSet with a per-pod PVC mounted at `/config` —
  gcsfuse's lack of real file locking corrupts SQLite WAL files, so a real block
  volume is preferred over GCS FUSE for production use.
- **Single instance only.** `min_instance_count = 1` and `max_instance_count = 1` —
  Komga serves one shared SQLite library from one volume; do not scale beyond 1.
- **Runs as root.** Komga's container has no `USER` directive (confirmed via local
  container testing), so no gcsfuse/PVC uid/gid mount-option workaround is needed.
- **The administrator exists before the site is reachable.** A new site starts with the
  administrator `admin_email` (default `admin@example.com`) and a generated password in
  Secret Manager (output `admin_password_secret`), so no visitor can claim it. An existing
  site keeps its accounts and passwords; for it, that secret is not used.
- **Health endpoint is `/actuator/health`.** Confirmed via local container testing
  to return `200 {"status":"UP"}` unauthenticated. The versioned
  `/api/v1/actuator/health` path is auth-gated (401) — do not point probes at it.
- **JVM heap sizing is optional.** `jvm_heap_max` (blank by default) sets `-Xmx` via
  `JAVA_TOOL_OPTIONS`.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the Komga workload

Komga's pod is scheduled on Autopilot, which bills for the CPU/memory the pod
actually requests. With `stateful_pvc_enabled = true` (default) the workload is a
StatefulSet with a stable pod identity and its own PVC.

- **Console:** Kubernetes Engine → Workloads → select the Komga workload to see the
  pod, revisions, and events. Kubernetes Engine → Services & Ingress shows the
  external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc,pvc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload
type (Deployment vs StatefulSet) are managed.

### B. Storage — Komga's persistent state

By default, a real block **PersistentVolumeClaim** is mounted at `/config`,
holding the embedded SQLite database, Lucene search index, thumbnail cache, and
logs. If `stateful_pvc_enabled = false`, a Cloud Storage bucket is mounted at the
same path via the GCS FUSE CSI driver instead (light use only — see the caveats in
[Komga_Common](Komga_Common.md)).

- **Console:** Kubernetes Engine → Storage (PVCs); Cloud Storage → Buckets (if
  GCS-FUSE mode).
- **CLI:**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  gcloud storage buckets list --project "$PROJECT"     # if using the GCS bucket
  ```

See [App_GKE](App_GKE.md) for CMEK options and StorageClass details.

### C. Secret Manager

The generated password of the first administrator is stored in Secret Manager; the output
`admin_password_secret` names the secret. It is read only while the site has no user: a
password changed later in Komga is not written back, and changing the secret does not change
Komga. Entries you add yourself via `secret_environment_variables` are here too.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~komga"
  ```

### D. Networking & ingress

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

### E. Cloud Logging & Monitoring

Pod stdout/stderr flow to Cloud Logging; GKE metrics flow to Cloud Monitoring, with
optional uptime checks and alert policies.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Komga Application Behaviour

- **No first-deploy database setup.** There is no `db-init` job — Komga runs its own
  Flyway schema migrations against the embedded SQLite database on first boot
  (confirmed via local container logs: `org.flywaydb.core.FlywayExecutor`,
  `Successfully validated 90 migrations`).
- **First sign-in.** Open the service URL and sign in with `admin_email` and the password
  from the secret named by the output `admin_password_secret`, then change the password in
  Komga. If the container cannot tell whether there is an administrator, it stops and starts
  again instead of opening the site.
- **Add a library after first login.** Once logged in, add a "library" pointing at
  a mounted media path and trigger a scan. This is a manual operator step; no init
  job seeds it.
- **Health path.** Startup and liveness probes target `/actuator/health`
  (unauthenticated, `200 {"status":"UP"}` once ready). Do **not** use
  `/api/v1/actuator/health` — confirmed via local testing to return `401
  Unauthorized` even when the app is fully healthy.
- **Single shared library, single instance.** Komga's SQLite database is a single
  file on one mounted volume — running more than one replica risks concurrent
  writers corrupting it. Keep `max_instance_count = 1`.
- **Block PVC over GCS FUSE.** When `stateful_pvc_enabled = true`,
  `enable_gcs_storage_volume` is auto-set `false` inside `Komga_Common` to avoid a
  double-mount at `/config`. If the project's SSD quota is constrained, override
  `stateful_pvc_storage_class = "rad-hdd-rwo"` (HDD) — Komga's SQLite access pattern
  does not need SSD IOPS.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Komga are listed; every other input is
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
| `application_name` | `komga` | Base name for resources. Do not change after first deploy. |
| `application_version` | `latest` | Version of the official `gotson/komga` image to build on or, with `prebuilt`, to deploy. |
| `admin_email` | `admin@example.com` | Sign-in email of the first administrator. Used only while the site has no user. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_image_source` | `custom` | `custom` (default) builds a thin image on top of the official `gotson/komga` that creates the administrator before a new site is reachable. `prebuilt` runs the official image unchanged, and the first visitor of a new site becomes its administrator. |
| `cpu_limit` | `1000m` | CPU per pod. |
| `memory_limit` | `1Gi` | Memory per pod; raise for very large libraries. |
| `min_instance_count` | `1` | Keep at `1` to avoid cold starts during the Lucene index rebuild on boot. |
| `max_instance_count` | `1` | **Do not increase** — Komga serves one shared SQLite library. |
| `jvm_heap_max` | `""` | Optional JVM `-Xmx` via `JAVA_TOOL_OPTIONS` (e.g. `"512m"`, `"1g"`). |
| `timeout_seconds` | `300` | Maximum request duration (0–3600 seconds). |
| `enable_cloudsql_volume` | `false` | Komga has no Cloud SQL — keep `false`. |
| `enable_image_mirroring` | `true` | Mirror the Komga image into Artifact Registry before deployment. |

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | How the Kubernetes Service is exposed — set `LoadBalancer` for direct external access. |
| `workload_type` | `null` (auto → `StatefulSet`) | Auto-resolves to `StatefulSet` when `stateful_pvc_enabled = true`. |
| `session_affinity` | `None` | No sticky routing required — single replica. |
| `network_tags` | `["nfsserver"]` | Node/pod network tags; `nfsserver` is required when `enable_nfs = true`. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `termination_grace_period_seconds` | `60` | Seconds to wait after SIGTERM before SIGKILL (lets Komga flush writes). |
| `enable_network_segmentation` | `false` | Create Kubernetes NetworkPolicy resources. |

### Group 7 — StatefulSet

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Enable a per-pod block PVC — recommended for Komga (gcsfuse corrupts its SQLite WAL database). Auto-selects `StatefulSet`. |
| `stateful_pvc_size` | `20Gi` | Per-pod PVC storage size — size to hold the config, library metadata, and SQLite database. |
| `stateful_pvc_mount_path` | `/config` | Container mount path for the PVC — Komga's `KOMGA_CONFIGDIR`. |
| `stateful_pvc_storage_class` | `standard-rwo` | StorageClass for PVCs. Override to `rad-hdd-rwo` (HDD) if SSD quota is constrained. |
| `stateful_headless_service` | `null` | Create a headless Service for stable pod DNS names. |
| `stateful_pod_management_policy` | `null` | Pod creation order: `OrderedReady` (safe for Komga) or `Parallel`. |
| `stateful_update_strategy` | `null` | Update strategy: `RollingUpdate` or `OnDelete`. |
| `stateful_fs_group` | `3000` | Pod-level `fsGroup`. Komga runs as root, so not strictly required, but left set for consistency. |

### Group 8 — Resource Quota

| Variable | Default | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Create a Kubernetes ResourceQuota in the namespace. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | Requires a binary suffix (e.g. `4Gi`, `8192Mi`) when enabled — bare integers are treated as bytes and block pod scheduling. |
| `quota_cpu_requests` / `quota_cpu_limits` / `quota_max_pods` / `quota_max_services` / `quota_max_pvcs` | `""` | Additional quota dimensions. |

### Group 9 — Reliability Policies

| Variable | Default | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protect availability during node upgrades. |
| `pdb_min_available` | `1` | Minimum pods available during voluntary disruptions. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/actuator/health`, 15s delay | Startup probe. |
| `liveness_probe` | HTTP `/actuator/health`, 30s delay | Liveness probe. |
| `startup_probe_config` | HTTP `/actuator/health` | App_GKE-level infrastructure probe. |
| `health_check_config` | HTTP `/actuator/health` | App_GKE-level liveness probe. |
| `uptime_check_config` | disabled | Optional Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Optional metric alert policies. |

### Group 11 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Komga needs no default init job. |
| `cron_jobs` | `[]` | Scheduled Kubernetes CronJobs, e.g. for library-maintenance tasks. |
| `additional_services` | `[]` | Sidecar or helper services deployed alongside Komga. |

### Group 12 — CI/CD & GitHub Integration

Standard App_GKE Cloud Build / Cloud Deploy integration — see
[App_GKE](App_GKE.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | NFS is off by default. |
| `nfs_mount_path` | `/mnt/nfs` | Mount path inside the container. |

### Group 14 — Cloud Storage & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Create the auto-provisioned `storage` bucket (used when `stateful_pvc_enabled = false`). |
| `storage_buckets` | `[]` | Additional buckets to provision. |
| `gcs_volumes` | `[]` | Additional GCS Fuse volume mounts via the CSI driver — e.g. a separate read-mostly comics/books library bucket. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |
| `max_images_to_retain` | `7` | Maximum recent Artifact Registry images to keep. |
| `delete_untagged_images` | `true` | Automatically delete untagged images. |
| `image_retention_days` | `30` | Days after which images are eligible for deletion. |

### Group 15 — Redis

Not applicable — `enable_redis` is forced `false` inside `Komga_GKE`. All Redis
variables are declared for convention parity.

### Group 16 — Database Backend

Not applicable — `database_type` is fixed to `NONE`. All database-related variables
are declared for convention parity and forwarded to the foundation with no effect.

### Group 17 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron (UTC) of the files backup: with no SQL database the CronJob `<service>-files-export` archives a snapshot of the data disk into the backups bucket. |
| `backup_retention_days` | `7` | Retention; raise to 30–90 for production/compliance. |
| `enable_backup_import` / `backup_file` / `backup_source` / `backup_format` | restore options | Restore a files backup of the data disk into a new site (see [App_GKE](App_GKE.md), Group 17). `backup_uri` is not passed to the foundation. |

### Group 18 — Custom SQL Scripts

Not applicable — Komga has no SQL database. Declared for convention parity only.

### Group 19 — Custom Domain, Static IP & Networking

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provision Ingress for custom hostnames + managed certificate. |
| `application_domains` | `[]` | Hostnames to serve. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |

### Group 20 — Identity-Aware Proxy (IAP)

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in in front of Komga's own auth. |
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
| `enable_cdn` | `false` | Enable Cloud CDN on the GKE Ingress backend. |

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
| `service_url` | URL to reach Komga. |
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `initialization_jobs` | Names of the setup jobs (empty by default). |
| `statefulset_name` | Name of the StatefulSet. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details (repo, trigger, registry). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | CI/CD GitHub details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `kubernetes_ready` | Whether the cluster/workload is ready. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |
| `admin_password_secret` | Secret Manager secret with the generated password of the first administrator (`admin_email`). |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_GKE](App_GKE.md) foundation engine, which validates values *and combinations* at plan time. Most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `max_instance_count` | `1` (never increase) | Critical | Multiple pods writing the same SQLite file concurrently risks database corruption. |
| Health probe path | `/actuator/health` | Critical | `/api/v1/actuator/health` is auth-gated (401) — using it as the probe path means the pod never becomes Ready even though Komga is fully healthy. |
| `stateful_pvc_enabled` vs `enable_gcs_storage_volume` | Let `Komga_Common` auto-toggle | Critical | Enabling both mounts two volumes at the same `/config` path — a double-mount conflict. |
| `stateful_pvc_storage_class` | `standard-rwo`, override to `rad-hdd-rwo` under SSD pressure | Medium | SSD-backed PVCs draw the tight `SSD_TOTAL_GB` quota; a scale-to-zero campaign can exhaust it. |
| First administrator | Sign in and change the generated password | Medium | The password stays readable in Secret Manager for everybody with access to the project's secrets until it is changed in Komga. |
| `min_instance_count` | `1` | Medium | Restarting the single pod triggers cold-start latency including a Lucene index rebuild. |
| `memory_limit` | `1Gi`, raise for large libraries | Medium | Undersized memory can OOM-kill during a large library scan. |
| `container_image_source` | `custom` | High | With `prebuilt` a new site has no administrator, and the first visitor who reaches the URL becomes it. |
| `quota_memory_requests` / `_limits` | binary units (`4Gi`, `8192Mi`) | Critical | Bare integers are bytes and block all pod scheduling in the namespace. |
| `enable_pod_disruption_budget` | `true` | Medium | Disabling allows GKE to evict the pod during maintenance with no protection. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_GKE](App_GKE.md)**. Komga-specific application configuration shared
with the Cloud Run variant is described in
**[Komga_Common](Komga_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Komga on GKE Autopilot](../labs/Komga_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Komga on Google Cloud Run](Komga_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [Komga Common — Shared Application Configuration](Komga_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [Calibre-Web on GKE Autopilot](CalibreWeb_GKE.md), [Kavita on GKE Autopilot](Kavita_GKE.md), [Audiobookshelf on GKE Autopilot](Audiobookshelf_GKE.md), [Navidrome on GKE Autopilot](Navidrome_GKE.md) in the **Digital Library** solution.
