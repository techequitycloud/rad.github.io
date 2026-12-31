---
title: "MongoDB on GKE Autopilot"
description: "Configuration reference for deploying MongoDB on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# MongoDB on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/MongoDB_GKE.png" alt="MongoDB on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

MongoDB is the world's most popular NoSQL document database, used by organisations
of every size for content management, IoT data pipelines, mobile backends, and
AI/ML feature stores where relational schemas are too rigid. This module deploys
MongoDB on **GKE Autopilot** on top of the [App_GKE](App_GKE.md) foundation,
which provisions and manages the shared Google Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services MongoDB uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics that are
common to every GKE application — Workload Identity, ingress, autoscaling, CI/CD,
Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the
deployment lifecycle — refer to the [App_GKE foundation guide](App_GKE.md) rather
than repeating them here.

---

## What MongoDB costs on RAD, and how that compares

**Running MongoDB in your own GCP project costs about $96.70/month in Google Cloud charges; RAD's module fee is a one-time 75 credits (or 67.5 credits in a RAD-managed project), covering setup and support -- not the ongoing cloud bill, which Google bills you directly in your own project or RAD meters hourly in credits in a RAD-managed one.**
If you deploy into a RAD-managed project, you can pause the whole thing for free when you are not using it -- see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below.

### What you pay on RAD

| | Your own project | RAD-managed project |
|---|---|---|
| Module fee | 75 credits, once | 67.5 credits, once (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | ~$96.70/month, billed to your own billing account at Google's list price | ~106 credits/day, metered hourly by RAD at list price plus margin |

**Why the two columns differ.** The RAD-managed figure includes the GKE cluster's management fee (about US$73 a month) and the project's shared foundation. In your own project, Google's free tier covers the management fee of one cluster per billing account, which the own-project figure assumes. It is estimated from Google's list prices, because there is not yet enough RAD-managed GKE history to measure it, so the deploy confirmation does not quote it. A second GKE application in the same RAD-managed project shares the cluster and adds only its own pods.

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| GKE Autopilot pod, 1x vCPU / 2 GiB | $39.68 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | $51.02 |
| Cloud NAT and networking | $5.00 |
| Cloud Storage (add-ons, backups) | $1.00 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~$73 |
| **Total** | **$96.70** |

### How it compares

- MongoDB's own managed service, Atlas, has a free shared M0 tier and its cheapest dedicated tier (M10, 2 vCPU/2 GB) runs **about $57/month** (source: https://www.mongodb.com/pricing), run by the project itself with no infrastructure to operate -- the comparison that matters here is less the sticker price and more whether you want the vendor's own cloud or your own GCP project with RAD managing it.
- Running it yourself on a bare VPS is still the cheapest cash option -- Hetzner CPX22 (2 vCPU/4GB) runs about **$24/month**, a DigitalOcean 2 vCPU/4GB Droplet is also **$24/month**, and a GCP Compute Engine e2-standard-2 (2 vCPU/8GB) is about **$49/month** -- plus the admin's own time for backups, security patches and upgrades, which RAD's managed Cloud SQL, Secret Manager and monitoring cover for you -- but RAD's price is never meant to beat a VPS, only to replace the admin time a VPS still needs.
- Either way, this is an application's document database layer, so the running cost above is what actually drives the bill, not the module fee -- and that running cost is the one you can pause (see below).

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
to delete MongoDB outright and redeploy it later. A redeploy costs the module fee again (builds are included) -- 75 credits.

Deleting saves money only once MongoDB would otherwise sit unused long enough to clear that
redeploy cost against its own daily running cost -- against the own-project total above, that
works out to about 2 days or more. Most of the running cost here is usually the database; it stops only when nothing else in the project uses it, so deleting this app while something else shares the project saves only this app's own compute part.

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

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; radmodules.dev/pricing for RAD's own fees and daily-credit estimates; https://cloud.google.com/resource-manager/docs/delete-restore-projects for the pause/restore mechanics; https://www.mongodb.com/pricing for the named competitor's price.

## 1. Overview

MongoDB runs as a StatefulSet on GKE Autopilot. The deployment wires together a
focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot (StatefulSet) | 1 vCPU / 2 GiB by default, single-node mode |
| Persistent storage | Persistent Disk (SSD PVC) | `standard-rwo` StorageClass, 20 GiB default, mounted at `/data/db` |
| Secrets | Secret Manager | Auto-generated MongoDB root password |
| Container images | Artifact Registry | Official `mongo` image mirrored into the project registry |
| Networking | VPC / GKE Service | `ClusterIP` by default for cluster-internal access; switch to `LoadBalancer` only if external access to the raw wire protocol is required |

**Sensible defaults worth knowing up front:**

- **No Cloud SQL.** MongoDB is its own database engine; Cloud SQL is not
  provisioned and `enable_cloudsql_volume` is hardcoded to `false`.
- **SSD-backed PVC is essential.** Without a StatefulSet PVC, all data is lost on
  every pod restart. It is on by default (`stateful_pvc_enabled = true`) and selects a StatefulSet.
- **Sites made before the disk was the default.** If `stateful_pvc_enabled` was never set, the database had
  no disk. The next update gives the site a new, **empty** disk: export the data with `mongodump` before the
  update and import it with `mongorestore` afterwards. It brings back databases, indexes and
  database users.

  ```bash
  # Before the update: the pod of the running site
  kubectl get pods -n NAMESPACE
  kubectl exec -n NAMESPACE POD -- sh -c 'mongodump -u "$MONGO_INITDB_ROOT_USERNAME" \
    -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --archive --gzip' > mongo.archive.gz
  ls -l mongo.archive.gz   # must not be empty

  # After the update: the new pod is NAME-0. Stop the applications that write to it first.
  kubectl exec -i -n NAMESPACE POD -- sh -c 'mongorestore -u "$MONGO_INITDB_ROOT_USERNAME" \
    -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --archive --gzip' < mongo.archive.gz
  ```
- **Single-node mode only.** `min_instance_count` and `max_instance_count` are
  both fixed at 1. MongoDB replica sets require additional authentication-key and
  `rs.initiate()` setup that is out of scope for this module.
- **Root password is auto-generated.** `MONGO_INITDB_ROOT_PASSWORD` is generated
  and stored in Secret Manager on the first deploy; you never set it in plain text.
- **TCP probes on port 27017.** MongoDB speaks its own binary wire protocol, not
  HTTP — HTTP probes always fail.
- **fsGroup 999 is hardcoded.** The official MongoDB image runs `mongod` as
  UID/GID 999; Kubernetes chowns the PVC mount to this GID automatically.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the MongoDB StatefulSet

MongoDB runs as a single-pod StatefulSet on Autopilot, which provisions nodes
on demand and bills for the CPU and memory the pod actually requests. Autopilot
must provision a node, attach the PVC, and pull the image before `mongod` starts
— the startup probe allows up to ~8 minutes to accommodate this.

- **Console:** Kubernetes Engine → Workloads → select the MongoDB StatefulSet for
  pod status, events, and resource usage. Kubernetes Engine → Services & Ingress
  shows the ClusterIP or external LoadBalancer IP.
- **CLI:**
  ```bash
  kubectl get statefulset,pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<statefulset-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" <pod-name>   # events and probe status
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the StatefulSet
workload type are managed.

### B. Persistent Disk — SSD PVC

MongoDB data lives on a **Persistent Disk SSD PVC** (`standard-rwo` StorageClass)
mounted at `/data/db` inside the container. The PVC is provisioned automatically
by GKE when the StatefulSet is created and persists independently of pod restarts,
rolling updates, and node evictions.

- **Console:** Kubernetes Engine → Storage → PersistentVolumeClaims to see the PVC
  and its bound volume. Compute Engine → Disks to see the underlying Persistent Disk.
- **CLI:**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl describe pvc -n "$NAMESPACE" <pvc-name>   # capacity, access mode, status
  # Check disk usage inside the running pod:
  kubectl exec -n "$NAMESPACE" <pod-name> -- df -h /data/db
  ```

The PVC size is set at deploy time by `stateful_pvc_size` (default `20Gi`).
**PVC size cannot be decreased after creation.** Provision at least 2–3× the
expected initial data volume to avoid the `No space left on device` crash.

### C. Secret Manager — root password

The MongoDB root password (`MONGO_INITDB_ROOT_PASSWORD`) is auto-generated on
the first deploy and stored as a Secret Manager secret. It is injected into the
pod via the Secret Store CSI driver and never appears in plain text.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~mongo-root-password"
  gcloud secrets versions access latest \
    --secret=<secret-name> --project "$PROJECT"
  ```

The secret is called `secret-<resource-prefix>-mongo-root-password`. A site with an `application_name` of its own has that
name in it too: `secret-<resource-prefix>-<application_name>-mongo-root-password`.
A site with its own name that was installed before release 13.14 gets this secret at its next update; the password stays the
same. Do that update without changing `database_password_length` or `restore_data_keys`, or the secret would get
another password than the database has. Update such a site before you install a second MongoDB for the same tenant.

To retrieve the root password for a `mongosh` connection:
```bash
ROOT_PASS=$(gcloud secrets versions access latest \
  --secret=<secret-name> --project "$PROJECT")
kubectl exec -n "$NAMESPACE" <pod-name> -- \
  mongosh --username admin --password "$ROOT_PASS" --authenticationDatabase admin
```

See [App_GKE](App_GKE.md) for the Secret Store CSI integration and
rotation.

### D. Artifact Registry — container image

The official `mongo` image is mirrored into the project's Artifact Registry before
deployment so pods never pull directly from Docker Hub. The mirrored image URI is
reported in the `container_image` output.

- **Console:** Artifact Registry → select the repository.
- **CLI:**
  ```bash
  gcloud artifacts docker images list \
    <region>-docker.pkg.dev/$PROJECT/<registry-repo> --project "$PROJECT"
  ```

### E. Networking & ingress

By default the MongoDB Kubernetes Service is **ClusterIP** — MongoDB is a
database backend meant to be consumed by other in-cluster workloads (e.g.
RocketChat), and ClusterIP already provides cross-namespace access within the
cluster via DNS, so no LoadBalancer is needed. Switch to `LoadBalancer` only if
external access to the raw MongoDB wire protocol (port 27017) is genuinely
required.

- **Console:** Kubernetes Engine → Services & Ingress; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get svc -n "$NAMESPACE"
  # Get the LoadBalancer external IP:
  kubectl get svc -n "$NAMESPACE" <service-name> \
    -o jsonpath='{.status.loadBalancer.ingress[0].ip}'
  ```

The `mongodb_endpoint` output provides the ready-to-use connection URI
(`mongodb://<ip>:27017` for LoadBalancer or the in-cluster DNS URI for ClusterIP).

See [App_GKE](App_GKE.md) for custom domains, static IPs, and
Cloud CDN details.

### F. Cloud Logging & Monitoring

Pod stdout/stderr (including `mongod` startup and query logs) flow to Cloud
Logging. GKE and Persistent Disk metrics flow to Cloud Monitoring.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read \
    'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. MongoDB Application Behaviour

- **Standalone mode only.** This module deploys a single `mongod` instance.
  MongoDB replica sets (change streams, transactions, oplog replication) require
  authentication key files and `rs.initiate()` setup that are outside the scope
  of this module. `max_instance_count` is enforced at 1.
- **First startup initialisation.** On the very first boot with a fresh PVC,
  MongoDB creates the root user (`MONGO_INITDB_ROOT_USERNAME`, default `admin`)
  and the initial database (`MONGO_INITDB_DATABASE`, default `admin`). These
  values are **immutable after the PVC has been written** — changing them after
  first deploy has no effect (the init script runs only once per data directory).
- **WiredTiger cache sizing.** MongoDB's WiredTiger storage engine defaults its
  cache to approximately `(memory_limit − 1 GiB) × 0.5`. With the default `2Gi`
  limit the cache is ~500 MiB, which is sufficient for development. Scale the
  `memory_limit` to `4Gi`–`8Gi` for production document workloads.
- **Startup probe tolerance.** GKE Autopilot must provision a node, attach the
  PVC, and pull the image before `mongod` starts. The startup probe allows up to
  ~8 minutes (`failure_threshold = 45`, checking every 10 seconds). On subsequent
  pod restarts on a warm node the startup is much faster.
- **Journal flush on shutdown.** `termination_grace_period_seconds` is set to
  60 seconds (default) so Kubernetes waits for `mongod` to flush the write-ahead
  journal before forcibly killing the process — preventing journal corruption.
- **Connection string.** The correct format to connect with the root credential
  is:
  ```
  mongodb://<username>:<password>@<host>:<port>/<db>?authSource=admin
  ```
  The `authSource=admin` parameter is required when connecting to non-admin
  databases with the root account.
- **Health probes.** Both the startup and liveness probes use `type = "TCP"` on
  port 27017. MongoDB speaks its own binary wire protocol — HTTP probes always
  fail with a protocol error.
- **No scheduled tasks.** MongoDB does not require any platform-side cron jobs.
  Application-level tasks (index builds, TTL indices) are managed from within the
  application or via `mongosh`.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for MongoDB are listed; every other input is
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
| `application_name` | `mongodb` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `MongoDB` | Friendly name shown in the Console. |
| `application_description` | _(set)_ | Workload description annotation. |
| `application_version` | `7.0` | MongoDB image version tag; increment to roll out a new version. Major upgrades change the on-disk format — test against a replica before upgrading production. |
| `mongo_root_username` | `admin` | Root username (`MONGO_INITDB_ROOT_USERNAME`). **Immutable after first PVC write.** |
| `mongo_initdb_database` | `admin` | Initial database created on first startup. **Immutable after first PVC write.** |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `1000m` | CPU per pod. Scale to `2000m` for aggregation-heavy workloads. |
| `memory_limit` | `2Gi` | Memory per pod. WiredTiger cache ≈ `(limit − 1 GiB) × 0.5`; scale to `4Gi`–`8Gi` for production. |
| `min_instance_count` | `1` | Minimum replicas. Must be 1 for single-node mode. |
| `max_instance_count` | `1` | Maximum replicas. **Enforced at 1** — replica sets are not supported by this module. |
| `container_port` | `27017` | MongoDB wire-protocol port. Sets both the Service port and `mongod`'s listen port. |
| `enable_image_mirroring` | `true` | Mirror the `mongo` image into Artifact Registry before deployment. |
| `enable_vertical_pod_autoscaling` | `false` | Let Autopilot tune resource requests automatically. |

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. `MONGO_INITDB_ROOT_USERNAME` and `MONGO_INITDB_DATABASE` are injected automatically. |
| `secret_environment_variables` | `{}` | Secret Manager references injected as env vars. Provide `MONGO_INITDB_ROOT_PASSWORD` here to use a custom password instead of the auto-generated one. |
| `secret_propagation_delay` | `30` | Seconds to wait after the root password secret is created before the pod starts. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `ClusterIP` | `ClusterIP` restricts access to within the cluster (sufficient for in-cluster consumers via DNS); `LoadBalancer` exposes port 27017 with an external IP. |
| `workload_type` | `null` | Always a `StatefulSet` with the disk (`stateful_pvc_enabled = true`, the default), also when `Deployment` is set here. |
| `session_affinity` | `None` | No session stickiness required for MongoDB wire-protocol connections. |
| `gke_cluster_name` | `""` | GKE cluster name; leave empty for auto-discovery. |
| `namespace_name` | `""` | Kubernetes namespace; leave empty to auto-generate. |
| `termination_grace_period_seconds` | `60` | Grace period for `mongod` to flush the journal before SIGKILL. |
| `deployment_timeout` | `1800` | Seconds Terraform waits for the StatefulSet rollout (covers node provisioning + PVC attach). |
| `enable_network_segmentation` | `false` | Create Kubernetes NetworkPolicy resources to restrict ingress/egress. |

### Group 7 — StatefulSet & PVC

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | A disk of its own for `/data/db`, on by default. With `false` **all data is lost at every restart**. |
| `stateful_pvc_size` | `20Gi` | Storage size. Cannot be decreased after creation; provision 2–3× expected data volume. |
| `stateful_pvc_mount_path` | `/data/db` | Must match MongoDB's `--dbpath`. Do not change. |
| `stateful_pvc_storage_class` | `standard-rwo` | GKE Autopilot SSD default. Use `premium-rwo` for high-throughput workloads. |
| `stateful_headless_service` | `null` | Create a headless Service for stable pod DNS entries. |
| `stateful_pod_management_policy` | `null` | `OrderedReady` or `Parallel` pod creation order. |
| `stateful_update_strategy` | `null` | `RollingUpdate` or `OnDelete`. |
| `stateful_fs_group` | `0` | fsGroup GID (note: `999` is **hardcoded** in the module for MongoDB — this variable has no effect). |

### Group 8 — Resource Quota

| Variable | Default | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Cap namespace CPU/memory/object counts. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Must use binary units (`4Gi`, `8192Mi`)** — bare integers are read as bytes and block scheduling. |

### Group 9 — Reliability Policies

| Variable | Default | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protect availability during node upgrades. |
| `pdb_min_available` | `1` | Minimum pods available during disruption (for single-node MongoDB, `1` is the only sensible value). |
| `enable_topology_spread` | `false` | Spread pods across zones. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe_config` | TCP, 20s delay, failure_threshold 18 | Foundation-level TCP probe input on port 27017. The container's actual startup probe is hardcoded in the module to `failure_threshold = 45` (~8 minutes) to cover GKE Autopilot node provisioning + PVC attach + image pull — see [Section 3](#3-mongodb-application-behaviour). |
| `health_check_config` | TCP, 30s delay, failure_threshold 3 | TCP liveness probe on port 27017. |
| `uptime_check_config` | disabled | Uptime check — disabled by default as MongoDB is an internal service. |
| `alert_policies` | `[]` | Optional Cloud Monitoring metric alert policies. |

### Group 11 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Kubernetes Jobs run before the MongoDB pod starts. Not required for MongoDB — no database bootstrap job is needed. |
| `cron_jobs` | `[]` | Scheduled CronJobs. MongoDB has no required platform-side scheduled tasks. |

### Group 12 — CI/CD & GitHub Integration

Standard App_GKE Cloud Build / Cloud Deploy integration — see
[App_GKE](App_GKE.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | NFS is not required for MongoDB — use the StatefulSet PVC instead. |

### Group 14 — Cloud Storage & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `false` | MongoDB does not require a GCS bucket. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options for storage and registry. |
| `max_images_to_retain` | `7` | Recent images to keep in Artifact Registry. |

### Group 17 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron (UTC) of the CronJob `SERVICE-files-export`, which a site with a data disk (`stateful_pvc_enabled = true`) gets: a snapshot of the disk is archived to the backups bucket (`backups/backup-<time>.tar.gz`). The archive holds MongoDB's data files as they were at that moment, as after a power cut; it is **not** a `mongodump`, and the module has no `mongodump` job (add one with `cron_jobs` if you want dumps). Without a data disk there is no backup job. See [App_GKE](App_GKE.md), Group 17. |
| `backup_retention_days` | `7` | Days the backup job keeps its archives (older ones are removed after a new one is complete; the newest three stay); raise to 30–90 for production/compliance. |
| `restore_data_keys` | `{}` | Only at the first deployment of a site you restore into: the password of the site that made the backup. See below. |

**The password after a restore.** MongoDB keeps its administrator in the data files, with the password of the site that made
the backup. The password itself is only in that site's secret (the output `data_key_secrets` names it), not in a backup. Keep
its value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`), and give it to the
site you restore into at its first deployment: `restore_data_keys = { MONGO_INITDB_ROOT_PASSWORD = "..." }`. From release
13.14 each backup notes a fingerprint of it, and a restore into a site with another password stops before it changes
anything and says how to go on. Without the old password the data is not lost, but only MongoDB's own way of starting
without sign-in opens it. A password you supply yourself in `secret_environment_variables` is not compared: give the new
site the same secret. The administrator also keeps the old site's name: give the new site the same `mongo_root_username`.

After the update to 13.14, make a new backup and note the password: older backups carry no fingerprint, and a restore from
them only warns.

### Group 19 — Custom Domain & Static IP

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisions the Gateway HTTPS ingress (zero-config `<ip>.nip.io` hostname when `application_domains` is empty) — unusual for a non-HTTP database service; actual `mongodb://` traffic is served by the L4 LoadBalancer Service, not this HTTP(S) ingress. |
| `application_domains` | `[]` | Custom domain names. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |
| `network_tags` | `["nfsserver"]` | Node/pod network tags for firewall rules. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |

### Group 20 — Identity-Aware Proxy (IAP)

IAP is not recommended for MongoDB (a database, not a web application). Restrict
access instead via `service_type = "ClusterIP"` or Kubernetes NetworkPolicy.

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Not recommended for MongoDB. Use NetworkPolicy or ClusterIP. |

> A person allowed into one app with IAP also passes the Google sign-in of the other apps with IAP in the same project:
> have only one per project, or the same people in all. More in [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Group 21 — Cloud Armor

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attach a Cloud Armor policy to the Ingress backend. |
| `admin_ip_ranges` | `[]` | CIDRs allowed privileged access. |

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
| `service_external_ip` | External LoadBalancer IP (when the service type is LoadBalancer). |
| `mongodb_endpoint` | Ready-to-use MongoDB connection URI (`mongodb://...`). ClusterIP deployments return the in-cluster DNS URI; LoadBalancer deployments return the external URI. |
| `statefulset_name` | Name of the StatefulSet. |
| `storage_buckets` | Created Cloud Storage buckets (empty by default for MongoDB). |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `initialization_jobs` | Names of any initialization jobs run. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details. |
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
| `stateful_pvc_enabled` | `true` (default) | Critical | Without a PVC, all MongoDB data is lost on every pod restart, rolling update, or node eviction. |
| `stateful_pvc_mount_path` | `/data/db` (default) | Critical | Must match MongoDB's `--dbpath`. Mounting elsewhere causes `mongod` to write to the ephemeral layer — all data lost on restart. |
| `MONGO_INITDB_ROOT_PASSWORD` | auto-generated (default) | Critical | MongoDB starts without authentication if the env var is absent. Any caller inside the cluster gains unrestricted admin access. Never remove or clear it. |
| `mongo_root_username` / `mongo_initdb_database` | set once | Critical | Baked into the data directory on first init. Changing after the PVC exists causes startup failure. |
| `quota_memory_requests` / `quota_memory_limits` | binary units (`4Gi`) | Critical | Bare integers are read as bytes by Kubernetes, blocking all pod scheduling. |
| `stateful_pvc_size` | `20Gi` min, size for workload | High | A full disk causes `mongod` to crash with `No space left on device`. Provision 2–3× expected data volume. Size cannot be decreased after creation. |
| `memory_limit` | `4Gi` for production | High | WiredTiger cache is ~50% of `(limit − 1 GiB)`. Insufficient cache causes excessive disk I/O and severe query degradation. |
| `workload_type` | `null` (default) | Low | With the disk the module always uses a `StatefulSet`; a `Deployment` set here has no effect. |
| `application_version` | test major upgrades first | High | MongoDB major version upgrades change the on-disk storage format. Downgrading is not supported. Always test against a replica of the production PVC. |
| `backup_schedule` | active and tested | High | The only scheduled backup is the foundation's archive of a snapshot of the data disk (not a `mongodump`), and only on a site with a data disk. A missed backup combined with deletion of the persistent volume on destroy results in permanent data loss. |
| `service_type` | `ClusterIP` for DB-tier services (already the default) | High | `LoadBalancer` exposes port 27017 with a public IP. Leave the `ClusterIP` default in place unless external access is explicitly required, and use firewall rules or NetworkPolicy if you do switch it. |
| `termination_grace_period_seconds` | `60` (default) | High | Too short a grace period risks journal corruption on shutdown if in-flight writes have not been flushed. |
| `cpu_limit` | `2000m` for production | Medium | Aggregation pipelines and index builds are CPU-intensive. Below `500m`, complex queries degrade significantly. |
| `replica set` | standalone only | High | This module is single-node. Change streams, transactions, and oplog replication require a replica set — use a Helm-based deployment for multi-node topologies. |
| `enable_iap` | `false` (default) | Low | IAP is not applicable for database services. Use NetworkPolicy or ClusterIP for access control instead. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_GKE](App_GKE.md)**. MongoDB_GKE has no separate Common module; all
MongoDB-specific configuration is self-contained in the module.

<!-- related-guides -->

## Related guides

- [Hands-on lab: MongoDB on GKE Autopilot](../labs/MongoDB_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- Deployed alongside [Elasticsearch on GKE Autopilot](Elasticsearch_GKE.md), [Meilisearch on GKE Autopilot](Meilisearch_GKE.md), [Qdrant on Google Cloud Run](Qdrant_CloudRun.md) in the **Shared Data Services** solution.
