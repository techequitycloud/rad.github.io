---
title: "Infisical on GKE Autopilot"
description: "Configuration reference for deploying Infisical on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Infisical on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Infisical_GKE.png" alt="Infisical on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Infisical is an open-source, end-to-end encrypted secrets management platform:
teams and CI/CD pipelines store, inject, and rotate application secrets from a
single platform, using client SDKs, a CLI, or the web UI. This module deploys
Infisical on **GKE Autopilot** on top of the [App_GKE](App_GKE.md) foundation,
which provisions and manages the shared Google Cloud and Kubernetes
infrastructure.

This guide focuses on the cloud services Infisical uses and how to explore and
operate them from the Google Cloud Console and the command line. For the mechanics
that are common to every GKE application — Workload Identity, ingress, autoscaling,
CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and
the deployment lifecycle — refer to the [App_GKE foundation guide](App_GKE.md)
rather than repeating them here.

---

## What Infisical costs on RAD, and how that compares

**Infisical on RAD's GKE module costs about US$143 a month in your own project, plus a 175-credit (US$18) module fee once per deployment.** If you only need it for a limited period, see "Pause it for free" below to stop paying without losing your secrets. Infisical also ships as a Cloud Run module, which is the lower-cost option here (about US$84/month) — see the Cloud Run guide unless you already run GKE Autopilot for other apps.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 175 credits (US$17.50) | 157.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$142.62 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **138 credits a day**, about 4,140 a month (about US$414 at the top-up price; estimated from Google list prices, and including the cluster fee) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

10 credits cost US$1 on a one-off top-up, less on a plan. In a project RAD manages, the
database, file server and network are shared by every application in the project, so a second
application does not add a second database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 2x vCPU / 2 GiB | US$72.16 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| NFS/cache file server (small VM) | US$13.43 |
| Cloud NAT and networking | US$5.00 |
| Cloud Storage (add-ons, backups) | US$1.00 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **about US$142.62** |

### How it compares

- Infisical's own hosted offering, **Infisical Cloud**, starts at **$23/month** on the Pro plan ($20
  per machine/human identity a month, billed annually) and **$46/month** on Advanced — a price that
  scales with how many identities use it, not with the infrastructure behind it
  ([infisical.com/pricing](https://infisical.com/pricing), 8 October 2026).
- RAD's own-project running cost here (about $84/month) is a flat infrastructure cost regardless of
  team size, so it overtakes Infisical Cloud's entry plan quickly but stays fixed as more services and
  people start reading secrets from it — the opposite shape to a per-identity SaaS bill.
- A bare VPS (Hetzner CPX22 or DigitalOcean 2 vCPU/4 GB, about $24/month; a GCP Compute Engine
  e2-standard-2 about $49/month) is cheaper in cash, but you then run PostgreSQL, the NFS share,
  backups, security patches and Infisical's own upgrades yourself — exactly the kind of credential
  store where an unpatched database is the worst place to cut corners.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Infisical runs in a project RAD manages for you and you expect to come back to it — a break
between courses, a seasonal lull, or simply not knowing yet whether you'll need it next
month — this is the better option, and it costs almost nothing.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

Deleting a RAD-managed project unlinks its billing first, then asks Google to delete the
project outright: Google's own 30-day recoverable soft delete. Unlike deleting Infisical as a
single module, this does not tear down the Cloud Run/GKE service, Cloud SQL database, NFS file server and networking one by one — the whole project
simply stops, and nothing is charged while it waits, because billing is already unlinked.

Restoring, within 30 days and only by the project's owner, asks Google to undelete the
project and reattaches its billing account, then asks you to run Update on each deployment
to confirm everything came back. Because nothing was individually destroyed, that Update
finds the same resources already there — it is a check, not a rebuild, and an Update never
charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.

What this needs: you must own the project (not one RAD only manages billing for), you must
restore it yourself within 30 days — after that Google deletes it for good — and restoring is
admitted like creating a new project, so your purchased credit balance must still clear the
tier's floor (100 credits for the sandbox tier most use fits). Google says most services are
fully working again within 36 hours of a restore.

One real gap: nightly backups are written to a bucket inside the project, and that bucket keeps deleted objects for only 7 days (Cloud Storage soft delete, as the module sets it), so do not count on it once you
delete the project, even though the project itself is recoverable for 30 days. Infisical's own nightly export of secrets and configuration is kept in that bucket, so copy it out first if you want a restorable snapshot beyond the project's own 30 days.

### Pay only while you use it, the other way: delete and redeploy

In your own project, or once the 30-day window above has passed, the fallback is to delete
Infisical outright and redeploy it later.

- **What a redeploy costs:** the module fee again (builds are included) — the module fee shown above.
- **When it's worth it:** deleting saves money only once Infisical would otherwise sit unused
  for about 4 days or more in your own project (about 2 days or more in a RAD-managed one). The database and NFS file server are most of the running cost here, so deleting Infisical alone saves the whole bill above unless something else in the project shares them.
- **Keep data first.** Nightly backups are written to a bucket inside the deployment, and
  that bucket is deleted with it — copy the latest backup out (to Google Drive, or a bucket
  you keep) before deleting if you want to keep it.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a session for a class. Each participant gets
  the app in their own Google Cloud project for 15 minutes to 24 hours, within an allowance
  the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their
  own. Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs the app for a client from a
  ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low,
  billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the
  partner hands the project over and the deployments become the client's own.
- Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR,
  by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; RAD fees and the daily-credit estimate from [radmodules.dev/pricing](https://radmodules.dev/pricing); [Google Cloud: delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanism; [Infisical pricing](https://infisical.com/pricing) for the hosted Infisical Cloud comparison. Prices change; check each source before relying on a figure.

---

## 1. Overview

Infisical runs as a Node.js pod (a custom-built image wrapping the official
`infisical/infisical` image) as a stateless `Deployment`. The deployment wires
together a focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Custom-built Node.js pods, 2 vCPU / 2Gi by default, horizontally autoscaled |
| Database | Cloud SQL for PostgreSQL 15 | Required — Infisical does not support MySQL or other engines |
| Cache & rate-limiting | Redis (optional, on by default) | NFS-hosted Redis by default, or an authenticated external Redis via `redis_auth` |
| Secrets | Secret Manager | Auto-generated `ENCRYPTION_KEY`, `AUTH_SECRET`, `ADMIN_PASSWORD`; database password |
| Ingress | Cloud Load Balancing | External `LoadBalancer` Service by default, with a reserved static IP |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** `database_type` defaults to `POSTGRES_15` and is
  the only value Infisical supports.
- **The container image is custom-built, not the upstream image.** `Infisical_Common`
  builds `FROM infisical/infisical:${INFISICAL_VERSION}` with a wrapper `entrypoint.sh`
  that assembles the database connection string at container start.
  `application_version = "latest"` maps to a pinned known-good release
  (`v0.162.10`) as the build arg.
- **Redis defaults on, and its wiring is mutually exclusive by construction.** When
  `redis_auth` is empty (the default), the Foundation's own NFS-hosted Redis
  plain-env injection supplies `REDIS_HOST`/`REDIS_PORT`. When `redis_auth` is set,
  `Infisical_Common` instead creates and injects its own `REDIS_URL` secret.
- **An empty `site_url` means the site's own address.** The module passes the
  placeholder `$(GKE_SERVICE_URL)`, and the platform puts the address of the site
  in its place. Set `site_url` only to use another address. See [§3](#3-infisical-application-behaviour).
- **The health probes target HTTP `/api/status`,** unlike the Cloud Run variant's
  TCP-only startup probe. Allow a generous `initial_delay_seconds`/
  `failure_threshold` on first boot — that endpoint only returns 2xx once the
  database (and Redis, if enabled) connections are healthy.
- **No object storage is mounted.** A generic `data` GCS bucket is provisioned via
  the Foundation's `storage_buckets` variable, but `gcs_volumes` is empty by
  default — Infisical keeps all persistent state in PostgreSQL.
- **`postgres_extensions` is vestigial for this app.** The variable defaults to
  `["vector", "uuid-ossp"]` (a leftover from the module's origin template) but is
  never forwarded to `App_GKE` — `Infisical_Common` hardcodes
  `enable_postgres_extensions = false`. Infisical does not use pgvector.
- **The admin account is bootstrapped headlessly, not via the web UI.** An
  `admin-bootstrap` init job runs the `infisical` CLI's `bootstrap` command against
  the running server. On GKE it starts beside the server and waits for it, and the
  deployment waits for its result — see [§3](#3-infisical-application-behaviour).

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the Infisical workload

Infisical pods are scheduled on Autopilot, which bills for the CPU/memory the
pods actually request. Horizontal Pod Autoscaling sizes the deployment between the
minimum and maximum replica counts.

- **Console:** Kubernetes Engine → Workloads → select the Infisical workload for
  pods, revisions, and events. Kubernetes Engine → Services & Ingress shows the
  external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type are
managed.

### B. Cloud SQL for PostgreSQL 15

Infisical stores all application data (secrets, projects, organizations, users,
audit logs) in a managed Cloud SQL for PostgreSQL 15 instance. Pods reach it
privately through the **Cloud SQL Auth Proxy** sidecar over loopback
(`enable_cloudsql_volume = true` by default). On first deploy, the `db-init`
initialization job creates the application database and role.

- **Console:** SQL → select the instance for connections, backups, flags, metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database, user, and password secret are in the
[Outputs](#5-outputs). See [App_GKE](App_GKE.md) for the connection model,
automated backups, and password rotation.

### C. Redis (cache & rate-limiting)

Redis is **enabled by default** (`enable_redis = true`). When `redis_host` is left
empty, the NFS server VM's IP is used as the default Redis host. When `redis_auth`
is set, `Infisical_Common` provisions its own `REDIS_URL` Secret Manager secret
instead of relying on the Foundation's plain-env injection.

- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  # Confirm which Redis path is active in the running pod:
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -i redis
  ```

### D. Secret Manager

Three cryptographic secrets are generated automatically and stored in Secret
Manager: `ENCRYPTION_KEY` (encrypts every secret Infisical stores),
`AUTH_SECRET` (signs JWT session tokens), and `ADMIN_PASSWORD` (the first
administrator's password; the start script uses it and removes it before Infisical starts). A
`REDIS_URL` secret is created conditionally. The database password is managed
separately by the foundation.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~infisical"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### E. Networking & ingress

By default the workload is exposed through an external Cloud Load Balancing IP
(`service_type = LoadBalancer`, `reserve_static_ip = true`), so the address
survives redeploys. A custom domain with a Google-managed certificate can be
enabled.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and static IP details.

### F. Cloud Logging & Monitoring

Pod stdout/stderr flow to Cloud Logging; GKE and Cloud SQL metrics flow to Cloud
Monitoring. Optional uptime checks and alert policies are available.

- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Infisical Application Behaviour

- **First-deploy database setup.** The `db-init` initialization job runs
  `postgres:15-alpine`, connects through the Cloud SQL Auth Proxy, and idempotently
  creates the application role and database. `execute_on_apply = true`, so this
  runs on every apply and is safe to re-run.
- **The database connection string is assembled at container start.** Infisical
  accepts a single `DB_CONNECTION_URI`; `entrypoint.sh` URL-encodes `DB_PASSWORD`
  and builds the URI from the discrete `DB_HOST`/`DB_PORT`/`DB_USER`/`DB_PASSWORD`/
  `DB_NAME` values the Foundation injects, branching `sslmode` on `DB_HOST`'s shape
  (the GKE Cloud SQL Auth Proxy sidecar's `127.0.0.1` loopback → `disable`).
- **The admin account is bootstrapped headlessly, and retries until the server is
  reachable.** The `admin-bootstrap` init job (image `infisical/cli:latest`,
  depends on `db-init`) runs `infisical bootstrap --ignore-if-bootstrapped`
  against the server's address inside the cluster, so `site_url` need not answer yet.
  The server also creates the administrator itself while it starts, so the job often
  finds the work done. The job ends well only when the server says that it has an
  administrator, and the deployment waits for that result after the site is up. If it
  fails, the deployment ends with an error and shows the job's last lines; an update
  without changes repeats the job. If the message says that an earlier try has left the
  user without its organization, set another `admin_email` and deploy again: Infisical
  does not finish a half-made administrator. To check it yourself:
  ```bash
  curl -s "<site>/api/v1/admin/config" | grep -o '"initialized":[a-z]*'   # must be true
  ```
  If it is `false`, anybody who opens the site can sign up as its administrator. Look
  for `[admin-bootstrap]` in the site's log.
- **The admin password lives only in Secret Manager.** Retrieve the bootstrapped
  credential with:
  ```bash
  gcloud secrets versions access latest --secret=<prefix>-infisical-admin-password --project "$PROJECT"
  ```
- **Health endpoint.** `/api/status` returns HTTP 200 with a JSON body once
  Infisical, its database connection, and (if enabled) Redis are all healthy. The
  startup and liveness probes target this path directly on GKE (unlike the Cloud
  Run variant's TCP-only probe) — allow the default generous delay/threshold on
  first boot while migrations run.
- **Redis is optional but on by default.** Set `enable_redis = false` only if no
  caching/rate-limiting backend is desired.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Infisical are listed; every other input is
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
| `resource_labels` | `{}` | Labels applied to all resources. |

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `infisical` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `Infisical` | Human-readable name shown in the Console. |
| `application_version` | `latest` | Image version tag. `"latest"` maps to a pinned build arg (`v0.162.10`). |
| `site_url` | `""` | Public URL for `SITE_URL`. Empty means the address the platform gives the site. See [§3](#3-infisical-application-behaviour). |
| `admin_email` | `admin@example.com` | Email for the bootstrapped first super-admin account. Must be a complete address (`name@example.com`). |
| `admin_organization` | `Default Organization` | Organization name created for the bootstrapped account. Must not be empty, at most 255 characters. |
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |

> A site that was first installed before release 13.8 keeps the administrator it was made with. Unless you had
> entered another address, that is `admin@techequity.cloud`.

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `cpu_limit` | `2000m` | CPU per pod. |
| `memory_limit` | `2Gi` | Memory per pod. |
| `container_port` | `8080` | Port Infisical listens on. |
| `min_instance_count` | `0` | Minimum replicas (HPA `minReplicas`). |
| `max_instance_count` | `3` | Maximum replicas (HPA `maxReplicas`). |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar. |
| `enable_image_mirroring` | `true` | Mirror the built image into Artifact Registry. Not shown in the form: this setting has no effect; the module decides whether the image is copied. |

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. Core Infisical vars are set automatically. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. |
| `smtp_host` / `smtp_port` / `smtp_user` / `smtp_password` / `smtp_secure_enabled` / `mail_from` | various | **Declared but not forwarded to `Infisical_Common` — inert, no effect on the deployment.** |

### Group 6 — GKE Backend Configuration

| Variable | Default | Description |
|---|---|---|
| `gke_cluster_name` | `""` | Leave empty for auto-discovery. |
| `namespace_name` | `""` | Leave empty to auto-generate. |
| `workload_type` | `Deployment` | Fixed to `Deployment` at the `main.tf` Foundation call site — Infisical keeps no state that survives a pod restart. |
| `service_type` | `LoadBalancer` | External access by default. |
| `session_affinity` | `ClientIP` | Foundation default; Infisical's own auth is JWT-based, so this is not a hard requirement. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/api/status` | Forwarded to `Infisical_Common`. Returns 200 once DB (and Redis, if enabled) connections are healthy. |
| `liveness_probe` | HTTP `/api/status`, 60s initial delay | Forwarded to `Infisical_Common`. |
| `uptime_check_config` | `{ enabled=false, path="/" }` | Optional Cloud Monitoring uptime check — consider pointing `path` at `/api/status`. |

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `true` | Only relevant here as the default source of the Redis host IP when `redis_host` is empty. |

### Group 14 — Cloud Storage

| Variable | Default | Description |
|---|---|---|
| `storage_buckets` | `[{ name_suffix = "data" }]` | Foundation-level default bucket — **provisioned but never mounted**. |
| `gcs_volumes` | `[]` | Empty by default and unused by Infisical. |

### Group 15 — Redis Cache

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `true` | Enable Redis for caching and rate-limiting. |
| `redis_host` | `""` | Leave blank to default to the NFS server IP. |
| `redis_port` | `6379` | Redis port. |
| `redis_auth` | `""` (sensitive) | When set, switches Infisical to `Infisical_Common`'s own `REDIS_URL` secret. |
| `cubejs_api_url` / `hub_api_url` | localhost URLs | **Declared but not forwarded to `Infisical_Common` — inert, no effect.** |

### Group 16 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixed — Infisical requires PostgreSQL. |
| `db_name` | `infisical` | PostgreSQL database name. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `infisical` | Application database user. Password auto-generated in Secret Manager. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `postgres_extensions` / `enable_postgres_extensions` | `["vector","uuid-ossp"]` / `true` | **Vestigial — not forwarded to `App_GKE`.** `Infisical_Common` hardcodes `enable_postgres_extensions = false`. Infisical does not use pgvector. |

### Group 19 — Custom Domain, Static IP & Networking

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provision a Gateway for custom hostnames + SSL. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys — important since `site_url` must reference a durable address for OAuth/email links. |

All remaining groups (Backup & Maintenance, CI/CD, Custom SQL, IAP, Cloud Armor,
StatefulSet, Reliability Policies, VPC Service Controls) behave exactly as
documented in [App_GKE](App_GKE.md).

**Keys after a restore.** Part of what this application keeps is stored under a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `ENCRYPTION_KEY`: every secret stored in Infisical. It is not in a backup. Each backup notes a fingerprint of it, and a restore into a site with another key stops before it changes anything and says how to go on. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { ENCRYPTION_KEY = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_GKE guide, "Keys after a restore".

---

## 5. Outputs

These values are returned on a successful deployment and are the quickest way to
locate and explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Kubernetes Service name. |
| `namespace` | Namespace the workload runs in. |
| `service_cluster_ip` / `service_external_ip` | In-cluster ClusterIP / external LoadBalancer IP. |
| `service_url` | URL to reach Infisical. |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` / `database_user` | Application database name / user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint (`127.0.0.1` via the Auth Proxy) / port. |
| `storage_buckets` | Created Cloud Storage buckets (the unused `data` bucket). |
| `network_name` | VPC network name. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` | Whether monitoring is configured. |
| `initialization_jobs` | Names of the `db-init` and `admin-bootstrap` jobs. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `artifact_registry_repository` | CI/CD status and registry. |
| `kubernetes_ready` | Whether the cluster/workload is ready. |
| `vpc_sc_enabled` / `audit_logging_enabled` | Security posture. |
| `admin_password_secret` | Secret Manager secret with the generated first password of the administrator (sign in with admin_email, default admin@example.com). |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_GKE](App_GKE.md) foundation engine, which validates values and combinations at plan time. Invalid configuration fails the **plan** with a clear, named error before any resource is created.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `ENCRYPTION_KEY` (auto-generated) | Never rotate after first boot | Critical | Rotating it makes every previously stored secret permanently undecryptable. |
| `AUTH_SECRET` (auto-generated) | Only rotate in a maintenance window | Critical | Rotating it invalidates all active user sessions. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `enable_redis` | Forward `var.enable_redis` unconditionally to `App_GKE` | Critical | Hardcoding it to `false` at the Foundation call leaves `REDIS_URL` completely unset in the common no-auth case — Infisical crashes at boot. |
| `database_type` | `POSTGRES_15` | Critical | MySQL is not supported; any non-Postgres value breaks the connection entirely. |
| `site_url` | Empty, or the custom domain | Medium | Empty means the address the platform gives the site. A wrong address breaks the links in invitations and emails. The administrator does not depend on it. |
| `enable_cloudsql_volume` | `true` | High | The Auth Proxy sidecar is required for PostgreSQL connectivity on GKE. |
| `postgres_extensions` / `enable_postgres_extensions` | N/A | Low | Declared but not forwarded to `App_GKE` — setting them has no effect; Infisical does not need pgvector. |
| `smtp_host` / `smtp_user` / `smtp_password` / `mail_from` / `cubejs_api_url` / `hub_api_url` | N/A | Low | Declared for convention-mirroring parity but never forwarded to `Infisical_Common` — setting them has no effect. |
| `reserve_static_ip` | `true` (default) | Medium | Without a stable IP, `service_url`/`site_url` can reference a stale address across redeploys. |
| `memory_limit` | `2Gi` (default) or higher | Medium | Lower values risk OOM under concurrent secret-fetch load. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_GKE](App_GKE.md)**. Infisical-specific application configuration shared
with the Cloud Run variant is described in
**[Infisical_Common](Infisical_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Infisical on GKE Autopilot](../labs/Infisical_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Infisical on Google Cloud Run](Infisical_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [Infisical Common — Shared Application Configuration](Infisical_Common.md) — the configuration shared by both deployment targets.
