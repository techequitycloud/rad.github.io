---
title: "Docuseal on GKE Autopilot"
description: "Configuration reference for deploying Docuseal on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Docuseal_GKE.md @ 2ea88681 sha256:96cc015d69f9 -->

# Docuseal on GKE Autopilot {#docuseal-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Docuseal_GKE.png" alt="Docuseal on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

DocuSeal is an open-source document-signing platform — a self-hosted DocuSign
alternative for creating, filling, and signing PDF documents with a visual form
builder, reusable templates, and audit trails. This module deploys DocuSeal on
**GKE Autopilot** on top of the [App_GKE](App_GKE.md) foundation, which provisions
and manages the shared Google Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services DocuSeal uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics that are
common to every GKE application — Workload Identity, ingress, autoscaling, CI/CD,
Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the
deployment lifecycle — refer to the [App_GKE foundation guide](App_GKE.md) rather than
repeating them here.

---

## What Docuseal costs on RAD, and how that compares {#what-docuseal-costs-on-rad-and-how-that-compares}

**Docuseal on RAD's GKE Autopilot module costs about US$149.81 a month with no per-user licence.** This compares against US$20 a user a month for Docuseal's own hosted Pro plan. A self-managed server is cheaper in cash, but then you run the database, backups, security patches and upgrades yourself. Unusually for this catalogue, this GKE module is actually the lower-cost option for Docuseal — the [Cloud Run guide](Docuseal_CloudRun.md) defaults to keeping compute allocated continuously rather than scaling to zero, which currently costs a little more (about US$180.87 a month); see that guide only if you specifically need Cloud Run. Figures are as at 8 October 2026; sources are listed at the end of this section.

If you only need it occasionally — studying, a demo, a seasonal business — a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that US$149.81 becomes a few dollars a month instead. See **Pause it for free**, below.

### What you pay on RAD {#what-you-pay-on-rad}

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 175 credits (US$17.50 at the top-up price) | 157.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$149.81 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **141 credits a day**, about 4,230 a month (about US$423 at the top-up price; estimated from Google list prices, and including the cluster fee) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 2x vCPU / 4 GiB | US$79.35 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| NFS/cache file server (small VM) | US$13.43 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **about US$149.81** |

### How it compares {#how-it-compares}

| Option | Per month | Who runs it |
|---|---|---|
| Docuseal, Pro plan (per user) | US$20 a month | Docuseal |
| **RAD, GKE Autopilot, your own project** | **About US$149.81** | RAD's automation, in your project |
| **RAD, GKE Autopilot, a RAD-managed project** | **About US$333** | RAD |

- Docuseal's Pro plan is priced per signer; at even five users (US$100/month) it costs more than RAD's own-project running cost, and RAD's cost does not move when you add another signer.
- Docuseal's own Basic plan is free but capped at 10 signature-request emails a month; RAD's module runs the same open-source software with no such cap.

### Pause it for free: delete a RAD-managed project, restore it when you need it {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

If Docuseal runs in **a project RAD manages for you**, you have a second option that goes well
beyond scaling to zero: **delete the whole project, and restore it within 30 days for close to
nothing.** This suits Docuseal you only need occasionally — studying, a demo, a seasonal
business — far better than running it continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then asks Google
  to delete the project. Google does not remove the project immediately: it keeps it, recoverable,
  for 30 days. Because billing is already unlinked, nothing is charged while it waits. Unlike
  deleting one module, this does not tear down Cloud SQL, the NFS VM or the GKE pod one by one — the whole project,
  and everything in it, simply stops.
- **Restoring is a check, not a rebuild.** Within 30 days, the project's owner
  can restore it. RAD asks Google to undelete the project and reattaches its billing account,
  then asks you to run **Update** (Mettre à jour) on each deployment to confirm everything came back. Because
  nothing was individually destroyed, that Update finds the same resources already there — it
  is a check, not a rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **So a month of occasional use can cost a few dollars, not the US$423 a month of keeping it running.** Deploy Docuseal, use it
  for a while, delete the project. Restore it next time you want it, confirm with Update, and
  delete it again when you're done. You pay only for the module fee once and
  whatever hours Docuseal was actually live.
- **What this needs.** You must own the project (not a bring-your-own one RAD only manages
  billing for), and you restore it yourself within the 30 days — after that, Google deletes it
  for good. Restoring is admitted like creating a new project: your purchased credit balance
  must still clear the tier's floor (100 credits for the sandbox tier most study and demo use
  fits). Google says most services are fully working again within 36 hours of a restore.
- **One real gap: nightly backups do not survive.** Backups are written to a bucket inside the
  project, and that bucket keeps deleted objects for only 7 days (Cloud Storage soft delete, as the
  module sets it), so do not count on it once you delete the project — even though the project
  itself is recoverable for 30 days. If you have customised the data and want to keep it, copy a
  backup out (to Google Drive, or a bucket outside the project) before you delete, the same as the
  redeploy workflow below. For a default installation with nothing irreplaceable in it, this does
  not matter.


### Pay only while you use it, the other way: delete and redeploy {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

GKE keeps at least one pod running, so it never scales to zero on its own. The option above
only applies to a RAD-managed project; **in your own project, or once the 30-day window has
passed, the way to stop paying is to delete the deployment and deploy it again when you need
it.**

- **What a redeploy costs.** The module fee again (builds are included): 175 credits (US$17.50), and about an hour, because RAD recreates the project and shared services before Docuseal. Deleting saves money once Docuseal would otherwise sit unused
  for about **4 days or more** in your own project (about US$4.99 a day), or about
  **2 days or more** in a RAD-managed one (141 credits a day).
- **Delete everything Docuseal uses.** Most of the running cost is the database and the NFS/cache VM. They stop only when nothing else in the project uses them, so deleting it while something else shares the project saves only Docuseal's own compute part.
- **Keep your data first.** The nightly database backups are written to a bucket inside the deployment, and that bucket is deleted with it. Before deleting, copy the latest backup to Google Drive, or to a bucket you keep.
- **Note your settings.** RAD does not recreate a deleted deployment for you; you enter the
  settings again when you deploy.

### Lab sessions and Managed Environments {#lab-sessions-and-managed-environments}

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant gets
  Docuseal in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the
  trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own.
  Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs Docuseal for a client from a
  ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low,
  billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the
  partner hands the project over and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR,
by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API;
RAD's own fees and daily-credit estimates from [radmodules.dev/pricing](https://radmodules.dev/pricing);
[Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects)
for the pause/restore mechanics and window. [DocuSeal pricing](https://www.docuseal.com/pricing) for the Pro plan figure;


## 1. Overview {#1-overview}

DocuSeal runs as a single Ruby on Rails (Puma) web workload. The deployment wires
together a focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Rails/Puma pods on port 3000, 2 vCPU / 4 GiB by default |
| Database | Cloud SQL for PostgreSQL 15 | Required — DocuSeal does not support MySQL or other engines |
| Persistent documents | Filestore / NFS **or** block PVC | Uploaded documents live at `/data/docuseal` |
| Object storage | Cloud Storage | One bucket provisioned automatically (not the default document store) |
| Secrets | Secret Manager | Auto-generated `SECRET_KEY_BASE`; database password |
| Ingress | Cloud Load Balancing | External LoadBalancer, optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** The database engine is fixed by the shared
  application layer; selecting any other engine breaks startup.
- **`container_port = 3000` and the probes must match it.** On GKE the `PORT` env is
  **not** injected (unlike Cloud Run), so Puma uses its config default of 3000. If
  `container_port` or the probes point anywhere else, they hit a dead port and the pod
  never becomes Ready even though the app is healthy.
- **The Auth Proxy sidecar is used on GKE.** `enable_cloudsql_volume = true` runs the
  Cloud SQL Auth Proxy sidecar, so DocuSeal reaches PostgreSQL over `127.0.0.1` (plain
  TCP, TLS terminated by the proxy) — the entrypoint takes the loopback branch.
- **`SECRET_KEY_BASE` is generated automatically** and stored in Secret Manager. It
  must never be rotated after first boot — doing so invalidates all signed session
  cookies, logging every user out.
- **Uploaded documents need a persistent volume.** By default `enable_nfs = true`
  mounts the shared NFS volume at `/data/docuseal`; alternatively set
  `stateful_pvc_enabled = true` (auto-selects a StatefulSet) with
  `stateful_pvc_mount_path = /data/docuseal` for a per-pod block PVC.
- **Minimum 1 replica** (GKE does not support scale-to-zero); `session_affinity`
  defaults to `ClientIP` and a static IP is reserved so the LoadBalancer address
  survives redeploys.
- **No Redis.** DocuSeal does not need an external Redis (`enable_redis = false`).
- **Migrations run on boot.** DocuSeal applies its own ActiveRecord migrations on every
  start; the only init job creates the PostgreSQL role and database.

---

## 2. Google Cloud Services & How to Explore Them {#2-google-cloud-services--how-to-explore-them}

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the DocuSeal workload {#a-gke-autopilot--the-docuseal-workload}

DocuSeal pods are scheduled on Autopilot, which bills for the CPU/memory the pods
request. Horizontal Pod Autoscaling sizes the deployment between the minimum and
maximum replica counts. When a block PVC is enabled, the workload becomes a
StatefulSet.

- **Console:** Kubernetes Engine → Workloads → select the DocuSeal workload for pods,
  revisions, and events. Kubernetes Engine → Services & Ingress shows the external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"           # current vs target utilisation
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type
(Deployment vs StatefulSet) are managed.

### B. Cloud SQL for PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

DocuSeal stores all application data (templates, submissions, submitters, users, audit
trail) in a managed Cloud SQL for PostgreSQL 15 instance. Pods reach it privately
through the **Cloud SQL Auth Proxy** sidecar over `127.0.0.1`; no public IP is exposed.
On first deploy an initialization Job creates the application database and role.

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

### C. Persistent documents — NFS or block PVC {#c-persistent-documents--nfs-or-block-pvc}

DocuSeal writes uploaded documents and attachments to `/data/docuseal`. By default
this is backed by the shared **NFS** volume (`enable_nfs = true`); alternatively a
per-pod **block PVC** (`stateful_pvc_enabled = true`, 10 GiB by default) mounted at the
same path backs it in a StatefulSet.

- **Console:** Filestore → Instances (NFS); Kubernetes Engine → Storage (PVCs).
- **CLI:**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- ls -la /data/docuseal
  ```

See [App_GKE](App_GKE.md) for the NFS discovery model and StatefulSet PVC templates.

### D. Cloud Storage {#d-cloud-storage}

One **Cloud Storage** bucket (name suffix `storage`) is provisioned automatically and
the workload service account is granted access. DocuSeal's document store defaults to
the persistent volume above, so this bucket is available for auxiliary use rather than
the primary document store.

- **Console:** Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<bucket-name>/           # bucket name is in the Outputs
  ```

See [App_GKE](App_GKE.md) for CMEK options and GCS Fuse mounts.

### E. Secret Manager {#e-secret-manager}

One cryptographic secret is generated automatically and stored in Secret Manager:
`SECRET_KEY_BASE` (used by Rails to sign session cookies and other signed values). The
database password is managed separately by the foundation.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~docuseal"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

The database password secret name is in the [Outputs](#5-outputs). See
[App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### F. Networking & ingress {#f-networking--ingress}

By default the workload is exposed through an external Cloud Load Balancing IP
(`service_type = LoadBalancer`) with a reserved static IP so the address survives
redeploys. A custom domain with a Google-managed certificate can be enabled.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and static IP details.

### G. Cloud Logging & Monitoring {#g-cloud-logging--monitoring}

Pod stdout/stderr (Rails logs to stdout) flow to Cloud Logging; GKE and Cloud SQL
metrics flow to Cloud Monitoring. Optional uptime checks and alert policies are
available.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Docuseal Application Behaviour {#3-docuseal-application-behaviour}

- **First-deploy database setup.** An initialization Job runs `db-init.sh` using
  `postgres:15-alpine`. It connects through the Cloud SQL Auth Proxy and idempotently
  creates the `docuseal` role and database, grants full privileges, reassigns
  ownership of the `public` schema to the app role (PostgreSQL 15 no longer grants
  `CREATE` on `public` by default), and signals the proxy sidecar to shut down so the
  Job pod completes. The job is safe to re-run.
- **Migrations on start.** DocuSeal runs its own ActiveRecord migrations automatically
  on every boot as the application role, so upgrading the application version applies
  schema changes without a separate migration step.
- **`SECRET_KEY_BASE` is immutable after first boot.** It is generated once and written
  to Secret Manager. Rotating it invalidates all signed session cookies, forcing every
  user to log in again. Only rotate during a planned maintenance window.
- **Health path.** Startup, liveness, and readiness (readiness) probes target `/up` — Rails'
  built-in health endpoint, which returns an unauthenticated `200` once the app is up.
  The probes run on port 3000; because GKE does not inject `PORT`, `container_port` and
  the probe port must both be 3000.
- **First administrator.** The module creates the account and its first administrator before the site is public: sign in with `admin_email` (default `admin@example.com`) and the generated password in Secret Manager (output `admin_password_secret`), then change the name, e-mail and password under your profile. DocuSeal's own setup page is closed from the start, so a stranger cannot claim the site. A site that already has users is never changed: an owner who created the account on the setup page keeps it, and the generated password is not used.
- **Persistent documents.** Uploaded documents live at `/data/docuseal` on the NFS
  volume (or the block PVC). Inspect the mount from a pod:
  ```bash
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- df -h /data/docuseal
  ```
- **Inspect job execution:**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<job-name>
  ```

---

## 4. Configuration Variables {#4-configuration-variables}

Variables are grouped exactly as they appear on the deployment platform. Only settings
specific to or notable for DocuSeal are listed; every other input is inherited from
[App_GKE](App_GKE.md) with its standard behaviour and defaults.

### Group 1 — Project & Identity {#group-1--project--identity}

| Variable | Default | Description |
|---|---|---|
| `project_id` | _(required)_ | Target Google Cloud project. |
| `region` | `us-central1` | Region for the workload and regional resources. |

### Group 2 — Deployment Environment {#group-2--deployment-environment}

| Variable | Default | Description |
|---|---|---|
| `tenant_id` | `demo` | Short suffix that makes resource names unique per environment. |
| `support_users` | `[]` | Emails granted project access and monitoring alerts. |
| `resource_labels` | `{}` | Labels applied to all resources. |

### Group 3 — Application Identity {#group-3--application-identity}

| Variable | Default | Description |
|---|---|---|
| `application_name` | `docuseal` | Base name for resources. Do not change after first deploy. |
| `application_version` | `latest` | DocuSeal release to run, as an exact tag of its image. `latest` means the tested release `3.4.4`, so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. |

### Group 4 — Runtime & Scaling {#group-4--runtime--scaling}

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_resources` | `{ cpu_limit = "2000m", memory_limit = "4Gi" }` | CPU/memory limits and requests for the DocuSeal container. |
| `min_instance_count` | `1` | Minimum replicas; GKE requires ≥ 1. |
| `max_instance_count` | `5` | Maximum replicas. |
| `container_port` | `3000` | Puma listens on 3000; probes must match. Do not change. |
| `enable_image_mirroring` | `true` | Mirror the DocuSeal image into Artifact Registry. |
| `container_image_source` | `custom` | Thin wrapper built from `docuseal/docuseal`. |

### Group 5 — Environment Variables & Secrets {#group-5--environment-variables--secrets}

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. Core values (`RAILS_LOG_TO_STDOUT`, `WORKDIR`) are set automatically. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. `SECRET_KEY_BASE` is injected automatically. |

### Group 6 — GKE Backend & Cluster {#group-6--gke-backend--cluster}

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | How the Kubernetes Service is exposed. |
| `workload_type` | `null` | Auto-selects Deployment; becomes StatefulSet when `stateful_pvc_enabled = true`. |
| `session_affinity` | `ClientIP` | Sticky routing for UI sessions. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |
| `database_type` | `POSTGRES_15` | Fixed PostgreSQL 15 engine. |
| `enable_cloudsql_volume` | `true` | Auth Proxy sidecar → loopback TCP. Keep on. |

### Group 7 — StatefulSet {#group-7--statefulset}

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Set `true` for a per-pod block PVC (auto-selects StatefulSet) as an alternative to NFS. |
| `stateful_pvc_mount_path` | `/data/docuseal` | PVC mount path — must match DocuSeal's `WORKDIR`. |
| `stateful_pvc_size` | `10Gi` | Per-pod PVC storage size. |
| `stateful_fs_group` | `0` | fsGroup applied to the PVC volume. |

### Group 10 — Observability & Health {#group-10--observability--health}

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/up`, 60s delay, 10s timeout, 15s period, 30 retries | Startup probe against the Rails health endpoint. |
| `liveness_probe` | HTTP `/up`, 60s delay, 5s timeout, 30s period, 3 retries | Liveness probe. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Optional Cloud Monitoring uptime check; disabled by default. |

### Group 11 — Jobs & Scheduled Tasks {#group-11--jobs--scheduled-tasks}

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` job (creates role + database). |

### Group 13 — Filesystem (NFS) {#group-13--filesystem-nfs}

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `true` | Mount the shared NFS volume at `/data/docuseal` for persistent documents (the default persistence model). |
| `nfs_mount_path` | `/data/docuseal` | Mount path — must match DocuSeal's `WORKDIR`. |

### Group 15 — Redis Cache & Queue {#group-15--redis-cache--queue}

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | DocuSeal does not need an external Redis; leave off. |

### Group 16 — Database Backend {#group-16--database-backend}

| Variable | Default | Description |
|---|---|---|
| `application_database_name` | `docuseal` | PostgreSQL database name. Immutable after first deploy. |
| `application_database_user` | `docuseal` | Application database user. Immutable after first deploy. |

All other inputs follow standard [App_GKE](App_GKE.md) behaviour.

**Keys after a restore.** Part of what this application keeps is stored under a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `SECRET_KEY_BASE`: the settings DocuSeal stores encrypted (mail and storage credentials) and the one-time-password secrets of the users. It is not in a backup. Each backup notes a fingerprint of it, and a restore into a site with another key stops before it changes anything and says how to go on. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { SECRET_KEY_BASE = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_GKE guide, "Keys after a restore".

---

## 5. Outputs {#5-outputs}

These values are returned on a successful deployment and are the quickest way to
locate and explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Kubernetes Service name. |
| `namespace` | Namespace the workload runs in. |
| `service_cluster_ip` | In-cluster ClusterIP. |
| `stage_service_cluster_ips` | Map of ClusterIPs for stage-specific services. |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `service_url` | URL to reach DocuSeal. |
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
| `admin_password_secret` | Secret Manager secret with the generated password of the first administrator |

---

## 6. Configuration Pitfalls & Sensible Defaults {#6-configuration-pitfalls--sensible-defaults}

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_GKE](App_GKE.md) foundation engine, which validates values *and combinations* at plan time — a `Deployment` `workload_type` alongside `stateful_pvc_enabled = true`, non-binary `quota_memory_*` units, IAP with no authorized identities, a `database_type` that does not match an enabled extension. Invalid configuration fails the **plan** with a clear, named error before any resource is created, so most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `SECRET_KEY_BASE` (auto-generated) | Never rotate after first boot | Critical | Rotating invalidates all signed session cookies — every user is logged out. |
| `enable_nfs` / `stateful_pvc_enabled` | Exactly one enabled | Critical | With neither, documents write to the ephemeral pod disk and are lost on restart/reschedule. |
| `nfs_mount_path` / `stateful_pvc_mount_path` | `/data/docuseal` | Critical | Must match DocuSeal's `WORKDIR`; a mismatched path means documents write to non-persistent storage. |
| `application_database_name` / `application_database_user` | Set once | Critical | Immutable after first deploy; renaming recreates the DB/user and destroys all data. |
| `container_port` | `3000` | High | GKE does not inject `PORT`; a mismatched port makes probes hit a dead port and the pod never becomes Ready. |
| `enable_cloudsql_volume` | `true` | High | The Auth Proxy sidecar provides the loopback path the entrypoint expects; disabling it breaks DB connectivity on GKE. |
| `workload_type` | `null` / `StatefulSet` | High | Forcing `Deployment` with `stateful_pvc_enabled = true` fails at plan time. |
| `session_affinity` | `ClientIP` | Medium | Without stickiness, multi-step signing sessions may route to different pods. |
| `quota_memory_requests` / `_limits` | binary units (`4Gi`, `8192Mi`) | Critical | Bare integers are treated as bytes and block all pod scheduling in the namespace. |
| `memory_limit` | `4Gi` | Medium | PDF rendering/signing is memory-hungry; shrinking too far risks OOM under load. |
| `application_version` | `latest` (`3.4.4`) or an exact tag | Medium | DocuSeal release to run, as an exact tag of its image. `latest` means the tested release `3.4.4`, so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC-SC, backups, and image mirroring — see **[App_GKE](App_GKE.md)**. DocuSeal-specific
application configuration shared with the Cloud Run variant is described in
**[Docuseal_Common](Docuseal_Common.md)**.

## Guides associés {#related-guides}

- [Lab pratique : DocuSeal sur GKE Autopilot](../labs/Docuseal_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Docuseal sur Google Cloud Run](Docuseal_CloudRun.md) — la même application sur Cloud Run, pour lorsque vous avez besoin de l'autre cible de déploiement.
- [Docuseal Common — Configuration d'application partagée](Docuseal_Common.md) — la configuration partagée par les deux cibles de déploiement.
