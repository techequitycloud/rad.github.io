---
title: "Netdata on GKE Autopilot"
description: "Configuration reference for deploying Netdata on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Netdata on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Netdata_GKE.png" alt="Netdata on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Netdata is an open-source, real-time performance and health monitoring agent
that collects thousands of per-second metrics (CPU, memory, disk, network,
containers, services) with zero configuration and visualises them on a
built-in interactive web dashboard. It is written in C for minimal overhead
and exposes a REST API for querying collected data. This module deploys
Netdata on **GKE Autopilot** on top of the [App_GKE](App_GKE.md) foundation,
which provisions and manages the shared Google Cloud and Kubernetes
infrastructure.

This guide focuses on the cloud services Netdata uses and how to explore and
operate them from the Google Cloud Console and the command line. For the
mechanics that are common to every GKE application — Workload Identity,
ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC
Service Controls, backups, and the deployment lifecycle — refer to the
[App_GKE foundation guide](App_GKE.md) rather than repeating them here.

---

## What Netdata costs on RAD, and how that compares

**Netdata on RAD's GKE Autopilot module costs about US$42–115 a month, with the module fee charged once in RAD credits.** GKE Autopilot suits Netdata that must stay up, scale across pods or run beside other Kubernetes workloads; for the lowest cost, the [Cloud Run module](Netdata_CloudRun.md) runs the same Netdata for about US$19 a month. If you only need it occasionally — a demo, a seasonal project, something you're evaluating — a RAD-managed project can be deleted and restored within 30 days at no extra charge instead of paying for it to sit idle. See **Pause it for free**, below. Figures are as at 8 October 2026; sources are listed at the end of this section.

### What you pay on RAD

RAD deploys **Netdata**, which is open source, so there is no licence fee per user. You pay for
three things:

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 75 credits (US$8 at the top-up price) | 67.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$42 a month** for the default configuration (table below) — more if this isn't your only Autopilot cluster | Metered hourly in credits; RAD publishes **75 credits a day**, about 2,250 a month (about US$225 at the top-up price; estimated from Google list prices, and including the cluster fee) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

**Why the two columns differ.** The RAD-managed figure includes the GKE cluster's management fee (about US$73 a month) and the project's shared foundation. In your own project, Google's free tier covers the management fee of one cluster per billing account, which the own-project figure assumes. It is estimated from Google's list prices, because there is not yet enough RAD-managed GKE history to measure it, so the deploy confirmation does not quote it. A second GKE application in the same RAD-managed project shares the cluster and adds only its own pods.

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second set of them.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 1x vCPU / 1 GiB | US$36.08 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **about US$42** (about US$115 if this isn't your only Autopilot cluster) |

### How it compares

| Option | Price | Who runs it |
|---|---|---|
| Netdata Cloud, Business plan | $4.50/node/month, billed annually | Netdata. Unlimited metrics, logs and retention; RBAC, SSO and audit logs |
| Netdata Cloud, Community plan | Free | Netdata. Capped at 5 connected nodes and 1 custom dashboard per room |
| **RAD, Cloud Run, your own project** | **About US$19**, plus US$4 once per deployment | RAD's automation, in your project |
| **RAD, Cloud Run, a RAD-managed project** | **About 270 credits (US$22–27)** | RAD |
| RAD, GKE Autopilot | See the [GKE guide](Netdata_GKE.md) | RAD |

Netdata's own Cloud tier bills per connected node, which suits a fleet of servers; this module deploys a single Netdata instance watching itself (and whatever it's pointed at), so the comparison is one node against Netdata's own $4.50/node/month Business price. **A self-hosted node is free of Netdata's own licence either way** (the agent is open source); what RAD's fee pays for is the deployment, update and Cloud SQL-grade operational surface the Business plan would otherwise have to buy separately on your own server.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Netdata runs in **a project RAD manages for you**, you have a second option that goes well
beyond scaling to zero: **delete the whole project, and restore it within 30 days for close to
nothing.** This suits Netdata you only need occasionally — a demo, an evaluation, a seasonal
project — far better than running it continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then asks Google to
  delete the project. Google does not remove the project immediately: it keeps it, recoverable,
  for 30 days. Because billing is already unlinked, nothing is charged while it waits. Unlike
  deleting one module, this does not tear down the cluster or the compute resource
  one by one — the whole project, and everything in it, simply stops.
- **Restoring is a check, not a rebuild.** Within 30 days, the project's owner can restore
  it. RAD asks Google to undelete the project and reattaches its billing account, then asks you to
  run **Update** on each deployment to confirm everything came back. Because nothing was
  individually destroyed, that Update finds the same resources already there — it is a check, not a
  rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **So a month of occasional use can cost a few dollars, not the US$225 a month of keeping it running.** Deploy Netdata, use
  it for a while, delete the project. Restore it next time you want it, confirm with Update, and
  delete it again when you're done. You pay only for the module fee once and whatever
  time Netdata was actually live.
- **What this needs.** You must own the project (not a bring-your-own one RAD only manages billing
  for), and you restore it yourself within the 30 days — after that, Google deletes it for good.
  Restoring is admitted like creating a new project: your purchased credit balance must still clear
  the tier's floor (100 credits for the sandbox tier most study and demo use fits). Google says most
  services are fully working again within 36 hours of a restore.
- **One real gap: nightly backups don't survive.** Backups are written to a bucket inside the
  project, and that bucket keeps deleted objects for only 7 days (Cloud Storage soft delete, as the
  module sets it), so do not count on it once you delete the project — even though the project
  itself is recoverable for 30 days. If you've customised Netdata and want to keep that work, copy a
  backup out (to Google Drive, or a bucket outside the project) before you delete. For a default
  installation with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

The option above only applies to a RAD-managed project; **in your own project, or once the 30-day
window has passed, the way to stop paying is to delete the deployment and deploy it again when you
need it.**

- **What a redeploy costs.** The module fee again (builds are included): 75 credits (US$7.50) in your own project, or 67.5
  credits in a RAD-managed one. Deleting saves money once Netdata would otherwise sit unused for
  about 6 days or more in your own project (about US$1.40 a
  day), or about 1 day or more in a RAD-managed one (75 credits a
  day).
- **Most of the running cost is usually the database and any shared file/cache VM.** They stop only
  when nothing else in the project uses them, so deleting Netdata while something else shares the
  project saves only this app's own compute part.
- **Keep your data first.** Nightly backups go to a bucket inside the deployment and are deleted
  with it, so copy the latest backup out before deleting if you want to keep it.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant gets
  Netdata in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the
  trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own.
  Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs Netdata for a client from a
  ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low, billing
  pauses and the data is kept, so nobody receives an unexpected charge. At the end the partner hands
  the project over and the deployments become the client's own.
- Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR, by
  card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the 30-day recovery window and what it says about Cloud Storage objects without soft delete; RAD fees and the daily-credit estimates from [radmodules.dev/pricing](https://radmodules.dev/pricing); [Netdata Cloud pricing](https://www.netdata.cloud/pricing/). Prices change; check each source before relying on a figure.

## 1. Overview

Netdata runs as a single Kubernetes workload. The deployment wires together a
focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | A single Netdata pod on port `19999`, 1 vCPU / 1 GiB by default |
| Database | None | `database_type = "NONE"` — Netdata keeps its own internal metrics database (dbengine) on disk; no Cloud SQL instance is created |
| File persistence | Per-pod block PVC (default) | `stateful_pvc_enabled = true` provisions a 20Gi `standard-rwo` (SSD) PVC at `/var/cache/netdata`; `/var/lib/netdata` (identity and settings) is kept on the same disk; Cloud Filestore (NFS) is available but off by default |
| Object storage | Cloud Storage | A `storage` bucket is always provisioned, but only mounted at `/var/lib/netdata` via GCS FUSE when the block PVC is disabled |
| Secrets | Secret Manager | The password of the dashboard's user `admin`, generated by default (`enable_admin_password = true`) |
| Ingress | Kubernetes Service (`LoadBalancer` by default) | Optional custom domain via Kubernetes Gateway; `ClusterIP`/`NodePort` available |

**Sensible defaults worth knowing up front:**

- **No database.** Netdata is not backed by Cloud SQL — all state (the
  dbengine metrics store, alarm/health log, and configuration) lives on the
  mounted persistent volume. The GKE variant hard-forwards
  `enable_cloudsql_volume = false` and there is no `db-init` job.
- **Block-storage PVC is the default persistence mechanism.**
  `stateful_pvc_enabled = true` (and, since no `workload_type` is set, this
  auto-resolves the workload to a **StatefulSet** — see "StatefulSet
  auto-select" in the repository conventions). The PVC uses the `standard-rwo`
  (SSD-backed) StorageClass by default, sized `20Gi`, mounted at
  `/var/cache/netdata`. The start script keeps `/var/lib/netdata` on it too. Real block-device semantics are required because
  Netdata's dbengine files are corrupted by GCS FUSE.
- **The GCS `storage` bucket is created either way but only mounted as a
  fallback.** `Netdata_GKE`'s `main.tf` sets
  `enable_gcs_storage_volume = !stateful_pvc_enabled`, so with the PVC
  default (`true`) the GCS FUSE mount is skipped to avoid a double-mount at
  the same path. Disable `stateful_pvc_enabled` to fall back to the GCS
  bucket instead of a block PVC.
- **Redis is force-disabled.** `Netdata_GKE`'s `main.tf` hardcodes
  `enable_redis = false` in the call to `App_GKE`, overriding the
  variable's own default of `true` — Netdata does not use Redis.
- **Single replica by default.** `min_instance_count = 1`,
  `max_instance_count = 1`. Netdata writes its metrics database to one PVC;
  running multiple replicas against the same volume is not supported.
- **The dashboard asks for a login.** With `enable_admin_password = true` (the default) the module generates a password, keeps it in Secret Manager, and a small proxy in the module's image asks for it: user name `admin`, every path except `/api/v1/info`, which the health checks need. Netdata itself has no login, so with `false` everybody who reaches the address sees all metrics.
  A public address without the login is refused at plan time, unless `enable_iap = true`.
- **`service_type` defaults to `LoadBalancer`** (external access), so the
  dashboard is reachable from outside the cluster via an external IP as soon
  as the Service is provisioned, behind the login described above. Set `service_type = ClusterIP` and `enable_custom_domain = false`
to keep it internal-only. Set `application_domains` for your own domain.
- **Image is a thin custom build.** `Netdata_Common` ships a minimal
  `Dockerfile` (`FROM netdata/netdata:${NETDATA_VERSION}`) purely so the
  foundation can mirror the upstream image into Artifact Registry;
  `application_version = "latest"` pins the build to a known-good tag
  (`v2.13.1`) via the app-specific `NETDATA_VERSION` build ARG.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the Netdata workload

Netdata runs as a single pod scheduled on Autopilot, which bills for the
CPU/memory the pod actually requests. With the default `stateful_pvc_enabled
= true`, the workload is a **StatefulSet** with a stable pod identity and a
dedicated per-pod PVC.

- **Console:** Kubernetes Engine → Workloads → select the Netdata workload
  for pods, revisions, and events. Kubernetes Engine → Services & Ingress
  shows the ClusterIP or external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type
(Deployment vs StatefulSet) are managed.

### B. Persistent storage — block PVC (default) or NFS

Netdata's dbengine metrics store and alarm log live under `/var/cache/netdata`; its
identity, alert silencers and the settings made in its web page under
`/var/lib/netdata`. Both are on one disk (the second in the folder
`var-lib-netdata`), so they survive a restart and are in the backup. A site made
before this was so gets a new identity once more, at the update: its old
measurements stay in the list under a second entry marked stale.

A site restored from a backup takes over the identity of the site it was made from, which is right when it
replaces that site. If both are to stay, give the new one an identity of its own. Deleting the file is not
enough (Netdata writes the old identity back when it stops); write a new one and restart:

```bash
POD="$(kubectl get pods -n "$NAMESPACE" -o name | grep -- '-0$')"
kubectl exec -n "$NAMESPACE" "$POD" -- sh -c \
  'cat /proc/sys/kernel/random/uuid | tr -d "\n" > /var/lib/netdata/registry/netdata.public.unique.id'
kubectl delete -n "$NAMESPACE" "$POD"
```

This changes the machine identity only. The connection to Netdata Cloud (`/var/lib/netdata/cloud.d`) is in the
backup too and is taken over by the restored site; if both sites stay, connect the new one to Netdata Cloud anew
(not tested here).

By default the disk is a per-pod **block-storage PVC**
(`stateful_pvc_enabled = true`, `standard-rwo` StorageClass, `20Gi`) —
required because the dbengine's file format needs real block-device
semantics (GCS FUSE corrupts it). Cloud Filestore (NFS) is available as an
alternative shared mount (`enable_nfs`, default `false`) but is not the
recommended path for Netdata's own data files.

- **Console:** Kubernetes Engine → Storage → Persistent Volume Claims;
  Filestore → Instances (only if NFS is enabled).
- **CLI:**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  ```

See [App_GKE](App_GKE.md) for StatefulSet PVC provisioning, the
`stateful_pvc_storage_class` HDD/SSD tradeoff, and NFS discovery.

### C. Cloud Storage (fallback path)

A **Cloud Storage** bucket (suffix `storage`) is provisioned automatically
regardless of the PVC setting, and the workload service account is granted
access to it. It is only mounted into the pod (via GCS FUSE) when
`stateful_pvc_enabled = false`, as the fallback persistence mechanism for
`/var/lib/netdata`.

- **Console:** Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~netdata"
  ```

See [App_GKE](App_GKE.md) for CMEK options and GCS Fuse mounts.

### D. Secret Manager

The only secret is `NETDATA_ADMIN_PASSWORD` (`enable_admin_password`, default `true`): the password of the
user `admin` on the dashboard, a random 32-character value stored in Secret Manager and injected as a native
Kubernetes Secret (via `explicit_secret_values`, not the Secret Store CSI/SecretSync path).

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~netdata-admin-password"
  gcloud secrets versions access latest --secret=<admin-password-secret-name> --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### E. Networking & ingress

By default the workload is exposed externally via an ephemeral or reserved
IP (`service_type = LoadBalancer`, `reserve_static_ip = true`). Set `service_type = ClusterIP` and `enable_custom_domain = false`
to keep it internal-only, or configure `application_domains` (with `enable_custom_domain`, default `true`) for
Gateway-routed access with a managed certificate.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and static IP
details.

### F. Cloud Logging & Monitoring

Pod stdout/stderr flow to Cloud Logging; GKE metrics flow to Cloud
Monitoring. Optional uptime checks and alert policies are available
(`uptime_check_config`, off by default; `alert_policies`).

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Netdata Application Behaviour

- **No initialization jobs by default.** `initialization_jobs` defaults to
  `[]` — Netdata bootstraps its own on-disk metrics database at first boot;
  there is no `db-init` or migration job to wait on. Custom jobs can be
  supplied for data loading/migration tasks if needed.
- **No first-run wizard.** The dashboard is fully functional (subject to `service_type`/ingress) as soon as
  the pod is Ready. Sign in as `admin` with the password from Secret Manager.
- **Health probes target `/api/v1/info`.** The startup probe
  (`startup_probe`: `initial_delay=15s`, `timeout=5s`, `period=10s`,
  `failure_threshold=10`) and liveness probe (`liveness_probe`:
  `initial_delay=30s`, `timeout=5s`, `period=30s`, `failure_threshold=3`)
  are both HTTP `GET /api/v1/info`, unauthenticated. The same path is the
  default for the foundation-level `health_check_config`,
  `startup_probe_config`, and `uptime_check_config` variables.
  {/* TODO: verify exact response body/status contract of /api/v1/info in the deployed image — variable descriptions reference it as Netdata's "dedicated liveness endpoint" but do not specify the payload. */}
- **Single-instance scaling.** `min_instance_count = 1` /
  `max_instance_count = 1` by default — the metrics database on the PVC is
  written by one process; do not scale beyond 1 without verifying Netdata's
  distributed/streaming configuration.
- **Image version pinning.** `application_version = "latest"` resolves to
  the pinned Dockerfile default `v2.13.1` at build time (the app-specific
  `NETDATA_VERSION` build ARG, not the generic `APP_VERSION` the foundation
  injects) — set an explicit version to track a different release.
- **Verify the running workload:**
  ```bash
  kubectl get pods,pvc -n "$NAMESPACE"
  kubectl exec -n "$NAMESPACE" <pod-name> -- wget -qO- http://127.0.0.1:19999/api/v1/info
  kubectl port-forward -n "$NAMESPACE" svc/<service-name> 19999:19999
  # then browse http://127.0.0.1:19999
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Netdata are listed; every other input is
inherited from [App_GKE](App_GKE.md) with its standard behaviour and
defaults.

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `netdata` | Base name for resources. Do not change after first deploy. |
| `application_version` | `latest` | `netdata/netdata` image tag used as the custom-build base; `latest` is pinned to a known-good tag (`v2.13.1`) at build time. |
| `enable_admin_password` | `true` | Ask for a login on the dashboard: user `admin`, a generated password in Secret Manager. Turning it off on a public address is refused at plan time, unless `enable_iap = true`. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `cpu_limit` | `1000m` | 1 vCPU. |
| `memory_limit` | `1Gi` | Raise for larger collection counts / longer retention. |
| `min_instance_count` | `1` | Keep at 1 to avoid cold starts. |
| `max_instance_count` | `1` | **Keep at 1** — one PVC, one writer. |
| `container_port` | `19999` | Fixed by `Netdata_Common`; this variable is informational only and is not forwarded to `App_GKE`. |
| `enable_cloudsql_volume` | `false` | Netdata has no Cloud SQL database — keep `false`. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Public IP by default; set `ClusterIP` and `enable_custom_domain = false` to keep it internal-only. |
| `workload_type` | `null` → `StatefulSet` | Auto-resolves to StatefulSet because `stateful_pvc_enabled = true`. |
| `session_affinity` | `None` | No sticky routing needed with a single replica. |

### Group 7 — StatefulSet Configuration

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Provisions a per-pod block PVC — required so Netdata's dbengine files get real block-device semantics (GCS FUSE corrupts them). |
| `stateful_pvc_size` | `20Gi` | Size to hold your collection retention window plus overhead. |
| `stateful_pvc_mount_path` | `/var/cache/netdata` | Where Netdata persists its metrics DB and alarm log. With this default its identity and settings are kept there too. |
| `stateful_pvc_storage_class` | `standard-rwo` (SSD) | Balanced-PD, SSD-backed. Draws the `SSD_TOTAL_GB` quota — override to `rad-hdd-rwo` (HDD) if quota-constrained, not to `standard`, whose disks cannot be backed up; Netdata's write pattern does not require SSD IOPS. |
| `stateful_fs_group` | `3000` | Makes the PVC group-writable; Netdata runs as UID 1000 / GID 2000. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | HTTP `GET /api/v1/info` | Container-level probes wired through `Netdata_Common`. |
| `health_check_config` / `startup_probe_config` | HTTP `GET /api/v1/info` | Foundation-level probe configuration (same endpoint). |
| `uptime_check_config` | disabled, path `/api/v1/info` | Enable for an external `google_monitoring_uptime_check_config`, only useful once the Service is publicly reachable. |

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | Off by default — persistence is handled by the StatefulSet block PVC instead. Enable only if you need a shared NFS mount for a purpose other than Netdata's own dbengine data. |
| `nfs_mount_path` | `/mnt/nfs` | Not the same path as the PVC mount (`/var/cache/netdata`) — avoid pointing NFS at the PVC's path. |

### Group 15 — Redis (not used)

Netdata does not use Redis. `enable_redis` defaults `true` at the variable
level, but `Netdata_GKE`'s `main.tf` unconditionally forwards
`enable_redis = false` to `App_GKE`, so the variable's default is inert for
this module — no Redis connection is ever injected.

### Group 16 — Database Backend (not used)

`database_type` is fixed to `NONE` by `Netdata_Common`; no Cloud SQL
instance, database, or user is created. The `application_database_name`
(`netdatadb`) / `application_database_user` (`netdatauser`) and related
`db_*` variables are declared for foundation-variable-mirroring compatibility
only and have no effect.

### Group 19 — Custom Domain, Static IP & Networking

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Enables Gateway-based routing, but has no effect until `application_domains` is populated. |
| `application_domains` | `[]` | Custom hostnames + managed certificate. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys, once `service_type = LoadBalancer` or a Gateway is in use. |

All other inputs follow standard [App_GKE](App_GKE.md) behaviour.

---

## 5. Outputs

These values are returned on a successful deployment and are the quickest way
to locate and explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Kubernetes Service name. |
| `namespace` | Namespace the workload runs in. |
| `service_cluster_ip` | In-cluster ClusterIP. |
| `stage_service_cluster_ips` | Map of ClusterIPs for stage-specific services. |
| `service_external_ip` | External LoadBalancer IP (when `service_type = LoadBalancer` and a static IP is reserved). |
| `service_url` | URL to reach Netdata. |
| `netdata_admin_password_secret_id` | Secret Manager secret ID for the admin-password credential; empty when `enable_admin_password = false`. |
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `initialization_jobs` | Names of any user-supplied initialization jobs (none by default). |
| `statefulset_name` | Name of the StatefulSet (when `stateful_pvc_enabled = true`). |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details (repo, trigger, registry). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | CI/CD GitHub details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `kubernetes_ready` | Whether the cluster/workload is ready. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service
> degraded) — **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration
> through the [App_GKE](App_GKE.md) foundation engine, which validates
> values *and combinations* at plan time — a `StatefulSet` forced alongside a
> stateless setting, IAP with no authorized identities, `quota_memory_*`
> given as bare integers, an out-of-range `container_port`/
> `backup_retention_days`. `Netdata_GKE` additionally guards
> `min_instance_count <= max_instance_count` and IAP-enabled-without-OAuth-
> credentials at plan time (see `validation.tf`). Invalid configuration fails
> the **plan** with a clear, named error before any resource is created, so
> most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `service_type` (default `LoadBalancer`) + `enable_admin_password` | Keep the login on, or set `service_type = ClusterIP` and `enable_custom_domain = false` to stay internal-only | Critical | Without the login everybody who reaches the address sees all metrics of the hosts and containers. The plan refuses a public address without it, unless `enable_iap = true`. |
| `stateful_pvc_enabled` | `true` | Critical | Disabling it falls back to GCS FUSE, which corrupts Netdata's dbengine metrics files — data loss / crash-looping. |
| `max_instance_count` | `1` | High | Netdata's dbengine is written by a single process against one PVC; scaling beyond 1 risks file corruption/lock contention. |
| `stateful_pvc_storage_class` | `standard-rwo` (SSD) | Medium | Draws the tight `SSD_TOTAL_GB` regional quota; switch to `rad-hdd-rwo` (HDD) on quota-constrained projects — Netdata's write pattern does not need SSD IOPS. |
| `enable_nfs` | `false` (keep off) | Medium | NFS is not the supported path for Netdata's own data files (`/var/cache/netdata`, `/var/lib/netdata`); only enable it for an unrelated shared mount at a different path. |
| `application_version` | `latest` (→ pinned `v2.13.1`) | Medium | Pinning to an arbitrary tag that doesn't exist upstream fails the Cloud Build image mirror/build step. |
| `memory_limit` | `1Gi` (raise for large collection counts) | Medium | Netdata holds recent metrics in memory; undersizing causes OOM restarts under heavy collection load. |
| `quota_memory_requests` / `_limits` | binary units (`4Gi`, `8192Mi`) | Critical | Bare integers are treated as bytes and block all pod scheduling in the namespace. |
| `enable_custom_domain` (default `true`) with empty `application_domains` | Populate `application_domains` or leave both alone | Low | `enable_custom_domain=true` alone has no effect until a domain is listed — not a functional risk, but can be confusing when auditing exposure. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |

---

For the foundation behaviour referenced throughout — IAM and Workload
Identity, autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP,
Binary Authorization, VPC-SC, backups, and image mirroring — see
**[App_GKE](App_GKE.md)**. Netdata-specific application configuration shared
with the Cloud Run variant is described in
**[Netdata_Common](Netdata_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Netdata on GKE Autopilot](../labs/Netdata_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Netdata on Google Cloud Run](Netdata_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [Netdata Common — Shared Application Configuration](Netdata_Common.md) — the configuration shared by both deployment targets.
