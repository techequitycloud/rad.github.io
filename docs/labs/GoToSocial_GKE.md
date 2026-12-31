---
title: "GoToSocial on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy GoToSocial on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# GoToSocial on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/GoToSocial_GKE)**

## Overview

**Estimated time:** 45–90 minutes

GoToSocial is a lightweight, self-hosted ActivityPub/Fediverse server — a
small alternative to Mastodon, written as a single static Go binary. This lab
takes you through the full operational lifecycle of the **GoToSocial on GKE
Autopilot** module on Google Cloud: deploy it, access and verify it (including
confirming — or, if needed, manually finishing — creation of its first admin
account), run it day-to-day, observe it, diagnose common problems, and tear it
down.

The lab focuses on operating the **GKE module and the Google Cloud platform**, not
on GoToSocial product features. For the complete list of provisioned services and
every configuration input (organised by group), see the
[Configuration Guide](https://docs.radmodules.dev/docs/modules/GoToSocial_GKE) —
this lab deliberately does not duplicate that detail so it stays accurate over time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Connect to the GKE cluster, access the running workload, and confirm (or
  manually complete) creation of GoToSocial's first admin account.
- Perform day-2 operations — inspect, scale, update, and manage secrets and storage.
- Observe the workload with Cloud Logging and Cloud Monitoring.
- Diagnose and resolve the most common deployment and runtime issues, including
  a stuck or partially-failed admin-account creation.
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **GoToSocial
   (GKE)** from the **Platform Modules** list, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id`, and set
   **`host`** to your real domain if you have one (this value is baked into
   every ActivityPub URI at creation time and is **immutable** once real
   accounts/posts exist — leave it empty for this lab: the site then uses
   its own address). Review the other inputs — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/GoToSocial_GKE)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment
   status page with real-time logs.

2. The platform deploys the workload into the GKE Autopilot cluster,
   provisions a Cloud SQL (PostgreSQL 15, created with the mandatory `C`
   collation) database with its Secret Manager secrets (`SUPERUSER_PASSWORD`,
   an HMAC key pair for S3-compatible object storage, and the database
   password), a Cloud Storage `storage` bucket, a Gateway with a
   reserved static IP, and runs the `db-init` initialization job (plus a
   job `admin-create` for the first administrator — see Task 2). First deploys take
   roughly **15–25 minutes** (Cloud SQL creation dominates).

3. Connect to the cluster and discover the namespace with name-agnostic filters:

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep gotosocial | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Task 2 — Access & verify [Manual]

1. Find the address (a static IP is reserved by default):

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   ```

   A new certificate can take up to an hour. Until then `https` does not answer; use
   `kubectl port-forward` to the Service if you do not want to wait.

2. **Confirm the service is up — but you must send a `User-Agent` header, or
   GoToSocial will reject the request.** GoToSocial's health endpoints
   (`/readyz`, `/livez`) are real and unauthenticated, but they deliberately
   reject any request lacking a `User-Agent` with a `418 I'm a teapot`
   response — this is an anti-scraper measure, not a bug:

   ```bash
   curl -s "$URL/readyz"                        # 418 — no User-Agent sent
   curl -A "gotosocial-lab-check/1.0" -s -o /dev/null -w "%{http_code}\n" "$URL/readyz"   # expect 200
   ```

3. **See that the first administrator was created.** The job `admin-create` waits
   until the server answers, creates the account and checks it. The deployment
   ends with an error if this fails, so this is only a look:

   ```bash
   kubectl logs -n "$NS" job/$(kubectl get jobs -n "$NS" -o name | grep admin-create | head -1 | cut -d/ -f2) --all-containers | grep admin-create
   ```

   The last line says `Checked: admin is a confirmed administrator. Done.`

4. **Retrieve the generated `SUPERUSER_PASSWORD` from Secret Manager:**

   ```bash
   SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~superuser-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT"
   ```

5. Log in with the default `admin` username (or whatever `superuser_username`
   was set to) and the retrieved password, using any
   ActivityPub/GoToSocial-compatible client, or verify the client API
   directly:

   ```bash
   curl -A "gotosocial-lab-check/1.0" -s "$URL/api/v1/instance" | head -c 500
   ```

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload** — deployment, pods, and jobs:

   ```bash
   kubectl get deploy,pods -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Scale** by changing the min/max instance inputs and clicking **Update**
   on the deployment details page — the module owns the workload spec, so
   scaling is a configuration change, not a manual `kubectl scale` (a manual
   edit would be reverted on the next apply). GoToSocial defaults to
   `min_instance_count = 0` (scale-to-zero) and `max_instance_count = 1` —
   **do not raise `max_instance_count`**: GoToSocial's in-process cache has
   no cross-instance synchronization, and upstream does not support multiple
   instances against the same database/storage.

3. **Update the application version** by changing the version input in the
   RAD platform and applying it via **Update**; a new image pull and rolling
   update replaces the pod. Schema migrations run automatically on boot —
   there is no separate migrate job to run.

4. **Manage secrets, storage, and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~gotosocial"
   kubectl get jobs -n "$NS"          # db-init, admin-create jobs
   ```

5. **Open a database session** for inspection or maintenance:

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --filter="databaseVersion~POSTGRES" --format="value(name)" | head -1)
   # Role and database are tenant-prefixed (e.g. gotosocialdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^gotosocial" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

6. **Verify object storage is being used** (media/avatars/attachments go
   straight to GCS via GoToSocial's native S3 client, not a filesystem mount):

   ```bash
   BUCKET=$(gcloud storage buckets list --project="$PROJECT" --filter="name~gotosocial" --format="value(name)" --limit=1)
   gcloud storage ls "gs://$BUCKET/"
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
   and memory utilisation, restart counts, and request metrics. The module
   can provision an **uptime check** (when enabled); review Monitoring →
   Uptime checks and Alerting → Policies. Note that if you enable it, a
   plain `/` uptime check (not `/readyz`/`/livez`) avoids the
   User-Agent-gate false-positive-failure risk unless the checker sends a
   `User-Agent`.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with GoToSocial releases.

- **Health checks/curl return `418 I'm a teapot`:** this is expected —
  GoToSocial rejects any request without a `User-Agent` header as an
  anti-scraper measure, even against its "unauthenticated" `/readyz`/`/livez`
  endpoints. Always pass `curl -A "<some-agent>" ...`. This is *not* a sign
  the pod is unhealthy.
- **Pod not Ready / CrashLoopBackOff:** inspect events and logs. Both the
  startup and liveness probes are **TCP** on port 8080 (not HTTP), so a
  "Ready" pod can still error on requests if Postgres or GCS isn't reachable
  — check application logs, not just pod status.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **`error opening storage backend: ... Access Denied`:** on a *fresh first
  deploy*, this can be a one-time IAM propagation race (the storage service
  account's `roles/storage.objectAdmin` grant can take 1–2 minutes to
  propagate) — the pod's restart-and-retry cycle self-resolves within a few
  minutes. If it persists, verify the grant:
  ```bash
  BUCKET=$(gcloud storage buckets list --project="$PROJECT" --filter="name~gotosocial" --format="value(name)" --limit=1)
  gcloud storage buckets get-iam-policy "gs://$BUCKET"
  ```
- **The deployment ended with an error that names `admin-create`:** the site is up,
  but it has no administrator. The error shows the last lines of the job or the
  command that finds its log. When the cause is solved, deploy again (an update
  without changes); the job is repeated.
- **Nobody can sign in on a site from an earlier release, and `admin-create` says
  that the name is in use:** the account was half-created, because the job and the
  server changed the database at the same moment. Update the site once: `db-init`
  removes the half-created account and `admin-create` makes it again.
- **Database connection errors:** confirm the Cloud SQL instance is
  `RUNNABLE`, the DB password secret materialised into the namespace via the
  Secret Store CSI driver, and the `db-init` job completed with the database
  showing `C` collation:
  ```sql
  SELECT datname, datcollate, datctype FROM pg_database WHERE datname = 'gotosocial';
  ```
  `enable_cloudsql_volume` defaults `true` on this module (the
  cloud-sql-proxy sidecar) — leave it enabled; GoToSocial connects over its
  `127.0.0.1` loopback (`GTS_DB_TLS_MODE = "disable"` is correct here, unlike
  Cloud Run).
- **Initialisation job failed:** inspect the job and its pod logs:
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<db-init-job-name>
  ```
- **Pending pod / no address:** check `kubectl describe pod` events for
  resource or quota issues, and confirm the Gateway has an address
  (`kubectl get gateway -n "$NS"`) (`reserve_static_ip = true` is the default and recommended
  setting — see the Configuration Guide for the internal-DNS race it avoids).
- **Image pull errors:** confirm the image exists in Artifact Registry and the
  node service account can pull it.

See the Configuration Guide's *Configuration Pitfalls & Sensible Defaults*
section for setting-specific gotchas (including `max_instance_count` being a
hard architectural ceiling, the `host` immutability, and the first-administrator
check procedure).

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
secrets, the GCS `storage` bucket, the reserved static IP, and Artifact
Registry images. Resources owned by **Services_GCP** (the VPC, GKE cluster,
shared Cloud SQL, registry) are managed separately and are not removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module deploys the GKE workload, Cloud SQL (PostgreSQL 15, `C` collation), secrets, `storage` bucket, static IP, and runs `db-init` (+ best-effort `admin-create`) |
| 2 — Access & verify | Manual | Confirm health with a `User-Agent` header; verify `admin-create`; retrieve `SUPERUSER_PASSWORD` |
| 3 — Operate | Manual | Inspect workload, scale (never above `max_instance_count = 1`), update version, manage secrets/storage, DB access |
| 4 — Observe | Manual | Query Cloud Logging; review Cloud Monitoring metrics and uptime check |
| 5 — Troubleshoot | Manual | Diagnose the 418/User-Agent quirk, storage IAM propagation, a failed `admin-create`, DB, scheduling, and image-pull issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources |
