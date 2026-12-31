---
title: "Supabase on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Supabase on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Supabase on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Supabase_GKE)**

## Overview

**Estimated time:** 45–90 minutes

Supabase is an open-source Firebase alternative that provides PostgreSQL 15, a Kong
API gateway, GoTrue authentication, PostgREST REST APIs, real-time subscriptions,
and an S3-compatible storage service — all deployed as Kubernetes workloads behind a
single external address. This lab takes you through the full operational
lifecycle of the **Supabase on GKE Autopilot** module on Google Cloud: deploy it,
access and verify it, run it day-to-day, observe it, diagnose common problems, and
tear it down.

The lab focuses on operating the **GKE module and the Google Cloud platform**, not on
Supabase product features. For the complete list of provisioned services and every
configuration input (organised by group), see the
[Configuration Guide](https://docs.radmodules.dev/docs/modules/Supabase_GKE) — this
lab deliberately does not duplicate that detail so it stays accurate over time.

> **GKE only.** Supabase is available in the GKE variant only. Its multi-service
> architecture requires persistent connections and Kubernetes primitives that Cloud
> Run does not support.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Connect to the GKE cluster and access the running workload.
- Read the API keys that the module made.
- Perform day-2 operations — inspect, scale, update, and manage secrets and storage.
- Observe the workload with Cloud Logging and Cloud Monitoring.
- Diagnose and resolve the most common deployment and runtime issues.
- Tear the deployment down cleanly.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Artifact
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Supabase (GKE)** from the **Platform Modules** list to start configuration, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id`, and review the inputs.
   Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/Supabase_GKE)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment status page with real-time logs.

2. The platform deploys the Kong gateway workload into the GKE Autopilot cluster,
   deploys the Supabase backend services — including an **in-namespace
   `supabase/postgres` database** (`database_type` is `NONE`,
   so no Cloud SQL instance is provisioned for it) —
   creates seven Secret Manager secrets (JWT secret, anon key, service role key, Studio password, and others),
   provisions a Cloud Storage bucket for file uploads, builds the container image,
   and runs a one-shot database-initialisation job. First deploys take roughly
   **20–35 minutes**.

3. Connect to the cluster and discover the namespace with name-agnostic filters:

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep supabase | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Task 2 — Access & verify [Manual]

1. Confirm the Kong gateway is running and find its external address:

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   If the address is empty, wait until the Gateway has one:

   ```bash
   kubectl get gateway -n "$NS" --watch
   ```

2. Confirm the Kong gateway is routing requests. `kong.yml` is a DB-less
   declarative config with no `/health` route (only `/rest/v1`, `/auth/v1`,
   `/realtime/v1`, `/storage/v1`, `/pg`, and `/` for Studio), so a request to
   `/health` returns 404 — use the Studio root route instead:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"
   # expect 401: Studio asks for a name and a password
   DASHBOARD_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~supabase.*dashboard-password" --format="value(name)" --limit=1)
   DASHBOARD_PASSWORD=$(gcloud secrets versions access latest --secret="$DASHBOARD_SECRET" --project="$PROJECT")
   curl -s -o /dev/null -w "%{http_code}\n" -L -u "supabase:$DASHBOARD_PASSWORD" "$URL/"   # expect 200
   ```

   To open Studio, enter the user name `supabase` and this password in the browser
   (`echo "$DASHBOARD_PASSWORD"` shows it).

3. Read the key for apps and browsers from Secret Manager. The module made it, together with the signing secret
   and the key for servers:

   ```bash
   ANON_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~supabase.*anon-key" --format="value(name)" --limit=1)
   ANON_KEY=$(gcloud secrets versions access latest --secret="$ANON_SECRET" --project="$PROJECT")
   ```

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload** — deployments, pods, and (if enabled) the horizontal
   autoscaler and persistent volumes:

   ```bash
   kubectl get deploy,pods,hpa,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Scale** by changing the min/max instance inputs and clicking **Update** on the deployment details page —
   the module owns the workload spec, so scaling is a configuration change, not a
   manual `kubectl scale` (a manual edit would be reverted on the next apply).

3. **Update the application version** by changing the version input via **Update** on the deployment details page; a new Kong image builds and a rolling update replaces the pods.

4. **Manage secrets, storage, and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~supabase"
   kubectl get jobs -n "$NS"          # db-init and any additional jobs
   gcloud storage buckets list --project="$PROJECT"   # gcs-<app><tenant-prefix>-storage bucket
   ```

5. **Open a database session** for inspection or maintenance. The database is the
   in-namespace `supabase/postgres` Deployment (`<service-name>-db`), not
   Cloud SQL, so connect through the pod:

   ```bash
   kubectl exec -n "$NS" -it deploy/<service-name>-db -- \
     psql -U supabase_admin -d postgres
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
   utilisation, restart counts, and request metrics. `uptime_check_config` is
   disabled by default (`enabled = false`), and its default `path` is `/health` —
   `kong.yml` defines no such route, so enabling the uptime check without also
   overriding `path` will produce a permanently failing check. `/` is not a
   good choice either: without the Studio password it answers 401. If you enable it, review Monitoring → Uptime checks and
   Alerting → Policies to confirm it is actually passing.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with Supabase releases.

- **Pod not Ready / CrashLoopBackOff:** inspect events and logs:
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **401 on all requests:** the key in the call is not signed with the site's `jwt_secret`. Leave all three inputs empty,
  so that the module makes them, or set all three together; a changed value in Secret Manager alone does not reach
  the services.
- **Database connection errors:** confirm the in-namespace `<service-name>-db`
  pod is `Running`, and that the `db-init` job (which sets the passwords on the
  Supabase service login roles) completed successfully.
- **Initialisation job failed:** inspect the job and its pod logs:
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<service-name>-db-init
  ```
- **Pending pod / no external IP:** check `kubectl describe pod` events for resource
  or quota issues, and confirm the Gateway has an address (`kubectl get gateway -n "$NS"`).
- **Image pull errors:** confirm the Kong image exists in Artifact Registry (image
  mirroring is always enabled) and the node service account can pull it.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas, including the immutability of the JWT secret set and the binary-unit
requirement for memory quota values.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace (with the database inside it), Secret Manager secrets, Cloud Storage bucket, and
Artifact Registry images. Resources owned by **Services_GCP** (the VPC, GKE cluster,
registry) are managed separately and are not removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module deploys Kong gateway, the in-namespace `supabase/postgres` database, secrets, storage bucket, and runs DB init |
| 2 — Access & verify | Manual | Connect to the cluster; health check passes; the API keys are read |
| 3 — Operate | Manual | Inspect workload, scale, update version, manage secrets/storage/jobs, DB access |
| 4 — Observe | Manual | Query Cloud Logging; review Cloud Monitoring metrics and uptime check |
| 5 — Troubleshoot | Manual | Diagnose pod, JWT/auth, database, init-job, scheduling, and image-pull issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources |
