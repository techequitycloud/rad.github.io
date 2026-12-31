---
title: "Moodle on GKE Autopilot"
description: "Configuration reference for deploying Moodle on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Moodle on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Moodle_GKE.png" alt="Moodle on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Moodle is the world's most popular open-source Learning Management System (LMS),
used by universities, schools, corporations, and online training providers worldwide.
This module deploys Moodle on **GKE Autopilot** on top of the [App_GKE](App_GKE.md)
foundation, which provisions and manages the shared Google Cloud and Kubernetes
infrastructure.

This guide focuses on the cloud services Moodle uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics common to
every GKE application — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor,
IAP, Binary Authorization, VPC Service Controls, backups, and the deployment
lifecycle — refer to the [App_GKE foundation guide](App_GKE.md) rather than
repeating them here.

---

## What Moodle costs on RAD, and how that compares

**Running Moodle in your own GCP project costs about $149.81/month in Google Cloud charges; RAD's module fee is a one-time 175 credits (or 157.5 credits in a RAD-managed project), covering setup and support -- not the ongoing cloud bill, which Google bills you directly in your own project or RAD meters hourly in credits in a RAD-managed one.**
If a lower running cost matters more than the deployment target, see the Cloud Run guide for the lower-cost option; otherwise, if you deploy into a RAD-managed project you can pause the whole thing for free when you are not using it -- see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below.

### What you pay on RAD

| | Your own project | RAD-managed project |
|---|---|---|
| Module fee | 175 credits, once | 157.5 credits, once (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | ~$149.81/month, billed to your own billing account at Google's list price | ~146 credits/day, metered hourly by RAD at list price plus margin |

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| GKE Autopilot pod, 2x vCPU / 4 GiB | $79.35 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | $51.02 |
| NFS/cache file server (small VM) | $13.43 |
| Cloud NAT and networking | $5.00 |
| Cloud Storage (add-ons, backups) | $1.00 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~$73 |
| **Total** | **$149.81** |

### How it compares

- There is no verified official managed SaaS for Moodle to compare against, so the honest baseline is a bare VPS: Hetzner CPX22 (2 vCPU/4GB) runs about **$24/month**, a DigitalOcean 2 vCPU/4GB Droplet is also **$24/month**, and a GCP Compute Engine e2-standard-2 (2 vCPU/8GB) is about **$49/month** -- plus the admin's own time for backups, security patches and upgrades, which RAD's managed Cloud SQL, Secret Manager and monitoring cover for you.
- RAD is not meant to be cheaper than a VPS in cash terms, and usually is not -- for an institution's learning management system, the real argument is what RAD manages for you (backups, patching, secrets, monitoring) rather than the sticker price.
- Either way, this is an institution's learning management system, so the running cost above is what actually drives the bill, not the module fee -- and that running cost is the one you can pause (see below).

### Pause it for free: delete a RAD-managed project, restore it when you need it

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
bucket outside the project) before deleting. For a default install with nothing irreplaceable in it,
this does not matter.

### Pay only while you use it, the other way: delete and redeploy

In your own project (or once you are past the 30-day restore window above), the alternative is
to delete Moodle outright and redeploy it later. A redeploy costs the module fee again (builds are included) -- 175 credits.

Deleting saves money only once Moodle would otherwise sit unused long enough to clear that
redeploy cost against its own daily running cost -- against the own-project total above, that
works out to about 4 days or more. Most of the running cost here is usually the database and the shared file/cache VM; they stop only when nothing else in the project uses them, so deleting this app while something else shares the project saves only this app's own compute part.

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
- Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR,
  by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; radmodules.dev/pricing for RAD's own fees and daily-credit estimates; https://cloud.google.com/resource-manager/docs/delete-restore-projects for the pause/restore mechanics.

## 1. Overview

Moodle runs as a PHP 8.3/Apache web workload backed by PostgreSQL. The deployment
wires together a focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | PHP 8.3/Apache pods, 2 vCPU / 4 GiB by default, horizontally autoscaled |
| Database | Cloud SQL for PostgreSQL 15 | Required — Moodle does not support MySQL in this deployment |
| Shared files | Filestore (NFS) | Moodle `moodledata` directory shared across all replicas; mandatory |
| Object storage | Cloud Storage | A data bucket and any additional user-defined buckets |
| Cache & sessions | Redis | Enabled by default; falls back to the NFS host IP when no Redis host is given |
| Secrets | Secret Manager | Auto-generated cron password, SMTP password, and database password |
| Scheduler | Cloud Scheduler | Auto-provisioned cron job (every minute) against `/admin/cron.php` |
| Ingress | Cloud Load Balancing | External LoadBalancer, optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** The database engine is fixed and `MOODLE_DB_TYPE =
  "pgsql"` is hardcoded; selecting MySQL or `NONE` breaks startup.
- **NFS is mandatory.** The Moodle `moodledata` directory must be a shared writable
  filesystem accessible across all replicas. `enable_nfs` defaults to `true`.
- **Redis is enabled by default.** With more than one replica, a shared cache is
  required to keep PHP session and Moodle application state consistent across pods.
- **Session affinity is `ClientIP`.** Moodle relies on PHP sessions, so requests
  from a browser are pinned to one pod.
- **Custom domain is enabled by default** (`enable_custom_domain = true`) so
  Moodle's `wwwroot` resolves to a stable address rather than a transient pod IP.
- **A Cloud Scheduler job is auto-provisioned.** It fires every minute to
  `/admin/cron.php` using a secure, auto-generated cron password stored in Secret
  Manager.
- The **cron password** and **SMTP password** are generated automatically and stored
  in Secret Manager; you never set them in plain text.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the Moodle workload

Moodle pods are scheduled on Autopilot, which bills for the CPU/memory the pods
actually request. Horizontal Pod Autoscaling sizes the deployment between the
minimum and maximum replica counts.

- **Console:** Kubernetes Engine → Workloads → select the Moodle workload to see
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

### B. Cloud SQL for PostgreSQL 15

Moodle stores all application data (courses, users, grades, activity logs) in a
managed Cloud SQL for PostgreSQL 15 instance. Pods reach it privately through the
**Cloud SQL Auth Proxy** sidecar over a Unix socket, so no public IP is exposed. On
first deploy an initialization job creates the application database and user and
enables the `pg_trgm` extension for Moodle's full-text search.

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
automated backups, and password rotation, see [App_GKE](App_GKE.md).

### C. Filestore (NFS) and Cloud Storage

Moodle's `moodledata` directory is written to a **Filestore (NFS)** share mounted
into every pod so all replicas see the same uploaded files, course materials, and
user submissions. A dedicated **Cloud Storage** data bucket is also provisioned; the
workload service account is granted access automatically.

- **Console:** Filestore → Instances for the NFS share; Cloud Storage → Buckets for
  the data bucket.
- **CLI:**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<data-bucket>/          # bucket name is in the Outputs
  # Confirm the NFS share is mounted inside a pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- df -h | grep nfs
  ```

See [App_GKE](App_GKE.md) for NFS provisioning, GCS Fuse, and CMEK options.

### D. Redis cache

Redis backs Moodle's PHP session handling and application cache. When no external
Redis host is configured and NFS is enabled, the NFS host IP is used as the Redis
endpoint — suitable for development. For production with multiple replicas, set
`redis_host` to a Cloud Memorystore instance IP.

Moodle keeps sign-in sessions in Redis, and the default Redis is shared by every
application of the tenant. Each installation therefore uses its own key prefix, built from
its database name and its generated cron password, so one site never accepts another
site's sign-ins. Rotating the cron password signs everyone out once. Do not set
`session_redis_prefix` to the same value on two sites.

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  ```

### E. Secret Manager

The Moodle cron password and SMTP password are generated automatically by
`Moodle_Common` and stored as Secret Manager secrets. The database password is
generated and managed by the foundation. All three are injected into pods at runtime;
plaintext never appears in configuration files.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

The database password secret name is in the [Outputs](#5-outputs). The SMTP password secret is
not used: enter your mail server and its password in Moodle's admin pages (see *Outgoing mail*
below).

See [App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### F. Cloud Scheduler

A Cloud Scheduler job is auto-provisioned on every deployment to drive Moodle's
internal task queue. It fires every minute and authenticates using the auto-generated
`MOODLE_CRON_PASSWORD`.

- **Console:** Cloud Scheduler → Jobs.
- **CLI:**
  ```bash
  gcloud scheduler jobs list --project "$PROJECT"
  gcloud scheduler jobs describe <job-name> --location "$REGION" --project "$PROJECT"
  # Manually trigger a cron run:
  gcloud scheduler jobs run <job-name> --location "$REGION" --project "$PROJECT"
  ```

### G. Networking & ingress

By default the workload is exposed through an external Cloud Load Balancing IP. A
custom domain with a Google-managed certificate can be enabled, and a static IP can
be reserved so the address survives redeploys. `enable_custom_domain` defaults to
`true` so Moodle's `wwwroot` is always resolvable to a stable address.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and
static IP details.

### H. Cloud Logging & Monitoring

Pod stdout/stderr flow to Cloud Logging; GKE and Cloud SQL metrics flow to Cloud
Monitoring. Optional uptime checks and alert policies are available.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read \
    'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Moodle Application Behaviour

- **First-deploy database setup.** Two initialization jobs run before the application
  starts. The `db-init` job creates the Moodle database and user, enables the
  `pg_trgm` extension, and grants privileges (idempotent, safe to re-run). The
  `nfs-init` job creates the required Moodle subdirectories (`filedir`, `temp`,
  `cache`, `localcache`) on the NFS share and sets `www-data` ownership.
- **Automatic cron scheduling.** A Cloud Scheduler job calls `/admin/cron.php` every
  minute. It sends the cron password in the body of a POST request, not in the address,
  because addresses are written to the request logs. This drives all Moodle
  scheduled tasks: course backups, email notifications, badge processing, and
  activity completions. The job is always created and cannot be disabled.
- **Health path.** Readiness/liveness use `/health.php`, which returns HTTP 200 when
  PHP is operational. The startup probe allows up to 10 minutes for first-boot schema
  creation and plugin registration.
- **Outgoing mail.** Set your mail server in Moodle: sign in as the administrator and open
  *Site administration → Server → Email → Outgoing mail configuration*. The values are kept in the
  database. The `MOODLE_SMTP_*` variables and the generated SMTP password have no effect. Use port
  587 or 465; Google Cloud blocks port 25.
- **`wwwroot` resolution.** Moodle's `config.php` resolves `wwwroot` from the
  `APP_URL` environment variable, falling back to `GKE_SERVICE_URL`. Custom domains
  require `enable_custom_domain = true` (the default) to produce a stable URL.
- **Admin login.** The administrator is `admin`; the password is in Secret Manager
  (`…-admin-password`). The address is `admin@example.com` until you change it in the
  administrator's profile in Moodle.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Moodle are listed; every other input is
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
| `application_name` | `moodle` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `Moodle LMS` | Friendly name shown in the Console. |
| `application_description` | `Moodle Learning Management System on GKE Autopilot` | Workload description annotation. |
| `description` | `Moodle LMS - Online learning and course management platform` | Forwarded to `Moodle_Common` as its `description` input; distinct from `application_description` above. |
| `application_version` | `4.5.17` | Moodle release to build and run (a tag of the Moodle repository without the `v`; `latest` means the tested release). Setting a higher release upgrades the database in the `moodle-install` job; visitors see a maintenance page meanwhile. Take a backup first: Moodle cannot be downgraded, and a lower release is refused by that job. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `2000m` | CPU per pod; 2 vCPU recommended for Moodle. |
| `memory_limit` | `4Gi` | Memory per pod; 4 GiB recommended (avoids PHP OOM on imports). |
| `min_instance_count` | `0` | Minimum replicas. Set to `1` for production to keep scheduled tasks running. |
| `max_instance_count` | `5` | Maximum replicas (autoscaler ceiling). |
| `container_port` | `8080` | Moodle/Apache listens on port 8080. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar for Unix socket connections. |

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. They cannot replace the `MOODLE_*` values that the module sets; outgoing mail and the administrator's address are set in Moodle. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | How the Service is exposed. |
| `session_affinity` | `ClientIP` | Sticky routing required for Moodle PHP sessions. |
| `workload_type` | `null` | Auto-resolves to StatefulSet when per-pod storage is enabled. |
| `network_tags` | `['nfsserver']` | Node/pod tags; `nfsserver` is required for NFS connectivity. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |

### Group 7 — StatefulSet

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Enable PVC templates for per-pod persistent storage. |
| `stateful_pvc_size` | `10Gi` | Storage size per PVC. |
| `stateful_pvc_mount_path` | `/data` | Container path where the PVC is mounted. |

### Group 8 — Resource Quota

| Variable | Default | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Cap namespace CPU/memory/object counts. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Must use binary units (`4Gi`, `8192Mi`)** — bare integers are read as bytes and block all scheduling. |

### Group 9 — Reliability Policies

| Variable | Default | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protect availability during node upgrades. |
| `pdb_min_available` | `1` | Raise `min_instance_count` above 1 if you need eviction headroom. |
| `enable_topology_spread` | `false` | Spread pods across zones. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/health.php`, 20 failures × 30 s | Up to 10 minutes for Moodle to complete first-boot setup. |
| `liveness_probe` | HTTP `/health.php`, 120 s initial delay | Periodic health check after startup. |
| `uptime_check_config` | disabled, path `/` | Optional Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Optional metric alert policies. |

### Group 11 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` and `nfs-init` jobs. |
| `cron_jobs` | `[]` | Supplemental Kubernetes CronJobs (the Cloud Scheduler Moodle cron is always created separately). |

### Group 12 — CI/CD & GitHub Integration

Standard App_GKE Cloud Build / Cloud Deploy integration — see
[App_GKE](App_GKE.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `true` | Shared Filestore volume for Moodle `moodledata` (keep enabled — required for all deployments). |
| `nfs_mount_path` | `/mnt/nfs` | Mount path inside the container; injected as `MOODLE_DATA_DIR`. |
| `nfs_volume_name` | `nfs-data-volume` | Kubernetes volume name for the NFS mount. |

### Group 14 — Cloud Storage & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provision the data bucket. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Additional GCS buckets to provision. |
| `gcs_volumes` | `[]` | GCS Fuse volume mounts for themes or plugins. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 15 — Redis Cache

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `true` | Use Redis for PHP sessions and Moodle application cache. |
| `redis_host` | `""` | Leave empty to use the NFS host IP (development only); set to a Cloud Memorystore IP for production. |
| `redis_port` | `6379` | Redis port (string type). |
| `redis_auth` | `""` | Optional Redis auth password (sensitive). |

### Group 16 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES` | Fixed at PostgreSQL — do not change. |
| `application_database_name` | `gkeapp` | Database name. Immutable after first deploy. |
| `application_database_user` | `gkeapp` | Application user. Immutable after first deploy. |
| `db_name` | `moodle` | Moodle-specific database name alias; keep consistent with `application_database_name`. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `moodle` | Moodle-specific user alias; keep consistent with `application_database_user`. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | Generated password length. |
| `enable_auto_password_rotation` | `false` | Zero-downtime DB password rotation. |

### Group 17 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise to 30–90 for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` | restore options | Restore from a backup on deploy. |

### Group 18 — Custom SQL Scripts

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — run SQL from a GCS bucket after provisioning. Use
this to run additional PostgreSQL extensions or seed data. See
[App_GKE](App_GKE.md).

### Group 19 — Custom Domain, Static IP & Networking

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provision Ingress for custom hostnames + managed certificate (required for correct Moodle `wwwroot`). |
| `application_domains` | `[]` | Hostnames to serve. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |

### Group 20 — Identity-Aware Proxy (IAP)

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in in front of Moodle. |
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
| `service_url` | URL to reach Moodle. |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` | Application database name. |
| `database_user` | Application database user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint (via the Auth Proxy) / port. |
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `nfs_server_ip` | Private IP of the Filestore NFS server (sensitive). |
| `nfs_mount_path` | Container path where the NFS share is mounted. |
| `nfs_share_path` | Export path on the NFS server. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `initialization_jobs` / `db_import_job` / `nfs_setup_job` | Names of the setup and (optional) import/NFS jobs. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details (repo, trigger, registry). |
| `kubernetes_ready` | Whether the cluster/workload is ready. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |
| `admin_password_secret` | Secret Manager secret holding the generated password of the Moodle administrator (username \"admin\"). Read it with: `gcloud secrets versions access latest --secret=<this value>` |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `database_type` | `POSTGRES` | Critical | Moodle requires PostgreSQL; `MOODLE_DB_TYPE = "pgsql"` is hardcoded — any other engine breaks startup. |
| `enable_nfs` | `true` | Critical | Moodle has no other place for its uploaded files. Without it the deployment is refused. |
| `application_database_name` / `db_name` | set once, keep consistent | Critical | Immutable after first deploy; renaming recreates the DB and destroys data. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. |
| `quota_memory_requests` / `_limits` | binary units | Critical | Bare integers are bytes and block all pod scheduling. |
| `enable_redis` | `true` | High | With >1 replica, isolated per-pod caches cause PHP session inconsistency. |
| `redis_host` | `""` (NFS) or explicit | High | No valid endpoint if Redis is on but NFS is off and no host is set. |
| `memory_limit` | `4Gi` | High | Too little memory causes PHP OOM during course imports or large file uploads. |
| `session_affinity` | `ClientIP` | High | Without stickiness, multi-replica Moodle logins lose session state. |
| `min_instance_count` | `1` for production | High | `0` can leave the Cloud Scheduler cron job with no pod to deliver to during scale-to-zero periods. |
| `enable_custom_domain` | `true` (default) | High | Without a stable URL, Moodle's `wwwroot` resolves to a transient pod IP, breaking absolute links and file paths. |
| `nfs_mount_path` | `/mnt/nfs` | High | Must match `MOODLE_DATA_DIR`; changing after first deploy moves the data root and breaks the installation. |
| `enable_iap` / `enable_cloud_armor` | enable for admin-facing | Medium | The admin UI is otherwise publicly reachable. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |
| `pdb_min_available` vs `min_instance_count` | leave headroom | Medium | `1`/`1` can stall node upgrades (single pod cannot be evicted). |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_GKE](App_GKE.md)**. Moodle-specific shared configuration is described in
**[Moodle_Common](Moodle_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Moodle on GKE Autopilot](../labs/Moodle_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Moodle on Google Cloud Run](Moodle_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [Moodle Common — Shared Application Configuration](Moodle_Common.md) — the configuration shared by both deployment targets.
