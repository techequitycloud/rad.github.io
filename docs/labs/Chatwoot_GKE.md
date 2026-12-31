---
title: "Chatwoot on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Chatwoot on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Chatwoot on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Chatwoot_GKE)**

## Overview

**Estimated time:** 45–90 minutes

Chatwoot is an open-source, multi-channel helpdesk and customer-engagement
platform (email, live chat, social, and messaging inboxes, SLA tracking, and
reporting) — a GDPR-compliant alternative to Zendesk or Intercom. This lab
takes you through the full operational lifecycle of the **Chatwoot on GKE
Autopilot** module on Google Cloud: deploy it, access and verify it, run it
day-to-day, observe it, diagnose common problems, and tear it down.

The lab focuses on operating the **GKE module and the Google Cloud platform**, not
on Chatwoot product features. For the complete list of provisioned services and
every configuration input (organised by group), see the
[Configuration Guide](https://docs.radmodules.dev/docs/modules/Chatwoot_GKE) —
this lab deliberately does not duplicate that detail so it stays accurate over time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Connect to the GKE cluster and access the running workload.
- Perform day-2 operations — inspect, scale, update, and manage secrets and storage.
- Observe the workload (and its co-located Sidekiq worker) with Cloud Logging and Cloud Monitoring.
- Diagnose and resolve the most common deployment and runtime issues.
- Tear the deployment down cleanly.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Cloud SQL,
  NFS/Redis, Artifact Registry, and shared service accounts this module depends
  on). You do not need to deploy this yourself first — the platform
  automatically detects whether it already exists in the target project and
  provisions it before this module if not (see Task 1).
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Chatwoot (GKE)** from the **Platform Modules** list to start configuration, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id`, and review the
   inputs. Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/Chatwoot_GKE)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment status page with real-time logs.

2. The platform builds a custom Chatwoot container image (`chatwoot/chatwoot`
   wrapped with a cloud entrypoint), deploys the workload into the GKE
   Autopilot cluster behind a Gateway with HTTPS, provisions a Cloud SQL
   (PostgreSQL 15, with `pgvector`) database with its Secret Manager secrets
   (`SECRET_KEY_BASE`, the first administrator's password and the database password),
   Cloud Storage buckets, an NFS mount for attachments, and Redis. It then runs two
   **chained** initialization jobs — `db-init` (creates the database, role,
   grants and PostgreSQL extensions) followed by `chatwoot-prepare`
   (`rails db:chatwoot_prepare`, using the built app image, to create the
   schema; it then creates the first administrator). First deploys take roughly **20–35 minutes** (Cloud SQL creation
   and the custom image build dominate).

3. Connect to the cluster and discover the namespace with name-agnostic filters:

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep chatwoot | head -1 | cut -d/ -f2)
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

   With the default settings the site is reached through a Gateway with a Google-managed
   certificate. The certificate typically takes 10–60 minutes to become active; until then
   HTTPS does not answer. If you set `application_domains`, use your own domain as `URL`.

2. Confirm the chained initialization jobs both completed successfully before
   trusting the schema is ready:

   ```bash
   kubectl get jobs -n "$NS"
   # Job names start with the service name, which is also the namespace name by default.
   kubectl logs -n "$NS" job/"$NS"-db-init --all-containers
   kubectl logs -n "$NS" job/"$NS"-chatwoot-prepare --all-containers
   ```

3. Confirm the service is healthy. Chatwoot's health page answers with HTTP 200 and
   needs no authentication (`/` answers with a redirect to the sign-in page):

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"   # expect 200
   ```

4. Open `$URL` in a browser and **sign in as the administrator**. The job
   `chatwoot-prepare` created the first super administrator and closed Chatwoot's public
   setup page: the email is the `admin_email` setting (`admin@example.com` unless you
   changed it) and the password is in the secret named by the output
   `admin_password_secret`:

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~chatwoot-admin-password" --format="value(name)" | head -1)"
   ```

   Change the email and password under your profile. A site that already had a super
   administrator keeps its own users and passwords. `ENABLE_ACCOUNT_SIGNUP` defaults to
   `"false"`, so only invited users can join; set it to `"true"` in
   `environment_variables` if you need public self-service signup.

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload** — deployment, pods, and disruption budget:

   ```bash
   kubectl get deploy,pods,pdb -n "$NS"
   kubectl describe deploy -n "$NS"
   ```

2. **Scale** by changing the min/max instance inputs and clicking **Update** on
   the deployment details page — the module owns the workload spec, so scaling
   is a configuration change, not a manual `kubectl scale` (a manual edit would
   be reverted on the next apply). Chatwoot's Sidekiq worker (background job
   delivery, notifications, reports) and ActionCable (real-time UI updates)
   run co-located in the same pod, so at least one pod must keep running. The
   autoscaler sees to that: it never goes below one pod. Session affinity
   (`ClientIP`) is set by default to keep a client's requests on the same pod.

3. **Update the application version** by changing the `application_version`
   input (the `chatwoot/chatwoot` image tag) in the RAD platform and applying
   it via **Update**; a new image builds and the pods are recreated (not a
   rolling update — `enable_nfs = true` by default, and `App_GKE` deploys
   NFS-backed apps with the `Recreate` strategy so two pods never contend for
   the same NFS attachment volume and shared database during an update).
   Expect brief downtime while the old pod terminates and the new one starts.

4. **Manage secrets, storage, and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~chatwoot"
   kubectl get jobs -n "$NS"          # db-init + chatwoot-prepare
   kubectl get pvc -n "$NS"
   ```

5. **Open a database session** for inspection or maintenance:

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. chatwootdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^chatwoot" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

6. **Check attachment persistence** — uploaded files live on the NFS share at
   `/opt/chatwoot/storage`, not the auto-provisioned `storage`-suffixed GCS
   bucket:

   ```bash
   gcloud storage buckets list --project="$PROJECT" --filter="name~storage"
   gcloud compute instances list --project="$PROJECT" --filter="name~nfs"   # the shared file server
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer. Both the Rails web process
   and the co-located Sidekiq worker write to the same pod stdout/stderr:

   ```bash
   kubectl logs -n "$NS" deploy/"$(kubectl get deploy -n "$NS" -o jsonpath='{.items[0].metadata.name}')" --tail=50
   ```

   Logs Explorer filter:
   `resource.type="k8s_container" AND resource.labels.namespace_name="<namespace>"`.

2. **Monitoring** — open the GKE / Kubernetes dashboards and review pod CPU and
   memory utilisation, restart counts, and request metrics. The module can provision
   an **uptime check** (when enabled); review Monitoring → Uptime checks and
   Alerting → Policies.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with Chatwoot releases.

- **Pod not Ready / CrashLoopBackOff:** inspect events and logs. The startup
  probe targets `GET /`; it allows an initial 60-second delay and up to 30
  retries at a 15-second period. The liveness probe targets `GET /health`, which
  also drives the Gateway's health check; keep that path, because the Gateway needs
  a plain 200 and `/` redirects.
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Initialization job failed:** `chatwoot-prepare` depends on `db-init`
  completing first; if schema prep fails with a permission error on `CREATE
  EXTENSION`, `db-init` could not create the extension: look for its `WARNING: could
  not create` lines. Inspect
  the job and its pod logs:
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/<job-name>
  ```
- **Database connection errors:** confirm the Cloud SQL instance is
  `RUNNABLE`, the DB password secret materialised into the namespace, and the
  init jobs completed. On GKE, pods reach Postgres via a `cloud-sql-proxy`
  sidecar on `127.0.0.1:5432` — a different mechanism from the CloudRun
  variant's Unix socket.
- **Background jobs/notifications not delivering but the UI loads fine:**
  Sidekiq only runs while the pod is alive. Confirm a pod is running.
  The worker runs inside the pod: when it ends, it is started again and the log shows
  `the background worker ended`.
- **Pending pod / no external address:** check `kubectl describe pod` events for
  resource or quota issues, and confirm the Gateway has an
  address (`kubectl get gateway -n "$NS"`).
- **Image pull errors:** confirm the image exists in Artifact Registry and the
  node service account can pull it. A nonexistent `application_version` tag
  (e.g. an inherited default from another app) fails the build with
  `MANIFEST_UNKNOWN` — confirm the tag exists on Docker Hub for
  `chatwoot/chatwoot`.

See the Configuration Guide's *Configuration Pitfalls* section for
setting-specific gotchas (including the critical rule never to rotate
`SECRET_KEY_BASE` after first boot, and never to disable `enable_redis`).

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace, Cloud SQL database, Secret Manager secrets, GCS buckets, NFS-hosted
attachments, and Artifact Registry images. Resources owned by **Services_GCP**
(the VPC, GKE cluster, shared Cloud SQL, NFS/Redis, registry) are managed
separately and are not removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module builds the custom Chatwoot image, deploys the GKE workload, Cloud SQL (PostgreSQL 15 + pgvector), secrets, storage, NFS, Redis, and runs the chained `db-init` → `chatwoot-prepare` jobs |
| 2 — Access & verify | Manual | Connect to the cluster; init jobs confirmed successful; health check (`GET /health`) passes; sign in as the administrator |
| 3 — Operate | Manual | Inspect workload, scale, update version, manage secrets/storage, DB access, verify attachment persistence |
| 4 — Observe | Manual | Query Cloud Logging (web + Sidekiq); review Cloud Monitoring metrics and (optional) uptime check |
| 5 — Troubleshoot | Manual | Diagnose pod, init-job, database, background-delivery, scheduling, and image-pull issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources |
