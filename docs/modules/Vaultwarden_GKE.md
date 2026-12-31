---
title: "Vaultwarden on GKE Autopilot"
description: "Configuration reference for deploying Vaultwarden on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Vaultwarden on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Vaultwarden_GKE.png" alt="Vaultwarden on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Vaultwarden is a lightweight, self-hosted Bitwarden-compatible password manager written
in Rust. This module deploys Vaultwarden on **GKE Autopilot** on top of the
[App_GKE](App_GKE.md) foundation, which provisions and manages the shared Google Cloud
and Kubernetes infrastructure.

This guide focuses on the cloud services Vaultwarden uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics that are
common to every GKE application — Workload Identity, ingress, autoscaling, CI/CD,
Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the
deployment lifecycle — refer to the [App_GKE foundation guide](App_GKE.md) rather
than repeating them here.

---

## What Vaultwarden costs on RAD, and how that compares

**Running Vaultwarden on GKE Autopilot in your own Google Cloud project costs about US$75.06/month in Google Cloud charges** (about US$148.06 if this isn't your only Autopilot cluster), on top of a one-off 110-credit RAD module fee (US$11) — higher than the Cloud Run module's fee because this variant has no shared NFS volume (its data lives on the pod and the database). GKE Autopilot suits Vaultwarden that must run beside other Kubernetes workloads; for the lowest cost, see the [Cloud Run guide](Vaultwarden_CloudRun.md) instead. In a RAD-managed project the module fee drops to 99 credits (10% lower) — see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below.

### What you pay on RAD

| | Own project | RAD-managed project |
|---|---|---|
| Module fee (one-off) | 110 credits | 99 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | US$75.06/month, billed by Google at list price | ~108 credits/day (about 3,240/month, US$324 at the top-up price), metered at list price plus RAD's margin |

**Why the two columns differ.** The RAD-managed figure includes the GKE cluster's management fee (about US$73 a month) and the project's shared foundation. In your own project, Google's free tier covers the management fee of one cluster per billing account, which the own-project figure assumes. It is estimated from Google's list prices, because there is not yet enough RAD-managed GKE history to measure it, so the deploy confirmation does not quote it. A second GKE application in the same RAD-managed project shares the cluster and adds only its own pods.

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan.

**Default running cost in your own project**

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 0.5x vCPU / 0.5 GiB | US$18.04 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| **Total** | **US$75.06** |


*The GKE cluster management fee is excluded from the total above because it is shared across every GKE app in the project — $0 if this is the only one, otherwise roughly $73/month split across however many you run.*

### How it compares

- **Bitwarden**'s own hosted service, which Vaultwarden is compatible with, charges per user: Teams is $4/user/month and Enterprise $6/user/month (billed annually) — verified on Bitwarden's pricing page, 8 October 2026. RAD's own-project running cost here is a flat ~US$75/month regardless of headcount.
- A self-managed VPS comparison, sized to Vaultwarden's small 0.5 vCPU / 0.5 GiB pod: a Hetzner CPX11 or DigitalOcean 1 vCPU/2GB Droplet runs about $6-12/month — plus your own time for Postgres backups and patching, and no Kubernetes control plane to run.
- As with the Cloud Run variant, Vaultwarden's own running cost crosses Bitwarden Teams' per-seat price at around 19 users; below that, Bitwarden's own hosting is cheaper in cash terms, and RAD's case is full control of the data.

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
you've customised Vaultwarden and want to keep that work, copy a backup out (to Google Drive, or a
bucket outside the project) before deleting. For a default install with nothing irreplaceable in it,
this does not matter.

### Pay only while you use it, the other way: delete and redeploy

In your own project, or once 30 days have passed on a RAD-managed one, there is no free pause —
deleting removes the resources for good, and bringing Vaultwarden back means redeploying from
scratch. That costs about 113-116 credits in your own project, or about
102-105 credits in a RAD-managed one.

Deleting only saves money once Vaultwarden would otherwise sit unused long enough to clear that
redeploy cost against its own running cost — about 5 days or more in your own project
(about US$2.50 a day), or about 1 day or more in a RAD-managed one
(108 credits a day).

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

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; [radmodules.dev/pricing](https://radmodules.dev/pricing) for RAD's own fees and daily-credit estimates; [Google's project delete/restore documentation](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore claims; [Bitwarden pricing](https://bitwarden.com/pricing/).

## 1. Overview

Vaultwarden runs as a compiled Rust binary in a StatefulSet. The deployment wires
together a focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Rust binary pods, 500m CPU / 512 Mi by default, one pod by default (`max_instance_count = 1`) |
| Database | Cloud SQL for PostgreSQL 15 (default) or MySQL 8.0 | Configurable engine; the init job adjusts automatically |
| Per-pod storage | Kubernetes PersistentVolumeClaim | 10 Gi at `/data` for vault data, RSA keys, and attachments |
| Object storage | Cloud Storage | A dedicated `vaultwarden-attachments` bucket |
| Secrets | Secret Manager | Database password; Vaultwarden manages its own admin token internally |
| Ingress | Cloud Load Balancing | External LoadBalancer, optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **StatefulSet with a 10 Gi PVC is the default.** Vault data (`/data`) persists across
  pod restarts and upgrades. Do not switch to Deployment while `stateful_pvc_enabled =
  true`.
- **Registrations are closed by default.** `signups_allowed = false` prevents
  anonymous account creation. Enable only during initial admin setup, then disable.
- **No admin token is auto-generated.** The `/admin` panel is disabled unless you
  provide `ADMIN_TOKEN` in `environment_variables`. This is the secure default.
- **The site's own address is used unless you set `domain`.** Passkeys, TOTP QR codes and the links
  in invitations depend on it. Set `domain` when people reach the site under another name.
- **Health probes target `/alive`**, Vaultwarden's dedicated lightweight health
  endpoint. Vaultwarden starts quickly as a Rust binary; the startup probe uses a 30 s
  initial delay.
- **Session affinity is `ClientIP` by default** to route a given Bitwarden client
  consistently to the same pod.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the Vaultwarden workload

Vaultwarden pods are scheduled on Autopilot, which bills for the CPU/memory the pods
actually request. A StatefulSet with a PersistentVolumeClaim backs the `/data`
directory so vault data survives pod restarts and upgrades. Horizontal Pod Autoscaling
sizes the workload between the minimum and maximum replica counts. Both default to 1, so
one pod runs: every container runs Vaultwarden's job scheduler, and with more than one
timed jobs such as reminder mails run once per container. Raise `max_instance_count` only
if you accept that.

- **Console:** Kubernetes Engine → Workloads → select the Vaultwarden workload to see
  pods, revisions, and events. Kubernetes Engine → Services & Ingress shows the
  external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc,hpa,pvc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" statefulset/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  kubectl describe pvc -n "$NAMESPACE"          # per-pod storage status
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the StatefulSet
workload type are managed.

### B. Cloud SQL — PostgreSQL 15 or MySQL 8.0

Vaultwarden stores all vault data in a managed Cloud SQL instance. The default engine
is **PostgreSQL 15**; set `database_type = "MYSQL_8_0"` to use MySQL instead. Pods
connect privately through the **Cloud SQL Auth Proxy** sidecar over a Unix socket,
so no public IP is exposed. On first deploy an initialization Job creates the
application database and user.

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

### C. PersistentVolumeClaim and Cloud Storage

Vault data (the Vaultwarden SQLite fallback state, RSA signing keys, attachment
metadata, and 2FA configuration) is written to a per-pod **PersistentVolumeClaim**
at `/data`. A dedicated **Cloud Storage** bucket (`vaultwarden-attachments`) is also
provisioned for attachment files; the workload service account is granted access
automatically.

- **Console:** Kubernetes Engine → Storage → PersistentVolumeClaims; Cloud Storage →
  Buckets for the attachments bucket.
- **CLI:**
  ```bash
  kubectl get pvc -n "$NAMESPACE"
  kubectl describe pvc -n "$NAMESPACE" <pvc-name>
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<attachments-bucket>/      # bucket name is in the Outputs
  ```

See [App_GKE](App_GKE.md) for GCS Fuse and CMEK options.

### D. Secret Manager

The database password is stored as a Secret Manager secret and injected into pods at
runtime. Vaultwarden manages its own internal admin token and RSA signing keys within
the `/data` volume — those are not stored in Secret Manager.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

The database password secret name is in the [Outputs](#5-outputs). See
[App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### E. Networking & ingress

By default the workload is exposed through an external Cloud Load Balancing IP. A
custom domain with a Google-managed certificate can be enabled, and a static IP can
be reserved so the address survives redeploys. Cloud Armor is strongly recommended
to protect the Vaultwarden login endpoints from brute-force attacks.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud Armor, and
static IP details.

### F. Cloud Logging & Monitoring

Pod stdout/stderr flow to Cloud Logging; GKE and Cloud SQL metrics flow to Cloud
Monitoring. An uptime check targeting `/alive` can be enabled.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Vaultwarden Application Behaviour

- **First-deploy database setup.** An initialization Job creates the Vaultwarden
  database and user and grants privileges before the application starts. It is
  idempotent and safe to re-run. The correct job image is selected automatically:
  `postgres:15-alpine` for PostgreSQL, `mysql:8.0-debian` for MySQL.
- **No schema migrations on start.** Vaultwarden manages its own internal schema
  evolution automatically. The init job only creates the database and user; no
  migration command is needed.
- **No scheduled tasks required.** Unlike many web applications, Vaultwarden has no
  mandatory cron jobs. All vault operations are request-driven.
- **Health path.** Both the startup and liveness probes target `/alive`, which returns
  `OK` when the server is ready. The initial delay is 30 s, matching Vaultwarden's
  fast Rust startup.
- **Admin panel.** The `/admin` panel is disabled unless `ADMIN_TOKEN` is provided via
  `environment_variables`. Generate a secure token and pass it as a non-secret env var
  (or reference it from Secret Manager via `secret_environment_variables`).
- **SMTP for notifications.** Vaultwarden uses SMTP for account verification, 2FA
  recovery codes, and emergency-access emails. Configure `SMTP_HOST`, `SMTP_PORT`,
  `SMTP_FROM`, `SMTP_USERNAME`, and `SMTP_PASSWORD` (via `secret_environment_variables`)
  as a complete set — partial SMTP configuration causes silent delivery failures.
  Without `SMTP_HOST` Vaultwarden runs without mail, and `SMTP_FROM` is ignored.
- **Inviting people without a mail server.** Sign-ups can stay closed. Invite the person's address in
  your organisation (**Admin Console → Members**) and tell them yourself: they open the site, choose
  **Create account** with that address, and you then confirm them in the member list.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Vaultwarden are listed; every other input is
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

### Group 3 — Application Identity & Vaultwarden Settings

| Variable | Default | Description |
|---|---|---|
| `application_name` | `vaultwarden` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `Vaultwarden Password Manager` | Friendly name shown in the Console. |
| `application_description` | _(set)_ | Workload description annotation. |
| `application_version` | `1.38.0` | Vaultwarden image version tag; increment to roll out a new version. |
| `domain` | `""` | **Full public URL** (e.g. `https://vault.example.com`). Used for WebAuthn, TOTP QR codes, invitations and attachment links. Empty: the site's own address. |
| `signups_allowed` | `false` | Allow new user self-registration. Enable only during initial setup; disable immediately after creating admin accounts. |
| `web_vault_enabled` | `true` | Serve the Vaultwarden web UI. Disable for API-only access via native clients. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_image_source` | `custom` | `custom` builds from the Dockerfile; `prebuilt` uses an existing image URI. |
| `cpu_limit` | `500m` | CPU per pod. Vaultwarden is a lightweight Rust binary. |
| `memory_limit` | `512Mi` | Memory per pod. |
| `min_instance_count` | `1` | Minimum replicas. Keep ≥ 1 to avoid vault unavailability on cold start. |
| `max_instance_count` | `1` | Maximum replicas (autoscaler ceiling). Default 1: every container runs Vaultwarden's job scheduler; more than one runs timed jobs such as reminder mails once per container. |
| `container_port` | `80` | Vaultwarden's Rocket HTTP port. Must match `ROCKET_PORT`. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar for Unix socket connections. Required. |
| `enable_vertical_pod_autoscaling` | `false` | Let Autopilot tune resource requests automatically. |

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | _(SMTP/log defaults)_ | Plain-text settings. Core `ROCKET_PORT`, `SIGNUPS_ALLOWED`, `WEB_VAULT_ENABLED`, `DATA_FOLDER`, and optionally `DOMAIN` are injected automatically. Default includes `LOG_LEVEL=warn`, `SHOW_PASSWORD_HINT=false`, and SMTP stub values. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name (e.g. `{ SMTP_PASSWORD = "vaultwarden-smtp-pass" }`). |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification cadence. |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | How the Service is exposed. |
| `workload_type` | `StatefulSet` | Use StatefulSet for persistent `/data` storage (default and recommended). |
| `session_affinity` | `ClientIP` | Routes a given client consistently to the same pod. |
| `network_tags` | `["nfsserver"]` | Node/pod network tags for firewall rules. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `gke_cluster_name` | `""` | GKE cluster name; leave empty for auto-discovery. |
| `namespace_name` | `""` | Kubernetes namespace; leave empty to auto-generate. |

### Group 7 — StatefulSet Persistent Storage

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `true` | Provision a PVC for Vaultwarden's `/data` directory. |
| `stateful_pvc_size` | `10Gi` | PVC size. Increase for large vaults with many attachments. |
| `stateful_pvc_mount_path` | `/data` | Mount path, matching the `DATA_FOLDER` env var. |
| `stateful_pvc_storage_class` | `standard-rwo` | Kubernetes StorageClass. |
| `stateful_headless_service` | `null` | Create a headless Service for StatefulSet DNS. |
| `stateful_pod_management_policy` | `null` | Pod creation order: `OrderedReady` or `Parallel`. |
| `stateful_update_strategy` | `null` | Update strategy: `RollingUpdate` or `OnDelete`. |
| `stateful_fs_group` | `0` | fsGroup GID set in the pod security context. |

### Group 8 — Resource Quota

| Variable | Default | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Cap namespace CPU/memory/object counts. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Must use binary units (`4Gi`, `8192Mi`)** — bare integers are read as bytes and block scheduling. |

### Group 9 — Reliability Policies

| Variable | Default | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protect availability during node upgrades. Created only while `max_instance_count` is above 1, so not with the defaults. |
| `pdb_min_available` | `1` | Raise `min_instance_count` above 1 if you need eviction headroom. |
| `enable_topology_spread` | `false` | Spread pods across zones. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe_config` | HTTP `/alive`, 30 s delay, 6 failures | Vaultwarden's dedicated health path; 30 s matches fast Rust startup. |
| `health_check_config` | HTTP `/alive`, 30 s delay, 3 failures | Liveness probe. |
| `uptime_check_config` | disabled | Optional Cloud Monitoring uptime check targeting `/alive`. |
| `alert_policies` | `[]` | Optional metric alert policies. |

### Group 11 — Workload Automation (Jobs & Scheduled Tasks)

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in database setup job (selects the correct image for PostgreSQL or MySQL automatically). |
| `cron_jobs` | `[]` | Vaultwarden has no required scheduled tasks; add custom CronJobs here if needed. |

### Group 12 — CI/CD & GitHub Integration

Standard App_GKE Cloud Build / Cloud Deploy integration — see
[App_GKE](App_GKE.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | Optional Filestore NFS volume. Not required for single-replica Vaultwarden (the PVC covers `/data`). Enable for shared supplementary storage across replicas. |
| `nfs_mount_path` | `/mnt/nfs` | Mount path inside the container. |

### Group 14 — Cloud Storage & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provision the attachments bucket. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Additional buckets. |
| `gcs_volumes` | `[]` | GCS Fuse volume mounts. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 16 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | `POSTGRES_15` (default) or `MYSQL_8_0`. The init job image is selected automatically. |
| `application_database_name` | `vaultwarden` | Database name. Immutable after first deploy. |
| `application_database_user` | `vaultwarden` | Application user. Immutable after first deploy. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` | `false` | Zero-downtime DB password rotation. |

### Group 17 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron (UTC) of the backup CronJob `<service>-files-export`: the database, then the `/data` disk. |
| `backup_retention_days` | `30` | Retention; 30-day default reflects vault recovery importance. |
| `enable_backup_import` / `backup_source` / `backup_file` | restore options | Restore a backup (database and disk) into a new site. |

**The backup holds the database and the `/data` disk.** One CronJob,
`<service>-files-export`, runs on `backup_schedule`. It backs up the database first, then
takes a snapshot of the disk and archives it. Each run leaves a pair of archives with the
same name: `backups/backup-TIME.tar.gz` (the database) and
`disk-backups/backup-TIME.tar.gz` (the disk: attachments and `rsa_key.pem`). The CronJob
`<service>-db-export` stays, suspended; a job made from it by hand backs up the database
only. To back up now: `kubectl create job NAME --from=cronjob/<service>-files-export -n
NAMESPACE`. Old archives are removed as a pair: the job removes its own archives older
than `backup_retention_days` after a new one is complete and keeps the newest three, and a
disk archive goes when its database archive has gone. A restore is into a new site and
needs both archives in its backups bucket: the pod's first step `files-import` restores
the disk from the archive of the same name. If that archive is missing the pod does not
start and the step says so; an empty object `disk-backups/backup-TIME.none` lets it go on
without the disk on purpose. See [App_GKE](App_GKE.md), Group 17. *Proven live on
Vaultwarden: a run took about 2.5 minutes (database 35 s, snapshot 40 s, archive 75 s),
the application pod was not restarted, and afterwards only the application's claim was
left.*

### Group 18 — Custom SQL Scripts

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — run SQL from a GCS bucket after provisioning. See
[App_GKE](App_GKE.md).

### Group 19 — Custom Domain, Static IP & Networking

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provision Ingress for custom hostnames + managed certificate. Only takes effect once `application_domains` is non-empty. |
| `application_domains` | `[]` | Hostnames to serve. Also set `domain` to the full `https://` URL. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys; recommended for DNS stability. |

### Group 20 — Identity-Aware Proxy (IAP)

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in. Note: IAP in front of Vaultwarden may prevent Bitwarden native clients from connecting. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Required when IAP is enabled (sensitive). |
| `iap_support_email` | `""` | Shown on the OAuth consent screen. Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

> A person allowed into one app with IAP also passes the Google sign-in of the other apps with IAP in the same project:
> have only one per project, or the same people in all. More in [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Group 21 — Cloud Armor

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | **Recommended for Vaultwarden.** Attach a Cloud Armor WAF policy to protect the login endpoint from brute-force. |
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
| `stage_service_cluster_ips` | Map of ClusterIPs for stage-specific services (Cloud Deploy). |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `service_url` | URL to reach Vaultwarden. |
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
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | CI/CD status and details. |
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
| `signups_allowed` | `false` | Critical | Any internet user can self-register on the vault while `true`. Disable immediately after creating admin accounts. |
| `enable_cloudsql_volume` | `true` | Critical | Vaultwarden connects to Cloud SQL via Unix socket; disabling causes CrashLoopBackOff immediately. |
| `application_database_name` / `_user` | set once | Critical | Immutable after first deploy; renaming recreates the DB/user and Vaultwarden sees an empty vault. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job; without the disk archive of the same name the pod does not start. Restore into a new site. |
| `quota_memory_requests` / `_limits` | binary units | Critical | Bare integers are bytes and block all scheduling. |
| `workload_type` + `stateful_pvc_enabled` | StatefulSet / true | Critical | Setting `workload_type = "Deployment"` alongside `stateful_pvc_enabled = true` fails at plan time. |
| `domain` | your own address, or empty | High | Empty means the site's own address. A name that does not lead to the site breaks passkeys, invitation links and attachment links. |
| `database_type` | set once | High | Changing after first deploy causes Vaultwarden to connect to an empty database; all credentials appear lost. |
| `container_port` | `80` | High | Must match `ROCKET_PORT`; a mismatch means the readiness probe fails and the pod never becomes Ready. |
| `min_instance_count` | `1` | High | `0` scales to zero; a password manager becomes unavailable for several seconds on cold start — Bitwarden clients show connection errors. |
| `stateful_pvc_size` | `10Gi` | High | Too small fills up when users store attachments, causing write errors. Increase before filling. |
| `session_affinity` | `ClientIP` | Medium | Without stickiness, in-progress vault sync operations may route to different pods and encounter stale state. |
| `enable_cloud_armor` | enable for production | Medium | Without Cloud Armor, the Vaultwarden login endpoint is open to brute-force attacks from the internet. |
| `backup_retention_days` | `30` (default, raise for prod) | Medium | A password manager without adequate backup retention means credential loss on a database or disk failure. |
| `pdb_min_available` vs `min_instance_count` | leave headroom | Medium | `1`/`1` can stall node upgrades (single pod cannot be evicted). Applies once `max_instance_count` is above 1; with the default of 1 no PDB is created. |
| `enable_iap` with native clients | use with care | Medium | IAP requires browser-based OAuth; native Bitwarden clients cannot complete the IAP flow. |
| `smtp_*` env vars | configure as a complete set | High | Partial SMTP configuration causes silent email delivery failures — 2FA recovery codes and invitation emails are never sent. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_GKE](App_GKE.md)**. Vaultwarden-specific application configuration shared with the
Cloud Run variant is described in **[Vaultwarden_Common](Vaultwarden_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Vaultwarden on GKE Autopilot](../labs/Vaultwarden_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Vaultwarden on Google Cloud Run](Vaultwarden_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [Vaultwarden Common — Shared Application Configuration](Vaultwarden_Common.md) — the configuration shared by both deployment targets.
