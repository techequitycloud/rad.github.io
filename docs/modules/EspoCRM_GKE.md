---
title: "EspoCRM on GKE Autopilot"
description: "Configuration reference for deploying EspoCRM on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# EspoCRM on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/EspoCRM_GKE.png" alt="EspoCRM on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

EspoCRM is an open-source, GPLv3-licensed Customer Relationship Management (CRM) platform
built on PHP and Apache. This module deploys EspoCRM on **GKE Autopilot** on top of the
[App_GKE](App_GKE.md) foundation, which provisions and manages the shared Google Cloud and
Kubernetes infrastructure.

This guide focuses on the cloud services EspoCRM uses and how to explore and operate them
from the Google Cloud Console and the command line. For the mechanics that are common to
every GKE application — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP,
Binary Authorization, VPC Service Controls, backups, and the deployment lifecycle — refer
to the [App_GKE foundation guide](App_GKE.md) rather than repeating them here.

---

## What EspoCRM costs on RAD, and how that compares

**In a Google Cloud project you own, EspoCRM on RAD's GKE Autopilot module costs about US$110 a month, plus US$11 once per deployment and no per-user licence.** For the lowest cost, the [Cloud Run module](EspoCRM_CloudRun.md) runs the same EspoCRM for about US$84 a month. EspoCRM is a free, open-source CRM that manages accounts, contacts, leads, opportunities and cases. Figures are as at 8 October 2026; sources are listed at the end of this section.

If this runs in a project RAD manages for you, it can be deleted and restored within 30 days at no extra charge instead of sitting there running — so an occasional-use deployment costs a few dollars a month, not the US$387 a month it costs to keep running there. See **Pause it for free**, below.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 110 credits (US$11 at the top-up price) | 99 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$110 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **129 credits a day**, about 3,870 a month (about US$387 at the top-up price; estimated from Google list prices, and including the cluster fee) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

**Why the two columns differ.** The RAD-managed figure includes the GKE cluster's management fee (about US$73 a month) and the project's shared foundation. In your own project, Google's free tier covers the management fee of one cluster per billing account, which the own-project figure assumes. It is estimated from Google's list prices, because there is not yet enough RAD-managed GKE history to measure it, so the deploy confirmation does not quote it. A second GKE application in the same RAD-managed project shares the cluster and adds only its own pods.

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 1 vCPU / 2 GiB, running all the time | US$40 |
| Cloud SQL for MySQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51 |
| NFS/cache file server: a small VM | US$13 |
| Cloud NAT gateway and IP address | US$5 |
| Cloud Storage for add-ons and backups | US$1 |
| **Total** | **about US$110** |


GKE's free tier covers the management fee of one Autopilot or zonal cluster per billing account, so the total above assumes this is that cluster; otherwise add about US$73 a month.

### How it compares

EspoCRM has its own official hosted plan, **EspoCRM Cloud**: EspoCRM's own official hosted plans are £11/user/month (Basic, minimum 3 users), £19/user/month (Enterprise, minimum 5 users) and £49/user/month (Ultimate, minimum 10 users) — read 8 October 2026.

| Option | Per month | Who runs it |
|---|---|---|
| EspoCRM Cloud, Basic (3 users min.) | £33/mo (3 × £11) | EspoCRM |
| EspoCRM Cloud, Enterprise (5 users min.) | £95/mo (5 × £19) | EspoCRM |
| **RAD, GKE Autopilot, your own project** | **US$110**, plus US$11 once | RAD's automation, in your project |
| **RAD, GKE Autopilot, a RAD-managed project** | **about 2,970 credits (US$297)** | RAD |
| RAD, Cloud Run | about US$84; see the [Cloud Run guide](EspoCRM_CloudRun.md) | RAD |

EspoCRM Cloud's price was read from its own pricing page on 8 October 2026 and may have changed since — check the source before relying on the figure.

- **EspoCRM Cloud is the fixed comparison; a self-managed server is the flexible one.** On your own Hetzner or DigitalOcean box (2 vCPU/4GB, about US$24/month) or a GCP Compute Engine e2-standard-2 (2 vCPU/8GB, about US$49/month) you would pay less in cash than either option, but you run the operating system, the database, backups, security patches and upgrades yourself — exactly what RAD's managed Cloud SQL, Secret Manager and monitoring do for you.
- **A cheap server is cheap until something breaks.** On RAD, backups, point-in-time recovery, password rotation through Secret Manager, and logging and monitoring come from Google Cloud by default. On your own server, or on a fixed-price hosted plan with no infrastructure control, each of those is a job someone still has to do or a limit you cannot change.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If EspoCRM runs in **a project RAD manages for you**, you have an option beyond scaling down: **delete the whole project, and restore it within 30 days for close to nothing.** This suits a deployment you only need occasionally — studying for a certification, a demo, a seasonal need — far better than running it continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then asks Google to delete the project. Google does not remove it immediately: it keeps it, recoverable, for 30 days, and because billing is already unlinked, nothing is charged while it waits. Unlike deleting one module, this does not tear down Cloud SQL, the VM or GKE Autopilot one by one — the whole project, and everything in it, simply stops.
- **Restoring is a check, not a rebuild.** Within 30 days, the project's owner can restore it. RAD asks Google to undelete the project and reattaches its billing account, then asks you to run **Update** on each deployment to confirm everything came back. Because nothing was individually destroyed, that Update finds the same resources already there — it is a check, not a rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **So a month of occasional use can cost a few dollars, not the US$387 a month of keeping it running.** Deploy EspoCRM, use it for a session, delete the project. Restore it next time you want it, confirm with Update, and delete it again when you're done. You pay only for the module fee once and whatever hours it was actually live.
- **What this needs.** You must own the project (not a bring-your-own one RAD only manages billing for), and you restore it yourself within the 30 days — after that, Google deletes it for good. Restoring is admitted like creating a new project: your purchased credit balance must still clear the tier's floor (100 credits for the sandbox tier most study/demo use fits). Google says most services are fully working again within 36 hours of a restore.
- **One real gap: nightly backups do not survive.** Backups are written to a bucket inside the project, and that bucket keeps deleted objects for only 7 days (Cloud Storage soft delete, as the module sets it), so do not count on it once you delete the project — even though the project itself is recoverable for 30 days. If you've customised this deployment and want to keep that work, copy a backup out (to Google Drive, or a bucket outside the project) before deleting. For a default install with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

GKE keeps at least one pod running, so EspoCRM never scales to zero on its own. The option above only applies to a RAD-managed project; **in your own project, or once the 30-day window has passed, the way to stop paying is to delete the deployment and deploy it again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included): 110 credits (US$11.00). Deleting saves money if EspoCRM would otherwise sit unused for about 4 days or more in your own project (about US$3.67 a day), or about 1 day or more in a RAD-managed one (129 credits a day).
- **Delete everything EspoCRM uses.** Most of the running cost is usually the database and any shared file/cache VM. They stop only when nothing else in the project uses them, so deleting this app while something else shares the project saves only this app's own compute part.
- **Keep data first.** Nightly backups go to a bucket inside the deployment and are deleted with it, so copy the latest backup out before deleting if you want to keep it.
- **Note your settings.** RAD does not recreate a deleted deployment for you; you enter the settings again when you deploy.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant gets EspoCRM in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own. Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs the app for a client from a ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low, billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the partner hands the project over and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR, by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; RAD's own fees and daily-credit estimate from [radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanism; [EspoCRM Cloud pricing](https://www.espocrm.com/pricing/). Prices change; check each source before relying on a figure.

## 1. Overview

EspoCRM runs as a PHP/Apache web workload. The deployment wires together a focused set of
Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Apache/PHP pods, 1 vCPU / 2 GiB by default, horizontally autoscaled |
| Database | Cloud SQL for MySQL 8.0 | Required — EspoCRM does not support PostgreSQL; reached via the Auth Proxy sidecar |
| Object storage | Cloud Storage + NFS (Filestore) | `gcs-espocrm<tenant-prefix>-espocrm-data` bucket; shared NFS mounted at `/var/www/html/data` for uploads |
| Cache | Redis (optional) | Not used by EspoCRM; disabled by default |
| Secrets | Secret Manager | Auto-generated `ESPOCRM_ADMIN_PASSWORD`; database password |
| Ingress | Cloud Load Balancing | External LoadBalancer, optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **MySQL 8.0 is mandatory.** The database engine is fixed by the shared application
  layer (`database_type = "MYSQL_8_0"`); EspoCRM does not support PostgreSQL.
- **The database is reached through the Auth Proxy sidecar on loopback.** The GKE variant
  overrides `DB_HOST = "127.0.0.1"` so EspoCRM dials the co-located Cloud SQL Auth Proxy
  sidecar on `127.0.0.1:3306`; `enable_cloudsql_volume = true` by default.
- **The admin account is bootstrapped automatically.** The upstream installer creates the
  `admin` user with the auto-generated `ESPOCRM_ADMIN_PASSWORD` on first boot — retrieve
  it from Secret Manager to log in.
- **Schema is created on first boot, not by a migrate job.** `db-init` creates the
  database and user; the upstream `docker-entrypoint.sh` then runs the install/migrate
  action automatically when the pod starts.
- **NFS is enabled by default.** `enable_nfs = true` mounts a shared Filestore volume at
  `/var/www/html/data`, so uploaded attachments, configuration, Entity Manager
  customisations (`custom`) and extension files (`client/custom`) persist across pod restarts and are shared between replicas.
- **Single replica by default.** `min_instance_count = 1`, `max_instance_count = 1` — GKE
  keeps at least one pod running (no scale-to-zero) so the CRM is always reachable.
- **Session affinity is `ClientIP` by default**, routing a client's requests to the same
  pod — useful once you scale beyond one replica.
- **`ESPOCRM_SITE_URL` is derived from the service URL** so EspoCRM's absolute links and
  installer checks use the reachable host rather than `localhost`.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other identifiers
are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the EspoCRM workload

EspoCRM pods are scheduled on Autopilot, which bills for the CPU/memory the pods actually
request. Horizontal Pod Autoscaling sizes the deployment between the minimum and maximum
replica counts. Because the app is NFS-backed, the foundation uses the `Recreate` update
strategy so two pods never write the same NFS volume during a rollout.

- **Console:** Kubernetes Engine → Workloads → select the EspoCRM workload to see pods and
  events. Kubernetes Engine → Services & Ingress shows the external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type
(Deployment vs StatefulSet) are managed.

### B. Cloud SQL for MySQL 8.0

EspoCRM stores all application data (contacts, leads, opportunities, activities, users) in
a managed Cloud SQL for MySQL 8.0 instance. Pods reach it privately through the **Cloud SQL
Auth Proxy** sidecar bound to `127.0.0.1:3306`; no public IP is exposed. On first deploy an
initialization Job creates the application database and user.

- **Console:** SQL → select the instance for connections, backups, flags, and metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database name, user, and the Secret Manager secret holding the password
are all surfaced in the [Outputs](#5-outputs). For the connection model, automated backups,
and password rotation, see [App_GKE](App_GKE.md).

### C. Cloud Storage & NFS

A dedicated **Cloud Storage** bucket (`gcs-espocrm<tenant-prefix>-espocrm-data`) is provisioned automatically, and a
shared **NFS (Filestore)** volume is mounted at `/var/www/html/data` for EspoCRM's uploaded
attachments and runtime data. The workload service account is granted access to the bucket.

- **Console:** Cloud Storage → Buckets; Filestore → Instances.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- ls -la /var/www/html/data
  ```

See [App_GKE](App_GKE.md) for CMEK options, GCS Fuse mounts, and the NFS server model.

### D. Redis (object cache)

Redis is **disabled by default**. When `enable_redis = true` is set, `REDIS_HOST` and
`REDIS_PORT` are injected, but **EspoCRM does not use them**: it has no Redis cache setting that reads
these variables. Leave it off. When `redis_host` is left empty and `enable_nfs` is true, the NFS server
VM's IP is used as the Redis endpoint.

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  # Confirm the Redis env injected into the running pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep REDIS
  ```

### E. Secret Manager

The first-run admin password (`ESPOCRM_ADMIN_PASSWORD`) is generated automatically and
stored in Secret Manager, then injected into the pod as a secret env var via the Secret
Store CSI driver. The database password is managed separately by the foundation.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~espocrm-admin-password"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

The database password secret name is in the [Outputs](#5-outputs). See
[App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### F. Networking & ingress

By default the workload is exposed through an external Cloud Load Balancing IP
(`service_type = LoadBalancer`). A custom domain with a Google-managed certificate can be
enabled, and a static IP can be reserved so the address survives redeploys.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and static IP details.

### G. Cloud Logging & Monitoring

Pod stdout/stderr flow to Cloud Logging; GKE and Cloud SQL metrics flow to Cloud
Monitoring. Optional uptime checks and alert policies are available. The `cloud-entrypoint.sh`
prints the resolved `ESPOCRM_DATABASE_*` and `ESPOCRM_SITE_URL` values at pod start — a
quick way to confirm the DB host and site URL.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. EspoCRM Application Behaviour

- **First-deploy database setup.** An initialization Job runs `db-init.sh` using
  `mysql:8.0-debian`. It resolves the Cloud SQL connection (Auth Proxy socket if present,
  otherwise TCP), idempotently creates the application database and user, grants
  privileges, and verifies the app user can connect (warming the MySQL 8
  `caching_sha2_password` auth cache). The job runs on apply and is safe to re-run.
- **Schema created on first boot.** There is no separate migrate job. Once `db-init` has
  provisioned the database, the upstream EspoCRM `docker-entrypoint.sh` runs the
  install/migrate action automatically on pod start, creating the schema and the `admin`
  user.
- **Admin login is auto-generated.** The `admin` user's password comes from the
  `ESPOCRM_ADMIN_PASSWORD` secret. Retrieve it before your first login:
  ```bash
  gcloud secrets versions access latest \
    --secret="secret-<resource_prefix>-espocrm-admin-password" --project "$PROJECT"
  ```
  Change it in the EspoCRM UI (Administration → Users) once you are in.
- **Uploads persist on NFS.** With `enable_nfs = true` (default), EspoCRM's attachments and
  runtime data live under the shared `/var/www/html/data` Filestore mount,
  with customisations in `data/customizations`, surviving pod
  restarts and shared across replicas.
- **Site URL must match the reachable host.** EspoCRM builds absolute links from
  `ESPOCRM_SITE_URL`; the entrypoint sets it from the service URL. After the LoadBalancer
  IP or custom domain is known, ensure the site URL reflects the external host so links and
  OAuth redirects are correct.
- **Health path.** Both the startup and liveness probes are `HTTP GET /` — EspoCRM serves
  its login page there unauthenticated (`200`). The startup probe (`startup_probe_config`)
  defaults to a 10-second initial delay, 10-second period, and 3-failure threshold; the
  liveness probe (`health_check_config`) defaults to a 15-second initial delay, 30-second
  period, and 3-failure threshold. These are noticeably tighter than the Cloud Run
  variant's defaults — on a slow first boot (the install/migrate step), pods can flap
  before EspoCRM finishes initializing; raise the initial delay / failure threshold via
  `startup_probe_config` / `health_check_config` if you see this.
- **Inspect job execution:**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<job-name>
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings
specific to or notable for EspoCRM are listed; every other input is inherited from
[App_GKE](App_GKE.md) with its standard behaviour and defaults.

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `espocrm` | Base name for resources. Do not change after first deploy. |
| `application_version` | `latest` | Image tag for `espocrm/espocrm`; `latest` is pinned internally to `10.1.8`. Pin to a specific release in production. |
| `php_memory_limit` | `512M` | PHP memory limit; raise for heavy plugins or large media. |
| `upload_max_filesize` / `post_max_size` | `64M` | Upload / POST size limits; `post_max_size` must be ≥ `upload_max_filesize`. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `1000m` | CPU per pod; minimum 1 vCPU for EspoCRM + MySQL. |
| `memory_limit` | `2Gi` | Memory per pod; minimum 512Mi (PHP 8.x). |
| `min_instance_count` | `1` | Minimum replicas; GKE keeps ≥ 1 so the CRM is always reachable. |
| `max_instance_count` | `1` | Maximum replicas. Increase only with shared NFS + `ClientIP` affinity confirmed. |
| `container_port` | `80` | Apache listens on port 80. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar (loopback `127.0.0.1:3306`). |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | How the Kubernetes Service is exposed. |
| `workload_type` | `null` (Deployment) | `Deployment` (default) or `StatefulSet` with per-pod PVCs. |
| `session_affinity` | `ClientIP` | Sticky routing to the same pod. |

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `true` | Mount a shared Filestore volume for EspoCRM uploads/runtime data. |
| `nfs_mount_path` | `/var/www/html/data` | Container mount path for the NFS volume. |

### Group 15 — Redis Cache

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | No effect on EspoCRM: it injects `REDIS_HOST`/`REDIS_PORT`, which EspoCRM does not read. Leave `false`. |
| `redis_host` | `""` | Redis endpoint. Leave empty to use the NFS server IP. |
| `redis_port` | `6379` | Redis port. |

### Group 16 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` (EspoCRM_Common also sets `MYSQL_8_0` in its `config` output) | Cloud SQL engine. EspoCRM requires MySQL — do not select PostgreSQL. |
| `application_database_name` | `espocrm` | MySQL database name. Immutable after first deploy. |
| `application_database_user` | `espocrm` | Application database user. Password auto-generated in Secret Manager. |

All other inputs follow standard [App_GKE](App_GKE.md) behaviour.

---

## 5. Outputs

These values are returned on a successful deployment and are the quickest way to locate and
explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Kubernetes Service name. |
| `namespace` | Namespace the workload runs in. |
| `service_cluster_ip` | In-cluster ClusterIP. |
| `stage_service_cluster_ips` | Map of ClusterIPs for stage-specific services. |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `service_url` | URL to reach EspoCRM. |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` | Application database name. |
| `database_user` | Application database user. |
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

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_GKE](App_GKE.md) foundation engine, which validates values *and combinations* at plan time — binary-unit memory quotas, a `StatefulSet` conflict, IAP with no authorized identities, an out-of-range `redis_port`/`backup_retention_days`. Invalid configuration fails the **plan** with a clear, named error before any resource is created, so most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `enable_backup_import` | `false` unless restoring | Critical | **Restores only into an empty database,** so restore into a new site. On a site with data the import stops, nothing is changed, and the update fails; the error in the job's log names the one-time permission that replaces the data on purpose. |
| `database_type` | `MYSQL_8_0` | Critical | EspoCRM only supports MySQL; selecting PostgreSQL breaks startup. |
| `application_database_name` / `application_database_user` | Set once | Critical | Immutable after first deploy; renaming recreates the DB/user and destroys all data. |
| `ESPOCRM_ADMIN_PASSWORD` (auto-generated) | Retrieve from Secret Manager; change in UI | Critical | Only sets the admin password on the **first** install; losing it locks you out until reset via DB. |
| `enable_nfs` | `true` | Critical | Disabling it stores uploads on ephemeral pod disk — attachments are lost on pod restart/reschedule. |
| `DB_HOST` (overridden to `127.0.0.1`) | Leave as-is | High | EspoCRM dials the Auth Proxy sidecar on loopback; changing it breaks DB connectivity. |
| `enable_cloudsql_volume` | `true` | High | The Auth Proxy sidecar is required for MySQL connectivity on GKE. |
| `ESPOCRM_SITE_URL` (auto-derived) | External LoadBalancer / custom-domain URL | High | A wrong site URL breaks absolute links, the installer check, and OAuth redirects. |
| `memory_limit` | `2Gi` | High | Below 512Mi PHP 8.x OOM-kills during install/migrate and under load. |
| `max_instance_count` | `1` unless affinity + NFS confirmed | High | Scaling with a `RollingUpdate` on an NFS-backed app can deadlock; the foundation uses `Recreate` for NFS apps. |
| `session_affinity` | `ClientIP` | Medium | Without stickiness, multi-replica sessions bounce between pods. |
| `quota_memory_requests` / `_limits` | binary units (`4Gi`, `8192Mi`) | Critical | Bare integers are bytes and block all pod scheduling in the namespace. |
| `enable_iap` | only when public UI not needed | Medium | IAP requires Google sign-in for every request, including API integrations. |
| `application_version` | Pin in production | Medium | `latest` maps to a pinned tag internally, but pinning explicitly avoids surprise upgrades on redeploy. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC-SC, backups, and image mirroring — see **[App_GKE](App_GKE.md)**. EspoCRM-specific
application configuration shared with the Cloud Run variant is described in
**[EspoCRM_Common](EspoCRM_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: EspoCRM on GKE Autopilot](../labs/EspoCRM_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [EspoCRM on Google Cloud Run](EspoCRM_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [EspoCRM Common — Shared Application Configuration](EspoCRM_Common.md) — the configuration shared by both deployment targets.
