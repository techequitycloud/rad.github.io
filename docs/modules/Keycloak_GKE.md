---
title: "Keycloak on GKE Autopilot"
description: "Configuration reference for deploying Keycloak on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# Keycloak on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Keycloak_GKE.png" alt="Keycloak on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

Keycloak is an open-source identity and access management platform providing
single sign-on (SSO), OAuth 2.0/OIDC, SAML 2.0, social login, user federation
(LDAP/Active Directory), and fine-grained authorization — a self-hosted
alternative to Auth0/Okta with no per-user fees. This module deploys Keycloak
on **GKE Autopilot** on top of the [App_GKE](App_GKE.md) foundation, which
provisions and manages the shared Google Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services Keycloak uses and how to explore and
operate them from the Google Cloud Console and the command line. For the
mechanics that are common to every GKE application — Workload Identity,
ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC
Service Controls, backups, and the deployment lifecycle — refer to the
[App_GKE foundation guide](App_GKE.md) rather than repeating them here.

---

## What Keycloak costs on RAD, and how that compares

**Keycloak on RAD's GKE Autopilot module costs about US$136 a month in a Google Cloud project you own, plus a one-off 175-credit (US$17.50) module fee.** GKE suits Keycloak that must stay available and scale across pods; for the lowest cost, the [Cloud Run module](Keycloak_CloudRun.md) runs the same Keycloak for about US$85 a month. If you only need it occasionally — a course project, a demo tenant, a short-lived environment — a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that US$136 becomes a few dollars a month instead. See **Pause it for free**, below.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 175 credits (US$17.50 at the top-up price) | 157.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$136 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **135 credits a day**, about 4,050 a month (about US$405 at the top-up price; estimated from Google list prices, and including the cluster fee) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project
RAD manages, the database, file server and network are shared by every
application in the project, so a second application does not add a second
database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| GKE Autopilot pod, 2x vCPU / 4 GiB | US$79.35 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | US$51.02 |
| Cloud NAT and networking | US$5.00 |
| Cloud Storage (add-ons, backups) | US$1.00 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **about US$136** |

### How it compares

- **No vendor sells hosted Keycloak itself at a published price.** Managed SSO SaaS (Auth0, Okta) solve the same problem but are a different product with per-monthly-active-user pricing, so we don't quote one here.
- **Sized to the GKE pod's 2 vCPU/4 GiB, a Compute Engine e2-standard-2** (2 vCPU/8 GB, about US$49/month) or a larger VPS gets closer in cash terms — but, again, you run the OS, Postgres, backups and patches yourself, and GKE's management fee is waived while this is your only such cluster.
- **RAD's cost doesn't grow per federated client application**, unlike a per-MAU identity SaaS.
- Or see the [Cloud Run guide](Keycloak_CloudRun.md) for the lower-cost option.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If Keycloak runs in **a project RAD manages for you**, you have a second option that
goes well beyond scaling to zero: **delete the whole project, and restore it within
30 days for close to nothing.** This suits Keycloak you only need occasionally — a
course project, a demo, a short-lived evaluation — far better than running it
continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then
  asks Google to delete the project. Google does not remove the project
  immediately: it keeps it, recoverable, for 30 days. Because billing is already
  unlinked, nothing is charged while it waits. Unlike deleting one module, this does
  not tear down Cloud SQL or Keycloak's own compute one by one — the whole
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
- **One real gap: the backup bucket does not survive.** Keycloak's nightly backups are
  written to a bucket inside the project, and that bucket keeps deleted objects for only 7
  days (Cloud Storage soft delete, as the module sets it), so do not count on it once you
  delete the project — even though the project itself is recoverable for 30 days. If you've
  customised Keycloak and want to keep that work, copy a backup out (to Google Drive, or a
  bucket outside the project) before you delete, the same as the redeploy workflow below.
  For a default installation with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

GKE keeps at least one pod running, so it never scales to zero on its own. The option above only applies to a RAD-managed project; **in your
own project, or once the 30-day window has passed, the way to stop paying is to
delete the deployment and deploy it again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included): 175 credits (US$17.50), because RAD
  recreates the project and shared services before Keycloak. Deleting saves money
  only once Keycloak would otherwise sit unused for about four days
  or more, both in your own project (about US$4.55 a day) and in
  a RAD-managed one (135 credits a day).
- **Delete everything Keycloak uses.** Most of the running cost is usually the database. It stops only when nothing else in the project uses it, so deleting Keycloak while something else shares the project saves only Keycloak's own compute part.
- **Keep your data first.** Nightly backups go to a bucket inside the deployment
  and are deleted with it, so copy the latest backup out before deleting if you
  want to keep it.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a Keycloak session for a class. Each
  participant gets Keycloak in their own Google Cloud project for 15 minutes to 24
  hours, within an allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place
  up front, or each participant pays for their own. Everything is deleted when the
  session ends, and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs Keycloak for a client
  from a ring-fenced wallet it funds, and settles with the client directly. If the
  wallet runs low, billing pauses and the data is kept, so nobody receives an
  unexpected charge. At the end of the engagement the partner hands the project
  over, and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES
and ZAR, by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog
API; RAD fees and the 105-credit daily estimate from
[radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore
projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for
the 30-day recovery window and what it says about Cloud Storage objects without soft
delete. Prices change; check each source before relying on a figure.

## 1. Overview

Keycloak runs as a single JVM (Quarkus-based) web workload built in
production-optimized mode. The deployment wires together a focused set of
Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | JVM pod on port 8080, 2 vCPU / 4Gi memory by default |
| Database | Cloud SQL for PostgreSQL 15 | Required — the engine is fixed at `POSTGRES_15`; MySQL is not supported |
| Database connectivity | Cloud SQL Auth Proxy sidecar | Listens on `127.0.0.1:5432`; `KC_DB_URL` is a plain JDBC TCP connection — no Unix-socket issue on GKE |
| Secrets | Secret Manager | Auto-generated `KC_BOOTSTRAP_ADMIN_PASSWORD` (temporary admin) and database password |
| Ingress | Cloud Load Balancing | External LoadBalancer with a reserved static IP; optional custom domain + managed certificate |
| Image build | Cloud Build + Artifact Registry | A custom multi-stage image runs `kc.sh build` at build time, `kc.sh start --optimized` at boot |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** `database_type` defaults to `POSTGRES_15`
  and is fixed by the shared application layer; MySQL/SQL Server are not
  supported for Keycloak.
- **Cloud SQL is reached via the Auth Proxy sidecar on loopback.** GKE sets
  `enable_cloudsql_volume = true` by default (unlike the CloudRun variant,
  which defaults it to `false` because Cloud Run's Cloud SQL integration is a
  Unix-socket mount the JDBC driver can't use). On GKE the sidecar exposes a
  real TCP listener on `127.0.0.1:5432`, so `KC_DB_URL` is a plain
  `jdbc:postgresql://127.0.0.1:5432/<db>` — no socket workaround needed.
- **`KC_DB_USERNAME` is never hardcoded.** The foundation tenant-prefixes the
  real Postgres role (e.g. `keycloakdemo<hash>`); `entrypoint.sh` maps the
  platform-injected `DB_USER`/`DB_PASSWORD` onto `KC_DB_USERNAME`/
  `KC_DB_PASSWORD` at runtime only when they are not already set — this
  module does not hit the hardcoded-DB-user pitfall called out for other
  apps in this repository.
- **min/max replica counts are fixed by this module, not by the
  `min_instance_count`/`max_instance_count` inputs.** `Keycloak_GKE`'s
  `main.tf` hardcodes the per-app scaling config to `min_instance_count = 1`,
  `max_instance_count = 5` when it builds the application config map that
  `App_GKE` actually reads for scaling — the top-level
  `min_instance_count`/`max_instance_count` variables are passed to the
  foundation too, but are shadowed by the app-scoped values. See
  [§6](#6-configuration-pitfalls--sensible-defaults).
- **NFS and Redis are not used.** `enable_nfs` and `enable_redis` both default
  to `false` — Keycloak keeps all state (realms, clients, users, sessions) in
  PostgreSQL, and `Keycloak_Common` provisions no Cloud Storage bucket
  (`storage_buckets = []`).
- **`KC_BOOTSTRAP_ADMIN_PASSWORD` is generated automatically** and stored in
  Secret Manager, paired with `KC_BOOTSTRAP_ADMIN_USERNAME` (default
  `admin`). It is explicitly a **temporary** bootstrap credential — log in,
  create a permanent administrator, then rotate or disable the bootstrap
  account.
- **Session affinity is `ClientIP`** so a client's requests reach the same
  pod.
- **Health/metrics are on a separate management port (9000), not the HTTP
  port (8080).** All probes are TCP checks against port 8080 (the HTTP
  listener accepting connections) rather than HTTP checks against `/health`,
  which lives on 9000 and would always fail a probe aimed at 8080.
- **`KC_HOSTNAME` is set at runtime.** `entrypoint.sh` exports the
  `GKE_SERVICE_URL` injected by `App_GKE` (the load-balancer URL, the same
  value as `service_url`), so the OIDC issuer does not float with whichever
  address a client used; override it via `environment_variables` for a
  custom domain.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region "$REGION" --project "$PROJECT"`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other
identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the Keycloak workload

Keycloak pods are scheduled on Autopilot, which bills for the CPU/memory the
pods actually request. Keycloak is stateless (`workload_type` defaults to
`Deployment`, not `StatefulSet`) since all durable state lives in PostgreSQL.

- **Console:** Kubernetes Engine → Workloads → select the Keycloak workload
  for pods, revisions, and events. Kubernetes Engine → Services & Ingress
  shows the external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe pod -n "$NAMESPACE" -l app=<application-name>
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type
(Deployment vs StatefulSet) are managed.

### B. Cloud SQL for PostgreSQL 15

Keycloak stores all application data (realms, clients, users, groups,
sessions) in a managed Cloud SQL for PostgreSQL 15 instance. Pods reach it
through the **Cloud SQL Auth Proxy** sidecar on `127.0.0.1:5432`; no public
IP is exposed. On first deploy the `db-init` Job idempotently creates the
application role and database, grants ownership, and grants privileges on
`SCHEMA public` (required on PostgreSQL 15+, where `public` is no longer
world-writable) — Keycloak itself then creates and migrates its schema on
first boot.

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

### C. Secret Manager

Keycloak's only application-level secret is the **bootstrap admin password**
(`KC_BOOTSTRAP_ADMIN_PASSWORD`, a 20-character random value paired with
username `admin` via `KC_BOOTSTRAP_ADMIN_USERNAME`). The database password is
generated separately by the foundation and is injected directly as
`KC_DB_PASSWORD` (via `db_password_env_var_name = "KC_DB_PASSWORD"` on the
`App_GKE` call), in addition to the standard `DB_PASSWORD`. On GKE, secrets
are projected into pods via the Secret Store CSI driver.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT" --filter="name~keycloak"
  gcloud secrets versions access latest \
    --secret="$(gcloud secrets list --project "$PROJECT" \
      --filter='name~keycloak-admin-password' --format='value(name)' --limit=1)" \
    --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### D. Networking & ingress

By default the workload is exposed through an external Cloud Load Balancing
IP (`service_type = LoadBalancer`, `reserve_static_ip = true` so the address
survives redeploys). A custom domain with a Google-managed certificate can be
enabled via `enable_custom_domain` + `application_domains`.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get svc,gateway -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and static IP
details.

### E. Cloud Logging & Monitoring

Pod stdout/stderr flow to Cloud Logging; GKE and Cloud SQL metrics flow to
Cloud Monitoring. Optional uptime checks and alert policies are available —
Keycloak serves a public landing page at `/`, which is what
`uptime_check_config` targets.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read 'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. Keycloak Application Behaviour

- **First-deploy database setup.** The `db-init` Job runs `db-init.sh` using
  `postgres:15-alpine`. It waits for `pg_isready`, then idempotently creates
  the application role (or updates its password), grants that role to
  `postgres` so the superuser can manage its objects, creates/owns the
  database, and grants privileges on the database and on `SCHEMA public`. It
  finishes by sending a `POST /quitquitquit` to the Cloud SQL Proxy sidecar
  on `127.0.0.1:9091` so the Job pod can terminate and be marked Succeeded on
  GKE. The job is safe to re-run (`execute_on_apply = true`, `max_retries =
  3`).
- **No separate migration job — Keycloak migrates its own schema on first
  boot.** The custom image runs `kc.sh build` at build time (baking in
  `KC_DB=postgres`, health, and metrics) and `kc.sh start --optimized` at
  container start; Keycloak's own bootstrap process creates/migrates the
  schema against the empty database created by `db-init`.
  {/* TODO: verify exact first-boot schema-creation duration under load; the
  startup probe budget below allows up to ~330s. */}
- **Bootstrap admin account.** `entrypoint.sh` execs `kc.sh start --optimized`
  with `KC_BOOTSTRAP_ADMIN_USERNAME=admin` and the generated
  `KC_BOOTSTRAP_ADMIN_PASSWORD` secret. Log in at `<service-url>/admin`,
  create a permanent administrator, then rotate or disable the bootstrap
  account — it is meant to be temporary.
- **DB env-var mapping happens at runtime, never baked in.** The platform
  injects `DB_HOST=127.0.0.1` (the Auth Proxy sidecar), `DB_USER`,
  `DB_PASSWORD`, `DB_NAME`, `DB_PORT`; `entrypoint.sh` maps these onto
  `KC_DB_URL`/`KC_DB_USERNAME`/`KC_DB_PASSWORD` only when the `KC_DB_*`
  variable is not already explicitly set, so operators can still override any
  of them via `environment_variables`.
- **Health path — TCP only, port 8080.** Keycloak 25+ serves `/health`,
  `/health/ready`, `/health/live`, and `/metrics` on the **separate
  management port 9000**, not on the HTTP port 8080 the platform probes. An
  HTTP probe against `8080/health` would always 404. Both the startup probe
  (30s initial delay, 30 failures ≈ up to ~330s total for JVM start + schema
  migration) and the liveness probe (60s initial delay, 3 failures) are
  **TCP** checks against port 8080.
- **Horizontal scaling / clustering caveat.** `Keycloak_GKE`'s wiring comment
  states Keycloak "persists all state in PostgreSQL, so horizontal scaling is
  safe (cluster nodes form a shared cache via the default infinispan)".
  {/* TODO: verify — `KC_CACHE` is not explicitly set to `ha`/kubernetes-ping
  anywhere in Keycloak_Common's environment or the custom build args, and
  Keycloak's default Infinispan cache stack outside an explicit HA/Kubernetes
  configuration is local (per-pod), which would NOT replicate session/login
  state across replicas. Confirm the actual cache stack in the deployed
  image before relying on `max_instance_count > 1` for session continuity in
  production. */}
- **Verify the running configuration:**
  ```bash
  kubectl get jobs -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" job/<db-init-job-name>
  kubectl exec -n "$NAMESPACE" deploy/<service-name> -- env | grep -E '^KC_'
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Keycloak are listed; every other input is
inherited from [App_GKE](App_GKE.md) with its standard behaviour and
defaults.

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `keycloak` | Base name for resources. Do not change after first deploy. |
| `application_version` | `26.8.4` | Keycloak image tag baked into the custom `kc.sh build`. Never downgrade — schema migrations are one-way. Since the 26.8 default, a wrong password at the token address is answered with status 400 (`invalid_grant`), before with 401; check apps that look at the number. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `container_resources` | `{ cpu_limit = "2000m", memory_limit = "4Gi" }` | The **authoritative** CPU/memory sizing — it is merged into the app config *after* `Keycloak_Common`'s own `cpu_limit`/`memory_limit`, so it always wins. Keycloak's JVM needs at least 2Gi. |
| `cpu_limit` / `memory_limit` | `2000m` / `4Gi` | Legacy top-level sizing inputs, forwarded into `Keycloak_Common` — **shadowed by `container_resources`** (see [§6](#6-configuration-pitfalls--sensible-defaults)) since `container_resources` always has a non-null default. |
| `min_instance_count` / `max_instance_count` | `1` / `5` | Forwarded to the Foundation directly, but **the effective replica bounds are hardcoded to 1/5 in this module's `main.tf`**, independent of these values — see [§6](#6-configuration-pitfalls--sensible-defaults). |
| `container_port` | `8080` | Keycloak's HTTP listener. Health/metrics are on the separate management port 9000 — the platform probes this port over TCP, not HTTP. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar (loopback TCP) — required on GKE for JDBC connectivity. |
| `cloudsql_volume_mount_path` | `/cloudsql` | Path inside the container where the Auth Proxy Unix socket directory is mounted (used by the `db-init` job's `pg_isready`/`psql` calls; the running Keycloak container itself connects over `127.0.0.1:5432`, not this path). |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | External IP for the Keycloak admin/login UI. |
| `workload_type` | `null` → `Deployment` | Keycloak is stateless; do not switch to `StatefulSet`. |
| `session_affinity` | `ClientIP` | Sticky routing so a client reaches the same pod. |
| `termination_grace_period_seconds` | `60` | Time allowed for in-flight requests to complete before a pod is force-killed. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe_config` / `health_check_config` | TCP, port 8080 | Top-level Foundation probe inputs — **the app-scoped `startup_probe`/`liveness_probe` values below are what `App_GKE` actually reads for this workload's probes.** |
| `startup_probe` | TCP, 30s delay, 30 failures | Forwarded into `Keycloak_Common`; generous failure budget for JVM start + first-boot schema creation. |
| `liveness_probe` | TCP, 60s delay, 3 failures | Forwarded into `Keycloak_Common`. TCP only — `/health` on port 9000 is not reachable from the probe. |
| `uptime_check_config` | `{ enabled = false, path = "/" }` | Keycloak serves a public landing page at `/`. |

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `false` | Not typically required — Keycloak keeps all state in PostgreSQL. |

### Group 16 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `POSTGRES_15` | Fixed engine; MySQL/SQL Server are not supported. |
| `db_name` / `db_user` | `keycloak` / `keycloak` | **The authoritative database name/user** — these flow through `Keycloak_Common`'s `config.db_name`/`config.db_user`, which is what `App_GKE` actually provisions. |
| `application_database_name` / `application_database_user` | `keycloak` / `keycloak` | Forwarded to the Foundation call directly, but **shadowed by `db_name`/`db_user`** inside `App_GKE`'s per-app config resolution — both default to the same value, so this is invisible unless only one pair is changed. See [§6](#6-configuration-pitfalls--sensible-defaults). |
| `enable_postgres_extensions` | `false` | Not required for Keycloak. |

### Group 19 — Custom Domain, Static IP & Networking

| Variable | Default | Description |
|---|---|---|
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |
| `application_domains` | `[]` | Custom hostnames + managed certificate. |

### Group 21 — Cloud Armor, CDN & Redis

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | Keycloak does not require Redis; leave `false` unless a custom SPI/plugin needs it. |

All other inputs follow standard [App_GKE](App_GKE.md) behaviour.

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
| `service_url` | URL to reach Keycloak. |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` / `database_user` | Application database name / user. |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint (`127.0.0.1` via the Auth Proxy) / port. |
| `storage_buckets` | Created Cloud Storage buckets (empty — Keycloak stores no state outside PostgreSQL). |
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
| `database_type` | `POSTGRES_15` (fixed) | Critical | Selecting a non-Postgres engine breaks Keycloak's schema bootstrap and every query. |
| `db_name` / `db_user` (the authoritative pair) | Set once, before first deploy | Critical | Effectively immutable — `App_GKE` resolves the real Cloud SQL database/user from these, and changing them after first deploy points Keycloak at a different (empty) database/role, orphaning all realms/users. |
| `application_database_name` / `application_database_user` | Leave matching `db_name`/`db_user` | Medium | These are forwarded to the Foundation but shadowed by `db_name`/`db_user` inside `App_GKE`'s per-app config resolution — changing only this pair silently has no effect on the actual database name, which can mislead an operator into thinking a rename happened. |
| `min_instance_count` / `max_instance_count` | Understand they are informational here | Medium | This module hardcodes the effective replica bounds to `1`/`5` in `main.tf` regardless of these variables' values — setting `max_instance_count = 1` for cost control will **not** actually cap replicas at 1. |
| `cpu_limit` / `memory_limit` | Set `container_resources` instead | Medium | `container_resources` always has a non-null default and is merged in last, so changing only the legacy `cpu_limit`/`memory_limit` variables is silently ignored. |
| `KC_BOOTSTRAP_ADMIN_PASSWORD` (auto-generated) | Retrieve, log in, then rotate/disable | High | The bootstrap admin is meant to be temporary; leaving it active indefinitely is a standing credential risk. |
| `enable_cloudsql_volume` | `true` | High | The Auth Proxy sidecar on `127.0.0.1:5432` is required for DB connectivity on GKE; disabling it with no alternative TCP path breaks every DB call. |
| Probe paths | TCP on port 8080 (default) | High | Keycloak's `/health` lives on management port 9000, not 8080 — an HTTP probe against `8080/health` always 404s and the pod never becomes Ready even though Keycloak booted fine. |
| `max_instance_count > 1` (session clustering) | Verify Infinispan/session replication before relying on it | High | If the deployed image's cache stack is not actually distributed across pods (unconfirmed — see [§3](#3-keycloak-application-behaviour)), users can be bounced to a pod with no knowledge of their session, forcing re-authentication. |
| `session_affinity` | `ClientIP` | Medium | Without stickiness, requests bounce between pods more than necessary while the clustering caveat above is unresolved. |
| `application_version` | Never downgrade | Critical | Keycloak schema migrations are one-way; downgrading after a migration has run can corrupt the schema. |
| `quota_memory_requests` / `_limits` | binary units (`4Gi`, `8192Mi`) | Critical | Bare integers are treated as bytes and block all pod scheduling in the namespace. |
| `reserve_static_ip` | `true` | Medium | Without it, the external IP can change across redeploys, breaking DNS and `KC_HOSTNAME`. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |

---

For the foundation behaviour referenced throughout — IAM and Workload
Identity, autoscaling, ingress and certificates, CI/CD, Cloud Armor, IAP,
Binary Authorization, VPC-SC, backups, and image mirroring — see
**[App_GKE](App_GKE.md)**. Keycloak-specific application configuration shared
with the Cloud Run variant (the custom image build, entrypoint DB/hostname
mapping, secrets, and probe defaults) is described in
**[Keycloak_Common](Keycloak_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Keycloak on GKE Autopilot](../labs/Keycloak_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [Keycloak on Google Cloud Run](Keycloak_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [Keycloak Common — Shared Application Configuration](Keycloak_Common.md) — the configuration shared by both deployment targets.
