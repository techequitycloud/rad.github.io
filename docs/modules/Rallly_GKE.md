---
title: "Rallly on GKE Autopilot"
description: "Configuration reference for deploying Rallly on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Rallly on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Rallly_GKE.png" alt="Rallly on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Rallly is an open-source, self-hosted meeting-scheduling and group-poll application —
a privacy-friendly alternative to Doodle — built with Next.js and Prisma. This module
deploys Rallly on **GKE Autopilot** on top of the [App_GKE](App_GKE.md) foundation,
which provisions and manages the shared Google Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services Rallly uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics common to
every GKE application — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor,
IAP, Binary Authorization, VPC Service Controls, backups, and the deployment
lifecycle — refer to the [App_GKE foundation guide](App_GKE.md) rather than repeating
them here.

---

## What Rallly costs on RAD, and how that compares

**Running Rallly in your own GCP project costs about $129.18/month in Google Cloud charges; RAD's module fee is a one-time 75 credits (or 67.5 credits in a RAD-managed project), covering setup and support -- not the ongoing cloud bill, which Google bills you directly in your own project or RAD meters hourly in credits in a RAD-managed one.**
If a lower running cost matters more than the deployment target, see the Cloud Run guide for the lower-cost option; otherwise, if you deploy into a RAD-managed project you can pause the whole thing for free when you are not using it -- see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below.

### What you pay on RAD

| | Your own project | RAD-managed project |
|---|---|---|
| Module fee | 75 credits, once | 67.5 credits, once (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | ~$129.18/month, billed to your own billing account at Google's list price | ~131 credits/day, metered hourly by RAD at list price plus margin |

**Why the two columns differ.** The RAD-managed figure includes the GKE cluster's management fee (about US$73 a month) and the project's shared foundation. In your own project, Google's free tier covers the management fee of one cluster per billing account, which the own-project figure assumes. It is estimated from Google's list prices, because there is not yet enough RAD-managed GKE history to measure it, so the deploy confirmation does not quote it. A second GKE application in the same RAD-managed project shares the cluster and adds only its own pods.

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| GKE Autopilot pod, 2x vCPU / 2 GiB | $72.16 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | $51.02 |
| Cloud NAT and networking | $5.00 |
| Cloud Storage (add-ons, backups) | $1.00 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~$73 |
| **Total** | **$129.18** |

### How it compares

- Rallly's own hosted Pro plan is **$6/seat/month, billed yearly** (source: https://rallly.co/pricing) -- a per-seat SaaS price rather than a flat hosting fee, so it only compares directly once you know your own seat count.
- Running it yourself on a bare VPS is still the cheapest cash option -- Hetzner CPX22 (2 vCPU/4GB) runs about **$24/month**, a DigitalOcean 2 vCPU/4GB Droplet is also **$24/month**, and a GCP Compute Engine e2-standard-2 (2 vCPU/8GB) is about **$49/month** -- plus the admin's own time for backups, security patches and upgrades, which RAD's managed Cloud SQL, Secret Manager and monitoring cover for you -- but RAD's price is never meant to beat a VPS, only to replace the admin time a VPS still needs.
- A scheduling and group-poll tool is used in bursts around planning a meeting, not continuously, so this running cost is what drives the bill far more than the module fee.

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

In your own project (or once you are past the 30-day restore window above), the alternative is to delete Rallly outright and redeploy it later. A redeploy costs the module fee again (builds are included) -- 75 credits.

Deleting saves money only once Rallly would otherwise sit unused long enough to clear that redeploy cost against its own daily running cost -- against the own-project total above, that works out to about 2 days or more. Most of the running cost here is usually the database; it stops only when nothing else in the project uses it, so deleting this app while something else shares the project saves only this app's own compute part.

**Keep data first:** nightly backups go to a bucket inside the deployment and are deleted with it, so copy the latest backup out before deleting if you want to keep it.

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

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; radmodules.dev/pricing for RAD's own fees and daily-credit estimates; https://cloud.google.com/resource-manager/docs/delete-restore-projects for the pause/restore mechanics; https://rallly.co/pricing for the named competitor's price.

## 1. Overview

Rallly runs as a single Next.js web workload. The deployment wires together a focused
set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Next.js pods, 1 vCPU / 2 GiB by default, horizontally autoscaled |
| Database | Cloud SQL for PostgreSQL 15 | Required — Rallly does not support MySQL or other engines |
| Email | SMTP relay (external) | Passwordless email login; provide your own SMTP host/credentials |
| Secrets | Secret Manager | Auto-generated `SECRET_PASSWORD` and `NEXTAUTH_SECRET`; optional `SMTP_PWD`; database password |
| Ingress | Cloud Load Balancing | External LoadBalancer Service, optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** The database engine is fixed by the shared
  application layer; selecting any other engine breaks startup. All Rallly state
  (polls, votes, comments, users) lives in this database.
- **`SECRET_PASSWORD` and `NEXTAUTH_SECRET` are generated automatically** and stored
  in Secret Manager. These keys must not be rotated after first boot without a
  maintenance window — rotating `SECRET_PASSWORD` invalidates previously encrypted
  data, and rotating `NEXTAUTH_SECRET` invalidates all active sessions and in-flight
  login links.
- **Rallly login is passwordless and email-based.** People sign in by
  receiving a verification link/code, so a working SMTP configuration is effectively
  required before anyone can log in. On this variant `smtp_host` is empty by default;
  set `smtp_host`, `smtp_user`, and `smtp_password` to enable email.
- **Registration is closed and the administrator is created for you.**
  `registration_open = false` sets `REGISTRATION_ENABLED = "false"`. On a site without
  accounts the job `rallly-first-admin` creates the administrator with the address in
  `admin_email`. Use an address you can read. Guests answer polls without an account.
- **The public base URL must be set for external access.** `NEXT_PUBLIC_BASE_URL` /
  `NEXTAUTH_URL` come from `base_url`. Set it to the external LoadBalancer or custom
  domain URL once known, so invite and login links resolve to the address users visit.
- **`Deployment` workload, stateless on disk.** `workload_type = Deployment` with no
  PVC — Rallly keeps all state in PostgreSQL, so pods are freely replaceable.
- **NFS and Redis are disabled.** Rallly needs no shared filesystem or cache; both are
  off by default (Redis is hard-wired off).
- **Migrations run on start.** The container's own `./docker-start.sh` runs
  `prisma migrate deploy` on every boot, so version upgrades apply schema changes
  without a separate migration step. The `db-init` job only provisions the empty
  database and role.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the Rallly workload

Rallly pods are scheduled on Autopilot, which bills for the CPU/memory the pods
actually request. Horizontal Pod Autoscaling sizes the deployment between the minimum
and maximum replica counts.

- **Console:** Kubernetes Engine → Workloads → select the Rallly workload to see pods,
  revisions, and events. Kubernetes Engine → Services & Ingress shows the external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type
(Deployment vs StatefulSet) are managed.

### B. Cloud SQL for PostgreSQL 15

Rallly stores all application data (polls, options, participants, votes, comments, and
user accounts) in a managed Cloud SQL for PostgreSQL 15 instance. Pods reach it
privately through the **Cloud SQL Auth Proxy** sidecar over loopback
(`enable_cloudsql_volume = true`); no public IP is exposed. On first deploy the
`db-init` Job creates the application database and role; Rallly then applies its own
Prisma schema on start.

- **Console:** SQL → select the instance for connections, backups, flags, and metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database (`rallly`), user (`rallly`), and the Secret Manager secret
holding the password are all surfaced in the [Outputs](#5-outputs). For the connection
model, automated backups, and password rotation, see [App_GKE](App_GKE.md).

### C. Email (SMTP)

Rallly sends login/verification and invitation emails through an external SMTP relay.
When `smtp_host` is set, the pod receives `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`,
`SMTP_SECURE`, and the `SMTP_PWD` secret. There is no managed Google email service —
supply your own (SendGrid, Mailgun, Gmail SMTP, etc.).

- **CLI (verify the injected settings in the running pod):**
  ```bash
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -E 'SMTP_|NEXT_PUBLIC_BASE_URL'
  ```

### D. Secret Manager

Two cryptographic secrets are generated automatically and stored in Secret Manager:
`SECRET_PASSWORD` (Rallly's data-encryption / session secret) and `NEXTAUTH_SECRET`
(signs NextAuth session tokens and email login links). A third, `SMTP_PWD`, is created
only when SMTP is configured. The database password is managed separately by the
foundation. Secrets are projected into the pod through the Secret Store CSI driver.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~rallly"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

The database password secret name is in the [Outputs](#5-outputs). See
[App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### E. Networking & ingress

By default the workload is exposed through an external Cloud Load Balancing IP
(`service_type = LoadBalancer`). A custom domain with a Google-managed certificate can
be enabled, and a static IP reserved so the address survives redeploys. Set `base_url`
to the external URL so Rallly's invite and login links match the address users visit.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and static IP details.

### F. Cloud Logging & Monitoring

Pod stdout/stderr flow to Cloud Logging; GKE and Cloud SQL metrics flow to Cloud
Monitoring. Optional uptime checks and alert policies are available.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Rallly Application Behaviour

- **First-deploy database setup.** An initialization Job runs `db-init.sh` using
  `postgres:15-alpine`. It connects through the Cloud SQL Auth Proxy and idempotently
  creates the application database and role, grants privileges, and then signals the
  proxy to shut down. It is configured with `max_retries = 3` and is safe to re-run.
- **Schema migrations on start.** Rallly's own `./docker-start.sh` runs
  `prisma migrate deploy` on every startup, so the schema is created on the first boot
  after `db-init` and upgrading the application version applies schema changes without
  a separate migration step.
- **`SECRET_PASSWORD` and `NEXTAUTH_SECRET` are immutable after first boot.** They are
  generated once and written to Secret Manager. Changing `SECRET_PASSWORD` invalidates
  previously encrypted data; changing `NEXTAUTH_SECRET` invalidates all active sessions
  and in-flight login links. Only rotate during a planned maintenance window.
- **Passwordless email login.** Rallly authenticates users via emailed verification
  links/codes. Without a working SMTP relay, users cannot receive login emails and
  effectively cannot sign in. Confirm SMTP settings in the running pod after deploy.
- **First sign-in.** Before the site is created, the job `rallly-first-admin` applies the
  database migrations and, if no account exists, adds the administrator. Set `admin_email` to
  an address you can read and configure the mail server, then choose **Login**, enter that
  address and type the code from the mail. With the default `admin@example.com` you cannot
  receive the code.
- **Adding people.** Registration is closed (`registration_open = false`). Set it to `true`
  and apply with **Update** to let people register, then set it back to `false`. Guests
  answer polls without an account either way.
- **Existing sites.** Accounts that exist keep working; only new registrations stop. The job
  adds no administrator to a site that already has an account.
- **Public base URL requires the external IP.** Set `base_url` (or `environment_variables`
  `NEXT_PUBLIC_BASE_URL`) to the external LoadBalancer or custom domain URL once the IP
  is assigned, so invite and login links resolve correctly:
  ```bash
  kubectl get svc <service-name> -n "$NAMESPACE" \
    -o jsonpath='{.status.loadBalancer.ingress[0].ip}'
  ```
- **Health path.** Startup and liveness probes target `/api/status` — Rallly's public,
  unauthenticated status endpoint. Allow time on first boot for the Prisma migration
  step (the default startup probe provides a 30-second initial delay plus a 20-retry,
  15-second-interval window).
- **Inspect job execution** (`db-init`, `rallly-first-admin`):
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<job-name>
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings
specific to or notable for Rallly are listed; every other input is inherited from
[App_GKE](App_GKE.md) with its standard behaviour and defaults.

### Group 2 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `rallly` | Base name for resources. Do not change after first deploy. |
| `application_version` | `latest` | Rallly image tag (`lukevella/rallly`); pin to a specific release in production. |
| `admin_email` | `admin@example.com` | Email address of the site's administrator. Rallly has no passwords: people sign in with a code sent by mail, so use an address you can read and set a mail server (smtp_host). On a site that has no account the module creates this administrator. (e.g., 'you@example.com') |
| `registration_open` | `false` | Whether visitors can create an account on Rallly themselves. Default false: only accounts that exist can sign in. Taking part in a poll needs no account and always works. Set to true to let people register. |

### Group 3 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `2000m` | CPU per pod; Rallly API operations and asset transformation benefit from at least 1 vCPU. |
| `memory_limit` | `2Gi` | Memory per pod. |
| `min_instance_count` | `0` | Minimum replicas. |
| `max_instance_count` | `3` | Maximum replicas; Rallly is stateless in Postgres and can scale horizontally. |
| `container_port` | `3000` | Rallly listens on port 3000. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar (loopback) for PostgreSQL. |
| `base_url` | `""` | Public URL for `NEXT_PUBLIC_BASE_URL` / NextAuth links. Set to the external LoadBalancer or custom domain URL. |

### Group 5 — Access, Ingress & Email

| Variable | Default | Description |
|---|---|---|
| `smtp_host` | `""` | SMTP relay hostname. A non-empty value provisions `SMTP_PWD` and injects the `SMTP_*` env vars. Required for email login. |
| `smtp_port` | `587` | SMTP port (587 STARTTLS, 465 SSL). |
| `smtp_user` | `""` | SMTP username — set this (with `smtp_password`) to enable email login. |
| `smtp_password` | `""` (sensitive) | SMTP password. Empty → an auto-generated secret is stored. |
| `smtp_secure_enabled` | `false` | Enable implicit TLS/SSL (true for port 465). |
| `mail_from` | `""` | Sender address for `NOREPLY_EMAIL` / `SUPPORT_EMAIL`. Empty → `noreply@rallly.local`. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | How the Kubernetes Service is exposed. |
| `workload_type` | `Deployment` | Deployment (stateless) — Rallly stores all state in PostgreSQL. |

### Group 11 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `db_name` | `rallly` | PostgreSQL database name. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `rallly` | Application database user. Password auto-generated in Secret Manager. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_type` | `POSTGRES_15` | Fixed — Rallly requires PostgreSQL 15. |

### Group 13 — Filesystem & Observability

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | NFS is off — Rallly needs no shared filesystem. |
| `startup_probe` | HTTP `/api/status`, 0s initial delay, 10 failures | Startup probe; allow for the first-boot Prisma migration. |
| `liveness_probe` | HTTP `/api/status` 60s delay | Liveness probe. |

### Group 20 — Redis Cache

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | Rallly uses no Redis; leave disabled. |

All other inputs follow standard [App_GKE](App_GKE.md) behaviour.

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
| `service_url` | URL to reach Rallly. |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` | Application database name. |
| `database_user` | Application database user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint (127.0.0.1 via the Auth Proxy) / port. |
| `storage_buckets` | Created Cloud Storage buckets (none by default for Rallly). |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `initialization_jobs` / `db_import_job` | Names of the setup (`db-init`, `rallly-first-admin`) and (optional) import jobs. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details (repo, trigger, registry). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | CI/CD GitHub details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `kubernetes_ready` | Whether the cluster/workload is ready. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_GKE](App_GKE.md) foundation engine, which validates values *and combinations* at plan time — `min_instance_count > max_instance_count`, IAP with no OAuth client id/secret, `enable_redis` without a `redis_host` or NFS, `enable_cloudsql_volume = true` with `database_type = NONE`. Invalid configuration fails the **plan** with a clear, named error before any resource is created, so most mistakes below are caught up front rather than at apply or runtime.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `SECRET_PASSWORD` (auto-generated) | Never rotate after first boot | Critical | Rotating it invalidates previously encrypted data and active sessions. |
| `NEXTAUTH_SECRET` (auto-generated) | Only rotate in a maintenance window | Critical | Rotating it invalidates all active sessions and in-flight email login links. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_type` | `POSTGRES_15` | Critical | Rallly supports only PostgreSQL 15; any other engine breaks startup. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. |
| `smtp_host` / `smtp_user` / `smtp_password` | Set to enable email | High | Without a working SMTP relay, login emails never send and users cannot sign in. |
| `admin_email` | An address you can read | High | Sign-in codes go to this address. With the default `admin@example.com` nobody can sign in as the administrator. |
| `registration_open` | `false` | High | While it is `true`, anyone who can reach the site and receive mail can create an account. |
| `base_url` | External LoadBalancer / custom domain URL | High | If left empty, invite and login links do not resolve to the address users visit. |
| `enable_cloudsql_volume` | `true` | High | The Auth Proxy sidecar is required for PostgreSQL connectivity; a plan-time guard blocks it with `database_type = NONE`. |
| `min_instance_count` / `max_instance_count` | `min ≤ max` | High | An inverted range creates a conflicting HPA configuration; the validation guard rejects it. |
| `enable_redis` | `false` | Medium | Rallly uses no Redis; enabling it without a `redis_host` or NFS is rejected by the validation guard. |
| `startup_probe` timing | Keep the generous default | Medium | Too tight a window can fail the probe during the first-boot Prisma migration. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |
| `restore_data_keys` | `{}` | Only at the first deployment of a site you restore into: the keys of the site that made the backup. See below. |

**Keys after a restore.** Part of what this application keeps depends on a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `SECRET_PASSWORD`: the secrets of webhooks and stored connection credentials. It is not in a backup. Each backup names it in its log. A restore does not stop for it: with another key everything else is there, only this is not. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { SECRET_PASSWORD = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_GKE guide, "Keys after a restore".

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary Authorization,
VPC-SC, backups, and image mirroring — see **[App_GKE](App_GKE.md)**. Rallly-specific
application configuration shared with the Cloud Run variant is described in
**[Rallly_Common](Rallly_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Rallly on GKE Autopilot](../labs/Rallly_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Rallly on Google Cloud Run](Rallly_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [Rallly Common — Shared Application Configuration](Rallly_Common.md) — the configuration shared by both deployment targets.
