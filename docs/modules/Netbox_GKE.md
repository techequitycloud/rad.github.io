---
title: "NetBox on GKE Autopilot"
description: "Configuration reference for deploying NetBox on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# NetBox on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Netbox_GKE.png" alt="NetBox on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

NetBox is the industry-standard open-source "source of truth" for network
engineering teams — IP address management (IPAM), device and rack inventory,
cabling, and network topology, all modeled as structured data behind a full
REST/GraphQL API. This module deploys NetBox on **GKE Autopilot** on top of
the [App_GKE](App_GKE.md) foundation, which provisions and manages the
shared Google Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services NetBox uses and how to explore and
operate them from the Google Cloud Console and the command line. For the
mechanics that are common to every GKE application — Workload Identity,
ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC
Service Controls, backups, and the deployment lifecycle — refer to the
[App_GKE foundation guide](App_GKE.md) rather than repeating them here.

---

## What Netbox costs on RAD, and how that compares

**Netbox on RAD's GKE Autopilot module costs about US$143–216 a month, with the module fee charged once in RAD credits.** GKE Autopilot suits Netbox that must stay up, scale across pods or run beside other Kubernetes workloads; for the lowest cost, the [Cloud Run module](Netbox_CloudRun.md) runs the same Netbox for about US$99 a month. If you only need it occasionally — a demo, a seasonal project, something you're evaluating — a RAD-managed project can be deleted and restored within 30 days at no extra charge instead of paying for it to sit idle. See **Pause it for free**, below. Figures are as at 8 October 2026; sources are listed at the end of this section.

### What you pay on RAD

RAD deploys **Netbox**, which is open source, so there is no licence fee per user. You pay for
three things:

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 175 credits (US$18 at the top-up price) | 157.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$143 a month** for the default configuration (table below) — more if this isn't your only Autopilot cluster | Metered hourly in credits; RAD publishes **143 credits a day**, about 4,290 a month (about US$429 at the top-up price; estimated from Google list prices, and including the cluster fee) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second set of them.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 2x vCPU / 2 GiB | US$72.16 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| NFS/cache file server (small VM) | US$13.43 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **about US$143** (about US$216 if this isn't your only Autopilot cluster) |

### How it compares

- **No turnkey managed SaaS was verified for Netbox itself**, so the honest comparison is a self-managed server: a Hetzner CPX22 (2 vCPU/4 GB) costs about $24/month, a DigitalOcean 2 vCPU/4 GB Droplet about $24/month, and a GCP Compute Engine e2-standard-2 (2 vCPU/8 GB) about $49/month.
- No managed SaaS offering for this exact open-source project could be verified with a current, published price, so no figure is given here. For infrastructure documentation and IPAM, the realistic choice for most teams is self-hosting (NetBox is already free and open source) versus paying an engineer's time to keep that self-hosted copy patched and backed up, which is the gap RAD's managed Cloud SQL and automation close.
- **The VPS price is not the whole cost.** On a bare VPS you are also the one patching the OS, rotating backups and keeping the database (if any) healthy. RAD's managed Cloud SQL, Secret Manager and monitoring cover that for you, which is the real argument for RAD over a cheaper box — not the sticker price.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Netbox runs in **a project RAD manages for you**, you have a second option that goes well
beyond scaling to zero: **delete the whole project, and restore it within 30 days for close to
nothing.** This suits Netbox you only need occasionally — a demo, an evaluation, a seasonal
project — far better than running it continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then asks Google to
  delete the project. Google does not remove the project immediately: it keeps it, recoverable,
  for 30 days. Because billing is already unlinked, nothing is charged while it waits. Unlike
  deleting one module, this does not tear down the database, the VM, the cluster or the compute resource
  one by one — the whole project, and everything in it, simply stops.
- **Restoring is a check, not a rebuild.** Within 30 days, the project's owner can restore
  it. RAD asks Google to undelete the project and reattaches its billing account, then asks you to
  run **Update** on each deployment to confirm everything came back. Because nothing was
  individually destroyed, that Update finds the same resources already there — it is a check, not a
  rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **So a month of occasional use can cost a few dollars, not the US$429 a month of keeping it running.** Deploy Netbox, use
  it for a while, delete the project. Restore it next time you want it, confirm with Update, and
  delete it again when you're done. You pay only for the module fee once and whatever
  time Netbox was actually live.
- **What this needs.** You must own the project (not a bring-your-own one RAD only manages billing
  for), and you restore it yourself within the 30 days — after that, Google deletes it for good.
  Restoring is admitted like creating a new project: your purchased credit balance must still clear
  the tier's floor (100 credits for the sandbox tier most study and demo use fits). Google says most
  services are fully working again within 36 hours of a restore.
- **One real gap: nightly backups don't survive.** Backups are written to a bucket inside the
  project, and that bucket keeps deleted objects for only 7 days (Cloud Storage soft delete, as the
  module sets it), so do not count on it once you delete the project — even though the project
  itself is recoverable for 30 days. If you've customised Netbox and want to keep that work, copy a
  backup out (to Google Drive, or a bucket outside the project) before you delete. For a default
  installation with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

The option above only applies to a RAD-managed project; **in your own project, or once the 30-day
window has passed, the way to stop paying is to delete the deployment and deploy it again when you
need it.**

- **What a redeploy costs.** The module fee again (builds are included): 175 credits (US$17.50) in your own project, or 157.5
  credits in a RAD-managed one. Deleting saves money once Netbox would otherwise sit unused for
  about 4 days or more in your own project (about US$4.75 a
  day), or about 2 days or more in a RAD-managed one (143 credits a
  day).
- **Most of the running cost is usually the database and any shared file/cache VM.** They stop only
  when nothing else in the project uses them, so deleting Netbox while something else shares the
  project saves only this app's own compute part.
- **Keep your data first.** Nightly backups go to a bucket inside the deployment and are deleted
  with it, so copy the latest backup out before deleting if you want to keep it.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant gets
  Netbox in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the
  trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own.
  Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs Netbox for a client from a
  ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low, billing
  pauses and the data is kept, so nobody receives an unexpected charge. At the end the partner hands
  the project over and the deployments become the client's own.
- Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR, by
  card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the 30-day recovery window and what it says about Cloud Storage objects without soft delete; RAD fees and the daily-credit estimates from [radmodules.dev/pricing](https://radmodules.dev/pricing). Prices change; check each source before relying on a figure.

## 1. Overview

NetBox runs as a custom-built Python/Django pod on GKE Autopilot, wrapping the
official `netboxcommunity/netbox` image with a co-located background
`rqworker --with-scheduler` process. The deployment wires together a focused
set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Custom-built image pods, 2 vCPU / 2 GiB by default, horizontally autoscaled |
| Database | Cloud SQL for PostgreSQL 15 | Required — NetBox does not support MySQL or SQLite in production |
| Object storage | Cloud Storage (GCS Fuse CSI) | A `media` bucket mounted at `/etc/netbox/media`, NetBox's real `MEDIA_ROOT` |
| Cache & queue | Redis (mandatory) | Task queue (`REDIS_DATABASE=0`) and cache (`REDIS_CACHE_DATABASE=1`) on separate logical databases; defaults to the NFS server IP |
| Secrets | Secret Manager | Auto-generated `SECRET_KEY`, `SUPERUSER_PASSWORD` and `API_TOKEN_PEPPER_1`; database password |
| Ingress | Cloud Load Balancing | External LoadBalancer by default; optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** The database engine is fixed by the shared
  application layer; NetBox does not support MySQL or SQLite for production use.
- **Redis is mandatory, not optional.** NetBox uses Redis as the broker for its
  RQ (Redis Queue) background task system — webhooks, custom scripts, reports,
  and scheduled/system jobs — and as its cache backend, on **two separate
  logical databases** (`REDIS_DATABASE=0`, `REDIS_CACHE_DATABASE=1`).
- **A background worker is co-located in the same pod.** `manage.py rqworker
  --with-scheduler` runs as a backgrounded process alongside the Granian web
  server. Without it, background tasks queue silently and never execute.
- **Media uploads are mounted at NetBox's actual `MEDIA_ROOT`.** `/etc/netbox/media`,
  confirmed live via `manage.py shell`. See §3 for the full story of how this
  path was found and why an earlier, plausible-looking path was wrong.
- **The GCS Fuse mount's `uid=0`/`gid=0` options are load-bearing on GKE.**
  Cloud Run's own GCS Fuse integration always applies a default `uid:1000/gid:1000`
  regardless of what's configured (root can write into it anyway); GKE's GCS
  Fuse CSI driver has no such default, so the explicit `uid=0`/`gid=0` pin —
  matching NetBox's root-running container — is what actually makes the mount
  writable.
- **No scale-to-zero.** GKE Autopilot always runs at least `min_instance_count`
  (default `1`) replicas, keeping the RQ worker continuously active.
- **The container runs as root** (uid 0 / gid 0) — the official
  `netboxcommunity/netbox` image sets no `USER`.
- **API tokens work from the start.** NetBox needs a key of its own for them
  (`API_TOKEN_PEPPER_1`, generated automatically). Every API token stops working when it changes.
- **`SECRET_KEY` and `SUPERUSER_PASSWORD` are generated automatically** and
  stored in Secret Manager.
- **Health checks use `/login/`, not `/api/status/`.** The login page is public
  and unauthenticated; the status API requires auth and would fail every probe.
- **`service_type = "LoadBalancer"` and `reserve_static_ip = true` are the
  defaults** — public by default. Switch to `service_type = "ClusterIP"`, `enable_custom_domain = false` and `reserve_static_ip = false` for an internal-only deployment reachable via
  `kubectl port-forward` (useful when the project's static-IP quota is tight).

---


**Its own Redis databases.** On the tenant's shared Redis this site uses its own block of ten
databases; the platform gives the first as `RAD_REDIS_DATABASE`. Until 2026-12-26 it used
databases 0 and 1, which every other site of this app in the tenant used too, so one site could
read the other's cache and take its queued jobs. At the first update after that date the site
moves to its own databases, and what was in the old one is left behind, once: users may have to
sign in again, and a job that was waiting at that moment does not run. With `redis_host` set
(a Redis of your own) nothing changes.

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the NetBox workload

NetBox pods are scheduled on Autopilot, which bills for the CPU/memory the
pods actually request. Horizontal Pod Autoscaling sizes the deployment
between the minimum and maximum replica counts.

- **Console:** Kubernetes Engine → Workloads → select the NetBox workload to
  see pods, revisions, and events. Kubernetes Engine → Services & Ingress
  shows the external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload
type (Deployment vs StatefulSet) are managed.

### B. Cloud SQL for PostgreSQL 15

NetBox stores all inventory and IPAM data (devices, racks, IP addresses,
prefixes, VLANs, circuits, users) in a managed Cloud SQL for PostgreSQL 15
instance. Pods reach it privately through the **Cloud SQL Auth Proxy** sidecar
over a Unix socket (surfaced to the container as loopback `127.0.0.1`); no
public IP is exposed. On first deploy an initialization Job creates the
application database and user.

- **Console:** SQL → select the instance for connections, backups, flags, and
  metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database name, user, and the Secret Manager secret holding
the password are all surfaced in the [Outputs](#5-outputs). For the connection
model, automated backups, and password rotation, see [App_GKE](App_GKE.md).

### C. Cloud Storage (GCS Fuse media store)

A dedicated `media` bucket is provisioned automatically and mounted via the
GCS Fuse CSI driver at `/etc/netbox/media` — NetBox's real `MEDIA_ROOT` — for
uploaded device/rack images and file attachments. The mount is pinned to
`uid=0`/`gid=0` to match the container's root user; without this, the GKE CSI
driver's default mount ownership blocks writes.

- **Console:** Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<media-bucket>/          # bucket name is in the Outputs
  # Verify a real upload landed in GCS (not just the pod's local filesystem):
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- ls -la /etc/netbox/media
  ```

See [App_GKE](App_GKE.md) for CMEK options and GCS Fuse mount tuning.

### D. Redis (task queue and cache)

Redis is **required** (`enable_redis = true` by default). When `redis_host` is
left empty and `enable_nfs` is true, the NFS server VM's IP is used as the
Redis endpoint. NetBox splits its usage across two logical databases —
`REDIS_DATABASE=0` for the RQ task queue, `REDIS_CACHE_DATABASE=1` for the
cache.

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> -n 0 llen rq:queue:default   # inspect the RQ default queue depth
  # Confirm the resolved Redis host injected into the running pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep REDIS_
  ```

### E. Secret Manager

Two cryptographic secrets are generated automatically and stored in Secret
Manager: `SECRET_KEY` (Django cryptographic secret used for sessions, CSRF,
and signed cookies) and `SUPERUSER_PASSWORD` (the initial admin account
password). The database password is managed separately by the foundation.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

The database password secret name is in the [Outputs](#5-outputs). See
[App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### F. Networking & ingress

By default the workload is exposed through an external Cloud Load Balancing
IP. A custom domain with a Google-managed certificate can be enabled, and a
static IP can be reserved so the address survives redeploys. For an
internal-only deployment (e.g. when static-IP quota is constrained), set `service_type = "ClusterIP"`, `enable_custom_domain = false` and `reserve_static_ip = false`, then reach the
service with `kubectl port-forward`.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  # Internal-only access:
  kubectl port-forward -n "$NAMESPACE" svc/<service-name> 18080:8080
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and static IP details.

### G. Cloud Logging & Monitoring

Pod stdout/stderr flow to Cloud Logging; GKE and Cloud SQL metrics flow to
Cloud Monitoring. Optional uptime checks and alert policies are available
(uptime checks require a publicly reachable endpoint).

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. NetBox Application Behaviour

- **First-deploy database setup.** An initialization Job runs `db-init.sh` using
  `postgres:15-alpine`. It connects through the Cloud SQL Auth Proxy and
  idempotently creates the application database and user and grants
  privileges. The job is safe to re-run.
- **Database migrations on start.** `docker-entrypoint.sh true` runs NetBox's
  own first-boot sequence synchronously on every container start — DB-readiness
  wait, `migrate --no-input`, stale-contenttype cleanup, session cleanup, and a
  lazy search-index reindex — before the web server and RQ worker start.
- **Superuser bootstrap is idempotent.** The initial admin account is created
  from `SUPERUSER_*` env vars on first boot; creation is skipped — not an
  error — if a user with that name already exists.
- **Media uploads persist to the real `MEDIA_ROOT` — and this is where `kubectl
  exec` earned its keep.** NetBox's actual `MEDIA_ROOT` is `/etc/netbox/media`
  (confirmed via `manage.py shell` on a live pod), which is where the GCS Fuse
  `media` volume is mounted. Before this was traced, uploads on both platforms
  looked like they worked — a `201`, and the file was even readable back
  through the app immediately — but `gcloud storage ls` against the backing
  bucket showed **zero objects**, even 50+ minutes after upload. A control test
  ruled out gcsfuse write-latency and multi-worker contention. Getting real
  shell access into the running pod (`kubectl exec ... manage.py shell` to
  print NetBox's own resolved `MEDIA_ROOT` setting) is what actually cracked
  it: the module was mounting the GCS bucket at a different, plausible-looking
  path (`/opt/netbox/netbox/media`) than the one NetBox's own `configuration.py`
  actually writes to. Every upload was silently landing on the pod's ephemeral
  local filesystem — readable back immediately because reader and writer were
  the same local disk, but never durable, and gone on the next restart. Fixed
  by correcting the mount path; re-verified live with `gcloud storage ls`
  showing the uploaded test file with correct byte size, content type, and
  timestamp within 5 seconds. **This is not a Cloud Run/GKE platform gap** —
  the identical bug existed on both platforms, and Cloud Run offers no shell
  access to diagnose it the way GKE's `kubectl exec` does; had this only been
  tested on Cloud Run, it would have looked exactly like an unfixable
  platform limitation.
  ```bash
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- \
    /opt/netbox/venv/bin/python /opt/netbox/netbox/manage.py shell \
    -c "from django.conf import settings; print(settings.MEDIA_ROOT)"
  ```
- **The RQ worker processes background tasks.** Webhooks, custom scripts,
  reports, and scheduled/system jobs are executed by `manage.py rqworker
  --with-scheduler`, co-located in the same pod as the web server. Unlike
  Cloud Run, GKE keeps at least `min_instance_count` pods running continuously
  (no scale-to-zero), so the worker is always active by default.
- **Health path.** Startup and liveness probes target `/login/` — NetBox's
  public, unauthenticated login page. `/api/status/` requires authentication
  and would fail every probe.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for NetBox are listed; every other input is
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
| `resource_labels` | `{}` | Labels applied to all resources. |

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `netbox` | Base name for resources. Do not change after first deploy. |
| `display_name` | `NetBox - Network Documentation & IPAM` | Human-readable name shown in the Console. |
| `application_version` | `latest` | Container image version tag, passed through to the Dockerfile's `APPLICATION_VERSION` build ARG. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `2000m` | CPU per pod; shared by the web server and the RQ worker. |
| `memory_limit` | `2Gi` | Memory per pod. |
| `container_port` | `8080` | NetBox's Granian (WSGI) server listens on port 8080. |
| `min_instance_count` | `1` | Minimum replicas; GKE has no scale-to-zero. |
| `max_instance_count` | `3` | Maximum replicas. |
| `enable_vertical_pod_autoscaling` | `false` | Disables HPA when enabled to avoid conflicts. |
| `enable_pod_disruption_budget` / `pdb_min_available` | `false` / `1` | Availability protection during node maintenance. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar. |
| `enable_image_mirroring` | `true` | Mirror the built image into Artifact Registry. |

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. Do not set `SECRET_KEY`, `SUPERUSER_PASSWORD`, `API_TOKEN_PEPPER_1` or `DB_*` here. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | How the Kubernetes Service is exposed. Use `ClusterIP` and `enable_custom_domain = false` for internal-only. |
| `workload_type` | `Deployment` (auto) | `Deployment` (default stateless) or `StatefulSet`. |
| `session_affinity` | `ClientIP` | Sticky routing for UI sessions. |
| `network_tags` | `["nfsserver"]` | Required when `enable_nfs = true`. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `termination_grace_period_seconds` | `60` | Seconds to wait after SIGTERM before SIGKILL. |
| `enable_network_segmentation` | `false` | Create Kubernetes NetworkPolicy resources. |
| `gke_cluster_name` / `namespace_name` | auto-discover | Leave empty to auto-discover / auto-generate. |
| `deployment_timeout` | `1800` | Max seconds Terraform waits for the rollout. |

### Group 7 — StatefulSet

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Enable per-pod PVC templates. Unset, so `App_GKE`'s own resolution logic applies — NetBox's persistent state is Cloud SQL + GCS, so no PVC is needed. |
| `stateful_pvc_size` / `stateful_pvc_mount_path` / `stateful_pvc_storage_class` | (defaults) | PVC sizing, mount path, StorageClass. |
| `stateful_headless_service` | `null` | Stable pod DNS names. Unset, so `App_GKE`'s own resolution logic applies; only meaningful alongside a StatefulSet. |
| `stateful_pod_management_policy` | `null` (effective: `OrderedReady`) | `OrderedReady` or `Parallel`. |
| `stateful_update_strategy` | `null` (effective: `RollingUpdate`) | `RollingUpdate` or `OnDelete`. |

### Group 8 — Custom SQL Scripts

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`,
`custom_sql_scripts_path`, `custom_sql_scripts_use_root` — run SQL from a GCS
bucket after provisioning. See [App_GKE](App_GKE.md).

### Group 11 — Jobs & Services

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` job. |
| `cron_jobs` | `[]` | Scheduled Kubernetes CronJobs. |
| `additional_services` | `[]` | Additional Kubernetes Services deployed alongside NetBox. |

### Group 12 — CI/CD & GitHub Integration

Standard App_GKE Cloud Build / Cloud Deploy integration — see
[App_GKE](App_GKE.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `true` | Provisions Filestore; used as the Redis host when `redis_host` is blank. |
| `nfs_mount_path` | `/mnt/nfs` | Mount path inside the container. |
| `nfs_volume_name` | `nfs-data-volume` | Kubernetes volume name for the NFS mount. |

### Group 14 — Cloud Storage & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Create additional GCS buckets beyond the auto-provisioned media bucket. |
| `storage_buckets` | `[]` | Additional buckets to provision. |
| `gcs_volumes` | `[]` | GCS Fuse CSI mounts. A default media volume is auto-mounted at `/etc/netbox/media` with explicit `uid=0`/`gid=0` options — load-bearing on GKE, unlike Cloud Run. Your own entries are added to it. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | Artifact Registry cleanup policy. |

### Group 15 — NetBox Application Settings

| Variable | Default | Description |
|---|---|---|
| `time_zone` | `UTC` | Timezone for NetBox timestamps and scheduled tasks. |
| `admin_user` | `admin` | Username for the auto-created superuser. Creation is idempotent. |
| `admin_email` | `admin@example.com` | Email for the auto-created superuser. |

### Group 16 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `db_name` | `netbox` | PostgreSQL database name. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `netbox` | Application database user. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off / `90` | Zero-downtime DB password rotation. |
| `enable_mysql_plugins` / `mysql_plugins` | `false` / `[]` | Not applicable — NetBox uses PostgreSQL. |

### Group 17 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise to 30–90 for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore from a backup on deploy. |
| `restore_data_keys` | `{}` | Only at the first deployment of a site you restore into: the keys of the site that made the backup. See below. |

**Keys after a restore.** Part of what this application keeps depends on a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `API_TOKEN_PEPPER_1`: a check value of every API token of version 2, so tokens made before stop working under another key. It is not in a backup. Each backup names it in its log. A restore does not stop for it: with another key everything else is there, only this is not. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { API_TOKEN_PEPPER_1 = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_GKE guide, "Keys after a restore".

### Group 19 — Custom Domain, Static IP & Networking

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Gateway API routing + managed SSL certificate for custom hostnames. |
| `application_domains` | `[]` | Hostnames to serve. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys. Set `false` (with `service_type = "ClusterIP"` and `enable_custom_domain = false`) for an internal-only, no-external-IP deployment. |
| `static_ip_name` | `""` | Leave empty to auto-generate. |

### Group 20 — Identity-Aware Proxy (IAP)

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in in front of NetBox. Requires `enable_custom_domain = true`. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Required when IAP is enabled (sensitive). |

> A person allowed into one app with IAP also passes the Google sign-in of the other apps with IAP in the same project:
> have only one per project, or the same people in all. More in [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Group 21 — Cloud Armor & Redis Cache

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attach a Cloud Armor (WAF) policy to the Ingress backend. |
| `admin_ip_ranges` | `[]` | CIDRs allowed privileged access. |
| `cloud_armor_policy_name` | `default-waf-policy` | Policy name. |
| `enable_cdn` | `false` | Enable Cloud CDN on the GKE Ingress backend. |
| `enable_redis` | `true` | **Required.** Backs NetBox's RQ task queue and cache layer. |
| `redis_host` | `""` | Redis endpoint. Leave empty to use the NFS server IP (requires `enable_nfs = true`). |
| `redis_port` | `6379` | Redis port. |
| `redis_auth` | `""` | Optional Redis auth password (sensitive). |

### Group 22 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter (requires `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | Access level CIDRs / dry-run mode. |
| `enable_audit_logging` | `false` | Detailed Cloud Audit Logs. |

### Observability & Health (NetBox-specific, superseding the generic App_GKE probes)

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/login/`, 60s delay, 60 failure threshold | NetBox-specific startup probe. |
| `liveness_probe` | HTTP `/login/`, 30s failure window | NetBox-specific liveness probe. |
| `uptime_check_config` | _(set)_ | Optional Cloud Monitoring uptime check — only meaningful when the service is publicly reachable. |
| `alert_policies` | `[]` | Optional metric alert policies. |

---

## 5. Outputs

These values are returned on a successful deployment and are the quickest way
to locate and explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Kubernetes Service name. |
| `namespace` | Namespace the workload runs in. |
| `service_cluster_ip` | In-cluster ClusterIP. |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` / `database_user` | Application database name / user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint (`127.0.0.1` via the Auth Proxy) / port. |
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
| `admin_password_secret` | Secret Manager secret with the generated first password of the administrator (user name: admin_user, default admin). |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_GKE](App_GKE.md) foundation engine, which validates values *and combinations* at plan time — a read replica without its primary, IAP with no authorized identities, an out-of-range `redis_port`/`backup_retention_days`, bare-integer `quota_memory_*` values. Invalid configuration fails the **plan** with a clear, named error before any resource is created, so most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `gcs_volumes` mount path (auto-set to `/etc/netbox/media`) | Never override to a different path unless you've confirmed NetBox's real `MEDIA_ROOT` | Critical | A wrong mount path leaves uploads on the ephemeral pod filesystem — readable back immediately, but silently lost on every restart. Confirmed and fixed on this exact module. |
| GCS Fuse mount `uid`/`gid` (auto-set to `0`/`0`) | Match the container's actual runtime UID | Critical | On GKE (unlike Cloud Run), an unpinned mount is root-owned by default; a non-root process would get `EACCES` on every write. NetBox's container already runs as root, so this is applied defensively. |
| `SECRET_KEY` (auto-generated) | Never rotate after first boot | Critical | Invalidates all active sessions and signed cookies; NetBox also enforces a minimum 50-character length. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. |
| `enable_redis` | `true` (mandatory) | Critical | NetBox's background task system and cache layer do not function without Redis. |
| `redis_host` | `""` (NFS) or explicit | High | When Redis is on but NFS is off and no host is set, background processing silently never runs. |
| `REDIS_DATABASE` / `REDIS_CACHE_DATABASE` | Keep separate (`0` / `1`) | High | Sharing one logical Redis database risks losing queued background tasks during a cache flush. |
| `memory_limit` | `2Gi` | High | Values below 1Gi risk OOM kills, especially with the RQ worker co-located in the same pod. |
| `min_instance_count` | `1` | High | GKE requires min ≥ 1; keeping it at 1 ensures NetBox and the RQ worker are always available. |
| `enable_cloudsql_volume` | `true` | High | The Auth Proxy sidecar is required for PostgreSQL connectivity. |
| `service_type` / `reserve_static_ip` | Public by default; `ClusterIP`/`false` for internal-only | Medium | Switching to internal-only trades public reachability for lower static-IP quota consumption — verify which is actually needed before deploy. |
| `session_affinity` | `ClientIP` | Medium | Without stickiness, in-flight UI sessions can route to a different pod mid-request. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |
| `enable_pod_disruption_budget` | `true` for production | Medium | Disabled by default; without it, GKE can evict all pods simultaneously during node maintenance. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_GKE](App_GKE.md)**. NetBox-specific application configuration shared
with the Cloud Run variant is described in **[Netbox_Common](Netbox_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: NetBox on GKE Autopilot](../labs/Netbox_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [NetBox on Google Cloud Run](Netbox_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [NetBox Common — Shared Application Configuration](Netbox_Common.md) — the configuration shared by both deployment targets.
