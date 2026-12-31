---
title: "Jellystat on GKE Autopilot"
description: "Configuration reference for deploying Jellystat on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

<!-- translated-from: docs/modules/Jellystat_GKE.md @ 2ea88681 sha256:805cc09a8e25 -->

# Jellystat on GKE Autopilot {#jellystat-on-gke-autopilot}

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Jellystat_GKE.png" alt="Jellystat on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

[Jellystat](https://github.com/CyferShepard/Jellystat) is an open-source
statistics and analytics dashboard for [Jellyfin](https://jellyfin.org/) media
servers, tracking playback history, active sessions, user activity, library
growth, and viewing trends. This module deploys Jellystat on **GKE Autopilot**
on top of the [App_GKE](App_GKE.md) foundation, which provisions and manages
the shared Google Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services Jellystat uses and how to explore and
operate them from the Google Cloud Console and the command line. For the
mechanics common to every GKE application — Workload Identity, ingress,
autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service
Controls, backups, and the deployment lifecycle — refer to the
[App_GKE foundation guide](App_GKE.md) rather than repeating them here.

---

## What Jellystat costs on RAD, and how that compares {#what-jellystat-costs-on-rad-and-how-that-compares}

**Jellystat on RAD's GKE module costs about US$93 a month in your own project, plus a 40-credit (US$4) module fee once per deployment.** If you only need it while actively tuning your media server, see "Pause it for free" below to stop paying without losing that history. Jellystat also ships as a Cloud Run module, which is the lower-cost option here (about US$68/month) — see the Cloud Run guide unless you already run GKE Autopilot for other apps.

### What you pay on RAD {#what-you-pay-on-rad}

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 40 credits (US$4.00) | 36 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$93.10 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **121 credits a day**, about 3,630 a month (about US$363 at the top-up price; estimated from Google list prices, and including the cluster fee) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

**Why the two columns differ.** The RAD-managed figure includes the GKE cluster's management fee (about US$73 a month) and the project's shared foundation. In your own project, Google's free tier covers the management fee of one cluster per billing account, which the own-project figure assumes. It is estimated from Google's list prices, because there is not yet enough RAD-managed GKE history to measure it, so the deploy confirmation does not quote it. A second GKE application in the same RAD-managed project shares the cluster and adds only its own pods.

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, less on a plan. In a project RAD manages, the
database, file server and network are shared by every application in the project, so a second
application does not add a second database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 1x vCPU / 1 GiB | US$36.08 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| Cloud NAT and networking | US$5.00 |
| Cloud Storage (add-ons, backups) | US$1.00 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **about US$93.10** |

### How it compares {#how-it-compares}

- Jellystat is a companion analytics dashboard for a Jellyfin server you already run, not a product
  with its own hosted plan, so there is nothing to compare it against directly.
- Its own footprint is light (1 vCPU, 0,5–1 GiB), so a Hetzner CPX22 or DigitalOcean 2 vCPU/4 GB
  droplet (about $24/month) is more than enough on its own — most of this module's cost is actually
  the PostgreSQL database it needs to retain playback history, which a bare VPS would also need you to
  run and back up yourself.
- Because Jellystat is usually deployed alongside Jellyfin in the same project, the database here may
  be the one genuinely new cost of adding it — worth checking whether your Jellyfin deployment already
  has a database you could point this at instead of provisioning a second one.

### Pause it for free: delete a RAD-managed project, restore it when you need it {#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it}

If Jellystat runs in a project RAD manages for you and you expect to come back to it — a break
between courses, a seasonal lull, or simply not knowing yet whether you'll need it next
month — this is the better option, and it costs almost nothing.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

Deleting a RAD-managed project unlinks its billing first, then asks Google to delete the
project outright: Google's own 30-day recoverable soft delete. Unlike deleting Jellystat as a
single module, this does not tear down the Cloud Run/GKE service, Cloud SQL database and networking one by one — the whole project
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
delete the project, even though the project itself is recoverable for 30 days. Jellystat's own nightly export of its database is kept in that bucket; for a default install this is the only copy of your viewing-history data worth keeping.

### Pay only while you use it, the other way: delete and redeploy {#pay-only-while-you-use-it-the-other-way-delete-and-redeploy}

In your own project, or once the 30-day window above has passed, the fallback is to delete
Jellystat outright and redeploy it later.

- **What a redeploy costs:** the module fee again (builds are included) — the module fee shown above.
- **When it's worth it:** deleting saves money only once Jellystat would otherwise sit unused
  for about 2 days or more in your own project (under a day in a RAD-managed one). The PostgreSQL database and the GKE cluster management fee are most of the running cost here, so deleting Jellystat alone saves only its own share if the database or cluster is shared with other apps.
- **Keep data first.** Nightly backups are written to a bucket inside the deployment, and
  that bucket is deleted with it — copy the latest backup out (to Google Drive, or a bucket
  you keep) before deleting if you want to keep it.

### Lab sessions and Managed Environments {#lab-sessions-and-managed-environments}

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

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; RAD fees and the daily-credit estimate from [radmodules.dev/pricing](https://radmodules.dev/pricing); [Google Cloud: delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanism. Prices change; check each source before relying on a figure.

---

## 1. Overview {#1-overview}

Jellystat runs as a single Node.js/Express Deployment (with a bundled React
frontend), fronted by a Kubernetes Service. The deployment wires together a
focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Node.js pod, 1 vCPU / 1 GiB by default, horizontally autoscaled |
| Database | Cloud SQL for PostgreSQL 15 | Required — non-standard `POSTGRES_*` env var names |
| Object storage | Cloud Storage | A small optional `backups` bucket for database export archives |
| Secrets | Secret Manager | Auto-generated `JWT_SECRET` and setup password; database password |
| Ingress | Cloud Load Balancing | External LoadBalancer by default, optional custom domain |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** The database engine is fixed by the shared
  application layer.
- **Non-standard database env var names.** Jellystat reads `POSTGRES_IP`,
  `POSTGRES_PORT`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, and
  `POSTGRES_DATABASE` — not the platform's generic `DB_*` names, and
  specifically not `POSTGRES_DB`. Both sets are injected side by side.
  On GKE, the standard names resolve through the cloud-sql-proxy sidecar's
  `127.0.0.1` loopback (`enable_cloudsql_volume = true`).
- **`container_port = 3000` is fixed.** Jellystat's server hardcodes this
  port; it is not configurable via environment variable.
- **`service_type = "LoadBalancer"` by default.** Jellystat is a browser-facing
  dashboard.
- **`reserve_static_ip = false` by default.** Jellystat has no self-referencing
  URL baked into its own boot-time config, so a reserved IP is unnecessary —
  this also conserves the project's limited static-IP quota.
- **`JWT_SECRET` is generated automatically** and stored in Secret Manager.
- **A password protects the setup page.** Until Jellystat has an account and a
  connected media server, the browser asks for the user name `setup` and a
  generated password (output `setup_password_secret`). A site that is already
  set up does not ask.
- **No Redis support.** Jellystat has no native Redis integration.
- **No environment variable pairs Jellystat with a Jellyfin server.** The
  Jellyfin connection (server URL + API key) is entered entirely through
  Jellystat's own web UI after first boot — see §3 below.

---

## 2. Google Cloud Services & How to Explore Them {#2-google-cloud-services--how-to-explore-them}

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the Jellystat workload {#a-gke-autopilot--the-jellystat-workload}

Jellystat's pod is scheduled on Autopilot, which bills for the CPU/memory the
pod actually requests.

- **Console:** Kubernetes Engine → Workloads → select the Jellystat workload
  for pods, revisions, and events. Kubernetes Engine → Services & Ingress
  shows the external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  ```

See [App_GKE](App_GKE.md) for Autopilot scaling and the workload lifecycle.

### B. Cloud SQL for PostgreSQL 15 {#b-cloud-sql-for-postgresql-15}

Jellystat stores all playback/analytics data in a managed Cloud SQL for
PostgreSQL 15 instance, reached via the cloud-sql-proxy sidecar on
`127.0.0.1`. On first deploy an initialization Job creates the application
database and user; Jellystat then applies its own schema migrations on
startup.

- **Console:** SQL → select the instance for connections, backups, flags,
  metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

### C. Cloud Storage {#c-cloud-storage}

An optional, small **Cloud Storage** bucket (`backups`) is provisioned for
Jellystat's own database export/backup archive feature.

- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  ```

### D. Secret Manager {#d-secret-manager}

Two secrets are generated automatically: `JWT_SECRET`, used to sign Jellystat
session/auth tokens, and the setup password (output `setup_password_secret`).
The database password is managed separately by the foundation.

- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

### E. Networking & ingress {#e-networking--ingress}

The Kubernetes Service defaults to `LoadBalancer`, giving Jellystat an
external IP directly. A custom domain via Gateway HTTPRoute, Cloud Armor, and
Cloud CDN can be layered on.

- **CLI:**
  ```bash
  kubectl get svc -n "$NAMESPACE" -o wide
  ```

### F. Cloud Logging & Monitoring {#f-cloud-logging--monitoring}

Container logs flow to Cloud Logging; GKE and Cloud SQL metrics flow to Cloud
Monitoring, with optional uptime checks and alert policies.

- **CLI:**
  ```bash
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100 -f
  ```

---

## 3. Jellystat Application Behaviour {#3-jellystat-application-behaviour}

- **First-deploy database setup.** An initialization Job runs `db-init.sh`
  using `postgres:15-alpine`, creating the application role and database. The
  job is safe to re-run.
- **Database migrations on start.** Jellystat applies its own schema
  migrations automatically on every startup.
- **`JWT_SECRET` is generated once and stored in Secret Manager.** Rotating it
  invalidates all active sessions but causes no data loss.
- **Health path.** Startup, liveness, and uptime probes target
  `GET /auth/isConfigured` — a public, unauthenticated endpoint.
- **Manual Jellyfin pairing is required after first boot — this cannot be
  automated by Terraform.** Jellystat has no environment variable for the
  companion Jellyfin server's URL or API key; the pairing is entirely
  UI-driven:
  1. Open the deployed Jellystat URL (the Service's external IP, or your
     custom domain). The browser asks for a user name and a password: enter
     `setup` and the password from the secret named by the output
     `setup_password_secret`. Then create the first admin account.
  2. In your Jellyfin server's own Dashboard → API Keys, generate a new API
     key for Jellystat.
  3. In Jellystat's settings, enter your Jellyfin server's URL and paste in
     that API key. From now on the setup password is no longer asked, and
     Jellystat's own sign-in protects the site.
  If you don't already have a Jellyfin server deployed, deploy one first with
  the sibling **Jellyfin_GKE** module (or **Jellyfin_CloudRun**).
- **Inspect job execution:**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<service-name>-db-init
  ```

---

## 4. Configuration Variables {#4-configuration-variables}

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Jellystat are listed; every other input is
inherited from [App_GKE](App_GKE.md) with its standard behaviour.

### Group 3 — Application Identity {#group-3--application-identity}

| Variable | Default | Description |
|---|---|---|
| `application_name` | `jellystat` | Base name for resources. Do not change after first deploy. |
| `application_version` | `latest` | Container image version tag. |

### Group 4 — Runtime & Scaling {#group-4--runtime--scaling}

| Variable | Default | Description |
|---|---|---|
| `container_image_source` | `prebuilt` | Deploys the official `cyfershepard/jellystat` image directly. |
| `container_port` | `3000` | Fixed — matches Jellystat's hardcoded internal port. |
| `cpu_limit` / `memory_limit` | `1000m` / `1Gi` | Container resources. |
| `min_instance_count` / `max_instance_count` | `0` / `1` | Replica autoscaling bounds. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar (loopback connection). |

### Group 6 — Networking & Kubernetes Service {#group-6--networking--kubernetes-service}

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | Jellystat has a UI — externally reachable by default. |
| `service_port` | `80` | Kubernetes Service port clients connect to. |

### Group 13 — Filesystem (NFS) {#group-13--filesystem-nfs}

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | Off — Jellystat has no shared-file storage need. |

### Group 14 — Cloud Storage {#group-14--cloud-storage}

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Creates the small `backups` bucket. |

### Group 16 — Database Backend {#group-16--database-backend}

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES` (resolved to `POSTGRES_15` by `Jellystat_Common`) | Fixed engine. |
| `application_database_name` | `jellystat_db` | Injected as both `DB_NAME` and `POSTGRES_DATABASE`. Immutable after first deploy. |
| `application_database_user` | `jellystat_user` | Injected as both `DB_USER` and `POSTGRES_USER`. |

### Group 15 — Redis (not consumed) {#group-15--redis-not-consumed}

| Variable | Default | Description |
|---|---|---|
| `enable_redis` / `redis_host` / `redis_port` / `redis_auth` | off / empty | **Not consumed.** Jellystat has no native Redis integration. |

### Group 19 — Custom Domain & Static IP {#group-19--custom-domain--static-ip}

| Variable | Default | Description |
|---|---|---|
| `reserve_static_ip` | `false` | Jellystat has no self-referencing URL — conserves the project's static-IP quota. |

All other inputs are inherited from [App_GKE.md](App_GKE.md) with standard
behaviour.

---

## 5. Outputs {#5-outputs}

| Output | Description |
|---|---|
| `service_name` | Kubernetes Service name. |
| `namespace` | Kubernetes namespace. |
| `service_cluster_ip` | ClusterIP of the Kubernetes Service. |
| `service_external_ip` | External LoadBalancer IP. |
| `service_url` | Service URL. |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` / `database_user` | Application database name / user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` | Database host (`127.0.0.1` via the Cloud SQL Auth Proxy sidecar). |
| `storage_buckets` | Created storage buckets (`backups`). |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `initialization_jobs` | Names of the setup jobs (`db-init`). |
| `kubernetes_ready` | Whether the Kubernetes provider connection succeeded. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `setup_password_secret` | Secret Manager secret with the setup password. The browser asks for it (user name `setup`) until Jellystat is set up. |

---

## 6. Configuration Pitfalls & Sensible Defaults {#6-configuration-pitfalls--sensible-defaults}

> Risk: **Critique** (data loss / outage / security) — **Élevé** (service
> degraded) — **Moyen** (cost or partial degradation) — **Faible** (minor).

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `application_database_name` / `application_database_user` | Set once | Critique | Immutable after first deploy; renaming recreates the DB/user and destroys all data. |
| `JWT_SECRET` (auto-generated) | Only rotate deliberately | Moyen | Rotating it invalidates all active sessions but causes no data loss. |
| `container_port` | `3000` (informational) | Faible | Jellystat's server hardcodes port 3000 regardless of this variable's value. |
| Jellyfin URL/API key pairing | Manual, post-deploy | Élevé | There is no environment variable for this — skipping the manual UI step leaves Jellystat showing no data even though the deployment is healthy. |
| `NODE_OPTIONS` in `environment_variables` | Leave unset, or add your own options | Faible | The module adds its setup password check through `NODE_OPTIONS`; your options are kept and added to it. |
| `service_type` | `LoadBalancer` | Moyen | Overriding to `ClusterIP` makes the browser UI unreachable without a separate ingress path. |
| `startup_probe_config`/`health_check_config` path | `/auth/isConfigured` | Élevé | Pointing probes at an authenticated endpoint causes 401/403 and the pod never becomes Ready. |
| `enable_redis` | leave `false` | Faible | Jellystat has no Redis integration; setting `true` has no effect. |

---

For the foundation behaviour referenced throughout — Workload Identity,
ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC,
backups, and image mirroring — see **[App_GKE](App_GKE.md)**.
Jellystat-specific application configuration shared with the Cloud Run variant
is described in **[Jellystat_Common](Jellystat_Common.md)**.

## Related guides {#related-guides}

- [Hands-on lab: Jellystat on GKE Autopilot](../labs/Jellystat_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Jellystat on Google Cloud Run](Jellystat_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [Jellystat Common — Shared Application Configuration](Jellystat_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [Jellyfin on GKE Autopilot](Jellyfin_GKE.md), [Prowlarr on GKE Autopilot](Prowlarr_GKE.md), [Seerr on GKE Autopilot](Seerr_GKE.md), [Homepage on GKE Autopilot](Homepage_GKE.md) in the **Media Server** solution.
