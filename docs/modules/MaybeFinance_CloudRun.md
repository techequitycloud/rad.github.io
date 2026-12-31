---
title: "Maybe Finance on Google Cloud Run"
description: "Configuration reference for deploying Maybe Finance on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Maybe Finance on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/MaybeFinance_CloudRun.png" alt="Maybe Finance on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Maybe (Maybe Finance) is an open-source, self-hosted alternative to Mint/Monarch
for personal finance and wealth management — budgeting, net-worth tracking,
transaction categorization, and multi-account aggregation, built on Ruby on
Rails. This module deploys Maybe on **Cloud Run v2** on top of the
[App_CloudRun](App_CloudRun.md) foundation, which provisions and manages the
shared Google Cloud infrastructure.

This guide focuses on the cloud services Maybe uses and how to explore and
operate them from the Google Cloud Console and the command line. For the
mechanics common to every Cloud Run application — service identity, ingress
and load balancing, scaling and concurrency, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, backups, and the deployment lifecycle —
refer to the [App_CloudRun foundation guide](App_CloudRun.md) rather than
repeating them here.

> **With the default settings, Maybe Finance syncs accounts and recalculates balances only while somebody uses
> the site.** Cloud Run gives the container CPU only while it answers a request, and stops it when nobody
> visits. Its Sidekiq worker (account sync, balance calculation, imports) runs inside the web container and
> stands still in between. To keep them running, set both `min_instance_count = 1` and `cpu_always_allocated =
> true`. Then one instance runs and is billed all the time: about $116 a month for 2 CPUs and 4 GiB (list
> price, calculated, not taken from a bill). This follows from how Cloud Run bills and from where the worker
> runs in this module; it was measured on Zammad on 25 December 2026 (a job due every 30 seconds had not run
> for 11 minutes), not on this app.

---

## What MaybeFinance costs on RAD, and how that compares

**Maybe on RAD's Cloud Run module costs about US$102 a month in your own project, with no monthly subscription per household.** RAD charges 175 credits once per deployment in your own project (157.5 credits, 10% lower, in a project RAD manages). Builds are included in the price. MaybeFinance also deploys on GKE Autopilot for about US$150 a month — see the [GKE guide](MaybeFinance_GKE.md) if you need it to run there instead. If you only need it occasionally, a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that monthly figure becomes a few dollars instead — see **Pause it for free**, below.


### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 175 credits (US$17.50 at the top-up price) | 157.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$102 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **67 credits a day**, about 2,010 a month (about US$201 at the top-up price) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| Cloud Run, 2x vCPU / 4 GiB (scaleToZero) | US$32 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51 |
| NFS/cache file server (small VM) | US$13 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| **Total** | **about US$102** |

### How it compares

- **Monarch Money**, a hosted personal-finance and net-worth tracker, costs **US$14.99
  a month** (US$99.99 a year, about US$8.33 a month billed annually).
- RAD's Maybe module costs about US$102 a month in your own project — much more
  than Monarch Money in cash terms for a single household. The case for self-hosting here is
  not price, it is that **your linked bank accounts, balances and transactions live in
  infrastructure you control**, rather than with a third-party aggregator that stores your
  bank credentials and sells anonymised financial data as part of its business model.
- Self-managed comparison: at 2 vCPU / 4 GiB with a Postgres
  database, a GCP Compute Engine e2-standard-2 (~US$49/month) is in range, but you run
  Postgres, backups, security patches and uptime yourself for data this sensitive.


### Pause it for free: delete a RAD-managed project, restore it when you need it

If MaybeFinance runs in **a project RAD manages for you**, you have a second option that goes
well beyond scaling to zero: **delete the whole project, and restore it within 30 days for
close to nothing.** This suits MaybeFinance you only need occasionally — evaluating it, a demo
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
- **So a month of occasional use can cost a few dollars, not the US$201 a month of keeping it running.**
  Deploy MaybeFinance, use it for a while, delete the project. Restore it next time you need it,
  confirm with Update, and delete it again when you're done. You pay only for the module fee once and whatever time it was actually live.
- **What this needs.** You must own the project (not one RAD only manages billing for), and
  you restore it yourself within the 30 days — after that, Google deletes it for good.
  Restoring is admitted like creating a new project: your purchased credit balance must still
  clear the tier's floor (100 credits for the sandbox tier most evaluation use fits). Google
  says most services are fully working again within 36 hours of a restore.
- **One real gap: nightly backups do not survive.** Backups and other generated files are written to
  a bucket inside the project, and that bucket keeps deleted objects for only 7 days (Cloud Storage
  soft delete, as the module sets it), so do not count on it once you delete the project — even
  though the project itself is recoverable for 30 days. If you have customised MaybeFinance and want
  to keep that work, copy a backup out (to Google Drive, or a bucket outside the project) before you
  delete. For a default installation with nothing irreplaceable in it, this does not matter.


### Pay only while you use it, the other way: delete and redeploy

The option above only applies to a RAD-managed project; **in your own project, or once the
30-day window has passed, the way to stop paying is to delete the deployment and deploy it
again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included) — 175 credits (US$17.50) in total. Deleting saves money
  only once MaybeFinance would otherwise sit unused long enough to clear that redeploy cost
  against its own running cost — about **6 days or more**, both in your own project
  (about US$3.40 a day) and in a RAD-managed one (67 credits a day).
- **Most of the running cost is usually shared.** For MaybeFinance that is the database and the shared file/cache VM. They stop only when nothing else in the project uses them, so deleting this app while something else shares the project saves only this app's own compute part.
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


**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; RAD fees and the daily-credit estimate from [radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanics and what it says about Cloud Storage objects without soft delete; [Monarch Money](https://www.monarch.com/pricing). Prices change; check each source before relying on a figure.


## 1. Overview

Maybe runs as a single Rails/Puma container on Cloud Run v2, with a Sidekiq
background-job process started alongside it inside the same container by the
cloud entrypoint. The deployment wires together a focused set of Google Cloud
services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Rails/Puma on port 3000, 2 vCPU / 4 GiB by default; Sidekiq runs as a background process inside the same container |
| Database | Cloud SQL for PostgreSQL 15 | Required — a plan-time guard accepts only `POSTGRES_13`/`14`/`15` (or `NONE`); MySQL is rejected |
| Background jobs & real-time UI | Redis (via the shared NFS VM, or an explicit host) | Mandatory — a plan-time precondition fails the plan if `enable_redis = false`; powers Sidekiq (account syncing, import processing, notifications) |
| File persistence | Cloud Filestore (NFS) | Attachments persist under `/rails/storage`; also the default source for the Redis host IP |
| Object storage | Cloud Storage | A `storage` bucket is auto-provisioned by `MaybeFinance_Common`; the default `storage_buckets` variable adds a `data` bucket |
| Secrets | Secret Manager | Auto-generated `SECRET_KEY_BASE` (Rails session/encryption key); database password |
| Ingress | Cloud Run URL / Cloud Load Balancing | Default `run.app` URL; optional external HTTPS load balancer + custom domain |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** `database_type` defaults to `POSTGRES_15`
  and a plan-time precondition (`validation.tf`) rejects anything other than
  `POSTGRES_13`/`14`/`15`/`NONE` — MySQL is not supported.
- **Redis is mandatory, not optional.** A plan-time precondition fails the
  plan outright if `enable_redis = false`. When `redis_host` is left blank,
  `enable_nfs` must stay `true` so the shared NFS server's IP is used as the
  Redis host.
- **Cloud SQL is reached over private-IP TCP, not a socket, by default.**
  Unlike most Common-module apps, `enable_cloudsql_volume` defaults to
  **`false`** here: Rails' `pg` driver cannot parse the Cloud SQL Unix-socket
  DSN, so the module skips the Auth Proxy sidecar and connects over the
  instance's private IP instead. The cloud entrypoint maps the Foundation's
  `DB_HOST`/`DB_PORT`/`DB_NAME`/`DB_USER`/`DB_PASSWORD` onto Maybe's discrete
  `DB_HOST`/`DB_PORT`/`POSTGRES_DB`/`POSTGRES_USER`/`POSTGRES_PASSWORD` env
  vars and sets `PGSSLMODE=require` (Cloud SQL rejects unencrypted private-IP
  TCP); if `enable_cloudsql_volume` is switched on, `DB_HOST` becomes a socket
  directory and the entrypoint falls back to `DB_IP` over TCP instead of
  trying to use the socket path directly.
- **Scale-to-zero is the default (`min_instance_count = 0`,
  `cpu_always_allocated = false`).** This is a cost-first default, but it
  means the co-located Sidekiq worker only runs while an instance happens to
  be alive — set `min_instance_count = 1` and `cpu_always_allocated = true`
  to keep background jobs (account syncing, import processing,
  notifications) running continuously, matching the GKE variant's defaults.
- **Combined web + worker container, not a sidecar.** The cloud entrypoint
  starts `bundle exec sidekiq` in the background and then `exec`s the Rails
  web server in the foreground of the *same* container — Maybe is not
  deployed with a separate `additional_services` worker. If `REDIS_URL`
  resolves empty, the entrypoint skips starting Sidekiq entirely rather than
  crashing.
- **`SECRET_KEY_BASE` is generated once** by `MaybeFinance_Common` and stored
  in Secret Manager, shared identically by the web and Sidekiq processes.
  Rails uses it to sign sessions/cookies and to derive the key that encrypts
  ActiveRecord-encrypted columns.
- **Schema is created by an init job, not on boot.** The
  `maybefinance-migrate` job runs `rails db:prepare` during apply; the
  runtime entrypoint never runs migrations.
- **`container_image_source = "custom"`.** Cloud Build builds a thin wrapper
  image `FROM ghcr.io/maybe-finance/maybe:<version>`. `application_version`
  defaults to `"0.6.0"`; a `"latest"` request is mapped to the exact
  release `0.6.0` via the app-specific `MAYBE_VERSION` build ARG (the
  Foundation's generic `APP_VERSION` build arg is intentionally not used).

---

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource
names are reported in the deployment [Outputs](#5-outputs).

### A. Cloud Run — the Maybe service (web + Sidekiq)

Maybe runs as a Cloud Run v2 service that autoscales by request load between
the minimum and maximum instance counts. The Rails/Puma web server and the
Sidekiq worker run as two processes inside the same container, sharing
`SECRET_KEY_BASE` and the Redis connection. Each deployment creates an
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

Maybe stores all application data (accounts, transactions, budgets, users) in
a managed Cloud SQL for PostgreSQL 15 instance. Unlike the GKE variant (which
reaches Cloud SQL through a loopback Auth Proxy sidecar), the Cloud Run
service connects over the instance's **private IP with `sslmode=require`** —
`enable_cloudsql_volume` defaults `false` because Rails cannot parse the
socket-style DSN the proxy would otherwise present. On first deploy the
`db-init` job creates the application database and user, grants the app role
`cloudsqlsuperuser` (so Maybe's own migration can create Postgres extensions
without superuser access), and pre-creates the `pgcrypto` extension;
`maybefinance-migrate` then runs `rails db:prepare`.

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
[Outputs](#5-outputs). See [App_CloudRun](App_CloudRun.md) for the connection
model, backups, and password rotation.

### C. Cloud Filestore (NFS) & Redis

**Cloud Filestore (NFS)** is mounted at `/rails/storage`
(`enable_nfs = true` by default) so uploaded attachments persist across
revisions. Maybe also requires **Redis**, which is mandatory — a plan-time
precondition blocks `enable_redis = false`. When `redis_host` is left blank,
the injected `REDIS_HOST` resolves to the shared NFS server's IP (the NFS VM
co-hosts Redis in this repo's platform convention), which is why `enable_nfs`
must stay `true` unless an explicit `redis_host` is supplied.

> **Background jobs need Redis 6.2 or newer.** The shared Redis on the NFS VM is version 7.0 once
> `Services_GCP` has been updated. A tenant whose `Services_GCP` has not been updated still runs
> 6.0.16: Sidekiq 7 refuses to start against it, the web UI keeps serving, and no background job
> runs. Update `Services_GCP` first, or point `redis_host` at another Redis 6.2+ instance.

- **Console:** Filestore → Instances; Compute Engine → VM instances (the NFS
  VM, if it also runs Redis).
- **CLI:**
  ```bash
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

See [App_CloudRun](App_CloudRun.md) for NFS discovery/provisioning and Redis
injection mechanics.

### D. Cloud Storage

A **`storage`** bucket is provisioned automatically by `MaybeFinance_Common`,
and the default `storage_buckets` variable adds a second **`data`** bucket.
Neither is mounted into the container filesystem by default — `gcs_volumes`
is empty out of the box — so they exist as provisioned storage but are inert
until explicitly wired up.

- **Console:** Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~maybefinance"
  ```

See [App_CloudRun](App_CloudRun.md) for GCS Fuse and CMEK options.

### E. Secret Manager

One Maybe-specific secret is generated automatically and stored in Secret
Manager: `SECRET_KEY_BASE` (`secret-<prefix>-maybefinance-secret-key-base`),
a 64-character random value shared by the Rails web process and the Sidekiq
worker. The database password is managed separately by the foundation.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~maybefinance"
  gcloud secrets versions access latest --secret=<secret-key-base-name> --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md) for injection and rotation details.

### F. Networking & ingress

The service is reachable at its `run.app` URL by default (`ingress_settings
= "all"`). An external HTTPS load balancer with a custom domain, Cloud CDN,
and Cloud Armor can be layered on; ingress settings and VPC egress control
connectivity.

- **Console:** Cloud Run (service URL); Network services → Load balancing.
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md).

### G. Cloud Logging & Monitoring

Container logs (`RAILS_LOG_TO_STDOUT = "true"`) flow to Cloud Logging; Cloud
Run and Cloud SQL metrics flow to Cloud Monitoring, with optional uptime
checks and alert policies.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Maybe Finance Application Behaviour

- **First-deploy database setup.** The `db-init` job runs `db-init.sh` using
  `postgres:15-alpine`. It connects over private-IP TCP (`sslmode=require`),
  idempotently creates the application database and user, grants privileges,
  grants the app role `cloudsqlsuperuser` (Cloud SQL's app users aren't real
  superusers, so this lets Maybe's own migration create Postgres extensions),
  and pre-creates `pgcrypto` as a belt-and-suspenders step. The job is safe
  to re-run.
- **Schema migration is a separate init job.** `maybefinance-migrate` runs
  `bundle exec rails db:prepare` against the built Maybe image (`image = null`
  in its job spec, so it reuses the image and toolchain built for the app),
  depends on `db-init` completing first, and retries up to 3 times
  (`max_retries = 3`, `timeout_seconds = 1200`, `memory_limit = 2Gi`).
- **The administrator is created before the site is public.** On a new site a job creates the
  administrator `admin_email` with a generated password (Secret Manager, output
  `admin_password_secret`) and turns on "require invite code", so nobody can register without an
  invitation. The site does not start while it has no users. A site that already has users is not
  changed: look at its user list, and at the invite setting under **Settings → Self hosting**.
- **`SECRET_KEY_BASE` is immutable in practice.** It is generated once by
  `MaybeFinance_Common` and shared by the web and Sidekiq processes. Rotating
  it after first boot invalidates existing sessions and makes
  ActiveRecord-encrypted columns unreadable.
- **DB env-var mapping happens in the cloud entrypoint, not a URL DSN.** The
  platform injects `DB_HOST` (the instance private IP on Cloud Run, since
  `enable_cloudsql_volume` defaults `false`), `DB_PORT`, `DB_NAME`, `DB_USER`,
  `DB_PASSWORD`, and `DB_IP`; the entrypoint maps these onto
  `POSTGRES_DB`/`POSTGRES_USER`/`POSTGRES_PASSWORD` (Maybe's Rails
  `config/database.yml` convention) and sets `PGSSLMODE=require` because the
  resolved host is a real private IP, not loopback.
- **Redis wiring.** `REDIS_URL` is built from the injected `REDIS_HOST`/
  `REDIS_PORT`/`REDIS_AUTH` if not already set. If `REDIS_URL` ends up empty
  (Redis unreachable), the entrypoint skips starting Sidekiq entirely —
  background jobs silently stop running rather than crashing the container.
- **Background jobs need an always-warm instance.** Because Sidekiq is
  started in-process by the entrypoint, it only runs while a container
  instance is alive. With the CloudRun defaults (`min_instance_count = 0`,
  `cpu_always_allocated = false`), scale-to-zero periods and CPU throttling
  between requests both interrupt background job processing.
- **Health path.** Startup probe is **HTTP** `GET /up` with a generous
  allowance for a slow first boot (`initial_delay_seconds = 60`,
  `period_seconds = 15`, `failure_threshold = 30` — roughly 8 minutes of
  headroom). Liveness probe is also **HTTP** `GET /up`
  (`initial_delay_seconds = 60`, `period_seconds = 30`,
  `failure_threshold = 3`).
- **Inspect job execution:**
  ```bash
  gcloud run jobs list --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <db-init-job-name> --project "$PROJECT" --region "$REGION"
  gcloud run jobs executions list --job <maybefinance-migrate-job-name> --project "$PROJECT" --region "$REGION"
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform (the
`{{UIMeta group=N}}` tag in each variable's description in `variables.tf`).
Only settings specific to or notable for Maybe are listed; every other input
is inherited from [App_CloudRun](App_CloudRun.md) with its standard behaviour
and defaults.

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
| `application_name` | `maybefinance` | Base name for resources. Do not change after first deploy. |
| `display_name` | `Maybe` | Human-readable name shown in the Console. |
| `description` | _(set)_ | Service description. |
| `application_version` | `0.6.0` | Maybe release to run, as an exact tag of its image. `latest` means the tested release `0.6.0`, so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. A moving tag such as `stable` follows every new release without a test and is not recommended. |

`application_display_name`/`application_description` are inert Foundation
mirror declarations (never forwarded to the Foundation call) — the effective
identity comes from `display_name`/`description` above.

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_image_source` | `custom` | Thin wrapper image built FROM the upstream GHCR image. |
| `cpu_limit` | `2000m` | CPU per instance. |
| `memory_limit` | `4Gi` | Memory per instance; Maybe recommends at least 2Gi. |
| `cpu_always_allocated` | `false` | Cost-first cold-start default. Set `true` (with `min_instance_count >= 1`) to keep Sidekiq processing continuously. |
| `container_resources` | _(null)_ | Overrides `cpu_limit`/`memory_limit` when set. |
| `min_instance_count` | `0` | Scale-to-zero by default — differs from the GKE variant's `min=1`; stops the co-located Sidekiq worker between requests. |
| `max_instance_count` | `5` | Cost ceiling. |
| `container_port` | `3000` | Maybe's native Rails/Puma port. |
| `execution_environment` | `gen2` | Gen2 required for NFS and GCS Fuse mounts. |
| `timeout_seconds` | `300` | Maximum request duration (0–3600 seconds). |
| `enable_cloudsql_volume` | `false` | **Off by default for Maybe** — Rails can't parse the Cloud SQL socket DSN, so the app connects over private-IP TCP instead. |
| `cloudsql_volume_mount_path` | `/cloudsql` | Only relevant if `enable_cloudsql_volume` is switched on. |
| `container_protocol` | `http1` | HTTP protocol version. |
| `traffic_split` | `[]` | Split traffic across revisions for staged rollouts. |
| `max_revisions_to_retain` | `7` | Declared for convention parity; not referenced by this module's deployment. |
| `enable_image_mirroring` | `true` | Always true — the GHCR base image is mirrored into Artifact Registry before the wrapper build. |
| `container_build_config` | `{ enabled = true }` | Build settings; `MAYBE_VERSION` build ARG is set from `application_version` in `MaybeFinance_Common`, not exposed as a top-level variable. |
| `additional_services` / `additional_containers` | `[]` | Not used by Maybe (Sidekiq runs in-process, not as a sidecar or separate service). |

### Group 5 — Access & Networking

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `all` | Public reachability for the web UI. |
| `vpc_egress_setting` | `PRIVATE_RANGES_ONLY` | Route only RFC 1918 traffic via VPC. |
| `enable_iap` | `false` | Require Google sign-in. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access through IAP. |
| `network_name` | `""` | Auto-discovers the Services_GCP-managed VPC network. |

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. Core Rails/Maybe values (`RAILS_ENV`, `SELF_HOSTED`, `RAILS_LOG_TO_STDOUT`, etc.) are set automatically by `MaybeFinance_Common`. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency. |

### Group 7 — Backup & Restore

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` / `backup_format` | restore options | Restore from a backup on deploy. |
| `restore_data_keys` | `{}` | Only at the first deployment of a site you restore into: the keys of the site that made the backup. See below. |

**Keys after a restore.** Part of what this application keeps is stored under a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `SECRET_KEY_BASE`: the encrypted columns of the database of Maybe (Rails derives their key from it). It is not in a backup. Each backup notes a fingerprint of it, and a restore into a site with another key stops before it changes anything and says how to go on. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { SECRET_KEY_BASE = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_CloudRun guide, "Keys after a restore".

### Group 8 — CI/CD & Binary Authorization

Standard App_CloudRun Cloud Build / Cloud Deploy integration — see
[App_CloudRun](App_CloudRun.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 9 — Custom Initialization & SQL

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`,
`custom_sql_scripts_path`, `custom_sql_scripts_use_root` — run SQL from a GCS
bucket after provisioning. See [App_CloudRun](App_CloudRun.md).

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
| `storage_buckets` | `[{ name_suffix = "data" }]` | Additional GCS bucket beyond the auto-provisioned `storage` bucket. |
| `enable_nfs` | `true` | Attachments persist and are shared across revisions; also the default source for the Redis host IP. |
| `nfs_mount_path` | `/rails/storage` | Where Maybe stores uploaded attachments. |
| `nfs_instance_name` / `nfs_instance_base_name` | _(auto-discover)_ | Existing/inline NFS VM naming. Of these, `nfs_instance_base_name` has no effect and is not shown in the form. |
| `gcs_volumes` | `[]` | GCS Fuse volume mounts (requires gen2); not used out of the box. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | A plan-time precondition restricts this to `POSTGRES_13`/`14`/`15`/`NONE`; MySQL is rejected. |
| `db_name` | `maybefinance` | Effective PostgreSQL database name. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `maybefinance` | Effective application database user; password auto-generated in Secret Manager. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` / `rotation_propagation_delay_sec` | off | DB password rotation. |
| `enable_postgres_extensions` / `postgres_extensions` | `false` / `[]` | Left off — `db-init.sh` already pre-creates `pgcrypto` via the `cloudsqlsuperuser` grant. |
| `enable_mysql_plugins` / `mysql_plugins` | `false` / `[]` | Unused — Maybe is PostgreSQL-only. |
| `application_database_name` / `application_database_user` | `crappdb` / `crappuser` | **Inert** Foundation-mirror declarations (never forwarded to `main.tf`) — the real database name/user come from `db_name`/`db_user` above via `MaybeFinance_Common`. |

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` + `maybefinance-migrate` jobs. |
| `cron_jobs` | `[]` | Not forwarded — Maybe has no platform-scheduled recurring tasks; its own background work runs in-process via Sidekiq. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/up`, 60s delay, 30 retries | Startup probe. Allow roughly 8 minutes on first boot. |
| `liveness_probe` | HTTP `/up`, 60s delay | Liveness probe. |
| `startup_probe_config` / `health_check_config` | HTTP `/up` | Alternative structured probes. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Cloud Monitoring uptime check; disabled by default, enable explicitly to activate. |
| `alert_policies` | `[]` | Metric alert policies. |

### Group 21 — Redis Cache & Queue

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `true` | **Mandatory** — a plan-time precondition fails the plan if set to `false`. |
| `redis_host` | `""` | Leave blank to use the NFS server IP (requires `enable_nfs = true`). |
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
| `database_host` / `database_port` | DB endpoint (private IP on Cloud Run) / port. |
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Monitoring status, channels, uptime checks. |
| `initialization_jobs` | Names of the setup jobs (`db-init`, `maybefinance-migrate`). |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | CI/CD status and details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |
| `admin_password_secret` | Secret Manager secret with the generated password of the first administrator |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration
> through the [App_CloudRun](App_CloudRun.md) foundation engine, plus its own
> `validation.tf` guards (`min` ≤ `max`, Redis mandatory, a Redis host must be
> resolvable, PostgreSQL-only `database_type`, no Auth Proxy without a real
> database). Invalid configuration fails the **plan** with a clear, named
> error before any resource is created, so most mistakes below are caught up
> front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `database_type` | `POSTGRES_15` (or `13`/`14`) | Critical | A non-PostgreSQL engine is rejected at plan time; forcing one around the guard breaks the installer and every query. |
| `enable_redis` | `true` | Critical | The plan-time precondition blocks `false` outright — Maybe has no functioning background-job queue without Redis. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `SECRET_KEY_BASE` (auto-generated) | Never rotate after first boot | Critical | Rotating it invalidates all sessions and makes ActiveRecord-encrypted columns unreadable. |
| `enable_cloudsql_volume` | `false` (Cloud Run) | Critical | Switching it on changes `DB_HOST` to a socket directory Rails cannot parse directly; the entrypoint falls back to `DB_IP`, but a mis-set `database_type = "NONE"` combined with `enable_cloudsql_volume = true` is blocked at plan time because the proxy sidecar would have no instance to connect to. |
| `redis_host` | `""` (NFS) or explicit | High | When Redis is on but `enable_nfs` is off and no host is set, the plan-time precondition fails; if `enable_nfs` is disabled after a working deploy, uploaded attachments become ephemeral and the Redis host may go stale. |
| `min_instance_count` / `cpu_always_allocated` | `1` / `true` for production | High | With the cost-first defaults (`0` / `false`), the co-located Sidekiq worker only runs while an instance happens to be alive — account syncing, import processing, and notifications silently stop firing between requests and during scale-to-zero windows. |
| `memory_limit` | `4Gi` (default) | High | The combined Rails + Sidekiq process is memory-hungry under import/sync workloads; Maybe recommends at least 2Gi. |
| "Require invite code" (in Maybe, on by default on a new site) | Leave on | High | Without it, anyone with the URL can create an account. |
| `ingress_settings` | `all` | Medium | Setting to `internal` blocks access to the web UI for anyone outside the VPC. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |
| `enable_cloud_armor` | enable for production | Medium | The admin UI is publicly reachable without WAF protection. |

---

For the foundation behaviour referenced throughout — service identity,
scaling and concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP,
Binary Authorization, VPC-SC, backups, and image mirroring — see
**[App_CloudRun](App_CloudRun.md)**. Maybe-specific application configuration
shared with the GKE variant lives in the `MaybeFinance_Common` module — see
**[MaybeFinance_Common](MaybeFinance_Common.md)** for secrets, DB bootstrap,
entrypoint behavior, health probes, and storage.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Maybe Finance on Cloud Run](../labs/MaybeFinance_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Maybe Finance on GKE Autopilot](MaybeFinance_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [MaybeFinance Common — Shared Application Configuration](MaybeFinance_Common.md) — the configuration shared by both deployment targets.
