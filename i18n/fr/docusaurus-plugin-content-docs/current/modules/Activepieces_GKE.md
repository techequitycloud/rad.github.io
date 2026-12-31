---
title: "Activepieces on GKE Autopilot"
description: "Configuration reference for deploying Activepieces on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Activepieces_GKE.md @ 11f6b7b5 sha256:57df37376fc5 -->

# Activepieces on GKE Autopilot {#activepieces-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Activepieces_GKE.png" alt="Activepieces on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Activepieces est une plateforme open-source d'automatisation de workflows sans code (no-code), sous licence Apache 2.0, permettant de connecter des applications, des API et des sources de données. Ce module déploie Activepieces sur **GKE Autopilot** par-dessus le module socle [App_GKE](App_GKE.md), qui provisionne et gère l'infrastructure partagée Google Cloud et Kubernetes.

Ce guide se concentre sur les services cloud utilisés par Activepieces ainsi que sur la manière de les explorer et de les exploiter depuis la console Google Cloud et la ligne de commande. Pour les mécanismes communs à toutes les applications GKE — Workload Identity, ingress, mise à l'échelle automatique (autoscaling), CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, sauvegardes et cycle de vie du déploiement —, reportez-vous au [guide du socle App_GKE](App_GKE.md) plutôt que de les répéter ici.

---

## What Activepieces costs on RAD, and how that compares {#what-activepieces-costs-on-rad-and-how-that-compares}

**Activepieces on RAD's GKE Autopilot module costs about US$129 a month in a project you own, with no licence fee for the software itself.** RAD charges a one-off module fee of 110 credits (US$11 at the top-up price) in a project you own, and 99 credits (10% lower) in a project RAD manages. GKE suits Activepieces that must stay up continuously or scale across pods; for the lowest cost, the [Cloud Run module](Activepieces_CloudRun.md) runs the same Activepieces for about US$83 a month. Figures are as at 8 October 2026; sources are listed at the end of this section.

If you only need it occasionally — studying for a certification, a demo, a seasonal need — a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that about US$129 a month becomes close to nothing instead. See **Pause it for free**, below.

### What you pay on RAD {#what-you-pay-on-rad}

You pay for three things:

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 110 credits (US$11 at the top-up price) | 99 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about US$129 a month for the default configuration (table below) | Metered hourly in credits; RAD publishes **137 credits a day**, about 4,110 a month (about US$411 at the top-up price; estimated from Google list prices, and including the cluster fee) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

**Why the two columns differ.** The RAD-managed figure includes the GKE cluster's management fee (about US$73 a month) and the project's shared foundation. In your own project, Google's free tier covers the management fee of one cluster per billing account, which the own-project figure assumes. It is estimated from Google's list prices, because there is not yet enough RAD-managed GKE history to measure it, so the deploy confirmation does not quote it. A second GKE application in the same RAD-managed project shares the cluster and adds only its own pods.

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database is shared by every application in the project, so a second application does not add a second one.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 2x vCPU / 2 GiB | US$72.16 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| GKE cluster management fee | US$0 if this is your only Autopilot/zonal cluster on the billing account, otherwise about US$73 (shared across every GKE app in the project) |
| **Total** | **about US$129** |

### How it compares {#how-it-compares}

- Zapier's own Professional plan starts at **$29.99/month** (monthly billing) for 750 tasks and rises with volume — $58.50/month for 1,500 tasks, $73.50/month for 2,000, up to several thousand dollars a month at high volume; its Team plan (which Activepieces' shared, multi-user workspace is closer to) starts at **$103.50/month** for 2,000 tasks/month.
- **RAD runs the open-source project itself, not a vendor's hosted tenancy.** You get the same software, under your own (or RAD's) infrastructure, instead of a per-seat or per-usage subscription that grows independently of what you actually use.
- **Against a bare self-managed server:** Running the same open-source software yourself, a Hetzner CPX22 (2 vCPU/4 GB, about $24/month) or a DigitalOcean 2 vCPU/4 GB Droplet (also $24/month) is roughly the same shape; a GCP Compute Engine e2-standard-2 (2 vCPU/8 GB) runs about $49/month. RAD is not cheaper than that in cash terms — the difference is the managed database, Secret Manager and monitoring that come with the module instead of being your own job.

### Pause it for free: delete a RAD-managed project, restore it when you need it {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

If Activepieces runs in **a project RAD manages for you**, you have an option that goes well beyond
scaling to zero: **delete the whole project, and restore it within 30 days for close to
nothing.** This suits occasional use — studying for a certification, a demo, a seasonal
need — far better than running Activepieces continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then asks Google
  to delete the project outright. Google does not remove it immediately: it keeps the project,
  recoverable, for 30 days, and because billing is already unlinked nothing is charged while it
  waits. Unlike deleting one module, this does not tear down the database, any VM or the
  compute resource one by one — the whole project simply stops, and nothing is billed in the
  meantime.
- **Restoring is a check, not a rebuild.** Within 30 days, only the project's
  owner can restore it. RAD asks Google to undelete the project and reattaches its billing
  account, then asks you to run **Update** on each deployment to confirm everything came back.
  Because nothing was individually destroyed, that Update finds the same resources already
  there — it is a check, not a rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **What this needs.** You must own the project (not one RAD only manages billing for), you
  must restore it yourself within the 30 days — after that Google deletes it for good — and
  restoring is admitted like creating a new project, so your purchased credit balance must
  still clear the tier's floor (100 credits for the sandbox tier most study and demo use
  fits). Google says most services are fully working again within 36 hours of a restore.
- **One real gap: backups do not survive.** Anything Activepieces writes to a backup bucket inside
  the project should not be counted on once you delete the project, even though the project itself
  is recoverable for 30 days — that bucket keeps deleted objects for only 7 days (Cloud Storage soft
  delete, as the module sets it). Anyone who has customised the deployment and wants to keep that
  work should copy a backup out (to Google Drive, or a bucket outside the project) before deleting.
  For a default install with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

This is the fallback for a project you own, or once the 30-day restore window above has
passed: **delete the deployment, and deploy it again when you next need it.**

- **What a redeploy costs.** The module fee again (builds are included): 110 credits (US$11.00) in your own project, or
  99 credits in a RAD-managed one, because RAD rebuilds the resources
  from scratch. Deleting saves money once Activepieces would otherwise sit unused long enough to clear that redeploy cost against its own running cost — roughly 3 days or more in your own project (US$4.31/day) or 1 day or more in a RAD-managed one (137 credits/day).
- **Most of the running cost is usually shared infrastructure.** The database stops only when nothing else in the project uses them, so deleting Activepieces while another application shares the project saves only Activepieces's own compute part.
- **Keep your data first.** Anything Activepieces writes to a backup bucket inside the deployment is
  deleted with it — copy the latest backup out (to Google Drive, or a bucket you keep) before
  deleting if you want to keep it.
- **RAD does not recreate a deleted deployment for you.** You enter the settings again when
  you redeploy.

### Lab sessions and Managed Environments {#lab-sessions-and-managed-environments}

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant gets
  Activepieces in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the
  trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own.
  Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs Activepieces for a client from a
  ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low,
  billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the
  partner hands the project over and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR,
by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; RAD's fees and daily-credit estimate from [radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanics; [Zapier pricing](https://zapier.com/pricing). Prices change; check each source before relying on a figure.

## 1. Overview {#1-overview}

Activepieces runs as a Node.js web workload. The deployment wires together a focused
set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Node.js pods, 2 vCPU / 2 GiB by default, horizontally autoscaled |
| Database | Cloud SQL for PostgreSQL 15 | Required — Activepieces does not support MySQL or other engines |
| Object storage | Cloud Storage | A dedicated data bucket provisioned automatically |
| Cache & queue | Redis (optional) | Required for horizontal scaling; memory queue mode is the default |
| Secrets | Secret Manager | Auto-generated `AP_ENCRYPTION_KEY` and `AP_JWT_SECRET`; database password |
| Ingress | Cloud Load Balancing | External LoadBalancer, optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** The database engine is fixed by the shared
  application layer; selecting any other engine breaks startup.
- **Memory queue mode is the default.** `AP_QUEUE_MODE = MEMORY` means all workflow
  jobs run in-process. This works for a single replica, but scaling beyond one pod
  requires Redis (`enable_redis = true`).
- **`AP_ENCRYPTION_KEY` and `AP_JWT_SECRET` are generated automatically** and stored
  in Secret Manager. These keys must never be rotated after first boot without a
  maintenance window — rotating `AP_ENCRYPTION_KEY` corrupts all stored connection
  credentials, and rotating `AP_JWT_SECRET` invalidates all active user sessions.
- **Session affinity is `ClientIP` by default.** Activepieces uses persistent
  WebSocket connections for real-time flow updates; requests from the same client
  must reach the same pod.
- **NFS is disabled by default.** Unlike file-centric apps, Activepieces stores all
  workflow state in PostgreSQL. Enable NFS only if co-locating Redis on the NFS
  server VM.
- **The `pgvector` extension is installed automatically** during the first-deploy
  database setup job, enabling AI-powered workflow pieces.
- **Minimum 1 replica is maintained** (GKE does not support scale-to-zero) to keep
  webhook endpoints always reachable.

---


**Its own Redis databases.** On the tenant's shared Redis this site uses its own block of ten
databases; the platform gives the first as `RAD_REDIS_DATABASE`. Until 2026-12-26 it used
database 0, which every other site of this app in the tenant used too, so one site could
read the other's cache and take its queued jobs. At the first update after that date the site
moves to its own databases, and what was in the old one is left behind, once: users may have to
sign in again, and a job that was waiting at that moment does not run. With `redis_host` set
(a Redis of your own) nothing changes.

## 2. Google Cloud Services & How to Explore Them {#2-google-cloud-services--how-to-explore-them}

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the Activepieces workload {#a-gke-autopilot--the-activepieces-workload}

Activepieces pods are scheduled on Autopilot, which bills for the CPU/memory the
pods actually request. Horizontal Pod Autoscaling sizes the deployment between the
minimum and maximum replica counts.

- **Console:** Kubernetes Engine → Workloads → select the Activepieces workload to
  see pods, revisions, and events. Kubernetes Engine → Services & Ingress shows the
  external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload
type (Deployment vs StatefulSet) are managed.

### B. Cloud SQL for PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Activepieces stores all application data (flows, connections, execution history,
users) in a managed Cloud SQL for PostgreSQL 15 instance. Pods reach it privately
through the **Cloud SQL Auth Proxy** sidecar over a Unix socket; no public IP is
exposed. On first deploy an initialization Job creates the application database and
user and installs the `pgvector` extension.

- **Console:** SQL → select the instance for connections, backups, flags, and
  metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database name, user, and the Secret Manager secret holding the
password are all surfaced in the [Outputs](#5-outputs). For the connection model,
automated backups, and password rotation, see
[App_GKE](App_GKE.md).

### C. Cloud Storage {#c-cloud-storage}

A dedicated **Cloud Storage** data bucket is provisioned automatically for
Activepieces file storage. The workload service account is granted access. Additional
buckets can be declared via `storage_buckets`.

- **Console:** Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/          # bucket name is in the Outputs
  ```

See [App_GKE](App_GKE.md) for CMEK options and GCS Fuse mounts.

### D. Redis (queue mode) {#d-redis-queue-mode}

Redis is **disabled by default** (`AP_QUEUE_MODE = MEMORY`). When `enable_redis = true`
is set, the queue backend switches to `AP_QUEUE_MODE = REDIS`, which is required
before scaling beyond one replica. When `redis_host` is left empty and `enable_nfs`
is true, the NFS server VM's IP is used as the Redis endpoint.

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  # Confirm queue mode injected into the running pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep AP_QUEUE_MODE
  ```

### E. Secret Manager {#e-secret-manager}

Two cryptographic secrets are generated automatically and stored in Secret Manager:
`AP_ENCRYPTION_KEY` (used to encrypt all stored connection credentials) and
`AP_JWT_SECRET` (used to sign user session tokens). The database password is
managed separately by the foundation.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

The database password secret name is in the [Outputs](#5-outputs). See
[App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### F. Networking & ingress {#f-networking--ingress}

By default the workload is exposed through an external Cloud Load Balancing IP.
A custom domain with a Google-managed certificate can be enabled, and a static IP
can be reserved so the address survives redeploys.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and
static IP details.

### G. Cloud Logging & Monitoring {#g-cloud-logging--monitoring}

Pod stdout/stderr flow to Cloud Logging; GKE and Cloud SQL metrics flow to Cloud
Monitoring. Optional uptime checks and alert policies are available.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Activepieces Application Behaviour {#3-activepieces-application-behaviour}

- **First-deploy database setup.** An initialization Job runs `db-init.sh` using
  `postgres:15-alpine`. It connects through the Cloud SQL Auth Proxy and
  idempotently creates the application database and user, grants privileges, and
  installs the `pgvector` extension for AI-powered flow pieces. The job is safe to
  re-run.
- **Database migrations on start.** Activepieces applies its own schema migrations
  automatically on every startup, so upgrading the application version applies schema
  changes without a separate migration step.
- **`AP_ENCRYPTION_KEY` and `AP_JWT_SECRET` are immutable after first boot.** These
  keys are generated once and written to Secret Manager. Changing `AP_ENCRYPTION_KEY`
  permanently corrupts all stored connection credentials. Changing `AP_JWT_SECRET`
  invalidates all active user sessions. Only rotate during a planned maintenance
  window.
- **Webhook endpoints require an external IP.** The default `service_type = LoadBalancer`
  exposes an external IP for incoming webhook calls. Set `AP_FRONTEND_URL` and
  `AP_WEBHOOK_URL_PREFIX` to the external URL after the LoadBalancer IP is assigned:
  ```bash
  kubectl patch deploy <service-name> -n "$NAMESPACE" \
    -p '{"spec":{"template":{"spec":{"containers":[{"name":"activepieces","env":[
      {"name":"AP_FRONTEND_URL","value":"https://activepieces.example.com"},
      {"name":"AP_WEBHOOK_URL_PREFIX","value":"https://activepieces.example.com"}
    ]}]}}}}'
  ```
  Or set `environment_variables` in the module configuration before deploying.
- **The administrator is created before the site is public.** On a site without any account, the
  start script creates `admin_email` (default `admin@example.com`) with the generated password from
  the Secret Manager secret ending in `-admin-password`. The
  community edition has no page for changing a password, so protect access to that secret. After
  that, Activepieces accepts only people whom the administrator invites. If the accounts cannot be
  read, nothing is changed and the site does not start.
- **`AP_SIGN_UP_ENABLED` does nothing** in current Activepieces versions. The first account of a
  site always becomes the administrator, and later ones always need an invitation.
- **Web server and worker run in the same container.** The worker runs the flows. Earlier versions
  of this module did not start it, so flows could not be published or run.
- **Health path.** Startup and liveness probes target the root `/` by default. The
  `/api/v1/flags` endpoint responds only when the server is fully initialised and
  connected to PostgreSQL — consider setting `path = "/api/v1/flags"` for more
  accurate health signalling.

---

## 4. Configuration Variables {#4-configuration-variables}

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Activepieces are listed; every other input is
inherited from [App_GKE](App_GKE.md) with its standard behaviour and defaults.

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
| `resource_labels` | `{}` | Labels applied to all resources for cost/ownership tracking. |

### Group 3 — Application Identity {#group-3--application-identity}

| Variable | Default | Description |
|---|---|---|
| `application_name` | `activepieces` | Base name for resources. Do not change after first deploy. |
| `application_version` | `latest` | Activepieces release to build, e.g. `0.50.0`. `latest` installs whatever is newest at each build; pin a release in production. |

### Group 4 — Runtime & Scaling {#group-4--runtime--scaling}

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `min_instance_count` | `1` | Minimum replicas; keep at 1 to ensure webhook endpoints are always reachable. |
| `max_instance_count` | `1` | Maximum replicas. **Only increase when `enable_redis = true`.** |
| `timeout_seconds` | `300` | Maximum request duration (0–3600 seconds). |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar for socket connections. |
| `enable_image_mirroring` | `true` | Mirror the Activepieces image into Artifact Registry before deployment. |

### Group 5 — Environment Variables & Secrets {#group-5--environment-variables--secrets}

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. Core `AP_*` values are set automatically — do not set `AP_ENCRYPTION_KEY`, `AP_JWT_SECRET`, or `AP_POSTGRES_*` here. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency. |

### Group 6 — GKE Backend & Cluster {#group-6--gke-backend--cluster}

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | How the Kubernetes Service is exposed. |
| `workload_type` | `Deployment` | `Deployment` (default stateless) or `StatefulSet` (with per-pod PVCs). |
| `session_affinity` | `ClientIP` | Sticky routing required for WebSocket connections and UI sessions. |
| `network_tags` | `["nfsserver"]` | Node/pod network tags; `nfsserver` is required when `enable_nfs = true`. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `termination_grace_period_seconds` | `30` | Seconds to wait after SIGTERM before SIGKILL. |
| `enable_network_segmentation` | `false` | Create Kubernetes NetworkPolicy resources. |

### Group 7 — StatefulSet {#group-7--statefulset}

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `false` | Enable PVC templates. Not recommended — Activepieces stores all state in PostgreSQL. |
| `stateful_pvc_size` | `10Gi` | Per-pod PVC storage size. |
| `stateful_pvc_mount_path` | `/data` | Container mount path for the PVC. |
| `stateful_pvc_storage_class` | `standard-rwo` | Kubernetes StorageClass for PVCs. |
| `stateful_headless_service` | `true` | Create a headless Service for stable pod DNS names. |
| `stateful_pod_management_policy` | `OrderedReady` | Pod creation order: `OrderedReady` or `Parallel`. |
| `stateful_update_strategy` | `RollingUpdate` | Update strategy: `RollingUpdate` or `OnDelete`. |

### Group 8 — Resource Quota {#group-8--resource-quota}

| Variable | Default | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Create a Kubernetes ResourceQuota in the application namespace. **Declared but not forwarded** in `main.tf` — has no effect on this module's deployment. |
| `quota_cpu_requests` | `""` | Total CPU requests allowed across all pods in the namespace. Not forwarded — no effect. |
| `quota_cpu_limits` | `""` | Total CPU limits allowed across all pods in the namespace. Not forwarded — no effect. |
| `quota_memory_requests` | `""` | Total memory requests allowed; requires a binary suffix (e.g. `4Gi`, `8192Mi`) per convention. Not forwarded — no effect. |
| `quota_memory_limits` | `""` | Total memory limits allowed; requires a binary suffix. Not forwarded — no effect. |
| `quota_max_pods` | `""` | Maximum number of pods allowed in the namespace. Not forwarded — no effect. |
| `quota_max_services` | `""` | Maximum number of Kubernetes Services allowed in the namespace. Not forwarded — no effect. |
| `quota_max_pvcs` | `""` | Maximum number of PersistentVolumeClaims allowed. Not forwarded — no effect. |

### Group 9 — Reliability Policies {#group-9--reliability-policies}

| Variable | Default | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protect availability during node upgrades. |
| `pdb_min_available` | `1` | Minimum pods available during voluntary disruptions. |

### Group 10 — Observability & Health {#group-10--observability--health}

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/` 60s delay, 7 minutes in all | Startup probe. The first start loads a long list of connectors; with 90 seconds a new site was restarted once. Consider setting `path = "/api/v1/flags"` for accurate first-boot signalling. |
| `liveness_probe` | HTTP `/` 30s delay | Liveness probe. |
| `startup_probe_config` | TCP 240s | App_GKE-level infrastructure probe. |
| `health_check_config` | HTTP `/` | App_GKE-level liveness probe. |
| `uptime_check_config` | disabled | Optional Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Optional metric alert policies. |

### Group 11 — Jobs & Scheduled Tasks {#group-11--jobs--scheduled-tasks}

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` job. |
| `cron_jobs` | `[]` | Scheduled Kubernetes CronJobs. |
| `additional_services` | `[]` | Sidecar or helper services deployed alongside Activepieces. |

### Group 12 — CI/CD & GitHub Integration {#group-12--cicd--github-integration}

Standard App_GKE Cloud Build / Cloud Deploy integration — see
[App_GKE](App_GKE.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

Avec Cloud Deploy (`enable_cloud_deploy`), chaque environnement intermédiaire possède sa propre base de données, ses propres buckets et ses propres fichiers, et démarre vide : ce que le site contient jusque-là reste où il est et n'est pas copié.

### Group 13 — Filesystem (NFS) {#group-13--filesystem-nfs}

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | NFS is off by default. Enable only if co-locating Redis on the NFS server VM. |
| `nfs_mount_path` | `/mnt/nfs` | Mount path inside the container. |

### Group 14 — Cloud Storage & Artifact Registry {#group-14--cloud-storage--artifact-registry}

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Create additional GCS buckets beyond the auto-provisioned data bucket. |
| `storage_buckets` | `[]` | Additional buckets to provision. |
| `gcs_volumes` | `[]` | GCS Fuse volume mounts via the CSI driver. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |
| `max_images_to_retain` | `7` | Maximum recent Artifact Registry images to keep. |
| `delete_untagged_images` | `true` | Automatically delete untagged images. |
| `image_retention_days` | `30` | Days after which images are eligible for deletion. |

### Group 15 — Redis Cache & Queue {#group-15--redis-cache--queue}

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | Switch `AP_QUEUE_MODE` from `MEMORY` to `REDIS`. Required when `max_instance_count > 1`. |
| `redis_host` | `""` | Redis endpoint. Leave empty to use the NFS server IP (requires `enable_nfs = true`). |
| `redis_port` | `6379` | Redis port. |
| `redis_auth` | `""` | Optional Redis auth password (sensitive). |

### Group 16 — Database Backend {#group-16--database-backend}

| Variable | Default | Description |
|---|---|---|
| `db_name` | `activepieces_db` | PostgreSQL database name. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `ap_user` | Application database user. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` | `false` | Zero-downtime DB password rotation. |
| `rotation_propagation_delay_sec` | `90` | Seconds to wait after rotation before rolling-restarting pods. |

### Group 17 — Backup & Maintenance {#group-17--backup--maintenance}

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise to 30–90 for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore from a backup on deploy. |
| `restore_data_keys` | `{}` | Only at the first deployment of a site you restore into: the keys of the site that made the backup. See below. |

**Keys after a restore.** Part of what this application keeps is stored under a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `AP_ENCRYPTION_KEY`: the credentials of the connections saved in Activepieces (API keys and tokens of the connected services). It is not in a backup. Each backup notes a fingerprint of it, and a restore into a site with another key stops before it changes anything and says how to go on. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { AP_ENCRYPTION_KEY = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_GKE guide, "Keys after a restore".

### Group 18 — Custom SQL Scripts {#group-18--custom-sql-scripts}

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — run SQL from a GCS bucket after provisioning. See
[App_GKE](App_GKE.md).

### Group 19 — Custom Domain, Static IP & Networking {#group-19--custom-domain-static-ip--networking}

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provision Ingress for custom hostnames + managed certificate. |
| `application_domains` | `[]` | Hostnames to serve. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |

### Group 20 — Identity-Aware Proxy (IAP) {#group-20--identity-aware-proxy-iap}

> **Warning:** Enabling IAP requires Google identity authentication for **all**
> inbound requests, including webhook callbacks from external services. Only enable
> IAP when public webhooks are not needed.

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in in front of Activepieces. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Required when IAP is enabled (sensitive). |

> A person allowed into one app with IAP also passes the Google sign-in of the other apps with IAP in the same project:
> have only one per project, or the same people in all. More in [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Group 21 — Cloud Armor {#group-21--cloud-armor}

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attach a Cloud Armor (WAF) policy to the Ingress backend. |
| `admin_ip_ranges` | `[]` | CIDRs allowed privileged access. |
| `cloud_armor_policy_name` | `default-waf-policy` | Policy name. |
| `enable_cdn` | `false` | Enable Cloud CDN on the GKE Ingress backend. |

### Group 22 — VPC Service Controls & Audit Logging {#group-22--vpc-service-controls--audit-logging}

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter (requires `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | Access level CIDRs / dry-run mode. |
| `enable_audit_logging` | `false` | Detailed Cloud Audit Logs. |

---

## 5. Outputs {#5-outputs}

Ces valeurs sont renvoyées lors d'un déploiement réussi et constituent le moyen le plus rapide de localiser et d'explorer les ressources en cours d'exécution.

| Sortie | Description |
|---|---|
| `service_name` | Nom du Service Kubernetes. |
| `namespace` | Espace de noms dans lequel la charge de travail s'exécute. |
| `service_cluster_ip` | ClusterIP interne au cluster. |
| `stage_service_cluster_ips` | Correspondance des ClusterIP pour les services spécifiques à l'environnement. |
| `service_external_ip` | IP du LoadBalancer externe (lorsqu'une IP statique est réservée). |
| `service_url` | URL pour accéder à Activepieces. |
| `database_instance_name` | Nom de l'instance Cloud SQL. |
| `database_name` | Nom de la base de données de l'application. |
| `database_user` | Utilisateur de la base de données de l'application. |
| `database_password_secret` | Secret Secret Manager contenant le mot de passe de la base de données. |
| `database_host` / `database_port` | Point de terminaison de la base de données (127.0.0.1 via l'Auth Proxy) / port. |
| `storage_buckets` | Buckets Cloud Storage créés. |
| `network_name` / `network_exists` / `regions` | Réseau VPC, présence, régions disponibles. |
| `container_image` / `container_registry` | Image déployée et dépôt Artifact Registry. |
| `monitoring_enabled` / `monitoring_notification_channels` | Statut et canaux de surveillance. |
| `initialization_jobs` / `db_import_job` | Noms du job de configuration et du job d'import (optionnel). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Identifiants de nommage. |
| `project_id` / `project_number` | Identifiants de projet. |
| `cicd_enabled` / `cicd_configuration` | Statut et détails CI/CD (dépôt, déclencheur, registre). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Détails CI/CD GitHub. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registre et déclencheur de build. |
| `kubernetes_ready` | Indique si le cluster / la charge de travail est prêt. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | Statut VPC-SC. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Journalisation d'audit et statut CMEK. |
| `admin_password_secret` | Secret Secret Manager contenant le premier mot de passe généré de l'administrateur (connectez-vous avec admin_email, par défaut admin@example.com). |

---

## 6. Configuration Pitfalls & Sensible Defaults {#6-configuration-pitfalls--sensible-defaults}

> Risque : **Critique** (perte de données / panne / sécurité) — **Élevé** (service dégradé) —
> **Moyen** (coût ou dégradation partielle) — **Faible** (mineur).

> **Validation héritée au moment du plan.** Ce module transmet sa configuration au moteur de socle [App_GKE](App_GKE.md), qui valide les valeurs *et les combinaisons* au moment du plan : réplica de lecture sans instance principale, IAP sans identités autorisées, runtime `gen1` avec des montages NFS/GCS, `database_type` ne correspondant pas à une extension activée, `redis_port`/`backup_retention_days` hors limites. Une configuration invalide fait échouer le **plan** avec une erreur claire et explicite avant qu'aucune ressource ne soit créée ; la plupart des erreurs ci-dessous sont donc détectées en amont plutôt qu'au moment de l'apply ou de l'exécution.

| Paramètre | Valeur judicieuse | Risque | Conséquence en cas d'erreur |
|---|---|---|---|
| `AP_ENCRYPTION_KEY` (généré automatiquement) | Ne jamais faire pivoter après le premier démarrage | Critique | Sa rotation corrompt définitivement tous les identifiants de connexion stockés, qui ne peuvent plus être déchiffrés. |
| `AP_JWT_SECRET` (généré automatiquement) | Ne faire pivoter que pendant une fenêtre de maintenance | Critique | Sa rotation invalide toutes les sessions utilisateur actives, forçant une reconnexion immédiate pour tout le monde. |
| `db_name` / `db_user` | Jamais | Aucun | Non affiché dans le formulaire : ce paramètre n'a aucun effet. Lorsque l'application possède une base de données, celle-ci et son utilisateur portent le nom du déploiement. |
| `enable_backup_import` | `false` sauf en cas de restauration | Critique | L'activer sans `backup_file` valide fait échouer le job d'import. |
| `AP_FRONTEND_URL` / `AP_WEBHOOK_URL_PREFIX` | URL du LoadBalancer externe | Critique | Une URL incorrecte interrompt toutes les intégrations de webhooks et les rappels OAuth. |
| `max_instance_count` | `1` sauf si Redis est activé | Élevé | Un dimensionnement supérieur à 1 en mode file d'attente en mémoire fragmente la file d'attente des jobs entre les réplicas, provoquant des exécutions en double et des runs perdus. |
| `enable_redis` | `true` avant le dimensionnement | Élevé | Sans Redis, chaque réplica gère sa propre file d'attente en mémoire — exécution incohérente avec plus de 1 réplica. |
| `redis_host` | `""` (NFS) ou explicite | Élevé | Lorsque Redis est activé mais que NFS est désactivé et qu'aucun hôte n'est défini, la chaîne de connexion Redis est vide et l'application ne parvient pas à démarrer. |
| `memory_limit` | `2Gi` | Élevé | Des valeurs inférieures à 1 GiB provoquent des arrêts sur OOM (OOM kills) lors d'exécutions de flux concurrentes. |
| `session_affinity` | `ClientIP` | Élevé | Sans affinité (stickiness), les reconnexions WebSocket sont routées vers des réplicas différents, ce qui perturbe les mises à jour de flux en temps réel dans l'interface utilisateur. |
| `min_instance_count` | `1` | Élevé | GKE exige un minimum ≥ 1 ; la règle de validation rejette les valeurs non valides. Maintenir 1 garantit que les webhooks sont toujours disponibles. |
| `enable_cloudsql_volume` | `true` | Élevé | Le sidecar Auth Proxy est requis pour la connectivité PostgreSQL ; sa désactivation est bloquée par une règle de validation au moment du plan. |
| `admin_email` | Votre adresse, avant le premier déploiement | Moyen | Utilisé une seule fois, sur un site sans aucun compte. |
| `enable_iap` | uniquement lorsque les webhooks ne sont pas nécessaires | Élevé | L'IAP bloque toutes les requêtes non authentifiées, y compris les rappels de webhooks externes. |
| `quota_memory_requests` / `_limits` | unités binaires (`4Gi`, `8192Mi`) | Critique | Des entiers bruts correspondent à des octets et bloquent la planification de tous les réplicas dans l'espace de noms. |
| `enable_pod_disruption_budget` | `true` | Moyen | La désactivation permet à GKE d'évincer tous les réplicas simultanément pendant la maintenance. |
| `backup_retention_days` | `7` (à augmenter pour la production) | Moyen | Trop court pour la conformité en matière de rétention. |

---

Pour en savoir plus sur le comportement du socle mentionné tout au long de ce document — IAM et Workload Identity, mise à l'échelle automatique, ingress et certificats, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, sauvegardes et mise en miroir des images —, consultez **[App_GKE](App_GKE.md)**. La configuration d'application spécifique à Activepieces partagée avec la variante Cloud Run est décrite dans **[Activepieces_Common](Activepieces_Common.md)**.

<!-- related-guides -->

## Related guides {#related-guides}

- [Lab pratique : Activepieces sur GKE Autopilot](../labs/Activepieces_GKE.md) — déployez-le étape par étape, avec les écrans de la console et les commandes à chaque étape.
- [Activepieces sur Google Cloud Run](Activepieces_CloudRun.md) — la même application sur Cloud Run, lorsque vous avez besoin de l'autre cible de déploiement.
- [Activepieces Common — Configuration d'application partagée](Activepieces_Common.md) — la configuration partagée par les deux cibles de déploiement.
