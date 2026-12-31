---
title: "Emby on GKE Autopilot"
description: "Configuration reference for deploying Emby on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Emby on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Emby_GKE.png" alt="Emby on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Emby is a self-hosted media server for organising and streaming your own movies,
TV shows, music, and photos, with client apps for most TVs, phones, and browsers.
Core playback, transcoding-free streaming, and the setup wizard are free — no
license key or emby.media account is required to boot or browse. Emby Premiere, a
paid add-on purchased separately in-app, gates hardware-accelerated transcoding,
the full mobile/TV apps, DVR/live-TV, and offline sync; this differs from
Jellyfin (also in this catalogue), a community fork of the original Emby Server
codebase that is fully open-source with no equivalent gated tier. This module
deploys Emby on **GKE Autopilot** on top of the [App_GKE](App_GKE.md) foundation,
which provisions and manages the shared Google Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services Emby uses and how to explore and
operate them from the Google Cloud Console and the command line. For the mechanics
that are common to every GKE application — Workload Identity, ingress, autoscaling,
CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and
the deployment lifecycle — refer to the [App_GKE foundation guide](App_GKE.md)
rather than repeating them here.

---

## What Emby costs on RAD, and how that compares

**Emby on RAD's GKE Autopilot module costs about US$42.08 a month.** A self-managed server is cheaper in cash, but then you run the OS, security patches and upgrades yourself. For the lowest cost, the [Cloud Run guide](Emby_CloudRun.md) runs the same Emby for about US$19.14 a month. Figures are as at 8 October 2026; sources are listed at the end of this section.

If you only need it occasionally — studying, a demo, a seasonal business — a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that US$42.08 becomes a few dollars a month instead. See **Pause it for free**, below.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 75 credits (US$7.50 at the top-up price) | 67.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$42.08 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **75 credits a day**, about 2,250 a month (about US$225 at the top-up price; estimated from Google list prices, and including the cluster fee) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

**Why the two columns differ.** The RAD-managed figure includes the GKE cluster's management fee (about US$73 a month) and the project's shared foundation. In your own project, Google's free tier covers the management fee of one cluster per billing account, which the own-project figure assumes. It is estimated from Google's list prices, because there is not yet enough RAD-managed GKE history to measure it, so the deploy confirmation does not quote it. A second GKE application in the same RAD-managed project shares the cluster and adds only its own pods.

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 1x vCPU / 1 GiB | US$36.08 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **about US$42.08** |

### How it compares

- Emby does not sell hosting — there is no "Emby Cloud" to compare against — so the honest hosting comparison is a bare VPS: Emby's own default is lighter than the ~US$24/month 2 vCPU class those providers quote, so a smaller, cheaper tier of the same providers is enough.
- Separately, and on **any** host including RAD: Emby's core playback is free, but **Emby Premiere** — hardware-accelerated transcoding, the full mobile/TV apps, DVR/live TV, offline sync — is a paid add-on at US$4.99 a month, US$54 a year, or US$119 once for a lifetime licence. That cost is the same whether Emby runs on RAD, a VPS, or a spare machine at home.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Emby runs in **a project RAD manages for you**, you have a second option that goes well
beyond scaling to zero: **delete the whole project, and restore it within 30 days for close to
nothing.** This suits Emby you only need occasionally — studying, a demo, a seasonal
business — far better than running it continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then asks Google
  to delete the project. Google does not remove the project immediately: it keeps it, recoverable,
  for 30 days. Because billing is already unlinked, nothing is charged while it waits. Unlike
  deleting one module, this does not tear down the GKE pod or its networking one by one — the whole project,
  and everything in it, simply stops.
- **Restoring is a check, not a rebuild.** Within 30 days, the project's owner
  can restore it. RAD asks Google to undelete the project and reattaches its billing account,
  then asks you to run **Update** on each deployment to confirm everything came back. Because
  nothing was individually destroyed, that Update finds the same resources already there — it
  is a check, not a rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **So a month of occasional use can cost a few dollars, not the US$225 a month of keeping it running.** Deploy Emby, use it
  for a while, delete the project. Restore it next time you want it, confirm with Update, and
  delete it again when you're done. You pay only for the module fee once and
  whatever hours Emby was actually live.
- **What this needs.** You must own the project (not a bring-your-own one RAD only manages
  billing for), and you restore it yourself within the 30 days — after that, Google deletes it
  for good. Restoring is admitted like creating a new project: your purchased credit balance
  must still clear the tier's floor (100 credits for the sandbox tier most study and demo use
  fits). Google says most services are fully working again within 36 hours of a restore.
- **One real gap worth checking.** Whatever you have pointed Emby at for your media library —
  if it lives inside this deployment's own storage rather than an external library — follow the
  same rule as elsewhere: copy anything irreplaceable out before deleting, since Cloud Storage
  objects without soft-delete enabled do not reliably survive a project deletion even though the
  project itself does.


### Pay only while you use it, the other way: delete and redeploy

GKE keeps at least one pod running, so it never scales to zero on its own. The option above
only applies to a RAD-managed project; **in your own project, or once the 30-day window has
passed, the way to stop paying is to delete the deployment and deploy it again when you need
it.**

- **What a redeploy costs.** The module fee again (builds are included): 75 credits (US$7.50), and about an hour, because RAD recreates the project and shared services before Emby. Deleting saves money once Emby would otherwise sit unused
  for about **6 days or more** in your own project (about US$1.40 a day), or about
  **1 day or more** in a RAD-managed one (75 credits a day).
- **Delete everything Emby uses.** Emby's default configuration carries no separate database or VM, so deleting it stops essentially all of its own running cost right away.
- **Keep your data first.** Check whatever storage you have attached for your media library and Emby's own configuration before deleting — the module itself holds no database that needs a separate export.
- **Note your settings.** RAD does not recreate a deleted deployment for you; you enter the
  settings again when you deploy.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant gets
  Emby in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the
  trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own.
  Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs Emby for a client from a
  ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low,
  billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the
  partner hands the project over and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR,
by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API;
RAD's own fees and daily-credit estimates from [radmodules.dev/pricing](https://radmodules.dev/pricing);
[Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects)
for the pause/restore mechanics and window. [Emby Premiere pricing](https://emby.media/premiere.html) for the add-on licence figures;


## 1. Overview

Emby runs as a stateful workload. On GKE this is the **recommended home for
a real media library**: a StatefulSet backed by a real **block PVC** at `/config`
gives correct POSIX filesystem semantics for SQLite and the transcode cache. The
deployment wires together a focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | StatefulSet pod, 1 vCPU / 1 GiB by default |
| Persistence | Persistent Disk (block PVC) | `/config` on a per-pod PVC — the recommended store for SQLite + transcode cache |
| Database | Internal SQLite (embedded) | No Cloud SQL — Emby keeps all state in SQLite files under `/config` |
| Object / file storage | Cloud Storage (GCS FUSE) / Filestore (NFS) | Optional, for large media libraries |
| Secrets | Secret Manager | Generated password of the first administrator, `admin`; optional API key |
| Ingress | Cloud Load Balancing | `LoadBalancer` by default (interactive, client-facing server); optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **There is no external database.** Emby stores its entire state — the SQLite
  library and playback databases, configuration, cached metadata and artwork,
  plugins, transcode cache, and logs — under `/config`. No Cloud SQL instance, no
  `db-init` job, and no Redis is used (`database_type = NONE`; the foundation Redis
  variables are inert for Emby).
- **A block PVC at `/config` is the default, and should stay on.** `stateful_pvc_enabled = true`
  (the default) resolves the workload to a **StatefulSet** with a per-pod PVC mounted at `/config`,
  and the GCS storage volume auto-disables to avoid a double mount. Real block
  storage gives the correct filesystem semantics SQLite and the transcode cache
  need; GCS FUSE cannot host Emby's SQLite databases.
- **The container listens on port 8096.** Emby's web/API port is set by
  Emby_Common. The web UI is served at `/web` (and
  `/`). Unlike Jellyfin, Emby has **no confirmed, documented unauthenticated HTTP
  health endpoint** — a live container test found `/health` returns `404` while
  `/` responds `302` to the web UI — so both probes default to a **TCP**
  check on port 8096 instead of an assumed HTTP path.
- **The administrator exists before the site is reachable.** A new site starts with the
  administrator `admin` and a generated password in Secret Manager (output
  `admin_password_secret`), so no visitor can claim it. An existing site keeps its
  accounts and passwords; for it, that secret is not used. An existing
  server whose setup was never completed is the exception: open it now and create the
  administrator yourself. The container logs a warning for such a server.
- **Single replica.** `min_instance_count = 1` / `max_instance_count = 1` — one
  shared SQLite library on one volume. **Do not run multiple replicas**; concurrent
  writers against one SQLite file corrupt the library.
- **NFS is optional, for large libraries.** `enable_nfs = false` by default. Enable
  it to mount a shared Filestore volume for a large media collection that outgrows
  a single PVC.
- **API-key auth is optional and off by default.** `enable_api_key = false`. Primary
  authentication is by user account and password; per-application API keys are
  created in-app under **Dashboard → API Keys**. The generated Secret Manager value
  is injected as `EMBY_API_KEY` — for operators who want a stable credential to hand
  to external API clients, not something Emby itself reads at boot.
- **Emby Premiere is a separate, optional paid tier.** It has no bearing on whether
  this module deploys successfully or whether core streaming works — it only gates
  optional client/DVR/hardware-transcoding features the operator can unlock later.

> **GKE vs Cloud Run — GKE is the production media server.**
> **GKE (this module)** runs Emby as a StatefulSet with a real **block PVC** at
> `/config`, giving true POSIX semantics for SQLite and the transcode cache, plus
> optional **NFS** for large media libraries — the recommended choice for a real,
> multi-user, transcoding media server. **[Emby_CloudRun](Emby_CloudRun.md)**
> mounts `/config` from a GCS bucket over FUSE; it is simpler and cheaper for a demo
> or a small personal library, but FUSE latency and the per-request timeout model
> make it a poor fit for live transcoding or busy streaming.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the Emby workload

Emby pods are scheduled on Autopilot, which bills for the CPU/memory the pods
actually request. With a block PVC the workload is a StatefulSet with a stable pod
identity and orderly restarts.

- **Console:** Kubernetes Engine → Workloads → select the Emby workload to see
  pods, events, and the StatefulSet. Kubernetes Engine → Services & Ingress shows
  the external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc,statefulset,pvc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" <pod-name>
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type
(Deployment vs StatefulSet) are managed.

### B. Persistent configuration store (SQLite on the PVC)

Emby has **no external database**. Its entire state — the SQLite library and
playback databases, configuration, cached metadata and artwork, installed
plugins, the transcode cache, and logs — lives under `/config`
(`EMBY_CONFIG_DIR = /config`). There is no Cloud SQL instance, no Auth Proxy,
and no initialization Job to create a schema; Emby creates and migrates its own
SQLite databases on first start.

On GKE, `/config` is backed by a per-pod **block PVC** (`stateful_pvc_enabled = true`,
mounted at `/config`), which is the recommended store because SQLite and the
transcode cache need true POSIX filesystem semantics that object storage cannot
provide.

- **Inspect the PVC and its bound disk:**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl describe pvc -n "$NAMESPACE" <pvc-name>
  ```

### C. Cloud Storage & NFS (optional, for large libraries)

The auto-provisioned **Cloud Storage** bucket (name suffix `storage`, `STANDARD`,
`force_destroy = true`, versioning off, `public_access_prevention = enforced`) is
available for additional GCS FUSE mounts. When a block PVC is enabled the GCS
storage volume is auto-disabled for `/config` to avoid a double mount. For large
media collections, enable **NFS** (`enable_nfs = true`) to mount a shared Filestore
volume.

- **Console:** Cloud Storage → Buckets; Filestore → Instances.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  ```

See [App_GKE](App_GKE.md) for CMEK options and the GCS FUSE CSI driver.

### D. First sign-in & the media library

The setup wizard is already complete when Emby opens. Sign in at `/web` (or `/`) as
`admin` with the password from the secret named in the output `admin_password_secret`, change it, and add
the media libraries (Movies, TV, Music, Photos) in the **Dashboard**.

Media libraries point at paths inside the container: the block PVC at `/config`, an
optional NFS mount for large collections, or additional GCS FUSE volumes.

- **Reach the web UI:**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"      # external IP / hostname
  kubectl port-forward -n "$NAMESPACE" statefulset/<service-name> 8096:8096
  # then open http://localhost:8096/web
  ```

### E. Secret Manager & the optional API key

The module always generates one secret: the password of the first administrator
(`secret-<prefix>-<app>-admin-password`, output `admin_password_secret`). It is read
only while the site has no administrator: changing the secret does not change the
password in Emby, and a password changed in Emby is not written back. There is no
encryption key or JWT to manage. When `enable_api_key = true`, the module
generates a 32-character random value and stores it in Secret Manager as
`secret-<prefix>-<app>-api-key` (surfaced as the `emby_api_key_secret_id` output),
injected as `EMBY_API_KEY` via the normal `module_secret_env_vars`/SecretSync
path (a single-underscore env var name, valid as a SecretSync `targetKey`). Emby
itself has no env var that consumes this at boot — the only way to get a usable
API key inside Emby is in-app under **Dashboard → API Keys**; this secret exists
as a stable, Secret-Manager-backed credential operators can reference externally.
Primary auth remains the
user accounts.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### F. Networking & ingress

By default `service_type = LoadBalancer` (Emby is an interactive, client-facing
media server), giving the Service an external IP. Set `service_type = ClusterIP` and `enable_custom_domain = false`
if you intend to keep it internal-only, or enable a custom domain with a
Google-managed certificate via the Kubernetes Gateway API. A static IP is
reserved by default so the address survives redeploys.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and static IP details.

### G. Cloud Logging & Monitoring

Pod stdout/stderr flow to Cloud Logging; GKE metrics flow to Cloud Monitoring.
Optional uptime checks and alert policies are available.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Emby Application Behaviour

- **No initialization Job.** Emby needs no `db-init` step — it creates and
  migrates its own SQLite databases under `/config` the first time it starts. Leave
  `initialization_jobs` empty unless you have custom data-loading tasks.
- **First sign-in.** Sign in as `admin` with the generated password, change it, and add
  the libraries. If the container cannot tell whether there is an administrator, it stops
  and starts again instead of opening the site.
- **`/config` is the single source of truth — persist it.** All library state is on
  the block PVC. Deleting the PVC wipes the library, plugins, and users. The
  StatefulSet keeps the PVC bound to the pod identity across restarts.
- **Custom image is a thin wrapper.** The Dockerfile is
  `ARG EMBY_VERSION=4.10.0.15` / `FROM emby/embyserver:${EMBY_VERSION}`, plus an entrypoint
  script that creates the administrator of a new site, so
  the Foundation mirrors it into Artifact Registry (`enable_image_mirroring = true`)
  and sets `imagePullPolicy = Always` for the mirrored image.
  `application_version = "latest"` resolves to the pinned `4.10.0.15` via the
  app-specific `EMBY_VERSION` build arg — it is **not** overwritten by the
  Foundation's generic `APP_VERSION` injection. A local `docker build` + `docker
  run` verification confirmed the image boots cleanly on just `EMBY_CONFIG_DIR`
  and reaches Emby Server's real startup logic.
- **fsGroup for a group-writable PVC.** Emby runs as UID 1000 / GID 2000;
  `stateful_fs_group = 3000` ensures the PVC is group-writable.
- **No dedicated health path — TCP probes.** Startup and liveness probes both use a
  **TCP** check against port 8096, which passes as soon as Emby's listener binds.
  A live test confirmed `/health` returns `404` (no such endpoint) while `/`
  responds `302` to the web UI — ruling out an HTTP path as the probe target,
  unlike Jellyfin which documents a working `/health`.
- **Transcoding is CPU-heavy and GPU-less.** Autopilot pods have no GPU, so prefer
  direct-play clients. Size `cpu_limit` up for live transcoding and `memory_limit`
  up for large libraries.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Emby are listed; every other input is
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
| `application_name` | `emby` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `Emby Media Server` | Human-readable name shown in the platform UI. |
| `application_version` | `latest` | Emby image tag; `latest` pins to `4.10.0.15` via the `EMBY_VERSION` build arg. |
| `enable_api_key` | `false` | Generate a random API key in Secret Manager (`EMBY_API_KEY`). Recommended when reachable outside the namespace. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `1000m` | CPU per pod; raise for live transcoding. |
| `memory_limit` | `1Gi` | Memory per pod; raise for large libraries. |
| `min_instance_count` | `1` | Minimum replicas; keep at 1 (single shared library). |
| `max_instance_count` | `1` | **Keep at 1.** One shared SQLite library on one volume — never run multiple replicas. |
| `container_port` | `8096` | Emby's web/API port (set by Emby_Common; not forwarded to App_GKE). |
| `timeout_seconds` | `300` | Maximum request duration (0–3600 seconds). |
| `enable_cloudsql_volume` | `false` | Emby has no Cloud SQL — leave `false`. |
| `enable_image_mirroring` | `true` | Mirror `emby/embyserver` into Artifact Registry. |
| `enable_vertical_pod_autoscaling` | `false` | VPA optimises requests; disables HPA when on. |

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings for the Emby container. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | How the Kubernetes Service is exposed; defaults external since Emby is interactive/client-facing. |
| `workload_type` | `null` → `StatefulSet` | Resolves to StatefulSet when `stateful_pvc_enabled = true`. |
| `session_affinity` | `None` | Session affinity mode for the Service. |
| `namespace_name` | `""` | Auto-generated from `application_name` + `tenant_id` when empty. |
| `network_tags` | `["nfsserver"]` | `nfsserver` is required when `enable_nfs = true`. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `termination_grace_period_seconds` | `60` | Seconds after SIGTERM before SIGKILL — allows in-flight writes to flush. |
| `enable_network_segmentation` | `false` | Create Kubernetes NetworkPolicy resources. |

### Group 7 — StatefulSet

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Enable the PVC template. **Keep `true`** — Emby's SQLite databases cannot run on GCS FUSE; auto-resolves to StatefulSet. |
| `stateful_pvc_size` | `20Gi` | Per-pod PVC size; size to hold `/config` (SQLite, metadata, transcode cache). |
| `stateful_pvc_mount_path` | `/config` | Container mount path for the PVC (Emby's config/persistence dir). |
| `stateful_pvc_storage_class` | `standard-rwo` | Balanced PD (SSD); use `premium-rwo` for higher IOPS, or `rad-hdd-rwo` (HDD `pd-standard`) on a quota-constrained project — see the pitfalls table below. |
| `stateful_headless_service` | `null` | Headless Service for stable pod DNS names. |
| `stateful_pod_management_policy` | `null` → `OrderedReady` | Safe ordered restarts for Emby. |
| `stateful_update_strategy` | `null` → `RollingUpdate` | Update strategy. |
| `stateful_fs_group` | `3000` | Pod fsGroup so the PVC is group-writable (Emby UID 1000 / GID 2000). |

### Group 8 — Resource Quota

`enable_resource_quota` (`false`) plus `quota_cpu_requests` / `quota_cpu_limits` /
`quota_memory_requests` / `quota_memory_limits` / `quota_max_pods` /
`quota_max_services` / `quota_max_pvcs` — namespace ResourceQuota. The quota
`*_requests` / `*_limits` values are **not forwarded** in this module and are inert;
memory values, if used elsewhere, must carry binary unit suffixes (`4Gi`, `8192Mi`).

### Group 9 — Reliability Policies

| Variable | Default | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protect availability during node upgrades. |
| `pdb_min_available` | `1` | Minimum pods available during voluntary disruptions. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | TCP 8096, 15s delay | Startup probe; TCP since Emby has no confirmed health path. |
| `liveness_probe` | TCP 8096, 30s delay | Liveness probe. |
| `startup_probe_config` | `{ enabled = true }` | App_GKE-level infrastructure startup probe. |
| `health_check_config` | `{ enabled = true }` | App_GKE-level liveness probe. |
| `uptime_check_config` | `{ enabled=false }` | Optional Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Optional metric alert policies. |

### Group 11 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Emby needs no init job; provide only for custom data-loading tasks. |
| `cron_jobs` | `[]` | Scheduled Kubernetes CronJobs (e.g. maintenance tasks). |
| `additional_services` | `[]` | Sidecar or helper services deployed alongside Emby. |

### Group 12 — CI/CD & GitHub Integration

Standard App_GKE Cloud Build / Cloud Deploy integration — see
[App_GKE](App_GKE.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | Provision Cloud Filestore (NFS); enable for large shared media libraries. |
| `nfs_mount_path` | `/mnt/nfs` | Mount path inside the container. |
| `nfs_volume_name` | `nfs-data-volume` | Volume name for the NFS mount. |

### Group 14 — Cloud Storage & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provision the Emby `storage` bucket and any extras. |
| `storage_buckets` | `[]` | Additional buckets to provision. |
| `gcs_volumes` | `[]` | Additional GCS FUSE volume mounts via the CSI driver. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | Artifact Registry cleanup policy. |

### Group 16 — Database Configuration

`database_type` (`NONE`), `database_password_length`, `application_database_name`
(`embydb`), `application_database_user` (`embyuser`), `enable_mysql_plugins`,
`enable_postgres_extensions`, `db_*` / `db_*_env_var_name` — **all inert for
Emby** (no SQL database); retained and forwarded for foundation compatibility.

### Group 15 — Redis (forwarded for foundation compatibility)

`enable_redis`, `redis_host`, `redis_port`, `redis_auth` — **not applicable to
Emby**, which uses no cache or queue. Forwarded to the foundation only for
compatibility; leave at defaults.

### Group 17 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC) of the `/config` volume. |
| `backup_retention_days` | `7` | Retention; raise to 30–90 for production. |
| `enable_backup_import` / `backup_file` / `backup_source` | restore options | Restore an archive of the scheduled backup into a **new** site: `enable_backup_import = true` with `backup_file = "backups/backup-<time>.tar.gz"`, from the backups bucket only (`backup_source = "gcs"`). See [App_GKE](App_GKE.md), Group 17. |

### Group 19 — Custom Domain, Static IP & Networking

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provision Ingress for custom hostnames + managed certificate. |
| `application_domains` | `[]` | Hostnames to serve. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |
| `static_ip_name` | `""` | Auto-generated when empty. |

### Group 20 — Identity-Aware Proxy (IAP)

> **Warning:** Enabling IAP requires Google identity authentication for **all**
> inbound requests. Requires `enable_custom_domain` or `enable_cdn` to be true.

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in in front of Emby. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Required when IAP is enabled (sensitive). |

> A person allowed into one app with IAP also passes the Google sign-in of the other apps with IAP in the same project:
> have only one per project, or the same people in all. More in [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Group 21 — Cloud Armor & CDN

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
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | `[]` / `true` | Access level CIDRs / dry-run mode. |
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
| `service_url` | URL to reach Emby. |
| `emby_api_key_secret_id` | Secret Manager secret ID for the API key (empty when `enable_api_key = false`). |
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `initialization_jobs` | Names of any setup jobs (empty for a default Emby deploy). |
| `statefulset_name` | Name of the StatefulSet. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details (repo, trigger, registry). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | CI/CD GitHub details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `kubernetes_ready` | Whether the cluster/workload is ready. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |
| `admin_password_secret` | Secret Manager secret with the generated password of the first administrator (`admin`). |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_GKE](App_GKE.md) foundation engine, which validates values *and combinations* at plan time — a `Deployment` workload alongside `stateful_pvc_enabled = true`, IAP with no authorized identities, `quota_memory_*` without binary unit suffixes, an out-of-range `timeout_seconds`/`backup_retention_days`. Invalid configuration fails the **plan** with a clear, named error before any resource is created, so most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `/config` PVC | Never delete | Critical | The PVC holds the SQLite library, users, and metadata; deleting it wipes the entire server. |
| `stateful_pvc_enabled` | `true` | Critical | Without a persistent PVC, `/config` is ephemeral and the library is lost on every pod restart. |
| `max_instance_count` | `1` | Critical | Multiple replicas write to one SQLite library and corrupt it. |
| `workload_type` vs `stateful_pvc_enabled` | Leave `workload_type` unset | Critical | `Deployment` + `stateful_pvc_enabled = true` fails at plan time; leave unset to auto-resolve to StatefulSet. |
| `enable_backup_import` | `false` unless restoring | Critical | It adds a restore step that runs before Emby starts. Without an archive named by `backup_file`, or on a site whose `/config` disk already holds files, the step ends with an error and the pod does not start. |
| `stateful_pvc_size` | Size to library | High | An undersized PVC fills up during metadata/transcode caching and stalls the server. |
| `stateful_fs_group` | `3000` | High | A wrong fsGroup leaves the PVC non-writable by Emby (UID 1000 / GID 2000) — startup fails. |
| `memory_limit` | `1Gi` (raise for large libraries) | High | Too little memory OOM-kills the pod while scanning or transcoding a large library. |
| `cpu_limit` | `1000m` (raise for transcoding) | High | Live transcoding (no GPU) saturates CPU; prefer direct-play clients. |
| `min_instance_count` | `1` | High | GKE requires min ≥ 1; the validation guard rejects invalid values. |
| `quota_memory_requests` / `_limits` | binary units (`4Gi`, `8192Mi`) | Critical | Bare integers are bytes and block all pod scheduling in the namespace. |
| `startup_probe`/`liveness_probe` type | `TCP` (default) | High | An assumed HTTP `/health` path 404s on Emby (verified live) — an HTTP probe here would never pass. |
| `service_type` | `LoadBalancer` (default) unless intentionally internal | Medium | An unjustified `ClusterIP` override leaves an interactive media server unreachable from a browser. |
| `enable_pod_disruption_budget` | `true` | Medium | Disabling allows GKE to evict the single pod during maintenance, interrupting streams. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short to recover an older library snapshot. |
| `stateful_pvc_storage_class` | `rad-hdd-rwo` (HDD) on quota-constrained projects | Medium | Emby is a media/SQLite app — the default `standard-rwo` draws the tight regional `SSD_TOTAL_GB` quota, and scale-to-zero does NOT release the PVC. A campaign of stateful modules can exhaust SSD quota; override to HDD (`stateful_pvc_storage_class=rad-hdd-rwo`) since Emby's write pattern doesn't need SSD IOPS. |
| `enable_api_key` | Understand it's operator-only | Low | Emby itself never reads `EMBY_API_KEY` at boot — create in-app API keys under Dashboard → API Keys for actual Emby REST auth. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_GKE](App_GKE.md)**. Emby-specific application configuration shared with
the Cloud Run variant is described in **[Emby_Common](Emby_Common.md)**. For
a guided walkthrough, see the [Emby_GKE lab](../labs/Emby_GKE.md).

<!-- related-guides -->

## Related guides

- [Hands-on lab: Emby on GKE Autopilot](../labs/Emby_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Emby on Google Cloud Run](Emby_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [Emby Common — Shared Application Configuration](Emby_Common.md) — the configuration shared by both deployment targets.
