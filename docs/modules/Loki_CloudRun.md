---
title: "Loki on Google Cloud Run"
description: "Configuration reference for deploying Loki on Google Cloud Run with the RAD module — variables, architecture, networking, and operations."
---

# Loki on Google Cloud Run

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/Loki_CloudRun.png" alt="Loki on Google Cloud Run" style={{maxWidth: "100%", borderRadius: "8px"}} />

Grafana Loki is a horizontally-scalable, highly-available log aggregation system —
often described as "Prometheus for logs." Unlike full-text log indexers, Loki
indexes only a small set of labels per log stream rather than the full text of every
line, which keeps storage and operating costs low. It is normally queried with
**LogQL** through **Grafana** (as a datasource) or the **LogCLI** tool, with an
agent such as **Promtail** or **Grafana Alloy** shipping logs into it. This module
deploys **Loki itself, not Grafana**, on **Cloud Run v2** on top of the
[App_CloudRun](App_CloudRun.md) foundation, which provisions and manages the shared
Google Cloud infrastructure.

This guide focuses on the cloud services Loki uses and how to explore and operate
them from the Google Cloud Console and the command line. For the mechanics common to
every Cloud Run application — service identity, ingress and load balancing, scaling
and concurrency, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC Service
Controls, backups, and the deployment lifecycle — refer to the
[App_CloudRun foundation guide](App_CloudRun.md) rather than repeating them here.

---

## What Loki costs on RAD, and how that compares

**Loki on RAD's Cloud Run module costs about US$16 a month in your own project.** RAD charges 40 credits once per deployment in your own project (36 credits, 10% lower, in a project RAD manages). Builds are included in the price. Loki also deploys on GKE Autopilot for about US$40 a month — see the [GKE guide](Loki_GKE.md) if you need it to run there instead. If you only need it occasionally, a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that monthly figure becomes a few dollars instead — see **Pause it for free**, below.


### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 40 credits (US$4.00 at the top-up price) | 36 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$16 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **16 credits a day**, about 480 a month (about US$48 at the top-up price) |
| Who owns what | You own the project and its billing; RAD deploys and updates it | RAD owns the project, with guardrails, quotas and budget alerts; you get console access, and a minimum purchased balance is held in reserve |

Your first successful deployment on RAD is free of the module fee, whatever the fee: once per account, for a module you deploy and pay for yourself (in a solution, one application's fee: the first to succeed; never a lab session or a client project).

10 credits cost US$1 on a one-off top-up, and less on a monthly plan. In a project RAD manages, the database, file server and network are shared by every application in the project, so a second application does not add a second database.

**Default running cost in your own project** (us-central1, Google list prices):

| Resource (module default) | Per month |
|---|---|
| Cloud Run, 1x vCPU / 0.5 GiB (warm) | US$10 |
| Cloud NAT and networking | US$5 |
| Cloud Storage (add-ons, backups) | US$1 |
| **Total** | **about US$16** |

### How it compares

- **Grafana Cloud's Pro plan** charges a **US$19-a-month platform fee** plus
  usage — US$0.050/GB processed, US$0.400/GB written and US$0.100/GB retained, with 30 days of
  retention included.
- RAD's Loki module costs about US$16 a month in your own project — more than
  Grafana Cloud's base fee at very low log volume, but it is **not metered by ingestion
  volume**: logs stay inside your own project and bucket rather than a shared multi-tenant
  platform, and there is no per-GB write/retain charge to budget around.
- Self-managed comparison: at 1 vCPU / 0.5 GiB, Loki fits comfortably
  on a Hetzner CPX22 or DigitalOcean 2 vCPU/4 GB droplet (both ~US$24/month) — but then you run
  the object-storage wiring, backups and upgrades yourself.


### Pause it for free: delete a RAD-managed project, restore it when you need it

If Loki runs in **a project RAD manages for you**, you have a second option that goes
well beyond scaling to zero: **delete the whole project, and restore it within 30 days for
close to nothing.** This suits Loki you only need occasionally — evaluating it, a demo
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
- **So a month of occasional use can cost a few dollars, not the US$48 a month of keeping it running.**
  Deploy Loki, use it for a while, delete the project. Restore it next time you need it,
  confirm with Update, and delete it again when you're done. You pay only for the module fee once and whatever time it was actually live.
- **What this needs.** You must own the project (not one RAD only manages billing for), and
  you restore it yourself within the 30 days — after that, Google deletes it for good.
  Restoring is admitted like creating a new project: your purchased credit balance must still
  clear the tier's floor (100 credits for the sandbox tier most evaluation use fits). Google
  says most services are fully working again within 36 hours of a restore.
- **One real gap: nightly backups do not survive.** Backups and other generated files are written to
  a bucket inside the project, and that bucket keeps deleted objects for only 7 days (Cloud Storage
  soft delete, as the module sets it), so do not count on it once you delete the project — even
  though the project itself is recoverable for 30 days. If you have customised Loki and want to keep
  that work, copy a backup out (to Google Drive, or a bucket outside the project) before you delete.
  For a default installation with nothing irreplaceable in it, this does not matter.


### Pay only while you use it, the other way: delete and redeploy

The option above only applies to a RAD-managed project; **in your own project, or once the
30-day window has passed, the way to stop paying is to delete the deployment and deploy it
again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included) — 40 credits (US$4.00) in total. Deleting saves money
  only once Loki would otherwise sit unused long enough to clear that redeploy cost
  against its own running cost — about **9 days or more**, both in your own project
  (about US$0.53 a day) and in a RAD-managed one (16 credits a day).
- **Nothing here is shared.** Loki does not depend on a database, VM or cluster of its own, so deleting it saves its full running cost immediately.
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


**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog API; RAD fees and the daily-credit estimate from [radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for the pause/restore mechanics and what it says about Cloud Storage objects without soft delete; [Grafana Cloud](https://grafana.com/pricing/). Prices change; check each source before relying on a figure.


## 1. Overview

Loki runs as a single Go binary container on Cloud Run v2, in **monolithic mode**
(`-target=all`, Loki's default, which runs every internal component — distributor,
ingester, querier, compactor — in one process). The deployment wires together a
narrow, GCS-centric set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | Cloud Run v2 | Go binary service, 1 vCPU / 512Mi by default, request-based billing |
| Object storage | Cloud Storage | A single `storage` bucket — Loki's actual object-storage backend for chunks and the shipped TSDB index, not incidental file storage |
| Secrets | Secret Manager | None generated — `Loki_Common` declares `secret_ids = {}` |
| Ingress | Cloud Run URL | `run.app` URL, reachable from inside the VPC only |

**Sensible defaults worth knowing up front:**

- **No database, no Redis.** Loki's durable state (chunks, TSDB index) lives
  entirely in a GCS bucket. `database_type = "NONE"` and `enable_redis` has no
  effect on Loki's own config.
- **`max_instance_count` is effectively pinned to `1`.** `Loki_Common` overrides
  `max_instance_count = 1` in the config it hands to `App_CloudRun`, regardless of
  the value passed in. Loki's compactor (retention/deletion) is a true singleton and
  the baked config uses an **in-memory ring** (`common.ring.kvstore.store: inmemory`)
  with `replication_factor: 1`, which cannot coordinate across multiple instances.
- **Single-tenant, no auth.** The baked config sets `auth_enabled: false`. There is
  no per-tenant isolation and no built-in authentication — Loki's HTTP API is
  reachable by anyone who can reach the service URL, subject to `ingress_settings`.
- **Request-based billing by default (`cpu_always_allocated = false`).** Loki's
  ingestion, query, and internal compaction cycle all run in direct response to HTTP
  requests, with no long-lived background work that needs CPU while idle.
- **Config-file driven, not env-var driven.** Loki's storage/schema settings live
  entirely in a config file baked into the image; only the GCS bucket name is
  templated in at container start via the `LOKI_GCS_BUCKET` environment variable.
- **No init jobs.** `initialization_jobs` defaults to `[]` — Loki has nothing to
  bootstrap.
- **Custom-built, distroless-based image.** See [§4](#4-loki-application-behaviour)
  and [§7](#7-configuration-pitfalls--sensible-defaults) for why the Dockerfile in
  this module looks unusual.

---


**The newest log lines are in the container before they are in the bucket.** Loki holds received
lines in memory and writes them to the bucket when a stream has been quiet for 2 minutes, or after
10 minutes at the latest, and when the container is asked to end. Before 2026-12-26 it kept them
for 30 minutes to 2 hours and did not write them at the end, so every replacement of the container
(an update, or one Cloud Run makes itself) lost them: 150 of 150 confirmed lines in a test. With the
change the same test finds 150 of 150 again. Two things to know: after an update the lines that the
old container still held cannot be queried until that container has ended (about 4 minutes
measured), and a container that is killed without a request to end can still lose up to about
10 minutes of lines.

**Do not make the backup right after an update.** Loki writes the lines and the index that finds them
in two steps. A backup made about two minutes after an update had the lines but not yet their index:
the restore ended well, and the new site did not find these lines. The index reached the bucket when
the replaced container had ended. For a planned move, wait about 15 minutes after the last update and
the last important lines, then make the backup.

## 2. Google Cloud Services & How to Explore Them

All commands assume `PROJECT` and `REGION` are set. Service and resource names are
reported in the deployment [Outputs](#6-outputs).

### A. Cloud Run — the Loki service

Loki runs as a single Cloud Run v2 service that autoscales by request load. Because
`max_instance_count` is effectively pinned to `1`, "autoscaling" here really means
scale-to-zero-and-back rather than horizontal fan-out.

- **Console:** Cloud Run → select the service for revisions, traffic, logs, and
  metrics.
- **CLI:**
  ```bash
  gcloud run services list --project "$PROJECT" --region "$REGION"
  gcloud run services describe <service-name> --project "$PROJECT" --region "$REGION"
  gcloud run revisions list --service <service-name> --project "$PROJECT" --region "$REGION"
  ```

See [App_CloudRun](App_CloudRun.md) for scaling, concurrency, execution
environment, and traffic splitting.

### B. Cloud Storage — Loki's object storage backend

A dedicated `storage` GCS bucket is Loki's actual storage backend, not an optional
extra. Loki writes compressed log chunks and the shipped TSDB index shards into it
directly via its native `gcs` storage client (Application Default Credentials — the
Cloud Run runtime service account is granted `roles/storage.objectAdmin` on the
bucket).

- **Console:** Cloud Storage → Buckets → select the `storage` bucket.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT" --filter="name~storage"
  gcloud storage ls gs://<storage-bucket>/                 # top-level layout
  gcloud storage ls gs://<storage-bucket>/index_*/          # TSDB index shards (schema prefix "index_")
  gcloud storage du -s gs://<storage-bucket>/                # total bytes stored
  ```
  Chunk objects and index shards accumulate under the bucket root and `index_*`
  prefixes respectively, per the `schema_config` baked into the image (`schema:
  v13`, `index.prefix: index_`, `index.period: 24h`).

See [App_CloudRun](App_CloudRun.md) for GCS Fuse and CMEK options (not used by
Loki's own storage path, which is native GCS API access, not a mounted filesystem).

### C. Secret Manager

No secrets are generated for Loki — `Loki_Common` declares `secret_ids = {}` and
`secret_values = {}`. Any secrets you add via `secret_environment_variables` are
your own operator-supplied values (e.g. if you front Loki with a reverse-proxy auth
layer).

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  ```

### D. Networking & ingress

Only callers inside the VPC reach the service (`ingress_settings = "internal"`), because Loki has
no authentication of its own. Log shippers such as Promtail or Alloy must run in the VPC, or be
Cloud Run services that send their traffic through it. The plan refuses settings that would put
Loki on the internet.

- **Console:** Cloud Run (service URL); Network services → Load balancing.
- **CLI:**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" --format='value(status.url)'
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_CloudRun](App_CloudRun.md).

### E. Cloud Logging & Monitoring

Loki's own process logs (not the logs it *ingests* — those are application data
inside the Loki service, not Cloud Logging entries) flow to Cloud Logging; Cloud Run
metrics flow to Cloud Monitoring, with optional uptime checks and alert policies.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud run services logs read <service-name> --project "$PROJECT" --region "$REGION" --limit 50
  ```

---

## 3. Querying Loki

This module deploys Loki with **no built-in web UI** — Loki is a headend for logs,
queried through LogQL. Two common ways to query it once deployed:

- **`logcli`** (Grafana's official CLI), pointed at the service URL:
  ```bash
  export LOKI_ADDR="$SERVICE_URL"
  logcli labels                                             # discover available labels
  logcli query '{job="myapp"}' --limit=50                   # LogQL query
  ```
- **Direct HTTP** against the query API:
  ```bash
  curl -s "$SERVICE_URL/loki/api/v1/query?query=%7Bjob%3D%22myapp%22%7D" | jq .
  ```
- **As a Grafana datasource** — add a Loki datasource in Grafana pointing at the
  service URL; this is the normal production pattern for exploring and dashboarding
  ingested logs.

---

## 4. Loki Application Behaviour

- **Config templating at container start, not database migrations.** `Loki_Common`
  bakes a config template into the image with a single placeholder,
  `__LOKI_GCS_BUCKET__`. The container entrypoint substitutes the real bucket name
  (injected as the `LOKI_GCS_BUCKET` env var) with `sed` and writes the result to
  `/etc/loki/local-config.yaml` before Loki starts — there is no first-boot schema
  step to wait on.
- **No init jobs needed.** Loki has no database to bootstrap, so
  `initialization_jobs` is empty by default and this module never injects one.
- **Health path is `/ready`.** Both the startup and liveness probes target Loki's
  built-in, unauthenticated readiness endpoint, which returns HTTP 200 once the
  server is listening — typically within seconds, since there is no migration or
  heavy first-boot work.
- **Monolithic mode.** `-target=all` runs every Loki component (distributor,
  ingester, querier, query-frontend, compactor) inside the single process — the
  right shape for a small/medium single-tenant deployment. Loki also supports a
  microservices mode (separate containers per component) for very large-scale
  deployments, which this module does not implement.
- **Single-instance scaling constraint.** The in-memory ring
  (`common.ring.kvstore.store: inmemory`) and the compactor's singleton retention
  job mean Loki here is not designed to run more than one instance concurrently.
  `Loki_Common` enforces this by pinning `max_instance_count = 1` in the config it
  passes to the Foundation, regardless of what the platform input is set to.
- **Retention.** The baked config sets `limits_config.retention_period: 720h` (30
  days) with the compactor performing deletion (`retention_enabled: true`,
  `delete_request_store: gcs`).
- **Inspect the running container's environment (e.g. to confirm the bucket
  actually injected):**
  ```bash
  gcloud run services describe <service-name> --region "$REGION" \
    --format='value(spec.template.spec.containers[0].env)'
  ```

---

## 5. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only
settings specific to or notable for Loki are listed; every other input is inherited
from [App_CloudRun](App_CloudRun.md) with its standard behaviour.

### Group 1 — Project & Identity

| Variable | Default | Description |
|---|---|---|
| `project_id` | _(required)_ | Target Google Cloud project. |
| `region` | `us-central1` | Region for the service and regional resources. |

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `loki` | Base name for resources. Do not change after first deploy. |
| `application_version` | `latest` | `"latest"` resolves to the pinned `LOKI_VERSION` build ARG (`3.6.12`) — **not** the generic `APP_VERSION`, which the Foundation would otherwise force to a non-existent `latest` Loki tag. Set an explicit tag (e.g. `3.6.12`) to pin a specific release. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_port` | `3100` | Loki's HTTP listener port — fixed by the baked config (`server.http_listen_port`). Changing this without also changing the config template will break the deployment. |
| `max_instance_count` | `1` | **Overridden to `1` by `Loki_Common` regardless of this value** — see [§1](#1-overview). |
| `cpu_limit` / `memory_limit` | `1000m` / `512Mi` | Per-instance resource limits. Raise memory for high-cardinality label sets or heavy query load. |
| `cpu_always_allocated` | `false` | Request-based billing — Loki has no idle background work. |
| `enable_cloudsql_volume` | `false` | Off — Loki has no database. |
| `execution_environment` | `gen2` | Gen2 recommended. |

### Group 5 — Access & Networking

| Variable | Default | Description |
|---|---|---|
| `ingress_settings` | `internal` | Only callers inside the VPC. Other values are refused at plan time, because Loki has no authentication. |
| `enable_iap` | `false` | Enabling IAP blocks unauthenticated log pushes/queries from external agents. |

### Group 6 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra plain-text env vars, merged over `LOKI_GCS_BUCKET` (injected automatically). Loki reads almost nothing from the environment — its config is file-driven. |
| `secret_environment_variables` | `{}` | No secrets are needed by default. |

### Group 11 — Storage & Filesystem

| Variable | Default | Description |
|---|---|---|
| `storage_buckets` | `[]` | Additional buckets beyond the auto-provisioned `storage` bucket Loki actually uses for chunks/index. |
| `enable_nfs` | `false` | Not needed for Loki's own storage (GCS-backed), unlike SQLite-backed apps in this catalog. |

### Group 12 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `database_type` | `NONE` | Fixed — Loki's durable storage is the GCS bucket, not Cloud SQL. All other Group 12 variables are inert. |

### Group 13 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Loki needs no init job. Left empty by both this module and `Loki_Common`. |

### Group 14 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` / `liveness_probe` | HTTP `/ready`, 30s delay | Loki's built-in readiness endpoint — becomes healthy within seconds since there is no migration step. |

### Group 16 — Redis

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | Loki has no built-in use for Redis; this exists only for Foundation-mirroring completeness. |

All other inputs follow standard App_CloudRun behaviour.

---

## 6. Outputs

Returned on a successful deployment — the quickest way to locate and explore the
running resources.

| Output | Description |
|---|---|
| `service_name` | Cloud Run service name. |
| `api_url` | Default `run.app` URL of the service. |
| `service_location` | Region the service runs in. |
| `storage_buckets` | Created Cloud Storage buckets — includes the `storage` bucket Loki uses for chunks and the TSDB index. |
| `database_instance_name` / `database_name` / `database_user` / `database_password_secret` | Always empty — `database_type = "NONE"`. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `network_name` / `network_exists` / `regions` | VPC network, presence, regions. |
| `monitoring_enabled` / `monitoring_notification_channels` / `uptime_check_names` | Monitoring status, channels, uptime checks. |
| `initialization_jobs` | Always empty — Loki needs no init job. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `github_repository_url` / `cicd_configuration` | CI/CD status and details. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |

---

## 7. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

> **Inherited plan-time validation.** This module passes its configuration through the [App_CloudRun](App_CloudRun.md) foundation engine, which validates values *and combinations* at plan time. Invalid configuration fails the **plan** with a clear, named error before any resource is created, so most mistakes below are caught up front rather than at apply or runtime.

> **Note for operators/maintainers: why the Dockerfile in this module looks
> unusual.** The official `grafana/loki` image is **genuinely distroless** —
> inspecting its filesystem shows only `/usr/bin/loki`, with no shell, no coreutils,
> and no dynamic linker at all. A standard Dockerfile pattern (`RUN chmod +x
> /entrypoint.sh`) fails outright at build time (`exec: /bin/sh: no such file or
> directory`) because `RUN` needs a shell. The first fix attempt — grafting a
> busybox binary from the default `busybox:stable` tag via a multi-stage `COPY` —
> *also* failed, with the more confusing error `exec /bin/busybox: no such file or
> directory`, because `busybox:stable`'s binary is **dynamically linked** and the
> distroless target has no dynamic linker to satisfy it. The fix was to switch to
> `busybox:musl`, verified via `file` to be genuinely **statically linked** (no
> interpreter needed): `FROM busybox:musl AS busybox` in a build-only stage, `COPY
> --from=busybox /bin/busybox /bin/busybox` into the final distroless-based image,
> and `ENTRYPOINT ["/bin/busybox", "sh", "/entrypoint.sh"]` (busybox invoked
> directly by absolute path — no applet symlinks exist, so even the entrypoint
> script itself calls `/bin/busybox sed ...` rather than a bare `sed`). If you ever
> touch this Dockerfile, or clone it for another distroless-based application,
> remember: **verify a grafted busybox tag is genuinely static** (`file
> <binary>` should show no `interpreter` / dynamically linked) before assuming it
> will run inside a distroless target.

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `max_instance_count` | Leave at default (effectively pinned to `1`) | Critical | Even though `Loki_Common` overrides this to `1` in the config it passes to the Foundation, don't rely on scaling Loki horizontally in this deployment shape — the in-memory ring and singleton compactor are not designed for concurrent instances. |
| `container_port` | `3100` (do not change without also editing the config template) | Critical | Loki's `server.http_listen_port` is baked into the config file, not read from `container_port` at runtime — mismatching them breaks routing between Cloud Run and the container. |
| `ingress_settings` | `internal` (default) | High | Promtail/Alloy agents outside the project's VPC cannot push logs. Run them in the VPC. |
| `enable_iap` | `false` unless all log-shipping clients can authenticate through IAP | High | IAP blocks all unauthenticated requests, including the push API used by log-shipping agents. |
| Access control | None by default (`auth_enabled: false`) | High | Loki's HTTP API (push and query) has no built-in authentication. Anyone who can reach the service URL can push or query logs. Front it with IAP, a Cloud Armor policy, or a reverse-proxy auth layer if this matters for your deployment. |
| `application_version` | Pin an explicit tag (e.g. `3.6.12`) for production | Medium | `"latest"` silently resolves to whatever tag `Loki_Common`'s Dockerfile currently pins, which changes only when the module source changes — not a live upstream `latest`, but also not something you control per-deployment without setting an explicit tag. |
| `memory_limit` | Raise above `512Mi` for high-cardinality labels or heavy query load | Medium | Loki's query engine and in-memory index cache can OOM under load with the conservative default. |
| `database_type` | Leave at `NONE` | Low | Setting anything else has no effect — `Loki_Common` never wires a database connection into Loki's config regardless. |

---

For the foundation behaviour referenced throughout — service identity, scaling and
concurrency, ingress and load balancing, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC-SC, backups, and image mirroring — see
**[App_CloudRun](App_CloudRun.md)**. Loki-specific application configuration shared
with the GKE variant is described in **[Loki_Common](Loki_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: Loki on Cloud Run](../labs/Loki_CloudRun.md) — deploy it step by step, with the console screens and commands at each stage.
- [Loki on GKE Autopilot](Loki_GKE.md) — the same application on Kubernetes, for when you need the other deployment target.
- [Loki Common — Shared Application Configuration](Loki_Common.md) — the configuration shared by both deployment targets.
- Deployed alongside [VictoriaMetrics on GKE Autopilot](VictoriaMetrics_GKE.md), [Grafana on Google Cloud Run](Grafana_CloudRun.md), [Uptime Kuma on Google Cloud Run](UptimeKuma_CloudRun.md), [GlitchTip on Google Cloud Run](GlitchTip_CloudRun.md) in the **Observability & On-call** solution.
