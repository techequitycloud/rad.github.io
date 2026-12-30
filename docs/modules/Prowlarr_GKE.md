---
title: "Prowlarr on GKE Autopilot"
description: "Configuration reference for deploying Prowlarr on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Prowlarr on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Prowlarr_GKE.png" alt="Prowlarr on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Prowlarr is the central **indexer manager** for the *arr media-automation
suite — Sonarr, Radarr, Lidarr, and Readarr all point at Prowlarr instead of
configuring indexers separately in each app; Prowlarr syncs indexer
configuration out to every connected app's own API. It is written in .NET,
part of the same Servarr codebase lineage as Sonarr/Radarr, and GPL-3.0
licensed. This module deploys Prowlarr on **GKE Autopilot** on top of the
[App_GKE](App_GKE.md) foundation, which provisions and manages the shared
Google Cloud and Kubernetes infrastructure.

**This is the only platform variant of Prowlarr in this catalogue.** A
`Prowlarr_CloudRun` module was built, deployed, and diagnosed, then removed
entirely — see §3 for the full finding. There is no Cloud Run alternative to
fall back to; GKE is the only supported target.

This guide focuses on the cloud services Prowlarr uses and how to explore
and operate them from the Google Cloud Console and the command line. For the
mechanics common to every GKE application — Workload Identity, ingress,
autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service
Controls, backups, and the deployment lifecycle — refer to the
[App_GKE foundation guide](App_GKE.md) rather than repeating them here.

---

## What Prowlarr costs on RAD, and how that compares

**Running Prowlarr in your own Google Cloud project costs about US$42.08/month in infrastructure, plus a one-time module fee of 40 RAD credits** (sized at 1 vCPU / 1 GiB on GKE Autopilot pods). RAD charges the module fee once, at deploy time — never again on Update — and builds are included in the price; Google Cloud usage itself is billed to your own billing account at Google's list price. On a **RAD-managed** project the same resources are metered hourly in credits at list price plus RAD's margin — about 75 credits/day — and the module fee is 10% lower, at 36 credits. See "Pause it for free" below for how a RAD-managed Prowlarr deployment can be stopped, at no running cost, until you need it again.

### What you pay on RAD

| Item | Own project | RAD-managed project |
|---|---|---|
| Module fee | 40 credits (once) | 36 credits (once) |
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
is to delete Prowlarr outright and redeploy it later. A redeploy costs the module fee again (builds are included) — **40 credits** in total for this module.

Deleting only saves money once Prowlarr would otherwise sit unused long enough to clear that
redeploy cost against its own running cost — for this module, that is about 4 days or more of being idle,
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

Prowlarr runs as a single .NET process pod backed by an embedded SQLite
database. The deployment wires together a small, focused set of Google Cloud
services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Single .NET process pod, 1 vCPU / 1 GiB by default |
| Database | none | Prowlarr manages indexer/app-sync config in an embedded SQLite database (WAL mode) — no Cloud SQL instance is created |
| Object storage | a block PVC (default), or Cloud Storage | `stateful_pvc_enabled = true` by default — a real block PVC mounted at `/config`; a `storage` GCS bucket exists but is unused as a mount unless the PVC is disabled |
| Cache & queue | none | Prowlarr has no Redis or queue dependency (`enable_redis` hardcoded `false`) |
| Secrets | Secret Manager | The first administrator password — Prowlarr has no encryption key to protect |
| Ingress | Cloud Load Balancing | External LoadBalancer once `service_type = "LoadBalancer"` is set; optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **No database of any kind.** `Prowlarr_Common` fixes `database_type =
  "NONE"` — Prowlarr's only persistent state is its own embedded SQLite
  file.
- **Official image, unmodified.** `container_image_source = "prebuilt"`
  deploys `lscr.io/linuxserver/prowlarr` directly — no Dockerfile, no
  custom build, no entrypoint translation.
- **Block-storage PVC by default, not GCS FUSE.** `stateful_pvc_enabled =
  true` runs Prowlarr as a StatefulSet with a per-pod PVC mounted at
  `/config`. This is deliberate, not incidental — WAL-mode SQLite needs real
  POSIX file locking, which GCS FUSE does not reliably provide, and this
  catalogue has a documented history of GCS FUSE corrupting other WAL-mode
  SQLite apps (see UptimeKuma). `stateful_pvc_storage_class` defaults to
  `rad-hdd-rwo` (HDD `pd-standard`), **not** SSD — Prowlarr's config state is
  tiny with no high-IOPS need, so it draws from the much larger
  `DISKS_TOTAL_GB` regional quota instead of the tight `SSD_TOTAL_GB` quota.
- **Why `rad-hdd-rwo` and not `standard`.** GKE's own class `standard` is not
  used: it belongs to the older in-tree disk driver, and a disk made with it
  cannot take a snapshot, so the files backup cannot work. `rad-hdd-rwo` is a
  class the foundation makes: still a hard disk (`pd-standard`), one per
  cluster, shared by all sites, and it stays when a site is removed. A site made
  before this change keeps its `standard` disk: the class of a disk cannot be
  changed, and the module ignores a change of this setting on an existing site.
  Its backup job fails within about half a minute with a message that names the
  cause and the cure and ends "THIS SITE HAS NO BACKUP". The cure is a new site,
  with the data moved by the application's own export and import. (Proven on
  Radicale; not run on Prowlarr.)
- **Single instance, non-negotiable.** `min_instance_count = 1` and
  `max_instance_count = 1` — the embedded SQLite database is a single
  writer.
- **`service_type` needs an explicit override.** The variable's inherited
  Foundation default is `"ClusterIP"`; Prowlarr has a real web UI operators
  need to reach, so set `service_type = "LoadBalancer"` at deploy time.
- **Generated administrator password.** The container sets the user name and password at its
  start, before the site is public. The `admin_password_secret` output names the Secret
  Manager secret that holds the password of `admin`.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set.

### A. GKE Autopilot — the Prowlarr workload

- **Console:** GKE → Workloads → select the `prowlarr` StatefulSet for pod
  status, resource usage, and logs.
- **CLI:**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl get statefulset -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  ```

### B. Storage — a block PVC (default) or Cloud Storage

- **Console:** Kubernetes Engine → Storage, or Cloud Storage → Buckets
  (filter by the tenant prefix).
- **CLI:**
  ```bash
  kubectl get pvc -n "$NAMESPACE"                                    # stateful_pvc_enabled = true (default)
  gcloud storage buckets list --project "$PROJECT" --filter="name~prowlarr"   # only mounted if the PVC is disabled
  ```

### C. Secret Manager

Prowlarr has one secret of its own, the first administrator password (output
`admin_password_secret`). Secrets you add via `secret_environment_variables`
also appear here:

- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~prowlarr"
  ```

### D. Networking & ingress

- **CLI:**
  ```bash
  kubectl get svc -n "$NAMESPACE" -o wide
  EXTERNAL_IP=$(kubectl get svc <service-name> -n "$NAMESPACE" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
  echo "$EXTERNAL_IP"
  ```

### E. Cloud Logging & Monitoring

- **Console:** Logging → Logs Explorer, filter
  `resource.type="k8s_container" resource.labels.namespace_name="<namespace>"`.
- **CLI:**
  ```bash
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100 -f
  ```

---

## 3. Prowlarr Application Behaviour

- **No first-deploy database setup.** There is no `db-init` job — Prowlarr
  creates and migrates its own SQLite schema (`prowlarr.db`, WAL mode) at
  `/config` on first boot.
- **First administrator.** Sign in as `admin` with the password read by
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  The container switches on Prowlarr's forms login at its start, before the site
  is public. A site that already has a sign-in is not changed. A site that had
  none gets this one at its next start.
- **Health path.** Both the startup and liveness probes check the port (TCP),
  because `/ping` stops answering 200 once "URL Base" or "Allowed Hosts" is set. This is a real fix
  over this module's original clone source, which pointed both probes at
  `/api/health` (a path that does not exist on Prowlarr).
- **Inspect job execution** (only relevant if you supply custom
  `initialization_jobs` — none run by default):
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<job-name>
  ```

### ⚠ Why there is no Cloud Run variant: s6-overlay vs. gVisor

This is the most consequential platform-specific finding for this module —
the result of three separate, systematic live diagnostic deploys that ruled
out storage and resources before concluding the root cause was the
container's own init system.

**The problem.** The official `lscr.io/linuxserver/prowlarr` image, like
every LinuxServer.io image, uses **s6-overlay** as PID 1 — a supervision
system that itself execs the application process after running its own
init sequence (permission fixups, service bootstrap, etc.). Cloud Run
executes containers inside **gVisor**, a user-space sandbox that intercepts
and emulates Linux syscalls. On Cloud Run, the Prowlarr container produced
**zero output** — not even the s6-overlay startup banner that normally
prints within milliseconds on any other platform — and Cloud Run reported
**"Application exec likely failed"** every time.

**How it was isolated.** Three live diagnostic deploys, changing one
variable at a time:

1. **Default configuration** — fails identically: no output, exec failure.
2. **With an added GCS volume** (in case the mount itself was the
   blocker) — fails identically.
3. **With increased CPU/memory** (in case s6-overlay's init sequence was
   simply timing out under tight resources) — fails identically.

All three attempts produced the exact same symptom with no variation,
ruling out storage and resource sizing as the cause and isolating the
failure to the init process itself being incompatible with the gVisor
sandbox — not a configuration mistake that could be fixed with different
inputs.

**The outcome.** `Prowlarr_CloudRun` was built, deployed, diagnosed, and
then **removed from the catalogue entirely** — the same disposition already
applied to Kopia, RocketChat, and LobeChat, each removed for its own
platform-level incompatibility rather than left in a permanently-broken
state. `Prowlarr_GKE` has no such restriction: GKE runs containers on real
Linux nodes (Autopilot's managed nodes), so s6-overlay execs exactly as it
does on any standard Docker host — confirmed live, pod reports `1/1
Running` and `/ping` returns `200` both internally
(`kubectl exec ... wget`) and externally once the LoadBalancer IP
provisions.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform.
Only settings specific to or notable for Prowlarr are listed; every other
input is inherited from [App_GKE](App_GKE.md) with its standard behaviour.

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `prowlarr` | Base name for resources. |
| `application_display_name` | `Prowlarr` | Human-readable name shown in the platform UI. |
| `application_version` | `latest` | Prowlarr release to run, as an exact tag of its image. `latest` means the tested release `3.2.1.5871-ls174`, so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `container_image_source` | `prebuilt` | Deploys `lscr.io/linuxserver/prowlarr` directly. Correctly forwarded to `App_GKE` (unlike some prebuilt modules where this variable is inert). |
| `container_port` | `9696` | Fixed via `Prowlarr_Common`; not forwarded to `App_GKE` directly. |
| `min_instance_count` / `max_instance_count` | `1` / `1` | Both pinned at `1` — the embedded SQLite database is a single writer. |
| `enable_image_mirroring` | `true` | Mirrors the official image into Artifact Registry to avoid Docker Hub rate limits, even though the image itself is unmodified. |

### Group 6 — GKE Backend Configuration

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | **Override to `LoadBalancer`.** The inherited default is written with internal/database-style workloads in mind; Prowlarr has a real web UI that needs external reachability. |
| `workload_type` | `null` | Auto-resolves to `StatefulSet` when `stateful_pvc_enabled = true` (the default) — no need to set both. |

### Group 7 — StatefulSet

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | **Deliberate default** — gives the embedded WAL-mode SQLite database real POSIX file locking, which GCS FUSE does not reliably provide. |
| `stateful_pvc_mount_path` | `/config` | Where Prowlarr keeps `prowlarr.db` and all other app state. |
| `stateful_pvc_storage_class` | `rad-hdd-rwo` | HDD `pd-standard`, not SSD — Prowlarr's config/SQLite state is small with no high-IOPS need; avoids the tight `SSD_TOTAL_GB` quota in favor of the much larger `DISKS_TOTAL_GB` quota. |
| `stateful_fs_group` | `3000` | Makes the PVC group-writable; Prowlarr runs as UID 1000 / GID 2000. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | TCP | TCP on the port. `/ping` is not used: with "URL Base" or "Allowed Hosts" set in Prowlarr it no longer answers 200. |
| `startup_probe_config` / `health_check_config` | HTTP `/api/health` (stale) | **Inert for Prowlarr** — `App_GKE` always prefers the per-app `startup_probe`/`liveness_probe` above when a module supplies one, so these top-level variables never reach the Pod spec despite their stale-looking default. |
| `uptime_check_config` | `{ enabled = false, path = "/api/health" }` | **Not inert.** Disabled by default, but if you enable the Cloud Monitoring uptime check, override `path = "/ping"` — this variable is applied as-is, unlike the two above. |

### Group 14 — Cloud Storage & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `storage_buckets` | one `storage` bucket | Provisioned but **unused as a mount** while `stateful_pvc_enabled = true` (the default) — the block PVC takes over `/config` instead. |

### Group 16 — Database

| Variable | Default | Description |
|---|---|---|
| `database_type` | `NONE` | Fixed by `Prowlarr_Common` — Prowlarr has no SQL database. |

### Group 19 — Custom Domain & Networking

| Variable | Default | Description |
|---|---|---|
| `reserve_static_ip` | `true` | The tested/reference deployment used `false` (ephemeral IP) after hitting the project's global static-IP quota ceiling — safe to leave `false` for Prowlarr, which bakes no self-referencing URL into its own configuration at boot. |

All other inputs follow standard App_GKE behaviour.

---

## 5. Outputs

| Output | Description |
|---|---|
| `service_name` / `service_url` / `service_external_ip` | Kubernetes Service identity and address. |
| `admin_password_secret` | Secret Manager secret holding the first password of the user `admin`. |
| `storage_buckets` | The `storage` bucket (unused as a mount while `stateful_pvc_enabled = true`). |
| `statefulset_name` | Name of the StatefulSet (the default workload type). |
| `kubernetes_ready` | Whether the workload reached Ready state. |
| `container_image` / `container_registry` | The deployed image reference and Artifact Registry repository. |

---

## 6. Configuration Pitfalls & Sensible Defaults

Plan-time validation catches the min/max scaling conflict, the IAP
credential requirement, and the StatefulSet/`workload_type` conflict before
apply — but several settings that pass validation still have a wrong-looking
or unsafe default worth knowing before you deploy.

> Risk: **Critical** (data loss / outage / security) — **High** (service
> degraded) — **Medium** (cost or partial degradation) — **Low** (minor).

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `service_type` | `LoadBalancer` | High | The inherited default is `ClusterIP` — Prowlarr's web UI is unreachable from outside the cluster until this is set explicitly. |
| Deploying on Cloud Run | Don't — use `Prowlarr_GKE` (the only supported variant) | Critical | The image's s6-overlay init process cannot exec inside Cloud Run's gVisor sandbox — confirmed via 3 diagnostic deploys, all failing identically with zero container output. There is no configuration fix; a `Prowlarr_CloudRun` module was built, tested, and removed for exactly this reason. |
| `stateful_pvc_enabled` | `true` (the default) | High | Disabling it falls back to a GCS FUSE mount at `/config`, which does not reliably support the POSIX file locking Prowlarr's WAL-mode SQLite database needs — this catalogue has a documented history of GCS FUSE corrupting other WAL-mode SQLite apps. |
| `stateful_pvc_storage_class` | Leave at `rad-hdd-rwo` (HDD); do not set `standard` | Low–Medium | Switching to `standard-rwo`/`premium-rwo` (SSD) draws from the far tighter `SSD_TOTAL_GB` quota for no real benefit — Prowlarr's config-file I/O pattern doesn't need SSD IOPS. |
| `max_instance_count` | Leave at `1` | Critical | The embedded SQLite database is a single writer; raising this risks database corruption. |
| `uptime_check_config.path` | Override to `/ping` if enabling uptime checks | Medium | The variable's default `path` is a stale `/api/health` left over from this module's clone source — unlike `startup_probe`/`liveness_probe`, this one is *not* overridden elsewhere, so an uptime check enabled with the default path will fail against a path that doesn't exist. |
| First administrator password (`admin`) | Generated (`admin_password_secret`) | Medium | The secret keeps the first password only; it does not follow a password you choose in Prowlarr. |

---

For the foundation behaviour referenced throughout — Workload Identity,
ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC,
backups, and image mirroring — see **[App_GKE](App_GKE.md)**.
Prowlarr-specific application configuration is described in
**[Prowlarr_Common](Prowlarr_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Prowlarr on GKE Autopilot](../labs/Prowlarr_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Prowlarr Common — Shared Application Configuration](Prowlarr_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [Jellyfin on GKE Autopilot](Jellyfin_GKE.md), [Seerr on GKE Autopilot](Seerr_GKE.md), [Jellystat on GKE Autopilot](Jellystat_GKE.md), [Homepage on GKE Autopilot](Homepage_GKE.md) in the **Media Server** solution.
