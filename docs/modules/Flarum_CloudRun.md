---
title: "Flarum on Google Cloud Run"
description: "Configuration reference for deploying Flarum on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Flarum on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Flarum_CloudRun.png" alt="Flarum on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Flarum is a free, open-source forum and discussion platform — a modern,
extensible alternative to traditional bulletin-board software, built on PHP
with a JavaScript/Mithril front end and a REST API. This module deploys
Flarum on **Cloud Run v2** on top of the [App_CloudRun](App_CloudRun.md)
foundation, which provisions and manages the shared Google Cloud
infrastructure.

This guide focuses on the cloud services Flarum uses and how to explore and
operate them from the Google Cloud Console and the command line. For the
mechanics common to every Cloud Run application — service identity, ingress
and load balancing, scaling and concurrency, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, backups, and the deployment lifecycle —
refer to the [App_CloudRun foundation guide](App_CloudRun.md) rather than
repeating them here.

---

## What Flarum costs on RAD, and how that compares

**In a Google Cloud project you own, Flarum on RAD's Cloud Run module costs about US$84 a month, plus US$7.50 once per deployment and no per-user licence.** GKE Autopilot is the alternative for workloads that must stay up continuously or run beside other Kubernetes apps; see the [GKE guide](Flarum_GKE.md), about US$143 a month. Flarum is a free, open-source discussion and community forum platform with threaded discussions, tags and an extension system. Figures are as at 8 October 2026; sources are listed at the end of this section.

If this runs in a project RAD manages for you, it can be deleted and restored within 30 days at no extra charge instead of sitting there running — so an occasional-use deployment costs a few dollars a month, not the US$201 a month it costs to keep running there. See **Pause it for free**, below.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 75 credits (US$7.50 at the top-up price) | 67.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$84 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **67 credits a day**, about 2,010 a month (about US$201 at the top-up price) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| Cloud Run, 1 vCPU / 2 GiB, scaling to zero | US$13 |
| Cloud SQL for MySQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51 |
| NFS/cache file server: a small VM | US$13 |
| Cloud NAT gateway and IP address | US$5 |
| Cloud Storage for backups | US$1 |
| **Total** | **about US$84** |


### How it compares

We could not find a commercial managed/SaaS plan specifically for Flarum itself as at 8 October 2026, so the honest comparison is against running it yourself:

| Option | Per month | Who runs it |
|---|---|---|
| Hetzner CPX22 (2 vCPU/4GB) | ~US$24 | You: OS, updates, backups, security patches |
| DigitalOcean 2 vCPU/4GB Droplet | US$24 | You: OS, updates, backups, security patches |
| GCP Compute Engine e2-standard-2 (2 vCPU/8GB) | ~US$49 | You: OS, updates, backups, security patches |
| **RAD, Cloud Run, your own project** | **US$84**, plus US$7.50 once | RAD's automation, in your project |
| RAD, GKE Autopilot | about US$143; see the [GKE Autopilot guide](Flarum_GKE.md) | RAD |

Flarum's own footprint here (1 vCPU / 2 GiB) is lighter than that reference box, so a smaller, cheaper tier from the same providers would comfortably run it too.

- **RAD is usually not cheaper in cash than a bare VPS — the difference is what is managed for you.** A VPS price does not include the admin's own time for backups, security patches and OS upgrades; RAD's managed Cloud SQL (where this app uses a database), Secret Manager and monitoring cover that instead.
- **Flarum is a free, open-source discussion and community forum platform with threaded discussions, tags and an extension system.** That shapes which column matters: predictable, hands-off operation is worth more to most teams running this kind of tool than shaving a few dollars off the monthly bill.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Flarum runs in **a project RAD manages for you**, you have an option beyond scaling down: **delete the whole project, and restore it within 30 days for close to nothing.** This suits a deployment you only need occasionally — studying for a certification, a demo, a seasonal need — far better than running it continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then asks Google to delete the project. Google does not remove it immediately: it keeps it, recoverable, for 30 days, and because billing is already unlinked, nothing is charged while it waits. Unlike deleting one module, this does not tear down Cloud SQL, the VM or Cloud Run one by one — the whole project, and everything in it, simply stops.
- **Restoring is a check, not a rebuild.** Within 30 days, the project's owner can restore it. RAD asks Google to undelete the project and reattaches its billing account, then asks you to run **Update** on each deployment to confirm everything came back. Because nothing was individually destroyed, that Update finds the same resources already there — it is a check, not a rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **So a month of occasional use can cost a few dollars, not the US$201 a month of keeping it running.** Deploy Flarum, use it for a session, delete the project. Restore it next time you want it, confirm with Update, and delete it again when you're done. You pay only for the module fee once and whatever hours it was actually live.
- **What this needs.** You must own the project (not a bring-your-own one RAD only manages billing for), and you restore it yourself within the 30 days — after that, Google deletes it for good. Restoring is admitted like creating a new project: your purchased credit balance must still clear the tier's floor (100 credits for the sandbox tier most study/demo use fits). Google says most services are fully working again within 36 hours of a restore.
- **One real gap: nightly backups do not survive.** Backups are written to a bucket inside the project, and that bucket keeps deleted objects for only 7 days (Cloud Storage soft delete, as the module sets it), so do not count on it once you delete the project — even though the project itself is recoverable for 30 days. If you've customised this deployment and want to keep that work, copy a backup out (to Google Drive, or a bucket outside the project) before deleting. For a default install with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

Cloud Run already scales to zero between requests, so most of its own compute cost stops on its own when nobody is using it. The option above only applies to a RAD-managed project; **in your own project, or once the 30-day window has passed, the way to stop paying is to delete the deployment and deploy it again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included): 75 credits (US$7.50). Deleting saves money if Flarum would otherwise sit unused for about 3 days or more in your own project (about US$2.79 a day), or about 2 days or more in a RAD-managed one (67 credits a day).
- **Delete everything Flarum uses.** Most of the running cost is usually the database and any shared file/cache VM. They stop only when nothing else in the project uses them, so deleting this app while something else shares the project saves only this app's own compute part.
- **Keep data first.** Nightly backups go to a bucket inside the deployment and are deleted with it, so copy the latest backup out before deleting if you want to keep it.
- **Note your settings.** RAD does not recreate a deleted deployment for you; you enter the settings again when you deploy.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant gets Flarum in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own. Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs the app for a client from a ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low, billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the partner hands the project over and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR, by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; RAD's own fees and daily-credit estimate from [radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanism. Prices change; check each source before relying on a figure.

## 1. Overview

Flarum runs as a single nginx + php-fpm container built from the
`mondedie/flarum` community image. The deployment wires together a focused
set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | nginx/php-fpm container on port 8888, 1 vCPU / 2 GiB by default; scale-to-zero supported |
| Database | Cloud SQL for MySQL 8.0 | Required — the engine is fixed at `MYSQL_8_0` by `Flarum_Common` |
| File persistence | Cloud Filestore (NFS) | Enabled by default; uploaded avatars/attachments persist under `/flarum/app/public/assets` |
| Object storage | Cloud Storage | A `flarum-assets` bucket (from `Flarum_Common`) plus a default `data` bucket are provisioned; neither is mounted by default |
| Secrets | Secret Manager | Auto-generated `FLARUM_ADMIN_PASS`; database password managed separately |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL; optional external HTTPS load balancer + custom domain |

**Sensible defaults worth knowing up front:**

- **MySQL 8.0 is mandatory.** `Flarum_Common` hardcodes `database_type =
  "MYSQL_8_0"` in its output config; the variant's `database_type` variable
  only takes effect if explicitly overridden away from its `MYSQL_8_0`
  default.
- **Cloud SQL is reached via direct private-IP TCP by default, NOT the Auth
  Proxy socket.** `enable_cloudsql_volume` defaults to `false` on this
  variant (it overrides `Flarum_Common`'s own `true` default), so
  `DB_HOST` resolves to the Cloud SQL instance's private IP and the mondedie
  entrypoint connects over TCP through VPC egress. This is the opposite of
  the [Flarum_GKE](Flarum_GKE.md) variant, which always uses a
  cloud-sql-proxy sidecar on loopback. Set `enable_cloudsql_volume = true` to
  switch to the Unix-socket connection instead.
- **Scale-to-zero is enabled by default** (`min_instance_count = 0`), unlike
  the GKE variant which defaults to `min_instance_count = 1`. Cold starts add
  latency to the first request after idle; set `min_instance_count = 1` for
  an always-reachable forum.
- **NFS is enabled by default** (`enable_nfs = true`, mounted at
  `/flarum/app/public/assets`) so user avatars and attachments persist and
  are shared across instances.
- **Back up the shared folder together with the database.** If the folder is lost, the
  forum starts again with everything that is in the database, but uploaded files are gone.
- **`FORUM_URL` is auto-wired on Cloud Run — unlike the GKE variant.**
  `main.tf` computes the deterministic predicted `run.app` service URL and
  passes it into `Flarum_Common` as `service_url`, which sets `FORUM_URL`
  automatically. If you front the service with a custom domain or the
  external HTTPS load balancer, override `FORUM_URL` via
  `environment_variables` to match the actual public hostname.
- **`FLARUM_ADMIN_PASS` is generated automatically** and stored in Secret
  Manager. The admin username and email are **fixed by `Flarum_Common`'s
  defaults** (`admin` / `admin@example.com`) — they are not exposed as
  Application Module variables on this variant, so retrieve the generated
  password before first login rather than expecting to configure the
  username/email.
- `php_memory_limit`, `upload_max_filesize` and `post_max_size` set PHP's limits in the
  container. The plan refuses an `upload_max_filesize` larger than `post_max_size`. On Cloud Run,
  Google refuses every request over 32 MiB, whatever these say.
- **The image is a thin custom build, not a prebuilt image.**
  `container_image_source = "custom"` builds `FROM mondedie/flarum` via
  Cloud Build, re-tagging the base image through the app-specific
  `FLARUM_VERSION` build ARG (because the Foundation's own `APP_VERSION`
  build arg would otherwise win the merge and force a moving tag).
  `application_version = "latest"` maps to the tested release
  `1.3.0`.
- **No separate migration job.** The `mondedie/flarum` image's own
  s6-overlay entrypoint runs the Flarum installer on first container start,
  once the `db-init` job has created the database and user.

> A site that was first installed before release 13.8 keeps the administrator it was made with. Unless you had
> entered another address, that is `admin@techequity.cloud`.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource
names are reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the Flarum service

Flarum runs as a Cloud Run v2 service that autoscales by request load
between the minimum and maximum instance counts. Each deployment creates an
immutable revision; traffic can be split across revisions for safe rollouts.

- **Console:** Cloud Run → select the service for revisions, traffic, logs,
  and metrics.
- **CLI:**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

See [App_CloudRun](App_CloudRun.md) for scaling, concurrency, execution
environment, and traffic splitting.

### B. Cloud SQL for MySQL 8.0

Flarum stores all forum data (discussions, posts, users, tags) in a managed
Cloud SQL for MySQL 8.0 instance, with tables prefixed `flarum_`. By
default (`enable_cloudsql_volume = false`) the service connects over
**direct private-IP TCP** through VPC egress; setting
`enable_cloudsql_volume = true` instead mounts the **Cloud SQL Auth Proxy**
as a Unix socket volume. On first deploy an initialization Job creates the
application database and user; the Flarum installer then creates the schema
on first container boot.

- **Console:** SQL → select the instance for connections, backups, flags,
  metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database, user, and password secret are in the
[Outputs](#5-outputs). See [App_CloudRun](App_CloudRun.md) for the
connection model, backups, and password rotation.

### C. Cloud Storage & Filestore (NFS)

A **Cloud Storage** `flarum-assets` bucket (from `Flarum_Common`) and a
default `data` bucket (from the `storage_buckets` variable) are provisioned
automatically, but neither is mounted into the container by default — add an
entry to `gcs_volumes` if you want to use one as a filesystem mount.
Separately, Flarum's uploaded avatars and attachments live on **Cloud
Filestore (NFS)** at `/flarum/app/public/assets`, mounted because
`enable_nfs = true` by default.

- **Console:** Cloud Storage → Buckets; Filestore → Instances.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~flarum"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  ```

See [App_CloudRun](App_CloudRun.md) for GCS Fuse, CMEK options, and NFS
discovery behaviour.

### D. Secret Manager

One Flarum-specific secret is generated automatically and stored in Secret
Manager: `FLARUM_ADMIN_PASS` (the first-run administrator password,
24 characters). The admin username and email are fixed at `admin` /
`admin@example.com` and are not stored as secrets. The database
password is managed separately by the foundation.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~flarum AND name~admin-pass"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md) for injection and rotation details.

### E. Redis (optional)

Redis is **disabled by default** (`enable_redis = false`). When enabled
without an explicit `redis_host`, the Foundation injects the shared NFS
server VM's IP as `REDIS_HOST` (requires `enable_nfs = true` or a
discoverable Services_GCP-managed NFS server) — this Foundation-level
injection always wins over `Flarum_Common`'s own placeholder value, so a
working Redis endpoint reaches the container either way.

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  # Confirm the resolved host in the running revision:
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

### F. Networking & ingress

The service is reachable at its `run.app` URL by default
(`ingress_settings = "all"`). An external HTTPS load balancer with a custom
domain, Cloud CDN, and Cloud Armor can be layered on; ingress settings and
VPC egress control connectivity.

- **Console:** Cloud Run (service URL); Network services → Load balancing.
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging & Monitoring

Container logs flow to Cloud Logging; Cloud Run and Cloud SQL metrics flow
to Cloud Monitoring, with optional uptime checks and alert policies.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Flarum Application Behaviour

- **First-deploy database setup.** An initialization Job (`db-init`) runs
  `db-init.sh` using `mysql:8.0-debian`. It locates the Cloud SQL Auth Proxy
  Unix socket under `/cloudsql` (waiting up to 30 s when
  `enable_cloudsql_volume = true`) or falls back to the instance private IP
  over TCP, idempotently creates the application database and user, grants
  privileges, verifies the app user can connect (warming MySQL 8's
  `caching_sha2_password` server-side cache), and gracefully shuts down the
  Auth Proxy sidecar. The job is safe to re-run.
- **No separate migration job.** The `mondedie/flarum` image's own
  s6-overlay entrypoint runs the Flarum installer automatically on first
  container start, creating the schema (with the `flarum_` table prefix)
  once `db-init` has provisioned the database and user. The custom
  Dockerfile is an unmodified thin wrapper over the base image — it neither
  overrides `ENTRYPOINT` nor adds a migrate step.
- **Admin account.** The installer creates a first-run administrator whose
  username is `admin` and email is `admin@example.com` (fixed
  `Flarum_Common` defaults, not exposed as module variables) and whose
  password is the generated `FLARUM_ADMIN_PASS` secret. This is generated
  once and never rotated by the module — changing the secret after install
  does **not** change the admin login (change it from the Flarum admin UI
  instead).
- **DB env-var wiring.** `Flarum_CloudRun`'s `main.tf` sets
  `db_user_env_var_name = "DB_USER"`, `db_password_env_var_name = "DB_PASS"`,
  and `db_name_env_var_name = "DB_NAME"` on the Foundation call — the exact
  env names the mondedie/flarum installer expects — so no alias entrypoint
  is needed. `Flarum_Common` additionally sets `DB_PORT = "3306"` and
  `DB_PREF = "flarum_"` directly in `environment_variables`.
- **`FORUM_URL` is set automatically** from the predicted `run.app` service
  URL. If you add a custom domain or load balancer in front of the service,
  update `FORUM_URL` via `environment_variables` to the actual public
  hostname, or absolute links, asset URLs, and redirects will point at the
  wrong host.
- **Registration/sign-up.** Flarum's own public registration setting is an
  in-app admin preference (Admin → Basics), not something this module
  toggles — review it after first login if you want to restrict who can
  create forum accounts.
- **Health path.** The application-specific `startup_probe` defaults to a
  **TCP** check on the container port (8888) with a generous
  `failure_threshold = 20` at `period_seconds = 15` (five minutes of grace)
  to accommodate the first-boot installer. The `liveness_probe` defaults to
  **HTTP** `GET /` — Flarum's unauthenticated public forum home page — with
  an `initial_delay_seconds = 300` (five minutes) before the first check.
- **Redis (optional).** `enable_redis` defaults to `false`. When enabled
  without an explicit `redis_host`, the Foundation requires `enable_nfs =
  true` or a discoverable NFS server (plan-time validation on
  `App_CloudRun`) — otherwise the apply fails with a clear error rather than
  deploying a forum that can't reach Redis.
- **Inspect job execution and running config:**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <job-name> --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform.
Only settings specific to or notable for Flarum are listed; every other
input is inherited from [App_CloudRun](App_CloudRun.md) with its standard
behaviour and defaults.

### Group 1 — Project & Identity

| Variable | Default | Description |
|---|---|---|
| `project_id` | _(required)_ | Target Google Cloud project. |
| `region` | `us-central1` | Region for the service and regional resources. |

### Group 2 — Deployment Environment

| Variable | Default | Description |
|---|---|---|
| `tenant_id` | `demo` | Short suffix that makes resource names unique per environment. |
| `support_users` | `[]` | Emails granted project access and monitoring alerts. |
| `resource_labels` | `{}` | Labels applied to all resources. |

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `flarum` | Base name for resources. Do not change after first deploy. |
| `display_name` | `Flarum` | Human-readable name shown in the Console. |
| `description` | `Flarum wiki on Cloud Run` | Service description text. Cosmetic only — despite the wording, Flarum is a forum, not a wiki; this has no functional effect. Not shown in the form: this setting has no effect; it is not shown anywhere. |
| `application_version` | `latest` | Flarum release to run, as an exact tag of its image. `latest` means the tested release `1.3.0`, so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. A moving tag such as `stable` follows every new release without a test and is not recommended. |
| `php_memory_limit` | `512M` | Most memory one page request of Flarum may use. Must be less than the container's memory (memory_limit). (e.g., '256M', '512M', '1G') |
| `upload_max_filesize` | `64M` | Largest single picture or file that can be uploaded to Flarum. Must not be larger than post_max_size. On Cloud Run, Google refuses every request over 32 MiB, so a larger value has no effect there. (e.g., '64M', '100M') |
| `post_max_size` | `64M` | Largest upload request as a whole, with all its files. Must not be smaller than upload_max_filesize. On Cloud Run, Google refuses every request over 32 MiB, so a larger value has no effect there. (e.g., '64M', '100M') |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_image_source` | `custom` | Thin build `FROM mondedie/flarum`. Keep `custom` — `prebuilt` bypasses the `FLARUM_VERSION` build-arg mechanism entirely. |
| `container_image` | `""` | Leave empty; `Flarum_Common` supplies the built image. |
| `cpu_limit` | `1000m` | 1 vCPU for nginx + php-fpm. |
| `memory_limit` | `2Gi` | Minimum ~512Mi enforced by the gen2 execution-environment floor. |
| `min_instance_count` | `0` | Scale-to-zero by default — differs from the GKE variant's `min=1`. |
| `max_instance_count` | `1` | Keep at `1` unless multi-instance NFS/DB sharing is verified. |
| `container_port` | `8888` | mondedie/flarum serves nginx + php-fpm on 8888. |
| `execution_environment` | `gen2` | Required for NFS and GCS Fuse mounts. |
| `timeout_seconds` | `300` | Maximum request duration (0–3600 seconds). |
| `enable_cloudsql_volume` | `false` | **Cloud-Run-specific override** of `Flarum_Common`'s own `true` default — Flarum connects via direct private-IP TCP unless you flip this to `true` for the Auth Proxy Unix-socket volume. |
| `enable_image_mirroring` | `true` | Mirror the mondedie/flarum base image into Artifact Registry for Cloud Build. |
| `traffic_split` | `[]` | Split traffic across revisions for staged rollouts. |
| `container_protocol` | `http1` | `h2c` available if the app supports HTTP/2 cleartext. |
| `max_revisions_to_retain` | `7` | Declared for convention parity; not referenced by this module's deployment. |

### Group 5 — Access & Ingress Control

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | Public access for the forum. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Route only RFC 1918 traffic via VPC — sufficient for the default private-IP TCP DB connection. |
| `enable_iap` | `false` | Require Google sign-in. Blocks anonymous/public forum access. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access through IAP. |

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings, e.g. an overridden `FORUM_URL`. Do not set `DB_HOST`/`DB_PORT`/`DB_PREF`/`FLARUM_ADMIN_*` here — they are managed by the module. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency. |

### Group 7 — Backup & Restore

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore from a backup on deploy. **Restores only into an empty database,** so restore into a new site. On a site with data the import stops, nothing is changed, and the update fails; the error in the job's log names the one-time permission that replaces the data on purpose. |

### Group 8 — CI/CD & Binary Authorization

Standard App_CloudRun Cloud Build / Cloud Deploy integration — see
[App_CloudRun](App_CloudRun.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 9 — Custom SQL Scripts & NFS Instance Targeting

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`,
`custom_sql_scripts_path`, `custom_sql_scripts_use_root` — run SQL from a
GCS bucket after provisioning. `nfs_instance_name` / `nfs_instance_base_name`
let you target or name an existing NFS GCE VM instead of relying on
auto-discovery. See [App_CloudRun](App_CloudRun.md).

### Group 10 — Load Balancer, CDN & Image Retention

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provision Global HTTPS LB + Cloud Armor WAF. |
| `admin_ip_ranges` | `[]` | CIDR ranges exempted from WAF rules. |
| `application_domains` | `[]` | Custom domain names for the HTTPS LB. |
| `enable_cdn` | `false` | Enable Cloud CDN on the HTTPS LB backend. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(set)_ | Artifact Registry cleanup policy. |

### Group 11 — Storage & Filesystem

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Create GCS buckets defined in `storage_buckets`. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Additional GCS bucket — created alongside (not instead of) `Flarum_Common`'s `flarum-assets` bucket. |
| `enable_nfs` | `true` | NFS is on by default so uploaded avatars/attachments persist and are shared. |
| `nfs_mount_path` | `/flarum/app/public/assets` | Where Flarum stores user-uploaded assets. |
| `gcs_volumes` | `[]` | No bucket is mounted into the container by default; add an entry to actually use `flarum-assets` or `data` as a filesystem mount. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `MYSQL_8_0` | Fixed by `Flarum_Common`; only matters if explicitly overridden. |
| `db_name` | `flarum` | Database name. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `flarum` | Application database user. Password auto-generated in Secret Manager. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off / `90` | DB password rotation. |

Several Foundation-mirror variables in this group (`application_database_name`,
`application_database_user`, `db_password_env_var_name`,
`db_host_env_var_name`, `db_user_env_var_name`, `db_name_env_var_name`,
`db_port_env_var_name`, `service_url_env_var_name`, `sql_instance_name`,
`sql_instance_base_name`, `enable_mysql_plugins`, `mysql_plugins`,
`enable_postgres_extensions`, `postgres_extensions`) are declared for
convention parity but not forwarded by `main.tf` — the actual `DB_USER` /
`DB_NAME` / `DB_PASS` env-var names the mondedie image expects are hardcoded
directly, not sourced from these variables.

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` job. |
| `cron_jobs` | `[]` | Forwarded to the Foundation — define recurring Cloud Scheduler-triggered jobs here if needed. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | TCP on port 8888, 30s initial delay, 20×15s window | Startup probe. Generous grace window for the first-boot installer. |
| `liveness_probe` | HTTP `/` , 300s initial delay | Liveness probe — five-minute delay to avoid killing the container mid-install. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Cloud Monitoring uptime check; disabled by default, enable explicitly to activate. |
| `alert_policies` | `[]` | Metric alert policies. |

### Group 15 — Networking

`network_name` is declared for convention parity but not forwarded by
`main.tf` — the VPC network is always auto-discovered.

### Group 21 — Redis Cache & Queue

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | Optional Redis object cache backend. |
| `redis_host` | `""` | Leave empty to use the shared NFS server's IP (requires `enable_nfs = true` or a discoverable NFS server). |
| `redis_port` | `6379` | Redis port. |
| `redis_auth` | `""` | Optional Redis auth password (sensitive). |

### Group 22 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter (requires `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | Access level CIDRs / dry-run mode. |
| `enable_audit_logging` | `false` | Detailed Cloud Audit Logs. |

---

## 5. Outputs

Returned on a successful deployment — the quickest way to locate and explore
the running resources.

| Output | Description |
|---|---|
| `service_name` | Cloud Run service name. |
| `service_url` | Default `run.app` URL of the service. |
| `service_location` | Region the service runs in. |
| `stage_services` | Stage-specific service URLs (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | External HTTPS load balancer IP / URL (when enabled). |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` / `database_user` | Application database name / user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint / port. |
| `storage_buckets` | Created Cloud Storage buckets (`flarum-assets` and `data`). |
| `network_name` / `network_exists` / `regions` | VPC network, presence, regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Monitoring status, channels, uptime checks. |
| `initialization_jobs` | Names of the setup jobs. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | CI/CD status and details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |
| `admin_password_secret` | Secret Manager secret with the generated first password of the administrator (user name: admin). |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_CloudRun](App_CloudRun.md) foundation engine, which validates values *and combinations* at plan time — a read replica without its primary, IAP with no authorized identities, a `gen1` runtime with NFS/GCS mounts, `enable_redis = true` with an empty `redis_host` and no discoverable NFS server, an out-of-range `redis_port`/`backup_retention_days`. Invalid configuration fails the **plan** with a clear, named error before any resource is created, so most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `database_type` | `MYSQL_8_0` | Critical | Selecting a non-MySQL engine breaks the installer and every query. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `container_image_source` | `custom` | Critical | Switching to `prebuilt` bypasses the `FLARUM_VERSION` build-arg mechanism this module relies on to pin the mondedie base-image tag. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. **Restores only into an empty database,** so restore into a new site. On a site with data the import stops, nothing is changed, and the update fails; the error in the job's log names the one-time permission that replaces the data on purpose. |
| `FORUM_URL` (auto-injected) | Actual public URL | High | If you add a custom domain or load balancer, an unmatched `FORUM_URL` breaks absolute links, asset URLs, and redirects. |
| `enable_cloudsql_volume` | `false` (TCP) or `true` (socket) — pick one deliberately | High | Left at its default with restrictive `vpc_egress_setting`/firewall changes, direct private-IP TCP to Cloud SQL can be blocked; switching to `true` requires the socket path to actually mount. |
| `enable_nfs` | `true` | High | Disabling it makes uploaded avatars/attachments ephemeral — lost on container restart or scale-to-zero. Users, discussions and posts are in the database and stay. |
| `max_instance_count` | `1` | High | Scaling beyond 1 without verified shared-storage/lock behaviour risks split sessions and NFS/DB lock contention. |
| `enable_iap` | only when public access not needed | High | IAP blocks all unauthenticated requests, including anonymous forum visitors. |
| `FLARUM_ADMIN_PASS` (auto-generated) | Retrieve before first login | Medium | Not knowing it locks you out of the first administrator account until reset via the database. |
| `php_memory_limit` / `upload_max_filesize` / `post_max_size` | At least the size of your largest file | Low | A larger file is refused. On Cloud Run at most 32 MiB per request. |
| `gcs_volumes` (empty by default) | Add an entry to actually use a bucket | Medium | The `flarum-assets` and `data` buckets are billed and created but do nothing unless explicitly mounted. |
| `min_instance_count` | `1` for an always-reachable forum | Medium | Scale-to-zero (`0`, the default) adds cold-start delay on the first request after idle. |
| `memory_limit` | `2Gi` | Medium | Undersizing PHP-FPM under load risks OOM kills. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |

---

For the foundation behaviour referenced throughout — service identity, scaling and
concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_CloudRun](App_CloudRun.md)**. Flarum-specific application configuration
shared with the GKE variant — the admin credential, database bootstrap, container
image build, core settings, and health probe defaults — is described in
**[Flarum_Common](Flarum_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Flarum on Cloud Run](../labs/Flarum_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Flarum on GKE Autopilot](Flarum_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [Flarum Common — Shared Application Configuration](Flarum_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [Fider on Google Cloud Run](Fider_CloudRun.md), [Formbricks on Google Cloud Run](Formbricks_CloudRun.md), [LimeSurvey on Google Cloud Run](LimeSurvey_CloudRun.md), [Rallly on Google Cloud Run](Rallly_CloudRun.md) in the **Community & Voice of Customer** solution.
