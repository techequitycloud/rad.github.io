---
title: "Supabase on GKE Autopilot"
description: "Configuration reference for deploying Supabase on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Supabase on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Supabase_GKE.png" alt="Supabase on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Supabase is an open-source Firebase alternative — a full backend-as-a-service built
on PostgreSQL. It provides a PostgreSQL 15 database with the pgvector extension,
real-time subscriptions, GoTrue authentication, PostgREST REST APIs, an S3-compatible
storage service, and an admin Studio dashboard, all behind a **Kong API gateway**. This
module deploys Supabase on **GKE Autopilot** on top of the
[App_GKE](App_GKE.md) foundation, which provisions and manages the shared Google
Cloud and Kubernetes infrastructure.

> **GKE only.** Supabase is available in the GKE variant only. Its multi-service
> architecture (Kong gateway, GoTrue, PostgREST, Realtime, Storage, Studio) requires
> persistent connections and Kubernetes primitives that Cloud Run does not support.

This guide focuses on the cloud services Supabase uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics that are
common to every GKE application — Workload Identity, ingress, autoscaling, CI/CD,
Cloud Armor, IAP, Binary Authorization, VPC Service Controls, backups, and the
deployment lifecycle — refer to the [App_GKE foundation guide](App_GKE.md) rather
than repeating them here.

---

## What Supabase costs on RAD, and how that compares

**Supabase on RAD's GKE Autopilot module costs about US$212 a month in a Google Cloud project you own, plus a one-time 110-credit module fee (US$11, or 99 credits in a RAD-managed project, 10% lower).** There is no Cloud Run variant — Supabase's multi-service architecture (Kong gateway, GoTrue, PostgREST, Realtime, Storage, Studio) needs persistent connections and Kubernetes primitives Cloud Run does not provide — so GKE Autopilot is the only way RAD deploys it. If you only need Supabase occasionally — a prototype backend, an evaluation before committing — a RAD-managed project can be deleted instead of paying for it to sit idle, and restored within 30 days if Google can recover it (not guaranteed, so keep your own backups). See **Pause it for free**, below. Figures are as at 8 October 2026, except the running costs, updated 22 December 2026; sources are listed at the end of this section.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 110 credits (US$11 at the top-up price) | 99 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$212 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **146 credits a day**, about 4,380 a month (about US$438 at the top-up price; an estimate for all nine containers, including the cluster fee) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

**Why the two columns differ.** The RAD-managed figure includes the GKE cluster's management fee (about US$73 a month) and the project's shared foundation. In your own project, Google's free tier covers the management fee of one cluster per billing account, which the own-project figure assumes. It is estimated from Google's list prices, because there is not yet enough RAD-managed GKE history to measure it, so the deploy confirmation does not quote it. A second GKE application in the same RAD-managed project shares the cluster and adds only its own pods.

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database and network are shared by every application in the project, so a second application does not add a second set of them.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod: Kong gateway, 1x vCPU / 2 GiB | US$39.68 |
| GKE Autopilot pod: Supabase's own PostgreSQL 15, 1x vCPU / 2 GiB | US$39.68 |
| Seven GKE Autopilot pods, 0.5x vCPU / 512 MiB each: auth, REST, realtime, storage, image proxy, metadata and Studio | US$126.28 |
| Cloud NAT and networking | US$5.00 |
| Cloud Storage (add-ons, backups) | US$1.00 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **about US$212** |

**All nine containers run all the time.** Each keeps one replica, so nothing here scales to zero.

**No Cloud SQL database is needed.** Supabase runs its own PostgreSQL inside the cluster. Before 22 December 2026, RAD
also created a shared Cloud SQL instance (about US$51 a month) in the project, which Supabase never used. An existing
project keeps that instance, and Google keeps billing it. Traffic, the external load balancer's forwarding rule and
the two 10 GiB disks for the database and the uploaded files (about US$2 a month together) are extra.

### How it compares

- Supabase's own hosted cloud is the obvious comparison, since it's the same open-source project run by its own maintainer. **Free** is $0/month (2 active projects, 500 MB database, projects pause after a week of inactivity); **Pro** starts at **$25/month** (includes a $10 compute credit); **Team** starts at **$599/month** for SOC2/ISO compliance and SLAs (source: [supabase.com/pricing](https://supabase.com/pricing)). RAD's own-project figure sits well above the Pro plan's starting price, but you get a dedicated instance in your own GCP project rather than a shared, usage-metered one.
- A self-managed comparison: Hetzner CPX22 (2 vCPU/4GB) runs about $24/month, a DigitalOcean 2 vCPU/4GB Droplet is the same $24/month, and a GCP Compute Engine e2-standard-2 (2 vCPU/8GB) is about $49/month — cheaper, but running the whole Supabase stack (gateway, auth, realtime, storage, Postgres) yourself on one of those means operating all of it by hand.
- Supabase's six services together are a heavier footprint than most apps on RAD, which is reflected in the daily managed-project credit figure — the running cost here, not the module fee, is what actually drives the bill.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Supabase runs in a project RAD manages for you, deleting the whole project unlinks its billing first, then asks Google to delete the project outright — Google's own 30-day recoverable soft delete. Unlike deleting one module, this does not tear down Cloud SQL or the compute resource one by one: the whole project simply stops, and nothing is charged while it waits, because billing is already unlinked.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

Restoring, within 30 days and only by the project's owner, asks Google to undelete the project and reattaches its billing account, then asks you to run Update on each deployment to confirm everything came back. Because nothing was individually destroyed, that Update finds the same resources already there — it is a check, not a rebuild, and an Update never charges the module fee again. Updates are included in the price (5 a month for each deployment), so a restore normally costs no credits.

What this needs: you must own the project (not one RAD only manages billing for), you must restore it yourself within 30 days — after that Google deletes it for good — and restoring is admitted like creating a new project, so your purchased credit balance must still clear the tier's floor (100 credits for the sandbox tier most study/demo use fits). Google says most services are fully working again within 36 hours of a restore.

**Backups of the tables and files.** Supabase keeps its tables and the uploaded files on disks of their own in the cluster, which survive restarts and updates but are deleted with the deployment. RAD's scheduled backup takes a snapshot of each disk every night, one shortly after the other, and stores an archive of it in the backups bucket, together with a copy of the module's Cloud Storage buckets. That bucket lies in the same project: to keep a backup beyond the project, copy it elsewhere before deleting. A restore goes into a new deployment (`enable_backup_import`, Group 17).

### Pay only while you use it, the other way: delete and redeploy

In your own project, or once the 30-day restore window has passed, the alternative is to delete Supabase outright and redeploy it later. A redeploy costs the module fee again (builds are included) — 110 credits (US$11.00) in your own project, or 99 credits in a RAD-managed one.

Deleting saves money only once Supabase would otherwise sit unused long enough to clear that redeploy cost against its own daily running cost — against the own-project total above (about US$7.05 a day), that works out to about 2 days or more, or about 1 day or more in a RAD-managed one (146 credits a day). Most of the running cost here is Supabase's own nine containers (about US$206 a month), and that part stops as soon as you delete it.

Keep data first: RAD does not back up Supabase's own database, so export anything you want to keep before deleting.

### Lab sessions and Managed Environments

- **Lab sessions, for training:** a trainer runs a session for a class. Each participant gets the app in their own Google Cloud project for 15 minutes to 24 hours, within an allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place, or each participant pays for their own. Everything is deleted when the session ends and unused credits go back to the trainer.
- **Managed Environments, for consultancies:** a partner runs the app for a client from a ring-fenced wallet it funds, and settles with the client directly. If the wallet runs low, billing pauses and the data is kept, so nobody receives an unexpected charge. At the end the partner hands the project over and the deployments become the client's own.
- Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES and ZAR, by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; [radmodules.dev/pricing](https://radmodules.dev/pricing) for RAD's own fees and daily-credit estimates; [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanics; [supabase.com/pricing](https://supabase.com/pricing) for Supabase's own hosted cloud plans.

## 1. Overview

The Supabase deployment runs a Kong API gateway as the primary GKE workload, fronting
a set of Supabase microservices. It wires together the following Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| API gateway (compute) | GKE Autopilot | Kong gateway pods, 1 vCPU / 2 GiB by default, horizontally autoscaled |
| Microservices | GKE Autopilot (additional services) | GoTrue auth, PostgREST, Realtime, Storage API, Studio — each a separate Deployment |
| Database | GKE Autopilot (in-namespace `supabase/postgres`) | Required — Supabase is PostgreSQL-native. Not Cloud SQL: `main.tf` sets `database_type = "NONE"` on the foundation and runs `supabase/postgres` as an additional service |
| Object storage | Cloud Storage | A dedicated `storage`-suffixed bucket for file uploads |
| Secrets | Secret Manager | JWT signing secret (auto-generated), anon key, service role key, publishable key, secret key, and secret_key_base |
| Ingress | Cloud Load Balancing | External LoadBalancer, optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** The database engine is fixed; using any other engine
  breaks startup.
- **Kong runs in declarative (database-less) mode.** Routing is defined in
  `/home/kong/kong.yml` baked into the container image — no Kong database is needed.
- **The keys are made for you.** Leave `jwt_secret`, `anon_key` and `service_role_key` empty: the module
  makes a signing secret and two keys that fit it, and stores all three in Secret Manager. The example secret
  from Supabase's documentation is refused, because everybody knows the key that goes with it.
- **The in-namespace Postgres superuser password is auto-generated.** Like the
  Realtime `SECRET_KEY_BASE`/`DB_ENC_KEY`, it's a `random_password` with no
  corresponding input variable — not user-supplied, and internal-only (ClusterIP,
  never exposed).
- **pgvector ships with the database image.** `pgcrypto`, `uuid-ossp`, and `pgvector`
  come with `supabase/postgres`, so Supabase's AI/embedding features work out of the
  box; the foundation's own extension jobs are disabled (`enable_postgres_extensions`
  is overridden to `false` in `main.tf`) because they target Cloud SQL.
- **Image mirroring is always on.** Kong and sidecar images are mirrored into
  Artifact Registry on every apply to avoid Docker Hub rate limits.
- **Session affinity is `None`.** Kong is stateless; sticky routing is not required
  at the gateway level.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — Kong gateway and Supabase microservices

The primary GKE workload runs the Kong API gateway on port 8000. Kong routes all
incoming requests to the Supabase microservices by path prefix:

| Path prefix | Target service | Port |
|---|---|---|
| `/auth/v1/*` | GoTrue (authentication) | 9999 |
| `/rest/v1/*` | PostgREST (REST API) | 3000 |
| `/realtime/v1/*` | Realtime (WebSocket) | 4000 |
| `/storage/v1/*` | Storage API | 5000 |

Additional Supabase services (GoTrue, PostgREST, Realtime, Storage, Studio) are
deployed as separate Kubernetes Deployments in the same namespace via
`additional_services`.

- **Console:** Kubernetes Engine → Workloads → select a workload to see pods, events,
  and metrics. Kubernetes Engine → Services & Ingress shows the external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload
type (Deployment vs StatefulSet) are managed.

### B. PostgreSQL 15 — in-namespace `supabase/postgres`

Supabase stores all application data in a `supabase/postgres` Deployment running in
the same namespace (a ClusterIP service, never exposed externally) — **not** Cloud
SQL, and with no Auth Proxy involved. On first deploy the `db-init` job connects to
it as `supabase_admin` and sets the service-role passwords, creates the Supabase
schemas, and applies the `public`-schema grants.

The data lies on a disk of its own (`stateful_pvc_size`, 10 GiB by default), mounted at
`/var/lib/postgresql/disk`, and survives restarts and updates. The key with which Supabase Vault
encrypts secrets (`pgsodium_root.key`) lies on the same disk: a copy of the tables without that
file cannot read the saved secrets.

> **Sites installed before this change.** Their database lay inside the container and was lost at
> every restart. The update gives the site a new, **empty** database (`<service-name>-db`; before,
> `<service-name>-postgres`). Export what you want to keep first, and import it after the update:
>
> ```bash
> kubectl exec -n "$NAMESPACE" deploy/<service-name>-postgres -- sh -c \
>   'PGPASSWORD="$POSTGRES_PASSWORD" pg_dump -h localhost -U supabase_admin -d postgres -n public' > public.sql
> ```
>
> ```bash
> # After the update. One message, 'schema "public" already exists', is expected.
> kubectl exec -i -n "$NAMESPACE" deploy/<service-name>-db -- sh -c \
>   'PGPASSWORD="$POSTGRES_PASSWORD" psql -h localhost -U supabase_admin -d postgres' < public.sql
> ```
>
> This brings back the tables of `public` with their indexes, policies and grants. Accounts and uploaded
> files have their records in the `auth` and `storage` schemas, which it leaves out: people sign up
> again, and a table that refers to `auth.users` gives errors for rows of accounts that are gone.

- **Console:** Kubernetes Engine → Workloads → the `<service-name>-db` Deployment.
- **CLI:**
  ```bash
  kubectl get deploy,svc,pvc -n "$NAMESPACE" | grep -- -db
  kubectl exec -n "$NAMESPACE" deploy/<service-name>-db -- \
    psql -U supabase_admin -d postgres -c '\dn'
  ```

For the foundation's own (unused here) Cloud SQL connection model, backups, and
password rotation, see [App_GKE](App_GKE.md).

### C. Cloud Storage

A dedicated **Cloud Storage** bucket (declared with `name_suffix = "storage"`) is
provisioned for Supabase file uploads. The workload service account is granted access automatically.
Public-access prevention is set to `inherited` so bucket-level ACLs can be used for
serving objects.

- **Console:** Cloud Storage → Buckets.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<storage-bucket>/        # bucket name is in the Outputs
  ```

See [App_GKE](App_GKE.md) for CMEK options and GCS Fuse mounts.

### D. Secret Manager — JWT credentials and keys

Supabase authentication is built on JWTs. Six secrets are stored in Secret Manager:

| Secret suffix | Content | Notes |
|---|---|---|
| `-jwt-secret` | 32-char JWT signing secret | Made by the module if `jwt_secret` is empty |
| `-anon-key` | Public anonymous JWT | Made by the module if the input is empty |
| `-service-role-key` | Service role JWT | Made by the module if the input is empty |
| `-publishable-key` | Publishable (anon) opaque API key | Placeholder if not provided |
| `-secret-key` | Server-side opaque API key | Placeholder if not provided |
| `-key-base` | 64-char `secret_key_base` for Realtime/Supavisor | Auto-generated if `secret_key_base` is empty |

The database password is generated and managed separately by the foundation; its
secret name is reported in the Outputs (`database_password_secret`).

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  # Retrieve the JWT signing secret:
  gcloud secrets versions access latest --secret=<prefix>-jwt-secret --project "$PROJECT"
  # Update the anon key after generating a signed JWT:
  echo -n "<signed-anon-jwt>" | gcloud secrets versions add <prefix>-anon-key \
    --data-file=- --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### E. Networking & ingress

By default the Kong gateway is exposed through an external Cloud Load Balancing IP.
A custom domain with a Google-managed certificate can be enabled, and a static IP can
be reserved so the address survives redeploys.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains and static IP
details.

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

## 3. Supabase Application Behaviour

- **First-deploy database setup.** The `db-init` job connects to the in-namespace
  `supabase/postgres` service as `supabase_admin` and idempotently sets LOGIN
  passwords on the service roles the image leaves password-less (`authenticator`,
  `supabase_auth_admin`, `supabase_storage_admin`), creates the `auth`, `storage`,
  `_realtime`, and `realtime` schemas with their grants, and sets the
  `app.settings.jwt_secret`/`jwt_exp` database GUCs. It runs non-blocking
  (`execute_on_apply = false`) with its own `pg_isready` wait loop, because the
  foundation creates initialization jobs before additional services. It is safe to
  re-run.
- **Reading the keys.** `gcloud secrets versions access latest --secret=<prefix>-anon-key` gives the key for apps
  and browsers, `<prefix>-service-role-key` the one for servers. Never put the second into an app or a page. To
  use keys of your own, set all three inputs together; a changed value in Secret Manager alone does not reach the
  services. Never paste the signing secret into a website.
- **JWT credentials are immutable as a set.** The `jwt_secret`, `anon_key`, and
  `service_role_key` must always be regenerated together. Changing the JWT secret
  while leaving derived keys unchanged invalidates all issued tokens immediately.
- **Kong is stateless.** The gateway reads routing from the declarative `kong.yml`
  baked into the image. No Kong database is used.
- **Health probes are TCP, not HTTP `/health`.** The `startup_probe`/`liveness_probe`
  (and `startup_probe_config`/`health_check_config`) variables all declare an HTTP
  `GET /health` default, but `kong.yml`'s DB-less declarative config defines no
  `/health` route (only `/rest/v1`, `/auth/v1`, `/realtime/v1`, `/storage/v1`,
  `/pg`, and `/` for Studio) — an HTTP probe against it would 404. `main.tf`
  unconditionally overrides the deployed Kong container's startup and liveness
  probes to **TCP** on the container port, regardless of what these variables are
  set to. The startup probe still allows ~5 minutes (`15 s initial delay × 30
  failures × 10 s period`) for first-boot database setup to complete.
- **Realtime uses PostgreSQL LISTEN/NOTIFY.** No Redis is required for the core
  Supabase stack; `enable_redis` defaults to `false`.
- **Realtime is reached at `/realtime/v1/`.** The client libraries of Supabase build this address
  themselves from the address of the site and the `anon` key. Messages between clients work at once.
  To receive the changes of a table, add it to the publication first:
  `alter publication supabase_realtime add table public.my_table;`

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Supabase are listed; every other input is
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
| `application_name` | `supabase` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `Supabase` | Friendly name shown in the Console. |
| `application_description` | _(set)_ | Workload description annotation. |
| `application_version` | `2.8.1` | Kong gateway image version tag. Pin to a tested version; avoid `latest` in production. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_resources` | `1000m` / `2Gi` | CPU limit and memory limit for the Kong gateway container. Raise CPU to `2000m` for production traffic. |
| `min_instance_count` | `1` | Minimum Kong pod replicas. Keep ≥ 1 — cold starts disrupt OAuth redirect flows. |
| `max_instance_count` | `3` | Maximum Kong pod replicas (autoscaler ceiling). |
| `container_port` | `8000` | Kong HTTP proxy port. |
| `enable_cloudsql_volume` | `false` | Cloud SQL Auth Proxy sidecar. Not used by Supabase — every service connects to the in-namespace `supabase/postgres` directly. |
| `enable_vertical_pod_autoscaling` | `false` | Let Autopilot tune resource requests automatically. |
| `container_image_source` | `custom` | Image source mode. `custom` builds via Cloud Build from `Supabase_Common/scripts/Dockerfile`. |
| `enable_image_mirroring` | `true` | Always enabled — Kong is mirrored from Docker Hub into Artifact Registry. |

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. Core Kong/Supabase values are set automatically. |
| `secret_environment_variables` | `{}` | Additional Secret Manager references injected as env vars. |
| `jwt_secret` | `""` | Signing secret, 32 characters or more. Empty: the module makes one. **Do not change it after the first deploy.** |
| `anon_key` | `""` | Key for apps and browsers. Empty: the module makes one that fits the secret. |
| `service_role_key` | `""` | Key with full database access. Empty: the module makes one. **Never expose in client code.** |
| `publishable_key` | `""` | Publishable (anon) opaque API key for newer Supabase clients. Placeholder if empty. |
| `supabase_secret_key` | `""` | Server-side opaque API key for newer Supabase clients. Placeholder if empty. |
| `secret_key_base` | `""` | 64-char internal encryption secret for Realtime/Supavisor. Auto-generated if empty. |
| `site_url` | `""` | Address of your own app, where people land after signing in or after a link in a mail. Empty: this site's address. |
| `api_external_url` | `""` | Address in links in mails and for sign-in through a provider. Empty: this site's address. |
| `supabase_public_url` | `""` | Address of this Supabase site. Empty: the one the module gives it. |
| `jwt_expiry` | `3600` | JWT expiry in seconds for GoTrue-issued tokens. |
| `pgrst_db_schemas` | `public,storage,graphql_public` | PostgreSQL schemas exposed by PostgREST. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | How the Kong Service is exposed externally. |
| `session_affinity` | `None` | Kong is stateless; sticky routing not required. |
| `workload_type` | `null` | Defaults to `Deployment`. |
| `gke_cluster_name` | `""` | GKE cluster name. Leave empty for auto-discovery. |
| `namespace_name` | `""` | Kubernetes namespace. Leave empty to auto-generate. |
| `termination_grace_period_seconds` | `60` | Seconds before SIGKILL after SIGTERM. |
| `enable_network_segmentation` | `false` | Create Kubernetes NetworkPolicy resources. |

### Group 7 — StatefulSet

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Enable PVC templates in the StatefulSet. Applies to the Kong gateway only, which holds no state. The database and the uploaded files always have a disk of their own: see section 2.B. |
| `stateful_pvc_size` | `10Gi` | Size of the database's disk and of the disk for uploaded files. |

### Group 8 — Resource Quota

| Variable | Default | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Cap namespace CPU/memory/object counts. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Must use binary units (`4Gi`, `8192Mi`)** — bare integers are read as bytes and block all pod scheduling. |

### Group 9 — Reliability Policies

| Variable | Default | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protect availability during node upgrades. |
| `pdb_min_available` | `1` | Raise `min_instance_count` above 1 if you need eviction headroom. |
| `enable_topology_spread` | `false` | Spread pods across zones. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe_config` | HTTP `/health`, 30 s initial delay, 18 failures | **Ignored.** `main.tf` hardcodes the deployed Kong startup probe to TCP; see §3. |
| `health_check_config` | HTTP `/health`, 60 s initial delay, 3 failures | **Ignored.** `main.tf` hardcodes the deployed Kong liveness probe to TCP; see §3. |
| `uptime_check_config` | disabled | Optional Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Optional metric alert policies. |

### Group 11 — Workload Automation

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty to use the built-in `db-init` job. |
| `cron_jobs` | `[]` | Scheduled cluster tasks (e.g. database cleanup routines). |
| `additional_services` | `[]` | **Supabase microservices** (GoTrue, PostgREST, Realtime, Storage API, Studio) deployed as additional Kubernetes Deployments in the same namespace. Each entry specifies `name`, `image`, `port`, resource limits, environment variables, and probe configuration. |

### Group 12 — CI/CD & GitHub Integration

Standard App_GKE Cloud Build / Cloud Deploy integration — see
[App_GKE](App_GKE.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`,
`enable_binary_authorization`, `binauthz_evaluation_mode`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | NFS is not needed for Supabase; storage is handled by GCS. Enabling it adds unnecessary cost. |
| `nfs_mount_path` | `/var/lib/storage` | Mount path if NFS is enabled. |

### Group 14 — Cloud Storage & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provision the `storage`-suffixed bucket. |
| `storage_buckets` / `gcs_volumes` | _(set by Common)_ | Additional buckets / GCS Fuse mounts. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 16 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `NONE` | Leave at `NONE`: PostgreSQL runs in-namespace rather than on Cloud SQL. Any other value makes RAD create a Cloud SQL instance that Supabase does not use. |
| `application_database_name` | `postgres` | Database name. Immutable after first deploy. |
| `application_database_user` | `supabase_admin` | Application user. Immutable after first deploy. |
| `enable_postgres_extensions` | `false` | Installs extensions on a Cloud SQL database. Not used: `pgcrypto`, `uuid-ossp` and `pgvector` ship in the `supabase/postgres` image. |
| `postgres_extensions` | `["pgcrypto","uuid-ossp","pgvector"]` | Extension list. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` | `false` | Zero-downtime DB password rotation. |

### Group 17 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron (UTC) of the CronJob `SERVICE-files-export`. It archives the database's disk as `backups/backup-TIME.tar.gz` and the disk of the uploaded files as `disk-backups/storage/backup-TIME.tar.gz`, from snapshots, and copies the module's Cloud Storage buckets to `files/<bucket>/` in the backups bucket. The database is as after a power cut at that moment; PostgreSQL repairs it when it starts. |
| `backup_retention_days` | `7` | Days a backup job keeps its archives. The copy of the buckets in `files/` is never pruned. |
| `enable_backup_import` / `backup_source` / `backup_file` | restore options | Restores both disks and the buckets into a new site, before the services start. Copy the folders `backups/`, `disk-backups/` and `files/` of the old backups bucket into the new one first. The database takes the new site's password by itself. Set `jwt_secret`, `anon_key` and `service_role_key` to the values of the old site if applications outside use its keys; with other values they get new keys and their users sign in again. |

**The backup holds the key of Supabase's vault.** Secrets saved in the vault are encrypted with a key that Supabase keeps
on the disk of the database (`pgsodium_root.key`), so the key and the encrypted secrets are in the same archive. This is on
purpose: without the key a restored site could not read its vault. It also means that whoever can read the archive can
read every secret in the vault, beside the tables and the accounts. Give read access to the backups bucket only to people who may administer the
site, and protect every copy of an archive in the same way.

### Group 18 — Custom SQL Scripts

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — run SQL from a GCS bucket after provisioning. See
[App_GKE](App_GKE.md).

### Group 19 — Custom Domain, Static IP & Networking

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provision Ingress for custom hostnames + managed certificate. |
| `application_domains` | `[]` | Hostnames to serve. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |
| `network_tags` | `[]` | Network tags applied to GKE nodes and pods. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |

### Group 20 — Identity-Aware Proxy (IAP)

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in in front of the Kong gateway. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Required when IAP is enabled (sensitive). |
| `iap_support_email` | `""` | Shown on the OAuth consent screen. Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

> A person allowed into one app with IAP also passes the Google sign-in of the other apps with IAP in the same project:
> have only one per project, or the same people in all. More in [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Group 21 — Cloud Armor

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attach a Cloud Armor (WAF) policy to the Ingress backend. |
| `admin_ip_ranges` | `[]` | CIDRs allowed privileged access. |
| `cloud_armor_policy_name` | `default-waf-policy` | Policy name. |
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
| `service_name` | Kubernetes Service name (Kong gateway). |
| `namespace` | Namespace the workload runs in. |
| `service_cluster_ip` | In-cluster ClusterIP. |
| `stage_service_cluster_ips` | Map of ClusterIPs for stage-specific services. |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `service_url` | URL to reach the Supabase API via the Kong gateway. |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` | Application database name (`postgres`). |
| `database_user` | Application database user (`supabase_admin`). |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint (127.0.0.1 via Auth Proxy) / port. |
| `storage_buckets` | Created Cloud Storage buckets. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed Kong image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `initialization_jobs` / `db_import_job` | Names of the setup and (optional) import jobs. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details. |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Connected repo. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Build pipeline. |
| `kubernetes_ready` | Whether the cluster/workload is ready. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |
| `admin_password_secret` | Secret Manager secret with the generated password of the dashboard, Supabase Studio (user name: supabase). |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `jwt_secret` | auto-generated or fixed at first deploy | Critical | Changing it post-deploy invalidates every issued JWT; all client connections break. `anon_key` and `service_role_key` must be regenerated together. |
| `anon_key` / `service_role_key` | leave empty, or signed JWTs | Critical | A key that is not signed with `jwt_secret` gives 401 on every call. Set all three together or none. |
| `enable_cloudsql_volume` | `false` | Low | Inert for Supabase — GoTrue, PostgREST, Realtime and Storage all connect to the in-namespace `supabase/postgres` over their own `postgres://` URLs, not through the Auth Proxy. |
| `database_type` | `NONE` | Medium | Any other value makes RAD create a Cloud SQL instance (about US$51 a month) that Supabase never uses: PostgreSQL 15 runs as an in-namespace `supabase/postgres` service. |
| `application_database_name` / `_user` | set once | Critical | Immutable after first deploy; renaming recreates the DB/user and destroys data. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. |
| `quota_memory_requests` / `_limits` | binary units (`4Gi`) | Critical | Bare integers are bytes and block all pod scheduling. |
| `enable_postgres_extensions` | `false` | Low | Overridden to `false` in `main.tf` (the foundation's extension jobs target Cloud SQL, which this module does not use); the extensions ship inside the `supabase/postgres` image. |
| `min_instance_count` | `1` | High | Setting to `0` allows scale-to-zero; Kong cold starts take 15–30 s and disrupt OAuth redirect flows. |
| `container_resources` CPU | `2000m` for production | High | Insufficient CPU causes elevated latency and 504 timeouts under load. |
| `container_resources` memory | `2Gi` minimum | High | Too little memory causes OOM kills under concurrent load. |
| `startup_probe_config` / `startup_probe` | inert — `main.tf` hardcodes the deployed probe to TCP (`failure_threshold=30`, `period_seconds=10`, ~5 min) | High | Setting these variables has no effect on the deployed Kong container; do not rely on them to extend first-boot tolerance — see §3. |
| `site_url` | the address of your app | Medium | Empty means this Supabase site, so people who sign in or follow a link in a mail land there and not in your app. |
| `application_version` | pinned (not `latest`) | Medium | Pulling `latest` risks Kong versions incompatible with the bundled declarative config. |
| `enable_nfs` | `false` | Low | NFS is unnecessary for Supabase; enabling it adds Filestore cost and a dependency that can delay provisioning. |
| `enable_redis` | `false` | Medium | Redis is optional. If set to `true`, `redis_host` must point to a reachable endpoint; an unreachable host causes Kong startup timeouts. |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity,
autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_GKE](App_GKE.md)**. Supabase-specific application configuration shared
across secrets, the Kong image build, and the database init job is described in
**[Supabase_Common](Supabase_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Supabase on GKE Autopilot](../labs/Supabase_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Supabase Common — Shared Application Configuration](Supabase_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [Hasura on Google Cloud Run](Hasura_CloudRun.md), [Directus on Cloud Run](Directus_CloudRun.md), [Meilisearch on GKE Autopilot](Meilisearch_GKE.md) in the **Application Backend Services** solution.
