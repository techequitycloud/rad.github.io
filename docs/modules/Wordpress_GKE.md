---
title: "WordPress on GKE Autopilot"
description: "Configuration reference for deploying WordPress on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# WordPress on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Wordpress_GKE.png" alt="WordPress on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

WordPress is the world's most popular content management system, powering over 43% of all websites globally. This module deploys WordPress on **GKE Autopilot** on top of the [App_GKE](App_GKE.md) foundation, which provisions and manages the shared Google Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services WordPress uses and how to explore and operate them from the Google Cloud Console and the command line. For the mechanics that are common to every GKE application — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the deployment lifecycle — refer to the [App_GKE foundation guide](App_GKE.md) rather than repeating them here.

---

## What WordPress costs on RAD, and how that compares

**Running WordPress on GKE Autopilot pods in your own Google Cloud project costs about $110.13/month in Google Cloud charges**, on top of a one-off 175-credit RAD module fee charged once at deploy time. WordPress needs a MySQL database and a shared NFS/cache file server for uploads and sessions, which together are most of the $110.13 above. In a RAD-managed project the module fee drops to 157.5 credits (10% lower) and the running cost is metered hourly in credits instead of billed directly by Google — see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below for the one RAD-managed advantage a self-hosted VPS cannot match — or see the [Cloud Run guide](Wordpress_CloudRun.md) for the lower-cost option.

### What you pay on RAD

| | Own project | RAD-managed project |
|---|---|---|
| Module fee (one-off) | 175 credits | 157.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | $110.13/month, billed by Google at list price | ~129 credits/day, metered at list price plus RAD's margin |

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| GKE Autopilot pod, 1x vCPU / 2 GiB | $39.68 |
| Cloud SQL for MySQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | $51.02 |
| NFS/cache file server (small VM) | $13.43 |
| Cloud NAT and networking | $5.00 |
| Cloud Storage (add-ons, backups) | $1.00 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **$110.13** |

*The GKE cluster management fee is excluded from the total above because it is shared across every GKE app in the project — $0 if this is the only one, otherwise roughly $73/month split across however many you run.*

### How it compares

- WordPress.com, run by Automattic, is the official hosted version of the same software: its [pricing page](https://wordpress.com/pricing/) (checked 8 October 2026) lists Personal at $4/mo, Premium at $8/mo, Business at $25/mo and Commerce at $45/mo on monthly billing (cheaper on annual terms) — all under RAD's $110.13/month running cost, but on a shared multi-tenant platform with plugin/theme restrictions below the Business tier.
- RAD's module instead gives you a dedicated Cloud Run service, your own Cloud SQL database and full plugin/theme freedom from the start, which is what the extra cost above WordPress.com buys.
- A bare-VPS alternative also works: a DigitalOcean or Hetzner 2 vCPU/4GB box at about $24/mo, or a GCP Compute Engine e2-standard-2 at about $49/mo, can self-host WordPress and MySQL together — cheaper than either RAD or WordPress.com in cash terms, with none of the managed backups, patching or monitoring either provides.

### Pause it for free: delete a RAD-managed project, restore it when you need it

This is the headline advantage of a RAD-managed project, and it costs nothing while paused.
Deleting a RAD-managed project unlinks its billing first, then asks Google to delete the
project outright — Google's own 30-day recoverable soft delete. Unlike deleting one module,
this does **not** tear down Cloud SQL, any VM, or the compute resource one by one: the whole
project simply stops, and nothing is charged while it waits, because billing is already
unlinked.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

Restoring, within 30 days and only by the project's owner, asks Google to undelete the
project and reattaches its billing account, then asks you to run Update on each deployment to
confirm everything came back. Because nothing was individually destroyed, that Update finds
the same resources already there — it is a check, not a rebuild, and an Update never charges
the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.

What this needs: you must own the project (not one RAD only manages billing for), you must
restore it yourself within 30 days — after that Google deletes it for good — and restoring is
admitted like creating a new project, so your purchased credit balance must still clear the
tier's floor (100 credits for the sandbox tier most study/demo use fits). Google says most
services are fully working again within 36 hours of a restore.

One real gap: nightly backups are written to a bucket inside the project, and that bucket keeps
deleted objects for only 7 days (Cloud Storage soft delete, as the module sets it), so do not count
on it once you delete the project — even though the project itself is recoverable for 30 days. If
you've customised WordPress and want to keep that work, copy a backup out (to Google Drive, or a
bucket outside the project) before deleting. For a default install with nothing irreplaceable in it,
this does not matter.

### Pay only while you use it, the other way: delete and redeploy

In your own project, or once 30 days have passed on a RAD-managed one, there is no free pause —
deleting removes the resources for good, and bringing WordPress back means redeploying from
scratch. That costs 175 credits (the module fee; builds are included).

Deleting only saves money once WordPress would otherwise sit unused long enough to clear that
redeploy cost against its own running cost — for WordPress, that's about 5 days or more.
Most of this running cost is usually the database and any shared file/cache VM — those stop only once nothing else in the project uses them, so deleting this app while something else shares the project saves only its own compute share.

Keep data first: nightly backups go to a bucket inside the deployment and are deleted with it,
so copy the latest backup out before deleting if you want to keep it.

### Lab sessions and Managed Environments

Lab sessions, for training: a trainer runs a session for a class. Each participant gets the
app in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the
trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own.
Everything is deleted when the session ends and unused credits go back to the trainer.

Managed Environments, for consultancies: a partner runs the app for a client from a
ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low,
billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the
partner hands the project over and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR,
by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; [radmodules.dev/pricing](https://radmodules.dev/pricing) for RAD's own fees and daily-credit estimates; [Google's project delete/restore documentation](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore claims. WordPress.com plan prices from [wordpress.com/pricing](https://wordpress.com/pricing/), checked 8 October 2026.

## 1. Overview

WordPress runs as a PHP/Apache web workload. The deployment wires together a focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | PHP/Apache pods, 1 vCPU / 2 GiB by default, horizontally autoscaled |
| Database | Cloud SQL for MySQL 8.0 | Required — WordPress does not support PostgreSQL |
| Shared files | Filestore (NFS) | `wp-content` directory (uploads, plugins, themes) shared across all replicas |
| Object storage | Cloud Storage | A dedicated `wp-uploads` media bucket |
| Cache | Redis | Endpoint supplied by default; used only after you install an object-cache plugin |
| Secrets | Secret Manager | Auto-generated database password and eight WordPress authentication keys and salts |
| Ingress | Cloud Load Balancing | External LoadBalancer, optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **MySQL 8.0 is mandatory.** The database engine is fixed; selecting PostgreSQL or `NONE` breaks startup.
- **NFS is required for a functional site.** WordPress stores uploaded media, installed plugins, and active themes under `wp-content/`. Without a shared NFS volume, each pod has an isolated and ephemeral `wp-content` — plugins are lost on restart and replicas serve different versions of the site.
- **Upgrade WordPress with `application_version`, not from its admin page.** WordPress core lives on the container's own disk; only `wp-content` is on the shared volume. A core update made inside WordPress would be undone by the next restart, while its database stays upgraded. The module therefore turns core updates off inside WordPress, automatic and manual, and says so on **Dashboard → Updates**. Plugin, theme and translation updates still work there and are kept.
- **You are responsible for security releases of WordPress itself.** They no longer install by themselves. When [wordpress.org](https://wordpress.org/news/category/releases/) announces one, set `application_version` to that exact release (for example `7.2`) and apply; the image is rebuilt and the site restarts on it. Never set an older release than the one the site already ran. To go back to WordPress's own update behaviour, set `WORDPRESS_ALLOW_CORE_UPDATES = "true"` in `environment_variables`, knowing that updates then last only until the next restart.
- **Redis: keep it reachable once a cache plugin is enabled.** With *Redis Object Cache* enabled, WordPress shows an error page if Redis cannot be reached. Disable the cache in the plugin, or delete `wp-content/object-cache.php`, before removing Redis. Keys are prefixed per installation and *Flush Cache* clears only this site's keys, so sites and other applications can share one Redis. Other object-cache plugins were not tested and may clear all of it.
- **The database upgrade is WordPress's own step.** After a new release is deployed, WordPress upgrades its tables when an administrator next opens `/wp-admin` and confirms *Update WordPress Database*. The `db-init` job only creates the database and user.
- **Eight WordPress authentication keys and salts are auto-generated** and stored in Secret Manager; you never set them in plain text.
- **A Redis endpoint is configured by default, but caching needs a plugin.** Install and enable an object-cache plugin to use it. Requires a Redis host to be reachable (defaults to the NFS server IP when `redis_host` is left empty).
- **Session affinity is `ClientIP`.** WordPress uses PHP sessions for the admin panel; requests from a browser must be pinned to one pod.
- **The startup probe is TCP, not HTTP.** WordPress may not yet respond to HTTP requests during database initialisation on first boot; a TCP probe only checks that Apache's port is open.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the WordPress workload

WordPress pods are scheduled on Autopilot, which bills for the CPU/memory the pods actually request. Horizontal Pod Autoscaling sizes the deployment between the minimum and maximum replica counts.

- **Console:** Kubernetes Engine → Workloads → select the WordPress workload to see pods, revisions, and events. Kubernetes Engine → Services & Ingress shows the external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type (Deployment vs StatefulSet) are managed.

### B. Cloud SQL for MySQL 8.0

WordPress stores all site data (posts, users, settings, comments) in a managed Cloud SQL for MySQL 8.0 instance. Pods reach it privately through the **Cloud SQL Auth Proxy** sidecar over a Unix socket, so no public IP is exposed. On first deploy an initialisation Job creates the application database and user.

- **Console:** SQL → select the instance for connections, backups, flags, and metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database name, user, and the Secret Manager secret holding the password are all surfaced in the [Outputs](#5-outputs). For the connection model, automated backups, and password rotation, see [App_GKE](App_GKE.md).

### C. Filestore (NFS) and Cloud Storage

WordPress's `wp-content` directory is mapped onto a **Filestore (NFS)** share mounted into every pod so all replicas share the same plugins, themes, and uploaded media. A dedicated **Cloud Storage** bucket (`wp-uploads`) is also provisioned for media assets; the workload service account is granted access automatically.

- **Console:** Filestore → Instances for the NFS share; Cloud Storage → Buckets for the media bucket.
- **CLI:**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<media-bucket>/          # bucket name is in the Outputs
  # Confirm the NFS share is mounted inside a pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- df -h | grep -i nfs
  # Confirm PHP limits (useful for diagnosing upload failures):
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- php -r "
    echo 'memory_limit: ' . ini_get('memory_limit') . PHP_EOL;
    echo 'upload_max_filesize: ' . ini_get('upload_max_filesize') . PHP_EOL;
    echo 'post_max_size: ' . ini_get('post_max_size') . PHP_EOL;
  "
  ```

See [App_GKE](App_GKE.md) for NFS provisioning, GCS Fuse, and CMEK options.

### D. Redis object cache

The module supplies a Redis endpoint (`WP_REDIS_HOST`, `WP_REDIS_PORT`) and the PHP `redis` extension, but **WordPress caches nothing in Redis until you install and enable an object-cache plugin**, for example *Redis Object Cache*. When `redis_host` is left empty and NFS is enabled, the NFS server IP is used as the Redis endpoint (the default shared deployment model).

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  # From inside a WordPress pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- \
    sh -c 'redis-cli -h $WP_REDIS_HOST -p $WP_REDIS_PORT ping'
  ```

### E. Secret Manager

The WordPress database password and the eight WordPress authentication keys and salts are stored as Secret Manager secrets and injected into pods at runtime; plaintext values never appear in configuration or Terraform state.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  # List all secrets belonging to this deployment:
  gcloud secrets list --project "$PROJECT" --filter="name~<resource-prefix>"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

The database password secret name is in the [Outputs](#5-outputs). See [App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### F. Networking & ingress

By default the workload is exposed through an external Cloud Load Balancing IP. A custom domain with a Google-managed certificate can be enabled, and a static IP can be reserved so the address survives redeploys.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and static IP details.

### G. Cloud Logging & Monitoring

Pod stdout/stderr flow to Cloud Logging; GKE and Cloud SQL metrics flow to Cloud Monitoring. Optional uptime checks and alert policies are available.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. WordPress Application Behaviour

- **First-deploy database setup.** An initialisation Job using the `mysql:8.0-debian` image creates the WordPress database and user and grants privileges before the application starts. It runs on **every** `tofu apply` because it is idempotent — it safely skips steps that are already complete.
- **Authentication keys and salts.** Eight 64-character WordPress security secrets (auth key, secure auth key, logged-in key, nonce key, and their corresponding salts) are generated automatically on first deploy and stored in Secret Manager. Rotating these secrets immediately invalidates all active browser sessions — every logged-in user will be signed out.
- **PHP configuration baked at build time.** `php_memory_limit`, `upload_max_filesize`, and `post_max_size` are applied to the container image at Cloud Build time. Changing them triggers a new image build and rolling update.
- **WordPress table prefix.** `WORDPRESS_TABLE_PREFIX` is set to `wp_` automatically. Override via `environment_variables` only when migrating an existing database with a non-standard prefix.
- **Probe behaviour.** The startup probe uses TCP (port open check) rather than HTTP to avoid failures during WordPress's database initialisation phase. The liveness probe polls `/wp-admin/install.php` — which returns HTTP 200 whether WordPress is freshly installed or already configured — with a 300-second initial delay to allow the `db-init` job to complete. Do not reduce `failure_threshold` below 10 for the startup probe on production deployments.
- **WP_HOME and WP_SITEURL.** Both constants are set at runtime from the platform-injected `GKE_SERVICE_URL`, so they take precedence over the `siteurl`/`home` rows WordPress stored at install time. If the Gateway address changes, the site follows it instead of redirecting to a stale host.
- **Scheduled tasks.** WordPress's built-in `wp-cron` pseudo-cron relies on site traffic to trigger. For production sites with consistent uptime requirements, disable `wp-cron` in `wp-config.php` and schedule `wp cron event run --due-now` as a `cron_jobs` entry.

  Inspect scheduled tasks:
  ```bash
  kubectl get cronjobs -n "$NAMESPACE"
  kubectl get jobs -n "$NAMESPACE" --sort-by=.metadata.creationTimestamp
  ```

### After a restore into a new site: pictures and links in old posts

Without a domain of your own, a new site has a new address. The restored site itself uses it, but
WordPress stores complete addresses inside posts, so the pictures and links in posts written before the
restore still point to the **old** site. Everything looks right as long as the old site runs. On the day it
is deleted, those pictures disappear, although the files are on the new site too. With your own domain, set
on the new site, nothing has to be done.

Before you delete the old site:

1. Take a backup of the new site.
2. In its admin pages, add the plugin **Better Search Replace** and activate it.
3. Open **Tools → Better Search Replace**. Search for the old address, for example
   `https://OLD-ADDRESS`, and replace it with the new one, both without a slash at the end. Select all tables.
4. Run it once with **Run as dry run** ticked and look at the number of places found, then without.
5. Open a few old posts and look where their pictures come from.

Do not replace the address with plain SQL: WordPress keeps some settings as lists that contain the length of
each text, and such a list is lost when the length changes. The plugin rewrites them correctly.

### Setting up a new site: the setup password

WordPress has no administrator until someone completes its setup page, and whoever does that owns the site. So this module asks
for a **setup password** first. You need it once:

1. Read the secret that the output `setup_password_secret` names (it ends in `-setup-password`), for example in the Google Cloud
   console under **Secret Manager**.
2. Open `/wp-admin/install.php` on your site, enter the setup password, and choose your own administrator name and password.

Sites that are already set up need nothing and notice nothing. The page also asks for the password if the database is empty for a
moment, for example during a restore. This protection is part of the image this module builds; an image of your own does not have it.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings specific to or notable for WordPress are listed; every other input is inherited from [App_GKE](App_GKE.md) with its standard behaviour and defaults.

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
| `application_name` | `wordpress` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `Wordpress` | Friendly name shown in the Console. |
| `application_description` | `Wordpress CMS on GKE` | Workload description annotation. |
| `application_version` | `latest` | WordPress release to build. `latest` installs the release this module is tested with (7.2); set an exact version (e.g. `7.2`) to choose your own. |
| `php_memory_limit` | `512M` | PHP `memory_limit` baked into the container image at build time. Increase for heavy plugin workloads (e.g. WooCommerce, Elementor). |
| `upload_max_filesize` | `64M` | Maximum size of a single file upload. Must be ≤ `post_max_size`. |
| `post_max_size` | `64M` | Maximum size of all POST data in a single HTTP request. Must be ≥ `upload_max_filesize`. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `1000m` | CPU per pod; 1 vCPU is sufficient for typical sites. |
| `memory_limit` | `2Gi` | Memory per pod; 2 GiB recommended for WordPress with plugins. |
| `min_instance_count` | `1` | Minimum replicas. Keep ≥ 1 to avoid cold-start latency. |
| `max_instance_count` | `1` | Maximum replicas. Increase only after verifying all installed plugins handle concurrent pod access correctly. |
| `container_port` | `80` | WordPress/Apache listens on port 80. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar for socket connections. Required. |
| `enable_vertical_pod_autoscaling` | `false` | Let Autopilot tune resource requests automatically. |

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. `WORDPRESS_TABLE_PREFIX`, `WORDPRESS_DEBUG`, and Redis vars are set automatically. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. Eight WordPress auth secrets are injected automatically. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | How the Service is exposed. |
| `session_affinity` | `ClientIP` | Sticky routing required for WordPress PHP sessions in the admin panel. |
| `workload_type` | `null` | Auto-resolves to StatefulSet when per-pod storage is enabled. |
| `network_tags` | `['nfsserver']` | Node/pod tags; `nfsserver` is required for NFS connectivity. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |

### Group 7 — StatefulSet

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Enable per-pod PVCs when using StatefulSet. |
| `stateful_pvc_size` | `10Gi` | Storage size per PVC. WordPress media libraries grow quickly — plan for 50–200 GiB on active sites. |
| `stateful_pvc_mount_path` | `/data` | Container path for the per-pod PVC. |
| `stateful_pvc_storage_class` | `standard-rwo` | Kubernetes StorageClass for PVCs. |

### Group 8 — Resource Quota

| Variable | Default | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Cap namespace CPU/memory/object counts. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Must use binary units (`4Gi`, `8192Mi`)** — bare integers are read as bytes and block all scheduling. |

### Group 9 — Reliability Policies

| Variable | Default | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `false` | Protect availability during node upgrades. The default is `false` because the default `max_instance_count` is 1; enable only when running multiple replicas. |
| `pdb_min_available` | `1` | Raise `min_instance_count` above 1 to leave eviction headroom. |
| `enable_topology_spread` | `false` | Spread pods across zones for multi-replica deployments. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | TCP, 30s delay, threshold 20 | TCP probe on port 80 — avoids HTTP failures during database initialisation on first boot. Do not reduce `failure_threshold` below 10. |
| `liveness_probe` | HTTP `/wp-admin/install.php`, 300s delay | HTTP probe; 300-second initial delay accommodates the `db-init` job. |
| `uptime_check_config` | disabled | Optional Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Optional metric alert policies. |

### Group 11 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` job. Jobs you add run alongside the built-in ones; a job with the same name replaces the built-in one. |
| `cron_jobs` | `[]` | Recurring scheduled tasks. Use to replace `wp-cron` with a dedicated schedule for reliable WordPress cron execution. |

### Group 12 — CI/CD & GitHub Integration

Standard App_GKE Cloud Build / Cloud Deploy integration — see
[App_GKE](App_GKE.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `true` | Shared Filestore volume for WordPress `wp-content` (keep enabled). |
| `nfs_mount_path` | `/var/www/html/wp-content` | Mount path inside the container. WordPress reads and writes `wp-content` here directly. |

### Group 14 — Cloud Storage & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provision the `wp-uploads` media bucket. |
| `storage_buckets` | `[{name_suffix="data"}]` | Additional buckets. |
| `gcs_volumes` | `[]` | GCS Fuse mounts. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 15 — Redis Cache

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `true` | Use Redis for WordPress object caching. |
| `redis_host` | `""` | Leave empty to use the NFS server IP (default shared model); set explicitly for a dedicated Memorystore instance. |
| `redis_port` | `6379` | Redis port. |
| `redis_auth` | `""` | Optional Redis auth password (sensitive). |

### Group 16 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `null` (resolved to `MYSQL_8_0` by Wordpress_Common) | Fixed — do not change. WordPress requires MySQL. |
| `application_database_name` | `wp` | Database name. **Immutable after first deploy.** |
| `application_database_user` | `wp` | Application user. **Immutable after first deploy.** |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` | `false` | Zero-downtime DB password rotation. |

### Group 17 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise to 30–90 for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore from a backup on deploy. Note: this module uses `backup_file` (filename within the GCS backup bucket), not `backup_uri`. **Restores only into an empty database,** so restore into a new site. On a site with data the import stops, nothing is changed, and the update fails; the error in the job's log names the one-time permission that replaces the data on purpose. |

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
| `enable_iap` | `false` | Require Google sign-in in front of WordPress. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Required when IAP is enabled (sensitive). |
| `iap_support_email` | `""` | Shown on the OAuth consent screen. Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

> A person allowed into one app with IAP also passes the Google sign-in of the other apps with IAP in the same project:
> have only one per project, or the same people in all. More in [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Group 21 — Cloud Armor

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attach a Cloud Armor (WAF) policy to the Ingress backend. Strongly recommended — WordPress login pages are prime targets for brute-force attacks. |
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

These values are returned on a successful deployment and are the quickest way to locate and explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Kubernetes Service name. |
| `namespace` | Namespace the workload runs in. |
| `service_cluster_ip` | In-cluster ClusterIP. |
| `stage_service_cluster_ips` | Map of ClusterIPs for Cloud Deploy stage services. |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `service_url` | URL to reach WordPress. |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` | Application database name. |
| `database_user` | Application database user. |
| `setup_password_secret` | Secret with the setup password, needed once to set up a new site. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint (127.0.0.1 via the Auth Proxy) / port. |
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `initialization_jobs` / `db_import_job` | Names of the setup and (optional) import jobs. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | CI/CD status and details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `kubernetes_ready` | Whether the cluster/workload is ready. On a first apply of a new inline cluster this is `false` — run apply a second time to complete the deployment. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `database_type` | `MYSQL_8_0` (auto-set) | Critical | WordPress requires MySQL; PostgreSQL/`NONE` breaks startup. |
| `enable_nfs` | `true` | Critical | Without shared storage, plugins/themes/uploads are isolated per pod and lost on restart; multi-replica deployments serve inconsistent site versions. |
| `application_database_name` / `_user` | set once | Critical | Immutable after first deploy; renaming recreates the DB/user and destroys all WordPress data. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` in the GCS bucket fails the import job. **Restores only into an empty database,** so restore into a new site. On a site with data the import stops, nothing is changed, and the update fails; the error in the job's log names the one-time permission that replaces the data on purpose. |
| `quota_memory_requests` / `_limits` | binary units | Critical | Bare integers are bytes and block all scheduling. |
| `container_image_source` | `custom` | High | The custom WordPress image wires the Cloud SQL socket, database settings and PHP limits. Using `prebuilt` with the vanilla WordPress image breaks Cloud SQL socket connectivity. |
| `nfs_mount_path` | `/var/www/html/wp-content` (do not change) | High | The share is mounted directly over `wp-content`. Any other path leaves uploads, plugins and themes on the container's own disk, and they are lost on restart. |
| `memory_limit` | `2Gi` | High | WordPress with popular plugins (WooCommerce, Elementor) requires at least 2 GiB; insufficient memory causes PHP fatal errors. |
| `session_affinity` | `ClientIP` | High | Without stickiness, admin users are logged out on every request that lands on a different pod. |
| `enable_redis` | `true` | Medium | With multiple replicas, isolated per-pod in-memory caches cause redundant database queries. |
| `redis_host` | `""` (NFS IP) or explicit | High | No valid Redis endpoint if Redis is on, NFS is off, and no host is set. |
| `enable_cloud_armor` | enable for public sites | High | WordPress login pages (`/wp-login.php`, `xmlrpc.php`) are prime brute-force targets. |
| `php_memory_limit` | `512M` | Medium | Must be within `memory_limit`; too low causes plugin activation failures and white screens of death. |
| `min_instance_count` | `1` | Medium | `0` causes 30–60 second cold starts and potential visible errors for the first visitor after idle. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for e-commerce or content-heavy sites; one week of posts/orders lost. |
| `stateful_pvc_size` | `10Gi` (raise for prod) | Medium | WordPress media libraries grow quickly; plan for 50–200 GiB for active sites. |
| `enable_network_segmentation` | enable for shared clusters | Medium | Without NetworkPolicy, any pod in the cluster can reach WordPress pods directly. |
| `pdb_min_available` vs `min_instance_count` | leave headroom | Medium | `1`/`1` can stall node upgrades (single pod cannot be evicted). |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_GKE](App_GKE.md)**. WordPress-specific application configuration shared with the
Cloud Run variant is described in **[Wordpress_Common](Wordpress_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: WordPress on GKE Autopilot](../labs/Wordpress_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [WordPress on Google Cloud Run](Wordpress_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [WordPress Common — Shared Application Configuration](Wordpress_Common.md) — the configuration shared by both deployment targets.
