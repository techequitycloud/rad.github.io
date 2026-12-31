---
title: "Documenso on Google Cloud Run"
description: "Configuration reference for deploying Documenso on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Documenso on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Documenso_CloudRun.png" alt="Documenso on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Documenso is an open-source DocuSign alternative — a Next.js application for
sending, signing, and managing e-signature documents on infrastructure you
control. This module deploys Documenso on **Cloud Run v2** on top of the
[App_CloudRun](App_CloudRun.md) foundation, which provisions and manages the
shared Google Cloud infrastructure.

This guide focuses on the cloud services Documenso uses and how to explore and
operate them from the Google Cloud Console and the command line. For the
mechanics common to every Cloud Run application — service identity, ingress
and load balancing, scaling and concurrency, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, backups, and the deployment lifecycle —
refer to the [App_CloudRun foundation guide](App_CloudRun.md) rather than
repeating them here.

---

## What Documenso costs on RAD, and how that compares

**Documenso on RAD's Cloud Run module costs about US$83.61 a month with no per-signer licence.** This compares against US$25 a month for Documenso's own Individual plan or US$40 a month for its Teams plan (5 users, US$8 per extra user). A self-managed server is cheaper in cash, but then you run the database, backups, security patches and upgrades yourself. GKE Autopilot suits Documenso that must stay up continuously or scale across pods; for the lowest cost, this Cloud Run module already gives you the cheaper option — see the [GKE guide](Documenso_GKE.md) if you need the other one. Figures are as at 8 October 2026; sources are listed at the end of this section.

If you only need it occasionally — studying, a demo, a seasonal business — a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that US$83.61 becomes a few dollars a month instead. See **Pause it for free**, below.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 75 credits (US$7.50 at the top-up price) | 67.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$83.61 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **67 credits a day**, about 2,010 a month (about US$201 at the top-up price) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| Cloud Run, 1x vCPU / 2 GiB (scaleToZero) | US$13.16 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| NFS/cache file server (small VM) | US$13.43 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| **Total** | **about US$83.61** |

### How it compares

| Option | Per month | Who runs it |
|---|---|---|
| Documenso, Individual plan | US$25 a month | Documenso |
| Documenso, Teams plan (5 users) | US$40 a month | Documenso |
| **RAD, Cloud Run, your own project** | **About US$83.61** | RAD's automation, in your project |
| **RAD, Cloud Run, a RAD-managed project** | **About US$96** | RAD |

- Documenso's hosted plans charge per month regardless of how many documents you actually sign; RAD's cost is the infrastructure, which is the same whether you send one envelope a month or a hundred.
- Documenso's own Free plan caps you at 5 documents a month — RAD's module runs the same open-source software with no document cap.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Documenso runs in **a project RAD manages for you**, you have a second option that goes well
beyond scaling to zero: **delete the whole project, and restore it within 30 days for close to
nothing.** This suits Documenso you only need occasionally — studying, a demo, a seasonal
business — far better than running it continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then asks Google
  to delete the project. Google does not remove the project immediately: it keeps it, recoverable,
  for 30 days. Because billing is already unlinked, nothing is charged while it waits. Unlike
  deleting one module, this does not tear down Cloud SQL, the NFS VM or Cloud Run one by one — the whole project,
  and everything in it, simply stops.
- **Restoring is a check, not a rebuild.** Within 30 days, the project's owner
  can restore it. RAD asks Google to undelete the project and reattaches its billing account,
  then asks you to run **Update** on each deployment to confirm everything came back. Because
  nothing was individually destroyed, that Update finds the same resources already there — it
  is a check, not a rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.
- **So a month of occasional use can cost a few dollars, not the US$201 a month of keeping it running.** Deploy Documenso, use it
  for a while, delete the project. Restore it next time you want it, confirm with Update, and
  delete it again when you're done. You pay only for the module fee once and
  whatever hours Documenso was actually live.
- **What this needs.** You must own the project (not a bring-your-own one RAD only manages
  billing for), and you restore it yourself within the 30 days — after that, Google deletes it
  for good. Restoring is admitted like creating a new project: your purchased credit balance
  must still clear the tier's floor (100 credits for the sandbox tier most study and demo use
  fits). Google says most services are fully working again within 36 hours of a restore.
- **One real gap: nightly backups do not survive.** Backups are written to a bucket inside the
  project, and that bucket keeps deleted objects for only 7 days (Cloud Storage soft delete, as the
  module sets it), so do not count on it once you delete the project — even though the project
  itself is recoverable for 30 days. If you have customised the data and want to keep it, copy a
  backup out (to Google Drive, or a bucket outside the project) before you delete, the same as the
  redeploy workflow below. For a default installation with nothing irreplaceable in it, this does
  not matter.


### Pay only while you use it, the other way: delete and redeploy

Cloud Run already scales to zero between requests. The option above only applies to a RAD-managed project; **in your own project, or
once the 30-day window has passed, the way to stop paying is to delete the deployment and deploy
it again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included): 75 credits (US$7.50), and about an hour, because RAD recreates the project and shared services before Documenso. Deleting saves money once Documenso would otherwise sit unused
  for about **3 days or more** in your own project (about US$2.79 a day), or about
  **2 days or more** in a RAD-managed one (67 credits a day).
- **Delete everything Documenso uses.** Most of the running cost is the database and the NFS/cache VM. They stop only when nothing else in the project uses them, so deleting it while something else shares the project saves only Documenso's own compute part.
- **Keep your data first.** The nightly database backups are written to a bucket inside the deployment, and that bucket is deleted with it. Before deleting, copy the latest backup to Google Drive, or to a bucket you keep.
- **Note your settings.** RAD does not recreate a deleted deployment for you; you enter the
  settings again when you deploy.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant gets
  Documenso in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the
  trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own.
  Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs Documenso for a client from a
  ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low,
  billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the
  partner hands the project over and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR,
by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API;
RAD's own fees and daily-credit estimates from [radmodules.dev/pricing](https://radmodules.dev/pricing);
[Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects)
for the pause/restore mechanics and window. [Documenso pricing](https://documenso.com/pricing) for the Individual and Teams plan figures;


## 1. Overview

Documenso runs as a single Next.js container on Cloud Run v2, built from a
thin custom image on top of the official `documenso/documenso` image. The
deployment wires together a focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Next.js container on port 3000, 1 vCPU / 2 GiB by default; serverless autoscaling, scale-to-zero supported |
| Database | Cloud SQL for PostgreSQL 15 | Required — the engine is fixed at `POSTGRES_15`; MySQL is not supported |
| File persistence | Cloud Filestore (NFS) | Enabled by default, mounted at `/mnt/nfs`, but not used for document storage (see below) |
| Object storage | Cloud Storage | An `uploads` bucket + HMAC service account, provisioned for optional S3-compatible upload transport |
| Secrets | Secret Manager | Auto-generated `NEXTAUTH_SECRET`, `NEXT_PRIVATE_ENCRYPTION_KEY`, `NEXT_PRIVATE_ENCRYPTION_SECONDARY_KEY`, HMAC keys, and (optionally) SMTP password; database password |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL; optional external HTTPS load balancer + custom domain via Cloud Armor |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** `database_type = "POSTGRES_15"` is the
  default. Documenso's Next.js + Prisma stack does not support MySQL, but —
  unlike some other modules — this is **not enforced by a plan-time
  precondition** at either the `Documenso_CloudRun` or `App_CloudRun` level;
  changing `database_type` away from Postgres silently breaks the app at
  runtime rather than failing the plan.
- **Custom build, not prebuilt.** `container_image_source = "custom"` builds a
  thin image `FROM docker.io/documenso/documenso:${DOCUMENSO_VERSION}` that
  adds `bash`, `curl`, `postgresql-client`, and `openssl`, plus a custom
  entrypoint. The official image's own `sh start.sh` runs Prisma migrations
  and starts the Next.js server — there is no separate migrate job.
- **Cloud SQL is reached via a Unix socket, not a TCP proxy.** `enable_cloudsql_volume
  = true` mounts the Cloud SQL Auth Proxy as a Unix domain socket at
  `/cloudsql`; the entrypoint assembles `NEXT_PRIVATE_DATABASE_URL` from the
  injected `DB_*` values, branching on socket path, `127.0.0.1` proxy
  (GKE-only), or direct-IP+SSL depending on what is injected.
- **Redis is not required, and the module's own `enable_redis` variable is
  effectively decorative.** Documenso uses a PostgreSQL-backed local jobs
  provider, so it never reads `REDIS_HOST`/`REDIS_PORT`. More importantly,
  `Documenso_CloudRun`'s `enable_redis`/`redis_host`/`redis_port`/`redis_auth`
  variables are forwarded only to `Documenso_Common` (which does not use them
  either) and are **never** passed to the `App_CloudRun` foundation call in
  `main.tf`. The foundation's own `enable_redis` **defaults to `true`**, so
  `REDIS_HOST`/`REDIS_PORT` (pointed at the NFS server IP, since `enable_nfs`
  is also on by default) are injected into every Documenso deployment
  regardless of this module's `enable_redis` setting — harmless because
  Documenso ignores them, but worth knowing if you're auditing environment
  variables.
- **NFS is enabled by default but Documenso doesn't use it for documents.**
  Documents are stored in PostgreSQL by default
  (`NEXT_PUBLIC_UPLOAD_TRANSPORT = "database"`). The Filestore instance this
  provisions is billed whether or not it's written to.
- **A signing certificate is required for actual document signing.**
  `NEXT_PRIVATE_SIGNING_TRANSPORT = "local"` expects a `.p12` certificate. If
  none is supplied, the entrypoint self-generates a throwaway self-signed
  certificate so the app still boots — but signing with it is not
  production-safe.
- **`webapp_url` is empty by default.** Until set, `NEXTAUTH_URL` and
  `NEXT_PUBLIC_WEBAPP_URL` default to `http://localhost:3000`; the entrypoint
  upgrades them to the platform-injected `CLOUDRUN_SERVICE_URL` automatically
  on boot, but setting `webapp_url` explicitly is recommended once a stable
  URL or domain is known.
- **Scale-to-zero by default.** `min_instance_count = 0`,
  `max_instance_count = 1`. Cold starts add latency to the first request
  after idle.
- **Startup probe is TCP, liveness is disabled.** Documenso exposes no
  dedicated health endpoint, so the startup probe gates on the port binding
  rather than an HTTP path, and the liveness probe is off to avoid
  restart-looping a healthy container.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names
are reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the Documenso service

Documenso runs as a Cloud Run v2 service that autoscales by request load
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

### B. Cloud SQL for PostgreSQL 15

Documenso stores all application data (users, documents, recipients, audit
events) in a managed Cloud SQL for PostgreSQL 15 instance. The service
connects privately through the **Cloud SQL Auth Proxy** over a Unix socket; no
public IP is exposed. On first deploy the `db-init` job creates the
application role and database; the official Documenso image then runs its own
Prisma migrations at container startup.

- **Console:** SQL → select the instance for connections, backups, flags, metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT" --filter="name~documenso"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_CloudRun, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database, user, and password secret are in the
[Outputs](#5-outputs). See [App_CloudRun](App_CloudRun.md) for the connection
model, backups, and password rotation.

### C. Cloud Storage & file persistence

A dedicated **Cloud Storage** bucket (suffix `uploads`, CORS-enabled for
browser-direct access) and a service account holding an **HMAC key** are
provisioned automatically, granting the storage SA `roles/storage.objectAdmin`
on the bucket. This is opt-in infrastructure: Documenso only writes to it if
you set `NEXT_PUBLIC_UPLOAD_TRANSPORT=s3` and wire the `S3_ACCESS_KEY` /
`S3_SECRET_KEY` secret env vars — by default documents are stored in
PostgreSQL. Separately, an **NFS (Cloud Filestore)** volume is mounted at
`/mnt/nfs` but is not written to by the application in its default
configuration.

- **Console:** Cloud Storage → Buckets; Filestore → Instances.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~documenso"
  gcloud storage ls gs://<uploads-bucket>/        # bucket name is in the Outputs
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  ```

See [App_CloudRun](App_CloudRun.md) for GCS Fuse and CMEK options.

### D. Secret Manager

Documenso requires three secrets at boot — `NEXTAUTH_SECRET`,
`NEXT_PRIVATE_ENCRYPTION_KEY`, and `NEXT_PRIVATE_ENCRYPTION_SECONDARY_KEY` —
all Zod-validated by the Next.js app, which will not start without them.
Additionally `S3_ACCESS_KEY` / `S3_SECRET_KEY` (HMAC credentials, only used if
S3 upload transport is enabled) and, when `smtp_host` is set,
`NEXT_PRIVATE_SMTP_PASSWORD` are generated. The database password is managed
separately by the foundation.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~documenso"
  gcloud secrets versions access latest --secret=<nextauth-secret-name> --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md) for injection and rotation details.

### E. Networking & ingress

The service is reachable at its `run.app` URL by default, which allows public
access. An external HTTPS load balancer with a custom domain, Cloud CDN, and
Cloud Armor can be layered on; ingress settings and VPC egress control
connectivity.

- **Console:** Cloud Run (service URL); Network services → Load balancing.
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md).

### F. Cloud Logging & Monitoring

Container logs flow to Cloud Logging; Cloud Run and Cloud SQL metrics flow to
Cloud Monitoring, with optional uptime checks and alert policies.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Documenso Application Behaviour

- **First-deploy database setup.** The `db-init` job runs `db-init.sh` using
  `postgres:15-alpine`. It waits for Cloud SQL to accept connections, then
  idempotently creates the application role and database (`CREATEDB`
  privilege, ownership set on the target database), grants schema privileges,
  and finally signals the Cloud SQL Auth Proxy sidecar (`POST
  /quitquitquit`) so the job can complete. The job is safe to re-run
  (`execute_on_apply = true`, `max_retries = 3`).
- **Migrations run automatically, no separate job.** The official Documenso
  image's own `start.sh` runs Prisma migrations against
  `NEXT_PRIVATE_DATABASE_URL` on every container start, then launches the
  Next.js standalone server.
- **`NEXT_PRIVATE_DATABASE_URL` is assembled at boot.** The custom entrypoint
  builds it from the platform-injected `DB_USER`/`DB_PASSWORD`/`DB_HOST`/
  `DB_NAME`/`DB_PORT`, branching on whether `DB_HOST` is a Unix socket path
  (the normal Cloud Run case, `enable_cloudsql_volume = true`), a `127.0.0.1`
  Auth Proxy loopback (GKE only), or a direct IP (in which case
  `sslmode=require` is forced). `NEXT_PRIVATE_DIRECT_DATABASE_URL` mirrors it.
- **Three secrets are immutable in practice.** `NEXTAUTH_SECRET` and both
  encryption keys are Zod-validated at boot and generated once into Secret
  Manager. `NEXTAUTH_SECRET` can be rotated (invalidates sessions);
  `NEXT_PRIVATE_ENCRYPTION_KEY` must never be regenerated in place — rotate
  only via the secondary-key slot.
- **Sign-up is closed; the module makes the administrator.** The job
  `documenso-first-admin` runs before the site is reachable. On a site that has no
  account it lets Documenso create the administrator with the address in
  `admin_email`; the password is in the secret named by the output
  `admin_password_secret`. A site that has an account is left alone. Visitors
  cannot create an account unless you set `registration_open = true`. Signing a
  document that was sent to you needs no account.
- **Signing certificate is a required post-deploy step for real signing.**
  With no certificate supplied, the entrypoint self-generates a throwaway
  self-signed `.p12` at `/opt/documenso/cert.p12` so the app boots and
  non-signing features work, logging a loud warning. For production signing,
  supply a real certificate via `secret_environment_variables` mapping
  `NEXT_PRIVATE_SIGNING_LOCAL_FILE_CONTENTS` (base64-encoded `.p12`) and
  `NEXT_PRIVATE_SIGNING_PASSPHRASE`.
- **Webapp URL resolution.** `NEXTAUTH_URL` / `NEXT_PUBLIC_WEBAPP_URL` default
  to `http://localhost:3000`. If still at that default when the container
  starts, the entrypoint overwrites both with the platform-injected
  `CLOUDRUN_SERVICE_URL`. Set `webapp_url` explicitly once the Cloud Run URL
  or a custom domain is known so OAuth/email links stay stable across
  redeploys.
- **Health path.** Startup probe is **TCP** on port 3000 (30s initial delay,
  20s period, 10 failures allowed) — it succeeds as soon as the container
  binds its port, since the HTTP alternative would require full app+DB
  readiness and risks never passing. The liveness probe is **disabled** by
  default; Documenso has no dedicated health endpoint.
- **Inspect the init job and running config:**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <db-init-job-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions describe <revision-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform
(matching each variable's `{{UIMeta group=N}}` tag in `variables.tf`). Only
settings specific to or notable for Documenso are listed; every other input is
inherited from [App_CloudRun](App_CloudRun.md) with its standard behaviour.

### Group 0 — Module Metadata

| Variable | Default | Description |
|---|---|---|
| `module_description` / `module_documentation` / `module_dependency` / `module_services` | _(set)_ | Catalogue listing text and dependency ordering. Read by the platform, not applied by Terraform. |
| `requires_services` | `{ create_postgres = true, create_network_filesystem = true, ... }` | Tells the platform which `Services_GCP` `create_*` toggles to enable when auto-provisioning it for this module. |
| `credit_cost` / `require_credit_purchases` | `75` / `false` | Platform billing metadata. |
| `enable_purge` | `true` | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | Lists the module in the public catalogue. |
| `require_services_gcp_module` | `true` | An `App_CloudRun` feature — fails the plan if no `Services_GCP` VPC exists — but this variable is **not forwarded** to `App_CloudRun` here, so it has no effect at this module's level. |
| `shared_users` | `[]` | **Actively enforced by the platform** (unlike most Group 0 vars): users listed here get access regardless of `public_access`. |
| `technical_support_users` | `[]` | Routes support requests for this module to these users. |
| `resource_creator_identity` | `rad-module-creator@YOUR_PLATFORM_PROJECT.iam.gserviceaccount.com` | SA Terraform uses to create resources; forwarded to `App_CloudRun`. |
| `impersonation_service_account` / `job_execution_wait_timeout` / `module_writable_secret_ids` | `""` / `900` / `{}` | Declared for convention parity; **not forwarded** anywhere in `main.tf` — setting any of these has no effect. |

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
| `application_name` | `documenso` | Base name for resources. Do not change after first deploy. |
| `display_name` | `Documenso` | Human-readable name shown in the Console. |
| `description` | `Documenso - The Open Source DocuSign Alternative` | Service description. |
| `application_version` | `latest` | Sets the `DOCUMENSO_VERSION` build arg for the custom-build `FROM docker.io/documenso/documenso:${DOCUMENSO_VERSION}` base image. |
| `admin_email` | `admin@example.com` | Email address of the administrator the module creates on a site without an account. |
| `registration_open` | `false` | Whether visitors can create an account themselves. A value for `NEXT_PUBLIC_DISABLE_SIGNUP` that you write in `environment_variables` yourself wins over this setting. |
| `webapp_url` | `""` | Public URL of the instance. Set after first deploy (or once a custom domain is registered) so NextAuth callbacks and email links are stable. Until set, the entrypoint upgrades `localhost:3000` to the live `CLOUDRUN_SERVICE_URL` on every boot. |
| `application_display_name` / `application_description` | (Foundation defaults) | Foundation-convention mirrors of `display_name`/`description`. **Declared but not forwarded** — use `display_name`/`description` instead. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_image_source` | `custom` | Builds the thin wrapper image via Cloud Build. `prebuilt` deploys the official image directly (no entrypoint, so `NEXT_PRIVATE_DATABASE_URL` and the signing-cert fallback would not be assembled). |
| `container_image` | `""` | Override image URI; leave blank to use the built-in Documenso image. |
| `container_build_config` | `{ enabled = true }` | Cloud Build configuration; `Documenso_Common` supplies `dockerfile_path`/`context_path`/`build_args` (`DOCUMENSO_VERSION`). |
| `cpu_limit` | `1000m` | 1 vCPU per instance. |
| `memory_limit` | `2Gi` | Memory per instance; the Cloud Run gen2 floor is 512Mi regardless of billing mode. |
| `min_instance_count` | `0` | `0` enables scale-to-zero. |
| `max_instance_count` | `1` | Cost ceiling; Documenso has no documented multi-instance caveat like Listmonk/Activepieces, but raise cautiously. |
| `container_port` | `3000` | Documenso's Next.js server port. |
| `execution_environment` | `gen2` | Gen2 required for NFS and GCS Fuse mounts. |
| `timeout_seconds` | `300` | Maximum request duration (0–3600 seconds). |
| `enable_cloudsql_volume` | `false` | **Should be set `true`** for the entrypoint's default Unix-socket DB connection path; the module ships this default `false` unlike most database-backed modules (see [Pitfalls](#6-configuration-pitfalls--sensible-defaults)). |
| `enable_image_mirroring` | `true` | Mirror the Documenso image into Artifact Registry. |
| `traffic_split` | `[]` | Split traffic across revisions for staged rollouts. |
| `container_protocol` | `http1` | `http1` or `h2c`. Documenso has no need for HTTP/2 cleartext. |
| `cloudsql_volume_mount_path` | `/cloudsql` | Container path for the Cloud SQL Auth Proxy Unix socket; only relevant when `enable_cloudsql_volume = true`. |
| `service_annotations` / `service_labels` | `{}` | Advanced Cloud Run service annotations/labels. |
| `container_resources` | `{ cpu_limit = "1000m", memory_limit = "512Mi" }` | Foundation-convention mirror of `cpu_limit`/`memory_limit`. **Declared but not forwarded** — use those instead. |
| `additional_containers` / `additional_services` | `[]` | Sidecar containers / supplementary Cloud Run services. **Declared but not forwarded to `App_CloudRun`** — no sidecars or additional services are deployed by this module regardless of these settings. |
| `max_revisions_to_retain` | `7` | Declared for convention parity; not referenced by this module's deployment. |

### Group 5 — Access, Networking & Email

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | `all`, `internal`, or `internal-and-cloud-load-balancing`. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Route only RFC 1918 traffic via VPC. |
| `enable_iap` | `false` | Require Google sign-in. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access through IAP. |
| `prereq_subnet_cidr_override` | `""` | Override for the inline VPC primary subnet CIDR, only relevant when no `Services_GCP` network exists. Leave empty to auto-derive a unique `/24`. |
| `smtp_host` | `""` | SMTP server hostname. Leave empty to disable email (invitations, signing notifications). |
| `smtp_port` / `smtp_secure_enabled` | `587` / `false` | Use `465` + `true` for implicit TLS, otherwise STARTTLS on `587`. |
| `smtp_user` | `""` | SMTP authentication username. |
| `smtp_password` | `""` | Auto-generates a Secret Manager value when left empty and `smtp_host` is set. |
| `mail_from` | `""` | Sender address; falls back to `noreply@documenso.local` when `smtp_host` is set but this is empty. |

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra plain settings. For mail use the `smtp_*` inputs of Group 5. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. **This is where you wire a real signing certificate**: `NEXT_PRIVATE_SIGNING_LOCAL_FILE_CONTENTS` (base64 `.p12`) and `NEXT_PRIVATE_SIGNING_PASSPHRASE`. |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency. |

### Group 7 — Backup & Restore

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore from a backup on deploy. |
| `restore_data_keys` | `{}` | Only at the first deployment of a site you restore into: the keys of the site that made the backup. See below. |
| `backup_file` | `backup.sql` | Name of the file to import, in the backups bucket; with `backup_source = "gdrive"` the file ID on Google Drive. Read only when `enable_backup_import = true`. |

**Keys after a restore.** Part of what this application keeps is stored under keys that this module generates and keeps in secrets of the site (the output `data_key_secrets` names them) — `NEXT_PRIVATE_ENCRYPTION_KEY`: the two-factor secrets of the users and other values Documenso stores encrypted; `NEXT_PRIVATE_ENCRYPTION_SECONDARY_KEY`: values Documenso stores encrypted under its second key. They are not in a backup. Each backup notes a fingerprint of each, and a restore into a site with other keys stops before it changes anything and says how to go on. Keep the values where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give them to the site you restore into at its first deployment: `restore_data_keys = { NEXT_PRIVATE_ENCRYPTION_KEY = "...", NEXT_PRIVATE_ENCRYPTION_SECONDARY_KEY = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_CloudRun guide, "Keys after a restore".

### Group 8 — CI/CD & Binary Authorization

Standard App_CloudRun Cloud Build / Cloud Deploy integration — see
[App_CloudRun](App_CloudRun.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `github_app_installation_id`,
`cicd_trigger_config`, `enable_cloud_deploy`, `cloud_deploy_stages`,
`enable_binary_authorization`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

| Variable | Default | Description |
|---|---|---|
| `binauthz_evaluation_mode` | `ALWAYS_ALLOW` | Enforcement mode when `enable_binary_authorization` is true and `Services_GCP` hasn't pre-configured a policy. Not referenced — has no effect on deployment in this module. |

### Group 9 — Custom SQL Scripts & NFS Instance Targeting

| Variable | Default | Description |
|---|---|---|
| `enable_custom_sql_scripts` / `custom_sql_scripts_bucket` / `custom_sql_scripts_path` / `custom_sql_scripts_use_root` | off | Run SQL from a GCS bucket after provisioning. See [App_CloudRun](App_CloudRun.md). |
| `nfs_instance_name` | `""` | Target an existing NFS GCE VM directly instead of auto-discovering one. |
| `nfs_instance_base_name` | `app-nfs` | Base name for an inline NFS VM when none is found. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |
| `nfs_volume_name` | `nfs-data-volume` | Kubernetes/Cloud Run volume name for the NFS mount. Override only for a second NFS share with a distinct volume name. |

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
| `storage_buckets` | one `data` bucket | Overridden in practice: `documenso.tf` supplies the actual `uploads` bucket (CORS-enabled) via `Documenso_Common`'s `storage_buckets` output, not this variable's default. |
| `enable_nfs` | `true` | Provisions Filestore by default. Not used for document storage — see [Overview](#1-overview). |
| `nfs_mount_path` | `/mnt/nfs` | Mount path inside the container (unused by the app's default configuration). |
| `gcs_volumes` | `[]` | GCS Fuse volume mounts (requires gen2). |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | **Not plan-validated at any level** — changing this away from Postgres breaks Documenso's Prisma schema at runtime rather than failing `tofu plan`. |
| `db_name` | `documenso` | The database actually created and injected as `DB_NAME`. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `documenso` | The role actually created and injected as `DB_USER`; password auto-generated in Secret Manager. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `sql_instance_name` / `sql_instance_base_name` | `""` / `app-sql` | Target an existing Cloud SQL instance or name an inline one. |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off | DB password rotation. |
| `db_host_env_var_name` / `db_user_env_var_name` / `db_name_env_var_name` / `db_port_env_var_name` / `service_url_env_var_name` | `""` | Declared for convention parity but **not forwarded** anywhere in `main.tf` or `documenso.tf` — setting any of these has no effect. |
| `application_database_name` / `application_database_user` | `crappdb` / `crappuser` | Foundation-convention mirrors of `db_name`/`db_user`. **Declared but not forwarded** — use `db_name`/`db_user` instead. |
| `db_password_env_var_name` | `""` | Additional env var name to expose the DB password alongside `DB_PASSWORD`. **Declared but not forwarded** — has no effect. |
| `enable_mysql_plugins` / `mysql_plugins` | `false` / `[]` | Install MySQL plugins after provisioning. Documenso is PostgreSQL-only and neither variable is forwarded — has no effect. |
| `enable_postgres_extensions` / `postgres_extensions` | `false` / `[]` | Install PostgreSQL extensions after provisioning. **Declared but not forwarded** — has no effect for this module. |

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` job supplied by `Documenso_Common`. |
| `cron_jobs` | `[]` | No platform-scheduled recurring tasks are defined for Documenso. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | TCP, port 3000, `initial_delay_seconds=30`, `failure_threshold=10` | Documenso-specific probe forwarded through `Documenso_Common`'s `config` output. TCP rather than HTTP because no HTTP endpoint reliably signals full readiness without risking a permanently-failing probe. |
| `liveness_probe` | `enabled = false` | Disabled — an HTTP probe against `/` would restart-loop a healthy container before the app is ready. |
| `startup_probe_config` | disabled | Alternative structured probe (disabled by default; `startup_probe` takes effect). |
| `health_check_config` | HTTP `/` | Alternative structured liveness probe. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Cloud Monitoring uptime check; disabled by default. |
| `alert_policies` | `[]` | Metric alert policies. |

### Group 21 — Redis / Job Queue

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | **Not forwarded to `App_CloudRun`.** Only passed to `Documenso_Common`, which does not reference it either — this variable has no effect on the deployed service. Documenso uses a PostgreSQL-backed local jobs provider and never reads `REDIS_HOST`. The foundation's own `enable_redis` (default `true`, not exposed here) still injects `REDIS_HOST`/`REDIS_PORT` regardless — see [Overview](#1-overview). Not shown in the form: this setting has no effect; the app does not use Redis. |
| `redis_host` / `redis_port` / `redis_auth` | `""` / `6379` / `""` | Same caveat — inert at this module's level. Not shown in the form: this setting has no effect; the app does not use Redis. |
| `cubejs_api_url` | `http://localhost:4000` | Inert leftover from the shared variable template this module was cloned from (Cube.js API URL — not a Documenso concept); not read by any Dockerfile, entrypoint, or environment mapping in this module. Not shown in the form: this setting has no effect; it belongs to another app. |
| `hub_api_url` | `http://localhost:8080` | Same — inert leftover, not read anywhere in this module. Not shown in the form: this setting has no effect; it belongs to another app. |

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
| `admin_password_secret` | Secret holding the administrator's first password. |
| `service_url` | Default `run.app` URL of the service. |
| `service_location` | Region the service runs in. |
| `stage_services` | Stage-specific service URLs (Cloud Deploy). |
| `load_balancer_ip` / `load_balancer_url` | External HTTPS load balancer IP / URL (when enabled). |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` / `database_user` | Application database name / user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint (via the Auth Proxy socket) / port. |
| `storage_buckets` | Created Cloud Storage buckets (the `uploads` bucket). |
| `network_name` / `network_exists` / `regions` | VPC network, presence, regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Monitoring status, channels, uptime checks. |
| `initialization_jobs` | Names of the setup jobs (`db-init`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | CI/CD status and details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_CloudRun](App_CloudRun.md) foundation engine, which validates values *and combinations* at plan time — `min_instance_count > max_instance_count`, IAP enabled with no authorized identities, a `gen1` runtime with NFS/GCS mounts, an out-of-range `redis_port`/`backup_retention_days`. Invalid configuration fails the **plan** with a clear, named error before any resource is created. `Documenso_CloudRun` itself adds no additional `validation.tf` beyond the per-variable checks in `variables.tf` — so `database_type` away from Postgres is **not** caught at any level, only at runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `database_type` | `POSTGRES_15` | Critical | Not validated at plan time by this module or the foundation — switching to MySQL/SQL Server breaks Prisma and every query at runtime. |
| Signing certificate (`NEXT_PRIVATE_SIGNING_LOCAL_FILE_CONTENTS`) | Supply a real `.p12` post-deploy | Critical | Without it, the entrypoint self-signs a throwaway cert — documents "sign" but the signature is untrusted by PDF readers; not production-safe. |
| `NEXT_PRIVATE_ENCRYPTION_KEY` / `_SECONDARY_KEY` (auto-generated) | Never change directly | Critical | These encrypt Documenso data; rotate only via the secondary-key slot, never by regenerating the primary in place. |
| `enable_cloudsql_volume` | `true` | Critical | Defaults to `false` in this module, but the entrypoint's default DB-connection branch expects the Cloud SQL Auth Proxy Unix socket at `/cloudsql`. Leaving this `false` while relying on the default connection path can leave the app unable to reach the database over a socket. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `webapp_url` | Set once the URL/domain is known | High | Left unset, `NEXTAUTH_URL`/`NEXT_PUBLIC_WEBAPP_URL` track whatever `CLOUDRUN_SERVICE_URL` resolves to at each boot; an explicit value keeps auth callbacks and email links stable across redeploys. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. |
| `db_host_env_var_name` / `db_user_env_var_name` / `db_name_env_var_name` / `db_port_env_var_name` / `service_url_env_var_name` | Leave unset | Low | Declared but never forwarded to any module — setting them has zero effect. |
| `enable_redis` / `redis_host` / `redis_port` / `redis_auth` | Leave as-is | Low | Not forwarded to `App_CloudRun`; the foundation's own `enable_redis` (default `true`, not exposed by this module) injects `REDIS_HOST`/`REDIS_PORT` regardless — Documenso ignores them either way, so this is a documentation trap, not a functional risk. Not shown in the form: this setting has no effect; the app does not use Redis. |
| `cubejs_api_url` / `hub_api_url` | Leave as default | Low | Inert leftovers from the shared variable template; Documenso never reads them. Not shown in the form: this setting has no effect; it belongs to another app. |
| `min_instance_count` | `1` for production | Medium | Scale-to-zero (`0`) adds cold-start delay on the first request after idle. |
| `enable_nfs` | `true` (default) or `false` if not needed | Medium | Filestore is billed whether or not the app writes to it; Documenso does not use the NFS mount in its default configuration. |
| `smtp_host` | Set for production | Medium | Left empty, no `NEXT_PRIVATE_SMTP_*` variables are injected — no invitation or signing-notification emails are sent. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |
| `container_image_source` | `custom` (default) | High | Switching to `prebuilt` deploys the official image directly, skipping the custom entrypoint that assembles `NEXT_PRIVATE_DATABASE_URL`, resolves the webapp URL, and self-generates a fallback signing certificate. |

---

For the foundation behaviour referenced throughout — service identity, scaling
and concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_CloudRun](App_CloudRun.md)**. Documenso-specific application
configuration shared with the GKE variant (secrets, the `db-init` job, and the
custom entrypoint) is defined in `Documenso_Common` (module source:
`modules/Documenso_Common`).

<!-- related-guides -->

## Related guides

- [Hands-on lab: Documenso on Cloud Run](../labs/Documenso_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Documenso on GKE Autopilot](Documenso_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [Documenso Common — Shared Application Configuration](Documenso_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [OpenProject on Google Cloud Run](OpenProject_CloudRun.md), [Cal.com on Google Cloud Run](CalCom_CloudRun.md), [Kimai on Google Cloud Run](Kimai_CloudRun.md), [Invoice Ninja on Google Cloud Run](InvoiceNinja_CloudRun.md) in the **Professional Services Automation** solution.
