---
title: "Matomo on GKE Autopilot"
description: "Configuration reference for deploying Matomo on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Matomo on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Matomo_GKE.png" alt="Matomo on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Matomo is the leading open-source web analytics platform and a privacy-focused,
self-hosted alternative to Google Analytics — no data sampling, GDPR/CCPA-friendly
tracking, heatmaps, session recordings, A/B testing, and funnel analytics, with 100%
ownership of the collected data. This module deploys Matomo on **GKE Autopilot** on
top of the [App_GKE](App_GKE.md) foundation, which provisions and manages the shared
Google Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services Matomo uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics that are
common to every GKE application — Workload Identity, ingress, autoscaling, CI/CD,
Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the
deployment lifecycle — refer to the [App_GKE foundation guide](App_GKE.md) rather
than repeating them here.

---

## What Matomo costs on RAD, and how that compares

**Matomo on RAD's GKE Autopilot module costs about US$110 a month in your own project, with no per-pageview fee.** RAD charges 110 credits once per deployment in your own project (99 credits, 10% lower, in a project RAD manages). Builds are included in the price. The same app also deploys on Cloud Run for about US$84 a month — see the [Cloud Run guide](Matomo_CloudRun.md) for the lower-cost option. If you only need it occasionally, a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that monthly figure becomes a few dollars instead — see **Pause it for free**, below.


### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 110 credits (US$11.00 at the top-up price) | 99 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$110 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **129 credits a day**, about 3,870 a month (about US$387 at the top-up price; estimated from Google list prices, and including the cluster fee) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

**Why the two columns differ.** The RAD-managed figure includes the GKE cluster's management fee (about US$73 a month) and the project's shared foundation. In your own project, Google's free tier covers the management fee of one cluster per billing account, which the own-project figure assumes. It is estimated from Google's list prices, because there is not yet enough RAD-managed GKE history to measure it, so the deploy confirmation does not quote it. A second GKE application in the same RAD-managed project shares the cluster and adds only its own pods.

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 1x vCPU / 2 GiB | US$40 |
| Cloud SQL for MySQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51 |
| NFS/cache file server (small VM) | US$13 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| GKE cluster management fee | shared across every GKE app in the project; US$0 if this is your only cluster, else ~US$73 |
| **Total** | **about US$110** |

### How it compares

- Matomo's own hosted "Matomo Cloud" offers paid plans, but its price depends on a
  traffic-tier selector with no fixed figure published, so no single number can be quoted
  reliably here — check [matomo.org/pricing](https://matomo.org/pricing) for your own traffic
  volume before comparing.
- **Google Analytics is free**, which is the real alternative most sites start from. RAD's
  Matomo module costs about US$110 a month in your own project, and the case for
  paying for it is not price — it is owning 100% of your visitor data, with no sampling and no
  data shared with Google, which matters for GDPR/CCPA-sensitive sites.
- Self-managed comparison: at 1 vCPU / 2 GiB with a MySQL database,
  a Hetzner CPX22 or DigitalOcean 2 vCPU/4 GB droplet (~US$24/month) is in range, plus you run
  MySQL, backups and upgrades yourself.


### Pause it for free: delete a RAD-managed project, restore it when you need it

If Matomo runs in **a project RAD manages for you**, you have a second option that goes
well beyond scaling to zero: **delete the whole project, and restore it within 30 days for
close to nothing.** This suits Matomo you only need occasionally — evaluating it, a demo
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
- **So a month of occasional use can cost a few dollars, not the US$387 a month of keeping it running.**
  Deploy Matomo, use it for a while, delete the project. Restore it next time you need it,
  confirm with Update, and delete it again when you're done. You pay only for the module fee once and whatever time it was actually live.
- **What this needs.** You must own the project (not one RAD only manages billing for), and
  you restore it yourself within the 30 days — after that, Google deletes it for good.
  Restoring is admitted like creating a new project: your purchased credit balance must still
  clear the tier's floor (100 credits for the sandbox tier most evaluation use fits). Google
  says most services are fully working again within 36 hours of a restore.
- **One real gap: nightly backups do not survive.** Backups and other generated files are written to
  a bucket inside the project, and that bucket keeps deleted objects for only 7 days (Cloud Storage
  soft delete, as the module sets it), so do not count on it once you delete the project — even
  though the project itself is recoverable for 30 days. If you have customised Matomo and want to
  keep that work, copy a backup out (to Google Drive, or a bucket outside the project) before you
  delete. For a default installation with nothing irreplaceable in it, this does not matter.


### Pay only while you use it, the other way: delete and redeploy

The option above only applies to a RAD-managed project; **in your own project, or once the
30-day window has passed, the way to stop paying is to delete the deployment and deploy it
again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included) — 110 credits (US$11.00) in total. Deleting saves money
  only once Matomo would otherwise sit unused long enough to clear that redeploy cost
  against its own running cost — about **4 days or more**, both in your own project
  (about US$3.67 a day) and in a RAD-managed one (129 credits a day).
- **Most of the running cost is usually shared.** For Matomo that is the database and the shared file/cache VM. They stop only when nothing else in the project uses them, so deleting this app while something else shares the project saves only this app's own compute part.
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


**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; RAD fees and the daily-credit estimate from [radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanics and what it says about Cloud Storage objects without soft delete. Prices change; check each source before relying on a figure.


## 1. Overview

Matomo runs as a single PHP/Apache web workload built from the official
Matomo image with this module's start script. The deployment wires together a focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | PHP/Apache pods (`matomo:<application_version>`) on port 80, 1 vCPU / 2 GiB by default |
| Database | Cloud SQL for MySQL 8.0 | Required — the engine is fixed at `MYSQL_8_0` |
| File persistence | Cloud Filestore (NFS) | Matomo's document root (`/var/www/html`) persists here, shared across pods |
| Cache | Redis (NFS-VM co-hosted or Memorystore) | Optional object cache; connectivity only — see [Section 6](#6-configuration-pitfalls--sensible-defaults) |
| Object storage | Cloud Storage | A `data` bucket provisioned automatically |
| Secrets | Secret Manager | Database password, first owner's password and configuration key, all generated |
| Ingress | Cloud Load Balancing | External LoadBalancer with a reserved static IP; optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **MySQL 8.0 is mandatory.** The database engine is fixed by the shared
  application layer (`Matomo_Common` hard-codes `database_type = "MYSQL_8_0"`);
  other engines are not supported.
- **The image is built by Cloud Build** from the official
  `matomo:<application_version>` image. It adds a start script that installs,
  updates and repairs the site and keeps the web installer closed.
- **Cloud SQL is reached via the Auth Proxy sidecar on loopback.** GKE injects
  `enable_cloudsql_volume = true` by default; a cloud-sql-proxy sidecar listens
  on `127.0.0.1:3306`, and the platform maps the deployment-scoped DB
  credentials onto `MATOMO_DATABASE_HOST`/`USERNAME`/`DBNAME`/`PASSWORD`.
- **NFS is enabled by default** (`enable_nfs = true`, mounted at
  `/var/www/html`), persisting Matomo's config (`config.ini.php`), installed
  plugins, and generated assets. The start script copies Matomo to an empty
  volume.
- **Single replica by default.** `min_instance_count = 1`, `max_instance_count
  = 1`. `session_affinity = ClientIP` keeps a client's requests on the same
  pod; the NFS-backed workload deploys with the `Recreate` update strategy so
  a rolling update never runs two pods against the same NFS volume and shared
  DB simultaneously.
- The database password, the first owner's password and the key of the configuration copy are generated automatically and stored in Secret Manager.
- **Redis connectivity is wired but not auto-consumed.** `enable_redis = true`
  by default injects `REDIS_HOST`/`REDIS_PORT` into the pod, but nothing in
  this module edits Matomo's `config.ini.php` `[Cache]` backend — using Redis
  as Matomo's object cache still requires manual post-deploy configuration.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region "$REGION" --project "$PROJECT"`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the Matomo workload

Matomo pods are scheduled on Autopilot, which bills for the CPU/memory the pods
actually request. Because the workload is NFS-backed, the Deployment uses the
`Recreate` strategy (a rolling update would run two pods against the same NFS
volume and shared DB and deadlock).

- **Console:** Kubernetes Engine → Workloads → select the Matomo workload for
  pods, revisions, and events. Kubernetes Engine → Services & Ingress shows
  the external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type
(Deployment vs StatefulSet) are managed.

### B. Cloud SQL for MySQL 8.0

Matomo stores all analytics data (sites, visits, log tables, reports, users)
in a managed Cloud SQL for MySQL 8.0 instance. Pods reach it through the
**Cloud SQL Auth Proxy** sidecar on `127.0.0.1:3306`; no public IP is exposed.
On first deploy the `db-init` job creates the application database, user, and
grants; the `matomo-setup` job then creates the tables.

- **Console:** SQL → select the instance for connections, backups, flags,
  metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database, user, and the Secret Manager secret holding the
password are all in the [Outputs](#5-outputs). See [App_GKE](App_GKE.md) for
the connection model, automated backups, and password rotation.

### C. Cloud Storage & file persistence

A dedicated **Cloud Storage** bucket (default suffix `data`) is provisioned
automatically and the workload service account is granted access. Separately,
Matomo's document root lives on **NFS (Cloud Filestore)** at `/var/www/html`,
shared across pods — config, plugins, and generated report assets persist
there across pod restarts.

- **Console:** Cloud Storage → Buckets; Filestore → Instances.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~-data"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl get pvc -n "$NAMESPACE"
  ```

See [App_GKE](App_GKE.md) for CMEK options and GCS Fuse mounts.

### D. Secret Manager

The database password, the first owner's password (`-admin-password`) and the
key of the configuration copy (`-config-key`) are generated and stored here. On GKE, secrets are
projected into pods via the Secret Store CSI driver.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~matomo"
  gcloud secrets versions access latest --secret=<db-password-secret-name> --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### E. Networking & ingress

By default the workload is exposed through an external Cloud Load Balancing
IP (`service_type = LoadBalancer`, `reserve_static_ip = true` so the address
survives redeploys). A custom domain with a Google-managed certificate can be
enabled.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and static IP
details.

### F. Cloud Logging & Monitoring

Pod stdout/stderr flow to Cloud Logging; GKE and Cloud SQL metrics flow to
Cloud Monitoring. Optional uptime checks and alert policies are available.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Matomo Application Behaviour

- **First-deploy database setup.** The `db-init` job runs a script using
  `mysql:8.0-debian`. It connects to Cloud SQL (via the Auth Proxy sidecar
  socket, falling back to TCP against the private IP), idempotently creates
  the application database and user, grants privileges, verifies the app user
  can connect, then shuts down the proxy sidecar cleanly (`quitquitquit`, so
  the job exits `0` and is not retried under `restartPolicy: OnFailure`). The
  job is safe to re-run (`execute_on_apply = true`, `max_retries = 3`).
- **Installation without the web installer.** The `matomo-setup` job creates the tables, the first owner and a first website named "My website". Sign in as `admin` with the password from the Secret Manager secret that ends in `-admin-password`, then change the password, the e-mail address and the website's name and address. To choose other values before the first deployment, set `MATOMO_ADMIN_USER`, `MATOMO_ADMIN_EMAIL`, `MATOMO_FIRST_SITE_NAME` and `MATOMO_FIRST_SITE_URL` in `environment_variables`. The generated password is used only for a database without tables. A site that already has an owner keeps its users and passwords.
- **The web installer is always closed.** The image answers 503 while `config/config.ini.php` is missing or incomplete. Without this, Matomo shows its installer to every visitor, with a link that deletes all tables.
- **A lost configuration is restored.** Each start keeps an encrypted copy of `config.ini.php` in the database; its key is in the secret that ends in `-config-key`. If the file or the whole shared disk is lost, the next start copies the program again and restores the file. If there is no copy yet, a new file is written: all data stays, but API tokens must be created again, and settings that were only in the old file (mail server, trusted hosts, extra plugins) must be set again.
- **When the start stops.** If the database cannot be reached, a query fails, or the database is empty although the site was installed before, the container stops and changes nothing. The reason is in the log, in lines that start with `[matomo-setup]`.
- **Updates.** Applying a newer `application_version` updates the program on the shared disk and then the database. During the update, which takes a few minutes, the site answers 503 and does not count visits. On the test site the step from 5.14 to 6.0 took seven minutes. A site last updated before 26 December 2026 may answer 500 instead of 503 during its next update; the stored data is not affected. Plugins, logos and settings you added stay. An older release is never installed over a newer one. The next major version (5 to 6) needs `allow_matomo_major_upgrade = true`; check your plugins and back up first. The log shows the time just before each database upgrade, for a point-in-time restore of Cloud SQL.
- **Visitor addresses.** With the default HTTPS address, Matomo stores the address that Google's load balancer reports. A visitor cannot choose it with a forged `X-Forwarded-For` header. Do not add `proxy_client_headers` to `config.ini.php`. **Without HTTPS** (`enable_custom_domain`, `enable_cdn` and `enable_cloud_armor` all `false`), Matomo sees the address of a cluster node instead of the visitor's.
- **Table prefix and adapter are fixed.** `MATOMO_DATABASE_ADAPTER=mysql` and
  `MATOMO_DATABASE_TABLES_PREFIX=matomo_` are set by `Matomo_Common` and are
  not exposed as module variables.
- **NFS-backed rollouts use `Recreate`.** Updates terminate the old pod
  before starting the new one, avoiding two pods deadlocking on the shared
  NFS volume and DB locks.
- **Health probes.** Startup probe is **TCP** on `/` with a generous
  30s initial delay, 15s period, and a 40-attempt failure threshold (~10.5min
  total) — enough for the first copy of the program to the shared disk.
  Liveness probe is **HTTP** `GET /` with a 300s
  initial delay (200 once Matomo is installed).
- **Inspect the init job and running config:**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep MATOMO_DATABASE
  ```
- **Scaling constraint.** Keep `max_instance_count = 1` unless multi-pod
  session/NFS-lock behaviour has been verified — Matomo does not natively
  coordinate archiving/tracking-log writes across replicas sharing one NFS
  volume and one database.
- **Cron/archiving is not wired.** This module does not provision a CronJob
  for Matomo's periodic archive processing (`console core:archive`); if
  scheduled report pre-processing is required, add one via the generic
  `cron_jobs` variable (Group 11) pointing at the deployed image and command.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Matomo are listed; every other input is
inherited from [App_GKE](App_GKE.md) with its standard behaviour and
defaults.

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `matomo` | Base name for resources. Do not change after first deploy. |
| `application_version` | `6-apache` | Tag of the official Matomo image to build on. `6-apache` is the newest Matomo 6, `5-apache` the newest Matomo 5. |
| `allow_matomo_major_upgrade` | `false` | Allows an existing site to move to the next major Matomo version. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `container_image_source` | `custom` | Builds this module's image. `prebuilt` deploys the image in `container_image`; with an empty value or the official Matomo image, this module's image is still used. |
| `container_port` | `80` | Matomo/Apache listens on port 80. |
| `cpu_limit` | `1000m` | CPU limit for the Matomo container. |
| `memory_limit` | `2Gi` | Memory limit; Matomo with common plugins typically needs at least 512Mi. |
| `min_instance_count` | `1` | Keep at 1 to keep the workload reachable. |
| `max_instance_count` | `1` | **Keep at 1** unless multi-pod NFS/session behaviour is verified. |
| `enable_cloudsql_volume` | `true` | Auth Proxy sidecar (loopback) — required on GKE. |
| `php_memory_limit` | `512M` | PHP `memory_limit`; must be ≤ `memory_limit`. Applies only to a `custom` image build. |
| `upload_max_filesize` | `64M` | Max single upload (e.g. log-file import). Must be ≤ `post_max_size`. |
| `post_max_size` | `64M` | Max POST body size. Must be ≥ `upload_max_filesize`. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | External IP for the Matomo UI. |
| `workload_type` | `null` → `Deployment` | Deployment (NFS-backed, `Recreate` strategy). |
| `session_affinity` | `ClientIP` | Sticky routing so a client reaches the same pod. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | TCP `/`, 30s delay, 15s period, 40 failures (~10.5min) | Matomo-specific override with a generous threshold for first-boot NFS population + DB connection. |
| `liveness_probe` | HTTP `/`, 300s delay, 60s period, 3 failures | Confirms Apache/PHP is serving (200 once Matomo is installed). |

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `true` | NFS is on by default so `config.ini.php`, plugins, and generated assets persist and are shared. |
| `nfs_mount_path` | `/var/www/html` | Matomo's document root; the start script copies Matomo to an empty volume. |

### Group 15 — Redis

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `true` | Injects `REDIS_HOST`/`REDIS_PORT` into the pod for use as Matomo's object cache. Connectivity only — see [Section 6](#6-configuration-pitfalls--sensible-defaults). |
| `redis_host` | `""` | Leave blank to default to the NFS server's co-hosted Redis IP; set explicitly for Memorystore. |
| `redis_port` | `6379` | Standard Redis port. |

### Group 16 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `null` → `MYSQL_8_0` (fixed by Matomo_Common) | Only MySQL is supported. |
| `application_database_name` | `matomo` | Database name, injected as `MATOMO_DATABASE_DBNAME`. Immutable after first deploy. |
| `application_database_user` | `matomo` | Application database user, injected as `MATOMO_DATABASE_USERNAME`; password auto-generated in Secret Manager. |

### Group 19 — Custom Domain, Static IP & Networking

| Variable | Default | Description |
|---|---|---|
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |
| `application_domains` | `[]` | Custom hostnames + managed certificate. |

All other inputs follow standard [App_GKE](App_GKE.md) behaviour.

---

## 5. Outputs

These values are returned on a successful deployment and are the quickest way
to locate and explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Kubernetes Service name. |
| `namespace` | Namespace the workload runs in. |
| `service_cluster_ip` | In-cluster ClusterIP. |
| `stage_service_cluster_ips` | Map of ClusterIPs for stage-specific services. |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `service_url` | URL to reach Matomo. |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` / `database_user` | Application database name / user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint (127.0.0.1 via the Auth Proxy) / port. |
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `initialization_jobs` / `db_import_job` | Names of the setup (`db-init`) and (optional) import jobs. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details (repo, trigger, registry). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | CI/CD GitHub details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `kubernetes_ready` | Whether the cluster/workload is ready. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |
| `admin_password_secret` | Secret Manager secret with the generated first password of the administrator (user name: admin). |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service
> degraded) — **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration
> through the [App_GKE](App_GKE.md) foundation engine, which validates values
> *and combinations* at plan time — a `StatefulSet` forced alongside a
> stateless setting, IAP with no authorized identities, `quota_memory_*`
> given as bare integers, an out-of-range `container_port`/
> `backup_retention_days`. Invalid configuration fails the **plan** with a
> clear, named error before any resource is created, so most mistakes below
> are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `enable_backup_import` | `false` unless restoring | Critical | **Restores only into an empty database,** so restore into a new site. On a site with data the import stops, nothing is changed, and the update fails; the error in the job's log names the one-time permission that replaces the data on purpose. |
| `database_type` | `null` (→ `MYSQL_8_0`) | Critical | Matomo requires MySQL/MariaDB; the engine cannot be changed to Postgres. |
| `application_database_name` / `application_database_user` | Set once | Critical | Immutable after first deploy; renaming recreates the DB/user and orphans all analytics data. |
| `enable_nfs` | `true` | High | Without it, plugins and files you added are lost when the pod is replaced. Only `config.ini.php` is restored from the database. |
| `enable_cloudsql_volume` | `true` | High | The Auth Proxy sidecar on `127.0.0.1:3306` is required for DB connectivity on GKE. |
| `max_instance_count` | `1` | High | Scaling beyond 1 without verified shared-storage/session behaviour risks split sessions and NFS/DB lock contention during archive processing. |
| `session_affinity` | `ClientIP` | High | Without stickiness, requests bounce between pods and disrupt the admin UI session. |
| `container_port` | `80` | Critical | Matomo/Apache serves on 80; a mismatch fails every liveness/startup probe and the Deployment never becomes Ready. |
| `memory_limit` | `2Gi` | High | Below roughly 512Mi the PHP/Apache pod OOMs under load, especially during archive/report generation. |
| `quota_memory_requests` / `_limits` | binary units (`4Gi`, `8192Mi`) | Critical | Bare integers are treated as bytes and block all pod scheduling in the namespace. |
| `enable_redis` | `true`, with a real cache backend configured post-deploy | Medium | The env vars alone do not configure Matomo's `[Cache]` backend — leaving Redis "enabled" with no reachable service (e.g. blank `redis_host` and no co-hosted Redis) can surface connection errors without an actual caching benefit. |
| `reserve_static_ip` | `true` | Medium | Without it, the external IP can change across redeploys, breaking DNS and any bookmarked/embedded tracking URLs. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention of historical analytics backups. |
| `startup_probe.failure_threshold` | `40` (~10.5min) | High | A lower value can stop the container during the first copy of the program. The next start copies it again. |

---

For the foundation behaviour referenced throughout — IAM and Workload
Identity, autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP,
Binary Authorization, VPC-SC, backups, and image mirroring — see
**[App_GKE](App_GKE.md)**. Matomo-specific application configuration shared
with the Cloud Run variant is described in
**[Matomo_Common](Matomo_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Matomo on GKE Autopilot](../labs/Matomo_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Matomo on Google Cloud Run](Matomo_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [Matomo Common — Shared Application Configuration](Matomo_Common.md) — the configuration shared by both deployment targets.
