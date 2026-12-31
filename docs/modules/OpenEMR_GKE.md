---
title: "OpenEMR on GKE Autopilot"
description: "Configuration reference for deploying OpenEMR on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# OpenEMR on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/OpenEMR_GKE.png" alt="OpenEMR on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

OpenEMR is the world's most widely adopted open-source Electronic Health Records (EHR)
and practice management system, used by 100,000+ healthcare providers across 100+
countries. This module deploys OpenEMR on **GKE Autopilot** on top of the
[App_GKE](App_GKE.md) foundation, which provisions and manages the shared Google Cloud
and Kubernetes infrastructure.

This guide focuses on the cloud services OpenEMR uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics common to
every GKE application — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor,
IAP, Binary Authorization, VPC Service Controls, backups, and the deployment lifecycle
— refer to the [App_GKE foundation guide](App_GKE.md) rather than repeating them here.

---

## What OpenEMR costs on RAD, and how that compares

**For a small practice, OpenEMR on RAD's GKE Autopilot module costs about US$150 a month with no per-user licence.** GKE suits an OpenEMR that must stay available during clinic hours, scale across pods, or run beside other Kubernetes workloads. For the lowest cost, the [Cloud Run module](OpenEMR_CloudRun.md) runs the same OpenEMR for about US$181 a month. Figures are as at 8 October 2026; sources are listed at the end of this section.

If you only need it occasionally — studying for a certification, a demo, a seasonal business — a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that US$150 becomes a few dollars a month instead. See **Pause it for free**, below.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 300 credits (US$30 at the top-up price) | 270 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account (table below) | Metered hourly in credits; RAD publishes **142 credits a day**, about 4,260 a month (about US$426 at the top-up price; estimated from Google list prices, and including the cluster fee) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 2x vCPU / 4 GiB | US$79.35 |
| Cloud SQL for MySQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| NFS/cache file server (small VM) | US$13.43 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **about US$150**, or about US$223 without the free tier |

- GKE's free tier covers the management fee of one Autopilot or zonal cluster per billing account, so it applies only if this is your only such cluster. Cloud SQL costs the same in africa-south1 (Johannesburg); the pod and VM cost about 10% more there.
- **GKE Autopilot does not scale to zero.** At least one OpenEMR pod always runs, so the cost above is the same whether or not anyone is using it; extra pods are added only under load.
- **Avoid Filestore for a small deployment.** The module uses a small NFS/cache VM by default. Filestore's smallest instance is 1 TiB, which costs about US$164 a month on its own.

### How it compares

- **No verified commercial OpenEMR SaaS is named here.** Most hosted-OpenEMR offerings are small regional resellers without a public, current price list, so this compares against a bare server instead.
- A bare VPS sized close to OpenEMR's own 2 vCPU / 4 GiB footprint — Hetzner CPX22 or a DigitalOcean 2 vCPU/4 GB Droplet, both about US$24/month, or a GCP Compute Engine e2-standard-2 (2 vCPU/8 GB) at about US$49/month — looks cheaper in cash than either RAD figure above.
- The difference is what is managed for you. Patient data sits in Cloud SQL with daily backups and seven days of point-in-time recovery; secrets live in Secret Manager; logs and monitoring come from Google Cloud. On a bare VPS, backups, OS patches, database upgrades and access logging are your own job.
- RAD is not the cheapest option in cash terms — a bare VPS usually is — but for a health-record system, who patches the server and who can see the backups is not a detail worth skipping.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If OpenEMR runs in **a project RAD manages for you**, you have a second option that
goes well beyond scaling to zero: **delete the whole project, and restore it within 30
days for close to nothing.** This suits occasional use — studying for a certification,
a demo environment, a seasonal business — far better than running OpenEMR
continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then asks
  Google to delete the project. Google does not remove the project immediately: it keeps
  it, recoverable, for 30 days. Because billing is already unlinked, nothing is charged
  while it waits. Unlike deleting one module, this does not tear down Cloud SQL, any VM or the GKE cluster
  one by one — the whole project, and everything in it, simply stops.
- **Restoring is a check, not a rebuild.** Within 30 days, the project's
  owner can restore it. RAD asks Google to undelete the project and reattaches its
  billing account, then asks you to run **Update** on each deployment to confirm
  everything came back. Because nothing was individually destroyed, that Update finds
  the same resources already there — it is a check, not a rebuild, and an Update never
  charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **So a month of occasional use can cost a few dollars, not the US$426 a month of keeping it running.**
  Deploy OpenEMR, use it for a while, delete the project. Restore it next time you
  want it, confirm with Update, and delete it again when you're done. You pay only for
  the module fee once and whatever time OpenEMR was actually live.
- **What this needs.** You must own the project (not a bring-your-own one RAD only
  manages billing for), and you restore it yourself within the 30 days — after that,
  Google deletes it for good. Restoring is admitted like creating a new project: your
  purchased credit balance must still clear the tier's floor (100 credits for the
  sandbox tier most study and demo use fits). Google says most services are fully
  working again within 36 hours of a restore.
- **One real gap: the backup bucket does not survive.** OpenEMR's backups are written to a
  bucket inside the project, and that bucket keeps deleted objects for only 7 days (Cloud
  Storage soft delete, as the module sets it), so do not count on it once you delete the
  project — even though the project itself is recoverable for 30 days. If you have made
  changes to OpenEMR you want to keep, copy a backup out (to Google Drive, or a bucket
  outside the project) before you delete, the same as the redeploy workflow below. For a
  default installation with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

GKE Autopilot does not scale to zero between requests. The option above only applies to a RAD-managed project; **in your own project, or once the 30-day window has passed, the way to stop paying is to delete the deployment and deploy it again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included): 300 credits (US$30.00), because RAD recreates the project and shared
  services before OpenEMR. Deleting saves money only once OpenEMR would otherwise
  sit unused for about 7 days or more, both in your own project (about
  US$4.99 a day) and in a RAD-managed one (142 credits a day).
- **Most of the running cost is usually the database and the shared file/cache VM.**
  They stop only when nothing else in the project uses
  them, so deleting OpenEMR while something else shares the
  project saves only OpenEMR's own compute part.
- **Keep data first.** Backups are written to a bucket inside the deployment and are
  deleted with it, so copy the latest backup out before deleting if you want to keep it.
- **RAD does not recreate a deleted deployment for you**; you enter the settings again
  when you deploy.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant
  gets the app in their own Google Cloud project for 15 minutes to 24 hours, within an
  allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant
  pays for their own. Everything is deleted when the session ends and unused credits go
  back to the trainer.
- **Managed Environments, for consultancies.** A partner runs the app for a client from a
  ring-fenced wallet it funds, and settles with the client directly. If the wallet runs
  low, billing pauses and the data is kept, so nobody receives an unexpected charge. At
  the end the partner hands the project over and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and
ZAR, by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; [radmodules.dev/pricing](https://radmodules.dev/pricing) for RAD's own fees and daily-credit estimates; [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore window and what it says about Cloud Storage objects without soft delete.

---

## 1. Overview

OpenEMR runs as an Apache/PHP 8.3 FPM workload on Alpine 3.20. The deployment wires
together a focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Apache/PHP pods, 2 vCPU / 4 GiB by default, horizontally autoscaled |
| Database | Cloud SQL for MySQL 8.0 | Required — OpenEMR does not support PostgreSQL |
| Patient documents | Filestore (NFS) | `sites/` directory with patient documents, session cache, and application state shared across all replicas |
| Object storage | Cloud Storage | A general-purpose data bucket |
| Session store | Redis | Enabled by default; falls back to the NFS server IP when no Redis host is given |
| Secrets | Secret Manager | Auto-generated admin password (`OE_PASS`) and database password (`MYSQL_PASS`) |
| Ingress | Cloud Load Balancing | External LoadBalancer, optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **MySQL 8.0 is mandatory.** The database engine is fixed; selecting PostgreSQL or
  `NONE` breaks startup.
- **NFS is mandatory.** OpenEMR's `sites/` directory — containing `sqlconf.php`,
  patient documents, Twig/Smarty caches, and uploaded files — must be on a shared NFS
  volume. The application cannot function without it.
- **Redis is enabled by default.** When `max_instance_count > 1`, a shared session
  store is required to prevent PHP session loss across pods.
- **Session affinity is `ClientIP`.** OpenEMR relies on PHP sessions, so requests from
  a browser are pinned to one pod.
- **First-boot installation is automated and slow.** On first deploy, three
  initialization jobs run in sequence: `nfs-init` (NFS directory setup), `db-init`
  (MySQL user and database creation), and `openemr-install` (schema installation via
  `auto_configure.php`). The startup probe allows up to 240 seconds for the
  application to become ready after jobs complete.
- The OpenEMR **admin password** is generated automatically and stored in Secret
  Manager; you never set it in plain text.
- **`min_instance_count` defaults to 1.** Scale-to-zero is not recommended for
  clinical EHR systems — cold starts add 20–40 seconds of latency that clinicians may
  interpret as a system failure.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the OpenEMR workload

OpenEMR pods are scheduled on Autopilot, which bills for the CPU/memory the pods
actually request. Horizontal Pod Autoscaling sizes the deployment between the minimum
and maximum replica counts.

- **Console:** Kubernetes Engine → Workloads → select the OpenEMR workload to see
  pods, events, and probe status. Kubernetes Engine → Services & Ingress shows the
  external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type
(Deployment vs StatefulSet) are managed.

### B. Cloud SQL for MySQL 8.0

OpenEMR stores all clinical data (patient records, scheduling, billing) in a managed
Cloud SQL for MySQL 8.0 instance. Pods reach it privately through the **Cloud SQL Auth
Proxy** sidecar over a Unix socket, so no public IP is exposed. On first deploy the
`db-init` job creates the application database and user before the `openemr-install`
job runs the OpenEMR schema installer.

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

### C. Filestore (NFS) and Cloud Storage

OpenEMR's `sites/` directory is written to a **Filestore (NFS)** share mounted into
every pod at `/var/www/localhost/htdocs/openemr/sites`. This directory contains
`sqlconf.php` (which signals installation completion), patient-uploaded documents,
Twig/Smarty template caches, and session data. All replicas must share the same NFS
mount. A general-purpose **Cloud Storage** bucket is also provisioned.

- **Console:** Filestore → Instances for the NFS share; Cloud Storage → Buckets for
  the data bucket.
- **CLI:**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  gcloud storage buckets list --project "$PROJECT"
  # Confirm the NFS share is mounted and sites directory exists:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- \
    ls /var/www/localhost/htdocs/openemr/sites/default/
  ```

See [App_GKE](App_GKE.md) for NFS provisioning, GCS Fuse, and CMEK options.

### D. Redis session store

Redis backs OpenEMR's PHP session store. When `redis_host` is left empty and NFS is
enabled, the NFS server's co-located Redis instance is used automatically. In
multi-replica deployments, a shared session store is required to prevent session loss.

- **Console:** Memorystore → Redis (if using a managed Memorystore instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  # Confirm REDIS_SERVER is set inside the pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep REDIS
  ```

### E. Secret Manager

The OpenEMR admin password (`OE_PASS`) and the MySQL database password (`MYSQL_PASS`)
are stored as Secret Manager secrets and injected into pods at runtime via the Secret
Store CSI driver. Plaintext never appears in configuration.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  # Retrieve the admin password to log in for the first time:
  gcloud secrets versions access latest \
    --secret=<admin-password-secret-id> --project "$PROJECT"
  ```

The admin password secret ID is exposed as the `admin_password_secret_id` output. The
database password secret name is in `database_password_secret`. See
[App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### F. Networking & ingress

By default the workload is exposed through an external Cloud Load Balancing IP. A
custom domain with a Google-managed certificate can be enabled, and a static IP can
be reserved so the address survives redeploys.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  # Test the login page from within the cluster:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- \
    curl -s -o /dev/null -w "%{http_code}" http://localhost/interface/login/login.php
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and
static IP details.

### G. Cloud Logging & Monitoring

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

## 3. OpenEMR Application Behaviour

- **Three-stage first-deploy initialization.** The following Kubernetes Jobs run in
  sequence on every apply:

  | Job | Purpose | Depends on |
  |---|---|---|
  | `nfs-init` | Prepares the NFS `sites/` directory structure, sets ownership to UID 1000 (Apache), and optionally restores a backup | — |
  | `db-init` | Creates the MySQL database and application user | — |
  | `openemr-install` | Runs `auto_configure.php` in `K8S=admin` mode to install the database schema and create the admin account; writes `$config=1` to `sqlconf.php` on NFS | `nfs-init`, `db-init` |

  The main application pod starts only after `openemr-install` completes and sees
  `$config=1` in `sqlconf.php` — it then skips the installer and begins serving.
  Inspect the jobs:
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<service-name>-nfs-init
  kubectl logs -n "$NAMESPACE" job/<service-name>-openemr-install
  ```

- **Startup can take 5–20 minutes on first boot.** The `openemr-install` job runs the
  full PHP schema installer, which is slow. The startup probe (TCP on port 80, 24
  failure threshold) allows 240 seconds for the pod to become ready after jobs
  complete. On a truly fresh install consider raising `failure_threshold` in the
  startup probe.

- **Versions and upgrades.** `application_version` chooses the OpenEMR release. A new version
  first runs the `openemr-install` job, which upgrades the database; only then does the new
  version start to serve. The app refuses to start on a database that is newer than its code.
  See *Upgrading from OpenEMR 7* below before moving a site from 7 to 8.

- **Database password.** Every start writes the current credentials to `sqlconf.php`, so a
  rotated password keeps working.

- **Files in `sites/default`.** Files that OpenEMR ships there are updated with OpenEMR, except
  the ones you changed. If you changed `config.php` or `statement.inc.php`, the start log asks
  you to compare your copy with the new one.

- **Visitor address.** The sign-in limits and the audit log use the address added by Google's
  load balancer. An address that a visitor puts in the `X-Forwarded-For` header is not trusted.

- **Temporary health probe server.** During the installation phase `openemr.sh` starts
  a PHP built-in web server on port 80 that returns HTTP 200 on the health probe path,
  preventing the pod from being killed while the installer runs.

- **Admin login.** The initial administrator username is `admin`. The password is
  auto-generated and stored in Secret Manager — retrieve it with:
  ```bash
  gcloud secrets versions access latest \
    --secret=<admin_password_secret_id> --project "$PROJECT"
  ```
  If the admin account is locked after failed login attempts, use the
  `/root/unlock_admin.sh <new_password>` utility inside the container.

- **`K8S=yes` environment variable.** The application receives `K8S=yes` at runtime,
  which instructs `openemr.sh` to use the Kubernetes-aware startup path (skipping
  slow recursive `chown` operations that would cause timeout failures).

### Upgrading from OpenEMR 7

The old module installed OpenEMR 7.0.4, whatever `application_version` said. The next update
does not move such a site to OpenEMR 8: the update stops before anything changes, the site keeps
running, and the log of the `openemr-install` job explains what to do.

- **To stay on 7:** set `application_version = "7.0.4"`.
- **To upgrade:**
  1. Back up the database and the files (`sites/` on the shared disk). The upgrade changes the
     database, and only a backup can undo it.
  2. Check your own additions: custom modules, forms, and changed files in `sites/default`.
  3. Set `application_version = "latest"` and `allow_openemr_8_upgrade = true`, and update.
- **To go back:** restore the database and the files from the backup, then set
  `application_version = "7.0.4"`.

The old version still answers while the job upgrades the database, so do this when nobody is
entering data.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for OpenEMR are listed; every other input is
inherited from [App_GKE](App_GKE.md) with its standard behaviour and defaults.

### Group 0 — Module Metadata

| Variable | Default | Description |
|---|---|---|
| `module_description` / `module_documentation` / `module_dependency` / `module_services` | _(set)_ | Platform catalogue metadata. |
| `credit_cost` | `300` | Platform credits consumed per deployment. |
| `require_credit_purchases` | `false` | When `true`, the module fee can be paid only from purchased credits (subscription or top-up), not from free awarded or event credits. |
| `enable_purge` | `true` | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | Make the module visible in the public catalogue. |
| `require_services_gcp_module` | `true` | Fail at plan time if no `Services_GCP`-managed VPC is detected in the project. |
| `shared_users` / `technical_support_users` | `[]` | Users granted access / routed support requests, regardless of `public_access`. |
| `resource_creator_identity` | `rad-module-creator@YOUR_PLATFORM_PROJECT.iam.gserviceaccount.com` | Service account Terraform uses to create resources. |
| `impersonation_service_account` | `""` | SA to impersonate for shell scripts (discovery, image mirroring, NFS setup). Leave empty to use runner credentials. |
| `job_execution_wait_timeout` | `900` | Max seconds a deployment waits for the `db-init` job before aborting the apply. |
| `explicit_secret_values` / `scripts_dir` | `{}` / `""` | Foundation-mirrored, **not referenced** by this module. |
| `requires_services` | _(create_postgres=true, create_mysql=false, create_redis=false, create_network_filesystem=true, create_google_kubernetes_engine=true, others false)_ | Tells the platform which `Services_GCP` resources to auto-provision for this module. |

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
| `application_name` | `openemr` | Base name for resources. Do not change after first deploy. |
| `application_display_name` / `application_description` | _(Foundation defaults)_ | Foundation-mirrored fields. **Not referenced** — use `display_name` / `description` instead. |
| `application_version` | `latest` | OpenEMR release: `latest` (8.6.0), `7.0.4`, or an exact 8.x release. |
| `allow_openemr_8_upgrade` | `false` | Allows an update to move a site from OpenEMR 7 to 8. Back up first. |
| `display_name` | `OpenEMR` | Friendly name shown in the Console and dashboards. |
| `description` | _(set)_ | Workload description annotation. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_image_source` / `container_image` / `container_build_config` | _(Foundation defaults)_ | Foundation-mirrored image sourcing. **Not referenced** — `OpenEMR_Common` always builds a custom image. |
| `enable_image_mirroring` | `true` | Mirror the OpenEMR image into Artifact Registry to avoid Docker Hub rate limits. |
| `container_port` | `80` | Foundation-mirrored container port. **Not referenced** — `main.tf` hardcodes port `80`. |
| `container_protocol` | `http1` | Foundation-mirrored HTTP protocol. **Not referenced.** |
| `container_resources` | _(Foundation defaults)_ | Foundation-mirrored CPU/memory object. **Not referenced** — use `cpu_limit`/`memory_limit`/`ephemeral_storage_limit` instead. |
| `cpu_limit` | `2000m` | CPU per pod; 2 vCPU recommended for concurrent clinical workloads. |
| `memory_limit` | `4Gi` | Memory per pod; 4 GiB minimum for production. |
| `ephemeral_storage_limit` | `8Gi` | Ephemeral storage for PHP opcache, Apache logs, and temp files. GKE Autopilot caps total pod ephemeral storage at 10 GiB; the Auth Proxy sidecar uses ~1 GiB, leaving a maximum of 9 GiB. |
| `min_instance_count` | `1` | Minimum replicas. Keep ≥ 1 to avoid cold-start delays for clinical users. |
| `max_instance_count` | `1` | Increase only after confirming Redis session sharing is operational. |
| `enable_cloudsql_volume` | `true` | Foundation-mirrored Cloud SQL Auth Proxy sidecar toggle. **Not referenced** — `openemr.tf` always forces this to `true` internally. |
| `cloud_sql_proxy_version` | `2-alpine` | Cloud SQL Auth Proxy sidecar image tag. |
| `cloudsql_volume_mount_path` | `/cloudsql` | Foundation-mirrored Auth Proxy socket path. **Not referenced.** |
| `service_annotations` / `service_labels` | `{}` | Custom Kubernetes Service annotations/labels. |
| `enable_vertical_pod_autoscaling` | `false` | Let Autopilot tune resource requests automatically. |
| `timeout_seconds` | `300` | Max request duration in seconds (0–3600). |
| `deployment_timeout` | `1800` | Seconds Terraform waits for rollout. Extended for OpenEMR's long first-boot install. |

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra plain-text settings. Core `MYSQL_*` and `OE_*` values are set automatically. Common additions: `PHP_MEMORY_LIMIT`, `SMTP_HOST`, `SMTP_PORT`. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. Use for sensitive values such as SMTP credentials. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency. |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `gke_cluster_name` | `""` | Target cluster name. Leave empty for auto-discovery. |
| `gke_cluster_selection_mode` | `primary` | Foundation-mirrored cluster selection strategy. **Not referenced.** |
| `namespace_name` | `""` | Kubernetes namespace. Leave empty to auto-generate. |
| `prereq_gke_subnet_cidr` / `prereq_subnet_cidr_override` / `prereq_gke_pod_cidr_override` / `prereq_gke_service_cidr_override` | _(auto-derived)_ | CIDR overrides for an inline VPC/GKE cluster when `Services_GCP` does not already exist. Set to previously-applied values on existing deployments to avoid replacement. |
| `service_type` | `LoadBalancer` | How the Service is exposed. |
| `session_affinity` | `ClientIP` | Sticky routing required for OpenEMR PHP sessions. |
| `enable_multi_cluster_service` | `false` | Foundation-mirrored Multi-Cluster Services toggle. **Not referenced.** |
| `extra_service_ports` | `[]` | Foundation-mirrored extra Service ports for multi-protocol workloads. **Not referenced** — declared for convention parity only. |
| `configure_service_mesh` | `false` | Enable Istio sidecar injection for the namespace. |
| `enable_network_segmentation` | `false` | Create Kubernetes NetworkPolicy resources. |
| `termination_grace_period_seconds` | `30` | Seconds Kubernetes waits after SIGTERM before SIGKILL. |
| `workload_type` | `null` | Auto-resolves to StatefulSet when per-pod storage is enabled. |
| `network_tags` | `['nfsserver']` | Required for NFS connectivity via VPC firewall rules. Do not remove. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |

### Group 7 — StatefulSet

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Enable PVC templates. OpenEMR uses NFS, not PVCs — leave unset. |
| `stateful_pvc_size` / `stateful_pvc_mount_path` / `stateful_pvc_storage_class` | `10Gi` / `/data` / `standard-rwo` | PVC options when StatefulSet mode is explicitly needed. |
| `stateful_headless_service` | `null` | Create a headless Service for stable network identities. |
| `stateful_pod_management_policy` | `null` | Pod creation order: `OrderedReady` or `Parallel`. Defaults to `OrderedReady`. |
| `stateful_update_strategy` | `null` | `RollingUpdate` or `OnDelete`. Defaults to `RollingUpdate`. |
| `stateful_fs_group` | `0` | fsGroup GID set in the pod security context; `0` leaves fsGroup unset. |

### Group 8 — Resource Quota

| Variable | Default | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Cap namespace CPU/memory/object counts. |
| `quota_cpu_requests` / `quota_cpu_limits` | `""` | Total CPU requests/limits allowed across all pods in the namespace. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Must use binary units (`4Gi`, `8192Mi`)** — bare integers are read as bytes and block scheduling. |
| `quota_max_pods` / `quota_max_services` / `quota_max_pvcs` | `""` | Maximum pod / Service / PVC counts in the namespace. |

### Group 9 — Reliability Policies

| Variable | Default | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `false` | Disabled by default because `max_instance_count = 1` — a PDB with `min_available = 1` blocks node drains on a single pod. Enable only when running 2+ replicas. |
| `pdb_min_available` | `1` | Raise `min_instance_count` above 1 if you need eviction headroom. |
| `enable_topology_spread` | `false` | Spread pods across zones. |
| `topology_spread_strict` | `false` | When `true`, reject pods (`DoNotSchedule`) if the zone spread constraint cannot be satisfied instead of `ScheduleAnyway`. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe_config` / `health_check_config` | _(Foundation defaults)_ | Foundation-mirrored probe objects. **Not referenced** — use `startup_probe` / `liveness_probe` instead. |
| `startup_probe` | TCP on port 80, 24 failures × 10s | TCP probe; allows up to 240 seconds for startup. Increase `failure_threshold` for first-time deploys with large databases. |
| `liveness_probe` | HTTP `GET /interface/login/login.php`, 10 failures × 30s | Login page returns HTTP 200 only when Apache, PHP-FPM, and the database connection are all operational. |
| `uptime_check_config` | disabled | Optional Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Optional metric alert policies. |

### Group 11 — Workload Automation

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `nfs-init` / `db-init` / `openemr-install` sequence. |
| `cron_jobs` | `[]` | Scheduled CronJobs (e.g., backup, report generation). |
| `additional_services` | `[]` | Sidecar or helper GKE services deployed alongside OpenEMR. |

### Group 12 — CI/CD & GitHub Integration

Standard App_GKE Cloud Build / Cloud Deploy integration — see
[App_GKE](App_GKE.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `github_app_installation_id`,
`cicd_trigger_config`, `enable_cloud_deploy`, `cloud_deploy_stages`,
`enable_binary_authorization`, `binauthz_evaluation_mode` (enforcement mode —
`ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, or `ALWAYS_DENY` — used only when
`enable_binary_authorization = true` and `Services_GCP` has not pre-configured
the policy).

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `true` | **Must remain `true`.** OpenEMR requires NFS for the `sites/` directory. |
| `nfs_mount_path` | `/var/www/localhost/htdocs/openemr/sites` | Mount path inside the container. Must match the OpenEMR sites directory path. |
| `nfs_volume_name` | `nfs-data-volume` | Kubernetes volume name for the NFS mount. |
| `nfs_instance_name` | `""` | Existing NFS GCE VM to target directly. Leave empty for auto-discovery. |
| `nfs_instance_base_name` | `app-nfs` | Base name for an inline NFS GCE VM when none exists. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

### Group 14 — Cloud Storage & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provision the data bucket. |
| `storage_buckets` | `[{name_suffix="data"}]` | Additional buckets. |
| `gcs_volumes` | `[]` | GCS buckets mounted via the GCS Fuse CSI driver. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |
| `max_images_to_retain` | `7` | Maximum recent Artifact Registry images to keep. |
| `delete_untagged_images` | `true` | Automatically delete untagged images. |
| `image_retention_days` | `30` | Days after which images become eligible for deletion. |

### Group 15 — Redis Session Store

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `true` | Use Redis for PHP session storage. |
| `redis_host` | `""` | Leave empty to use the NFS server IP; set explicitly for a dedicated Memorystore instance. |
| `redis_port` | `6379` | Redis port. |
| `redis_auth` | `""` | Optional Redis auth password (sensitive). |

### Group 16 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | Foundation-mirrored DB engine selector. **Not referenced** — `OpenEMR_Common` always sets `MYSQL_8_0`. |
| `sql_instance_name` / `sql_instance_base_name` | `""` / `app-sql` | Foundation-mirrored Cloud SQL instance targeting. **Not referenced.** |
| `application_database_name` / `application_database_user` | `gkeappdb` / `gkeappuser` | Foundation-mirrored DB name/user. **Not referenced** — use `db_name` / `db_user` instead. |
| `db_name` | `openemr` | MySQL database name. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `openemr` | Application user. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_postgres_extensions` / `postgres_extensions` | `false` / `[]` | Foundation-mirrored PostgreSQL extension installer. **Not referenced** — OpenEMR uses MySQL. |
| `enable_mysql_plugins` / `mysql_plugins` | `false` / `[]` | Foundation-mirrored MySQL plugin installer. **Not referenced** by this module. |
| `enable_auto_password_rotation` | `false` | Zero-downtime DB password rotation. Requires pod restart to pick up the new secret. |
| `rotation_propagation_delay_sec` | `90` | Seconds to wait after rotation before restarting pods. |
| `db_password_env_var_name` | `""` | Foundation-mirrored extra password env var. **Not referenced** — `main.tf` hardcodes `MYSQL_PASS`. |
| `db_host_env_var_name` / `db_user_env_var_name` / `db_name_env_var_name` / `db_port_env_var_name` | `""` | Foundation-mirrored extra DB env var names. **Not referenced** by this module. |

### Group 17 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). **Do not disable for HIPAA-regulated deployments.** |
| `backup_retention_days` | `7` | Retention; raise to 30–90 for production/compliance. |
| `enable_backup_import` | `false` | Restore from a backup on deploy. **Restores only into an empty database,** so restore into a new site. On a site with data the import stops, nothing is changed, and the update fails; the error in the job's log names the one-time permission that replaces the data on purpose. |
| `backup_source` | `gcs` | Leave at `gcs`: on GKE the import reads the backups bucket only, and `gdrive` is refused at plan time. |
| `backup_file` | `backup.sql` | Name of the file to import, in the backups bucket. An archive made by this module's backup job brings back the database and the files (set `backup_format = "auto"`). Read only when `enable_backup_import = true`. |
| `backup_uri` | `""` | The files half when you move an OpenEMR from elsewhere into a **new** site: a `gs://` address or Google Drive file ID of a zip file with its `sites` folder, or with the content of that folder. It must hold `default/sqlconf.php`; without that file the job stops and changes nothing. For a `gs://` address outside this project, give the site's service account the right to read it. The database half is a dump named in `backup_file`, with `enable_backup_import = true`; give both. Leave it empty for a backup made by this module, which holds both. `nfs-init` unpacks it once, into a folder without a site. It never deletes or replaces files: an installed site is skipped, and other files stop the job with a message. |
| `backup_format` | `sql` | Backup file format: `sql`, `tar`, `gz`, `tgz`, `tar.gz`, or `zip`. |

### Group 18 — Custom SQL Scripts

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — run SQL from a GCS bucket after provisioning. See
[App_GKE](App_GKE.md).

### Group 19 — Custom Domain, Static IP & Networking

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provision Kubernetes Gateway for custom hostnames + managed certificate (a Gateway with a static IP is provisioned automatically). |
| `application_domains` | `[]` | Hostnames to serve. If empty, a nip.io domain based on the auto-generated static IP is used. |
| `gateway_backend_stage` | `dev` | Cloud Deploy stage whose Service the Gateway HTTPRoute targets. Ignored when `enable_cloud_deploy` is false. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |
| `static_ip_name` | `""` | Name for the reserved static IP. Leave empty to auto-generate. |
| `network_name` | `""` | Explicit VPC network name. Leave empty to auto-discover the `Services_GCP`-managed network. **Not referenced** by this module. |

### Group 20 — Identity-Aware Proxy (IAP)

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in in front of OpenEMR. Recommended for restricting access to clinical staff. |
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
| `enable_cdn` | `false` | Enable Cloud CDN via GCPBackendPolicy on the GKE Ingress backend. |

### Group 22 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter. Requires `organization_id` to be set explicitly. Recommended for HIPAA environments. |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | Access level CIDRs / dry-run mode. |
| `enable_audit_logging` | `false` | Detailed Cloud Audit Logs (DATA_READ, DATA_WRITE). Recommended for HIPAA compliance. |

---

## 5. Outputs

These values are returned on a successful deployment and are the quickest way to
locate and explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Kubernetes Service name. |
| `namespace` | Namespace the workload runs in. |
| `service_cluster_ip` | In-cluster ClusterIP. |
| `stage_service_cluster_ips` | Map of ClusterIPs for stage-specific services (Cloud Deploy). |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `service_url` | URL to reach OpenEMR. |
| `admin_password_secret_id` | Secret Manager secret ID for the OpenEMR admin password (`OE_PASS`). |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` | Application database name. |
| `database_user` | Application database user. |
| `database_password_secret` | Secret Manager secret holding the DB password (`MYSQL_PASS`). |
| `database_host` / `database_port` | DB endpoint (127.0.0.1 via the Auth Proxy) / port. |
| `nfs_server_ip` | Internal IP of the NFS server (sensitive). |
| `nfs_mount_path` | NFS mount path inside the container. |
| `nfs_share_path` | NFS share path on the server. |
| `nfs_setup_job` | Name of the NFS setup job. |
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `initialization_jobs` / `db_import_job` | Names of the setup and (optional) import jobs. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details (repo, trigger, registry). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | GitHub repo details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `kubernetes_ready` | Whether the cluster/workload is ready. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `enable_nfs` | `true` | Critical | OpenEMR cannot function without NFS. The `sites/` directory, `sqlconf.php`, and patient documents all live on NFS. Disabling causes immediate startup failure. |
| `nfs_mount_path` | `/var/www/localhost/htdocs/openemr/sites` | Critical | Must match the OpenEMR sites directory path. A mismatch means `openemr-install` writes `sqlconf.php` to a location the main pod never checks — the pod waits indefinitely for setup completion. |
| `database_type` (via OpenEMR_Common) | `MYSQL_8_0` | Critical | OpenEMR requires MySQL; PostgreSQL or `NONE` breaks the installer and all PHP database calls. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. A `backup_uri` that cannot be read fails the `nfs-init` job. **Restores only into an empty database,** so restore into a new site. On a site with data the import stops, nothing is changed, and the update fails; the error in the job's log names the one-time permission that replaces the data on purpose. |
| `quota_memory_requests` / `_limits` | binary units (`4Gi`) | Critical | Bare integers are bytes and block all pod scheduling. |
| `backup_schedule` | `0 2 * * *` | Critical | Disabling backups for an EHR containing PHI is a HIPAA compliance violation. |
| `ephemeral_storage_limit` | `8Gi` | Critical | OpenEMR writes PHP opcache, Apache logs, and temp files to the container layer. GKE Autopilot's default 1 GiB is insufficient — the pod is evicted during startup. |
| `enable_redis` | `true` | High | With >1 replica, isolated per-pod PHP sessions cause login failures and session loss. |
| `redis_host` | `""` (NFS) or explicit | High | An unreachable Redis host causes PHP session failures and prevents all logins. |
| `memory_limit` | `4Gi` | High | OpenEMR PDF generation and billing reports are memory-intensive. Less than 2 GiB causes OOM kills mid-request. |
| `session_affinity` | `ClientIP` | High | Without stickiness, multi-replica deployments lose session state between requests. |
| `min_instance_count` | `1` | High | Scale-to-zero causes cold-start delays of 20–40 seconds — unacceptable for clinical access. |
| `enable_pod_disruption_budget` | enable when `min_instance_count` > 1 | High | Disabled by default because `max_instance_count = 1` — a PDB would permanently block node drains on a single-pod deployment. Enable when scaling beyond one replica. |
| `backup_retention_days` | `7` (raise for prod) | Medium | HIPAA-regulated environments should retain at least 90 days. |
| `enable_iap` / `enable_cloud_armor` | enable for healthcare | Medium | The OpenEMR admin interface is publicly reachable without these controls. |
| `enable_audit_logging` | `true` for HIPAA | Medium | HIPAA requires audit logging of access to PHI. |
| `enable_vpc_sc` | set `organization_id` explicitly | Medium | Without an explicit org ID, VPC-SC silently skips perimeter creation — leaving a false sense of security. |
| `container_image_source` / `container_port` / `container_resources` / `database_type` / `application_database_name` / `db_password_env_var_name` (Group 4/16/10) | leave at default | Low | These are Foundation-mirrored variables declared only for `check_conventions.py` parity and are **not forwarded** by `main.tf` — changing them has no effect. Use `cpu_limit`/`memory_limit`/`ephemeral_storage_limit`, `db_name`/`db_user`, and `startup_probe`/`liveness_probe` instead. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC-SC, backups, and image mirroring — see **[App_GKE](App_GKE.md)**. OpenEMR-specific
application configuration shared with the Cloud Run variant is described in
**[OpenEMR_Common](OpenEMR_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: OpenEMR on GKE Autopilot](../labs/OpenEMR_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [OpenEMR on Google Cloud Run](OpenEMR_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [OpenEMR Common — Shared Application Configuration](OpenEMR_Common.md) — the configuration shared by both deployment targets.
