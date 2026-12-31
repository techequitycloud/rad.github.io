---
title: "Metabase on GKE Autopilot"
description: "Configuration reference for deploying Metabase on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Metabase on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Metabase_GKE.png" alt="Metabase on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Metabase is an open-source business intelligence and analytics platform that lets
non-technical users query, visualise, and share data without writing SQL. This
module deploys Metabase on **GKE Autopilot** on top of the
[App_GKE](App_GKE.md) foundation, which provisions and manages the shared Google
Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services Metabase uses and how to explore and
operate them from the Google Cloud Console and the command line. For the mechanics
that are common to every GKE application — Workload Identity, ingress,
autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service Controls,
backups, and the deployment lifecycle — refer to the
[App_GKE foundation guide](App_GKE.md) rather than repeating them here.

---

## What Metabase costs on RAD, and how that compares

**Running Metabase in your own GCP project costs about $136.37/month in Google Cloud charges; RAD's module fee is a one-time 175 credits (or 157.5 credits in a RAD-managed project), covering setup and support -- not the ongoing cloud bill, which Google bills you directly in your own project or RAD meters hourly in credits in a RAD-managed one.**
If a lower running cost matters more than the deployment target, see the Cloud Run guide for the lower-cost option; otherwise, if you deploy into a RAD-managed project you can pause the whole thing for free when you are not using it -- see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below.

### What you pay on RAD

| | Your own project | RAD-managed project |
|---|---|---|
| Module fee | 175 credits, once | 157.5 credits, once (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | ~$136.37/month, billed to your own billing account at Google's list price | ~135 credits/day, metered hourly by RAD at list price plus margin |

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| GKE Autopilot pod, 2x vCPU / 4 GiB | $79.35 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | $51.02 |
| Cloud NAT and networking | $5.00 |
| Cloud Storage (add-ons, backups) | $1.00 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~$73 |
| **Total** | **$136.37** |

### How it compares

- Metabase's own official managed cloud (Metabase Cloud) starts at **$90/month** (Starter, billed monthly; $100/month list) (source: https://www.metabase.com/pricing), run by the project itself with no infrastructure to operate -- the comparison that matters here is less the sticker price and more whether you want the vendor's own cloud or your own GCP project with RAD managing it.
- Running it yourself on a bare VPS is still the cheapest cash option -- Hetzner CPX22 (2 vCPU/4GB) runs about **$24/month**, a DigitalOcean 2 vCPU/4GB Droplet is also **$24/month**, and a GCP Compute Engine e2-standard-2 (2 vCPU/8GB) is about **$49/month** -- plus the admin's own time for backups, security patches and upgrades, which RAD's managed Cloud SQL, Secret Manager and monitoring cover for you -- but RAD's price is never meant to beat a VPS, only to replace the admin time a VPS still needs.
- Either way, this is a team BI/analytics tool queried occasionally rather than continuously, so the running cost above is what actually drives the bill, not the module fee -- and that running cost is the one you can pause (see below).

### Pause it for free: delete a RAD-managed project, restore it when you need it

**This is the headline for a RAD-managed project.** Deleting a RAD-managed project first unlinks
its billing, then asks Google to delete the project outright -- Google's own 30-day recoverable
soft delete. Unlike deleting one module, this does not tear down Cloud SQL, any VM or the
compute resource one by one: the whole project simply stops, and nothing is charged while it
waits, because billing is already unlinked.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

Restoring, within 30 days and only by the project's owner, asks Google to undelete the project
and reattaches its billing account, then asks you to run Update on each deployment to confirm
everything came back. Because nothing was individually destroyed, that Update finds the same
resources already there -- it is a check, not a rebuild, and an Update never charges the module
fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.

What this needs: you must own the project (not one RAD only manages billing for), you must
restore it yourself within 30 days -- after that Google deletes it for good -- and restoring is
admitted like creating a new project, so your purchased credit balance must still clear the
tier's floor (100 credits for the sandbox tier most study/demo use fits). Google says most
services are fully working again within 36 hours of a restore.

**One real gap:** nightly backups are written to a bucket inside the project, and that bucket keeps
deleted objects for only 7 days (Cloud Storage soft delete, as the module sets it), so do not count
on it once you delete the project -- even though the project itself is recoverable for 30 days. If
you have customised the app and want to keep that work, copy a backup out (to Google Drive, or a
bucket outside the project) before deleting. For a default install with nothing irreplaceable in it,
this does not matter.

### Pay only while you use it, the other way: delete and redeploy

In your own project (or once you are past the 30-day restore window above), the alternative is
to delete Metabase outright and redeploy it later. A redeploy costs the module fee again (builds are included) -- 175 credits.

Deleting saves money only once Metabase would otherwise sit unused long enough to clear that
redeploy cost against its own daily running cost -- against the own-project total above, that
works out to about 4 days or more. Most of the running cost here is usually the database; it stops only when nothing else in the project uses it, so deleting this app while something else shares the project saves only this app's own compute part.

**Keep data first:** nightly backups go to a bucket inside the deployment and are deleted with
it, so copy the latest backup out before deleting if you want to keep it.

### Lab sessions and Managed Environments

- **Lab sessions, for training:** a trainer runs a session for a class. Each participant gets the
  app in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the
  trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own.
  Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies:** a partner runs the app for a client from a
  ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low,
  billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the
  partner hands the project over and the deployments become the client's own.
- Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR,
  by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; radmodules.dev/pricing for RAD's own fees and daily-credit estimates; https://cloud.google.com/resource-manager/docs/delete-restore-projects for the pause/restore mechanics; https://www.metabase.com/pricing for the named competitor's price.

## 1. Overview

Metabase runs as a Java/JVM (Jetty) web workload. The deployment wires together a
focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | JVM pods, 2 vCPU / 4 GiB by default, horizontally autoscaled |
| Database | Cloud SQL for PostgreSQL 15 | Required — Metabase stores all application state (questions, dashboards, users) in PostgreSQL |
| Secrets | Secret Manager | Auto-generated database password and first administrator password |
| Ingress | Cloud Load Balancing | External LoadBalancer with a zero-config `<ip>.nip.io` HTTPS hostname by default (`enable_custom_domain = true`); set `application_domains` for a real custom domain |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is the only supported engine.** All application state —
  questions, dashboards, collections, users — lives in this database.
- **No Redis is required.** Metabase does not use Redis for caching;
  `enable_redis` defaults to `false`.
- **Session affinity is `ClientIP`.** Sticky routing keeps a browser session
  on one pod, avoiding session loss during HPA scale-out.
- **JVM startup takes 60–120 seconds.** The startup probe targets `/api/health`
  with a 60-second initial delay and 18 retries, giving ~240 seconds total
  tolerance. `min_instance_count = 1` keeps at least one pod warm.
- **`MB_JETTY_PORT = "3000"` and `JAVA_TIMEZONE = "UTC"` are injected
  automatically** — do not override them.
- **No GCS storage bucket is created by default.** Metabase stores everything in
  PostgreSQL. Add a bucket via `storage_buckets` only if needed.
- **Generated administrator password.** The `create-admin` setup job creates the account
  before the site is created or updated. The `admin_password_secret` output names the Secret
  Manager secret that holds the password of `admin@example.com`.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the Metabase workload

Metabase pods are scheduled on Autopilot, which bills for the CPU/memory the pods
actually request. Horizontal Pod Autoscaling sizes the deployment between the
minimum and maximum replica counts. Because the JVM takes 60–120 seconds to
initialise, keep `min_instance_count = 1` in production to avoid cold-start
delays and probe failures.

- **Console:** Kubernetes Engine → Workloads → select the Metabase workload to
  see pods, revisions, and events. Kubernetes Engine → Services & Ingress shows
  the external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload
type (Deployment vs StatefulSet) are managed.

### B. Cloud SQL for PostgreSQL 15

Metabase stores its entire application state — questions, dashboards,
collections, users, permissions, and settings — in a managed Cloud SQL for
PostgreSQL 15 instance. Pods reach it privately through the **Cloud SQL Auth
Proxy** sidecar over a Unix socket, so no public IP is exposed. On first deploy
an initialization Job creates the application database and user.

- **Console:** SQL → select the instance for connections, backups, flags, and
  metrics.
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

### C. Secret Manager

The database password is stored as a Secret Manager secret and injected into pods
at runtime; plaintext never appears in configuration. Metabase manages its own
internal encryption key separately.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

The database password secret name is in the [Outputs](#5-outputs). See
[App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### D. Networking & ingress

`enable_custom_domain = true` by default, so App_GKE provisions a Gateway-based
HTTPS ingress out of the box. With no `application_domains` set, it derives a
zero-config `<ip>.nip.io` hostname from the reserved static IP and a matching
Google-managed certificate, so Metabase gets HTTPS immediately. Set
`application_domains` to serve a real custom domain instead; a static IP is
reserved by default so the address survives redeploys.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and
static IP details.

### E. Cloud Logging & Monitoring

Pod stdout/stderr (including Metabase JVM logs) flow to Cloud Logging; GKE and
Cloud SQL metrics flow to Cloud Monitoring. Optional uptime checks and alert
policies are available.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Metabase Application Behaviour

- **First-deploy database setup.** An initialization Job runs before the
  application workload, using `postgres:15-alpine` to connect to Cloud SQL
  through the Auth Proxy and idempotently create the application database and
  user. It is safe to re-run.
- **No auto-migration on startup.** Unlike some other applications, Metabase does
  not run schema migrations on every start. Migrations run as part of the Metabase
  application process on first boot against an already-initialised database —
  hence the importance of the `db-init` job completing successfully first.
- **Upgrade caution.** Metabase migrations are one-way. Downgrading after a
  migration has run corrupts the schema. Always test upgrades in a staging
  environment before applying to production.
- **Health path.** Startup and liveness probes target `/api/health`, which returns
  HTTP 200 only when the JVM is fully initialised and connected to PostgreSQL.
  The startup probe uses a 60-second initial delay with 18 retries (period 10s),
  giving ~240 seconds total tolerance. Do not reduce these values.
- **First administrator.** Sign in as `admin@example.com` with the password read by
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  The `create-admin` setup job creates the account before the site is created or updated. A
  site that already has users is not changed: on an existing site, check the user list for
  accounts you do not know.
- **Data sources.** Metabase is a BI tool that queries external databases. After
  deployment, configure data sources in Metabase Admin → Databases. Common
  GCP-native sources include BigQuery, Cloud SQL PostgreSQL/MySQL, and Google
  Sheets.
- **`MB_JETTY_PORT` and `JAVA_TIMEZONE` are fixed.** These are injected
  automatically by `Metabase_Common`. Overriding them via `environment_variables`
  breaks routing or produces incorrect report timestamps.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Metabase are listed; every other input is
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

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `metabase` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `Metabase Analytics` | Friendly name shown in the Console. |
| `application_description` | _(set)_ | Workload description annotation. |
| `application_version` | `v0.66.3` | Metabase image version tag; increment to roll out a new version. **Never downgrade** — migrations are irreversible. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_resources` | `{ cpu_limit = "2000m", memory_limit = "4Gi" }` | CPU/memory limits. JVM requires at least 2 GiB; 4 GiB recommended for production. |
| `min_instance_count` | `1` | Minimum replicas. Keep ≥ 1 to avoid 60–120s JVM cold starts. |
| `max_instance_count` | `5` | Maximum replicas (autoscaler ceiling). |
| `container_port` | `3000` | Metabase's Jetty port — must match `MB_JETTY_PORT`. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar for Unix socket connections. Required. |
| `enable_vertical_pod_autoscaling` | `false` | Let Autopilot tune resource requests automatically — recommended for JVM right-sizing. |

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. `MB_JETTY_PORT` and `JAVA_TIMEZONE` are injected automatically — do not override. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name (e.g., SMTP password). |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | How the Service is exposed. |
| `session_affinity` | `ClientIP` | Sticky routing required to keep browser sessions on one pod during HPA scale-out. |
| `workload_type` | `null` | Auto-resolves; Metabase is stateless so use `"Deployment"`. |
| `termination_grace_period_seconds` | `60` | Seconds Kubernetes waits after SIGTERM; allows in-flight queries to complete. |

### Group 7 — StatefulSet (advanced)

Not recommended for Metabase — it is stateless. See [App_GKE](App_GKE.md) for
StatefulSet mechanics if needed.

### Group 8 — Resource Quota

| Variable | Default | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Cap namespace CPU/memory/object counts. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Must use binary units (`4Gi`, `8192Mi`)** — bare integers are read as bytes and block scheduling. |

### Group 9 — Reliability Policies

| Variable | Default | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protect availability during node upgrades. |
| `pdb_min_available` | `1` | Raise `min_instance_count` above 1 if you need eviction headroom. |
| `enable_topology_spread` | `false` | Spread pods across zones. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe_config` | `/api/health`, initial delay 60s, failure threshold 18 | HTTP probe; total tolerance ~240s for JVM startup. Do not reduce. |
| `health_check_config` | `/api/health`, initial delay 120s, failure threshold 3 | Liveness probe. |
| `uptime_check_config` | disabled | Optional Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Optional metric alert policies. |

### Group 11 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` (PostgreSQL database + user creation) and `create-admin` (first administrator) jobs. |
| `cron_jobs` | `[]` | Scheduled Kubernetes CronJobs for any recurring tasks. |

### Group 12 — CI/CD & GitHub Integration

Standard App_GKE Cloud Build / Cloud Deploy integration — see
[App_GKE](App_GKE.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | NFS storage is not required for Metabase — all state is in PostgreSQL. |

### Group 14 — Cloud Storage & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provision GCS buckets when `storage_buckets` is non-empty. |
| `storage_buckets` | `[]` | Empty by default — Metabase does not require object storage. Add buckets here only if needed (e.g., for Metabase Enterprise S3 storage). |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 16 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixed — do not change. Metabase requires PostgreSQL. |
| `application_database_name` | `metabase` | Generic App_GKE database-name input. **Inert for this module** — App_GKE derives the actual database name from the module's `db_name` config (see below), not this variable. |
| `application_database_user` | `metabase` | Generic App_GKE database-user input. **Inert for this module** — see `db_user` below. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` | `false` | Zero-downtime DB password rotation. |
| `db_name` | `metabase` | **Authoritative** database name, forwarded to `Metabase_Common`. — renaming recreates the database and destroys data. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `metabase` | **Authoritative** application user, forwarded to `Metabase_Common`. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |

### Group 17 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise to 30–90 for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` | restore options | Restore from a backup on deploy. |

### Group 18 — Custom SQL Scripts

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — run SQL from a GCS bucket after provisioning. See
[App_GKE](App_GKE.md).

### Group 19 — Custom Domain, Static IP & Networking

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provisions the Gateway HTTPS ingress; derives a zero-config `<ip>.nip.io` hostname when `application_domains` is empty. |
| `application_domains` | `[]` | Hostnames to serve. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |
| `network_tags` | `['nfsserver']` | Node/pod tags for firewall rules. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |

### Group 20 — Identity-Aware Proxy (IAP)

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in in front of Metabase. Strongly recommended — Metabase's own login is otherwise publicly reachable. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Required when IAP is enabled (sensitive). |
| `iap_support_email` | `""` | Shown on the OAuth consent screen. Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

> A person allowed into one app with IAP also passes the Google sign-in of the other apps with IAP in the same project:
> have only one per project, or the same people in all. More in [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Group 21 — Cloud Armor & CDN

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attach a Cloud Armor (WAF) policy to the Ingress backend. |
| `admin_ip_ranges` | `[]` | CIDRs allowed privileged access. |
| `cloud_armor_policy_name` | _(set)_ | Policy name. |
| `enable_cdn` | `false` | Enable Cloud CDN on the GKE Ingress backend. |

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
| `stage_service_cluster_ips` | Map of ClusterIPs for stage-specific services. |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `service_url` | URL to reach Metabase. |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` | Application database name. |
| `database_user` | Application database user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `admin_password_secret` | Secret Manager secret holding the first password of `admin@example.com`. |
| `database_host` / `database_port` | DB endpoint (127.0.0.1 via the Auth Proxy) / port. |
| `storage_buckets` | Created Cloud Storage buckets (empty by default). |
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
| `database_type` | `POSTGRES_15` | Critical | Metabase requires PostgreSQL; any other engine breaks startup. |
| `enable_cloudsql_volume` | `true` | Critical | Disabling breaks all database connections (Auth Proxy sidecar required). |
| `container_resources.memory_limit` | `4Gi` | Critical | Under 2 GiB the JVM crashes with OutOfMemoryError on startup. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. |
| `application_version` | increment carefully | Critical | Metabase migrations are one-way; downgrading corrupts the schema. Always test upgrades in staging. |
| `quota_memory_requests` / `_limits` | binary units | Critical | Bare integers are bytes and block all scheduling. |
| `startup_probe_config.failure_threshold` | `18` (≥ 18) | High | Reducing causes premature pod kills before the JVM completes startup. |
| `min_instance_count` | `1` | High | `0` causes 60–120s cold starts; probe failures on first request. |
| `container_resources.cpu_limit` | `2000m` | High | Under 500m JVM JIT compilation stalls startup, triggering probe failures. |
| `session_affinity` | `ClientIP` | High | Without stickiness, multi-pod deployments lose browser session state on scale-out. |
| `enable_iap` / `enable_cloud_armor` | enable for prod | High | Metabase login page is otherwise publicly reachable. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |
| `pdb_min_available` vs `min_instance_count` | leave headroom | Medium | `1`/`1` can stall node upgrades (single pod cannot be evicted). |
| `enable_redis` | `false` | Low | Metabase does not use Redis; enabling has no effect. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_GKE](App_GKE.md)**. Metabase-specific application configuration shared with
the Cloud Run variant is described in **[Metabase_Common](Metabase_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Metabase on GKE Autopilot](../labs/Metabase_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Metabase on Google Cloud Run](Metabase_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [Metabase Common — Shared Application Configuration](Metabase_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [ClickHouse on GKE Autopilot](ClickHouse_GKE.md), [Kestra on GKE Autopilot](Kestra_GKE.md), [Apache Superset on GKE Autopilot](Superset_GKE.md) in the **Analytics Warehouse** solution.
