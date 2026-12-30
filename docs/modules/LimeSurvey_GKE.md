---
title: "LimeSurvey on GKE Autopilot"
description: "Configuration reference for deploying LimeSurvey on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# LimeSurvey on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/LimeSurvey_GKE.png" alt="LimeSurvey on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

LimeSurvey is a free, open-source online survey and questionnaire platform
(PHP/Yii). It supports unlimited surveys with dozens of question types,
conditional branching, quotas, multi-language surveys, and rich
statistics/exports. This module deploys LimeSurvey on **GKE Autopilot** on top
of the [App_GKE](App_GKE.md) foundation, which provisions and manages the
shared Google Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services LimeSurvey uses and how to explore and
operate them from the Google Cloud Console and the command line. For the
mechanics that are common to every GKE application — Workload Identity,
ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC
Service Controls, backups, and the deployment lifecycle — refer to the
[App_GKE foundation guide](App_GKE.md) rather than repeating them here.

---

## What LimeSurvey costs on RAD, and how that compares

**LimeSurvey on RAD's GKE Autopilot module costs about US$110 a month in a Google Cloud project you own, plus a one-off 110-credit (US$11.00) module fee.** GKE suits LimeSurvey running alongside other Kubernetes workloads; for the lowest cost, the [Cloud Run module](LimeSurvey_CloudRun.md) runs the same LimeSurvey for about US$84 a month. If you only need it occasionally, a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that US$110 becomes a few dollars a month instead. See **Pause it for free**, below.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 110 credits (US$11.00 at the top-up price) | 99.0 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$110 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **129 credits a day**, about 3,870 a month (about US$387 at the top-up price; estimated from Google list prices, and including the cluster fee) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

**Why the two columns differ.** The RAD-managed figure includes the GKE cluster's management fee (about US$73 a month) and the project's shared foundation. In your own project, Google's free tier covers the management fee of one cluster per billing account, which the own-project figure assumes. It is estimated from Google's list prices, because there is not yet enough RAD-managed GKE history to measure it, so the deploy confirmation does not quote it. A second GKE application in the same RAD-managed project shares the cluster and adds only its own pods.

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project
RAD manages, the database, file server and network are shared by every
application in the project, so a second application does not add a second
database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 1x vCPU / 2 GiB | US$39.68 |
| Cloud SQL for MySQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| NFS/cache file server (small VM) | US$13.43 |
| Cloud NAT and networking | US$5.00 |
| Cloud Storage (add-ons, backups) | US$1.00 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **about US$110** |

### How it compares

- **LimeSurvey Cloud** (Basic £66/month, Expert £30/month annually, Business £64/month annually, Corporate custom — [limesurvey.org/pricing](https://www.limesurvey.org/pricing)) is cheaper in cash for capped response volumes; self-hosting earns its cost back once you need more responses, more admins, or no ceiling at all.
- A GCE e2-standard-2 (2 vCPU/8 GB, about US$49/month) is the closer-sized self-managed comparison for the GKE pod plus its MySQL and file server, minus the managed backups and patching RAD includes.
- Or see the [Cloud Run guide](LimeSurvey_CloudRun.md) for the lower-cost option.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If LimeSurvey runs in **a project RAD manages for you**, you have a second option that
goes well beyond scaling to zero: **delete the whole project, and restore it within
30 days for close to nothing.** This suits LimeSurvey you only need occasionally — a
course project, a demo, a short-lived evaluation — far better than running it
continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then
  asks Google to delete the project. Google does not remove the project
  immediately: it keeps it, recoverable, for 30 days. Because billing is already
  unlinked, nothing is charged while it waits. Unlike deleting one module, this does
  not tear down Cloud SQL, any VM or LimeSurvey's own compute one by one — the whole
  project, and everything in it, simply stops.
- **Restoring is a check, not a rebuild.** Within 30 days, the
  project's owner can restore it. RAD asks Google to undelete the project and
  reattaches its billing account, then asks you to run **Update** on each
  deployment to confirm everything came back. Because nothing was individually
  destroyed, that Update finds the same resources already there — it is a check,
  not a rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **What this needs.** You must own the project (not a bring-your-own one RAD only
  manages billing for), and you restore it yourself within the 30 days — after
  that, Google deletes it for good. Restoring is admitted like creating a new
  project: your purchased credit balance must still clear the tier's floor (100
  credits for the sandbox tier most study and demo use fits). Google says most
  services are fully working again within 36 hours of a restore.
- **One real gap: the backup bucket does not survive.** LimeSurvey's nightly backups are
  written to a bucket inside the project, and that bucket keeps deleted objects for only 7
  days (Cloud Storage soft delete, as the module sets it), so do not count on it once you
  delete the project — even though the project itself is recoverable for 30 days. If you've
  customised LimeSurvey and want to keep that work, copy a backup out (to Google Drive, or a
  bucket outside the project) before you delete, the same as the redeploy workflow below.
  For a default installation with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

GKE keeps at least one pod running, so it never scales to zero on its own. The option above only applies to a RAD-managed project; **in your
own project, or once the 30-day window has passed, the way to stop paying is to
delete the deployment and deploy it again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included): 110 credits (US$11.00), because RAD
  recreates the project and shared services before LimeSurvey. Deleting saves money
  only once LimeSurvey would otherwise sit unused for about four days
  or more, both in your own project (about US$3.67 a day) and in
  a RAD-managed one (129 credits a day).
- **Delete everything LimeSurvey uses.** Most of the running cost is usually the database and the shared file/cache VM. They stop only when nothing else in the project uses it, so deleting LimeSurvey while something else shares the project saves only LimeSurvey's own compute part.
- **Keep your data first.** Nightly backups go to a bucket inside the deployment
  and are deleted with it, so copy the latest backup out before deleting if you
  want to keep it.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a LimeSurvey session for a class. Each
  participant gets LimeSurvey in their own Google Cloud project for 15 minutes to 24
  hours, within an allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place
  up front, or each participant pays for their own. Everything is deleted when the
  session ends, and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs LimeSurvey for a client
  from a ring-fenced wallet it funds, and settles with the client directly. If the
  wallet runs low, billing pauses and the data is kept, so nobody receives an
  unexpected charge. At the end of the engagement the partner hands the project
  over, and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES
and ZAR, by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog
API; RAD fees and the 99-credit daily estimate from
[radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore
projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for
the 30-day recovery window and what it says about Cloud Storage objects without soft
delete.  [LimeSurvey Cloud pricing](https://www.limesurvey.org/pricing). Prices change; check each source before relying on a figure.

## 1. Overview

LimeSurvey runs as a single PHP/Apache web workload built from the
`martialblog/limesurvey` image. The deployment wires together a focused set
of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | PHP/Apache pods on port 8080, 1 vCPU / 2 GiB by default |
| Database | Cloud SQL for MySQL 8.0 | Required — the Common module fixes `database_type = "MYSQL_8_0"` regardless of the app variable's `null` default |
| File persistence | Cloud Filestore (NFS) | Survey uploads/exports/runtime data persist under `/var/www/html/upload`, shared across pods |
| Object storage | Cloud Storage | A generic `data` bucket (Group 14 default) plus a Common-provisioned `limesurvey-uploads` bucket; neither is mounted into the pod by default |
| Secrets | Secret Manager | Auto-generated `ADMIN_PASSWORD` (LimeSurvey super-admin); database password managed by the foundation |
| Ingress | Cloud Load Balancing | External LoadBalancer with a reserved static IP; optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **MySQL 8.0 is mandatory.** `LimeSurvey_Common`'s `config` output hardcodes
  `database_type = "MYSQL_8_0"`, overriding the app module's `database_type`
  default of `null`; other engines are not supported.
- **Cloud SQL is reached via the Auth Proxy sidecar on loopback.** The variant
  sets `enable_cloudsql_volume = true`, and `limesurvey.tf` merges
  `DB_HOST = "127.0.0.1"` into the application config so LimeSurvey dials the
  cloud-sql-proxy sidecar rather than a socket path.
- **InnoDB is forced.** The martialblog image's entrypoint defaults the DB
  engine to MyISAM, which Cloud SQL for MySQL 8.0 disables
  (`disabled_storage_engines=MyISAM`). Without an explicit override the
  console installer's `CREATE TABLE ... ENGINE=MyISAM` fails, and — because
  the entrypoint invokes the installer without verbose output — the failure
  is swallowed: the pod reports healthy while every page 500s with `table
  settings_global not found`. The module sets `DB_MYSQL_ENGINE=InnoDB` and
  `DBENGINE=InnoDB` to avoid this.
- **Single replica by default.** `min_instance_count = 1`,
  `max_instance_count = 1`. LimeSurvey keeps PHP session state; do not scale
  beyond 1 without verifying shared-storage/session behaviour.
- **NFS is enabled by default** (`enable_nfs = true`, mounted at
  `/var/www/html/upload`) so uploaded survey assets, imports, and exports
  persist and are shared across pods.
- **Session affinity is `ClientIP`** so a client's requests reach the same
  pod.
- **Two jobs prepare the site.** `db-init` creates an empty database and user;
  `limesurvey-setup` checks the encryption key and creates or updates the tables.
- **Read this before updating a site made with an earlier version:** the running pod may hold
  the only key to your encrypted data. See [encryption key](LimeSurvey_Common.md#3-encryption-key).
- **`ADMIN_PASSWORD` is generated automatically** and stored in Secret
  Manager. It seeds the first-run super-admin account (fixed username
  `admin`, `ADMIN_EMAIL = admin@example.com`); the martialblog entrypoint
  exits if `ADMIN_PASSWORD` is missing.
- **`PUBLIC_URL` is not preset on GKE.** The `limesurvey_app` module call in
  `limesurvey.tf` does not forward a `service_url`, so `PUBLIC_URL` is only
  injected when you explicitly set it via `environment_variables` — do so
  once the external LoadBalancer IP or custom domain is known so absolute
  links resolve correctly.
- **`application_version = "latest"` maps to an exact release.** The
  Dockerfile keys the base image on an app-specific `LIMESURVEY_VERSION`
  build arg (not the generic `APP_VERSION`, which the Foundation injects into
  `build_args` and would otherwise clobber to `"latest"`); `"latest"` resolves
  to `6.17.18-261222-apache`.

> A site that was first installed before release 13.8 keeps the administrator it was made with. Unless you had
> entered another address, that is `admin@techequity.cloud`.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region "$REGION" --project "$PROJECT"`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the LimeSurvey workload

LimeSurvey pods are scheduled on Autopilot, which bills for the CPU/memory the
pods actually request. The workload runs as a Deployment (no NFS-forced
`Recreate` override is set for this app, so verify the effective strategy
before assuming rolling updates are safe with `max_instance_count > 1`).

- **Console:** Kubernetes Engine → Workloads → select the LimeSurvey
  workload for pods, revisions, and events. Kubernetes Engine → Services &
  Ingress shows the external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type
(Deployment vs StatefulSet) are managed.

### B. Cloud SQL for MySQL 8.0

LimeSurvey stores all survey data (surveys, questions, responses, users,
settings) in a managed Cloud SQL for MySQL 8.0 instance. Pods reach it through
the **Cloud SQL Auth Proxy** sidecar on `127.0.0.1:3306`; no public IP is
exposed. On first deploy the `db-init` job creates the application database,
user, and grants; the LimeSurvey console installer then creates the schema
using the forced `InnoDB` engine.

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

### C. Cloud Storage & NFS file persistence

Two Cloud Storage buckets are provisioned by default (a generic `data`
bucket from the Group 14 variable default, and a `limesurvey-uploads` bucket
supplied by `LimeSurvey_Common`); neither is mounted into the pod unless you
add an entry to `gcs_volumes`. The actual survey upload/export tree lives on
**NFS (Cloud Filestore)** at `/var/www/html/upload`, shared across pods.

- **Console:** Cloud Storage → Buckets; Filestore → Instances.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~limesurvey"
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl get pvc -n "$NAMESPACE"
  ```

See [App_GKE](App_GKE.md) for CMEK options and GCS Fuse mounts.

### D. Secret Manager

One LimeSurvey-specific secret is generated automatically and stored in
Secret Manager: `ADMIN_PASSWORD` (the first-run super-admin password, 20
characters, no special characters). The database password is managed
separately by the foundation. On GKE, secrets are projected into pods via the
Secret Store CSI driver.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~limesurvey"
  gcloud secrets versions access latest --secret=secret-<resource-prefix>-limesurvey-admin-password --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### E. Networking & ingress

By default the workload is exposed through an external Cloud Load Balancing
IP (`service_type = LoadBalancer`, `reserve_static_ip = true` so the address
survives redeploys). A custom domain with a Google-managed certificate can be
enabled.

- **Console:** Network services → Load balancing; VPC network → IP
  addresses.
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

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards /
  Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. LimeSurvey Application Behaviour

- **First-deploy database setup.** The `db-init` job runs `db-init.sh` using
  `mysql:8.0-debian`. It prefers a Cloud SQL Unix socket if one is present
  under `/cloudsql`, otherwise falls back to TCP via `DB_IP`/`DB_HOST`,
  idempotently creates the application database, user, and grants, verifies
  the app user can connect, then shuts down the proxy sidecar via the
  `quitquitquit` admin endpoint (falling back to `SIGKILL`). The job is safe
  to re-run (`execute_on_apply = true`, `max_retries = 3`).
- **Tables.** The `limesurvey-setup` job creates or updates them before the new version
  serves. If that fails, the update stops and the running pod stays in place. A failed job's
  pod may be gone; read its log in Logs Explorer.
- **Visitor address.** With the default HTTPS address, LimeSurvey sees the visitor's address and a
  forged `X-Forwarded-For` header has no effect. Without HTTPS it sees a cluster node's address, so
  the lock after failed sign-ins affects all visitors together.
- **Encryption key.** Kept in Secret Manager, the same for every pod. See
  [encryption key](LimeSurvey_Common.md#3-encryption-key).
- **Admin account.** The installer creates a super-admin with the fixed
  username `admin` (`ADMIN_NAME = "Administrator"`,
  `ADMIN_EMAIL = admin@example.com`) and the generated `ADMIN_PASSWORD`
  secret. Retrieve it before first login.
- **DB env-var aliasing on loopback.** The variant sets
  `db_user_env_var_name = "DB_USERNAME"`, `db_password_env_var_name =
  "DB_PASSWORD"`, and `db_name_env_var_name = "DB_NAME"` so the
  tenant-scoped values the Foundation injects land on the names the
  martialblog entrypoint expects; `limesurvey.tf` overrides `DB_HOST` to
  `127.0.0.1` (the Auth Proxy sidecar).
- **`DB_MYSQL_ENGINE` / `DBENGINE` are forced to `InnoDB`.** This avoids the
  silent install failure described in [Overview](#1-overview) — Cloud SQL for
  MySQL 8.0 disables MyISAM, the image's own default.
- **Set `PUBLIC_URL` after the IP is known.** It is not preset on GKE — patch
  the deployment or set `environment_variables` to the external URL once the
  LoadBalancer IP or custom domain is assigned:
  ```bash
  kubectl patch deploy <service-name> -n "$NAMESPACE" \
    -p '{"spec":{"template":{"spec":{"containers":[{"name":"limesurvey","env":[
      {"name":"PUBLIC_URL","value":"https://survey.example.com"}]}]}}}}'
  ```
- **Health path.** Startup probe is **TCP** on `/` (30s initial delay, 10s
  timeout, 15s period, 20 failures — generous for first-boot install).
  Liveness probe is **HTTP** `GET /` (300s initial delay, 60s timeout, 60s
  period, 3 failures) once LimeSurvey is serving requests. Allow several
  minutes on first boot for the installer.
- **Inspect the init job and running config:**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -E 'DB_|ADMIN_|PUBLIC_URL'
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for LimeSurvey are listed; every other input
is inherited from [App_GKE](App_GKE.md) with its standard behaviour and
defaults.

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `limesurvey` | Base name for resources. Do not change after first deploy. |
| `accept_unreadable_encrypted_data` | `false` | Only for an update that stopped because the old encryption key is lost. See [encryption key](LimeSurvey_Common.md#3-encryption-key). |
| `application_version` | `latest` | LimeSurvey release to run, as an exact tag of its image. `latest` means the tested release `6.17.18-261222-apache`, so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. The tag is one of the martialblog/limesurvey image. A moving tag such as `6-apache` follows every new release without a test and is not recommended. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `cpu_limit` | `1000m` | 1 vCPU minimum. |
| `memory_limit` | `2Gi` | Minimum 512Mi; 2Gi recommended for production. |
| `min_instance_count` | `1` | Keep at 1 to keep the workload reachable. |
| `max_instance_count` | `1` | **Keep at 1** unless session-sharing behaviour is verified. |
| `container_port` | `8080` | The martialblog/limesurvey apache image listens on 8080 (the Cloud Run variant builds the identical thin wrapper via `LimeSurvey_Common` and also defaults to port 8080). |
| `enable_cloudsql_volume` | `true` | Auth Proxy sidecar (loopback) — required on GKE. |
| `php_memory_limit` | `512M` | PHP memory limit; raise for large surveys/exports. |
| `upload_max_filesize` / `post_max_size` | `64M` | Max upload / POST size; keep `post_max_size ≥ upload_max_filesize`. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | External IP for the LimeSurvey UI. |
| `workload_type` | `null` → `Deployment` | Deployment. |
| `session_affinity` | `ClientIP` | Sticky routing so a client reaches the same pod. |

### Group 10 — Observability

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | `TCP /`, 30s delay, 20 failures | Generous first-boot window for the console installer. |
| `liveness_probe` | `HTTP /`, 300s delay, 3 failures | The `/` landing page returns 200 once LimeSurvey is serving requests. |

### Group 13 — NFS Storage

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `true` | NFS is on by default so uploaded survey assets persist and are shared. |
| `nfs_mount_path` | `/var/www/html/upload` | Where LimeSurvey stores uploads/exports/runtime data. |

### Group 14 — Cloud Storage

| Variable | Default | Description |
|---|---|---|
| `storage_buckets` | `[{ name_suffix = "data" }]` | Generic Group 14 default bucket; a second `limesurvey-uploads` bucket is added by `LimeSurvey_Common`'s `module_storage_buckets`. Neither is mounted by default. |
| `gcs_volumes` | `[]` | No GCS Fuse mount by default — persistence goes through NFS instead. |

### Group 16 — Database Configuration

| Variable | Default | Description |
|---|---|---|
| `database_type` | `null` → `MYSQL_8_0` (forced by Common) | Only MySQL 8.0 is supported. |
| `application_database_name` | `limesurvey` | Database name. Immutable after first deploy. |
| `application_database_user` | `limesurvey` | Application database user; password auto-generated in Secret Manager. |

### Group 19 — Access & Networking

| Variable | Default | Description |
|---|---|---|
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |
| `application_domains` | `[]` | Custom hostnames + managed certificate. |

All other inputs follow standard [App_GKE](App_GKE.md) behaviour.

**Keys after a restore.** Part of what this application keeps is stored under a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `LIMESURVEY_ENCRYPTION_KEY`: the encrypted participant and response data of LimeSurvey (the secret holds encryptionnonce and encryptionsecretboxkey). It is not in a backup. Each backup notes a fingerprint of it, and a restore into a site with another key stops before it changes anything and says how to go on. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { LIMESURVEY_ENCRYPTION_KEY = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_GKE guide, "Keys after a restore".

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
| `service_url` | URL to reach LimeSurvey. |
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
| `database_type` | `null` (→ forced `MYSQL_8_0`) | Critical | Only MySQL 8.0 is supported by the entrypoint and schema. |
| `application_database_name` / `application_database_user` | Set once | Critical | Immutable after first deploy; renaming recreates the DB/user and orphans all data. |
| DB engine env vars (`DB_MYSQL_ENGINE`/`DBENGINE`) | Leave as `InnoDB` (module default) | Critical | Reverting to the image's MyISAM default breaks table creation on Cloud SQL — the pod looks healthy but every page 500s. |
| `enable_nfs` | `true` | High | Disabling it makes uploaded survey assets/exports ephemeral — lost on pod recreation. |
| `enable_cloudsql_volume` | `true` | High | The Auth Proxy sidecar on `127.0.0.1:3306` is required for DB connectivity on GKE. |
| `max_instance_count` | `1` | High | Scaling beyond 1 without verified session-sharing behaviour risks split sessions. |
| `session_affinity` | `ClientIP` | High | Without stickiness, requests bounce between pods and disrupt authenticated sessions. |
| `PUBLIC_URL` (set after IP known) | External LoadBalancer/domain URL | High | A missing or wrong public URL breaks absolute links and asset resolution. |
| `memory_limit` | `2Gi` | High | Below 512Mi the PHP/Apache pod OOMs under load. |
| `quota_memory_requests` / `_limits` | binary units (`4Gi`, `8192Mi`) | Critical | Bare integers are treated as bytes and block all pod scheduling in the namespace. |
| `ADMIN_PASSWORD` (auto-generated) | Retrieve before first login | Medium | Not knowing it locks you out of the first super-admin account until reset via the DB. |
| `reserve_static_ip` | `true` | Medium | Without it, the external IP can change across redeploys, breaking DNS and `PUBLIC_URL`. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |

---

For the foundation behaviour referenced throughout — IAM and Workload
Identity, autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP,
Binary Authorization, VPC-SC, backups, and image mirroring — see
**[App_GKE](App_GKE.md)**. LimeSurvey-specific application configuration
shared with the Cloud Run variant (secret generation, the `db-init` job, NFS
upload storage, and the DB env-var mapping) is described in
**[LimeSurvey_Common](LimeSurvey_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: LimeSurvey on GKE Autopilot](../labs/LimeSurvey_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [LimeSurvey on Google Cloud Run](LimeSurvey_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [LimeSurvey Common — Shared Application Configuration](LimeSurvey_Common.md) — the configuration shared by both deployment targets.
