---
title: "Navidrome on Google Cloud Run"
description: "Configuration reference for deploying Navidrome on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Navidrome on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Navidrome_CloudRun.png" alt="Navidrome on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Navidrome is a free, open-source (GPLv3) self-hosted, Subsonic-compatible music
streaming server written in Go. It scans a music library, serves it through a fast
web UI, and speaks the Subsonic/OpenSubsonic API so any compatible mobile or desktop
client can stream from it. This module deploys Navidrome on **Cloud Run v2** on top
of the [App_CloudRun](App_CloudRun.md) foundation, which provisions and manages the
shared Google Cloud infrastructure.

This guide focuses on the cloud services Navidrome uses and how to explore and
operate them from the Google Cloud Console and the command line. For the mechanics
common to every Cloud Run application — service identity, ingress and load
balancing, scaling and concurrency, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC Service Controls, backups, and the deployment lifecycle — refer to the
[App_CloudRun foundation guide](App_CloudRun.md) rather than repeating them here.

---

## What Navidrome costs on RAD, and how that compares

**Navidrome on RAD's Cloud Run module costs about US$33 a month, with the module fee charged once in RAD credits.** Need Navidrome to stay up continuously, scale across pods, or run beside other Kubernetes workloads — or see the [GKE guide](Navidrome_GKE.md) for that option. If you only need it occasionally — a demo, a seasonal project, something you're evaluating — a RAD-managed project can be deleted and restored within 30 days at no extra charge instead of paying for it to sit idle. See **Pause it for free**, below. Figures are as at 8 October 2026; sources are listed at the end of this section.

### What you pay on RAD

RAD deploys **Navidrome**, which is open source, so there is no licence fee per user. You pay for
three things:

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 40 credits (US$4 at the top-up price) | 36 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$33 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **23 credits a day**, about 690 a month (about US$69 at the top-up price) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second set of them.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| Cloud Run, 1x vCPU / 1 GiB (warm) | US$13.14 |
| NFS/cache file server (small VM) | US$13.43 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| **Total** | **about US$33** |

### How it compares

- **No turnkey managed SaaS was verified for Navidrome itself**, so the honest comparison is a self-managed server: a Hetzner CPX22 (2 vCPU/4 GB) costs about $24/month, a DigitalOcean 2 vCPU/4 GB Droplet about $24/month, and a GCP Compute Engine e2-standard-2 (2 vCPU/8 GB) about $49/month.
- This is a light workload — a cheaper, smaller VPS class than the reference boxes below would also do the job; the figures are shown for a like-for-like comparison.
- This is a personal music server, not a team product with a licensed SaaS competitor — the comparison that matters is self-hosting it yourself versus letting RAD manage the project, not RAD versus a streaming subscription (a streaming service doesn't host *your own* library).
- **The VPS price is not the whole cost.** On a bare VPS you are also the one patching the OS, rotating backups and keeping the database (if any) healthy. RAD's managed Cloud SQL, Secret Manager and monitoring cover that for you, which is the real argument for RAD over a cheaper box — not the sticker price.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Navidrome runs in **a project RAD manages for you**, you have a second option that goes well
beyond scaling to zero: **delete the whole project, and restore it within 30 days for close to
nothing.** This suits Navidrome you only need occasionally — a demo, an evaluation, a seasonal
project — far better than running it continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then asks Google to
  delete the project. Google does not remove the project immediately: it keeps it, recoverable,
  for 30 days. Because billing is already unlinked, nothing is charged while it waits. Unlike
  deleting one module, this does not tear down the VM or the compute resource
  one by one — the whole project, and everything in it, simply stops.
- **Restoring is a check, not a rebuild.** Within 30 days, the project's owner can restore
  it. RAD asks Google to undelete the project and reattaches its billing account, then asks you to
  run **Update** on each deployment to confirm everything came back. Because nothing was
  individually destroyed, that Update finds the same resources already there — it is a check, not a
  rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **So a month of occasional use can cost a few dollars, not the US$69 a month of keeping it running.** Deploy Navidrome, use
  it for a while, delete the project. Restore it next time you want it, confirm with Update, and
  delete it again when you're done. You pay only for the module fee once and whatever
  time Navidrome was actually live.
- **What this needs.** You must own the project (not a bring-your-own one RAD only manages billing
  for), and you restore it yourself within the 30 days — after that, Google deletes it for good.
  Restoring is admitted like creating a new project: your purchased credit balance must still clear
  the tier's floor (100 credits for the sandbox tier most study and demo use fits). Google says most
  services are fully working again within 36 hours of a restore.
- **One real gap: nightly backups don't survive.** Backups are written to a bucket inside the
  project, and that bucket keeps deleted objects for only 7 days (Cloud Storage soft delete, as the
  module sets it), so do not count on it once you delete the project — even though the project
  itself is recoverable for 30 days. If you've customised Navidrome and want to keep that work, copy
  a backup out (to Google Drive, or a bucket outside the project) before you delete. For a default
  installation with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

The option above only applies to a RAD-managed project; **in your own project, or once the 30-day
window has passed, the way to stop paying is to delete the deployment and deploy it again when you
need it.**

- **What a redeploy costs.** The module fee again (builds are included): 40 credits (US$4.00) in your own project, or 36
  credits in a RAD-managed one. Deleting saves money once Navidrome would otherwise sit unused for
  about 4 days or more in your own project (about US$1.09 a
  day), or about 2 days or more in a RAD-managed one (23 credits a
  day).
- **Most of the running cost is usually the database and any shared file/cache VM.** They stop only
  when nothing else in the project uses them, so deleting Navidrome while something else shares the
  project saves only this app's own compute part.
- **Keep your data first.** Nightly backups go to a bucket inside the deployment and are deleted
  with it, so copy the latest backup out before deleting if you want to keep it.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant gets
  Navidrome in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the
  trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own.
  Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs Navidrome for a client from a
  ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low, billing
  pauses and the data is kept, so nobody receives an unexpected charge. At the end the partner hands
  the project over and the deployments become the client's own.
- Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR, by
  card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the 30-day recovery window and what it says about Cloud Storage objects without soft delete; RAD fees and the daily-credit estimates from [radmodules.dev/pricing](https://radmodules.dev/pricing). Prices change; check each source before relying on a figure.

## 1. Overview

Navidrome runs as a single Go container on Cloud Run v2. The deployment wires
together a focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Go music server, 1 vCPU / 1 GiB by default, pinned to a single warm instance |
| Persistence | Cloud Filestore (NFS) | The `/data` directory (SQLite DB, metadata cache, search index) is an NFS share |
| Database | Internal SQLite (embedded) | No Cloud SQL — Navidrome keeps all state in a SQLite file under `/data` |
| Secrets | Secret Manager | Generated `admin` password (`ND_DEVAUTOCREATEADMINPASSWORD`) when `enable_admin_password = true` |
| Ingress | Cloud Run URL / Cloud Load Balancing | `internal` by default; optional external HTTPS load balancer + custom domain |
| Image delivery | Artifact Registry | The `deluan/navidrome` image is mirrored in before deployment |

**Sensible defaults worth knowing up front:**

- **There is no external database.** Navidrome stores its entire state — the SQLite
  database, metadata cache, and search index — under a single `/data` directory. No
  Cloud SQL instance, no `db-init` job, and no Redis are provisioned
  (`database_type = NONE`; `enable_redis = false`).
- **`/data` must persist across revisions, on NFS.** Cloud Run has no block device, and
  GCS FUSE cannot host a SQLite database (no POSIX locking; it rejects SQLite's
  out-of-order writes). So `enable_nfs = true` (default) mounts the shared NFS volume at
  `/data` (`nfs_mount_path`), and the GCS FUSE mount of the `storage` bucket there is
  switched off whenever NFS is on. Without a persistent `/data`, every new revision
  starts with an empty library and re-runs the first-boot scan and setup.
- **The container listens on port 4533.** Cloud Run routes HTTP traffic to
  Navidrome's default web/API port. `GET /ping` returns `{"status":"ok"}` (200,
  unauthenticated) once the server is up.
- **A generated admin account by default.** `enable_admin_password = true` generates
  a random 24-character password, stores it in Secret Manager, and injects it as
  `ND_DEVAUTOCREATEADMINPASSWORD` so the `admin` user is auto-created on first boot.
  Retrieve it from Secret Manager and change it after first login. Set
  `enable_admin_password = false` to create the first admin through the web wizard
  instead.
- **A single warm instance is the default.** `min_instance_count = 1` keeps the
  server warm (avoiding cold-start latency mid-stream) and `max_instance_count = 1`
  keeps a single shared SQLite library on a single volume. **Do not run multiple
  replicas** — Navidrome is a single-writer server; concurrent writers against one
  SQLite file corrupt the library.
- **The music library is not auto-mounted.** `ND_MUSICFOLDER = /music` is set, but the
  module does not mount anything there — supply the music collection via a `gcs_volumes`
  mount (or NFS) at `/music`.
- **Public ingress requires the generated admin password.** A plan-time guard rejects
  `ingress_settings = "all"` unless `enable_admin_password = true` — otherwise the
  first-run wizard is open to whoever reaches the URL first.
- **Only one container uses the data at a time.** The app keeps its data in a file that two containers
  must not use together. A small extra container (`rad-one-owner`) takes care of that. At an update the
  new container waits until the old one has ended, so the site is not reachable for a short time (about 20 to 45 seconds in the measured apps). At most one container runs, also with a higher
  `max_instance_count`. If an update fails, the old version keeps running or takes the data back.
  The **first** update of a site from before this change is longer: about 7 minutes, with the site
  not reachable for about 2 minutes, in two parts. Do not set the scaling by hand to more than one
  container, do not split the visitors between two versions, and do not go back to a version without
  the extra container. With `min_instance_count = 0` the site can take up to about 4 minutes to answer
  after a wake-up, about 1 in 3 times; see the App_CloudRun guide.

On Cloud Run, do not add or remove an own bucket (`gcs_volumes`) while the site is in use: the old and the new version can then write to the data at the same time and damage it. Until a later release, make this choice when the site is first installed.

> **Cloud Run vs GKE — pick the right home for your library.**
> **Cloud Run (this module)** mounts `/data` from the shared NFS volume. It is
> simple, runs a single warm instance, and suits a demo or a small personal library;
> network storage is slower than a block device for the SQLite-heavy `/data` directory. **[Navidrome_GKE](Navidrome_GKE.md)** runs as a StatefulSet
> with a real **block PVC** at `/data`, giving the correct filesystem semantics the
> embedded SQLite database needs — the recommended choice for a larger or busier
> library, with optional NFS for a large music collection.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names are
reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the Navidrome service

Navidrome runs as a Cloud Run v2 service. Because the library is a single SQLite
store on a single volume, the service is pinned to one instance rather than
autoscaled. Each deployment creates an immutable revision; traffic can be split
across revisions for safe rollouts.

- **Console:** Cloud Run → select the service for revisions, traffic, logs, and
  metrics.
- **CLI:**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

See [App_CloudRun](App_CloudRun.md) for scaling, concurrency, execution
environment, and traffic splitting.

### B. Persistent data store (SQLite on `/data`)

Navidrome has **no external database**. Its entire state — the SQLite database, the
metadata cache, and the search index — lives under `/data` (`ND_DATAFOLDER = /data`).
There is no Cloud SQL instance, no Auth Proxy, and no initialization Job to create a
schema; Navidrome creates and migrates its own SQLite database on first start.

Because everything important is a file under `/data`, persisting that directory
**is** persisting the whole server. On Cloud Run it is the NFS share mounted at
`/data` (`enable_nfs = true`, `nfs_mount_path = "/data"`).

- **Inspect the mounted volume on the running revision:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].volumeMounts)'
  ```

### C. Cloud Storage — the `/data` bucket (and music library)

A dedicated **Cloud Storage** bucket (name suffix `storage`) is provisioned
automatically. It is mounted at `/data` via **GCS FUSE** only when NFS is disabled
(`enable_gcs_storage_volume = !enable_nfs`) — not recommended, since SQLite cannot run
safely on GCS FUSE. The bucket is
`STANDARD` class, `force_destroy = true`, versioning off, with
`public_access_prevention = enforced`. The **music library** at `/music` is not
mounted automatically — declare an additional GCS FUSE volume via `gcs_volumes` (or
enable NFS) pointing at your music collection.

- **Console:** Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/        # bucket name is in the Outputs
  ```

See [App_CloudRun](App_CloudRun.md) for GCS FUSE mount options and CMEK.

### D. Secret Manager & the admin password

When `enable_admin_password = true` (the default), the Common layer generates a
24-character random password, stores it in Secret Manager as
`secret-<prefix>-navidrome-admin-password`, and injects it as
`ND_DEVAUTOCREATEADMINPASSWORD` so Navidrome auto-creates the `admin` user on first
boot. There is no encryption key or JWT secret to manage.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~navidrome-admin-password"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md) for injection and rotation details.

### E. Networking & ingress

By default `ingress_settings = "internal"`, so the service is reachable only from
within the VPC — appropriate for a private music server. Set `ingress_settings = "all"`
for a public `run.app` URL (requires `enable_admin_password = true`, enforced at plan
time), or layer on an external HTTPS load balancer with a custom domain, Cloud CDN,
and Cloud Armor. VPC egress control governs outbound connectivity.

- **Console:** Cloud Run (service URL); Network services → Load balancing.
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging & Monitoring

Container logs flow to Cloud Logging; Cloud Run metrics flow to Cloud Monitoring,
with optional uptime checks and alert policies.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Navidrome Application Behaviour

- **No initialization Job.** Navidrome needs no `db-init` step — it creates and
  migrates its own SQLite database under `/data` the first time it starts. Leave
  `initialization_jobs` empty unless you have custom data-loading tasks.
- **Admin auto-creation on first boot.** With `enable_admin_password = true`,
  `ND_DEVAUTOCREATEADMINPASSWORD` is injected and Navidrome creates the `admin` user
  with the generated password on first start. Log in as `admin`, retrieve the
  password from Secret Manager, and change it. With `enable_admin_password = false`,
  the first access serves a **create-admin wizard** instead — complete it immediately
  so nobody else can claim the admin account.
- **Library scan runs on start.** Navidrome scans `ND_MUSICFOLDER` (`/music`) on
  startup and periodically; a large collection takes time to index into the SQLite
  database and search index under `/data`.
- **`/data` is the single source of truth — persist it.** All library state is on the
  NFS-backed `/data` volume. Changing `nfs_mount_path` or disabling NFS orphans the
  database, users, playlists, and play counts. Keep Cloud Run to light/personal use
  and move a larger library to the GKE block-PVC variant.
- **Custom image is a thin wrapper.** The Dockerfile is
  `ARG NAVIDROME_VERSION=0.54.5` / `FROM deluan/navidrome:${NAVIDROME_VERSION}`, so
  `image_source = "custom"` and the Foundation mirrors it into Artifact Registry
  (`enable_image_mirroring = true`). `application_version = "latest"` resolves to the
  pinned `0.54.5` via the app-specific `NAVIDROME_VERSION` build arg — it is **not**
  overwritten by the Foundation's generic `APP_VERSION` injection.
- **Health path.** Startup and liveness probes target `GET /ping`, which returns
  `{"status":"ok"}` (200) without authentication once the server is ready. The
  startup probe allows a 15-second initial delay with a generous retry window; the
  liveness probe polls every 30 seconds.
- **Inspect the running revision's image and env:**
  ```bash
  gcloud run services describe <service-name> \
    --region "$REGION" --project "$PROJECT" \
    --format='value(spec.template.spec.containers[0].image)'
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Navidrome are listed; every other input is
inherited from [App_CloudRun](App_CloudRun.md) with its standard behaviour.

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
| `application_name` | `navidrome` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `Navidrome Music Server` | Human-readable name shown in the Console. |
| `description` | `Navidrome — self-hosted, Subsonic-compatible music streaming server` | Service description. |
| `application_version` | `latest` | Navidrome image tag; `latest` pins to `0.54.5` via the `NAVIDROME_VERSION` build arg. |
| `enable_admin_password` | `true` | Generate a random `admin` password in Secret Manager and inject `ND_DEVAUTOCREATEADMINPASSWORD`. Required for public ingress. |

> **Before the update to 0.54.5.** With `application_version = "latest"` a site takes this step at its next
> update. Make a backup first: the new version changes the site's data, and version 0.54.3 may not be able
> to read it afterwards. To go back, install a new site with `application_version = "0.54.3"` and restore
> that backup into it. This way back has not been tried.

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `1000m` | CPU per instance; raise for large-library scanning. |
| `memory_limit` | `1Gi` | Memory per instance; Navidrome holds its search index in memory — size to the library. |
| `min_instance_count` | `1` | Keep 1 to stay warm and avoid cold starts mid-stream. |
| `max_instance_count` | `1` | **Keep at 1.** One shared SQLite library on one volume — never run multiple replicas. |
| `container_port` | `4533` | Navidrome's web/API port. |
| `execution_environment` | `gen2` | Gen2 required for GCS FUSE and NFS mounts. |
| `timeout_seconds` | `300` | Maximum request duration (0–3600 seconds). |
| `enable_cloudsql_volume` | `false` | Navidrome has no Cloud SQL — leave `false`. |
| `enable_image_mirroring` | `true` | Mirror `deluan/navidrome` into Artifact Registry. |
| `traffic_split` | `[]` | Split traffic across revisions for staged rollouts. |

### Group 5 — Access & Ingress Control

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | `internal` keeps the server VPC-private; `all` (public) requires `enable_admin_password = true`. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Route only RFC 1918 traffic via VPC. |
| `enable_iap` | `false` | Require Google sign-in in front of Navidrome. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access through IAP. |

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra `ND_*` settings; override `ND_MUSICFOLDER` / `ND_DATAFOLDER` here if you remap volumes. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency. |

### Group 7 — Backup & Restore

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). With no SQL database the job `SERVICE-files-export` archives `/data` on the shared disk and copies the `storage` bucket — see [App_CloudRun](App_CloudRun.md). |
| `backup_retention_days` | `7` | Retention; raise for production. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore `/data` from an archive of the backup job (`backup_source = "gcs"` only) into a **new** site, before Navidrome starts; a site whose folder already holds files is refused. See [App_CloudRun](App_CloudRun.md). |

### Group 8 — CI/CD & Binary Authorization

Standard App_CloudRun Cloud Build / Cloud Deploy integration — see
[App_CloudRun](App_CloudRun.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

Do not switch `enable_cloud_deploy` on for a site with data yet: in many applications the stages work on the data of the main site.

### Group 9 — Custom Initialization & SQL

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — **not applicable to Navidrome** (no SQL database);
retained for foundation compatibility. Also hosts `nfs_instance_name` /
`nfs_instance_base_name` for NFS discovery.

### Group 10 — Load Balancer, CDN & Image Retention

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Provision Global HTTPS LB + Cloud Armor WAF. |
| `admin_ip_ranges` | `[]` | CIDR ranges exempted from WAF rules. |
| `application_domains` | `[]` | Custom domain names for the HTTPS LB. |
| `enable_cdn` | `false` | Enable Cloud CDN on the HTTPS LB backend. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | `7` / `true` / `30` | Artifact Registry cleanup policy. |

### Group 11 — Storage & Filesystem

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provision the Navidrome `/data` bucket (created automatically) and any extras. |
| `storage_buckets` | `[]` | Additional GCS buckets beyond the auto-provisioned `storage` bucket. |
| `enable_nfs` | `true` | Mounts the shared NFS volume at `/data` for the SQLite database. Keep on — GCS FUSE cannot host SQLite. |
| `nfs_mount_path` | `/data` | Mount path inside the container. |
| `gcs_volumes` | `[]` | Additional GCS FUSE mounts — use to mount the music library at `/music`. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `NONE` | Fixed to `NONE` by Navidrome_Common — Navidrome uses embedded SQLite, no Cloud SQL. |
| `database_password_length` | `32` | Inert; forwarded for foundation compatibility. |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off | Not applicable — no SQL database. |

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Navidrome needs no init job; provide only for custom data-loading tasks. |
| `cron_jobs` | `[]` | Optional Cloud Run jobs for maintenance tasks. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/ping` 15s delay | Startup probe; `/ping` returns `{"status":"ok"}` (200) once ready. |
| `liveness_probe` | HTTP `/ping` 30s delay | Liveness probe. |
| `startup_probe_config` | HTTP `/ping` | Alternative structured startup probe. |
| `health_check_config` | HTTP `/ping` | Alternative structured liveness probe. |
| `uptime_check_config` | `{ path="/ping" }` | Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Metric alert policies. |

### Group 21 — Redis (forwarded for foundation compatibility)

`enable_redis` is set to `false` by this module and Navidrome uses no cache or queue;
`redis_host` / `redis_port` / `redis_auth` are inert. Leave at defaults.

### Group 22 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter (requires `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | `[]` / `true` | Access level CIDRs / dry-run mode. |
| `enable_audit_logging` | `false` | Detailed Cloud Audit Logs. |

---

## 5. Outputs

Returned on a successful deployment — the quickest way to locate and explore the
running resources.

| Output | Description |
|---|---|
| `service_name` | Cloud Run service name. |
| `navidrome_url` | Service URL for the Navidrome web UI / Subsonic API (VPC-internal when `ingress_settings = internal`). |
| `service_location` | Region the service runs in. |
| `stage_services` | Stage-specific service URLs (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | External HTTPS load balancer IP / URL (when enabled). |
| `storage_buckets` | Created Cloud Storage buckets (including the `/data` bucket). |
| `network_name` / `network_exists` / `regions` | VPC network, presence, regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Monitoring status, channels, uptime checks. |
| `initialization_jobs` | Names of any setup jobs (empty for a default Navidrome deploy). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | CI/CD status and details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |
| `admin_password_secret` | Secret Manager secret with the generated first password of the administrator (user name: admin). Empty when enable_admin_password is false. |

The generated admin password is not returned as an output; retrieve it from Secret
Manager (`secret-<prefix>-navidrome-admin-password`, see §2 / §4.D).

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_CloudRun](App_CloudRun.md) foundation engine, which validates values *and combinations* at plan time — a `gen1` runtime with NFS/GCS mounts, IAP with no authorized identities, an out-of-range `container_port`/`backup_retention_days`/`timeout_seconds`. A Navidrome-specific guard additionally rejects `ingress_settings = "all"` unless `enable_admin_password = true`, and `min_instance_count > max_instance_count`. Invalid configuration fails the **plan** with a clear, named error before any resource is created, so most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `enable_nfs` / `nfs_mount_path` | `true` / `/data` | Critical | The NFS share at `/data` holds the SQLite database, users, and playlists; turning NFS off puts the database on GCS FUSE, which corrupts SQLite writes. |
| `max_instance_count` | `1` | Critical | Multiple replicas write to one SQLite file and corrupt the library. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. |
| `ingress_settings = "all"` without `enable_admin_password` | keep admin password on | Critical | Blocked at plan time — a public URL with an open first-run wizard lets a stranger claim the `admin` account. |
| `execution_environment` | `gen2` | High | Gen1 cannot mount NFS, so `/data` never persists. |
| `min_instance_count` | `1` | High | Scale-to-zero cold-starts interrupt in-progress streams and re-open the library. |
| `memory_limit` | `1Gi` (raise for large libraries) | High | Navidrome holds its search index in memory; too little OOM-kills the server while scanning. |
| `ND_MUSICFOLDER` mount | Provide music at `/music` | High | Without a `gcs_volumes`/NFS mount at `/music`, the library is empty — nothing to stream. |
| `enable_admin_password` | `true` | Medium | Off leaves an open create-admin wizard on first access; complete it immediately or restrict ingress. |
| `ingress_settings` | `internal` unless public | Medium | `all` exposes the music server to the internet — pair with IAP or Cloud Armor. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short to recover an older library snapshot. |
| Generated admin password | Change after first login | Medium | The bootstrap password sits in Secret Manager; rotate it in-app for real users. |

---

For the foundation behaviour referenced throughout — service identity, scaling and
concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_CloudRun](App_CloudRun.md)**. Navidrome-specific application configuration
shared with the GKE variant is described in
**[Navidrome_Common](Navidrome_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Navidrome on Cloud Run](../labs/Navidrome_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Navidrome on GKE Autopilot](Navidrome_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [Navidrome Common — Shared Application Configuration](Navidrome_Common.md) — the configuration shared by both deployment targets.
