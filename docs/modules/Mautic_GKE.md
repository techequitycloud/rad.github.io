---
title: "Mautic on GKE Autopilot"
description: "Configuration reference for deploying Mautic on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Mautic on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Mautic_GKE.png" alt="Mautic on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Mautic is an open-source marketing-automation platform for email campaigns, contact
management, landing pages, and lead scoring. This module deploys Mautic on **GKE
Autopilot** on top of the [App_GKE](App_GKE.md) foundation, which provisions and
manages the shared Google Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services Mautic uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics that are
common to every GKE application — Workload Identity, ingress, autoscaling, CI/CD,
Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the
deployment lifecycle — refer to the [App_GKE foundation guide](App_GKE.md) rather
than repeating them here.

---

## What Mautic costs on RAD, and how that compares

**Mautic on RAD's GKE Autopilot module costs about US$150 a month in your own project, with no per-contact licence.** RAD charges 175 credits once per deployment in your own project (157.5 credits, 10% lower, in a project RAD manages). Builds are included in the price. The same app also deploys on Cloud Run for about US$102 a month — see the [Cloud Run guide](Mautic_CloudRun.md) for the lower-cost option. If you only need it occasionally, a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that monthly figure becomes a few dollars instead — see **Pause it for free**, below.


### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 175 credits (US$17.50 at the top-up price) | 157.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$150 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **145 credits a day**, about 4,350 a month (about US$435 at the top-up price; estimated from Google list prices, and including the cluster fee) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 2x vCPU / 4 GiB | US$79 |
| Cloud SQL for MySQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51 |
| NFS/cache file server (small VM) | US$13 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| GKE cluster management fee | shared across every GKE app in the project; US$0 if this is your only cluster, else ~US$73 |
| **Total** | **about US$150** |

### How it compares

- **HubSpot's Marketing Hub Professional plan** starts at **US$800 a month**
  (including 3 core seats; additional seats from US$45 each) and requires a **one-time
  US$3,000 onboarding fee**. Its entry Starter plan is far cheaper (from US$7/seat/month) but
  drops most marketing-automation features Mautic ships by default.
- RAD's Mautic module costs about US$150 a month in your own project — a small
  fraction of HubSpot Professional's price, with no per-contact licensing tier to outgrow and
  no onboarding fee, because it deploys Mautic's own open-source automation engine rather than
  a vendor's metered platform.
- Self-managed comparison: at 2 vCPU / 4 GiB with a MySQL database, a
  GCP Compute Engine e2-standard-2 (~US$49/month) is in range, but you run MySQL, email
  deliverability, backups and upgrades yourself.


### Pause it for free: delete a RAD-managed project, restore it when you need it

If Mautic runs in **a project RAD manages for you**, you have a second option that goes
well beyond scaling to zero: **delete the whole project, and restore it within 30 days for
close to nothing.** This suits Mautic you only need occasionally — evaluating it, a demo
environment, a seasonal or intermittent workload — far better than running it continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then asks Google
  to delete the project. Google does not remove the project immediately: it keeps it,
  recoverable, for 30 days. Because billing is already unlinked, nothing is charged while it
  waits. Unlike deleting one module, this does not tear down the database, any VM or the
  compute resource one by one — the whole project, and everything in it, simply stops.
- **Restoring is a check, not a rebuild.** Within 30 days, the project's owner can
  restore it. RAD asks Google to undelete the project and reattaches its billing account, then
  asks you to run **Update** on each deployment to confirm everything came back. Because
  nothing was individually destroyed, that Update finds the same resources already there — it
  is a check, not a rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **So a month of occasional use can cost a few dollars, not the US$435 a month of keeping it running.**
  Deploy Mautic, use it for a while, delete the project. Restore it next time you need it,
  confirm with Update, and delete it again when you're done. You pay only for the module fee once and whatever time it was actually live.
- **What this needs.** You must own the project (not one RAD only manages billing for), and
  you restore it yourself within the 30 days — after that, Google deletes it for good.
  Restoring is admitted like creating a new project: your purchased credit balance must still
  clear the tier's floor (100 credits for the sandbox tier most evaluation use fits). Google
  says most services are fully working again within 36 hours of a restore.
- **One real gap: nightly backups do not survive.** Backups and other generated files are written to
  a bucket inside the project, and that bucket keeps deleted objects for only 7 days (Cloud Storage
  soft delete, as the module sets it), so do not count on it once you delete the project — even
  though the project itself is recoverable for 30 days. If you have customised Mautic and want to
  keep that work, copy a backup out (to Google Drive, or a bucket outside the project) before you
  delete. For a default installation with nothing irreplaceable in it, this does not matter.


### Pay only while you use it, the other way: delete and redeploy

The option above only applies to a RAD-managed project; **in your own project, or once the
30-day window has passed, the way to stop paying is to delete the deployment and deploy it
again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included) — 175 credits (US$17.50) in total. Deleting saves money
  only once Mautic would otherwise sit unused long enough to clear that redeploy cost
  against its own running cost — about **4 days or more**, both in your own project
  (about US$4.99 a day) and in a RAD-managed one (145 credits a day).
- **Most of the running cost is usually shared.** For Mautic that is the database and the shared file/cache VM. They stop only when nothing else in the project uses them, so deleting this app while something else shares the project saves only this app's own compute part.
- **Keep your data first.** Nightly backups go to a bucket inside the deployment and are
  deleted with it, so copy the latest backup out before deleting if you want to keep it.


### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant gets
  the app in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the
  trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own.
  Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs the app for a client from a
  ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low,
  billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the
  partner hands the project over and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR, by
card, bank transfer or mobile money.


**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; RAD fees and the daily-credit estimate from [radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanics and what it says about Cloud Storage objects without soft delete; [HubSpot](https://www.hubspot.com/pricing/marketing). Prices change; check each source before relying on a figure.


## 1. Overview

Mautic runs as a PHP/Apache web workload. The deployment wires together a focused
set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | PHP/Apache pods, 2 vCPU / 4 GiB by default, horizontally autoscaled |
| Database | Cloud SQL for MySQL 8.4 | Required — Mautic does not support PostgreSQL |
| Shared files | Filestore (NFS) | Uploaded media and assets shared across all replicas |
| Object storage | Cloud Storage | A dedicated media bucket |
| Cache & sessions | Redis | Enabled by default; falls back to the NFS host IP when no Redis host is given |
| Secrets | Secret Manager | Auto-generated admin password and database password |
| Ingress | Cloud Load Balancing | External LoadBalancer, optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **MySQL 8.4 is mandatory.** The database engine is fixed; selecting PostgreSQL or
  `NONE` breaks startup.
- **Redis is enabled by default.** With more than one replica, a shared cache is
  required to keep session and campaign state consistent.
- **Session affinity is `ClientIP`.** Mautic relies on PHP sessions, so requests
  from a browser are pinned to one pod.
- **Database migrations run on every pod start** (idempotent), so version upgrades
  apply automatically. The startup probe allows about 7 minutes for a start or an update.
- The Mautic **admin password** is generated automatically and stored in Secret
  Manager; you never set it in plain text.

### Upgrading from Mautic 5 or 6

- **Mautic 7 needs MySQL 8.4 or later.** On an older server the update stops in the
  install job, before the running site is replaced, and the job's log says what to do.
  The old version keeps serving, but its scheduled jobs stay paused until you act.
- To move the server to 8.4, set `mysql_database_version` in `Services_GCP`. It is
  shared by every MySQL app of the tenant and cannot be downgraded, so back it up and
  check those apps first. This module never upgrades the server for you.
- To stay on Mautic 5 or 6, set `application_version` to the version you have.
- Mautic 5 can go straight to 7. Take a database backup first: there is no way back
  except restoring it.
- Emails and pages made with the old "legacy builder" must be rebuilt: Mautic 6
  removed it. Mautic 7 also removed updates from the browser; use
  `application_version`.

### Restoring a backup

Follow the two steps under `enable_backup_import` in the [App_GKE guide](App_GKE.md). A restored
Mautic keeps the old site's users and passwords, contacts, settings and uploaded files.
**Enter the credentials of plugins again** (for example Twilio): they are encrypted with
a key that belongs to each deployment, and the install job's log names the ones it could
not read.

After three wrong passwords, Mautic 7 blocks that user name for 30 minutes, but only for the
visitor's own address: Apache takes it from `X-Forwarded-For`, trusting only Google's proxies.
Without the Gateway (a plain load balancer) the header is ignored, and visitors who arrive through
the same node share one address.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the Mautic workload

Mautic pods are scheduled on Autopilot, which bills for the CPU/memory the pods
actually request. Horizontal Pod Autoscaling sizes the deployment between the
minimum and maximum replica counts.

- **Console:** Kubernetes Engine → Workloads → select the Mautic workload to see
  pods, revisions, and events. Kubernetes Engine → Services & Ingress shows the
  external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload
type (Deployment vs StatefulSet) are managed.

### B. Cloud SQL for MySQL 8.4

Mautic stores all application data (contacts, campaigns, segments) in a managed
Cloud SQL for MySQL 8.4 instance. Pods reach it privately through the **Cloud SQL
Auth Proxy** sidecar over a Unix socket, so no public IP is exposed. On first
deploy an initialization Job creates the application database and user.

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

### C. Filestore (NFS) and Cloud Storage

Uploaded media is written to a **Filestore (NFS)** share mounted into every pod so
all replicas see the same files. A **Cloud Storage** `media` bucket is also
provisioned, but nothing mounts or writes to it — it is kept only because removing it
from an existing deployment trips a Terraform dependency cycle.

- **Console:** Filestore → Instances for the NFS share; Cloud Storage → Buckets for
  the media bucket.
- **CLI:**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<media-bucket>/          # bucket name is in the Outputs
  # Confirm the share is mounted inside a pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- df -h | grep -i nfs
  ```

See [App_GKE](App_GKE.md) for NFS provisioning, GCS Fuse, and CMEK options.

### D. Redis cache

Redis backs Mautic's caching and, in multi-replica deployments, keeps cache and
lock state consistent. When no external Redis host is configured and NFS is enabled,
the NFS host IP is used as the Redis endpoint.

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

Each deployment's keys start with its database name, so several can share one Redis.

### E. Secret Manager

The Mautic admin password, Mautic's secret key and the database password are stored as
Secret Manager secrets and injected into pods at runtime; plaintext never appears in configuration.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

The database password secret name is in the [Outputs](#5-outputs). See
[App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

Do not change the secret key (`…-secret-key`): Mautic encrypts plugin credentials with
it, and a new key makes the saved ones unreadable.

### F. Networking & ingress

By default the workload is exposed through an external Cloud Load Balancing IP. A
custom domain with a Google-managed certificate can be enabled, and a static IP can
be reserved so the address survives redeploys.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and
static IP details.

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

## 3. Mautic Application Behaviour

- **First-deploy database setup.** An initialization Job creates the Mautic database
  and user and grants privileges before the application starts. It is idempotent and
  safe to re-run.
- **Migrations on start.** Each pod runs Mautic's database migrations during
  startup, so upgrading the application version applies schema changes automatically.
- **Settings saved in the admin pages.** Mautic writes them to one file, which the
  module keeps on the shared NFS volume (`.mautic-settings/`, never served to
  visitors). They survive restarts and updates, and every pod and scheduled
  command reads the same file. Database, site URL, key and Redis values come from
  the platform and always win over that file. With `enable_nfs = false` saved
  settings are lost at each restart.
- **Updating from a version of this module before December 2026.** Settings saved
  in the admin pages since the last restart were only on the pod's own disk and
  are lost by the update, as by any restart. Copy them first with
  `kubectl exec -n "$NAMESPACE" deploy/<name> -- cat /var/www/html/config/local.php`
  (it contains passwords). Everyone signs in once more, and saved
  plugin credentials are re-encrypted with the new key; the `mautic-install` job's
  log names any that must be entered again.
- **Scheduled commands (essential).** Mautic's campaigns, segments, segment emails,
  reports and imports are driven by scheduled commands. Without them, campaigns never fire and
  no email is sent. Mautic has no in-process scheduler, so they run as Kubernetes
  CronJobs:

  | Command | Purpose | Cadence |
  |---|---|---|
  | `mautic:segments:update` | Refresh segment membership | every 15 min (`:00`, `:15`, …) |
  | `mautic:campaigns:update` | Rebuild campaign membership | every 15 min (`:05`, `:20`, …) |
  | `mautic:campaigns:trigger` | Fire scheduled campaign events | every 15 min (`:10`, `:25`, …) |

  These three are staggered so they do not start together.

  Mautic's other timed work runs in a fourth job, `timed-commands` (`scheduler_schedule`, every 15 minutes at `:13`,
  `:28`, …). It does these one after another, and a run that finds the one before it still at work ends at once:

  | Command | Purpose |
  |---|---|
  | `mautic:messages:send` | Emails held back by a contact's frequency rule |
  | `mautic:broadcasts:send` | Segment emails with a publish date |
  | `mautic:reports:scheduler` | Reports sent by schedule |
  | `mautic:import` | Contact imports "in background" (needs `enable_nfs`, because the job reads the file from the shared disk) |

  Each run is a small pod for about a minute.

  One run does all waiting imports, the oldest first; after ten minutes it starts no further one, and the next run goes on.

  **Updating an existing site.** None of this ran before. So that no old mailing goes out by surprise, the first run leaves
  alone every segment email whose publish date has passed and every message already held back; its log names them. To
  send such an email after all, give it a new publish date. Reports and background imports that are waiting do run. An
  import queued before the update may have lost its file: that run of the job ends as failed, once, and the import is marked
  as failed. Upload the file again. Set `scheduler_schedule = ""` to switch
  this job off.

  All jobs run through `mautic-cron.sh`, which maps the database settings the way the web container does and waits for the Cloud SQL proxy.
  Not included, add them through `cron_jobs` if you use them: `mautic:email:sendwinner` (A/B tests),
  `mautic:email:fetch` (a monitored mailbox), `mautic:maintenance:cleanup`.

  Inspect scheduled tasks and their runs:
  ```bash
  kubectl get cronjobs -n "$NAMESPACE"
  kubectl get jobs -n "$NAMESPACE" --sort-by=.metadata.creationTimestamp
  ```
- **Health path.** Readiness/liveness use Mautic's login page, which returns HTTP
  200 only when the application is fully initialised.
- **Admin login.** The initial admin user name and email are configurable; the
  password is retrieved from Secret Manager (see §2.E).

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Mautic are listed; every other input is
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
| `application_name` | `mautic` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `Mautic` | Friendly name shown in the Console. |
| `application_description` | `Mautic Marketing Automation on GKE Autopilot` | Workload description annotation. |
| `application_version` | `7.2.4` | Mautic image version tag; increment to roll out a new version. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `2000m` | CPU per pod; 2 vCPU recommended for Mautic. |
| `memory_limit` | `4Gi` | Memory per pod; 4 GiB recommended (avoids PHP OOM on imports). |
| `min_instance_count` | `1` | Minimum replicas. Keep ≥ 1 so scheduled tasks have a target. |
| `max_instance_count` | `5` | Maximum replicas (autoscaler ceiling). |
| `container_port` | `80` | Mautic/Apache listens on port 80. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar for socket connections. |
| `enable_vertical_pod_autoscaling` | `false` | Let Autopilot tune resource requests automatically. |

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. Core `MAUTIC_*` values are set automatically. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | How the Service is exposed. |
| `session_affinity` | `ClientIP` | Sticky routing required for Mautic PHP sessions. |
| `workload_type` | `null` | Auto-resolves to StatefulSet when per-pod storage is enabled. |
| `network_tags` | `['nfsserver']` | Node/pod tags; `nfsserver` is required for NFS connectivity. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |

### Group 7 — Resource Quota

| Variable | Default | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Cap namespace CPU/memory/object counts. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Must use binary units (`4Gi`, `8192Mi`)** — bare integers are read as bytes and block scheduling. |

### Group 8 — Reliability Policies

| Variable | Default | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protect availability during node upgrades. |
| `pdb_min_available` | `1` | Raise `min_instance_count` above 1 if you need eviction headroom. |
| `enable_topology_spread` | `false` | Spread pods across zones. |

### Group 9 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | Overridden to HTTP `/healthz` | The module overrides both probes away from Mautic's login page: `/index.php/s/login` returns HTTP 500 (installer redirect) until the database is configured, so kube-probes instead hit the static `/healthz` file, which returns 200 regardless of application state. |
| `uptime_check_config` | disabled | Optional Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Optional metric alert policies. |

### Group 10 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in database setup job. |
| `scheduler_schedule` | `13,28,43,58 * * * *` | When the job for segment emails, held-back messages, reports and background imports runs (§3). Empty switches it off; the three other jobs go on. |
| `cron_jobs` | `[]` | Extra scheduled jobs, appended to the ones the module schedules itself (§3). |

### Group 11 — CI/CD & GitHub Integration

Standard App_GKE Cloud Build / Cloud Deploy integration — see
[App_GKE](App_GKE.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `true` | Shared Filestore volume for Mautic media (keep enabled for multi-replica). |
| `nfs_mount_path` | `/var/www/html/docroot/media/files` | Mount path inside the container. |

### Group 14 — Cloud Storage & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provision the media bucket. |
| `storage_buckets` / `gcs_volumes` | _(set)_ | Additional buckets / GCS Fuse mounts. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 15 — Redis Cache

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `true` | Use Redis for caching/sessions. |
| `redis_host` | `""` | Leave empty to use the NFS host IP; set explicitly when NFS is disabled. |
| `redis_port` | `6379` | Redis port. |
| `redis_auth` | `""` | Optional Redis auth password (sensitive). Mautic 7 cannot use one that contains `%`. |

### Group 16 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `MYSQL_8_4` | Fixed — do not change. |
| `application_database_name` | `mautic` | Database name. Immutable after first deploy. |
| `application_database_user` | `mautic` | Application user. Immutable after first deploy. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` | `false` | Zero-downtime DB password rotation. |

### Group 17 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise to 30–90 for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` | restore options | Restore from a backup on deploy. **Restores only into an empty database,** so restore into a new site. On a site with data the import stops, nothing is changed, and the update fails; the error in the job's log names the one-time permission that replaces the data on purpose. |
| `restore_data_keys` | `{}` | Only at the first deployment of a site you restore into: the keys of the site that made the backup. See below. |

**Keys after a restore.** Part of what this application keeps is stored under a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `MAUTIC_SECRET_KEY`: the credentials of plugins and integrations saved in Mautic. It is not in a backup. Each backup notes a fingerprint of it, and a restore into a site with another key stops before it changes anything and says how to go on. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { MAUTIC_SECRET_KEY = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_GKE guide, "Keys after a restore".

### Group 18 — Custom SQL Scripts

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — run SQL from a GCS bucket after provisioning. See
[App_GKE](App_GKE.md).

### Group 19 — Custom Domain, Static IP & Networking

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provision Ingress for custom hostnames + managed certificate. |
| `application_domains` | `[]` | Hostnames to serve. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |

### Group 20 — Identity-Aware Proxy (IAP)

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in in front of Mautic. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Required when IAP is enabled (sensitive). |
| `iap_support_email` | `""` | Shown on the OAuth consent screen. Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

> A person allowed into one app with IAP also passes the Google sign-in of the other apps with IAP in the same project:
> have only one per project, or the same people in all. More in [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Group 21 — Cloud Armor

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attach a Cloud Armor (WAF) policy to the Ingress backend. |
| `admin_ip_ranges` | `[]` | CIDRs allowed privileged access. |
| `cloud_armor_policy_name` | `default-waf-policy` | Policy name. |

### Group 22 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter (requires `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | Access level CIDRs / dry-run mode. |
| `enable_audit_logging` | `false` | Detailed Cloud Audit Logs. |

### Group 23 — Mautic Application Settings

| Variable | Default | Description |
|---|---|---|
| `mautic_admin_username` | `admin` | Initial administrator login. |
| `mautic_admin_email` | `admin@example.com` | Admin email — **set to a real address** (system notices go here). |
| `mailer_from_name` | `Mautic` | Display name on outbound campaign email. The value to start with; a later change in the admin pages wins, and so does a later change here. |
| `mailer_from_email` | `mautic@example.com` | From address — **use a domain with valid SPF/DKIM** or mail is rejected/spam-filed. |

---

## 5. Outputs

These values are returned on a successful deployment and are the quickest way to
locate and explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Kubernetes Service name. |
| `namespace` | Namespace the workload runs in. |
| `service_cluster_ip` | In-cluster ClusterIP. |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `service_url` | URL to reach Mautic. |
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
| `kubernetes_ready` | Whether the cluster/workload is ready. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |
| `admin_password_secret` | Secret Manager secret with the generated first password of the administrator (user name: mautic_admin_username, default admin). |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `database_type` | `MYSQL_8_4` | Critical | Mautic requires MySQL; PostgreSQL/`NONE` breaks startup. |
| Built-in scheduled commands (§3) | leave in place | Critical | No campaigns fire without them. Email is sent at once, not queued, unless you configure a queue yourself. |
| `enable_nfs` | `true` | Critical | Without shared storage, uploads are lost on restart and not shared across replicas. |
| `application_database_name` / `_user` | set once | Critical | Immutable after first deploy; renaming recreates the DB/user and destroys data. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. **Restores only into an empty database,** so restore into a new site. On a site with data the import stops, nothing is changed, and the update fails; the error in the job's log names the one-time permission that replaces the data on purpose. |
| `quota_memory_requests` / `_limits` | binary units | Critical | Bare integers are bytes and block all scheduling. |
| `enable_redis` | `true` | High | With >1 replica, isolated per-pod caches cause inconsistency. |
| `redis_host` | `""` (NFS) or explicit | High | No valid endpoint if Redis is on but NFS is off and no host is set. |
| `memory_limit` | `4Gi` | High | Too little memory causes PHP OOM during imports/sends. |
| `session_affinity` | `ClientIP` | High | Without stickiness, multi-replica logins lose session state. |
| `mautic_admin_email` / `mailer_from_email` | real addresses | High | Placeholders send to nowhere and get rejected/spam-filed. |
| `min_instance_count` | `1` | High | `0` leaves scheduled tasks with no pod to run on. |
| `enable_iap` / `enable_cloud_armor` | enable for admin-facing | Medium | The admin UI is otherwise publicly reachable. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |
| `pdb_min_available` vs `min_instance_count` | leave headroom | Medium | `1`/`1` can stall node upgrades (single pod cannot be evicted). |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_GKE](App_GKE.md)**. Mautic-specific application configuration shared with the
Cloud Run variant is described in **[Mautic_Common](Mautic_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Mautic on GKE Autopilot](../labs/Mautic_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Mautic on Google Cloud Run](Mautic_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [Mautic Common — Shared Application Configuration](Mautic_Common.md) — the configuration shared by both deployment targets.
