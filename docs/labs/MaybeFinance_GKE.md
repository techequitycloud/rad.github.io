---
title: "Maybe Finance on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Maybe Finance on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Maybe Finance on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/MaybeFinance_GKE)**

## Overview

**Estimated time:** 45–90 minutes

Maybe (Maybe Finance) is an open-source, self-hosted alternative to
Mint/Monarch for personal finance and wealth management — budgeting,
net-worth tracking, transaction categorization, and multi-account
aggregation, built on Ruby on Rails. This lab takes you through the full
operational lifecycle of the **Maybe Finance on GKE Autopilot** module on
Google Cloud: deploy it, access and verify it, run it day-to-day, observe it,
diagnose common problems, and tear it down.

The lab focuses on operating the **GKE module and the Google Cloud
platform**, not on Maybe's product features. For the complete list of
provisioned services and every configuration input (organised by group), see
the [Configuration Guide](https://docs.radmodules.dev/docs/modules/MaybeFinance_GKE) —
this lab deliberately does not duplicate that detail so it stays accurate over
time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Connect to the GKE cluster and access the running workload, including its
  mandatory PostgreSQL and Redis dependencies.
- Perform day-2 operations — inspect, scale, update, and manage secrets and storage.
- Understand why the co-located Sidekiq background-job worker needs at least
  one pod running at all times (`min_instance_count = 1`).
- Observe the workload with Cloud Logging and Cloud Monitoring.
- Diagnose and resolve the most common deployment and runtime issues.
- Tear the deployment down cleanly.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Cloud SQL,
  shared NFS/Redis, Artifact Registry, and shared service accounts this
  module depends on). You do not need to deploy this yourself first — the
  platform automatically detects whether it already exists in the target project
  and provisions it before this module if not (see Task 1).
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Maybe Finance
   (GKE)** from the **Platform Modules** list to start configuration, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set
   `project_id`, and review the inputs. Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/MaybeFinance_GKE)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment
   status page with real-time logs.

2. The platform builds a thin custom wrapper image `FROM
   ghcr.io/maybe-finance/maybe:0.6.0`, deploys the workload into the GKE
   Autopilot cluster with a `cloud-sql-proxy` sidecar (`enable_cloudsql_volume
   = true` on GKE) listening on `127.0.0.1:5432`, provisions a Cloud SQL
   (PostgreSQL 15) database, mounts the shared NFS volume at
   `/opt/maybefinance/storage` (also the default source of the Redis host),
   creates the `SECRET_KEY_BASE` and administrator-password secrets in Secret
   Manager, provisions a `storage` data bucket, and runs three chained one-shot
   jobs — `db-init` (creates the database/user/grants and pre-creates
   `pgcrypto`), `maybefinance-migrate` (`rails db:prepare`) and
   `maybefinance-prepare` (creates the administrator and makes sign-up
   invite-only). First deploys take roughly
   **20–35 minutes** (Cloud SQL creation dominates).

3. Connect to the cluster and discover the namespace with name-agnostic filters:

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep maybefinance | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Task 2 — Access & verify [Manual]

1. Confirm the workload is running and find its external address:

   ```bash
   kubectl get pods,svc,gateway -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   The site is published through a Gateway with an HTTPS address on `nip.io`; its Service has no
   external IP of its own. The Gateway can take 5–15 minutes after the deploy to answer, and its
   certificate up to an hour. Meanwhile use `kubectl port-forward -n "$NS" svc/<service-name> 8080:80`
   and `http://localhost:8080/up`.

2. Confirm the service is healthy. Maybe's Rails app exposes a public,
   unauthenticated health endpoint that the platform's own startup/liveness
   probes also target:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/up"   # expect 200
   ```

3. Open `$URL` in a browser. Sign in as `admin_email` (default
   `admin@example.com`) with the password from the secret
   `secret-<tenant><hash>-maybefinance-admin-password`. The `maybefinance-prepare` job
   created this administrator before the site was public, and later accounts need an invite code:

   ```bash
   SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~maybefinance AND name~admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT"; echo
   ```

4. Confirm the background worker is alive — Sidekiq runs in-process inside
   the same pod as Rails/Puma, started only if Redis was reachable at boot:

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" \
     --tail=50 | grep -i sidekiq
   ```

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload** — deployment, pods, and the proxy sidecar:

   ```bash
   kubectl get deploy,pods,pvc -n "$NS"
   kubectl describe deploy -n "$NS"
   kubectl exec -n "$NS" deploy/<service-name> -- ps aux | grep -E 'puma|sidekiq'
   ```

2. **Scale** by changing the min/max instance inputs and clicking **Update** on
   the deployment details page — the module owns the workload spec, so
   scaling is a configuration change, not a manual `kubectl scale` (a manual
   edit would be reverted on the next apply). `min_instance_count = 1` is the
   default on GKE (unlike the Cloud Run variant's `min = 0`) specifically so
   the co-located Sidekiq worker always has a pod to run account syncing,
   import processing, and notifications in — do not scale to zero in
   production. Session affinity (`ClientIP`) is set by default to keep
   authenticated sessions on the same pod.

3. **Update the application version** by changing the version input in the
   RAD platform and applying it via **Update**; a new image builds `FROM
   ghcr.io/maybe-finance/maybe:<tag>` (via the app-specific `MAYBE_VERSION`
   build ARG), the old pod stops and a new one starts (the site uses shared
   NFS storage), so expect a short interruption.

4. **Manage secrets, storage, and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~maybefinance"
   kubectl get jobs -n "$NS"          # db-init, maybefinance-migrate, maybefinance-prepare
   ```

   Never rotate the `SECRET_KEY_BASE` secret after first boot — it invalidates
   every active session and makes ActiveRecord-encrypted columns permanently
   unreadable.

5. **Open a database session** for inspection or maintenance:

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. maybefinancedemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^maybefinance" --limit=1)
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

2. **Monitoring** — open the GKE / Kubernetes dashboards and review pod CPU
   and memory utilisation (the combined Rails + Sidekiq process is
   memory-hungry under import/sync workloads), restart counts, and request
   metrics. The module can provision an **uptime check** (when enabled);
   review Monitoring → Uptime checks and Alerting → Policies.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with Maybe releases.

- **Pod not Ready / CrashLoopBackOff:** inspect events and logs. The
  liveness probe targets `/up` with roughly 8 minutes of headroom on first
  boot (`initial_delay_seconds=60`, `failure_threshold=30` on the startup
  probe); a stuck `cloud-sql-proxy` sidecar or unreachable database will keep
  the pod from becoming Ready.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Database connection errors:** confirm the Cloud SQL instance is
  `RUNNABLE`. GKE pods reach it through the **Auth Proxy sidecar on
  `127.0.0.1:5432`** (`enable_cloudsql_volume = true`, required on GKE) with
  `PGSSLMODE=disable` on that loopback connection — check the sidecar
  container's logs alongside the app container's.
- **Initialisation/migration job failed:** inspect the job and its pod logs,
  in this order: `db-init`, `maybefinance-migrate`, `maybefinance-prepare`
  (each depends on the one before). The site does not start while it has no
  administrator:
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<db-init-job-name>
  kubectl logs -n "$NS" job/<maybefinance-migrate-job-name>
  kubectl logs -n "$NS" job/<maybefinance-prepare-job-name>
  ```
- **Background jobs (account sync, imports, notifications) not firing:**
  usually means Sidekiq never started — check `REDIS_URL` resolved
  non-empty:
  ```bash
  kubectl exec -n "$NS" deploy/<service-name> -- env | grep -E 'REDIS_URL|REDIS_HOST'
  ```
- **Pending pod / no external IP:** check `kubectl describe pod` events for resource
  or quota issues, and confirm with `kubectl get gateway -n "$NS"` that the Gateway has an
  address and is `PROGRAMMED`.
- **Image pull errors:** confirm the image exists in Artifact Registry and the
  node service account can pull it.

See the Configuration Guide's *Configuration Pitfalls* section for
setting-specific gotchas (including the critical rules never to rotate
`SECRET_KEY_BASE` after first boot, and that `database_type` and
`enable_redis` are enforced by plan-time guards that reject anything but
PostgreSQL and a working Redis host).

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon
(**Delete**). Delete runs `terraform destroy` and is irreversible (the
deployment record is retained for history). If a deployment is stuck and the
RAD platform can no longer manage it (for example after manual changes that
conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the
deployment from RAD's records **without** destroying the cloud resources (it
makes RAD forget the deployment). This removes everything the module created —
the Kubernetes workload and namespace, Cloud SQL database, Secret Manager
secrets, and the `storage`/`data` GCS buckets. Resources owned by
**Services_GCP** (the VPC, GKE cluster, the shared NFS/Redis VM,
shared Cloud SQL host, Artifact Registry) are managed separately and are not
removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module builds a custom wrapper image, deploys the GKE workload with a Cloud SQL Auth Proxy sidecar, Cloud SQL (PostgreSQL 15), NFS/Redis wiring, secrets, storage buckets, and runs `db-init`, `maybefinance-migrate` and `maybefinance-prepare` |
| 2 — Access & verify | Manual | Connect to the cluster; `/up` health check passes; sign in with the generated administrator password; confirm Sidekiq started |
| 3 — Operate | Manual | Inspect workload, scale (keep `min_instance_count ≥ 1` for Sidekiq), update version, manage secrets/storage, DB access |
| 4 — Observe | Manual | Query Cloud Logging; review Cloud Monitoring metrics and (optional) uptime check |
| 5 — Troubleshoot | Manual | Diagnose pod, database (Auth Proxy sidecar), init/migration-job, background-job, scheduling, and image-pull issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources; shared NFS/Redis, GKE cluster, and Cloud SQL host are untouched |
