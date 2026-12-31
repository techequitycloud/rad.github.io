---
title: "RAGFlow on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy RAGFlow on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# RAGFlow on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/RAGFlow_GKE)**

## Overview

**Estimated time:** 45–90 minutes

RAGFlow is an open-source document intelligence and Retrieval-Augmented Generation (RAG)
platform. It ingests PDFs, Word documents, HTML pages, and other formats, chunks and
embeds them, stores vectors in Elasticsearch, and exposes a REST API and a web UI for
knowledge base management and enterprise search. This lab takes you through the full
operational lifecycle of the **RAGFlow on GKE Autopilot** module on Google Cloud:
deploy it, access and verify it, run it day-to-day, observe it, diagnose common
problems, and tear it down.

The lab focuses on operating the **GKE module and the Google Cloud platform**, not on
RAGFlow product features. For the complete list of provisioned services and every
configuration input (organised by group), see the
[Configuration Guide](https://docs.radmodules.dev/docs/modules/RAGFlow_GKE) — this
lab deliberately does not duplicate that detail so it stays accurate over time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Connect to the GKE cluster and access the running workload.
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
- **Elasticsearch_GKE deployed** and its `elasticsearch_endpoint` output available —
  this is a hard deployment prerequisite; the plan is rejected if `elasticsearch_hosts`
  is empty when `deploy_application = true`.
- An **external S3-compatible object storage** with an access key. RAGFlow keeps every uploaded
  document there, in one bucket per knowledge base. The module has no built-in storage for a new
  site, so the plan is rejected without `minio_host`, `minio_user` and `minio_password_secret` (the
  name of a Secret Manager secret that holds the key's password). Write the address as
  `https://host` for any storage outside your VPC network.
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

1. In the RAD platform, open **Solutions → Solution Catalog → RAD modules**, then open **RAGFlow (GKE)** from the **Platform Modules** list, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id` and `elasticsearch_hosts`
   (the `elasticsearch_endpoint` output from your `Elasticsearch_GKE` deployment), set
   `enable_inline_minio = false` with `minio_host`, `minio_user` and `minio_password_secret`
   (your object storage), and review the remaining inputs. Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/RAGFlow_GKE)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment status page with real-time logs.

2. The platform deploys the workload into the GKE Autopilot cluster, provisions a
   Cloud SQL (MySQL 8.0) database with its Secret Manager secrets, a Filestore (NFS)
   share, a `documents` Cloud Storage bucket (which RAGFlow does not use), builds the
   container image, and runs two one-shot jobs: `db-init` creates the database and
   `ragflow-first-admin` creates the administrator. First
   deploys take roughly **20–35 minutes** (Cloud SQL creation dominates).

3. Connect to the cluster and discover the namespace with name-agnostic filters:

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep ragflow | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Task 2 — Access & verify [Manual]

1. Confirm the workload is running and find its external address. By default
   (`enable_custom_domain = true`) that is a Gateway with a `nip.io` name and a managed
   certificate; the Service itself has no external IP:

   ```bash
   kubectl get pods,svc,gateway -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export URL="https://$(echo "$GW_IP" | tr . -).nip.io"      # with your own domain: https://<that domain>
   echo "URL: $URL"
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/v1/health"   # expect 200 once the certificate is ACTIVE
   ```

   The certificate typically takes 10–60 minutes after the first deploy.

   RAGFlow loads embedding models on first boot; if the health check does not return
   immediately, wait a few minutes for startup to complete.

2. Open `$URL` in a browser. Sign-up is
   closed, and there is no setup wizard. Sign in as the administrator that the job
   `ragflow-first-admin` made before the site opened: the address is
   `admin_email` (`admin@example.com` unless you set it) and the password is in the
   secret `secret-<prefix>-ragflow-admin-password`, which the output
   `admin_password_secret` names:

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~ragflow-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --project="$PROJECT" --secret="$ADMIN_SECRET"
   ```

   To let people register themselves, set `registration_open = true` via **Update**.

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload** — deployment, pods, and (if enabled) the horizontal
   autoscaler and persistent volumes:

   ```bash
   kubectl get deploy,pods,hpa,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Scale** by changing the min/max instance inputs and clicking **Update** on the deployment details page —
   the module owns the workload spec, so scaling is a configuration change, not a
   manual `kubectl scale` (a manual edit would be reverted on the next apply). Note
   that `min_instance_count` defaults to 1 and the site does not scale to zero: RAGFlow
   loads embedding models at startup.

3. **Update the application version** by changing the version input via **Update** on the deployment details page; a new image builds and a rolling update replaces the pods.

4. **Manage secrets, storage, and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~ragflow"
   gcloud storage buckets list --project="$PROJECT"
   kubectl get jobs -n "$NS"          # db-init, ragflow-first-admin and any scheduled jobs
   ```

5. **Open a database session** for inspection or maintenance:

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. ragflowdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^ragflow" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Logs Explorer filter:
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Monitoring** — open the GKE / Kubernetes dashboards and review pod CPU and memory
   utilisation, restart counts, and request metrics. The module also provisions an
   **uptime check** (when enabled); review Monitoring → Uptime checks and
   Alerting → Policies.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with RAGFlow releases.

- **Pod not Ready / CrashLoopBackOff:** inspect events and logs:
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the
  DB password secret materialised into the namespace, and the init job completed.
  RAGFlow requires MySQL 8.0 — verify `database_type = MYSQL_8_0`.
- **Initialisation job failed:** inspect the job and its pod logs:
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name>
  ```
- **Documents not processing (stuck in queue):** confirm Redis is reachable —
  without Redis, RAGFlow's document workers never start. On GKE, an empty `redis_host`
  falls back to the NFS server IP; confirm the NFS instance is healthy. Check the object
  storage too (`minio_host`).
- **Elasticsearch errors / failed indexing:** verify `elasticsearch_hosts` points to
  the correct Elasticsearch endpoint and the cluster health is green.
- **Pending pod / no external IP:** check `kubectl describe pod` events for resource
  or quota issues, and confirm the Gateway has an address and its certificate is `ACTIVE`.
- **Image pull errors:** confirm the image exists in Artifact Registry and the node
  service account can pull it.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload and
namespace, Cloud SQL (MySQL) database, Secret Manager secrets, Cloud Storage bucket,
Filestore (NFS) instance, static IP, and Artifact Registry images. Resources owned by
**Services_GCP** (the VPC, GKE cluster, shared Cloud SQL, registry) are managed
separately and are not removed here. The Elasticsearch_GKE deployment must also be
torn down separately.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module deploys the GKE workload, Cloud SQL (MySQL), NFS, Storage, secrets, and runs the database and administrator jobs |
| 2 — Access & verify | Manual | Connect to the cluster; health check passes; sign in as the administrator |
| 3 — Operate | Manual | Inspect workload, scale, update version, manage secrets/storage/jobs, DB access |
| 4 — Observe | Manual | Query Cloud Logging; review Cloud Monitoring metrics and uptime check |
| 5 — Troubleshoot | Manual | Diagnose pod, database, init-job, Redis/Elasticsearch, scheduling, and image-pull issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources |
