---
title: "Medusa on GKE Autopilot"
description: "Configuration reference for deploying Medusa on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Medusa_GKE.md @ 2ea88681 sha256:aa203b0ca920 -->

# Medusa on GKE Autopilot {#medusa-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Medusa_GKE.png" alt="Medusa on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

## 1. Introduction {#1-introduction}

**The single most important thing to know about this module: Medusa has no
official Docker image, so `Medusa_GKE` builds one from source on every
deploy.** Every other application module in this catalogue wraps a prebuilt
upstream image; this one instead has Cloud Build clone the
`medusajs/dtc-starter` monorepo template (only `apps/backend` — the Medusa
server plus its built-in Admin UI, same process and port — is built; the
separate Next.js `apps/storefront` is explicitly out of scope) and run `medusa
build` inside a multi-stage Dockerfile. Expect a real `git clone` + `pnpm
install` + `medusa build` on every image build — budget roughly 10 minutes for
the build step alone, separate from Cloud SQL provisioning and Kubernetes Job
execution time.

Medusa itself is an open-source, headless e-commerce platform — an API-first
alternative to Shopify Plus/Saleor with full programmatic control over
products, carts, orders, customers, and payments, plus a built-in Admin UI
served by the same server process. This module deploys Medusa on **GKE
Autopilot** on top of the [App_GKE](App_GKE.md) foundation, which provisions
and manages the shared Google Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services Medusa uses and how to explore and
operate them from the Google Cloud Console and the command line. For the
mechanics that are common to every GKE application — Workload Identity,
ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC
Service Controls, backups, and the deployment lifecycle — refer to the
[App_GKE foundation guide](App_GKE.md) rather than repeating them here.

---

## What Medusa costs on RAD, and how that compares {#what-medusa-costs-on-rad-and-how-that-compares}

**Running Medusa in your own GCP project costs about $106.53/month in Google Cloud charges; RAD's module fee is a one-time 175 credits (or 157.5 credits in a RAD-managed project), covering setup and support -- not the ongoing cloud bill, which Google bills you directly in your own project or RAD meters hourly in credits in a RAD-managed one.**
If a lower running cost matters more than the deployment target, see the Cloud Run guide for the lower-cost option; otherwise, if you deploy into a RAD-managed project you can pause the whole thing for free when you are not using it -- see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below.

### What you pay on RAD {#what-you-pay-on-rad}

| | Your own project | RAD-managed project |
|---|---|---|
| Module fee | 175 credits, once | 157.5 credits, once (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | ~$106.53/month, billed to your own billing account at Google's list price | ~122 credits/day, metered hourly by RAD at list price plus margin |

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| GKE Autopilot pod, 1x vCPU / 1 GiB | $36.08 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | $51.02 |
| NFS/cache file server (small VM) | $13.43 |
| Cloud NAT and networking | $5.00 |
| Cloud Storage (add-ons, backups) | $1.00 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~$73 |
| **Total** | **$106.53** |

### How it compares {#how-it-compares}

- Medusa's own official managed cloud (Medusa Cloud) starts at **$29/month** for its entry Develop plan, rising to $99/month (Launch, adds autoscaling and backups) and $299/month (Scale) (source: https://medusajs.com/pricing/), run by the project itself with no infrastructure to operate -- the comparison that matters here is less the sticker price and more whether you want the vendor's own cloud or your own GCP project with RAD managing it.
- Running it yourself on a bare VPS sized to this workload (a smaller box is enough -- Hetzner CX11-class or a DigitalOcean 1 vCPU/1-2GB Droplet runs **$6-12/month** -- but it still needs someone to patch it, back it up and watch it, which RAD's managed Cloud SQL, Secret Manager and monitoring cover for you) is the cheaper-again option in cash terms, since this module's own footprint is small -- but you are back to patching and backing it up yourself.
- Either way, this is a production storefront backend, so the running cost above is what actually drives the bill, not the module fee -- and that running cost is the one you can pause (see below).

### Pause it for free: delete a RAD-managed project, restore it when you need it {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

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
bucket outside the project) before deleting. The bucket that holds uploaded product pictures
(`gcs-<service-name>-storage`) is in the project too and keeps deleted objects for only 7 days as
well, so copy the pictures out too. For a default install with nothing irreplaceable in it, this
does not matter.

### Pay only while you use it, the other way: delete and redeploy {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

In your own project (or once you are past the 30-day restore window above), the alternative is
to delete Medusa outright and redeploy it later. A redeploy costs the module fee again (builds are included) -- 175 credits.

Deleting saves money only once Medusa would otherwise sit unused long enough to clear that
redeploy cost against its own daily running cost -- against the own-project total above, that
works out to about 5 days or more. Most of the running cost here is usually the database and the shared file/cache VM; they stop only when nothing else in the project uses them, so deleting this app while something else shares the project saves only this app's own compute part.

**Keep data first:** nightly backups go to a bucket inside the deployment and are deleted with
it, so copy the latest backup out before deleting if you want to keep it. Uploaded product
pictures are in the bucket `gcs-<service-name>-storage`, which is deleted with the deployment
as well; copy them out too.

### Lab sessions and Managed Environments {#lab-sessions-and-managed-environments}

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

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; radmodules.dev/pricing for RAD's own fees and daily-credit estimates; https://cloud.google.com/resource-manager/docs/delete-restore-projects for the pause/restore mechanics; https://medusajs.com/pricing/ for the named competitor's price.

## 2. Overview {#2-overview}

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Node.js pods (built from source), 1 vCPU / 1 GiB by default, horizontally autoscaled |
| Database | Cloud SQL for PostgreSQL 15 | Required — Medusa does not support MySQL or other engines |
| Cache & background workflows | Redis (**required**) | Sessions. In this build events, workflows and scheduled jobs stay in the memory of the container, also with Redis |
| Object storage | Cloud Storage | A bucket is always created and mounted at `/server/static`, where Medusa keeps uploaded product pictures. `enable_gcs_storage = true` only sets the `S3_*` variables and creates an HMAC key; the built image does not use them, so it does not switch Medusa to S3 |
| Secrets | Secret Manager | Auto-generated `JWT_SECRET`, `COOKIE_SECRET`, admin password; database password |
| Ingress | Cloud Load Balancing | `service_type = LoadBalancer` by default |
| Build | Cloud Build | Clones `medusajs/dtc-starter`, runs `medusa build` — no prebuilt image exists to pull instead |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** The database engine is fixed by the shared
  application layer; selecting any other engine breaks startup.
- **Redis is required, not optional, in production.** `enable_redis = true` by
  default. Medusa logs `"redisUrl not found. A fake redis instance will be
  used."` and boots anyway if Redis is unreachable — that is a dev/test
  fallback, not a supported production mode.
- **`container_port = 9000`** — Medusa's documented default port, serving both
  the REST API and the Admin UI.
- **`container_image_source = "custom"` cannot be changed to `"prebuilt"`
  meaningfully** — there is no prebuilt Medusa image to deploy instead.
- **Build time is real and separate from deploy time.** The Cloud Build step
  is allotted up to 30 minutes (`timeout: 1800s` in the reference
  `cloudbuild.yaml`) though a typical build — clone, `pnpm install`, `medusa
  build` — completes in roughly 10 minutes. This is on top of normal Cloud SQL
  provisioning (20–35 minutes on a first deploy) and the four init-job
  (Kubernetes Job) executions that follow.
- **A four-stage initialization chain runs before the workload is considered
  ready**: `db-init` → `medusa-migrate` → `medusa-verify` →
  `medusa-admin-create`, each depending on the previous.
- **`MEDUSA_WORKER_MODE = "shared"`** — a single pod handles both API requests
  and Medusa's background jobs/subscribers/workflows, since Medusa's
  officially-recommended split server/worker topology doesn't map onto a
  single GKE workload.
- **Uploaded files are kept in a bucket.** The bucket
  `gcs-<service-name>-storage` is always created and mounted at
  `/server/static`, so product pictures and other uploaded files survive
  a pod restart. Your own `gcs_volumes` are added to this mount.
  `enable_gcs_storage = false` by default; `true` only sets variables and
  creates a key, and does not switch Medusa to S3 (see section E).
- **`application_version` does not pin what gets built.** The Dockerfile has
  no `ARG` consuming it — only `MEDUSA_STARTER_REF` (a fixed commit in
  `Medusa_Common`) controls which `dtc-starter` branch is cloned.

---

## 3. Google Cloud Services & How to Explore Them {#3-google-cloud-services--how-to-explore-them}

All commands assume you have run `gcloud container clusters get-credentials
<cluster> --region <region> --project <project>` and that `PROJECT`,
`REGION`, and `NAMESPACE` are set. The namespace and other identifiers are
reported in the deployment [Outputs](#6-outputs).

### A. GKE Autopilot — the Medusa workload {#a-gke-autopilot--the-medusa-workload}

```bash
kubectl get pods,svc -n "$NAMESPACE"
kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type
(Deployment vs StatefulSet) are managed.

### B. Cloud Build — the from-source image build {#b-cloud-build--the-from-source-image-build}

Every deploy (and every rebuild triggered by an edit to the Application
module's build config) runs a real build: `git clone --depth 1 --branch main
https://github.com/medusajs/dtc-starter.git`, `pnpm install`, `pnpm build`
inside `apps/backend`, then a second `pnpm install --prod` outside the pnpm
workspace before the runtime image is assembled.

```bash
gcloud builds list --project "$PROJECT" --limit 5
gcloud builds log <build-id> --project "$PROJECT"
```

### C. Cloud SQL for PostgreSQL 15 {#c-cloud-sql-for-postgresql-15}

Medusa stores all application data (products, orders, customers, carts,
inventory) in a managed Cloud SQL for PostgreSQL 15 instance. Pods reach it
privately through the **Cloud SQL Auth Proxy** sidecar over a Unix socket by
default.

```bash
gcloud sql instances list --project "$PROJECT"
gcloud sql instances describe <instance-name> --project "$PROJECT"
# To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
# the database has no public address, so "gcloud sql connect" cannot reach it.
```

The instance name, database, user, and password secret are in the
[Outputs](#6-outputs). See [App_GKE](App_GKE.md) for the connection model,
backups, and password rotation.

### D. Redis {#d-redis}

Redis is **enabled by default**. When `redis_host` is left empty, the platform
NFS VM's IP is used as the Redis host fallback (requires `enable_nfs = true`
or a discovered `Services_GCP`-managed NFS server); otherwise set `redis_host`
explicitly.

```bash
# From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
redis-cli -h <redis-host> ping
# Confirm the resolved REDIS_URL constructed by entrypoint.sh at boot:
kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -i redis
```

### E. Cloud Storage {#e-cloud-storage}

The bucket `gcs-<service-name>-storage` is always created (with the default
`create_cloud_storage = true`) and mounted at `/server/static` through
the Cloud Storage FUSE CSI driver. Medusa writes product pictures and other uploaded
files to that folder, so they survive a pod restart. Each uploaded picture gets
the site's own address (`<site-address>/static/<file>`); before, Medusa gave it
`http://localhost:9000/static/...`, which no visitor can open.

Your own `gcs_volumes` are added to this mount; one extra volume does not
remove it. The default mount is left out only when something else already
sits at `/server/static`: a `gcs_volumes` entry of yours with that
`mount_path`, or the shared disk (`enable_nfs` with
`nfs_mount_path` at that path), or a persistent disk (`stateful_pvc_enabled` with
`stateful_pvc_mount_path` at that path). Uploaded files then live on that
mount instead. This rule was checked in a plan, not on a running site.

With `create_cloud_storage = false` the module creates no bucket but still
mounts one. Create a bucket named `gcs-<service-name>-storage` first, or the
site does not start (from the code, not tested).

Tested on a real site on 25 December 2026, with the default mount: an uploaded
picture had the site's address and was still there, identical, after a
restart and after a second apply.

`enable_gcs_storage = true` does not switch Medusa to S3. It only sets
`STORAGE_PROVIDER = "s3"` and the `S3_*` variables and creates a dedicated
service account with an HMAC key. The built image does not use them (read in
the code and the pinned starter, not tested). Uploaded files go to
`/server/static` either way. Leave it `false`.

**Before you update an existing site:** until this change uploaded files were
kept inside the container. The update replaces the container, and files
uploaded before the update are lost. Nothing copies them into the bucket.
Download them first and upload them again after the update.

**Known limits:**

- Private files (order and customer exports) are not written to
  `/server/static` or to the bucket. They stay inside the container and are
  temporary.
- **A product list that you upload for an import is stored like a picture**, so
  anybody who has its address can read it. The address holds the time of the
  upload in milliseconds, and nobody can list the files. Leave out of the list
  what a visitor of the shop must not see, or delete the file from the bucket
  after the import.
- An export cannot be downloaded from the admin pages at the moment.

```bash
gcloud storage buckets list --project "$PROJECT"
gcloud storage ls gs://gcs-<service-name>-storage/
```

### F. Secret Manager {#f-secret-manager}

`JWT_SECRET`, `COOKIE_SECRET`, and the bootstrapped admin password are
generated automatically. The database password is managed separately by the
foundation.

```bash
gcloud secrets list --project "$PROJECT" --filter="name~medusa"
gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
```

### G. Networking & ingress {#g-networking--ingress}

```bash
kubectl get svc -n "$NAMESPACE"
gcloud compute addresses list --project "$PROJECT"
```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and static IP
details.

### H. Cloud Logging & Monitoring {#h-cloud-logging--monitoring}

```bash
gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
  --project "$PROJECT" --limit 50
```

---

## 4. Medusa Application Behaviour {#4-medusa-application-behaviour}

### The four-stage initialization chain {#the-four-stage-initialization-chain}

1. **`db-init`** (`postgres:15-alpine`) — waits for the database, creates the
   application role and database, grants privileges on `public`, and
   best-effort installs the `uuid-ossp`/`postgis` extensions.
2. **`medusa-migrate`** — runs `npx medusa db:migrate` on the built image (2
   vCPU / 2Gi, up to 30 minutes, 3 retries).
3. **`medusa-verify`** — a guard job that connects after `medusa-migrate` and
   **fails the apply** if the `public` schema has zero tables. This exists
   because `App_GKE`'s `execute_on_apply` setting only gates whether Terraform
   *waits* for a job, not whether the underlying Kubernetes pod is scheduled
   before the main workload boots — and an init-job failure does not fail the
   apply by default. Without `medusa-verify`, a raced or failed migration
   could silently ship a healthy-looking pod pointed at an **empty**
   database. Live-verified: logged `"public schema has 146 table(s)"` on a
   successful deploy.
4. **`medusa-admin-create`** — runs `npx medusa user -e <email> -p <password>`
   to create the first admin login, using `admin_email` (default
   `admin@example.com`) and the auto-generated admin-password secret.
   Live-verified: logged `"User created successfully."`.

> A site that was first installed before release 13.8 keeps the administrator it was made with. Unless you had
> entered another address, that is `admin@techequity.cloud`.

```bash
kubectl get jobs -n "$NAMESPACE"
kubectl logs -n "$NAMESPACE" job/<job-name>
```

### Health endpoint {#health-endpoint}

`/health` is unauthenticated and used by both the startup probe (120-second
initial delay, 40 × 15-second retries — roughly 12 minutes total) and the
liveness probe (30-second initial delay, 3 retries). Live-verified: `curl
/health` returns `OK` with HTTP 200.

```bash
kubectl get pods -n "$NAMESPACE" -o wide
curl -s -o /dev/null -w "%{http_code}\n" "http://<external-ip>/health"
```

### `MEDUSA_WORKER_MODE = "shared"` {#medusa_worker_mode--shared}

A single pod runs both the API server and Medusa's background
jobs/subscribers/workflows — Medusa's officially-recommended split
server/worker topology doesn't map onto a single GKE workload, so this module
always runs shared mode. Practically: every running replica is doing both
request handling *and* whatever background work Medusa's workflow engine
schedules. In this build that work is only in the memory of the container: an update
or a restart loses what is running or waiting. Unlike Cloud Run, GKE has no request-based CPU throttling concept —
each pod's CPU limit is available continuously.

### Retrieving the first-run admin credentials {#retrieving-the-first-run-admin-credentials}

```bash
ADMIN_SECRET=$(gcloud secrets list --project "$PROJECT" --filter="name~medusa-admin-password" --format="value(name)")
gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project "$PROJECT"
```

The admin email is whatever `admin_email` was set to at deploy time (default
`admin@example.com`).

### Accessing the built-in Admin UI {#accessing-the-built-in-admin-ui}

Medusa serves its Admin UI from the same process and port as the API — open
`http://<external-ip>/app` in a browser and sign in with the email/password
retrieved above.

---

## 5. Configuration Variables {#5-configuration-variables}

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Medusa are listed; every other input is
inherited from [App_GKE](App_GKE.md) with its standard behaviour and
defaults.

### Group 3 — Application Identity {#group-3--application-identity}

| Variable | Default | Description |
|---|---|---|
| `application_name` | `medusa` | Base name for resources. Do not change after first deploy. |
| `admin_email` | `admin@example.com` | Email for the first admin user created by `medusa-admin-create`. |
| `application_version` | `latest` | Deployment-tracking tag only. **Does not select what's built** — the Dockerfile has no `ARG` consuming it; only `MEDUSA_STARTER_REF` (a fixed commit) determines the cloned code. |

### Group 4 — Runtime & Scaling {#group-4--runtime--scaling}

| Variable | Default | Description |
|---|---|---|
| `container_resources` | `{ cpu_limit = "1000m", memory_limit = "1Gi" }` | Per-pod resource limits — lower memory default than the CloudRun variant's 2Gi; raise it under combined API + background-workflow load. |
| `min_instance_count` / `max_instance_count` | `1` / `3` | Replica bounds. |
| `container_port` | `9000` | Medusa's documented default port. |
| `container_image_source` | `custom` | Always builds from source — there is no `"prebuilt"` Medusa image. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar. |

### Group 6 — GKE Backend Configuration {#group-6--gke-backend-configuration}

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Exposes the Admin UI and API externally by default. |
| `workload_type` | `null` (resolves to `Deployment`) | `StatefulSet` auto-selected only if `stateful_pvc_enabled = true`. |

### Group 15 — Database {#group-15--database}

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixed by `Medusa_Common`; MySQL is not supported. |
| `application_database_name` / `application_database_user` | `medusa` / `medusa` | Database name / application user. |

### Group 11 — Storage & Filesystem {#group-11--storage--filesystem}

| Variable | Default | Description |
|---|---|---|
| `gcs_volumes` | `[]` | Extra bucket mounts. They are added to the default mount of the storage bucket at `/server/static`. An entry with that `mount_path` takes its place. |
| `enable_gcs_storage` | `false` | Only sets `STORAGE_PROVIDER = "s3"` and the `S3_*` variables and creates an HMAC key. The built image does not use them, so this does not switch Medusa to S3 (read in the code, not tested). The bucket is created and mounted at `/server/static` whether this is `true` or `false`. |

### Group 21 — Redis & Cloud Armor {#group-21--redis--cloud-armor}

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `true` | Required in production. |
| `redis_host` | `""` | Empty uses the platform NFS VM IP as a fallback (requires `enable_nfs = true`); otherwise set explicitly. |
| `redis_port` / `redis_auth` | `"6379"` / `""` | Redis port / auth password (sensitive). |

### Group 14 — Observability & Health {#group-14--observability--health}

| Variable | Default | Description |
|---|---|---|
| `startup_probe_config` | HTTP `/health`, 120s delay, 40-failure threshold | ~12-minute total window. |
| `health_check_config` | HTTP `/health`, 30s delay, 3-failure threshold | |

For every other group (CI/CD, backup, IAM, VPC-SC, load balancer/CDN, resource
quota, stateful workload, etc.), see [App_GKE](App_GKE.md) — Medusa inherits
the Foundation's standard behaviour with no application-specific override.

---

## 6. Outputs {#6-outputs}

| Output | Description |
|---|---|
| `service_name` | Kubernetes Service name. |
| `namespace` | Namespace the workload runs in. |
| `service_external_ip` / `service_url` | External LoadBalancer IP / URL to reach Medusa. |
| `database_instance_name` / `database_name` / `database_user` | Cloud SQL identifiers. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint (127.0.0.1 via the Auth Proxy) / port. |
| `storage_buckets` | Created Cloud Storage buckets — always includes the `storage` bucket for uploaded files. |
| `container_image` / `container_registry` | The Cloud-Build-produced Medusa image and its Artifact Registry repo. |
| `initialization_jobs` | Names of the four created init jobs. |
| `kubernetes_ready` | Whether the cluster/workload is ready. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `cicd_configuration` / `artifact_registry_repository` | CI/CD status and details. |
| `vpc_sc_enabled` / `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Security posture flags. |
| `admin_password_secret` | Secret Manager secret with the generated first password of the administrator (sign in with admin_email, default admin@example.com). |

---

## 7. Configuration Pitfalls & Sensible Defaults {#7-configuration-pitfalls--sensible-defaults}

> Risk: **Critique** (data loss / outage / security) — **Élevé** (service
> degraded) — **Moyen** (cost or partial degradation) — **Faible** (minor).

> **Inherited plan-time validation.** This module passes its configuration
> through the [App_GKE](App_GKE.md) foundation engine, which validates values
> and combinations at plan time. Invalid configuration fails the **plan** with
> a clear, named error before any resource is created — see also the
> module-level Validation Guards section of `modules/Medusa_GKE/README.md`.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| From-source build (`container_image_source = "custom"`) | No action needed — it's the only valid mode | Élevé | Any change to the Dockerfile, `entrypoint.sh`, or build args in `Medusa_Common` requires a real Cloud Build rebuild (~10 minutes for the build step alone) before it takes effect. Force a rebuild with `tofu taint 'module.medusa_app.module.app_build.null_resource.build_and_push_application_image[0]'` if the content-hash trigger misses an edit. |
| `enable_redis` | `true` | Critique | Medusa logs `"redisUrl not found. A fake redis instance will be used."` and boots anyway — this graceful-looking log message is a dev/test fallback, not a supported production mode. Without Redis everybody is signed out at every restart; disabling it in a long-running production deployment is unsupported. |
| `medusa-verify` init job | Leave in the default chain | Critique | This job exists specifically because an init-job failure does **not** fail the module apply, and `execute_on_apply` on GKE only gates *waiting*, not scheduling order against the main workload's boot. Removing `medusa-verify` (with a job of your own named `medusa-verify`) reopens the exact silent-empty-database risk it was added to close. |
| pnpm workspace-isolation (lesson for extending this Dockerfile pattern) | N/A — informational | Élevé | If you clone this from-source pattern for another pnpm/npm-workspace-based application, remember that build output produced *inside* a cloned monorepo is still nested under that monorepo's `pnpm-workspace.yaml`. Running `pnpm install --prod` directly on that output silently reinstalls it as part of the outer workspace and can write **zero** `node_modules` — confirmed here as `sh: medusa: not found` at runtime. Always copy standalone build output to a directory with no ancestor `pnpm-workspace.yaml` before installing its production dependencies. |
| `admin_email` / bootstrapped admin password | Retrieve from Secret Manager after deploy | Élevé | There is no pre-seeded admin credential visible anywhere except Secret Manager (`admin_password_secret_id` output) — losing track of it means recovering access via `npx medusa user` manually against the running database. |
| `container_resources.memory_limit` | `1Gi` default | Moyen | Lower than the CloudRun variant's 2Gi default despite running the same shared-worker-mode process; raise it if pods show memory pressure under combined API + background-workflow load. |
| `application_version` | Understand it's metadata-only | Faible | Changing it does not pin or change what code is built; only `MEDUSA_STARTER_REF` (a fixed commit) controls the cloned `dtc-starter` branch. A fully reproducible pinned build requires overriding `container_build_config.build_args`. |

---

For the foundation behaviour referenced throughout — IAM and Workload
Identity, autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP,
Binary Authorization, VPC-SC, backups, and image mirroring — see
**[App_GKE](App_GKE.md)**. Medusa-specific application configuration shared
with the Cloud Run variant is described in **[Medusa_Common](Medusa_Common.md)**.

<!-- related-guides -->

## Guides associés {#related-guides}

- [Lab pratique : Medusa sur GKE Autopilot](../labs/Medusa_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Medusa sur Google Cloud Run](Medusa_CloudRun.md) — la même application sur Cloud Run, pour lorsque vous avez besoin de l'autre cible de déploiement.
- [Medusa Common — Configuration applicative partagée](Medusa_Common.md) — la configuration partagée par les deux cibles de déploiement.
