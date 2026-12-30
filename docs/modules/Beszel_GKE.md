---
title: "Beszel on GKE Autopilot"
description: "Configuration reference for deploying Beszel on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Beszel on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Beszel_GKE.png" alt="Beszel on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Beszel is a lightweight, open-source server-monitoring hub — historical resource
metrics, Docker container stats, and configurable alerts, built on PocketBase (Go
plus an embedded SQLite database). This module deploys the Beszel hub on
**GKE Autopilot** on top of the [App_GKE](App_GKE.md) foundation, which provisions
and manages the shared Google Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services Beszel uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics that are
common to every GKE application — Workload Identity, ingress, autoscaling, CI/CD,
Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the
deployment lifecycle — refer to the [App_GKE foundation guide](App_GKE.md) rather
than repeating them here.

---

## What Beszel costs on RAD, and how that compares

**Beszel on RAD's GKE Autopilot module costs about US$42 a month in your own Google Cloud project, with no extra licence fee** — Beszel is open source. In a project RAD manages for you, the same deployment is metered at **75 credits a day** (about 2,250 a month, about US$225 at the top-up price). Or see the [Cloud Run guide](Beszel_CloudRun.md) for the lower-cost option. If you only need Beszel occasionally — studying, a demo, a short-lived project — a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that monthly figure becomes a few dollars instead. See **Pause it for free**, below.

### What you pay on RAD

Beszel is open source, so there is no licence fee. You pay for three things:

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 75 credits (US$7.50 at the top-up price) | 67.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$42 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **75 credits a day**, about 2,250 a month (about US$225 at the top-up price; estimated from Google list prices, and including the cluster fee) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

**Why the two columns differ.** The RAD-managed figure includes the GKE cluster's management fee (about US$73 a month) and the project's shared foundation. In your own project, Google's free tier covers the management fee of one cluster per billing account, which the own-project figure assumes. It is estimated from Google's list prices, because there is not yet enough RAD-managed GKE history to measure it, so the deploy confirmation does not quote it. A second GKE application in the same RAD-managed project shares the cluster and adds only its own pods.

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the
database, file server and network are shared by every application in the project, so a second
application does not add a second database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 1x vCPU / 1 GiB | US$36.08 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total (excluding the shared GKE cluster fee)** | **about US$42** |

These prices are the same in africa-south1 (Johannesburg).

- **GKE Autopilot does not scale to zero.** At least one pod always runs, so the cost above applies whether or not anyone is using the app; extra pods are added only under load.

### How it compares, for monitoring a small server fleet

Beszel ships only as a self-hosted binary/Docker image — the project does not sell a hosted version, so the honest comparison is a bare server:

- A Hetzner CPX22 or DigitalOcean droplet (2 vCPU/4 GB, about US$24/month) or a GCP Compute Engine e2-standard-2 (2 vCPU/8 GB, about US$49/month) would run Beszel comfortably — in fact oversized, since Beszel's own footprint here is just 1 vCPU/1 GiB, so a smaller, cheaper instance class would do just as well.
- The difference is what's managed for you: on a bare VPS you own the operating system, security patches, and your own backup discipline. RAD's module gives you the compute, Secret Manager and Cloud Monitoring already wired up, for the module fee plus the Google Cloud usage above.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Beszel runs in **a project RAD manages for you**, deleting the whole project — rather than deleting
just this module — unlinks its billing first, then asks Google to delete the project outright. Google
keeps it, recoverable, for 30 days, and because billing is already unlinked, nothing is charged while it
waits. Unlike deleting one module, this does not tear down Cloud SQL, any VM or the compute resource one
by one: the whole project simply stops.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **Restoring is a check, not a rebuild.** Within 30 days, the project's owner can ask Google to undelete
  the project and reattach its billing account, then run **Update** on each deployment to confirm
  everything came back. Because nothing was individually destroyed, that Update finds the same resources
  already there, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **What this needs.** You must own the project (not one RAD only manages billing for), restore it
  yourself within 30 days — after that Google deletes it for good — and clear the tier's admission floor
  again (100 credits for the sandbox tier most study/demo use fits). Google says most services are fully
  working again within 36 hours of a restore.
- **One real gap: nightly backups do not survive.** Backups are written to a bucket inside the
  project, and that bucket keeps deleted objects for only 7 days (Cloud Storage soft delete, as the
  module sets it), so do not count on it once the project is deleted — even though the project
  itself is recoverable for 30 days. Copy a backup out (to Google Drive, or a bucket outside the
  project) before deleting if there is anything in it worth keeping; for a default install with
  nothing irreplaceable, this does not matter.

Source: [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects).

### Pay only while you use it, the other way: delete and redeploy

In your own project, or once the 30-day restore window above has passed, the way to stop paying is to
delete the deployment and deploy it again when you need it.

- **What a redeploy costs.** The module fee again (builds are included): 75 credits (US$7.50) at the top-up price. Deleting saves money only once Beszel would otherwise sit unused for about
  **3 days or more** — in your own project that is about US$1.40 a day, and
  in a RAD-managed one it is 75 credits a day.
- Most of the running cost here is usually the database and/or the shared file/cache VM or cluster. They stop only when nothing else in the project uses them, so deleting Beszel while another application shares the project saves only Beszel's own compute part.
- **Keep data first.** Nightly backups go to a bucket inside the deployment and are deleted with it, so
  copy the latest backup out before deleting if you want to keep it.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant gets the app in
  their own Google Cloud project for 15 minutes to 24 hours, within an allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either
  the trainer funds every place, or each participant pays for their own. Everything is deleted when the
  session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs the app for a client from a ring-fenced
  wallet it funds, and settles with the client directly. If the wallet runs low, billing pauses and the
  data is kept, so nobody receives an unexpected charge. At the end the partner hands the project over
  and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR, by card,
bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; RAD fees and the daily-credit estimate from [radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore window and backup-bucket caveat; prices change, check each source before relying on a figure.

## 1. Overview

Beszel runs as a single-replica Kubernetes **StatefulSet** on Autopilot, serving its
web UI and REST API on port 8090 and persisting all state to a block Persistent
Volume mounted at `/beszel_data`. The deployment wires together a deliberately small
set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Single Go pod, StatefulSet, 1 vCPU / 1 GiB by default, port 8090 |
| Database | **None** | Beszel embeds its own PocketBase/SQLite DB — no Cloud SQL is provisioned |
| Persistent storage | Persistent Disk (PVC) | 20 Gi block PVC at `/beszel_data` for all state (StatefulSet) |
| Cache & queue | **None** | Beszel does not use Redis; `enable_redis` is forced off |
| Secrets | Secret Manager | Generated password of the first administrator |
| Ingress | Cloud Load Balancing | Public by default through a Gateway with HTTPS on `<reserved-ip>.nip.io`; own domain optional |

**Sensible defaults worth knowing up front:**

- **No database, no Redis.** Beszel is self-contained — `database_type = "NONE"`,
  `enable_cloudsql_volume = false`, and `enable_redis = false`. All state is the
  embedded SQLite database under `/beszel_data`.
- **StatefulSet with a block PVC by default.** `stateful_pvc_enabled = true` (the
  GKE default), so `workload_type` auto-resolves to `StatefulSet` and a 20 Gi
  Persistent Disk is mounted at `/beszel_data`. A block PVC is the correct durable
  backing for SQLite (unlike a network file mount). Because the PVC covers `/beszel_data`,
  the GCS FUSE volume at the same path is disabled to avoid a double mount.
- **Single replica is deliberate.** `min_instance_count = max_instance_count = 1`.
  Beszel is a single-writer app (one SQLite file); do **not** raise the replica
  count.
- **`Recreate`-style update.** Only one pod may own the SQLite PVC at a time; the
  StatefulSet replaces the pod rather than running two against the same volume.
- **Port 8090.** Beszel's hub listens on 8090; the container port and probes are set
  accordingly.
- **Public by default.** `enable_custom_domain = true` creates a public Gateway with HTTPS. Without
  `application_domains` it uses the address `<reserved-ip>.nip.io`. To keep the site internal, set
  `enable_custom_domain = false` and `service_type = "ClusterIP"`; `ClusterIP` alone is not enough.
- **Health path `/api/health`.** Startup and liveness probes hit the hub's public,
  unauthenticated health endpoint (200 when ready).
- **The administrator exists before the site is reachable.** A new site starts with an
  administrator whose sign-in email is `admin_email` (default `admin@example.com`) and
  a generated password in Secret Manager (output `admin_password_secret`), so no visitor
  can claim it. A site that was set up earlier keeps its accounts and passwords; for it,
  that secret is not used.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the Beszel workload

Beszel is scheduled as a single-replica StatefulSet on Autopilot, which bills for
the CPU/memory the pod actually requests. Because the app is single-writer, it is
not horizontally scaled.

- **Console:** Kubernetes Engine → Workloads → select the Beszel workload to see the
  pod, StatefulSet, and events. Kubernetes Engine → Services & Ingress shows how it
  is exposed.
- **CLI:**
  ```bash
  kubectl get statefulset,pods,svc,pvc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=beszel
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type
(Deployment vs StatefulSet) are managed.

### B. Persistent Disk (PVC) — the `/beszel_data` volume

Beszel's entire state (the SQLite database, uploaded config, and historical metrics)
lives on a block Persistent Volume claimed by the StatefulSet and mounted at
`/beszel_data` (20 Gi by default).

- **Console:** Kubernetes Engine → Storage → Persistent Volume Claims; Compute
  Engine → Disks.
- **CLI:**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl describe pvc -n "$NAMESPACE" <pvc-name>
  gcloud compute disks list --project "$PROJECT" --filter="name~beszel"
  ```

> **Caution:** This PVC **is** the database. Deleting the StatefulSet with its PVC,
> or deleting the underlying disk, erases all monitoring history and the admin
> account. See [App_GKE](App_GKE.md) for StatefulSet and storage-class details.

### C. Secret Manager

The generated password of the first administrator is stored as
`secret-<prefix>-<app>-admin-password`; the output `admin_password_secret` names the
secret. It is read only while the site has no user: a password changed later in Beszel is
not written back, and changing the secret does not change Beszel. There is no encryption
key, JWT secret, or database password to manage (the DB is embedded SQLite).

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~beszel"
  ```

See [App_GKE](App_GKE.md) for the Secret Store CSI integration if you add secrets
via `secret_environment_variables`.

### D. Networking & ingress

By default a public Gateway with HTTPS on `<reserved-ip>.nip.io` leads to the site
(`enable_custom_domain = true`); the Service behind it is `ClusterIP`. Set `application_domains`
for your own domain. To keep the site internal, set `enable_custom_domain = false` and `service_type = "ClusterIP"`. Remote agents must
be able to reach the hub.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and static IP details.

### E. Cloud Logging & Monitoring

Pod stdout/stderr flow to Cloud Logging; GKE metrics flow to Cloud Monitoring, with
optional uptime checks and alert policies. (Note that Beszel itself is a monitoring
product — the GCP monitoring here observes the *hub*, not the machines Beszel watches.)

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Beszel Application Behaviour

- **No init job; schema is self-managed.** Beszel creates and migrates its embedded
  PocketBase/SQLite database automatically on first boot (and on every version
  upgrade). There is no `db-init` job because there is no external database.
- **State lives on the block PVC.** Everything under `/beszel_data` — the SQLite
  database, config, and historical metrics — is persisted to the Persistent Volume.
  Pod restarts and version upgrades reattach the same PVC, so history survives.
- **First sign-in.** Reach the service URL, sign in with `admin_email` and the password
  from the secret named by the output `admin_password_secret`, and change the password.
  If the container cannot tell whether the site has an administrator, it stops and is
  started again instead of opening the site. After signing in, add the systems to monitor
  and install the Beszel agent on each (the hub shows the agent install command and
  public key).
- **Single writer — do not scale out.** One SQLite file on one PVC means one pod may
  write. `min = max = 1`, and only one pod may own the PVC at a time. A plan-time
  guard rejects `min_instance_count > max_instance_count`.
- **Health path.** Startup and liveness probes target `/api/health`, which returns
  `200` once the hub is ready. Confirm the injected port/env:
  ```bash
  kubectl exec -n "$NAMESPACE" statefulset/<service-name> -- env | grep -i port
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Beszel are listed; every other input is
inherited from [App_GKE](App_GKE.md) with its standard behaviour and defaults.

### Group — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `beszel` | Base name for resources. Do not change after first deploy. |
| `application_version` | `latest` | Beszel image tag. `latest` resolves the base image to the pinned `0.21.2`; set an explicit tag to control upgrades. |
| `admin_email` | `admin@example.com` | Sign-in email of the first administrator. Used only while the site has no user yet. |

### Group — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `1000m` | CPU per pod; Beszel is lightweight, 1 vCPU is ample. |
| `memory_limit` | `1Gi` | Memory per pod; 512 Mi–1 Gi is typical. |
| `min_instance_count` | `1` | Kept at 1 — one SQLite writer. |
| `max_instance_count` | `1` | **Do not increase.** More than one pod corrupts the shared SQLite database. |
| `enable_cloudsql_volume` | `false` | No Cloud SQL Auth Proxy sidecar; Beszel uses embedded SQLite. |
| `enable_image_mirroring` | `true` | Mirror the Beszel image into Artifact Registry. |

### Group — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Internal by default; expose via custom domain / LoadBalancer for external agents. |
| `workload_type` | `null` → `StatefulSet` | Auto-resolves to `StatefulSet` because `stateful_pvc_enabled = true`. |
| `session_affinity` | `None` | Single pod, so sticky routing is unnecessary. |

### Group — StatefulSet

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Beszel is stateful — a block PVC backs its SQLite database. |
| `stateful_pvc_size` | `20Gi` | Per-pod PVC size for `/beszel_data`. |
| `stateful_pvc_mount_path` | `/beszel_data` | Mount path for the SQLite database and metrics history. |

### Group — Storage & Filesystem

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | NFS is off; Beszel persists to the block PVC, not NFS. |
| `gcs_volumes` | `[]` | Extra GCS Fuse mounts (the `/beszel_data` GCS volume is disabled when the PVC is used). |
| `create_cloud_storage` | `true` | Provision the declared storage bucket(s). |

### Group — Redis Cache & Queue

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` (effective) | The variable itself defaults `true`, but the wrapper's `main.tf` hardcodes `enable_redis = false` in the Foundation call and never forwards `var.enable_redis` — Beszel does not use Redis. |

### Group — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/health` 15s delay | Startup probe; 55-retry window for first-boot schema creation. |
| `liveness_probe` | HTTP `/api/health` 30s delay | Liveness probe. |
| `uptime_check_config` | `{ enabled=false, path="/api/health" }` | Optional Cloud Monitoring uptime check against the hub. |

All other inputs follow standard [App_GKE](App_GKE.md) behaviour.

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
| `service_url` | URL to reach Beszel. |
| `statefulset_name` | Name of the Beszel StatefulSet. |
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `initialization_jobs` | Names of any setup jobs (none by default). |
| `admin_password_secret` | Secret Manager secret with the generated password of the first administrator (`admin_email`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details (repo, trigger, registry). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | CI/CD GitHub details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `kubernetes_ready` | Whether the cluster/workload is ready. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_GKE](App_GKE.md) foundation engine, which validates values *and combinations* at plan time — IAP with no authorized identities, a `Deployment` workload type combined with `stateful_pvc_enabled = true`, binary-unit ResourceQuota memory values, `min_instance_count > max_instance_count`. Invalid configuration fails the **plan** with a clear, named error before any resource is created, so most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| StatefulSet PVC / underlying disk | Never delete | Critical | The PVC **is** the SQLite database — deleting it erases all monitoring history and the admin account. |
| `max_instance_count` | `1` | Critical | Running >1 pod against the shared SQLite PVC causes lock contention and database corruption. |
| `stateful_pvc_enabled` | `true` | Critical | Disabling it drops the durable block volume, so SQLite state is lost on pod restart. |
| `workload_type` | leave `null` (→ StatefulSet) | High | Setting `Deployment` with `stateful_pvc_enabled = true` fails a plan-time guard. |
| `enable_cloudsql_volume` / `database_type` | `false` / no SQL | High | Beszel has no external DB; enabling Cloud SQL provisions an unused instance and misconfigures startup. |
| `enable_custom_domain` | `true` (default) | High | With `false` and `service_type = "ClusterIP"`, remote agents outside the cluster cannot reach the hub. |
| `enable_iap` | only for the UI, never with off-Google agents | High | IAP blocks all unauthenticated requests, including agent metric reporting. |
| `quota_memory_requests` / `_limits` | binary units (`1Gi`, `1024Mi`) | Critical | Bare integers are bytes and block all pod scheduling in the namespace. |
| `container_port` | `8090` | Medium | The hub listens only on 8090; changing it without matching the image breaks the probes and Service. |
| `application_version` | pin explicitly | Medium | `latest` resolves the base image to the pinned `0.21.2`; pin a real tag to control upgrades and schema migrations. |
| First administrator | Sign in with `admin_email` and change the generated password | Medium | The password stays readable in Secret Manager for everybody with access to the project's secrets until it is changed in the UI. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see **[App_GKE](App_GKE.md)**.
Beszel-specific application configuration shared with the Cloud Run variant is
described in **[Beszel_Common](Beszel_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Beszel on GKE Autopilot](../labs/Beszel_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Beszel on Google Cloud Run](Beszel_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [Beszel Common — Shared Application Configuration](Beszel_Common.md) — the configuration shared by both deployment targets.
