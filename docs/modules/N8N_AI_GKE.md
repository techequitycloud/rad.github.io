---
title: "N8N AI on GKE Autopilot"
description: "Configuration reference for deploying N8N AI on GKE Autopilot with the RAD module — variables, architecture, networking, and operations."
---

# N8N AI on GKE Autopilot

<img src="https://storage.googleapis.com/rad-public-2b65/rad-modules/modules/N8N_AI_GKE.png" alt="N8N AI on GKE Autopilot" style={{maxWidth: "100%", borderRadius: "8px"}} />

n8n is an open-source workflow automation platform with a visual node-based interface for
connecting services, running logic, and building AI-powered pipelines. This module deploys
n8n on **GKE Autopilot** alongside two companion AI services — **Qdrant** (vector database
for RAG and semantic search) and **Ollama** (local LLM inference for privacy-first AI) — on
top of the [App_GKE](App_GKE.md) foundation, which provisions and manages the shared Google
Cloud and Kubernetes infrastructure.

This guide focuses on the cloud services n8n AI uses and how to explore and operate them from
the Google Cloud Console and the command line. For the mechanics common to every GKE
application — Workload Identity, ingress, autoscaling, CI/CD, Cloud Armor, IAP, Binary
Authorization, VPC Service Controls, backups, and the deployment lifecycle — refer to the
[App_GKE foundation guide](App_GKE.md) rather than repeating them here.

---

## What N8N_AI costs on RAD, and how that compares

**Running N8N_AI in your own GCP project costs about $149.81/month in Google Cloud charges; RAD's module fee is a one-time 175 credits (or 157.5 credits in a RAD-managed project), covering setup and support -- not the ongoing cloud bill, which Google bills you directly in your own project or RAD meters hourly in credits in a RAD-managed one.**
If a lower running cost matters more than the deployment target, see the Cloud Run guide for the lower-cost option; otherwise, if you deploy into a RAD-managed project you can pause the whole thing for free when you are not using it -- see [Pause it for free](#pause-it-for-free-delete-a-rad-managed-project-restore-it-when-you-need-it) below.

### What you pay on RAD

| | Your own project | RAD-managed project |
|---|---|---|
| Module fee | 175 credits, once | 157.5 credits, once (10% lower) |
| Builds | Included in the price: no build charge to create, 5 updates a month (UTC calendar month) free and then 2 credits each, and nothing to delete or for a failed build, up to 10 failed builds a day (UTC). Lab sessions and client projects are the exception: they are still charged for build time by the minute | The same |
| Google Cloud running cost | ~$149.81/month, billed to your own billing account at Google's list price | ~146 credits/day, metered hourly by RAD at list price plus margin |

**Default running cost in your own project**

| Resource | US$/month (Google list price, us-central1) |
|---|---|
| GKE Autopilot pod, 2x vCPU / 4 GiB | $79.35 |
| Cloud SQL for PostgreSQL, 1 vCPU / 3.75 GB, zonal, 10 GB SSD | $51.02 |
| NFS/cache file server (small VM) | $13.43 |
| Cloud NAT and networking | $5.00 |
| Cloud Storage (add-ons, backups) | $1.00 |
| GKE cluster management fee | shared across every GKE app in the project; $0 if this is your only cluster, else ~$73 |
| **Total** | **$149.81** |

### How it compares

- There is no verified official managed SaaS for N8N_AI to compare against, so the honest baseline is a bare VPS: Hetzner CPX22 (2 vCPU/4GB) runs about **$24/month**, a DigitalOcean 2 vCPU/4GB Droplet is also **$24/month**, and a GCP Compute Engine e2-standard-2 (2 vCPU/8GB) is about **$49/month** -- plus the admin's own time for backups, security patches and upgrades, which RAD's managed Cloud SQL, Secret Manager and monitoring cover for you.
- RAD is not meant to be cheaper than a VPS in cash terms, and usually is not -- for a privacy-first AI automation stack (workflows + vector search + local LLM serving), the real argument is what RAD manages for you (backups, patching, secrets, monitoring) rather than the sticker price.
- Either way, this is a privacy-first AI automation stack (workflows + vector search + local LLM serving), so the running cost above is what actually drives the bill, not the module fee -- and that running cost is the one you can pause (see below).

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
to delete N8N_AI outright and redeploy it later. A redeploy costs the module fee again (builds are included) -- 175 credits.

Deleting saves money only once N8N_AI would otherwise sit unused long enough to clear that
redeploy cost against its own daily running cost -- against the own-project total above, that
works out to about 4 days or more. Most of the running cost here is usually the database and the shared file/cache VM; they stop only when nothing else in the project uses them, so deleting this app while something else shares the project saves only this app's own compute part.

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

**Sources (8 October 2026):** Google Cloud Billing Catalog API list prices; radmodules.dev/pricing for RAD's own fees and daily-credit estimates; https://cloud.google.com/resource-manager/docs/delete-restore-projects for the pause/restore mechanics.

## 1. Overview

N8N AI runs as a Node.js workflow workload alongside Qdrant and Ollama Kubernetes Deployments.
The deployment wires together a focused set of Google Cloud services:

| Capability | Google Cloud service | Notes |
|---|---|---|
| Compute | GKE Autopilot | n8n + Qdrant + Ollama Deployments, 2 vCPU / 4 GiB by default for n8n |
| Database | Cloud SQL for PostgreSQL 15 | Required — n8n requires PostgreSQL; the engine is fixed |
| Object storage | Cloud Storage (GCS Fuse) | Shared AI data bucket mounted at `/mnt/gcs`; workflow data at `/home/node/.n8n` |
| Shared files | Filestore (NFS) | Shared NFS volume for cross-replica persistence; doubles as default Redis host |
| Cache & queue | Redis | Address passed to n8n; used only if you set up queue mode yourself |
| Vector database | Qdrant (in-cluster) | Deployed as a companion Kubernetes Deployment; internal-only ClusterIP service |
| LLM inference | Ollama (in-cluster) | Deployed as a companion Kubernetes Deployment; internal-only ClusterIP service |
| Secrets | Secret Manager | Auto-generated `N8N_ENCRYPTION_KEY` and `N8N_SMTP_PASS`; synced to Kubernetes Secrets |
| Ingress | Cloud Load Balancing | External LoadBalancer, optional custom domain + managed certificate via Gateway API |

**Sensible defaults worth knowing up front:**

- **PostgreSQL 15 is mandatory.** The database engine is fixed by the common configuration;
  changing `database_type` to MySQL breaks startup.
- **`N8N_ENCRYPTION_KEY` is auto-generated** and stored in Secret Manager. Back it up before
  destroying the module — credentials encrypted with one key cannot be decrypted with a
  different key.
- **Qdrant and Ollama run as internal-only Kubernetes Deployments** in the same namespace as
  n8n, each with a ClusterIP service. They are not exposed outside the cluster.
- **GCS Fuse persistence** keeps Qdrant's vector index (`/mnt/gcs/qdrant`) and Ollama's
  model weights (`/mnt/gcs/ollama/models`) durable across pod restarts.
- **One copy of n8n runs.** Without queue mode, several copies can run the same trigger more
  than once, so the module runs one unless `environment_variables` sets
  `EXECUTIONS_MODE = "queue"`. Redis is used only in that mode, which the module does not set up.
- **The first owner is created for you** from `admin_email` and a generated password, before the
  site is public. The password is in the secret named by the `admin_password_secret` output.
- **`/metrics` is off**, because it has no sign-in. `N8N_METRICS = "true"` in
  `environment_variables` turns it on; do that only if the site is not public.
- **`min_instance_count` defaults to `0`.** GKE HPA does not support true scale-to-zero the
  same way Cloud Run does; set to `1` for reliable webhook availability.

---


**Its own Redis databases.** On the tenant's shared Redis this site uses its own block of ten
databases; the platform gives the first as `RAD_REDIS_DATABASE`. Until 2026-12-26 it used
database 0, which every other site of this app in the tenant used too, so one site could
read the other's cache and take its queued jobs. At the first update after that date the site
moves to its own databases, and what was in the old one is left behind, once: users may have to
sign in again, and a job that was waiting at that moment does not run. With `redis_host` set
(a Redis of your own) nothing changes.

## 2. Google Cloud Services & How to Explore Them

All commands assume you have run
`gcloud container clusters get-credentials <cluster> --region <region> --project <project>`
and that `PROJECT`, `REGION`, `NAMESPACE`, and `SERVICE` are set. `SERVICE` is the output `service_name`:
the n8n Deployment has this name, the others are `$SERVICE-qdrant` and `$SERVICE-ollama`. If you changed `application_name`, use your
name instead of `n8nai` after `-c` and in `app=`. The namespace
and other identifiers are reported in the deployment [Outputs](#5-outputs).

### A. GKE Autopilot — the n8n AI workload

n8n, Qdrant, and Ollama each run as a separate Kubernetes Deployment in the same namespace.
Horizontal Pod Autoscaling governs n8n replica count between the minimum and maximum limits.
Qdrant and Ollama are fixed at one replica each.

- **Console:** Kubernetes Engine → Workloads → select each workload to see pods, revisions,
  and events. Kubernetes Engine → Services & Ingress shows external IPs and ClusterIP
  endpoints.
- **CLI:**
  ```bash
  kubectl get deployments,svc,hpa -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/"$SERVICE" -c n8nai --tail=100
  kubectl logs -n "$NAMESPACE" deploy/"$SERVICE-qdrant" --tail=50
  kubectl logs -n "$NAMESPACE" deploy/"$SERVICE-ollama" --tail=50
  kubectl describe hpa -n "$NAMESPACE"
  ```

See [App_GKE](App_GKE.md) for Autopilot, scaling, and workload type details.

### B. Cloud SQL for PostgreSQL 15

n8n stores all workflow definitions, execution history, and credentials in a managed Cloud
SQL for PostgreSQL 15 instance. Pods reach it privately through the **Cloud SQL Auth Proxy**
sidecar over a Unix socket at `127.0.0.1`. On first deploy a `db-init` job creates the
application database and user.

- **Console:** SQL → select the instance for connections, backups, flags, and metrics.
- **CLI:**
  ```bash
  gcloud sql instances list --project "$PROJECT"
  gcloud sql instances describe <instance-name> --project "$PROJECT"
  # To run SQL, use Cloud SQL Studio in the console (see App_GKE, "Finding Your Site's Names"):
  # the database has no public address, so "gcloud sql connect" cannot reach it.
  ```

The instance name, database name, user, and the Secret Manager secret holding the password
are all surfaced in the [Outputs](#5-outputs). For the connection model, automated backups,
and password rotation, see [App_GKE](App_GKE.md).

### C. Cloud Storage (GCS Fuse) and Filestore (NFS)

A shared **Cloud Storage** bucket is mounted into every container via GCS Fuse:

- n8n workflow data and credentials at `/home/node/.n8n`
- Qdrant's vector index at `/mnt/gcs/qdrant`
- Ollama's model weights at `/mnt/gcs/ollama/models`

**Filestore (NFS)** is enabled by default and provides a shared persistent volume for
multi-replica data and doubles as the default Redis endpoint.

- **Console:** Cloud Storage → Buckets for the AI data bucket; Filestore → Instances for
  the NFS share.
- **CLI:**
  ```bash
  gcloud storage buckets list --project "$PROJECT"
  gcloud storage ls gs://<ai-data-bucket>/          # bucket name is in the Outputs
  gcloud compute instances list --project "$PROJECT" --filter="name~nfs"   # the default file server; a Filestore server: gcloud filestore instances list
  kubectl exec -n "$NAMESPACE" deploy/"$SERVICE" -c n8nai -- df -h | grep -E "gcs|nfs"
  ```

See [App_GKE](App_GKE.md) for NFS provisioning, GCS Fuse, and CMEK options.

### D. Redis

The module passes a Redis address to n8n, but n8n uses Redis only in **queue mode**. This
module does not set queue mode up: it sets no `EXECUTIONS_MODE` and starts no workers, so n8n
runs in its default mode and does not use Redis. To build queue mode yourself, set
`EXECUTIONS_MODE = "queue"` in `environment_variables` and run the n8n workers; that has not
been tested with this module. When no Redis host is set and NFS is enabled, the address is the
NFS server's IP.

- **Console:** Memorystore → Redis (if using a managed instance).
- **CLI:**
  ```bash
  kubectl describe pod -n "$NAMESPACE" -l app=n8nai | grep -E "REDIS"
  # From a host in the site's network. "NOAUTH" also means it is reachable: the shared Redis has a password.
  redis-cli -h <redis-host> ping
  ```

### E. Qdrant — vector database

Qdrant provides high-performance vector similarity search for RAG pipelines, document
embeddings, and AI memory within n8n workflows. It is deployed as an internal-only
Kubernetes Deployment and is reachable from n8n via the `QDRANT_URL` environment variable,
which points to its ClusterIP service.

- **Console:** Kubernetes Engine → Workloads → select the Deployment that ends in `-qdrant`.
- **CLI:**
  ```bash
  kubectl get deployment "$SERVICE-qdrant" -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/"$SERVICE-qdrant" --tail=50
  # Confirm QDRANT_URL is injected into n8n
  kubectl describe pod -n "$NAMESPACE" -l app=n8nai | grep QDRANT_URL
  # Check Qdrant's health endpoint from inside the cluster
  kubectl exec -n "$NAMESPACE" deploy/"$SERVICE" -c n8nai -- curl -s "http://$SERVICE-qdrant:6333/healthz"
  ```

### F. Ollama — local LLM server

Ollama runs open-source language models (Llama 3, Mistral, Gemma) directly on your
infrastructure, enabling privacy-first AI inference without external API dependencies. It is
an internal-only Kubernetes Deployment; `OLLAMA_HOST` is injected into n8n to reach it.

- **Console:** Kubernetes Engine → Workloads → select the Deployment that ends in `-ollama`.
- **CLI:**
  ```bash
  kubectl get deployment "$SERVICE-ollama" -n "$NAMESPACE"
  kubectl logs -n "$NAMESPACE" deploy/"$SERVICE-ollama" --tail=50
  # Confirm OLLAMA_HOST is injected into n8n
  kubectl describe pod -n "$NAMESPACE" -l app=n8nai | grep OLLAMA_HOST
  # List models loaded in Ollama (from inside the cluster)
  kubectl exec -n "$NAMESPACE" deploy/"$SERVICE" -c n8nai -- curl -s "http://$SERVICE-ollama:11434/api/tags"
  ```

A new site has no language model. Load the one you want (names: https://ollama.com/library); it must fit into
`memory_limit`, which counts for n8n and for Ollama, each: a higher value is paid for twice. It is kept in the bucket, so it is still there after the pod is replaced; the first answer after that
takes longer while the model is read again.

```bash
kubectl exec -n "$NAMESPACE" deploy/"$SERVICE-ollama" -c ollama -- ollama pull smollm:135m   # a very small one, to try it
```

In n8n, use `OLLAMA_HOST` as the base URL of the Ollama credential.

### G. Secret Manager

The n8n encryption key and SMTP password are generated automatically and stored as Secret
Manager secrets, then synced to Kubernetes Secrets and injected into pods at runtime.

- **Console:** Security → Secret Manager.
- **CLI:**
  ```bash
  gcloud secrets list --project "$PROJECT"
  gcloud secrets versions access latest --secret=<encryption-key-secret> --project "$PROJECT"
  ```

The database password secret name is in the [Outputs](#5-outputs). See
[App_GKE](App_GKE.md) for the Secret Store CSI integration and rotation.

### H. Networking & ingress

By default the workload is exposed through an external Cloud Load Balancing IP. Custom
domain support via the Kubernetes Gateway API with a Google-managed certificate is enabled
by default (`enable_custom_domain = true`), and a static IP is reserved by default so the
address survives redeploys.

- **Console:** Network services → Load balancing; VPC network → IP addresses.
- **CLI:**
  ```bash
  kubectl get gateway,httproute,svc -n "$NAMESPACE"
  gcloud compute addresses list --project "$PROJECT"
  ```

See [App_GKE](App_GKE.md) for custom domains, Cloud CDN, and static IP.

### I. Cloud Logging & Monitoring

Pod stdout/stderr flows to Cloud Logging; GKE and Cloud SQL metrics flow to Cloud
Monitoring. Optional uptime checks and alert policies are available.

- **Console:** Logging → Logs Explorer; Monitoring → Dashboards / Alerting.
- **CLI:**
  ```bash
  gcloud logging read \
    'resource.type="k8s_container" AND resource.labels.namespace_name="'"$NAMESPACE"'"' \
    --project "$PROJECT" --limit 50
  ```

---

## 3. N8N AI Application Behaviour

- **First-deploy database setup.** A `db-init` Kubernetes Job runs before the n8n Deployment
  starts. It creates the `n8n_db` PostgreSQL database and `n8n_user` user via the Cloud SQL
  Auth Proxy socket, grants full privileges, and shuts down the proxy cleanly. The job is
  idempotent and safe to re-run.
- **Encryption key.** `N8N_ENCRYPTION_KEY` is auto-generated on first deploy and stored in
  Secret Manager. **Back up this secret before destroying the module.** All n8n credentials
  (API keys, OAuth tokens, workflow passwords) are encrypted with this key; they cannot be
  decrypted after a re-deploy with a different key.
- **Health probes.** The startup probe targets `GET /` on port 5678 with a 120-second initial
  delay, giving n8n time to connect to PostgreSQL and load workflow state. The liveness probe
  checks the same path after startup.
- **Webhook and editor URLs.** `WEBHOOK_URL` and `N8N_EDITOR_BASE_URL` are set to the
  predicted service URL before the Deployment is created so webhooks work without a
  post-deploy re-apply.
- **Version updates.** Changing `application_version` builds an image with that n8n release, and
  n8n upgrades its database at the first start. Back up the database first: n8n does not support
  going back to an older release.
- **SMTP password.** `N8N_SMTP_PASS` is auto-generated as a placeholder. Replace the secret
  value in Secret Manager with real SMTP credentials before enabling email sending.
- **Inspect scheduled jobs and CronJobs:**
  ```bash
  kubectl get jobs -n "$NAMESPACE" --sort-by=.metadata.creationTimestamp
  kubectl get cronjobs -n "$NAMESPACE"
  ```

---

## 4. Configuration Variables

Variables are grouped exactly as they appear on the deployment platform. Only settings
specific to or notable for n8n AI are listed; every other input is inherited from
[App_GKE](App_GKE.md) with its standard behaviour and defaults.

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
| `application_name` | `n8nai` | Base name for resources. **Do not change after first deploy.** |
| `application_display_name` | `N8N AI Starter Kit` | Friendly name shown in the Console. |
| `description` | _(set)_ | Workload description annotation. |
| `application_version` | `2.49.9` | The n8n release to install: an exact version, 2.4.7 or newer. `latest` installs 2.49.9. |

### Group 4 — Runtime & Scaling

| Variable | Default | Description |
|---|---|---|
| `deploy_application` | `true` | Set `false` to provision infrastructure only. |
| `cpu_limit` | `2000m` | CPU per n8n pod; also inherited by Ollama. 2 vCPU recommended. |
| `memory_limit` | `4Gi` | Memory per n8n pod; also inherited by Ollama. 4 GiB minimum for AI workloads. |
| `min_instance_count` | `0` | Minimum n8n replicas. Set to `1` for continuous webhook availability. |
| `max_instance_count` | `1` | Used only with `EXECUTIONS_MODE = "queue"`; otherwise one copy runs. |
| `enable_cloudsql_volume` | `true` | Cloud SQL Auth Proxy sidecar for socket connections. |
| `enable_vertical_pod_autoscaling` | `false` | Let Autopilot tune resource requests automatically. |
| `timeout_seconds` | `300` | Max request duration; increase for long AI inference workflows. |

### Group 5 — Environment Variables & Secrets

| Variable | Default | Description |
|---|---|---|
| `environment_variables` | SMTP placeholders | Non-sensitive settings. Core n8n vars are injected automatically; do not set `N8N_PORT`, `DB_TYPE`, `DB_POSTGRESDB_*`, `N8N_ENCRYPTION_KEY`, `WEBHOOK_URL`, `QDRANT_URL`, or `OLLAMA_HOST`. |
| `secret_environment_variables` | `{}` | Map of env var → Secret Manager secret name. Use for external AI provider API keys. |
| `secret_rotation_period` | `2592000s` | Secret Manager rotation notification frequency (30 days). Configures a Pub/Sub notification when rotation is due. |

**Mail.** Fill in `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_SSL` and `EMAIL_FROM` in `environment_variables`; the start
script hands them to n8n under n8n's own names (`N8N_SMTP_*`). `SMTP_SSL` is `true` for port 465 and `false` for port 587,
where n8n switches to encryption by itself. `EMAIL_FROM` is needed when the user name is no mail address (SendGrid: `apikey`). Google Cloud blocks port 25 to outside servers. The password is `SMTP_PASSWORD`
(as a reference in `secret_environment_variables`) or a new version of the secret behind `N8N_SMTP_PASS`. Whoever sets
`N8N_SMTP_HOST` uses n8n's own names for all of them, and the names above are then ignored.

### Group 6 — GKE Backend & Cluster

| Variable | Default | Description |
|---|---|---|
| `service_type` | `LoadBalancer` | How the Service is exposed. |
| `session_affinity` | `None` | n8n AI is stateless across instances with Redis. Change to `ClientIP` only if needed. |
| `workload_type` | `null` | Auto-resolves to StatefulSet when per-pod storage is enabled. |
| `network_tags` | `['nfsserver']` | Required for NFS connectivity firewall rules. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `gke_cluster_name` | `""` | Leave empty for auto-discovery. |
| `namespace_name` | `""` | Leave empty to auto-generate. |
| `prereq_subnet_cidr_override` | `""` | Override for the inline VPC primary subnet CIDR. Empty derives a unique /24 per deployment from the random deployment ID; set to the previously-applied value on existing deployments to avoid resource replacement. |

### Group 7 — StatefulSet

| Variable | Default | Description |
|---|---|---|
| `stateful_pvc_enabled` | `null` | Enable PVC templates in the StatefulSet. Setting `true` auto-selects StatefulSet. |
| `stateful_pvc_size` | `10Gi` | Storage size for each PVC. |
| `stateful_pvc_mount_path` | `/data` | Container path where the PVC is mounted. |
| `stateful_pvc_storage_class` | `standard-rwo` | Kubernetes StorageClass for PVCs. |

### Group 8 — Resource Quota

| Variable | Default | Description |
|---|---|---|
| `enable_resource_quota` | `false` | Cap namespace CPU/memory/object counts. |
| `quota_memory_requests` / `quota_memory_limits` | `""` | **Must use binary units (`4Gi`, `8192Mi`)** — bare integers are treated as bytes and block scheduling. |

### Group 9 — Reliability Policies

| Variable | Default | Description |
|---|---|---|
| `enable_pod_disruption_budget` | `true` | Protect availability during node upgrades. |
| `pdb_min_available` | `1` | Raise `min_instance_count` above 1 if you need eviction headroom. |
| `enable_topology_spread` | `false` | Spread n8n, Qdrant, and Ollama pods across zones. |

### Group 10 — Observability & Health

| Variable | Default | Description |
|---|---|---|
| `startup_probe` | HTTP `/` — 120s delay | n8n startup probe; generous delay allows DB connect + workflow load. |
| `liveness_probe` | HTTP `/` — 30s delay | n8n liveness probe. |
| `startup_probe_config` | TCP — enabled | App_GKE-standard startup probe. |
| `health_check_config` | HTTP `/` — enabled | App_GKE-standard liveness probe. |
| `uptime_check_config` | disabled | Enable for production monitoring. |
| `alert_policies` | `[]` | Optional metric alert policies. |

### Group 11 — Workload Automation

| Variable | Default | Description |
|---|---|---|
| `initialization_jobs` | `[]` | Your own setup jobs. They run in addition to `db-init` and `n8n-prepare`; a job with one of those names replaces it. |
| `cron_jobs` | `[]` | Scheduled CronJobs for periodic tasks (exports, maintenance). |
| `additional_services` | `[]` | Extra sidecar or helper Deployments alongside n8n. |

### Group 12 — CI/CD & GitHub Integration

Standard App_GKE Cloud Build / Cloud Deploy integration — see
[App_GKE](App_GKE.md). Key inputs: `enable_cicd_trigger`,
`github_repository_url`, `github_token`, `enable_cloud_deploy`.

With Cloud Deploy (`enable_cloud_deploy`), each stage has its own database, buckets and files, and starts empty: what the site holds so far stays where it is and is not copied.

### Group 13 — Filesystem (NFS)

| Variable | Default | Description |
|---|---|---|
| `enable_nfs` | `true` | Shared Filestore volume for workflow data and default Redis host discovery. |
| `nfs_mount_path` | `/mnt/nfs` | Mount path inside the container. |
| `nfs_volume_name` | `nfs-data-volume` | Volume name for the NFS mount. Override when mounting a second NFS share alongside the first. |

### Group 14 — Cloud Storage & Artifact Registry

| Variable | Default | Description |
|---|---|---|
| `create_cloud_storage` | `true` | Provision GCS buckets. |
| `storage_buckets` | `[]` | Additional buckets beyond the auto-provisioned AI data bucket. |
| `gcs_volumes` | `[]` | Additional GCS Fuse mounts. |
| `manage_storage_kms_iam` / `enable_artifact_registry_cmek` | `false` | CMEK options. |

### Group 15 — Redis

| Variable | Default | Description |
|---|---|---|
| `enable_redis` | `true` | Pass a Redis address to n8n. Used only in queue mode, which the module does not set up. |
| `redis_host` | `""` | Leave empty to use the NFS server IP; set explicitly for a Memorystore instance. |
| `redis_port` | `6379` | Redis port. |
| `redis_auth` | `""` | Optional Redis auth password (sensitive). |

### Group 16 — Database Backend

| Variable | Default | Description |
|---|---|---|
| `db_name` | `n8n_db` | PostgreSQL database name. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `n8n_user` | Application user. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | Generated password length (16–64). |
| `enable_auto_password_rotation` | `false` | Zero-downtime DB password rotation. |
| `enable_mysql_plugins` | `false` | Enable automatic installation of MySQL plugins. Only applicable to MySQL databases; `N8N_AI_Common` fixes `database_type` to PostgreSQL 15, so this is inert for n8n's own database. |
| `mysql_plugins` | `[]` | List of MySQL plugins to install (e.g. `validate_password`, `audit_log`). Only applicable to MySQL databases. |

### Group 17 — Backup & Maintenance

| Variable | Default | Description |
|---|---|---|
| `backup_schedule` | `0 2 * * *` | Automated backup cron (UTC). |
| `backup_retention_days` | `7` | Retention; raise to 30–90 for production/compliance. |
| `enable_backup_import` / `backup_source` / `backup_file` | restore options | Restore from a backup on deploy. |
| `restore_data_keys` | `{}` | Only at the first deployment of a site you restore into: the keys of the site that made the backup. See below. |

**Keys after a restore.** Part of what this application keeps is stored under a key that this module generates and keeps in a secret of the site (the output `data_key_secrets` names it) — `N8N_ENCRYPTION_KEY`: the credentials saved in n8n (the accounts and API keys its workflows use). It is not in a backup made since this version; older ones hold it, see below. Each backup notes a fingerprint of it, and a restore into a site with another key stops before it changes anything and says how to go on. Keep the value where you keep copies of your backups (`gcloud secrets versions access latest --secret=NAME`) and give it to the site you restore into at its first deployment: `restore_data_keys = { N8N_ENCRYPTION_KEY = "..." }`. A key is taken only when the site's secret is made; on a site that exists the setting changes nothing. Details: the App_GKE guide, "Keys after a restore".

**Older backups hold the key.** n8n writes its key in plain text into its own folder on the shared disk, and backups made
before this version copied that folder. The key is in such an archive as `nfs_files/n8n/.n8n/config`, beside the
database: whoever can read the archive can open every credential saved in n8n. Backups made since leave this one file
out, and the log of the backup job says so; n8n makes the file again at its next start. For the older ones:

- See which archives hold it: `gcloud storage cat gs://BUCKET/backups/backup-TIME.tar.gz | tar -tz | grep n8n/.n8n/config`
- Limit who can read the backups bucket, and any place you copied an archive to.
- Make a new backup first. Then delete the older archives you no longer need:
  `gcloud storage rm gs://BUCKET/backups/backup-TIME.tar.gz`. A deleted archive can still be brought back for a while,
  because the bucket keeps deleted files. The backup job also removes archives older than `backup_retention_days`,
  but it always keeps the newest three.
- If somebody who should not have read an archive may have done so, change the passwords and tokens of the accounts
  saved in n8n. Do not change `N8N_ENCRYPTION_KEY` itself: what is saved under it could no longer be read.

### Group 18 — Custom SQL Scripts

`enable_custom_sql_scripts`, `custom_sql_scripts_bucket`, `custom_sql_scripts_path`,
`custom_sql_scripts_use_root` — run SQL from a GCS bucket after provisioning. See
[App_GKE](App_GKE.md).

### Group 19 — Custom Domain, Static IP & Networking

| Variable | Default | Description |
|---|---|---|
| `enable_custom_domain` | `true` | Provision Kubernetes Gateway API for custom hostnames + managed certificate. |
| `application_domains` | `[]` | Hostnames to serve. |
| `reserve_static_ip` | `true` | Stable external IP across redeploys. |

### Group 20 — Identity-Aware Proxy (IAP)

| Variable | Default | Description |
|---|---|---|
| `enable_iap` | `false` | Require Google sign-in in front of n8n. **Note:** enabling IAP blocks public webhook endpoints. |
| `iap_authorized_users` / `iap_authorized_groups` | `[]` | Who may access. |
| `iap_oauth_client_id` / `iap_oauth_client_secret` | `""` | Required when IAP is enabled (sensitive). |

> A person allowed into one app with IAP also passes the Google sign-in of the other apps with IAP in the same project:
> have only one per project, or the same people in all. More in [App_GKE](./App_GKE.md#group-20--identity-aware-proxy).

### Group 21 — Cloud Armor & CDN

| Variable | Default | Description |
|---|---|---|
| `enable_cloud_armor` | `false` | Attach a Cloud Armor (WAF) policy to the Ingress backend. |
| `admin_ip_ranges` | `[]` | CIDRs allowed privileged access. |
| `cloud_armor_policy_name` | _(set)_ | Policy name. |
| `enable_cdn` | `false` | Enable Cloud CDN on the backend. |

### Group 22 — VPC Service Controls & Audit Logging

| Variable | Default | Description |
|---|---|---|
| `enable_vpc_sc` | `false` | Enforce a VPC-SC perimeter (requires `organization_id`). |
| `vpc_cidr_ranges` / `vpc_sc_dry_run` | _(set)_ | Access level CIDRs / dry-run mode. |
| `enable_audit_logging` | `false` | Detailed Cloud Audit Logs. |

### Group — AI Components

| Variable | Default | Description |
|---|---|---|
| `enable_ai_components` | `true` | Master toggle. Set `false` to deploy n8n without Qdrant or Ollama. |
| `enable_qdrant` | `true` | Deploy Qdrant as an internal-only Kubernetes Deployment. |
| `qdrant_version` | `v1.21.0` | Qdrant Docker image tag. Pin to a specific version for production stability. |
| `enable_ollama` | `true` | Deploy Ollama as an internal-only Kubernetes Deployment. |
| `ollama_version` | `0.40.25` | Ollama Docker image tag. Pin to a specific version for production stability. |
| `ollama_model` | `llama3.2` | Default model declaration. Note: this variable is not currently forwarded to the Ollama service — models must be pulled separately at the Ollama API level. |

---

## 5. Outputs

These values are returned on a successful deployment and are the quickest way to locate and
explore the running resources.

| Output | Description |
|---|---|
| `admin_password_secret` | Secret with the generated password of the first owner. |
| `service_name` | Kubernetes Service name for the n8n workload. |
| `namespace` | Namespace all workloads (n8n, Qdrant, Ollama) run in. |
| `service_cluster_ip` | In-cluster ClusterIP for the n8n Service. |
| `stage_service_cluster_ips` | Map of ClusterIPs for stage-specific services (Cloud Deploy). |
| `service_external_ip` | External LoadBalancer IP (when a static IP is reserved). |
| `service_url` | URL to reach the n8n UI. |
| `database_instance_name` | Cloud SQL instance name. |
| `database_name` | Application database name (`n8n_db`). |
| `database_user` | Application database user (`n8n_user`). |
| `database_password_secret` | Secret Manager secret holding the DB password. |
| `database_host` / `database_port` | DB endpoint (127.0.0.1 via Auth Proxy) / port. |
| `storage_buckets` | Created Cloud Storage buckets (including the AI data bucket). |
| `network_name` / `network_exists` / `regions` | VPC network, presence, available regions. |
| `container_image` / `container_registry` | Deployed image and Artifact Registry repo. |
| `monitoring_enabled` / `monitoring_notification_channels` | Monitoring status and channels. |
| `initialization_jobs` / `db_import_job` | Names of the setup and (optional) import jobs. |
| `deployment_id` / `tenant_id` / `resource_prefix` | Naming identifiers. |
| `project_id` / `project_number` | Project identifiers. |
| `cicd_enabled` / `cicd_configuration` | CI/CD status and details (repo, trigger, registry). |
| `github_repository_url` / `github_repository_owner` / `github_repository_name` | Connected repo details. |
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
| `N8N_ENCRYPTION_KEY` (auto-generated) | Back up immediately | Critical | Changing after first run permanently destroys all saved n8n credentials. |
| `application_name` | `n8nai` — set once | Critical | Immutable after first deploy; renaming recreates all GCP and Kubernetes resources with data loss. |
| `db_name` / `db_user` | Never | None | Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `enable_backup_import` | `false` unless restoring | Critical | Enabling without a valid `backup_file` fails the import job. |
| `quota_memory_requests` / `_limits` | binary units | Critical | Bare integers are bytes and block all pod scheduling. |
| `enable_qdrant` | `true` | High | Active RAG workflows fail at runtime with connection errors if Qdrant is removed. |
| `enable_ollama` | `true` | High | Workflows using the local LLM node fail; only disable when using external AI providers exclusively. |
| `redis_host` | `""` (NFS) or explicit | High | When Redis is on but both `redis_host` and NFS are unset, n8n fails to start. |
| `memory_limit` | `4Gi` | High | AI workflows (embedding, vector search, LLM chaining) cause OOM kills below 4 GiB. |
| `max_instance_count` | `1` | High | More copies without queue mode can run the same trigger more than once; the module prevents it. |
| `min_instance_count` | `1` for webhooks | Medium | `0` may leave webhooks without a target pod; HPA state can be inconsistent on GKE. |
| `enable_nfs` | `true` | High | Qdrant and Ollama use GCS Fuse on the AI data bucket; without it model files and vector indexes are lost on pod restart. |
| `enable_iap` | only with valid OAuth creds | High | Enabling without `iap_oauth_client_id` / `iap_oauth_client_secret` blocks all access. IAP also blocks public webhooks. |
| `backup_retention_days` | `7` (raise for prod) | Medium | Too short for compliance retention. |
| `pdb_min_available` vs `min_instance_count` | leave headroom | Medium | `1`/`1` can stall node upgrades (single pod cannot be evicted). |

---

For the foundation behaviour referenced throughout — IAM and Workload Identity, autoscaling,
ingress and certificates, CI/CD, Cloud Armor, IAP, Binary Authorization, VPC-SC, backups,
and image mirroring — see **[App_GKE](App_GKE.md)**. n8n AI-specific application
configuration shared with the Cloud Run variant is described in
**[N8N_AI_Common](N8N_AI_Common.md)**.

<!-- related-guides -->

## Related guides

- [Hands-on lab: N8N_AI on GKE Autopilot](../labs/N8N_AI_GKE.md) — deploy it step by step, with the console screens and commands at each stage.
- [N8N AI on Cloud Run](N8N_AI_CloudRun.md) — the same application on Cloud Run, for when you need the other deployment target.
- [N8N AI Common — Shared Application Configuration](N8N_AI_Common.md) — the configuration shared by both deployment targets.
