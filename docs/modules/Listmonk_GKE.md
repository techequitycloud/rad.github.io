---
title: "Listmonk GKE Module \u2014 Configuration Guide"
description: "Configuration reference for deploying Listmonk on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Listmonk GKE Module — Configuration Guide

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Listmonk_GKE.png" alt="Listmonk GKE Module — Configuration Guide" style={{maxWidth: "100%", borderRadius: "8px"}} />

This guide describes every configuration variable available in the `Listmonk_GKE` module. `Listmonk_GKE` is a **wrapper module** that combines the generic [`App_GKE`](./App_GKE.md) infrastructure module with the [`Listmonk_Common`](./Listmonk_Common) shared application configuration to deploy [Listmonk](https://listmonk.app/), the self-hosted newsletter and mailing list manager, on Google Kubernetes Engine (GKE) Autopilot.

Most configuration options in `Listmonk GKE` map directly to the same options in `App GKE`. Where a variable is identical in behaviour, this guide references the `App GKE` guide rather than repeating the same documentation. Only the variables and defaults that are **specific to Listmonk** are described in full here.

> **Note:** Variables marked as *platform-managed* are set and maintained by the platform. You do not normally need to change them.

---

## What Listmonk costs on RAD, and how that compares

**Listmonk on RAD's GKE Autopilot module costs about US$91 a month in a Google Cloud project you own, plus a one-off 110-credit (US$11.00) module fee.** GKE suits Listmonk sending continuously alongside other Kubernetes workloads; for the lowest cost, the [Cloud Run module](Listmonk_CloudRun.md) runs the same Listmonk for about US$68 a month. If you only need it occasionally, a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that US$91 becomes a few dollars a month instead. See **Pause it for free**, below.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 110 credits (US$11.00 at the top-up price) | 99.0 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$91 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **121 credits a day**, about 3,630 a month (about US$363 at the top-up price; estimated from Google list prices, and including the cluster fee) |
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
| GKE Autopilot pod, 1x vCPU / 0.5 GiB | US$34.29 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| Cloud NAT and networking | US$5.00 |
| Cloud Storage (add-ons, backups) | US$1.00 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **about US$91** |

### How it compares

- **No official hosted Listmonk SaaS exists** — it's self-hosted by design.
- A GCE e2-standard-2 (2 vCPU/8 GB, about US$49/month) is the closer-sized self-managed comparison for the GKE pod plus its Postgres, minus the managed backups and pod autoscaling RAD includes.
- Or see the [Cloud Run guide](Listmonk_CloudRun.md) for the lower-cost option, which can scale to zero between sends (not the default).

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Listmonk runs in **a project RAD manages for you**, you have a second option that
goes well beyond scaling to zero: **delete the whole project, and restore it within
30 days for close to nothing.** This suits Listmonk you only need occasionally — a
course project, a demo, a short-lived evaluation — far better than running it
continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then
  asks Google to delete the project. Google does not remove the project
  immediately: it keeps it, recoverable, for 30 days. Because billing is already
  unlinked, nothing is charged while it waits. Unlike deleting one module, this does
  not tear down Cloud SQL or Listmonk's own compute one by one — the whole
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
- **One real gap: the backup bucket does not survive.** Listmonk's nightly backups are
  written to a bucket inside the project, and that bucket keeps deleted objects for only 7
  days (Cloud Storage soft delete, as the module sets it), so do not count on it once you
  delete the project — even though the project itself is recoverable for 30 days. If you've
  customised Listmonk and want to keep that work, copy a backup out (to Google Drive, or a
  bucket outside the project) before you delete, the same as the redeploy workflow below.
  For a default installation with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

GKE keeps at least one pod running, so it never scales to zero on its own. The option above only applies to a RAD-managed project; **in your
own project, or once the 30-day window has passed, the way to stop paying is to
delete the deployment and deploy it again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included): 110 credits (US$11.00), because RAD
  recreates the project and shared services before Listmonk. Deleting saves money
  only once Listmonk would otherwise sit unused for about four days
  or more, both in your own project (about US$3.04 a day) and in
  a RAD-managed one (121 credits a day).
- **Delete everything Listmonk uses.** Most of the running cost is usually the database. It stops only when nothing else in the project uses it, so deleting Listmonk while something else shares the project saves only Listmonk's own compute part.
- **Keep your data first.** Nightly backups go to a bucket inside the deployment
  and are deleted with it, so copy the latest backup out before deleting if you
  want to keep it.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a Listmonk session for a class. Each
  participant gets Listmonk in their own Google Cloud project for 15 minutes to 24
  hours, within an allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place
  up front, or each participant pays for their own. Everything is deleted when the
  session ends, and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs Listmonk for a client
  from a ring-fenced wallet it funds, and settles with the client directly. If the
  wallet runs low, billing pauses and the data is kept, so nobody receives an
  unexpected charge. At the end of the engagement the partner hands the project
  over, and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES
and ZAR, by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog
API; RAD fees and the 91-credit daily estimate from
[radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore
projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for
the 30-day recovery window and what it says about Cloud Storage objects without soft
delete. Prices change; check each source before relying on a figure.

## Standard Configuration Reference

The following configuration areas are provided by the underlying `App_GKE` module. Consult the linked sections of the [App_GKE Configuration Guide](./App_GKE.md) for full documentation.

| Configuration Area | App GKE.md Section | Listmonk-Specific Notes |
|---|---|---|
| Project & Identity | §2 IAM & Access Control | Identical. |
| Application Identity | §3.A Compute (GKE Autopilot) | Listmonk-specific defaults; see [Group 2: Application Identity](#group-2-application-identity). |
| Runtime & Scaling | §3.A Compute (GKE Autopilot) | Listmonk-specific defaults for `container_port`, `cpu_limit`, `memory_limit`, and `min_instance_count`; see [Group 3: Runtime & Scaling](#group-3-runtime--scaling). |
| Environment Variables & Secrets | §3 Core Service Configuration | `LISTMONK_ADMIN_PASSWORD` secret auto-generated by `Listmonk Common`; see [Group 5: Environment Variables & Secrets](#group-5-environment-variables--secrets). |
| Networking & Network Policies | §3.D Networking & Network Policies | Identical. |
| Initialization Jobs & CronJobs | §3.E Initialization Jobs & CronJobs | `db-init` PostgreSQL job supplied automatically by `Listmonk Common`; see [Group 8: Jobs & Scheduled Tasks](#group-8-jobs--scheduled-tasks). |
| Additional Services | §3.F Additional Services | Identical. |
| Storage — NFS | §3.C Storage (NFS / GCS / GCS Fuse) | `enable_nfs` defaults to `false`; Listmonk uses GCS Fuse for uploads; see [Group 9: Storage & Filesystem — NFS](#group-9-storage--filesystem--nfs). |
| Storage — GCS | §3.C Storage (NFS / GCS / GCS Fuse) | GCS bucket provisioned and mounted at `/listmonk/uploads` automatically for media uploads; see [Group 10: Storage & Filesystem — GCS](#group-10-storage--filesystem--gcs). |
| Database Configuration | §3.B Database (Cloud SQL) | **PostgreSQL 15 required**; see [Group 11: Database Configuration](#group-11-database-configuration). |
| Backup Schedule & Retention | §3.B Database (Cloud SQL) | Identical. |
| Custom SQL Scripts | §3.E Initialization Jobs & CronJobs | Identical. |
| Observability & Health Checks | §3.A Compute (GKE Autopilot) | Health endpoint is `/api/health`; see [Group 13: Observability & Health](#group-13-observability--health). |
| Cloud Armor WAF | §4.A Cloud Armor WAF | Identical. |
| Identity-Aware Proxy | §4.B Identity-Aware Proxy (IAP) | Identical. |
| Binary Authorization | §4.C Binary Authorization | Identical. |
| VPC Service Controls | §4.D VPC Service Controls | Identical. |
| Secrets Store CSI Driver | §4.E Secrets Store CSI Driver | Always enabled — no configuration required. |
| Traffic & Ingress | §5 Traffic & Ingress | Identical. |
| CDN | §5.B CDN | Identical. |
| Custom Domain & Static IP | §5.C Static IP Reservation | Listmonk public URL must match the domain configured in `application_domains`; see [Group 16: Custom Domain & Static IP](#group-16-custom-domain--static-ip). |
| Cloud Build Triggers | §6.A Cloud Build Triggers | Identical. |
| Cloud Deploy Pipeline | §6.B Cloud Deploy Pipeline | Identical. |
| Image Mirroring | §6.C Image Mirroring | Identical. |
| Pod Disruption Budgets | §7.A Pod Disruption Budgets | Identical. |
| Topology Spread Constraints | §7.B Topology Spread Constraints | Identical. |
| Resource Quotas | §7.C Resource Quotas | Identical. |
| Auto Password Rotation | §7.D Auto Password Rotation | See [Group 11: Database Configuration](#group-11-database-configuration). |
| Redis Cache | §8.A Redis / Memorystore | `enable_redis` defaults to `false`; Listmonk does not require Redis; see [Group 15: Redis Cache](#group-15-redis-cache). |
| Backup Import | §8.B Backup Import | Supports both GCS URI and module-managed backup bucket; see [Group 6: Backup & Maintenance](#group-6-backup--maintenance). |
| Service Mesh (ASM) | §8.C Service Mesh (ASM via Fleet) | Identical. |
| Multi-Cluster Services | §8.D Multi-Cluster Services (MCS) | Identical. |

---

## How Listmonk GKE Relates to App GKE

`Listmonk GKE` passes all variables through to `App GKE` and adds a `Listmonk Common` sub-module that supplies Listmonk-specific defaults and application configuration. The main effects are:

1. **PostgreSQL 15 is required.** Listmonk uses PostgreSQL as its only supported database backend. The `database_type` default is set to `"POSTGRES_15"` and must not be changed to MySQL or any other engine.
2. **`LISTMONK_ADMIN_PASSWORD` is auto-generated.** `Listmonk Common` creates a randomly generated admin password and stores it in Secret Manager, injected into the container as `LISTMONK_ADMIN_PASSWORD` — you do not need to configure it manually. The matching sign-in name comes from `admin_username` (default `admin`).
3. **Listmonk runs schema migrations automatically on first startup.** No manual schema initialisation is required beyond the `db-init` job that creates the database and user. The start-up script runs `--install --idempotent` and then `--upgrade`, which applies pending migrations at every start and does nothing when the database is up to date.
4. **A `db-init` job runs on first deployment.** `Listmonk Common` supplies a default `db-init` Kubernetes Job using a `postgres:15-alpine` image that creates the database and user in Cloud SQL. Jobs you add run alongside the built-in ones; a job with the same name replaces the built-in one.
5. **GCS Fuse is used for media uploads instead of NFS.** `enable_nfs` defaults to `false`. Files uploaded under Media are written to the uploads bucket, mounted at `/listmonk/uploads` with GCS Fuse by default, so they survive a pod restart without a shared NFS volume.
6. **Resource defaults are sized for Listmonk.** The default `cpu_limit` (`1000m`) and `memory_limit` (`512Mi`) are appropriate for small to medium mailing list operations. Scale up `container_resources` for campaigns with large subscriber counts or high concurrent API usage.
7. **Session affinity defaults to `"ClientIP"`.** Listmonk's campaign management interface maintains session state in-process. Without session affinity, the web UI can lose state between requests when multiple pod replicas are running. The default `"ClientIP"` session affinity keeps each browser session routed to the same pod.
8. **Redis is not required.** Listmonk does not use a cache layer — `enable_redis` defaults to `false`. You do not need a Memorystore instance to run Listmonk.

---

## Group 1: Project & Identity

Identical to `App_GKE`. See [App_GKE](./App_GKE.md#group-1--project--identity).

**Listmonk GKE variables in this group:**

| Variable | Default | Description |
|---|---|---|
| `project_id` | *(required)* | GCP project ID. No default — deployment fails without this value. |
| `tenant_id` | `"demo"` | Suffix appended to resource names to distinguish multiple deployments in the same project. |
| `support_users` | `[]` | Users granted read access to deployment outputs (e.g. URLs, secret names). |
| `resource_labels` | `{}` | Labels applied to all GCP resources created by this module. |
| `region` | `"us-central1"` | GCP region for all resources. Used as the default storage bucket location and GKE node region. |

---

## Group 2: Application Identity

These variables behave identically to `App_GKE`. See [App_GKE](./App_GKE.md#group-3--application-identity) for descriptions.

**Listmonk-specific defaults:**

| Variable | Listmonk GKE Default | App GKE Default | Notes |
|---|---|---|---|
| `application_name` | `"listmonk"` | `"gkeapp"` | Used as the base name for all GCP and Kubernetes resources. **Do not change after deployment.** |
| `application_display_name` | `"Listmonk"` | `"App GKE Application"` | Shown in the platform UI and dashboards. Can be changed freely. |
| `application_description` | `"Listmonk Newsletter Manager on GKE Autopilot"` | `"App GKE Custom Application…"` | Descriptive label. Can be changed freely. |
| `application_version` | `"v6.2.0"` | `"1.0.0"` | The Listmonk release to build (`listmonk/listmonk:<tag>`). `latest` means the release this module was tested with (`v6.2.0`). A tag that does not exist makes the build fail and the running site stays. A newer release can upgrade the database when it starts, so take a backup first. |
| `admin_username` | `"admin"` | *(not in App GKE)* | Sign-in name of the first administrator, used only when a new site is set up. At least 3 characters. |
| `deploy_application` | `true` | `true` | Set to `false` to provision infrastructure without deploying the Listmonk workload — useful for staged rollouts or infrastructure-only refreshes. |

> **Accepted names.** `admin_username` needs at least 3 characters: letters, digits, dots, hyphens or
> underscores. Before 28 December 2026 the setting had no effect and the first administrator was always
> `admin`. If your deployment has another kind of value saved, such as an e-mail address, the next update stops
> with a message and changes nothing: set `admin_username` to `admin` and update again. This does not rename an account.

---

## Group 3: Runtime & Scaling

Most variables behave identically to `App_GKE`. See [App_GKE Group 4](./App_GKE.md#group-4--runtime--scaling).

**Listmonk-specific defaults and behaviour:**

| Variable | Listmonk GKE Default | App GKE Default | Notes |
|---|---|---|---|
| `container_port` | `9000` | `8080` | Listmonk's native HTTP port. Do not change unless your custom Dockerfile binds Listmonk to a different port. |
| `min_instance_count` | `1` | `1` | At least one pod is always running — no scale-to-zero on GKE. Listmonk's campaign scheduler and subscriber import tasks require a continuously running process. |
| `max_instance_count` | `3` | `3` | Sufficient for most mailing list workloads. Increase for very high concurrent API usage or bulk subscriber import scenarios. |
| `container_image` | `"listmonk/listmonk:latest"` | *(none)* | Official Listmonk Docker Hub image. Override with a private Artifact Registry image when `container_image_source = "custom"`. |
| `container_image_source` | `"custom"` | `"custom"` | Defaults to custom build to allow environment-specific configuration via `LISTMONK_*` environment variables baked into the image. Set to `"prebuilt"` to deploy the official Docker Hub image directly. |
| `enable_cloudsql_volume` | `true` | `true` | The Cloud SQL Auth Proxy sidecar mounts a Unix socket that Listmonk uses to connect to Cloud SQL without exposing database credentials over the network. Only disable if connecting to Cloud SQL via a direct private TCP connection. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | `"/cloudsql"` | Path inside the container where the Cloud SQL Auth Proxy socket is mounted. |

**`container_resources`:** The variable default is `{ cpu_limit = "1000m", memory_limit = "512Mi" }`. This is appropriate for development and small subscriber lists. For production deployments sending campaigns to tens of thousands of subscribers, increase to at least `{ cpu_limit = "2000m", memory_limit = "1Gi" }` to prevent OOM kills during bulk campaign send operations.

The remaining runtime variables (`enable_image_mirroring`, `container_build_config`, `service_annotations`, `service_labels`) behave as described in [App_GKE Group 4](./App_GKE.md#group-4--runtime--scaling).

---

## Group 4: Access & Networking

These variables behave identically to `App_GKE`. See [App_GKE](./App_GKE.md#group-20--identity-aware-proxy), [App_GKE](./App_GKE.md#group-19--access--networking), and [App_GKE](./App_GKE.md#group-21--cloud-armor--cdn).

The following networking variables are available in `Listmonk GKE`:

| Variable | Default | Description |
|---|---|---|
| `service_type` | `"LoadBalancer"` | Kubernetes service type. `"LoadBalancer"` provisions a GCP external load balancer. Use `"ClusterIP"` with `enable_custom_domain = true` for Gateway-based routing. |
| `enable_network_segmentation` | `false` | Deploys a Kubernetes NetworkPolicy restricting pod-to-pod traffic to explicitly allowed paths. |
| `namespace_name` | `""` | Kubernetes namespace for the Listmonk workload. Auto-generated from `application_name` and `tenant_id` when blank. |
| `network_tags` | `["nfsserver"]` | Firewall tags applied to GKE cluster nodes. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_iap` | `false` | Enables Identity-Aware Proxy authentication on the load balancer. |
| `iap_authorized_users` | `[]` | Individual users or service accounts granted IAP access. |
| `iap_authorized_groups` | `[]` | Google Groups granted IAP access. |
| `iap_oauth_client_id` | `""` | OAuth client ID for IAP configuration. |
| `iap_oauth_client_secret` | `""` | OAuth client secret for IAP configuration. |
| `iap_support_email` | `""` | Support email shown on the Google OAuth consent screen. Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |
| `enable_custom_domain` | `true` | Configures Ingress/Gateway for custom domain routing with managed SSL certificates. Enabled by default. |
| `application_domains` | `[]` | Custom domain names (e.g. `["listmonk.example.com"]`). |
| `reserve_static_ip` | `true` | Reserves a Global Static IP for the load balancer. |
| `static_ip_name` | `""` | Name for the reserved IP; auto-generated if blank. |
| `enable_cloud_armor` | `false` | Enables a Cloud Armor WAF security policy. |
| `admin_ip_ranges` | `[]` | Admin CIDR ranges permitted through Cloud Armor. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Name of the Cloud Armor security policy to attach. |
| `enable_cdn` | `false` | Enables Cloud CDN on the backend service. Requires the Gateway routing path (`enable_custom_domain = true`). |
| `enable_vpc_sc` | `false` | Enables VPC Service Controls perimeter enforcement. |
| `vpc_cidr_ranges` | `[]` | CIDR ranges for VPC-SC egress rules. |
| `vpc_sc_dry_run` | `true` | Runs VPC-SC in dry-run (audit-only) mode before enforcing. |
| `organization_id` | `""` | Override for the GCP organization ID. Required only for folder-nested projects. |
| `enable_audit_logging` | `false` | Enables Cloud Audit Logs for VPC-SC activity. |

---

## Group 5: Environment Variables & Secrets

These variables behave identically to `App_GKE`. See [App_GKE](./App_GKE.md#group-5--environment-variables--secrets).

**Listmonk-specific defaults:**

`Listmonk Common` automatically injects the database connection configuration into the container via `LISTMONK_*` environment variables. You do not need to set database connection strings manually. The following secrets are created and injected automatically:

| Secret Env Var | Purpose |
|---|---|
| `LISTMONK_ADMIN_PASSWORD` | Randomly generated admin password for the Listmonk web UI (username: `admin_username`, default `admin`). Retrieve from Secret Manager after deployment to log in for the first time. |
| `LISTMONK_API_TOKEN` | Deterministic API token for the self-healing programmatic API user (`LISTMONK_API_USER`, default `rad-api`), re-asserted into the database on every start. |

Additional `LISTMONK_*` environment variables (e.g. SMTP configuration for transactional emails) can be added via `environment_variables`. Listmonk's configuration uses a double-underscore (`__`) hierarchy notation:

```hcl
environment_variables = {
  LISTMONK_smtp__host     = "smtp.mailgun.org"
  LISTMONK_smtp__port     = "587"
  LISTMONK_smtp__username = "postmaster@mg.example.com"
  LISTMONK_smtp__password = "your-smtp-password"
  LISTMONK_smtp__tls_type = "STARTTLS"
}
```

The remaining secrets variables (`secret_environment_variables`, `secret_rotation_period`, `secret_propagation_delay`, `enable_auto_password_rotation`, `rotation_propagation_delay_sec`) behave as described in [App_GKE](./App_GKE.md#group-5--environment-variables--secrets).

---

## Group 6: Backup & Maintenance

These variables behave identically to `App_GKE`. See [App_GKE](./App_GKE.md#group-17--backup--maintenance).

**Listmonk-specific defaults:**

| Variable | Default | Notes |
|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Daily at 02:00 UTC. Adjust to match your Recovery Point Objective. Listmonk databases grow steadily with subscriber and campaign records — schedule backups during low-traffic windows. |
| `backup_retention_days` | `7` | 7-day retention. Increase to 30+ days for production deployments with active subscriber lists. |

**Backup Import** — Listmonk GKE supports importing an existing backup on first deployment:

| Variable | Default | Description |
|---|---|---|
| `enable_backup_import` | `false` | When `true`, runs a one-time import job during deployment to restore the backup specified by `backup_source` and `backup_file`. Configure before enabling. |
| `backup_source` | `"gcs"` | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_file` | `"backup.sql"` | Filename of a backup stored in the module's automatically created backups GCS bucket. |
| `backup_format` | `"sql"` | Format of the backup file. Supported values: `sql`, `tar`, `gz`, `tgz`, `tar.gz`, `zip`, `auto`. |

---

## Group 7: CI/CD & GitHub Integration

Identical to `App_GKE`. See [App_GKE](./App_GKE.md#group-12--cicd).

The following CI/CD variables are available: `enable_cicd_trigger`, `github_repository_url`, `github_token`, `github_app_installation_id`, `cicd_trigger_config` (default `{ branch_pattern = "^main$" }`), `enable_cloud_deploy`, `cloud_deploy_stages` (default `[dev, staging, prod]`), `enable_binary_authorization`, `binauthz_evaluation_mode` (default `"ALWAYS_ALLOW"`; options: `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY`).

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

---

## Group 8: Jobs & Scheduled Tasks

These variables behave as described in [App_GKE](./App_GKE.md#group-11--workload-automation), with one important Listmonk-specific behaviour.

**Listmonk default `db-init` job:**

`Listmonk Common` automatically supplies a `db-init` job:

| Field | Value |
|---|---|
| Job name | `db-init` |
| Image | `postgres:15-alpine` |
| Purpose | Creates the Listmonk PostgreSQL database and user in the Cloud SQL instance |
| Execute on every apply | `true` |
| CPU / Memory | `1000m` / `512Mi` |

Jobs you add run alongside the built-in ones; a job with the same name replaces the built-in one. Each custom job must specify at least one of `command`, `args`, or `script_path`.

> **Schema migrations:** Unlike some applications, Listmonk does not require a separate schema initialisation job. Listmonk's own binary detects a fresh database and applies the full schema migration on first startup. The `db-init` job only needs to create the database and user — Listmonk handles the rest.

**CronJobs and Additional Services:**

The `cron_jobs` and `additional_services` variables are available and behave identically to `App_GKE`. See [App_GKE](./App_GKE.md#group-11--workload-automation) for full documentation.

> **Note:** The `cron_jobs` schema in `Listmonk GKE` uses Kubernetes CronJob fields — `restart_policy`, `concurrency_policy`, `failed_jobs_history_limit`, `successful_jobs_history_limit`, `starting_deadline_seconds`, `suspend` — rather than Cloud Run-style fields. The `secret_env_vars` field is not available in GKE cron jobs; secrets are managed via `secret_environment_variables` at the module level.

---

## Group 9: Storage & Filesystem — NFS

These variables behave identically to `App_GKE`. See [App_GKE](./App_GKE.md#group-13--nfs-storage).

**Listmonk-specific defaults:**

| Variable | Default | Notes |
|---|---|---|
| `enable_nfs` | `false` | NFS is disabled by default. Listmonk uses GCS Fuse for media and attachment storage rather than a shared NFS volume. Enable NFS only if your deployment requires a shared POSIX filesystem across all pods for reasons outside Listmonk's own storage needs. |
| `nfs_mount_path` | `"/mnt/nfs"` | Path where the NFS volume is mounted if NFS is enabled. Not used by default. |
| `nfs_volume_name` | `"nfs-data-volume"` | Kubernetes volume name for the NFS mount. |
| `nfs_instance_name` | `""` | Name of an existing Filestore instance to use. Auto-discovered when blank. |
| `nfs_instance_base_name` | `"app-nfs"` | Base name for the Filestore instance when creating a new one. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

---

## Group 10: Storage & Filesystem — GCS

These variables behave identically to `App_GKE`. See [App_GKE Group 14](./App_GKE.md#group-14--cloud-storage).

**Listmonk-specific defaults:**

`Listmonk Common` automatically provisions the GCS bucket `gcs-<application_name><prefix>-uploads` and mounts it into the container at `/listmonk/uploads`, the path Listmonk uses for files uploaded under Media. You do not need to define it in `storage_buckets` or `gcs_volumes`. Tested on a real GKE site on 25 December 2026: the uploaded file was still there, identical, after a restart and after a second apply. With the earlier code the bucket was not mounted and the file was gone after a restart.

| Bucket | `name_suffix` | Purpose |
|---|---|---|
| Auto-provisioned | `uploads` | Files uploaded under Media, mounted at `/listmonk/uploads` via GCS Fuse CSI Driver |

Your own `gcs_volumes` entries are added to this mount; one extra volume does not remove it. The mount is left out only when something else already sits at `/listmonk/uploads`: your own `gcs_volumes` entry with that mount path, or NFS (`enable_nfs`) with `nfs_mount_path` set to it, or a persistent disk (`stateful_pvc_enabled`) with `stateful_pvc_mount_path` set to it. Uploaded files are then kept on that mount instead. Checked in a plan, not on a running site.

With `create_cloud_storage = false` the module creates no bucket but still mounts `gcs-<application_name><prefix>-uploads`. Create a bucket with that name first, or the site does not start (from the code, not tested).

> **Existing sites: download your uploaded files before you update.** Files uploaded before this change are inside the container, not in the bucket. The update replaces the container and they are lost. Nothing copies them. Download them from the Media page first and upload them again after the update.

Additional GCS buckets can be defined in `storage_buckets` — for example, a separate bucket for backup exports or custom template assets.

The `create_cloud_storage`, `storage_buckets`, `gcs_volumes`, `manage_storage_kms_iam`, `enable_artifact_registry_cmek`, `max_images_to_retain`, `delete_untagged_images`, and `image_retention_days` variables behave as described in [App_GKE Group 14](./App_GKE.md#group-14--cloud-storage).

---

## Group 11: Database Configuration

These variables behave identically to `App_GKE`. See [App_GKE](./App_GKE.md#group-16--database-configuration).

**Listmonk-specific defaults and restrictions:**

| Variable | Listmonk GKE Default | App GKE Default | Notes |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | `"POSTGRES"` | **Listmonk requires PostgreSQL.** Do not change this to a MySQL variant — Listmonk only supports PostgreSQL and will fail at startup with an unsupported database error. |
| `application_database_name` | `"listmonk"` | `"gkeappdb"` | The PostgreSQL database name created in the Cloud SQL instance. **Do not change after deployment** — changing this recreates the database and destroys all Listmonk data. |
| `application_database_user` | `"listmonk"` | `"gkeappuser"` | The PostgreSQL user that Listmonk uses to connect. **Do not change after deployment** — changing this recreates the user and invalidates all existing credentials. |
| `database_password_length` | `32` | `32` | Length of the auto-generated database password. Longer passwords improve security; 32 characters is appropriate for production. |
| `enable_postgres_extensions` | `false` | `false` | Listmonk does not require any additional PostgreSQL extensions beyond the defaults. Enable only if you are adding custom database functionality. |

> **Important:** Listmonk auto-applies schema migrations on startup. The first boot after a fresh deployment will take slightly longer than subsequent boots as the full schema is created. The startup probe is configured with an initial delay of 30 seconds to accommodate this.

**Cloud SQL instance discovery:**

| Variable | Default | Description |
|---|---|---|
| `enable_cloudsql_volume` | `true` | Mounts the Cloud SQL Auth Proxy Unix socket inside the container. Required for Listmonk to connect to Cloud SQL via socket path. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Path where the Auth Proxy socket is mounted inside the Listmonk container. |

**Automatic password rotation** is also supported:

| Variable | Default | Description |
|---|---|---|
| `enable_auto_password_rotation` | `false` | Deploys an automated database password rotation job. When `true`, the database password is rotated on the schedule defined by `secret_rotation_period` and GKE pods are restarted to pick up the new credential. |
| `rotation_propagation_delay_sec` | `90` | Seconds to wait after rotation before restarting pods, to allow Secret Manager replication to complete. |

---

## Group 12: Custom SQL Scripts

Identical to `App_GKE`. See [App_GKE](./App_GKE.md#group-18--custom-sql-scripts).

| Variable | Default | Description |
|---|---|---|
| `enable_custom_sql_scripts` | `false` | Runs custom SQL scripts from a GCS bucket during deployment. Useful for seeding Listmonk with initial list definitions, templates, or subscriber segments. |
| `custom_sql_scripts_bucket` | `""` | GCS bucket containing the SQL scripts to execute. |
| `custom_sql_scripts_path` | `""` | Path prefix within the bucket for the SQL script files. |
| `custom_sql_scripts_use_root` | `false` | Runs custom SQL scripts as the Cloud SQL root user instead of the application user. Required for scripts that create extensions or modify system-level settings. |

---

## Group 13: Observability & Health

These variables behave identically to `App_GKE`. See [App_GKE](./App_GKE.md#group-10--observability).

**Listmonk-specific defaults:**

Listmonk exposes a dedicated `/api/health` HTTP endpoint, but as of Listmonk v6.1.0 it sits behind session auth and returns `403 {"message":"invalid session"}` to an unauthenticated request — so an HTTP probe against it never passes. `Listmonk_GKE` therefore uses **TCP** probes on port 9000 by default (Kubernetes supports `tcpSocket` for both startup and liveness probes, unlike Cloud Run which forbids a TCP liveness probe). The unauthenticated `/health` endpoint (no `/api` prefix) does return 200, but is not wired as the default probe.

**Health probe defaults:**

| Variable | Listmonk Default | Notes |
|---|---|---|
| `health_check_config` | `{ enabled = true, type = "TCP", path = "/api/health", initial_delay_seconds = 30, period_seconds = 30, failure_threshold = 3 }` | Kubernetes liveness probe. TCP check on port 9000 — the `path` field is retained in the schema but unused for a TCP check. |
| `startup_probe_config` | `{ enabled = true, type = "TCP", path = "/api/health", initial_delay_seconds = 30, period_seconds = 10, failure_threshold = 30 }` | Kubernetes startup probe. `failure_threshold = 30` gives Listmonk up to 300 seconds (30 × 10 s) to start before Kubernetes restarts the pod — sufficient for even cold-start schema migrations. |
| `uptime_check_config` | `{ enabled = false, path = "/api/health" }` | Cloud Monitoring uptime check. **Disabled by default** — enable explicitly if you want an alert fired to `support_users` when the endpoint stops responding (note `/api/health` requires a session, so an HTTP uptime check would need to target `/health` instead). |

The `alert_policies` variable is available and behaves as described in [App_GKE](./App_GKE.md#group-10--observability).

---

## Group 14: Reliability Policies

Identical to `App_GKE`. See [App_GKE](./App_GKE.md#group-9--reliability).

| Variable | Default | Notes |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Prevents all Listmonk pods from being disrupted simultaneously during GKE node upgrades. Highly recommended for production deployments. |
| `pdb_min_available` | `"1"` | At least one pod remains available during voluntary disruptions. With a single-replica deployment, this blocks node drain operations — use at least 2 replicas in production to allow rolling maintenance. |

Additional variables: `enable_topology_spread`, `topology_spread_strict`.

---

## Group 15: Redis Cache

These variables configure optional Redis integration. Listmonk does **not** use Redis as part of its core architecture — `enable_redis` defaults to `false` and Redis is not required to run Listmonk.

> **Note:** Redis is disabled by default in `Listmonk GKE`. Unlike applications that use Redis for page caching, Listmonk performs all campaign scheduling and subscriber management internally without a cache layer. Only enable Redis if you have a specific integration use case, such as a custom plugin or external task queue.

| Variable | Default | Options / Format | Description & Implications |
|---|---|---|---|
| `enable_redis` | `false` | `true` / `false` | Disabled by default. Listmonk does not require Redis. Enable only if a custom integration or sidecar service in your deployment consumes Redis. When enabled and `redis_host` is blank, the module defaults to the NFS server IP — ensure `enable_nfs = true` or provide an explicit `redis_host`. |
| `redis_host` | `""` | Hostname or IP address | The hostname or IP address of the Redis server. Leave blank to use the automatically discovered NFS server IP when Redis is enabled. Override with a dedicated host for a Google Cloud Memorystore instance. |
| `redis_port` | `"6379"` | Port number string | Standard Redis port. Change only if your Redis instance is on a non-standard port. |
| `redis_auth` | `""` | String *(sensitive)* | Authentication password for the Redis server. Leave empty for unauthenticated Redis. For Memorystore with AUTH enabled, set this to the instance's AUTH string. |

### Validating Group 15 Settings

**Google Cloud Console:**
- **Memorystore instance (if used):** Navigate to **Memorystore → Redis** to confirm the instance exists, its IP address, port, and AUTH status.
- **Redis environment variables in the pod:** Confirm the `REDIS_HOST` environment variable is present in the Listmonk pod's environment if Redis was enabled.

**gcloud CLI / kubectl:**
```bash
# List Memorystore Redis instances in the project (if using Memorystore)
gcloud redis instances list \
  --region=REGION \
  --project=PROJECT_ID \
  --format="table(name,host,port,state,memorySizeGb,authEnabled)"

# Confirm any Redis environment variables are set in the Listmonk pod
kubectl exec -n NAMESPACE POD_NAME -- env | grep -i redis

# Test Redis connectivity from inside the Listmonk pod (if enabled)
kubectl exec -n NAMESPACE POD_NAME -- \
  nc -zv REDIS_HOST 6379
```

---

## Group 16: Custom Domain & Static IP

Identical to `App_GKE`. See [App_GKE](./App_GKE.md#group-19--access--networking).

> **Listmonk base URL configuration:** Listmonk must know its public-facing URL for generating unsubscribe links, confirmation emails, and campaign tracking pixels. This is **not** an env var — `app.root_url` is a row in Listmonk's `settings` table, so `Listmonk_Common`'s `entrypoint.sh` sets it automatically on every start from the platform-injected `GKE_SERVICE_URL`, after the `--install` step (using `psql`, since `--install` only seeds it via `INSERT ... ON CONFLICT DO NOTHING`, so the entrypoint's `UPDATE` always wins on later starts). If you attach a custom domain via `application_domains`, verify `app.root_url` under **Settings → General** in the Listmonk UI and update it manually if it still shows the GKE service URL instead of your custom domain.

---

## Group 17: GKE Backend Configuration

Identical to `App_GKE`. See [App_GKE](./App_GKE.md#group-6--gke-backend-config).

Available variables: `gke_cluster_name`, `namespace_name`, `workload_type`, `service_type`, `enable_multi_cluster_service`, `configure_service_mesh`, `enable_network_segmentation`, `termination_grace_period_seconds` (default `30`), `gke_cluster_selection_mode` (default `"primary"`; options: `explicit`, `round-robin`, `primary`), `network_name` (default `""`; auto-discovered when empty).

> **Session affinity note:** `session_affinity` defaults to `"ClientIP"` in Listmonk GKE. This is critical for Listmonk's campaign management interface: without session affinity, the Listmonk web UI can lose campaign editing state between page loads when requests route to different pod replicas. Keep `"ClientIP"` for any multi-replica Listmonk GKE deployment.

---

## Group 18: Stateful Workloads

Identical to `App_GKE`. See the StatefulSet configuration described in [App_GKE](./App_GKE.md#group-7--statefulset--pvc) (`workload_type = "StatefulSet"`) and the associated StatefulSet variables.

Available variables: `stateful_pvc_enabled` (default `null`), `stateful_pvc_size` (default `"10Gi"`), `stateful_pvc_mount_path` (default `"/data"`), `stateful_pvc_storage_class` (default `"standard-rwo"`), `stateful_headless_service`, `stateful_pod_management_policy`, `stateful_update_strategy`, `stateful_fs_group` (default `0`).

> **StatefulSet auto-select:** Setting `stateful_pvc_enabled = true` without an explicit `workload_type` automatically resolves to `"StatefulSet"`. Setting `workload_type = "Deployment"` alongside `stateful_pvc_enabled = true` fails at plan time.

Listmonk stores its persistent state in PostgreSQL, and uploaded media in the uploads bucket, rather than on local disk, so `stateful_pvc_enabled` is not required for normal operation. Enable StatefulSet PVCs only if your deployment requires a stable local filesystem — for example, for custom plugin data or local queue buffers.

---

## Module Outputs

`Listmonk GKE` exposes the following Terraform outputs:

| Output | Description |
|---|---|
| `service_name` | Name of the Kubernetes service |
| `service_url` | Service URL |
| `service_external_ip` | External IP address of the load balancer |
| `project_id` | GCP project ID |
| `deployment_id` | Deployment ID suffix |
| `namespace` | Kubernetes namespace |
| `database_instance_name` | Name of the Cloud SQL instance |
| `database_name` | Name of the application database |
| `database_user` | Name of the application database user |
| `database_password_secret` | Secret Manager secret name for the database password |
| `storage_buckets` | Created GCS storage buckets |
| `container_image` | Container image used for the deployment |
| `cicd_enabled` | Whether the CI/CD pipeline is enabled |
| `github_repository_url` | GitHub repository URL connected for CI/CD |
| `kubernetes_ready` | `true` when the GKE cluster endpoint is reachable and all Kubernetes workload resources are deployed. `false` on the first apply of a new inline cluster — the cluster is created but the endpoint is not yet readable, so Kubernetes resources are skipped. The CI/CD pipeline must re-run apply to complete the deployment. |
| `admin_password_secret` | Secret Manager secret with the generated first password of the administrator (user name: admin_username, default admin). |

---

## Exploring with the GCP Console

Once your Listmonk GKE deployment is complete, the GCP Console provides a rich view of every layer of the deployment. This section walks through each area and explains what to look for.

### GKE Workloads

Navigate to **Kubernetes Engine → Workloads** in the GCP Console. Select your cluster from the cluster dropdown.

- **Listmonk Deployment:** You should see a Deployment named `listmonk-<tenant_id>` in the namespace `listmonk-<tenant_id>`. The **Pods** column should show at least `1/1` pods running if `min_instance_count = 1`. Drill into the Deployment to see the pod template, environment variables (including the `LISTMONK_*` config), resource requests and limits, and the Cloud SQL Auth Proxy sidecar container.
- **db-init Job:** On first deployment, a completed Job named `db-init` will appear in the same namespace under **Kubernetes Engine → Workloads** (filter by resource type: Job). A green checkmark indicates the PostgreSQL database and user were created successfully. If the job shows a red failure state, click into the job's pod logs to diagnose the Cloud SQL connection or credential issue.
- **Pods:** Navigate to **Kubernetes Engine → Pods** and filter by namespace. Each running pod shows two containers: the Listmonk application container (`listmonk`) and the Cloud SQL Auth Proxy sidecar (`cloud-sql-proxy`). Click a pod and select the **Logs** tab to stream live application logs directly from the Console.
- **Services & Ingress:** Navigate to **Kubernetes Engine → Services & Ingress**. The LoadBalancer service for Listmonk will appear with an **External endpoints** column showing the provisioned IP address and port. If `enable_custom_domain = true`, a Gateway or Ingress resource will appear alongside it.

### Cloud SQL

Navigate to **SQL** in the GCP Console.

- **Instance:** The Cloud SQL instance is typically named `app-sql-<tenant_id>` (or a custom name if `sql_instance_name` was set). Click the instance to verify its database version shows **PostgreSQL 15**. The **Overview** tab shows CPU and memory utilisation, active connections, and query throughput — useful for validating that Listmonk is connecting and sending queries.
- **Databases:** Under the instance's **Databases** tab, confirm the `listmonk` database exists (or your custom `application_database_name`). This is the database Listmonk's schema migration created on first startup.
- **Users:** Under the **Users** tab, confirm the `listmonk` user (or your `application_database_user`) exists. Listmonk connects as this user for all database operations.
- **Connections:** Under the **Connections** tab, confirm the instance is configured for Private IP only (if using VPC-native connectivity) or that the Cloud SQL Auth Proxy is the only connection path. The Auth Proxy connection from the GKE cluster will appear in the **Active connections** panel.
- **Backups:** Under the **Backups** tab, confirm automated backups are enabled and the most recent backup completed successfully. The backup schedule follows `backup_schedule` (default `0 2 * * *`).

### Secret Manager

Navigate to **Security → Secret Manager** in the GCP Console.

- **Database password:** A secret named `secret-<resource_prefix>-<app>-db-password` (or similar, Foundation-managed) holds the auto-generated database credential. Click the secret and navigate to **Versions** to confirm a current `ENABLED` version exists. Do not disable or destroy this version — it is mounted into the Listmonk pod at runtime.
- **Admin password:** A secret named `secret-<resource_prefix>-listmonk-admin-password` (injected as `LISTMONK_ADMIN_PASSWORD`) holds the randomly generated Listmonk admin UI password (username: `admin_username`, default `admin`). Click into the latest version and use **Access secret value** to retrieve the password for your first login. Store this credential in a password manager immediately.
- **API token:** A secret named `secret-<resource_prefix>-listmonk-api-token` (injected as `LISTMONK_API_TOKEN`) holds the deterministic API token for the self-healing programmatic API user.
- **Access log:** Each secret's **Access log** tab shows a Cloud Audit Log of every time a version was accessed, by which service account, and from which IP. Verify that only the Listmonk workload identity service account is accessing the database password secret.

### Artifact Registry

Navigate to **Artifact Registry → Repositories** in the GCP Console.

- **Repository:** If `container_image_source = "custom"` and `enable_image_mirroring = true`, a repository named after the deployment (e.g. `listmonk-<tenant_id>`) will contain the built Listmonk image. The repository will show the image tag (matching `application_version`) and the digest.
- **Image details:** Click an image tag to view the full digest, size, creation time, and vulnerability scanning results. Review the vulnerability findings tab before promoting to production — Listmonk's base image is regularly updated, and the platform's retention policy (`max_images_to_retain = 7`) will automatically clean up old image versions.
- **Cleanup policies:** Under the repository's **Settings** tab, confirm the cleanup policy is configured to retain the last `max_images_to_retain` images and delete untagged images after `image_retention_days` days.

### Cloud Monitoring

Navigate to **Monitoring → Dashboards** or **Monitoring → Uptime checks** in the GCP Console.

- **Uptime checks:** `uptime_check_config.enabled` defaults to `false`. If explicitly enabled, an uptime check targeting `GET /api/health` on the Listmonk service endpoint will appear (note that path returns 403 unauthenticated — target `/health` instead for a meaningful check). A green status indicator confirms the endpoint is responding. A red or yellow status triggers an alert to `support_users`.
- **Alert policies:** Navigate to **Monitoring → Alerting**. Two alert policies are provisioned automatically: one for uptime check failures and one for the check failure threshold. Click each policy to confirm the notification channels (email addresses from `support_users`) are configured correctly.
- **Metrics Explorer:** Navigate to **Monitoring → Metrics Explorer** and query `kubernetes.io/container/cpu/request_utilisation` and `kubernetes.io/container/memory/used_bytes` for the `listmonk` container in your namespace. Compare against the configured `cpu_limit` (`1000m`) and `memory_limit` (`512Mi`) to validate resource sizing during active campaign sends.
- **GKE cluster overview:** Navigate to **Kubernetes Engine → Clusters**, click your cluster, and select the **Observability** tab to see node-level CPU and memory utilisation. GKE Autopilot provisions nodes on-demand — during a large campaign send, you may see a node provisioning event as pod resource requirements temporarily spike.

### Cloud Build (if CI/CD enabled)

Navigate to **Cloud Build → History** in the GCP Console.

- **Build history:** Each push to the branch matching `cicd_trigger_config.branch_pattern` (default `^main$`) triggers a build. Builds are listed with status, duration, and the triggering commit. Click a build to view the step-by-step log including image build, push to Artifact Registry, and optional deployment trigger.
- **Triggers:** Navigate to **Cloud Build → Triggers** to confirm the trigger is connected to the correct GitHub repository and branch pattern.

---

## Exploring with gcloud / kubectl

The following commands let you inspect every layer of a Listmonk GKE deployment from the command line. Replace `PROJECT_ID`, `REGION`, `CLUSTER_NAME`, `NAMESPACE`, and `POD_NAME` with your actual values. The namespace and the workload normally both have the name of the service, `SERVICE_NAME`; `RESOURCE_PREFIX` is an output too (see [App_GKE](App_GKE.md#finding-your-sites-names)).

```bash
# ── Cluster Access ──────────────────────────────────────────────────────────

# Fetch GKE cluster credentials and set the local kubeconfig context
gcloud container clusters get-credentials CLUSTER_NAME \
  --region REGION \
  --project PROJECT_ID

# List all GKE clusters in the project to find the correct cluster name
gcloud container clusters list \
  --project PROJECT_ID \
  --format="table(name,location,status,currentNodeCount)"

# ── Namespace & Workload Overview ────────────────────────────────────────────

# List all pods in the Listmonk namespace and their status
kubectl get pods -n NAMESPACE -o wide

# Show full details of the Listmonk Deployment (replicas, strategy, conditions)
kubectl describe deployment SERVICE_NAME -n NAMESPACE

# Watch pods in real time during a rolling update or new deployment
kubectl get pods -n NAMESPACE --watch

# ── Pod Logs ─────────────────────────────────────────────────────────────────

# Tail live logs from the Listmonk application container
kubectl logs -n NAMESPACE POD_NAME -c listmonk --follow

# Show the last 100 lines from the Cloud SQL Auth Proxy sidecar container
kubectl logs -n NAMESPACE POD_NAME -c cloud-sql-proxy --tail=100

# Show logs from all Listmonk pods simultaneously (useful after a campaign send)
kubectl logs -n NAMESPACE -l app=listmonk --all-containers=true --follow

# ── Container Environment & Health ───────────────────────────────────────────

# List all environment variables inside the Listmonk container (confirm LISTMONK_* vars)
kubectl exec -n NAMESPACE POD_NAME -c listmonk -- env | grep LISTMONK

# Confirm the Cloud SQL Auth Proxy socket is present inside the container
kubectl exec -n NAMESPACE POD_NAME -c listmonk -- ls -la /cloudsql/

# Test the Listmonk health endpoint from inside the container
kubectl exec -n NAMESPACE POD_NAME -c listmonk -- \
  wget -qO- http://localhost:9000/api/health

# ── Services & Networking ─────────────────────────────────────────────────────

# Show the Listmonk Kubernetes Service and its external IP
kubectl get service -n NAMESPACE

# Describe the LoadBalancer service to see provisioned IP and port mappings
kubectl describe service SERVICE_NAME -n NAMESPACE

# ── Initialization Jobs ───────────────────────────────────────────────────────

# List all Jobs in the namespace (including the db-init job)
kubectl get jobs -n NAMESPACE

# Show the logs from the db-init job pod to confirm successful DB creation
kubectl logs -n NAMESPACE job/SERVICE_NAME-db-init

# ── Cloud SQL ─────────────────────────────────────────────────────────────────

# List Cloud SQL instances in the project
gcloud sql instances list \
  --project PROJECT_ID \
  --format="table(name,databaseVersion,region,state,ipAddresses[0].ipAddress)"

# Describe the Listmonk Cloud SQL instance
gcloud sql instances describe SQL_INSTANCE_NAME \
  --project PROJECT_ID \
  --format="yaml(name,databaseVersion,state,settings.backupConfiguration)"

# List databases on the Cloud SQL instance
gcloud sql databases list \
  --instance SQL_INSTANCE_NAME \
  --project PROJECT_ID

# List users on the Cloud SQL instance
gcloud sql users list \
  --instance SQL_INSTANCE_NAME \
  --project PROJECT_ID

# ── Secret Manager ────────────────────────────────────────────────────────────

# List all secrets with the listmonk deployment prefix
gcloud secrets list \
  --project PROJECT_ID \
  --filter="name:listmonk" \
  --format="table(name,createTime,replication.automatic)"

# Access the Listmonk admin password secret value (first login)
gcloud secrets versions access latest \
  --secret="secret-RESOURCE_PREFIX-listmonk-admin-password" \
  --project PROJECT_ID

# Check secret version status (confirm the latest version is ENABLED)
gcloud secrets versions list LISTMONK_DB_PASSWORD_SECRET_NAME \
  --project PROJECT_ID \
  --format="table(name,state,createTime)"

# ── GCS Storage ───────────────────────────────────────────────────────────────

# List GCS buckets created for this Listmonk deployment
gsutil ls -p PROJECT_ID | grep listmonk

# Show the contents of the Listmonk uploads bucket
gsutil ls gs://LISTMONK_UPLOADS_BUCKET_NAME/

# ── Resource Usage ────────────────────────────────────────────────────────────

# Show live CPU and memory usage for all pods in the namespace
kubectl top pods -n NAMESPACE

# Show node-level resource usage for the GKE Autopilot cluster
kubectl top nodes
```

---

## Configuration Pitfalls & Sensible Defaults

> Risk levels: **Critical** (data loss, full outage, security breach) — **High** (service unavailable or significant degradation) — **Medium** (degraded function or increased cost) — **Low** (minor impact).

| Variable | Sensible Default | Risk | Consequence of Incorrect Value |
|---|---|---|---|
| `project_id` | *(required)* | **Critical** | No default — deployment fails immediately. |
| `database_type` | `"POSTGRES_15"` | **Critical** | Listmonk only supports PostgreSQL. Changing to a MySQL variant causes Listmonk to fail at startup with a database driver error. All credential injection and connection string assembly assumes PostgreSQL. |
| `application_database_name` | `"listmonk"` | **Critical** | Immutable after deployment — changing this recreates the database and destroys all subscribers, campaigns, lists, and templates. |
| `application_database_user` | `"listmonk"` | **Critical** | Immutable after deployment — changing this recreates the user, invalidates the stored credential, and breaks Listmonk's database connection. |
| `container_port` | `9000` | **Critical** | Listmonk listens on port 9000. Changing this without matching the container's bound port causes all health probes to fail and the pod to enter a crash loop. |
| `health_check_config.type` / `startup_probe_config.type` | `"TCP"` | **Critical** | Both default to a TCP check on port 9000, not HTTP. Switching to `"HTTP"` against `/api/health` will fail every probe — that endpoint requires an authenticated session and returns 403 to the kubelet, causing a permanent restart loop. |
| `startup_probe_config.failure_threshold` | `30` | **High** | Listmonk runs schema migrations on first boot. Reducing this value below ~10 can cause Kubernetes to restart the pod before migrations complete, creating an infinite restart loop on fresh deployments. |
| `session_affinity` | `"ClientIP"` | **High** | Listmonk's campaign management interface stores state in-memory per process. Without `"ClientIP"` session affinity, the web UI loses campaign editing state on every page load that routes to a different pod replica. |
| `container_resources.memory_limit` | `"512Mi"` | **Medium** | Sufficient for small lists at rest. During bulk subscriber imports or large campaign sends, memory usage spikes. Increase to at least `"1Gi"` for lists above 50,000 subscribers. |
| `container_resources.cpu_limit` | `"1000m"` | **Medium** | Sufficient for normal Listmonk operation. High-frequency campaign sends to large lists are CPU-bound — consider increasing to `"2000m"` for active sending workloads. |
| `min_instance_count` | `1` | **High** | Setting to `0` enables scale-to-zero, which is not suitable for Listmonk. The campaign scheduler and bounce handler require a continuously running process. Cold starts during scale-up delay pending campaign sends. |
| `enable_nfs` | `false` | **Low** | Listmonk uses GCS Fuse for storage, not NFS. Enabling NFS unnecessarily provisions a Filestore instance and incurs additional cost without benefit for Listmonk. |
| `enable_redis` | `false` | **Low** | Listmonk does not use Redis. Enabling it without a valid `redis_host` may cause the module to attempt to connect to the NFS server IP on port 6379, generating connection errors if no Redis process is running there. |
| `application_version` | `"v6.2.0"` | **Medium** | Keep a fixed release in production. Moving to a newer release can upgrade the database at start, and this cannot be undone without a backup. |
| `backup_retention_days` | `7` | **Medium** | Too short for active mailing lists. A corrupted subscriber import or accidental list deletion may not be discovered within 7 days. Increase to 30+ days for production. |
| `enable_pod_disruption_budget` | `true` | **Medium** | Already enabled. Disabling allows all Listmonk pods to be terminated simultaneously during GKE node upgrades, causing a service interruption for in-progress campaign sends. |
| `pdb_min_available` | `"1"` | **Medium** | With a single replica, PDB prevents voluntary node drain indefinitely. Use at least 2 replicas in production to allow rolling maintenance without blocking cluster upgrades. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Critical** (GKE-specific) | Must use binary suffixes (`Gi`, `Mi`) when set. Bare integers are treated as bytes by Kubernetes and prevent all pods from being scheduled in the namespace. |
| `termination_grace_period_seconds` | `30` | **Medium** | Listmonk processes in-flight requests and may have active campaign send goroutines at shutdown. If Listmonk is mid-send on a large campaign batch, 30 seconds may not be enough to flush the queue. Consider increasing to `60` or `120` for large-volume sending workloads. |
| `enable_auto_password_rotation` | `false` | **Low** | Disabled by default. When enabled, rotation restarts all Listmonk pods. Schedule rotations during maintenance windows to avoid interrupting active campaign sends. |
| `enable_cloud_armor` | `false` | **Medium** | Without Cloud Armor, the Listmonk admin UI (`/`) is protected only by Listmonk's own authentication. Enable Cloud Armor and configure `admin_ip_ranges` for any publicly accessible production deployment. |

<!-- related-guides -->

## Related guides

- [Hands-on lab: Listmonk on GKE Autopilot](../labs/Listmonk_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Listmonk on Google Cloud Run](Listmonk_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [Listmonk Common Shared Configuration Module](Listmonk_Common.md) — the configuration shared by both deployment targets.
