---
title: "Rocket.Chat on GKE Autopilot"
description: "Configuration reference for deploying Rocket.Chat on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Rocket.Chat on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/RocketChat_GKE.png" alt="Rocket.Chat on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Rocket.Chat is an open-source, self-hosted team-communication platform — a
Slack/Teams alternative built on Node.js and Meteor, with channels, direct messages,
threads, voice/video, and an omnichannel/LiveChat layer. This module deploys
Rocket.Chat on **GKE Autopilot** on top of the [App_GKE](App_GKE.md) foundation,
which provisions and manages the shared Google Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services Rocket.Chat uses and how to explore and
operate them from the Google Cloud Console and the command line. For the mechanics
common to every GKE application — Workload Identity, ingress, autoscaling, CI/CD,
Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the
deployment lifecycle — refer to the [App_GKE foundation guide](App_GKE.md) rather
than repeating them here.

---

## What Rocket.Chat costs on RAD, and how that compares

**Running Rocket.Chat in your own GCP project costs about $52.86/month in Google Cloud charges; RAD's module fee is a one-time 110 credits (or 99 credits in a RAD-managed project), covering setup and support -- not the ongoing cloud bill, which Google bills you directly in your own project or RAD meters hourly in credits in a RAD-managed one.**
If you deploy into a RAD-managed project you can pause the whole thing for free when you are not using it -- see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below.

### What you pay on RAD

| | Your own project | RAD-managed project |
|---|---|---|
| Module fee | 110 credits, once | 99 credits, once (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | ~$52.86/month, billed to your own billing account at Google's list price | ~80 credits/day, metered hourly by RAD at list price plus margin |

**Why the two columns differ.** The RAD-managed figure includes the GKE cluster's management fee (about US$73 a month) and the project's shared foundation. In your own project, Google's free tier covers the management fee of one cluster per billing account, which the own-project figure assumes. It is estimated from Google's list prices, because there is not yet enough RAD-managed GKE history to measure it, so the deploy confirmation does not quote it. A second GKE application in the same RAD-managed project shares the cluster and adds only its own pods.

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| GKE Autopilot pod, 1x vCPU / 4 GiB | $46.86 |
| Cloud NAT and networking | $5.00 |
| Cloud Storage (add-ons, backups) | $1.00 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~$73 |
| **Total** | **$52.86** |

### How it compares

- Running it yourself on a bare VPS is still the cheapest cash option -- Hetzner CPX22 (2 vCPU/4GB) runs about **$24/month**, a DigitalOcean 2 vCPU/4GB Droplet is also **$24/month**, and a GCP Compute Engine e2-standard-2 (2 vCPU/8GB) is about **$49/month** -- plus the admin's own time for backups, security patches and upgrades, which RAD's managed Cloud SQL, Secret Manager and monitoring cover for you -- but RAD's price is never meant to beat a VPS, only to replace the admin time a VPS still needs.
- A team chat platform is used continuously during work hours, so the running cost above reflects real day-to-day traffic rather than occasional use -- it is the number to watch, not the module fee.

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

In your own project (or once you are past the 30-day restore window above), the alternative is to delete Rocket.Chat outright and redeploy it later. A redeploy costs the module fee again (builds are included) -- 110 credits.

Deleting saves money only once Rocket.Chat would otherwise sit unused long enough to clear that redeploy cost against its own daily running cost -- against the own-project total above, that works out to about 7 days or more. There is no database here to keep running after you delete it -- most of the running cost is the GKE pod itself, plus a share of the cluster management fee if other GKE apps run in the same project, so deleting this app recovers nearly all of the figure above.

**Keep data first:** nightly backups go to a bucket inside the deployment and are deleted with it, so copy the latest backup out before deleting if you want to keep it.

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

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; radmodules.dev/pricing for RAD's own fees and daily-credit estimates; https://cloud.google.com/resource-manager/docs/delete-restore-projects for the pause/restore mechanics.

## 1. Overview

Rocket.Chat runs as a Node.js/Meteor **StatefulSet** with its datastore embedded in
the same pod. The deployment wires together a focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Node.js/Meteor pod, 1 vCPU / 2 GiB by default; a single StatefulSet replica |
| Datastore | Embedded MongoDB 6.0 replica set | Baked into the image — no Cloud SQL. Single-node replica set (`rs0`) over `127.0.0.1` |
| Persistence | Persistent Disk PVC (block storage) | The MongoDB data directory `/data/db` is on a `ReadWriteOnce` PVC — required for WiredTiger |
| Secrets | Secret Manager | Optional API token (`enable_api_key`) |
| Ingress | LoadBalancer / Cloud Load Balancing | External by default (public-facing chat app); optional custom domain + managed certificate + Gateway |

**Sensible defaults worth knowing up front:**

- **MongoDB is embedded, not managed.** Meteor's real-time reactivity tails the
  MongoDB oplog, which only a **replica set** provides. No managed datastore here
  offers a MongoDB replica set, so the module bundles a single-node replica set
  (`rs0`) into the pod image. There is no Cloud SQL instance.
- **MongoDB 6.0 from the Debian bullseye repo.** The `rocketchat/rocket.chat` base
  image is Debian **bullseye** (glibc 2.31); the Dockerfile installs MongoDB 6.0 from
  the bullseye APT repo because the bookworm/7.0 package needs glibc ≥ 2.34.
- **`stateful_pvc_enabled = true` is required.** MongoDB's WiredTiger storage engine
  needs a real block filesystem — a `gcsfuse` mount corrupts it. The GKE deploy
  defaults enable a StatefulSet PVC at `/data/db` (matching `MONGO_DBPATH`). Setting
  `stateful_pvc_enabled = true` auto-resolves `workload_type` to `StatefulSet`.
- **Single replica only.** `min_instance_count = 1` and `max_instance_count = 1`. The
  PVC is `ReadWriteOnce` and the embedded MongoDB is a single writer; a second replica
  cannot attach the disk.
- **Port 3000.** Rocket.Chat listens on port 3000; the entrypoint sets `PORT=3000`.
- **Health on `/api/info`.** Startup, liveness, and uptime checks target `/api/info`,
  which returns 200 only once the server and its replica set are ready.
- **LoadBalancer by default.** Rocket.Chat is a public-facing chat app, so the Service
  gets an external IP out of the box; a custom domain + Gateway (and optional IAP) is
  available for a stable hostname and managed certificate.
- **The first administrator is created at the first start.** The outputs `admin_username`
  and `admin_password_secret` say how to sign in. The setup wizard is switched off, so a
  visitor cannot make themselves administrator.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the Rocket.Chat workload

Rocket.Chat runs as a StatefulSet pod scheduled on Autopilot, which bills for the
CPU/memory the pod requests. Because the MongoDB data set lives on a `ReadWriteOnce`
PVC and the app is a single writer, the workload is a single replica.

- **Console:** Kubernetes Engine → Workloads → select the Rocket.Chat StatefulSet to
  see the pod, PVC, and events.
- **CLI:**
  ```bash
  kubectl get statefulset,pods,pvc,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pvc -n "$NAMESPACE"
  ```

See [App_GKE](App_GKE.md) for how Autopilot, StatefulSets, and PVCs are managed.

### B. Embedded MongoDB (no Cloud SQL)

There is **no Cloud SQL instance** — `database_type = "NONE"`. MongoDB runs inside the
Rocket.Chat pod as a single-node replica set (`rs0`) over `127.0.0.1:27017`, with its
data on the StatefulSet PVC at `/data/db`. The entrypoint starts `mongod`, initiates
the replica set on first boot, waits for `PRIMARY`, and then launches Rocket.Chat.

```bash
# Confirm the embedded MongoDB reached PRIMARY on boot:
kubectl logs -n "$NAMESPACE" statefulset/<service-name> | grep -i "replica set rs0 is PRIMARY"
# Open a mongosh shell inside the pod (for maintenance / mongodump):
kubectl exec -it -n "$NAMESPACE" <pod> -- mongosh "mongodb://127.0.0.1:27017/rocketchat?replicaSet=rs0"
```

### C. Persistent Disk PVC (MongoDB data)

The MongoDB data set lives on a StatefulSet PVC (`standard-rwo` Balanced PD by
default) mounted at `/data/db`. This block volume is what makes WiredTiger safe — do
**not** replace it with a `gcsfuse` mount.

- **Console:** Kubernetes Engine → Storage → Persistent Volume Claims; Compute Engine
  → Disks.
- **CLI:**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  gcloud compute disks list --project "$PROJECT" --filter="name~pvc"
  ```

See [App_GKE](App_GKE.md) for StorageClasses, PVC sizing, and CMEK.

### D. Cloud Storage

A dedicated **Cloud Storage** bucket is provisioned for backups and uploaded-file
storage alongside the PVC. The workload service account is granted access.

- **Console:** Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/          # bucket name is in the Outputs
  ```

### E. Secret Manager

When `enable_api_key = true`, a random API token is generated and stored in Secret
Manager for external integrations, materialised into the namespace via the Secret
Store CSI driver. No other application secrets are created here — Rocket.Chat mints
and stores its own keys in MongoDB during first-run setup.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~api-key"
  kubectl get secrets -n "$NAMESPACE"
  ```

### F. Networking & ingress

By default the workload is a **LoadBalancer** Service (external IP), reachable from a
browser without further configuration. For a stable hostname and managed TLS, enable
a custom domain with a Google-managed certificate (Gateway API) and, optionally, IAP.
A static IP is reserved by default so the address survives redeploys.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

When you attach a custom domain, set `ROOT_URL` to that hostname. See [App_GKE](App_GKE.md).

### G. Cloud Logging & Monitoring

Pod stdout/stderr (both Rocket.Chat and the embedded `mongod`) flow to Cloud Logging;
GKE metrics flow to Cloud Monitoring. An optional uptime check targets `/api/info`.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Rocket.Chat Application Behaviour

- **Embedded replica-set bootstrap.** On every pod start the entrypoint starts
  `mongod --replSet rs0`, initiates the replica set once (idempotent), waits until the
  node is `PRIMARY`, then exports `MONGO_URL` / `MONGO_OPLOG_URL` and starts
  Rocket.Chat. The oplog URL enables Meteor's real-time updates.
- **First administrator.** At its first start Rocket.Chat creates the user named by the
  output `admin_username`, only while no administrator exists. The password is in the
  Secret Manager secret named by the output `admin_password_secret`. The setup wizard
  does not open.
- **Data persistence.** All state (messages, users, settings) lives in the embedded
  MongoDB on the PVC at `/data/db`. Deleting the PVC deletes the workspace.
- **`ROOT_URL` correctness.** The entrypoint defaults `ROOT_URL` to the computed
  service URL. If you serve Rocket.Chat on a custom domain, set `ROOT_URL` (via
  `environment_variables`) to that URL, or links and OAuth redirects point at the
  wrong host.
  Sites deployed before 2026-12-25 used `http://localhost:3000` whatever the service URL was, so
  invitation links, links in mails and sign-in callbacks did not work for anybody else. The next update
  corrects the address, also in **Administration → Workspace → Settings → General → Site URL** where it was stored,
  unless you had set another one there. Send invitations again that were made before.
- **Updates recreate the single pod.** With one StatefulSet replica on a `RWO` PVC, a
  rollout terminates the old pod before the new one attaches the disk — brief downtime
  is expected during version upgrades.
- **Health path.** Startup and liveness probes target `/api/info`. Allow a few minutes
  on first boot for the replica-set election and Rocket.Chat's initial migrations.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings
specific to or notable for Rocket.Chat are listed; every other input is inherited from
[App_GKE](App_GKE.md) with its standard behaviour and defaults.

### Group 1 — Project & Identity

| Variable | Default | Description |
|---|---|---|
| `project_id` | _(required)_ | Target Google Cloud project. |
| `region` | `us-central1` | Region for the workload and regional resources. |

### Group 2 — Deployment Environment

| Variable | Default | Description |
|---|---|---|
| `tenant_id` | `demo` | Short suffix that makes resource names unique per environment. Use `gke` to run alongside a Cloud Run variant. |
| `support_users` | `[]` | Emails granted project access and monitoring alerts. |
| `resource_labels` | `{}` | Labels applied to all resources for cost/ownership tracking. |

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `rocketchat` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `RocketChat Vector Database` | Human-readable name shown in the Console (default carries a legacy label; override to something like `Rocket.Chat Team Chat`). |
| `application_version` | `latest` | Rocket.Chat image tag; `latest` pins the build to `6.12.1`. Pin to a specific release in production. |
| `enable_api_key` | `false` | Generate a random API token in Secret Manager for external integrations. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `1000m` | CPU per pod. |
| `memory_limit` | `4Gi` | Memory per pod; Rocket.Chat + embedded MongoDB share it. |
| `min_instance_count` | `1` | Keep at 1 — GKE requires min ≥ 1 and the embedded MongoDB is single-writer. |
| `max_instance_count` | `1` | **Keep at 1** — the `RWO` PVC and single-writer MongoDB forbid a second replica. |
| `timeout_seconds` | `300` | Maximum request duration (0–3600 seconds). |
| `enable_cloudsql_volume` | `false` | Not applicable — Rocket.Chat has no SQL database. |
| `enable_image_mirroring` | `true` | Mirror the Rocket.Chat image into Artifact Registry. |

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. Do not set `MONGO_URL`/`MONGO_OPLOG_URL`/`MONGO_DBPATH` — the entrypoint owns them. Use `OVERWRITE_SETTING_*` to seed admin settings; set `ROOT_URL` for a custom domain. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | How the Kubernetes Service is exposed; external by default since Rocket.Chat is a public-facing chat app. |
| `workload_type` | `null` | Auto-resolves to `StatefulSet` when `stateful_pvc_enabled = true` (required). |
| `session_affinity` | `None` | Set `ClientIP` for stable WebSocket routing behind a load balancer. |
| `termination_grace_period_seconds` | `60` | Seconds after SIGTERM before SIGKILL — allow MongoDB to flush and shut down cleanly. |
| `enable_network_segmentation` | `false` | Create Kubernetes NetworkPolicy resources. |

### Group 7 — StatefulSet

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | **Set `true` (required).** MongoDB's WiredTiger engine needs block storage — `gcsfuse` corrupts it. Auto-selects StatefulSet. |
| `stateful_pvc_size` | `20Gi` | Per-pod PVC size; size to hold the MongoDB data set. Cannot be decreased. |
| `stateful_pvc_mount_path` | `/data/db` | **Must equal `MONGO_DBPATH`** so the PVC holds the MongoDB data set. |
| `stateful_pvc_storage_class` | `standard-rwo` | `standard-rwo` (Balanced PD) or `premium-rwo` (higher IOPS for MongoDB). |
| `stateful_fs_group` | `3000` | fsGroup GID for PVC write access (Rocket.Chat Helm chart default). |

### Group 8 — Resource Quota

| Variable | Default | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Create a namespace ResourceQuota. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Binary units only** (`4Gi`, `8192Mi`) — bare integers are bytes and block scheduling. |

### Group 9 — Reliability Policies

| Variable | Default | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protect availability during node upgrades. |
| `pdb_min_available` | `1` | Minimum pods available during voluntary disruptions. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/info` 60s delay, 40 failures | Startup probe. Allow a few minutes on first boot. |
| `liveness_probe` | HTTP `/api/info` 30s delay | Liveness probe. |
| `uptime_check_config` | disabled | Optional Cloud Monitoring uptime check against `/api/info`. |
| `alert_policies` | `[]` | Optional metric alert policies. |

### Group 11 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | No default init job — the embedded MongoDB is bootstrapped by the entrypoint. |
| `cron_jobs` | `[]` | Kubernetes CronJobs (e.g., `mongodump` backups). |
| `additional_services` | `[]` | Sidecar or helper services deployed alongside Rocket.Chat. |

### Group 12 — CI/CD & Binary Authorization

Standard App_GKE Cloud Build / Cloud Deploy integration — see [App_GKE](App_GKE.md).
Key inputs: `enable_cicd_trigger`, `github_repository_url`, `github_token`,
`enable_cloud_deploy`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | NFS off by default; MongoDB uses the block PVC. Enable only for uploaded-file sharing. |
| `nfs_mount_path` | `/mnt/nfs` | Mount path inside the container. |

### Group 14 — Cloud Storage & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Create the backup/file bucket. |
| `gcs_volumes` | `[]` | GCS Fuse mounts — **not** for MongoDB data (use the PVC). |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(set)_ | Artifact Registry cleanup policy. |

### Group 17 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron (UTC) of the CronJob `SERVICE-files-export`: a snapshot of the data disk is archived to the backups bucket (`backups/backup-<time>.tar.gz`). The archive holds MongoDB's data files as they were at that moment, not a `mongodump`. See [App_GKE](App_GKE.md), Group 17. |
| `backup_retention_days` | `7` | Days the backup job keeps its archives (older ones are removed after a new one is complete; the newest three stay); raise to 30–90 for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_format` | restore options | Restore an archive of the backup job into a new site on deploy (`backup_file`). It does not load a MongoDB dump. |

### Group 19 — Custom Domain, Static IP & Networking

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provision Gateway for custom hostnames + managed certificate. Set `ROOT_URL` to match. |
| `application_domains` | `[]` | Hostnames to serve. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |

### Group 20 — Identity-Aware Proxy (IAP)

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in in front of Rocket.Chat (requires `enable_custom_domain`). |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Required when IAP is enabled (sensitive). |

> A person allowed into one app with IAP also passes the Google sign-in of the other apps with IAP in the same project:
> have only one per project, or the same people in all. More in [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Group 21 — Cloud Armor

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attach a Cloud Armor (WAF) policy to the Ingress backend. |
| `admin_ip_ranges` | `[]` | CIDRs allowed privileged access. |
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
| `service_external_ip` | External IP (when a static IP is reserved). |
| `service_url` | URL to reach the Rocket.Chat web UI. |
| `rocketchat_api_key_secret_id` | Secret Manager secret ID for the API token (empty when `enable_api_key = false`). |
| `statefulset_name` | Name of the StatefulSet. |
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `initialization_jobs` | Names of any setup jobs. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details (repo, trigger, registry). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | CI/CD GitHub details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `kubernetes_ready` | Whether the cluster/workload is ready. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |
| `admin_password_secret` | Secret Manager secret holding the generated admin password. |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_GKE](App_GKE.md) foundation engine, which validates values *and combinations* at plan time — `workload_type = "Deployment"` with `stateful_pvc_enabled = true`, IAP with no authorized identities, non-binary quota units, an out-of-range `backup_retention_days`. Invalid configuration fails the **plan** with a clear, named error before any resource is created.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | Critical | On `gcsfuse` (the default when unset) MongoDB's WiredTiger data set corrupts — the workspace is unrecoverable. |
| `stateful_pvc_mount_path` | `/data/db` | Critical | Any other path means the PVC does not hold the MongoDB data set; data lives on the ephemeral pod filesystem and is lost on restart. |
| `max_instance_count` | `1` | Critical | The `RWO` PVC and single-writer MongoDB cannot support a second replica; the surge pod fails to attach the disk and corrupts state if forced. |
| PVC / `/data/db` (auto) | Never delete | Critical | Deleting the PVC deletes the entire workspace. |
| `workload_type` | leave `null` | High | Setting `Deployment` with `stateful_pvc_enabled = true` fails at plan time; leave it unset to auto-resolve to StatefulSet. |
| `ROOT_URL` (custom domain) | Match the served hostname | High | A mismatched `ROOT_URL` breaks invite links, file URLs, and OAuth callbacks. |
| `memory_limit` | `4Gi` (default) | High | Rocket.Chat plus MongoDB in one pod OOM below ~2 GiB under real load. |
| `quota_memory_requests` / `_limits` | binary units (`4Gi`, `8192Mi`) | Critical | Bare integers are bytes and block all pod scheduling in the namespace. |
| `stateful_pvc_storage_class` | `standard-rwo` (or `premium-rwo`) | Medium | `premium-rwo` gives MongoDB more IOPS for busy workspaces at higher cost. |
| `enable_pod_disruption_budget` | `true` | Medium | Disabling allows GKE to evict the pod during maintenance with no protection. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC-SC, backups, and image mirroring — see **[App_GKE](App_GKE.md)**. Rocket.Chat-specific
application configuration shared with the Cloud Run variant is described in
**[RocketChat_Common](RocketChat_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Rocket.Chat on GKE Autopilot](../labs/RocketChat_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Rocket.Chat Common — Shared Application Configuration](RocketChat_Common.md) — the configuration shared by both deployment targets.
