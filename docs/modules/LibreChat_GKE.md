---
title: "LibreChat on GKE Autopilot"
description: "Configuration reference for deploying LibreChat on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# LibreChat on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/LibreChat_GKE.png" alt="LibreChat on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

LibreChat is an open-source AI chat interface with 20,000+ GitHub stars that replicates and
extends the ChatGPT experience across 20+ LLM providers (OpenAI, Anthropic, Google Gemini,
Mistral, Groq, Ollama, and many more). This module deploys LibreChat on **GKE Autopilot**
on top of the [App_GKE](App_GKE.md) foundation, which provisions and manages the shared
Google Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services LibreChat uses and how to explore and operate them
from the Google Cloud Console and the command line. For the mechanics that are common to every
GKE application — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, backups, and the deployment lifecycle — refer to the
[App_GKE foundation guide](App_GKE.md) rather than repeating them here.

---

## What LibreChat costs on RAD, and how that compares

**LibreChat on RAD's GKE Autopilot module costs about US$92 a month in a Google Cloud project you own, plus a one-off 75-credit (US$7.50) module fee.** GKE suits LibreChat serving an organisation continuously; for the lowest cost, the [Cloud Run module](LibreChat_CloudRun.md) runs the same LibreChat for about US$46 a month. If you only need it occasionally, a RAD-managed project can be deleted and restored within 30 days at no extra charge, so that US$92 becomes a few dollars a month instead. See **Pause it for free**, below.

### What you pay on RAD

| | In a Google Cloud project you own | In a project RAD manages for you |
|---|---|---|
| Module fee, once per deployment | 75 credits (US$7.50 at the top-up price) | 67.5 credits (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | Billed by Google to your own billing account, about **US$92 a month** for the default configuration (table below) | Metered hourly in credits; RAD publishes **113 credits a day**, about 3,390 a month (about US$339 at the top-up price; estimated from Google list prices, and including the cluster fee) |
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
| GKE Autopilot pod, 2x vCPU / 2 GiB | US$72.16 |
| NFS/cache file server (small VM) | US$13.43 |
| Cloud NAT and networking | US$5.00 |
| Cloud Storage (add-ons, backups) | US$1.00 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~73 |
| **Total** | **about US$92** |

### How it compares

- **No official hosted LibreChat SaaS exists** — it's self-hosted by design.
- **A GCE e2-standard-2 (2 vCPU/8 GB, about US$49/month)** is the closer-sized self-managed comparison for the GKE pod's 2 vCPU/2 GiB plus file server, minus the managed backups and pod autoscaling RAD includes.
- LLM provider calls are billed separately from the infrastructure either way.
- Or see the [Cloud Run guide](LibreChat_CloudRun.md) for the lower-cost option.

### Pause it for free: delete a RAD-managed project, restore it when you need it

If LibreChat runs in **a project RAD manages for you**, you have a second option that
goes well beyond scaling to zero: **delete the whole project, and restore it within
30 days for close to nothing.** This suits LibreChat you only need occasionally — a
course project, a demo, a short-lived evaluation — far better than running it
continuously.

> **A restore is not guaranteed — keep your own backups.** Google Cloud's terms do not guarantee that a restored project, or the resources in it, will be usable after it is restored, so restoring cannot be relied on as a way to recover a deleted project. Before you delete, make sure you have taken appropriate backups of the application's data and configuration and stored them outside the project. If a restore fails, or the restored project does not work, the fall-back is to redeploy the application (see the next section) and restore its configuration and data from those backups.

- **How it works.** Deleting a RAD-managed project unlinks its billing first, then
  asks Google to delete the project. Google does not remove the project
  immediately: it keeps it, recoverable, for 30 days. Because billing is already
  unlinked, nothing is charged while it waits. Unlike deleting one module, this does
  not tear down any VM or LibreChat's own compute one by one — the whole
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
- **One real gap: the backup bucket does not survive.** LibreChat's nightly backups are
  written to a bucket inside the project, and that bucket keeps deleted objects for only 7
  days (Cloud Storage soft delete, as the module sets it), so do not count on it once you
  delete the project — even though the project itself is recoverable for 30 days. If you've
  customised LibreChat and want to keep that work, copy a backup out (to Google Drive, or a
  bucket outside the project) before you delete, the same as the redeploy workflow below.
  For a default installation with nothing irreplaceable in it, this does not matter.

### Pay only while you use it, the other way: delete and redeploy

GKE keeps at least one pod running, so it never scales to zero on its own. The option above only applies to a RAD-managed project; **in your
own project, or once the 30-day window has passed, the way to stop paying is to
delete the deployment and deploy it again when you need it.**

- **What a redeploy costs.** The module fee again (builds are included): 75 credits (US$7.50), because RAD
  recreates the project and shared services before LibreChat. Deleting saves money
  only once LibreChat would otherwise sit unused for about three days
  or more in your own project (about US$3.05 a day), or about one day or more in
  a RAD-managed one (113 credits a day).
- **Delete everything LibreChat uses.** Most of the running cost is usually the shared file/cache VM. It stops only when nothing else in the project uses it, so deleting LibreChat while something else shares the project saves only LibreChat's own compute part.
- **Keep your data first.** Nightly backups go to a bucket inside the deployment
  and are deleted with it, so copy the latest backup out before deleting if you
  want to keep it.

### Lab sessions and Managed Environments

- **Lab sessions, for training.** A trainer runs a LibreChat session for a class. Each
  participant gets LibreChat in their own Google Cloud project for 15 minutes to 24
  hours, within an allowance the trainer sets. Alternatively, the trainer builds one shared environment for the whole class, and everyone uses the same application and its data. Either the trainer funds every place
  up front, or each participant pays for their own. Everything is deleted when the
  session ends, and unused credits go back to the trainer.
- **Managed Environments, for consultancies.** A partner runs LibreChat for a client
  from a ring-fenced wallet it funds, and settles with the client directly. If the
  wallet runs low, billing pauses and the data is kept, so nobody receives an
  unexpected charge. At the end of the engagement the partner hands the project
  over, and the deployments become the client's own.

Credits can be bought in more than 20 currencies, including XAF, XOF, NGN, GHS, KES
and ZAR, by card, bank transfer or mobile money.

**Sources (8 October 2026):** Google Cloud list prices from the Cloud Billing Catalog
API; RAD fees and the 89-credit daily estimate from
[radmodules.dev/pricing](https://radmodules.dev/pricing); [Delete and restore
projects](https://cloud.google.com/resource-manager/docs/delete-restore-projects) for
the 30-day recovery window and what it says about Cloud Storage objects without soft
delete. Prices change; check each source before relying on a figure.

## 1. Overview

LibreChat runs as a Node.js web workload. The deployment wires together a focused set of
Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | Node.js pods, 2 vCPU / 2 GiB by default, horizontally autoscaled |
| Database | MongoDB (in-namespace `mongo:7` helper service by default) | Cloud SQL is not used; Firestore MongoDB-compatibility is an opt-in alternative |
| Uploaded files | Shared disk (NFS) | In the folder `librechat-files`; the `uploads` bucket is created but not used by LibreChat |
| Secrets | Secret Manager | JWT keys, credential encryption keys, and MongoDB URI auto-generated |
| Cache & sessions | Redis (optional) | Required for multi-replica deployments to maintain session consistency |
| Ingress | Cloud Load Balancing | External LoadBalancer, optional custom domain + managed certificate |

**Sensible defaults worth knowing up front:**

- **No Cloud SQL.** LibreChat uses MongoDB. `mongodb_uri` defaults to `""`, but `main.tf`
  substitutes a computed in-namespace `mongo:7` helper service URI
  (`mongodb://<service>-mongo.<namespace>.svc.cluster.local:27017/LibreChat`) before ever
  calling `LibreChat_Common` — this **in-namespace MongoDB helper is the default database**,
  mirroring `LibreChat_CloudRun`'s in-pod sidecar. Firestore ENTERPRISE with MongoDB
  compatibility is an **opt-in alternative**: `LibreChat_Common`'s own auto-provisioning only
  fires when it receives a genuinely empty `mongodb_uri` and empty `firestore_mongodb_host`,
  a combination this module's default configuration never produces. Set `mongodb_uri`
  explicitly (to an external MongoDB, Atlas, or Firestore host) to move off the default helper.
- **The default MongoDB helper requires NFS.** Its `/data/db` data directory is mounted from
  the shared Filestore (NFS) volume, so `enable_nfs` defaults to `true`. Keep it on unless
  you override `mongodb_uri` to an external MongoDB — with NFS off, the helper has no volume
  to mount and LibreChat crash-loops.
- **A Firestore database (when opted into) is never deleted on destroy.** The database is
  retained to prevent data loss; delete it manually if no longer needed.
- **JWT and credential secrets are auto-generated** on first deploy and stored in Secret Manager.
  Rotating `CREDS_KEY` or `CREDS_IV` after users have saved AI provider credentials renders all
  stored credentials undecryptable.
- **Redis is disabled by default.** Enable it for any deployment with more than one replica —
  without Redis, session state is isolated per pod and users lose sessions on pod restarts.
- **Session affinity is `ClientIP`.** LibreChat uses WebSocket connections; sticky routing keeps
  a user's traffic on the same pod.
- **Timeout defaults to 600 seconds.** Long-running AI responses over SSE streaming require a
  generous timeout.

---

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, and `NAMESPACE` are set. The namespace and other identifiers are
reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the LibreChat workload

LibreChat pods are scheduled on Autopilot, which bills for the CPU and memory the pods actually
request. Horizontal Pod Autoscaling sizes the deployment between the minimum and maximum replica
counts.

- **Console:** Kubernetes Engine → Workloads → select the LibreChat workload to see pods,
  revisions, and events. Kubernetes Engine → Services & Ingress shows the external IP.
- **CLI:**
  ```bash
  kubectl get pods,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/<service-name> --tail=100
  kubectl describe hpa -n "$NAMESPACE"          # current vs target utilisation
  ```

See [App_GKE](App_GKE.md) for how Autopilot, scaling, and the workload type
(Deployment vs StatefulSet) are managed.

### B. In-namespace MongoDB helper — the LibreChat database

LibreChat stores all chat history, user accounts, and configuration in MongoDB. By default
`main.tf`'s `librechat_additional_services` block runs the official `mongo:7` image as a
singleton (`min=max=1`) in-namespace helper `Deployment`+`Service`, reachable over cluster DNS
at `<service>-mongo.<namespace>.svc.cluster.local:27017`. This mirrors `LibreChat_CloudRun`'s
in-pod `mongo:7` sidecar, but on GKE the helper is a separate workload rather than a
same-pod container — because LibreChat is built around standard MongoDB and Firestore's
Mongo-compatible API drops LibreChat's startup commands. The helper's data directory
(`/data/db`) is mounted from the shared Filestore (NFS) volume; the singleton replica count
avoids the multi-writer file-locking issues MongoDB has on NFS. `mongodb_uri` (default `""`)
is resolved to this helper's URI automatically — set it explicitly to override with MongoDB
Atlas or any self-hosted MongoDB instance accessible from the VPC.

Alternatively, clear the effective configuration to opt into a **Firestore ENTERPRISE database
with MongoDB compatibility** — this only happens when `LibreChat_Common` itself receives an
empty `mongodb_uri` and empty `firestore_mongodb_host`, which requires overriding this
module's default wiring (the wrapper's `librechat.tf` always substitutes the helper URI when
`var.mongodb_uri == ""`).

- **Console:** Kubernetes Engine → Workloads → the `<service>-mongo` Deployment shows the
  helper's pod, logs, and events. Firestore → select the database (only when Firestore mode is
  used; ID matches `firestore_mongodb_database`, default: `LibreChat`).
- **CLI:**
  ```bash
  # Inspect the default MongoDB helper and its NFS-backed data directory:
  kubectl get pods,svc -n "$NAMESPACE" -l component=mongo
  kubectl logs -n "$NAMESPACE" deploy/<service-name>-mongo --tail=100

  # If using Firestore mode instead (opt-in only):
  gcloud firestore databases list --project "$PROJECT"
  gcloud firestore databases describe LibreChat --project "$PROJECT"
  ```

Retrieve the resolved MongoDB URI from Secret Manager to verify connectivity:

```bash
gcloud secrets list --project "$PROJECT" --filter="name~mongo-uri"
gcloud secrets versions access latest --secret=<mongo-uri-secret> --project "$PROJECT"
```

### C. Uploaded files

Pictures and documents that users upload are kept on the shared disk, in the folder
`librechat-files` (`enable_nfs = true`, the default). They survive restarts and updates. With
`enable_nfs = false` they stay inside the container and are lost at its next restart.

Files uploaded before this version were kept inside the container only. The first update removes
them, as every restart did before; the chats stay. To keep the ones that are still there, copy them
to the shared disk while the old version is running, then update:

```bash
kubectl -n <service> exec deploy/<service> -- sh -c 'umask 000; T=/mnt/nfs/librechat-files; mkdir -p $T
  for d in /app/client/public/images /app/uploads; do [ -d $d ] && cp -R $d $T/; done; find $T -user $(id -u) -exec chmod a+rwX {} +'
```

The module also creates a Cloud Storage bucket with the suffix `uploads`. LibreChat does not use it.

### D. Secret Manager — auto-generated application secrets

LibreChat requires several cryptographic secrets that are generated automatically on first deploy
and never exposed in plain text.

| Secret suffix | Environment variable | Purpose |
|---|---|---|
| `creds-key` | `CREDS_KEY` | 32-byte hex AES-GCM key for saved provider credentials |
| `creds-iv` | `CREDS_IV` | 16-byte hex AES-GCM IV — paired with `CREDS_KEY` |
| `jwt-secret` | `JWT_SECRET` | Signs user access tokens |
| `jwt-refresh-secret` | `JWT_REFRESH_SECRET` | Signs long-lived refresh tokens |
| `mongo-uri` | `MONGO_URI` | MongoDB connection string |

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<secret-name> --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### E. Redis cache (optional)

Redis backs LibreChat's session management and real-time message queuing. It is required when
more than one pod replica is running — without it, each pod has isolated in-memory session state
and users lose sessions when requests route to a different pod.

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  redis-cli -h <redis-host> info keyspace
  # From inside the cluster:
  kubectl run redis-check --rm -it --image=redis --restart=Never -- redis-cli -h <redis-host> ping
  ```

### F. Networking & ingress

By default the workload is exposed through an external Cloud Load Balancing IP. A custom domain
with a Google-managed certificate can be enabled, and a static IP can be reserved so the address
survives redeploys.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and static IP
details.

### G. Cloud Logging & Monitoring

Pod stdout/stderr flows to Cloud Logging; GKE metrics flow to Cloud Monitoring. Optional uptime
checks and alert policies are available.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read \
    'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. LibreChat Application Behaviour

- **No database migration job.** LibreChat auto-migrates its MongoDB schema on first startup;
  no separate initialization job is needed.
- **In-namespace `mongo:7` helper by default, not Firestore.** `mongodb_uri` defaults to `""`,
  but `main.tf` substitutes a computed in-namespace `mongo:7` helper-service URI before ever
  calling `LibreChat_Common` — see §1 and §2.B. Firestore ENTERPRISE auto-provisioning (discover
  or create, plus automatic SCRAM user provisioning) is an opt-in alternative reached only when
  the effective `mongodb_uri` passed into `LibreChat_Common` is empty, which requires
  overriding this module's default wiring. When Firestore mode is used, the database is never
  destroyed with the module.
- **AI provider API keys.** LibreChat itself connects to AI provider APIs at request time.
  Inject provider keys (OpenAI, Anthropic, etc.) via `secret_environment_variables`, which
  references pre-existing Secret Manager secrets. Do not pass keys as plain `environment_variables`
  — they would appear in pod specs visible via `kubectl describe pod`.
- **Health path.** Both the startup and liveness probes target `/` (LibreChat's root), which
  returns HTTP 200 once the application is fully initialised and connected to MongoDB. The
  startup probe has a generous failure threshold to allow MongoDB connection establishment on
  first boot.
- **WebSocket and SSE continuity.** LibreChat uses Server-Sent Events (SSE) for streaming AI
  responses and WebSocket for real-time updates. Session affinity (`ClientIP`) keeps a user's
  connection on the same pod. Ensure `timeout_seconds` is set high enough (600 s default) to
  avoid truncating long AI responses mid-stream.
- **The administrator is created before the site is public.** On a site without any account, the
  start script creates `admin_email` (default `admin@example.com`) as administrator, with the
  generated password from the Secret Manager secret ending in `-admin-password`. LibreChat changes a
  password only through an e-mail, so without SMTP settings protect access to that secret. If the
  accounts cannot be read, nothing is changed and the site does not start.
- **Registration is closed on a new site.** An existing site keeps its setting: set
  `registration = "closed"` there, and check its accounts for strangers, administrators first. To let
  people register, set `registration = "open"`. `allow_registration = false` always closes it.

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings specific
to or notable for LibreChat are listed; every other input is inherited from
[App_GKE](App_GKE.md) with its standard behaviour and defaults.

### Group 1 — Project & Identity

| Variable | Default | Description |
|---|---|---|
| `project_id` | _(required)_ | Target Google Cloud project. |
| `region` | `us-central1` | Region for the workload and regional resources. |
| `firestore_mongodb_host` | `""` | Firestore MongoDB endpoint host (manual override). Leave empty for auto-discovery. |

### Group 2 — Deployment Environment

| Variable | Default | Description |
|---|---|---|
| `tenant_id` | `demo` | Short suffix that makes resource names unique per environment. |
| `support_users` | `[]` | Emails granted project access and monitoring alerts. |
| `resource_labels` | `{}` | Labels applied to all resources for cost/ownership tracking. |

### Group 3 — Application Identity

| Variable | Default | Description |
|---|---|---|
| `application_name` | `librechat` | Base name for resources. Do not change after first deploy. |
| `application_display_name` | `LibreChat AI Chat` | Friendly name shown in the Console. |
| `application_description` | _(set)_ | Workload description annotation. |
| `application_version` | `latest` | LibreChat image version tag — **pin to a specific release in production**. |
| `mongodb_uri` | `""` | MongoDB connection URI (sensitive). Leave at the default `""` to use the in-namespace `mongo:7` helper service `main.tf` computes automatically — Firestore auto-provisioning is a separate opt-in path (see §2.B), not what leaving this empty triggers on its own. |
| `app_title` | `LibreChat` | Title shown in the LibreChat UI header and browser tab. |
| `registration` | `auto` | `auto`: closed on a new site, unchanged on an existing one; `closed`; `open`. |
| `admin_email` | `admin@example.com` | First administrator. Used only once, on a site without any account. |
| `allow_registration` | `true` | `false` closes the registration whatever `registration` says. |
| `allow_social_login` | `false` | Enable OAuth social login providers. Requires OAuth app configuration in `librechat.yaml`. |
| `allow_social_registration` | `null` | Allow account creation via social login. Defaults to the value of `allow_social_login`. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `container_image_source` | `custom` | `custom` (default) adds the start script that creates the administrator of a new site. With `prebuilt` the first visitor who registers becomes administrator. |
| `container_image` | `ghcr.io/danny-avila/librechat` | Container image URI. |
| `container_resources` | `{ cpu_limit = "2000m", memory_limit = "2Gi" }` | CPU and memory per pod; 2 vCPU / 2 GiB minimum. |
| `container_port` | `3080` | LibreChat's native HTTP port. |
| `min_instance_count` | `1` | Minimum replicas. Keep ≥ 1 to avoid cold starts and dropped SSE streams. |
| `max_instance_count` | `5` | Maximum replicas (HPA ceiling). |
| `timeout_seconds` | `600` | Request timeout; increase for slow LLM backends or long AI responses. |
| `enable_cloudsql_volume` | `false` | **Must remain `false`.** LibreChat does not use Cloud SQL. |
| `enable_vertical_pod_autoscaling` | `false` | Let Autopilot tune resource requests automatically. |
| `enable_image_mirroring` | `true` | Mirror GHCR image to Artifact Registry — avoids rate limits. |

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | `{}` | Extra non-secret settings. Core LibreChat vars are set automatically. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. **Use this for AI provider API keys.** |
| `secret_propagation_delay` | `30` | Seconds to wait after secret creation before proceeding. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency. |

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | How the Kubernetes Service is exposed. |
| `session_affinity` | `ClientIP` | Sticky routing for WebSocket and SSE continuity. |
| `workload_type` | `null` | Auto-resolves to `StatefulSet` when per-pod storage is enabled. |
| `network_tags` | `['nfsserver']` | Node/pod tags; `nfsserver` is required for NFS connectivity. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `termination_grace_period_seconds` | `60` | Seconds to wait after SIGTERM before forcibly terminating; increase for in-flight AI requests. |

### Group 7 — StatefulSet

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Enable per-pod PVC. Auto-selects `StatefulSet`. |
| `stateful_pvc_size` | `10Gi` | Storage size for each PVC. |
| `stateful_pvc_mount_path` | `/data` | Container path for the PVC. |
| `stateful_pvc_storage_class` | `standard-rwo` | Kubernetes StorageClass for PVCs. |

### Group 8 — Resource Quota

| Variable | Default | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Cap namespace CPU/memory/object counts. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Must use binary units (`4Gi`, `8192Mi`)** — bare integers are read as bytes and block all scheduling. |

### Group 9 — Reliability Policies

| Variable | Default | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `false` | Create a PodDisruptionBudget (disabled by default because max replicas defaults to 1 pod). |
| `pdb_min_available` | `1` | Raise `min_instance_count` above 1 if you need eviction headroom. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe_config` | `{ path="/", initial_delay_seconds=30, failure_threshold=12 }` | HTTP probe allowing time for MongoDB connection and asset load. |
| `health_check_config` | `{ path="/", initial_delay_seconds=60, failure_threshold=3 }` | Liveness probe targeting LibreChat's root path. |
| `uptime_check_config` | disabled, `/` | Optional Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Optional metric alert policies. |

### Group 11 — Jobs & Scheduled Tasks

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Leave empty — LibreChat auto-migrates MongoDB on startup. Add custom setup tasks if needed. |
| `cron_jobs` | `[]` | Scheduled Kubernetes CronJobs for periodic tasks (data cleanup, cache warming, etc.). |

### Group 12 — CI/CD & GitHub Integration

Standard App_GKE Cloud Build / Cloud Deploy integration — see
[App_GKE](App_GKE.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `true` | Provision a Filestore NFS volume shared across all replicas. Required by the default MongoDB helper. |
| `nfs_mount_path` | `/mnt/nfs` | Mount path inside the container. |

### Group 14 — Cloud Storage & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provision additional GCS buckets. |
| `storage_buckets` | `[{ name_suffix = "data" }]` | Extra buckets. LibreChat does not use them by itself. |
| `gcs_volumes` | `[]` | GCS buckets to mount via GCS Fuse CSI driver. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |
| `max_images_to_retain` / `delete_untagged_images` / `image_retention_days` | _(set)_ | Artifact Registry cleanup policy. |

### Group 15 — Redis

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `false` | Enable Redis for session management. **Required for multi-replica deployments.** |
| `redis_host` | `""` | Redis endpoint. Required when `enable_redis = true`. |
| `redis_port` | `6379` | Redis port. |
| `redis_auth` | `""` | Optional Redis auth password (sensitive). |

### Group 16 — Database / MongoDB

| Variable | Default | Description |
|---|---|---|
| `database_type` | `NONE` | **Fixed — do not change.** LibreChat does not use Cloud SQL. |
| `firestore_mongodb_database` | `LibreChat` | Firestore database ID / MongoDB database name. |
| `firestore_mongodb_username` | `""` | SCRAM username for Firestore authentication. Not shown in the form: this setting has no effect; the module makes the database user. |
| `firestore_mongodb_password` | `""` | SCRAM password (sensitive). Auto-generated when not set. |

### Group 17 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Cron (UTC) of the CronJob `SERVICE-files-export`. It runs while LibreChat and the MongoDB run and does not touch or restart either. With the built-in MongoDB the archive (`backups/backup-<time>.tar.gz`) holds a **dump** (`helper_files/mongodb/dump.archive.gz`) and the files LibreChat keeps on the shared disk; the live database files are left out. The buckets are copied to `files/<bucket>/`. See "The built-in MongoDB in a backup" below and [App_GKE](App_GKE.md), Group 17. |
| `backup_retention_days` | `7` | Days the backup job keeps its archives (older ones are removed after a new one is complete; the newest three stay); raise to 30–90 for production/compliance. |

**The built-in MongoDB in a backup.** The MongoDB is a workload of its own beside LibreChat
(`SERVICE-mongo`), and its files lie in the site's folder on the shared disk. The backup job
therefore has a second container, `helper`, with the same MongoDB image as the site. It copies the
database files from the shared disk, starts a MongoDB of its own on the copy (which repairs the copy
from its journal, as after a power cut), runs `validate` on every collection and dumps from that
with `mongodump`. A copy that cannot be opened, or that has a collection that is not valid, is taken
again; after three tries the backup fails and no archive is stored. What the backup holds is what
the site had accepted when the job started; what is written while the job runs may or may not be in
it.

- **What the archive holds:** `helper_files/mongodb/dump.archive.gz` and `contents.txt`, and the
  files LibreChat itself keeps (`librechat-files/`). Not the live database files.
- **Size limit: 1 GB of database files** (1024 MB). The copy lies on the node's disk, not in memory
  as on Cloud Run; the helper asks for 3 Gi of ephemeral storage for it. A new site has about 300 MB
  of database files, most of it MongoDB's own journal. When the files are larger than the limit the
  backup fails and says so: at that size use a MongoDB of your own (`mongodb_uri`), which has its
  own backups.
- **Restore** is into a new site. Deploy it with `deploy_application = false`; copy
  `backups/backup-<time>.tar.gz` into its backups bucket; set `deploy_application = true`,
  `enable_backup_import = true` and `backup_file = "backups/backup-<time>.tar.gz"`; update. A job
  `SERVICE-files-import` (two containers, `files-import` and `helper`) runs before the MongoDB
  workload and LibreChat are created; both are created only after it has ended well. It unpacks the
  files into the empty folder, starts a MongoDB on the folder, loads the dump, compares the number
  of collections and documents with the backup and stops the server cleanly. Then MongoDB and
  LibreChat start on it. The job runs once per backup (a note in the backups bucket); a later update
  does not run it again.
- **Accounts after a restore are those of the backup.** People sign in with the passwords of the
  **old** site; the administrator password in the new site's secret does not sign in.
- **API keys that users saved in LibreChat need the keys of the old site.** They are encrypted with `CREDS_KEY` /
  `CREDS_IV`, which each site generates for itself and which are not in a backup. A restore into a site with other
  keys stops before it changes anything and says so; give the new site the old keys at its first deployment
  (`restore_data_keys`, see "Keys after a restore" below). Restored without them, the saved keys cannot be read and
  must be entered again.
- An archive made before this (it holds the live database files and no dump) is still restored, as
  files. The job says "WARNING: this backup holds nothing for the helper container ... The files
  were restored as they were read from the disk", and MongoDB repairs them at its start, as after a
  power cut.
- With a MongoDB of your own (`mongodb_uri` set) the job has no second container: the backup then
  holds only LibreChat's files, and the database is yours to back up.
- Before this change the archive held the live files of the running MongoDB, and a restore by the
  module was refused ("already holds files"), because MongoDB started with the application and wrote
  into the folder first.

*Seen live on 26 December 2026.* An existing site updated to this code had all its records
afterwards (3 of 3 presets, 51 of 51, the uploaded picture). A backup run took 36 seconds: "MongoDB
files: 303 MB", "dump made from a copy that was opened and checked: 38 collections, 110 documents,
all valid"; the archive was 77 869 bytes with 13 entries and no live database file; neither pod
restarted. A restore into a new site: the job took 61 seconds, "Files and folders restored: 7 of 7",
"In the backup: collections 38, documents 110. Loaded: collections 38, documents 110", "MongoDB dump
loaded and the server stopped cleanly"; MongoDB started 6 seconds after the job ended and LibreChat
14 seconds after that. An archive of the old kind restored by the same job: "294 of 294", the old
password signs in, 3 of 3 presets. Known and unchanged: after a pod is replaced the gateway answers
503 for about a minute.

### Group 18 — Custom SQL Scripts

Not applicable — LibreChat does not use Cloud SQL. See [App_GKE](App_GKE.md) for
the shared mechanics.

### Group 19 — Custom Domain, Static IP & Networking

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provision Kubernetes Gateway for custom hostnames + managed certificate. |
| `application_domains` | `[]` | Hostnames to serve. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |

### Group 20 — Identity-Aware Proxy (IAP)

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in in front of LibreChat. |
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

### Group 22 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter (requires `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | Access level CIDRs / dry-run mode. |
| `enable_audit_logging` | `false` | Detailed Cloud Audit Logs. |

**Keys after a restore.** Part of what this application keeps is stored under keys that this module generates and keeps in secrets of the site (the output `data_key_secrets` names them) — `CREDS_KEY`: the API keys that users saved in LibreChat; `CREDS_IV`: the API keys that users saved in LibreChat (used together with CREDS_KEY). They are not in a backup. Each backup notes a fingerprint of each, and a restore into a site with other keys stops before it changes anything and says how to go on. Keep the values where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give them to the site you restore into at its first deployment: `restore_data_keys = { CREDS_KEY = "...", CREDS_IV = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_GKE guide, "Keys after a restore".

---

## 5. Outputs

These values are returned on a successful deployment and are the quickest way to locate and
explore the running resources.

| Output | Description |
|---|---|
| `service_name` | Kubernetes Service name. |
| `namespace` | Namespace the workload runs in. |
| `service_cluster_ip` | In-cluster ClusterIP. |
| `stage_service_cluster_ips` | Map of ClusterIPs for stage-specific services (Cloud Deploy). |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `service_url` | URL to reach LibreChat. |
| `storage_buckets` | Created Cloud Storage buckets (includes the uploads bucket). |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `initialization_jobs` | Names of any setup jobs that were run. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `github_repository_url` / `github_repository_owner` / `github_repository_name` / `cicd_configuration` | CI/CD status and details. |
| `artifact_registry_repository` / `cloudbuild_trigger_name` / `cloudbuild_trigger_id` | Registry and build trigger. |
| `kubernetes_ready` | Whether the cluster and workload are ready. False on first apply of a new inline cluster — re-run apply to complete. |
| `vpc_sc_enabled` / `vpc_sc_perimeter_name` / `vpc_sc_dry_run_mode` | VPC-SC status. |
| `audit_logging_enabled` / `artifact_registry_cmek_enabled` | Audit logging and CMEK status. |
| `admin_password_secret` | Secret Manager secret with the generated first password of the administrator (sign in with admin_email, default admin@example.com). |

---

## 6. Configuration Pitfalls & Sensible Defaults

> Risk: **Critical** (data loss / outage / security) — **High** (service degraded) —
> **Medium** (cost or partial degradation) — **Low** (minor).

| Setting | Sensible value | Risk | Consequence if wrong |
|---|---|---|---|
| `CREDS_KEY` / `CREDS_IV` (auto-generated) | set once | Critical | AES-GCM keys for saved AI provider credentials. Rotating after users have saved keys destroys all stored credentials — every user must re-enter their API keys. |
| `mongodb_uri` | leave default (in-namespace `mongo:7` helper) or set explicitly | Critical | LibreChat requires MongoDB. The default in-namespace `mongo:7` helper needs `enable_nfs = true` for its data directory; overriding `mongodb_uri` to `""` on the `LibreChat_Common` call (bypassing this module's default wiring) with a broken Firestore/Atlas configuration crashes the pod on startup and serves no traffic. |
| `enable_cloudsql_volume` | `false` | Critical | Must remain `false`. Enabling injects a Cloud SQL Auth Proxy sidecar that conflicts with the MongoDB-only connection routing. |
| `database_type` | `NONE` | Critical | Setting to a SQL engine provisions an unused Cloud SQL instance at extra cost without benefiting LibreChat. |
| `secret_environment_variables` (AI keys) | use secrets | Critical | AI provider keys passed as plain `environment_variables` are visible in `kubectl describe pod` and GCP audit logs. Always use Secret Manager references. |
| `iap_oauth_client_id` / `_secret` | set when IAP enabled | Critical | Required when `enable_iap = true`. If not provided, the IAP gateway fails to initialise and the service becomes unreachable. |
| `quota_memory_requests` / `_limits` | binary units | Critical | Bare integers are bytes and block all scheduling. |
| `registration` | `closed` on an existing site | High | On an existing site it stays open until you close it: anyone with the URL can create an account. |
| `enable_redis` | `true` for multi-replica | High | Without Redis, pod restarts and rescheduling drop all active sessions and SSE streams routed to that pod. |
| `redis_host` | explicit endpoint | High | Required when `enable_redis = true`. If empty, LibreChat fails to connect to Redis on startup. |
| `timeout_seconds` | `600` | High | SSE streaming for long AI responses can exceed several minutes. Insufficient timeout truncates responses mid-stream. |
| `min_instance_count` | `1` | High | Scale-to-zero drops all in-flight SSE streams and causes cold-start latency on wakeup. |
| `JWT_SECRET` (auto-generated) | set once | High | Rotating invalidates all active sessions simultaneously. Plan rotation during a maintenance window. |
| `enable_nfs` | `true` (the default) with the default MongoDB helper | High | The in-namespace `mongo:7` helper (the default database backend) mounts its data directory (`/data/db`) from the NFS volume — turning `enable_nfs` off with the helper active leaves it with no volume to mount. Also needed for multi-replica deployments so uploaded files are not pod-local. |
| `backup_schedule` | set for production | High | Without it nothing copies the shared disk or the buckets to the backups bucket. With it, the built-in MongoDB is in the archive as a checked dump (up to 1 GB of database files); a Firestore or a MongoDB of your own (`mongodb_uri`) is not covered. |
| `application_version` | pinned release | Medium | `latest` can introduce breaking MongoDB schema changes or API incompatibilities on unplanned upgrades. |
| `enable_iap` / `enable_cloud_armor` | enable for production | Medium | LibreChat is otherwise directly reachable from the public internet with only application-level login protecting it. |
| `pdb_min_available` vs `min_instance_count` | leave headroom | Medium | `1`/`1` can stall node upgrades (single pod cannot be evicted). |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity, autoscaling,
ingress and certificates, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, backups, and
image mirroring — see **[App_GKE](App_GKE.md)**. LibreChat-specific application configuration
shared with the Cloud Run variant is described in **[LibreChat_Common](LibreChat_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: LibreChat on GKE Autopilot](../labs/LibreChat_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [LibreChat on Google Cloud Run](LibreChat_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [LibreChat Common — Shared Application Configuration](LibreChat_Common.md) — the configuration shared by both deployment targets.
