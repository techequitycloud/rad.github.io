---
title: "Fider on GKE Autopilot"
description: "Configuration reference for deploying Fider on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Fider on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Fider_GKE.png" alt="Fider on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Fider is an open-source, self-hosted feedback and feature-voting board — customers
post ideas, vote, and comment, and you prioritise by demand. This module deploys
Fider on **GKE Autopilot** on top of the [App_GKE](App_GKE.md) foundation, which
provisions and manages the shared Google Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services Fider uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics that are
common to every GKE application — Workload Identity, ingress, autoscaling, CI/CD,
Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the
deployment lifecycle — refer to the [App_GKE foundation guide](App_GKE.md) rather than
repeating them here.

---

## What Fider costs on RAD, and how that compares

**In a Google Cloud project you own, Fider on RAD's GKE Autopilot module costs about US$136 a month, plus US$17.50 once per deployment and no per-user licence.** For the lowest cost, the [Cloud Run module](Fider_CloudRun.md) runs the same Fider for about US$89 a month. Fider is an open-source feedback and feature-voting board where customers suggest, discuss and vote on ideas. Figures are as at 8 October 2026; sources are listed at the end of this section.

If this runs in a project RAD manages for you, it can be deleted and restored within 30 days at no extra charge instead of sitting there running — so an occasional-use deployment costs a few dollars a month, not the US$405 a month it costs to keep running there. See **Pause it for free**, below.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 175 credits (US$17.50 at the top-up price) | 157.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$136 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **135 credits a day**, about 4,050 a month (about US$405 at the top-up price; estimated from Google list prices, and including the cluster fee) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 2 vCPU / 4 GiB, running all the time | US$79 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51 |
| Cloud NAT gateway and IP address | US$5 |
| Cloud Storage for backups | US$1 |
| **Total** | **about US$136** |


GKE's free tier covers the management fee of one Autopilot or zonal cluster per billing account, so the total above assumes this is that cluster; otherwise add about US$73 a month.

### How it compares

Fider has its own official hosted plan, **Fider Pro**: Fider's own hosted Pro plan is $25/month (unlimited feedback items plus content moderation, month-to-month) — read 8 October 2026.

| Option | Per month | Who runs it |
|---|---|---|
| Fider Pro (official hosted plan) | US$25/mo | Fider |
| **RAD, GKE Autopilot, your own project** | **US$136**, plus US$17.50 once | RAD's automation, in your project |
| **RAD, GKE Autopilot, a RAD-managed project** | **about 3,150 credits (US$315)** | RAD |
| RAD, Cloud Run | about US$89; see the [Cloud Run guide](Fider_CloudRun.md) | RAD |

Fider Pro's price was read from its own pricing page on 8 October 2026 and may have changed since — check the source before relying on the figure.

- **Fider Pro is the fixed comparison; a self-managed server is the flexible one.** On your own Hetzner or DigitalOcean box (2 vCPU/4GB, about US$24/month) or a GCP Compute Engine e2-standard-2 (2 vCPU/8GB, about US$49/month) you would pay less in cash than either option, but you run the operating system, the database, backups, security patches and upgrades yourself — exactly what RAD's managed Cloud SQL, Secret Manager and monitoring do for you.
- **A cheap server is cheap until something breaks.** On RAD, backups, point-in-time recovery, password rotation through Secret Manager, and logging and monitoring come from Google Cloud by default. On your own server, or on a fixed-price hosted plan with no infrastructure control, each of those is a job someone still has to do or a limit you cannot change.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Fider runs in **a project RAD manages for you**, you have an option beyond scaling down: **delete the whole project, and restore it within 30 days for close to nothing.** This suits a deployment you only need occasionally — studying for a certification, a demo, a seasonal need — far better than running it continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then asks Google to delete the project. Google does not remove it immediately: it keeps it, recoverable, for 30 days, and because billing is already unlinked, nothing is charged while it waits. Unlike deleting one module, this does not tear down Cloud SQL, the VM or GKE Autopilot one by one — the whole project, and everything in it, simply stops.
- **Restoring is a check, not a rebuild.** Within 30 days, the project's owner can restore it. RAD asks Google to undelete the project and reattaches its billing account, then asks you to run **Update** on each deployment to confirm everything came back. Because nothing was individually destroyed, that Update finds the same resources already there — it is a check, not a rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **So a month of occasional use can cost a few dollars, not the US$405 a month of keeping it running.** Deploy Fider, use it for a session, delete the project. Restore it next time you want it, confirm with Update, and delete it again when you're done. You pay only for the module fee once and whatever hours it was actually live.
- **What this needs.** You must own the project (not a bring-your-own one RAD only manages billing for), and you restore it yourself within the 30 days — after that, Google deletes it for good. Restoring is admitted like creating a new project: your purchased credit balance must still clear the tier's floor (100 credits for the sandbox tier most study/demo use fits). Google says most services are fully working again within 36 hours of a restore.
- **One real gap: nightly backups do not survive.** Backups are written to a bucket inside the project, and that bucket keeps deleted objects for only 7 days (Cloud Storage soft delete, as the module sets it), so do not count on it once you delete the project — even though the project itself is recoverable for 30 days. If you've customised this deployment and want to keep that work, copy a backup out (to Google Drive, or a bucket outside the project) before deleting. For a default install with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

GKE keeps at least one pod running, so Fider never scales to zero on its own. The option above only applies to a RAD-managed project; **in your own project, or once the 30-day window has passed, the way to stop paying is to delete the deployment and deploy it again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included): 175 credits (US$17.50). Deleting saves money if Fider would otherwise sit unused for about 4 days or more in your own project (about US$4.55 a day), or about 2 days or more in a RAD-managed one (135 credits a day).
- **Delete everything Fider uses.** Most of the running cost is usually the database and any shared file/cache VM. They stop only when nothing else in the project uses them, so deleting this app while something else shares the project saves only this app's own compute part.
- **Keep data first.** Nightly backups go to a bucket inside the deployment and are deleted with it, so copy the latest backup out before deleting if you want to keep it.
- **Note your settings.** RAD does not recreate a deleted deployment for you; you enter the settings again when you deploy.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant gets Fider in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own. Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs the app for a client from a ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low, billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the partner hands the project over and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR, by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; RAD's own fees and daily-credit estimate from [radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanism; [Fider Pro pricing](https://fider.io/pricing). Prices change; check each source before relying on a figure.

## 1. Overview

Fider runs as a single Go web workload. The deployment wires together a focused set of
Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Single Go binary, horizontally autoscaled |
| Database | Cloud SQL for PostgreSQL 15 | Required — Fider does not support MySQL or other engines |
| Object storage | Cloud Storage | A dedicated `storage` bucket provisioned automatically |
| File storage | PostgreSQL (attachments) | Fider stores attachments in PostgreSQL; the optional NFS mount is off by default and unused |
| Secrets | Secret Manager | Auto-generated `JWT_SECRET`; the administrator's first sign-in link; database password |
| Ingress | Cloud Load Balancing | External LoadBalancer, optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** The database engine is fixed by the shared
  application layer (`database_type = POSTGRES_15`); selecting any other engine breaks
  startup.
- **`JWT_SECRET` is generated automatically** and stored in Secret Manager. It signs
  all authentication and session tokens (including emailed magic sign-in links) and
  **must never be rotated after first boot** — doing so invalidates all active
  sessions and pending sign-in links.
- **Fider is a single Go binary; its queue runs in the same process.** Posts, votes and
  comments live in PostgreSQL. The queue for mails and webhooks and small timed clean-up
  jobs run inside the pod, which is always running: a minimum of 1 replica is kept (GKE
  does not support scale-to-zero).
- **No Redis.** Fider does not need Redis (empty `VALKEY_URL`),
  so `enable_redis` defaults to `false`.
- **NFS is off by default** (`enable_nfs = false`). Fider stores attachments in
  PostgreSQL and this module never switches it to filesystem mode, so an NFS share
  would receive nothing. If you do enable it, App_GKE deploys the pod with the
  `Recreate` strategy rather than `RollingUpdate`.
- **The container listens on port 3000.** On GKE the `PORT` env is **not** auto-injected,
  so the entrypoint exports `PORT = 3000`; `container_port` and the Kubernetes probes
  must both be 3000 or the pod never becomes Ready even though the app is healthy.
- **Schema migrations run on boot.** The custom entrypoint runs `./fider migrate`
  before starting the server.
- **The administrator is created for you.** The job `fider-first-admin` creates the
  site and its administrator (`admin_email`) before the site is public. The public
  sign-up page is closed, so the first visitor cannot take the site over. The
  administrator's first sign-in link is in Secret Manager (output
  `admin_sign_in_link_secret`).
- **Email is disabled for the demo, and Fider needs it.** Placeholder SMTP values let
  the app boot, but no mail is sent. Fider has no passwords: every sign-in after the
  administrator's first one uses a link sent by mail. Configure real SMTP via
  `environment_variables` before you rely on the site.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the Fider workload

Fider pods are scheduled on Autopilot, which bills for the CPU/memory the pods actually
request. Horizontal Pod Autoscaling sizes the deployment between the minimum and
maximum replica counts.

- **Console:** Kubernetes Engine → Workloads → select the Fider workload to see pods,
  revisions, and events. Kubernetes Engine → Services & Ingress shows the external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type
(Deployment vs StatefulSet) are managed.

### B. Cloud SQL for PostgreSQL 15

Fider stores all application data (posts, votes, comments, users, settings) in a
managed Cloud SQL for PostgreSQL 15 instance. Pods reach it privately through the
**Cloud SQL Auth Proxy** sidecar on `127.0.0.1` loopback; no public IP is exposed. On
first deploy the `db-init` Job creates the application role and database; Fider then
runs its own migrations on boot.

- **Console:** SQL → select the instance for connections, backups, flags, and metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database name, user, and the Secret Manager secret holding the
password are all surfaced in the [Outputs](#5-outputs). For the connection model,
automated backups, and password rotation, see [App_GKE](App_GKE.md).

### C. Cloud Storage

A dedicated **Cloud Storage** bucket (suffix `storage`) is provisioned automatically.
The workload service account is granted access. Additional buckets can be declared via
`storage_buckets`.

- **Console:** Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/          # bucket name is in the Outputs
  ```

See [App_GKE](App_GKE.md) for CMEK options and GCS Fuse mounts.

### D. Cloud Filestore (NFS)

NFS is **off by default** (`enable_nfs = false`): Fider keeps attachments in
PostgreSQL, so the mount is unused. If you enable it, the shared NFS server VM (managed
by `Services_GCP`) must be `RUNNING` before the app deploys, and NFS-backed pods use the
`Recreate` update strategy.

- **Console:** Filestore → Instances.
- **CLI:**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl get pvc,pv -n "$NAMESPACE"
  ```

Fider does **not** use Redis — do not expect a Memorystore or Redis endpoint.

### E. Secret Manager

Two secrets are generated automatically and stored in Secret Manager: `JWT_SECRET`
(signs authentication and session tokens), delivered into the pod via the Secret Store
CSI integration, and the administrator's first sign-in link (output
`admin_sign_in_link_secret`; see
[Fider Application Behaviour](#3-fider-application-behaviour)). The database password is
managed separately by the foundation.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~fider"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

The database password secret name is in the [Outputs](#5-outputs). See
[App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### F. Networking & ingress

By default the workload is exposed through an external Cloud Load Balancing IP
(`service_type = LoadBalancer`). A custom domain with a Google-managed certificate can
be enabled, and a static IP can be reserved so the address survives redeploys. Set
`BASE_URL` (via `environment_variables`) to the external URL once the IP is known.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and static IP details.

### G. Cloud Logging & Monitoring

Pod stdout/stderr flow to Cloud Logging; GKE and Cloud SQL metrics flow to Cloud
Monitoring. Optional uptime checks and alert policies are available.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Fider Application Behaviour

- **First-deploy database setup.** The `db-init` Job runs `db-init.sh` using
  `postgres:15-alpine`. It connects through the Cloud SQL Auth Proxy and idempotently
  creates the `fider` role and database, grants privileges, reassigns ownership of the
  `public` schema to the application role, and signals the proxy sidecar to shut down
  so the Job pod completes. The job is safe to re-run.
- **Schema migrations on start.** The custom entrypoint runs `./fider migrate` before
  launching the server (the image's `CMD` is overridden to `./fider` only). Migrations
  are idempotent, so upgrading the application version applies schema changes on the
  next start without a separate migration step.
- **`JWT_SECRET` is immutable after first boot.** It is generated once and written to
  Secret Manager. Changing it invalidates all active user sessions and any pending
  emailed sign-in links. Only rotate during a planned maintenance window.
- **The administrator is created before the site is public.** There are no default
  credentials and no first-run sign-up. The job `fider-first-admin` runs during the
  deployment. On a new site it creates the site, named after `application_display_name`, and the
  administrator with the address in `admin_email`. The public sign-up page (`/signup`)
  is closed: it leads to the home page. A site that already has users is not changed.
  A site from an older version of this module on which somebody started the sign-up
  but never finished it (the site has a name but no user) is repaired: the unfinished
  sign-up is deleted and the administrator is created. Fider refuses to start while
  the site has no user, so a site is never served without an owner.
- **First sign-in.** Fider has no passwords: it signs people in with a link sent by
  mail. The administrator's first link is stored in Secret Manager; the output
  `admin_sign_in_link_secret` names the secret. Read it:
  ```bash
  gcloud secrets versions access latest --secret=<admin_sign_in_link_secret> --project "$PROJECT"
  ```
  The secret holds a path, `/signin/verify?k=…`. Open the site's address followed by
  that path.
  The site's address is the LoadBalancer external IP / URL:
  ```bash
  kubectl get svc -n "$NAMESPACE" -o wide
  ```
  The link works once (Fider accepts it again for five minutes after the first use).
  Unused, it expires after seven days.
  To make the same link valid for another seven days, run the job
  `fider-first-admin` again.

  An unchanged apply does not run a finished Job again. Run a copy of it (`NS` is the
  namespace, which has the name of the service):

  ```bash
  kubectl -n "$NS" get job "$NS-fider-first-admin" -o json \
    | jq 'del(.status, .metadata.uid, .metadata.resourceVersion, .metadata.creationTimestamp,
             .metadata.managedFields, .metadata.ownerReferences, .metadata.annotations,
             .spec.selector, .spec.template.metadata.labels)
          | .metadata.name += "-again"
          | .metadata.labels |= with_entries(select(.key | test("controller-uid|job-name") | not))' \
    | kubectl -n "$NS" create -f -
  kubectl -n "$NS" wait --for=condition=complete "job/$NS-fider-first-admin-again" --timeout=240s
  kubectl -n "$NS" delete job "$NS-fider-first-admin-again"
  ```

  The copy makes the same link valid for another seven days and changes nothing else; an
  administrator who is signed in stays signed in.
- **Every later sign-in needs a working mail server.** Fider sends each sign-in link
  by mail, and the default mail settings are placeholders. Configure SMTP (next item)
  before you rely on the site. Until then the administrator's only way in is the link
  from the job.
- **Email is off by default.** Placeholder SMTP values let Fider boot with
  `EMAIL_NOEMAIL = true`; no mail is sent. To send
  real mail, set the Fider SMTP variables via `environment_variables` and remove
  `EMAIL_NOEMAIL`.
- **Health path.** Startup and liveness probes target `/_health` — an unauthenticated
  endpoint returning `200`. The `container_port` and probe port must both be **3000**
  (the entrypoint exports `PORT = 3000`; GKE does not auto-inject it).
- **NFS-backed updates use `Recreate`** (only when `enable_nfs = true`). A rolling update would briefly run two pods
  against the same NFS volume and shared database; App_GKE therefore sets the strategy
  to `Recreate` for NFS-backed apps.
- **Inspect job execution:**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<job-name>
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings
specific to or notable for Fider are listed; every other input is inherited from
[App_GKE](App_GKE.md) with its standard behaviour and defaults.

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `fider` | Base name for resources. Do not change after first deploy. |
| `application_version` | `latest` | Fider release to run, as an exact tag of its image. `latest` means the tested release `v0.42.0`, so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. A moving tag such as `stable` follows every new release without a test and is not recommended. |
| `admin_email` | `admin@example.com` | Email address of the site's administrator. Fider has no passwords: people sign in with a link sent by mail. On a site that has no user the module creates this administrator and one first sign-in link (Secret Manager, output `admin_sign_in_link_secret`: add its value to the site's address; it works once, within seven days). Every later sign-in needs a mail server. (e.g., `you@example.com`) |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `min_instance_count` | `1` | Minimum replicas; GKE does not support scale-to-zero. |
| `max_instance_count` | `5` | Maximum replicas. |
| `container_port` | `3000` | Fider listens on 3000; probes must match. |
| `container_resources` | 2 vCPU / 4 GiB | CPU/memory limits and requests for the Fider container. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar for connections. |
| `enable_image_mirroring` | `true` | Mirror the Fider image into Artifact Registry before deployment. |

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. Wire real SMTP (`EMAIL_SMTP_*`, `EMAIL_NOREPLY`) or the external `BASE_URL` here. Do not set `DATABASE_URL`, `JWT_SECRET`, or `PORT`. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | How the Kubernetes Service is exposed. |
| `workload_type` | `null` | Resolves to `Deployment` (the module's built-in logic); Fider is stateless (state lives in PostgreSQL). |
| `session_affinity` | `ClientIP` | Sticky routing (default). |
| `container_protocol` | `http1` | Fider serves standard HTTP/1.1. |

### Group 7 — StatefulSet

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Defaults to the module's built-in logic. Fider stores state in PostgreSQL, so per-pod PVCs are not required. |

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | Leave off: Fider stores attachments in PostgreSQL and never writes to the mount. NFS-backed pods deploy with `Recreate`. |
| `nfs_mount_path` | `/opt/fider/storage` | Mount path inside the container. |

### Group 15 — Redis Cache & Queue

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | Fider is Postgres-backed; leave off unless externalising to Redis. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | Only relevant if Redis is enabled. |

### Group 16 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixed — Fider requires PostgreSQL 15+. |
| `application_database_name` | `fider` | PostgreSQL database name. Immutable after first deploy. |
| `application_database_user` | `fider` | Application database user. Immutable after first deploy. |

All other inputs follow standard [App_GKE](App_GKE.md) behaviour.

---

## 5. Outputs

These values are returned on a successful deployment and are the quickest way to locate
and explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Kubernetes Service name. |
| `namespace` | Namespace the workload runs in. |
| `service_cluster_ip` | In-cluster ClusterIP. |
| `stage_service_cluster_ips` | Map of ClusterIPs for stage-specific services. |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `service_url` | URL to reach Fider. |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` | Application database name. |
| `database_user` | Application database user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint (127.0.0.1 via the Auth Proxy) / port. |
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
| `admin_sign_in_link_secret` | Secret Manager secret with the administrator's first sign-in link: add its value to the site's address. It works once, within seven days of the job `fider-first-admin`. |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_GKE](App_GKE.md) foundation engine, which validates values *and combinations* at plan time — a read replica without its primary, IAP with no authorized identities, a `gen1` runtime with NFS/GCS mounts, a `database_type` that does not match an enabled extension, an out-of-range `redis_port`/`backup_retention_days`. Invalid configuration fails the **plan** with a clear, named error before any resource is created, so most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `JWT_SECRET` (auto-generated) | Never rotate after first boot | Critical | Rotating it invalidates all active sessions and pending emailed sign-in links. |
| `application_database_name` / `application_database_user` | Set once | Critical | Immutable after first deploy; renaming recreates the DB/role and destroys all data. |
| `database_type` | `POSTGRES_15` | Critical | Any non-PostgreSQL engine breaks startup — Fider is Postgres-only. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid backup source fails the import job. |
| `container_port` | `3000` | High | GKE does not auto-inject `PORT`; a mismatched port makes probes hit a dead port and the pod never becomes Ready. |
| `enable_cloudsql_volume` | `true` | High | The Auth Proxy sidecar is required for PostgreSQL connectivity on GKE. |
| `application_version` | `latest` (`v0.42.0`) or an exact tag | High | Fider release to run, as an exact tag of its image. `latest` means the tested release `v0.42.0`, so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. A moving tag such as `stable` follows every new release without a test and is not recommended. |
| `min_instance_count` | `1` | High | GKE requires min ≥ 1; the validation guard rejects invalid values. |
| `enable_nfs` | `false` (default) | Medium | Fider does not use the mount. If enabled, the shared NFS VM must be `RUNNING` before deploy, and NFS-backed pods use `Recreate`, so a rollout briefly takes the pod down. |
| `quota_memory_requests` / `_limits` | binary units (`4Gi`, `8192Mi`) | Critical | Bare integers are bytes and block all pod scheduling in the namespace. |
| SMTP (`EMAIL_SMTP_*`) | Configure for real mail | High | Left as placeholders, no email is sent. Fider signs people in with a link sent by mail, so nobody can sign in except the administrator with the first sign-in link. |
| `admin_email` | Your own address | High | The administrator is created with this address on a site that has no user. With the default `admin@example.com`, sign-in links sent by mail later go to an address you do not read. |
| `enable_iap` | only when public access not needed | High | IAP blocks all unauthenticated requests, including anonymous browsing of the board. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC-SC, backups, and image mirroring — see **[App_GKE](App_GKE.md)**. Fider-specific
application configuration shared with the Cloud Run variant is described in
**[Fider_Common](Fider_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Fider on GKE Autopilot](../labs/Fider_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Fider on Google Cloud Run](Fider_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [Fider Common — Shared Application Configuration](Fider_Common.md) — the configuration shared by both deployment targets.
