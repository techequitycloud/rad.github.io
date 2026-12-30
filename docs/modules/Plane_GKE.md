---
title: "Plane on GKE Autopilot"
description: "Configuration reference for deploying Plane on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Plane on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Plane_GKE.png" alt="Plane on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Plane is an open-source project-management and issue-tracking tool (a Jira /
Linear / Asana alternative) covering issues, sprints, cycles, modules, and
product roadmaps behind a modern web UI. This module deploys Plane on **GKE
Autopilot** on top of the [App_GKE](App_GKE.md) foundation, which provisions
and manages the shared Google Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services Plane uses and how to explore and
operate them from the Google Cloud Console and the command line. For the
mechanics that are common to every GKE application — Workload Identity,
ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC
Service Controls, backups, and the deployment lifecycle — refer to the
[App_GKE foundation guide](App_GKE.md) rather than repeating them here.

---

## What Plane costs on RAD, and how that compares

**Running Plane in your own Google Cloud project costs about US$149.81/month in infrastructure, plus a one-time module fee of 300 RAD credits** (sized at 2 vCPU / 4 GiB on GKE Autopilot pods). RAD charges the module fee once, at deploy time — never again on Update — and builds are included in the price; Google Cloud usage itself is billed to your own billing account at Google's list price. On a **RAD-managed** project the same resources are metered hourly in credits at list price plus RAD's margin — about 154 credits/day — and the module fee is 10% lower, at 270 credits. See "Pause it for free" below for how a RAD-managed Plane deployment can be stopped, at no running cost, until you need it again. (or see the [Cloud Run guide](Plane_CloudRun.md) for the lower-cost option)

### What you pay on RAD

| Item | Own project | RAD-managed project |
|---|---|---|
| Module fee | 300 credits (once) | 270 credits (once) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | ~$149.81/month, billed to your own billing account at Google's list price | ~154 credits/day, metered hourly at list price + RAD's margin |

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| GKE Autopilot pod, 2x vCPU / 4 GiB | 79.35 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | 51.02 |
| NFS/cache file server (small VM) | 13.43 |
| Cloud NAT and networking | 5 |
| Cloud Storage (add-ons, backups) | 1 |
| GKE cluster management fee\* | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **$149.81** |

\* Not included in the total above — it is shared across every GKE app running in the same project, so it is $0 if this is your only GKE cluster.

### How it compares

- Plane's own creators also sell **Plane Cloud**, whose cheapest paid tier (Pro) is **$8/user/month** ($6/user/month billed annually) — verified on their pricing page 8 October 2026. A 14-person team would pay more per month in Plane Cloud seats alone than this deployment's entire infrastructure bill, with no seat limit; a 2-3 person team pays less on Plane Cloud. Self-hosting trades the per-seat ceiling for one flat infrastructure cost that does not grow with headcount.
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
is to delete Plane outright and redeploy it later. A redeploy costs the module fee again (builds are included) — **300 credits** in total for this module.

Deleting only saves money once Plane would otherwise sit unused long enough to clear that
redeploy cost against its own running cost — for this module, that is about 7 days or more of being idle,
based on its own US$149.81/month running cost above. Most of that running cost is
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

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; [radmodules.dev/pricing](https://radmodules.dev/pricing) for RAD's own fees and daily-credit estimates; [Resource Manager: delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanics. [https://plane.so/pricing](https://plane.so/pricing)

## 1. Overview

Upstream Plane's self-host stack is multi-service (`web` / `space` / `admin`
frontends, `api`, `worker` + `beat` Celery workers, a `live` real-time
server, and a `migrator` job). This module does **not** wire those services
separately. Instead it deploys Plane's published **all-in-one community
image** (`makeplane/plane-aio-community`), which bundles api + worker + beat
+ space + admin + live + migrator behind an internal **Caddy reverse proxy
on port 80**, run under supervisord — so a single GKE Deployment exposes the
whole application. A thin wrapper Dockerfile/entrypoint layers on top of
that image to compose the connection strings Plane expects (`DATABASE_URL`,
`REDIS_URL`, `AMQP_URL`) from the discrete values the platform injects.

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Single Deployment running the `plane-aio-community` image (custom build), port 80, 2 vCPU / 4 GiB by default |
| Database | Cloud SQL for PostgreSQL 15 | Fixed at `POSTGRES_15` by `Plane_Common`; reached via the Cloud SQL Auth Proxy sidecar on loopback |
| Message broker | RabbitMQ (`rabbitmq:3.13-management-alpine`) | Deployed as an in-cluster `additional_services` Deployment (`INGRESS_TRAFFIC_INTERNAL_ONLY`), required by Plane's Celery worker/beat |
| Cache / queue backend | Redis | `enable_redis = true` by default; resolves to the shared NFS VM's IP when no explicit `redis_host` is set |
| File persistence | Cloud Filestore (NFS) | Enabled by default primarily to host the shared Redis instance, not Plane application data |
| Object storage | Cloud Storage | A `storage` bucket for uploaded files; uploads are off until `enable_file_uploads = true` |
| Secrets | Secret Manager | Auto-generated Django `SECRET_KEY` and `LIVE_SERVER_SECRET_KEY`; RabbitMQ password; first administrator password; database password |
| Ingress | Cloud Load Balancing | External LoadBalancer with a reserved static IP; optional custom domain (enabled by default) with a managed certificate |

**Sensible defaults worth knowing up front:**

- **The all-in-one image is a custom build, not prebuilt.** `Plane_Common`
  sets `image_source = "custom"` and builds a thin wrapper Dockerfile `FROM
  makeplane/plane-aio-community:<version>`; the entrypoint composes
  `DATABASE_URL`/`REDIS_URL`/`AMQP_URL` before handing off to Plane's own
  `/app/start.sh`.
- **`application_version` defaults to `"v1.5.3"`, not `"latest"`.** The
  upstream `plane-aio-community` image publishes no `latest` tag, so
  `Plane_GKE`'s own variable default is already pinned; if `latest` is
  supplied anyway, the build-arg mapping in `Plane_Common` substitutes
  `"v1.5.3"` so the base-image pull does not 404.
- **RabbitMQ is mandatory, not optional.** Plane's bundled `start.sh`
  validates `AMQP_URL` and exits non-zero if it is empty, so the `mq`
  additional service is always appended in `Plane_GKE/plane.tf`'s
  `additional_services` list — it cannot be disabled via a variable.
- **Generated administrator password.** The `migrate` setup job creates the account before
  the site is created or updated. The `admin_password_secret` output names the Secret
  Manager secret that holds the password of `admin@example.com`.
- **The RabbitMQ password is generated per deployment** and stored in
  Secret Manager (`secret-<prefix>-<app>-rabbitmq-password`); both the app
  (`RABBITMQ_PASSWORD`) and the broker (`RABBITMQ_DEFAULT_PASS`) read it by
  secret reference. The user and vhost are `plane`. RabbitMQ storage is
  ephemeral (no PVC/NFS attached) — a pod restart drops queued jobs, and the
  broker re-applies the password on every start.
- **Redis is NFS-VM-hosted by default**, exactly like other RAD apps that
  set `enable_redis = true` with no `redis_host` — the NFS server co-hosts
  Redis and its IP is injected via the `$(NFS_SERVER_IP)` runtime
  placeholder, resolved by the wrapper entrypoint.
- **File uploads are off by default.** `enable_file_uploads = true` makes a
  storage key that does not expire, limited to Plane's own bucket. Without it,
  attachments and pictures are refused; everything else works. See section E
  below.
- **RabbitMQ's DNS name is computed at plan time, not injected at apply
  time.** Unlike the Cloud Run variant (which injects a `$(PLANE_MQ_HOST)`
  placeholder via the additional-service mechanism), `Plane_GKE` overrides
  `RABBITMQ_HOST` directly to the predictable in-cluster DNS name
  `<application_name><resource_prefix>-mq.<namespace>.svc.cluster.local`
  before it ever reaches the entrypoint.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and
other identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the Plane all-in-one workload

The `plane-aio-community` pods run on Autopilot, billed for the CPU/memory
the pod actually requests. All of Plane's sub-services (api, worker, beat,
web, space, admin, live) run inside this single container under
supervisord, fronted by Caddy on port 80.

- **Console:** Kubernetes Engine → Workloads → select the Plane workload for
  pods, revisions, and events.
- **CLI:**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE" --field-selector=status.phase=Running
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- supervisorctl status
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type
(Deployment vs StatefulSet) are managed.

### B. Cloud SQL for PostgreSQL 15

Plane stores all application data (workspaces, projects, issues, cycles,
modules, users) in a managed Cloud SQL for PostgreSQL 15 instance. Pods
reach it through the **Cloud SQL Auth Proxy** sidecar; the wrapper
entrypoint composes `DATABASE_URL` from the injected `DB_*` values, using
`sslmode=disable` against the loopback proxy. On first deploy the `db-init`
job creates the application role and database; Plane's own bundled
`migrator` step (inside the AIO image's supervisord) then applies the
Django schema migrations on container start.

- **Console:** SQL → select the instance for connections, backups, flags,
  metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

See [App_GKE](App_GKE.md) for the connection model, automated backups, and
password rotation.

### C. Redis (NFS-VM-hosted)

Plane uses a single `REDIS_URL` for both the Django cache and the Celery
result backend. With `enable_redis = true` and no explicit `redis_host`,
the Foundation resolves Redis to the shared NFS VM's IP (co-located
service), injected at runtime via `$(NFS_SERVER_IP)` and resolved by the
wrapper entrypoint before it composes `REDIS_URL`.

- **Console:** Compute Engine → VM instances (the NFS/Redis VM); Filestore →
  Instances.
- **CLI:**
  ```bash
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -E 'REDIS_HOST|REDIS_URL'
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"
  ```

See [App_GKE](App_GKE.md) for how `enable_redis`/`redis_host` resolution and
the shared NFS/Redis VM are managed.

### D. RabbitMQ broker (in-cluster additional service)

Plane's Celery `worker` and `beat` processes require an AMQP broker. This
module deploys RabbitMQ as a separate in-cluster **Deployment** (via
`additional_services`, name `mq`, image `rabbitmq:3.13-management-alpine`),
reachable only inside the cluster (`INGRESS_TRAFFIC_INTERNAL_ONLY`) on port
5672. App_GKE names the Kubernetes Service
`<service_name>-mq`; the wrapper entrypoint composes `AMQP_URL` from the
static `plane`/`plane`/vhost-`plane` credentials and this DNS name.

- **Console:** Kubernetes Engine → Workloads / Services & Ingress → filter
  for the `-mq` suffix.
- **CLI:**
  ```bash
  kubectl get deploy,svc -n "$NAMESPACE" -l component=mq
  kubectl logs -n "$NAMESPACE" deploy/<service-name>-mq --tail=50
  kubectl exec -n "$NAMESPACE" deploy/<service-name>-mq -- rabbitmqctl list_queues
  ```

See [App_GKE](App_GKE.md) for how `additional_services` provisions sidecar
Deployments and Services.

### E. Cloud Storage & object storage

Uploaded files (attachments, pictures) go to the `storage` bucket (`gcs-<service-name>-storage`) over the S3 protocol, which needs a storage key. **Uploads are off by default** and are then refused. With `enable_file_uploads = true` the module makes one service account and one key, which can use this bucket and nothing else.

- **The key does not expire.** It stands in Secret Manager (`…-files-access-key`, `…-files-secret-key`) and in the deployment's state; protect both.
- **Replace it:** switch the setting off, update, switch it on, update. Files cannot be sent or opened in between.
- **Switching off, or deleting the site,** deletes the account and the key. After switching off the files stay in the bucket and open again when the setting is back on.
- An organization that forbids such keys (`iam.disableServiceAccountKeyCreation`) makes the deployment fail with the setting on.
- A storage of your own works too: leave the setting off and supply `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `AWS_S3_BUCKET_NAME` and `AWS_S3_ENDPOINT_URL` through `environment_variables`.

- **Console:** Cloud Storage → Buckets → filter for `-storage`.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep AWS_S3
  ```

See [App_GKE](App_GKE.md) for CMEK options and GCS Fuse mounts.

### F. Secret Manager

Plane's secrets are generated automatically and stored in Secret Manager:
`SECRET_KEY` (Django, 50-char), `LIVE_SERVER_SECRET_KEY` (real-time live
server auth, 40-char), the RabbitMQ password and the first administrator
password. The database password is managed separately by the
foundation. On GKE, secrets are projected into pods via the Secret Store
CSI driver.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~plane"
  gcloud secrets versions access latest --secret=<secret-key-secret-name> --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for the Secret Store CSI integration and
rotation.

### G. Networking & ingress

By default the workload is exposed through an external Cloud Load
Balancing IP (`service_type = LoadBalancer`, `reserve_static_ip = true`),
and a custom domain with a Google-managed certificate is enabled by
default (`enable_custom_domain = true`) once `application_domains` is
populated.

- **Console:** Network services → Load balancing; VPC network → IP
  addresses.
- **CLI:**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and static IP
details.

### H. Cloud Logging & Monitoring

Pod stdout/stderr flow to Cloud Logging; GKE and Cloud SQL metrics flow to
Cloud Monitoring. Optional uptime checks and alert policies are available.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Plane Application Behaviour

- **First-deploy database setup.** The `db-init` job runs `db-init.sh`
  (`postgres:15-alpine`). It waits for Cloud SQL to accept connections,
  idempotently creates the application role and database (`GRANT`s the
  role to `postgres` so ownership can be set), grants schema privileges,
  then signals the Cloud SQL Auth Proxy sidecar to shut down
  (`quitquitquit`).
- **Schema migration runs in the `migrate` job.** It runs Plane's own
  migrator to completion and then creates the first administrator if there
  is none; the Plane Deployment is created or updated after it. The AIO
  image also runs its bundled `migrator` step under supervisord on every
  start.
- **Connection-string composition happens in the wrapper entrypoint, not
  Django itself.** The AIO image's `start.sh` expects single URLs
  (`DATABASE_URL`, `REDIS_URL`, `AMQP_URL`); the platform instead injects
  discrete `DB_*`/`REDIS_*`/`RABBITMQ_*` values, so `scripts/entrypoint.sh`
  composes all three URLs (handling the Cloud SQL socket-vs-TCP remap and
  the `$(NFS_SERVER_IP)`/`$(PLANE_MQ_HOST)` placeholder cases) before
  `exec`-ing `/app/start.sh`.
- **`/god-mode` admin route requires a Caddyfile patch.** The bundled admin
  ("god-mode") SPA's router basename is `/god-mode/` (with a trailing
  slash); the entrypoint idempotently inserts a 308 redirect from the
  slash-less `/god-mode` into `/app/proxy/Caddyfile` so the "Get started"
  link in the web app doesn't render a blank loading spinner.
- **First administrator.** Sign in as `admin@example.com` with the password read by
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  The `migrate` setup job creates the account before the site is created or updated. A site
  that already has users is not changed: on an existing site, check the user list for
  accounts you do not know.
  The account is Plane's instance administrator: it signs in at `/god-mode/`
  to configure the instance, and at the root URL to create the first
  workspace.
- **Health path.** Both startup and liveness probes default to **HTTP**
  `GET /health` (startup: 30s initial delay, 10s timeout, 10s period, 30
  failures allowed — i.e. up to 5 minutes for first boot; liveness: 30s
  initial delay, 10s timeout, 30s period, 3 failures), configured via the
  `startup_probe`/`liveness_probe` variables consumed by `Plane_Common`.
  {/* TODO: verify /health is served without auth on the AIO image's Caddy proxy */}
- **Scaling.** `min_instance_count = 1`, `max_instance_count = 1` by
  default — one pod. Celery worker/beat run in-process inside every pod,
  so with more than one each periodic task runs once per pod. Raise
  `max_instance_count` only if you accept that. {/* TODO: verify whether beat is singleton-guarded across replicas */}
- **Inspect the init job and composed connection strings:**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -E 'DATABASE_URL|REDIS_URL|AMQP_URL'
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform
(UIMeta `group=N`). Only settings specific to or notable for Plane are
listed; every other input is inherited from [App_GKE](App_GKE.md) with its
standard behaviour and defaults.

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `plane` | Base name for resources. Do not change after first deploy. |
| `application_version` | `v1.5.3` | Plane release to run, as an exact tag of its image. `latest` means the tested release `v1.5.3`, so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. A moving tag such as `stable` follows every new release without a test and is not recommended. |
| `display_name` / `description` | `Plane - Project Management` / `Plane - Open-source project management tool ...` | Platform display metadata. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `cpu_limit` | `2000m` | 2 vCPU — the AIO image runs api + worker + beat + web + space + admin + live in one pod. |
| `memory_limit` | `4Gi` | 4 GiB minimum recommended given the bundled process count. |
| `min_instance_count` / `max_instance_count` | `1` / `1` | HPA range. One pod by default: every pod runs Plane's task scheduler (beat); see the Celery-beat scaling caveat in [Section 3](#3-plane-application-behaviour). |
| `container_port` | `80` | The internal Caddy reverse proxy's listen port — the only port to expose. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar (loopback) — required on GKE. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | External IP for the Plane UI. |
| `workload_type` | `null` → `Deployment` | Deployment (no StatefulSet PVC by default). |
| `session_affinity` | `ClientIP` | Sticky routing so a client reaches the same pod. |

### Group 11 — Workload Automation

| Variable | Default | Description |
|---|---|---|
| `additional_services` | `[]` (user-supplied) | Merged with the module-injected RabbitMQ `mq` service — the RabbitMQ entry itself is **not** user-configurable through this variable; it is always appended in `plane.tf`. |
| `initialization_jobs` | `[]` → the built-in `db-init` and `migrate` jobs | Jobs you add run alongside the built-in ones; a job with the same name replaces the built-in one. |

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `true` | Required when `enable_redis = true` with no explicit `redis_host` — the NFS VM co-hosts Redis. Not used for Plane application file storage. |
| `nfs_mount_path` | `/mnt/nfs` | Only relevant if you mount NFS for another purpose; Plane itself does not read/write here. |

### Group 14 — Cloud Storage

| Variable | Default | Description |
|---|---|---|
| `storage_buckets` | one `storage`-suffixed bucket | Created automatically for uploaded files; used when `enable_file_uploads = true`. |
| `enable_file_uploads` | `false` | Makes a service account and a storage key that does not expire, limited to this bucket, so that people can attach files and pictures. |
| `gcs_volumes` | `[]` | No GCS Fuse volumes are mounted by default. |

### Group 16 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | fixed at `POSTGRES_15` by `Plane_Common` | Not user-selectable; `database_type` on this module is an inert mirrored Foundation variable. |
| `db_name` | `plane_db` | Database name, passed to `Plane_Common` and on to the Foundation. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `plane_user` | Application database user; password auto-generated in Secret Manager. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |

### Group 19 — Custom Domain, Static IP & Networking

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Enabled by default (unlike most modules); takes effect once `application_domains` is populated. |
| `application_domains` | `[]` | Custom hostnames + managed certificate. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |
| `network_tags` | `["nfsserver"]` | Required for NFS/Redis-VM connectivity — do not remove. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |

### Group 21 — Redis Cache

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `true` | Required for Plane's Celery task queue and cache; cannot be effectively disabled (the entrypoint always builds a `REDIS_URL`). |
| `redis_host` | `""` | Leave blank to use the shared NFS/Redis VM. |
| `redis_port` | `6379` | Standard Redis port. |

{/* TODO: verify — the Redis variables above and the Cloud Armor variables
(enable_cloud_armor, admin_ip_ranges, cloud_armor_policy_name, enable_cdn)
both carry UIMeta group=21 with overlapping order numbers in
Plane_GKE/variables.tf; this looks like an unresolved group-numbering
collision rather than an intentional shared group. */}

All other inputs follow standard [App_GKE](App_GKE.md) behaviour.

**Keys after a restore.** Part of what this application keeps is stored under a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `SECRET_KEY`: the instance settings Plane keeps encrypted (mail password, keys of sign-in providers and AI models). It is not in a backup. Each backup notes a fingerprint of it, and a restore into a site with another key stops before it changes anything and says how to go on. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { SECRET_KEY = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_GKE guide, "Keys after a restore".

---

## 5. Outputs

These values are returned on a successful deployment and are the quickest
way to locate and explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Kubernetes Service name. |
| `namespace` | Namespace the workload runs in. |
| `service_cluster_ip` | In-cluster ClusterIP. |
| `stage_service_cluster_ips` | Map of ClusterIPs for stage-specific services. |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `web_url` | URL for the Plane web UI — external LoadBalancer IP if available, otherwise the internal cluster URL. |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` / `database_user` | Application database name / user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `admin_password_secret` | Secret Manager secret holding the first password of `admin@example.com`. |
| `database_host` / `database_port` | DB endpoint (127.0.0.1 via the Auth Proxy) / port. |
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `initialization_jobs` / `db_import_job` | Names of the setup (`db-init`, `migrate`) and (optional) import jobs. |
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

> Risk: **Critical** (data loss / outage / security) — **High** (service
> degraded) — **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration
> through the [App_GKE](App_GKE.md) foundation engine, which validates
> values *and combinations* at plan time — a `StatefulSet` forced alongside
> a stateless setting, IAP with no authorized identities,
> `quota_memory_*` given as bare integers, an out-of-range
> `container_port`/`backup_retention_days`. Invalid configuration fails the
> **plan** with a clear, named error before any resource is created, so
> most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| RabbitMQ presence | Never remove the `mq` additional service | Critical | Plane's `start.sh` refuses to start with an empty `AMQP_URL`; the whole app crash-loops. |
| `enable_redis` | `true` | Critical | Plane's Celery cache/queue backend has no connection without a Redis URL — worker/beat and cache fail. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `SECRET_KEY` / `LIVE_SERVER_SECRET_KEY` (auto-generated) | Never change | Critical | Changing them after first boot invalidates signed sessions and live-server auth tokens. |
| `enable_file_uploads` | `true` if people attach files | Medium | Off: attachments and pictures are refused, the rest of Plane works. On: a storage key that does not expire is made; protect Secret Manager and the state. |
| RabbitMQ storage | Attach a PVC/NFS if durability matters | High | The default `mq` service uses ephemeral pod storage; a pod restart or node preemption drops queued Celery jobs. |
| `max_instance_count` | `1` (the default) | Medium | Because beat runs inside every pod, with more than one each periodic task runs once per pod. Raise it only if you accept that. |
| `enable_cloudsql_volume` | `true` | High | The Auth Proxy sidecar is required for DB connectivity on GKE; disabling it breaks `DATABASE_URL` composition. |
| `network_tags` | keep `nfsserver` | High | Removing it breaks connectivity to the NFS/Redis VM, silently reverting Redis to an unreachable host. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `quota_memory_requests` / `_limits` | binary units (`4Gi`, `8192Mi`) | Critical | Bare integers are treated as bytes and block all pod scheduling in the namespace. |
| `reserve_static_ip` | `true` | Medium | Without it, the external IP can change across redeploys, breaking DNS and `WEB_URL`/`DOMAIN_NAME`. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |

---

For the foundation behaviour referenced throughout — IAM and Workload
Identity, autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP,
Binary Authorization, VPC-SC, backups, and image mirroring — see
**[App_GKE](App_GKE.md)**. Plane-specific application configuration shared
with the Cloud Run variant (all-in-one image wiring, secrets, RabbitMQ
credentials, storage) is described in
**[Plane_Common](Plane_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Plane on GKE Autopilot](../labs/Plane_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Plane on Google Cloud Run](Plane_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [Plane Common — Shared Application Configuration](Plane_Common.md) — the configuration shared by both deployment targets.
