---
title: "N8N_AI on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy N8N_AI on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# N8N_AI on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/N8N_AI_GKE)**

## Overview

**Estimated time:** 45–90 minutes

n8n AI is an open-source workflow automation platform extended with integrated AI capabilities.
Alongside the core n8n workload it deploys two companion Kubernetes Deployments — **Qdrant** (a
vector database for embeddings and semantic search) and **Ollama** (a local LLM inference
server) — all running in the same namespace with ClusterIP-only services, enabling AI agent
workflows, RAG pipelines, and intelligent chatbots on your own infrastructure with no external
AI API dependencies. This lab takes you through the full operational lifecycle of the **N8N_AI
on GKE Autopilot** module on Google Cloud: deploy it, access and verify it, run it day-to-day,
observe it, diagnose common problems, and tear it down.

The lab focuses on operating the **GKE module and the Google Cloud platform**, not on n8n
product features. For the complete list of provisioned services and every configuration input
(organised by group), see the
[Configuration Guide](https://docs.radmodules.dev/docs/modules/N8N_AI_GKE) — this lab
deliberately does not duplicate that detail so it stays accurate over time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Connect to the GKE cluster and access the running n8n, Qdrant, and Ollama workloads.
- Perform day-2 operations — inspect, scale, update, and manage secrets and storage.
- Observe the workload with Cloud Logging and Cloud Monitoring.
- Diagnose and resolve the most common deployment and runtime issues.
- Tear the deployment down cleanly.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Cloud SQL, Artifact
  Registry, and shared service accounts this module depends on). You do not need
  to deploy this yourself first — the platform automatically detects whether it
  already exists in the target project and provisions it before this module if
  not (see Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** and **kubectl** installed; `gcloud auth login` and
  `gcloud auth application-default login` completed.
- **Project Owner** (or equivalent) IAM on the project.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input in the Configuration Guide — including the scaling and version inputs in the Day-2 tasks — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"           # the region you deploy into
```

---

## Task 1 — Deploy the module [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **N8N AI (GKE)** from the **Platform Modules** list to start configuration, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id`, and review the inputs. Configure
   only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/N8N_AI_GKE)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment status page with real-time logs.

2. The platform deploys n8n, Qdrant, and Ollama as Kubernetes Deployments into the GKE
   Autopilot cluster, provisions a Cloud SQL (PostgreSQL) database with its Secret Manager
   secrets, shared NFS storage, a GCS bucket for AI data persistence, and runs two one-shot
   jobs: `db-init` (the database) and `n8n-prepare` (the owner account). First deploys take roughly **20–35 minutes** (Cloud SQL
   creation dominates).

3. Connect to the cluster and discover the namespace with name-agnostic filters:

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep n8nai | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Task 2 — Access & verify [Manual]

1. Confirm all workloads are running and find the external address:

   ```bash
   kubectl get pods,svc,deploy,gateway -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   The site is published through a Gateway with an HTTPS address on `nip.io`; its Service has no
   external IP of its own. The Gateway can take 5–15 minutes after the deploy to answer, and its
   certificate up to an hour. Meanwhile use `kubectl port-forward -n "$NS" svc/<service-name> 8080:80`
   and `http://localhost:8080/`.

2. Confirm n8n is healthy (the startup probe targets `GET /` on port 5678):

   ```bash
   curl -s "${URL}/"
   ```

   A redirect or the n8n login page indicates a healthy service.

3. Confirm the in-cluster Qdrant and Ollama services are ready:

   ```bash
   # Qdrant should have a ClusterIP on port 6333; Ollama on port 11434
   kubectl get svc -n "$NS" | grep -E "qdrant|ollama"
   kubectl get pods -n "$NS" | grep -E "qdrant|ollama"
   ```

4. Open `$URL` in a browser and sign in with the email in `admin_email` (default
   `admin@example.com`) and the password from the secret
   `secret-<tenant><hash>-n8nai-admin-password` (output `admin_password_secret`). The
   `n8n-prepare` job created this owner before the site was public:

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~n8nai-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"; echo
   ```

   The n8n encryption key is auto-generated and stored in Secret
   Manager — back it up before destroying the module, as all saved credentials are
   encrypted with it.

   ```bash
   ENC_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~n8nai AND name~encryption" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ENC_SECRET" --project="$PROJECT"
   ```

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload** — deployments, pods, HPA (n8n), and persistent volumes:

   ```bash
   kubectl get deploy,pods,hpa,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

   Qdrant and Ollama run as fixed single-replica Deployments alongside n8n, which is
   governed by HPA.

2. **Scale** by changing the min/max instance inputs and clicking **Update** on the deployment details page — the
   module owns the workload spec, so scaling is a configuration change, not a manual
   `kubectl scale` (a manual edit would be reverted on the next apply). The module runs at
   most one copy of n8n unless you set up queue mode.

3. **Update the application version** by changing the version input via **Update** on the deployment details page; a new image builds, the old n8n pod stops and a new one starts (the site uses shared NFS storage), so expect a short interruption.

4. **Manage secrets, storage, and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~n8nai"
   kubectl get jobs,cronjobs -n "$NS"   # db-init, n8n-prepare and any scheduled jobs
   ```

5. **Open a database session** for inspection or maintenance:

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. n8naidemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^n8nai" --limit=1)
   DB_NAME=$(gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^n8nai" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database $DB_NAME, user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   # n8n workload logs
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -l app=n8nai -o jsonpath='{.items[0].metadata.name}')" --tail=50

   # Qdrant logs
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" | grep qdrant | awk '{print $1}')" --tail=30

   # Ollama logs
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" | grep ollama | awk '{print $1}')" --tail=30
   ```

   Logs Explorer filter:
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Monitoring** — open the GKE / Kubernetes dashboards and review pod CPU and memory
   utilisation, restart counts, and HPA scaling events for n8n. The module provisions an
   **uptime check** (when enabled); review Monitoring → Uptime checks and
   Alerting → Policies.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with n8n releases.

- **Pod not Ready / CrashLoopBackOff:** inspect events and logs for all three workloads:
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the DB
  password secret materialised into the namespace, and the `db-init` job completed.
- **Initialisation job failed:** inspect the job and its pod logs:
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<db-init-job-name>
  kubectl logs -n "$NS" job/<n8n-prepare-job-name>
  ```
- **Qdrant or Ollama unreachable from n8n:** confirm the companion pods are Running and
  that `QDRANT_URL` / `OLLAMA_HOST` are injected into the n8n pods.
  ```bash
  kubectl describe pod -n "$NS" -l app=n8nai | grep -E "QDRANT_URL|OLLAMA_HOST"
  ```
- **Pending pod / no external IP:** check `kubectl describe pod` events for resource
  or quota issues, and confirm with `kubectl get gateway -n "$NS"` that the Gateway has an
  address and is `PROGRAMMED`.
- **Image pull errors:** confirm the image exists in Artifact Registry and the node service
  account can pull it.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific gotchas,
including the critical `N8N_ENCRYPTION_KEY` and `enable_redis` notes.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workloads and
namespace (n8n, Qdrant, Ollama), Cloud SQL database, Secret Manager secrets, GCS buckets,
the site's folder on the shared NFS server, and Artifact Registry images. Resources owned by **Services_GCP** (the VPC,
GKE cluster, shared Cloud SQL, registry) are managed separately and are not removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module deploys n8n, Qdrant, and Ollama GKE workloads, Cloud SQL, secrets, and runs DB init and owner creation |
| 2 — Access & verify | Manual | Connect to the cluster; all pods running; sign in as the generated owner; encryption key backed up |
| 3 — Operate | Manual | Inspect workloads, HPA, scale, update version, manage secrets/storage, DB access |
| 4 — Observe | Manual | Query Cloud Logging; review Cloud Monitoring metrics and uptime check |
| 5 — Troubleshoot | Manual | Diagnose pod, database, init-job, AI companion, scheduling, and image-pull issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources |
