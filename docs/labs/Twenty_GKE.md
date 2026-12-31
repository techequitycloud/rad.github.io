---
title: "Twenty on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Twenty on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Twenty on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Twenty_GKE)**

## Overview

**Estimated time:** 45–90 minutes

Twenty is an open-source CRM platform built as a modern, developer-friendly
alternative to Salesforce and HubSpot. This lab takes you through the full
operational lifecycle of the **Twenty on GKE Autopilot** module on Google Cloud:
deploy it, access and verify it, run it day-to-day, observe it, diagnose common
problems, and tear it down.

The lab focuses on operating the **GKE module and the Google Cloud platform**, not on
Twenty product features. For the complete list of provisioned services and every
configuration input (organised by group), see the
[Configuration Guide](https://docs.radmodules.dev/docs/modules/Twenty_GKE) — this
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Twenty (GKE)** from the **Platform Modules** list to start configuration, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id`, and review the inputs.
   Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/Twenty_GKE)
   documents every input by group, with defaults. Note that `SERVER_URL` and
   `FRONT_BASE_URL` must be set via `environment_variables` before first use. Click
   **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment status page with real-time logs.

2. The platform deploys the workload into the GKE Autopilot cluster, provisions a
   Cloud SQL (PostgreSQL 15) database with its Secret Manager secrets, optional
   Redis, the Cloud Storage bucket for uploaded files, builds the container image, and runs four one-shot
   initialisation jobs in sequence (`db-init`, then `twenty-migrate`, then
   `twenty-verify` — a guard job that fails the deploy if the schema ends up empty —
   and `create-admin`, which creates the first administrator).
   First deploys take roughly **20–35 minutes** (Cloud SQL creation dominates).

3. Connect to the cluster and discover the namespace with name-agnostic filters:

   ```bash
   CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
   gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

   NS=$(kubectl get ns -o name | grep twenty | head -1 | cut -d/ -f2)
   echo "Cluster: $CLUSTER   Namespace: $NS"
   kubectl get all -n "$NS"
   ```

---

## Task 2 — Access & verify [Manual]

1. Confirm the workload is running and find its address:

   ```bash
   kubectl get pods,svc -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   URL="https://$(echo "$GW_IP" | tr . -).nip.io"
   echo "URL: $URL"
   curl -s "$URL/healthz"   # expect {"status":"ok"} or similar healthy response
   ```

   A new certificate can take up to an hour. Until then `https` does not answer; use
   `kubectl port-forward` to the Service if you do not want to wait.

2. Read the administrator password. The `create-admin` job creates the user
   `admin@example.com` and a workspace named "Twenty" before the site is created, so no
   visitor can claim it. The deployment's **Outputs** show `admin_password_secret`, the
   name of the Secret Manager secret that holds the password:

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Open `$URL` in a browser and sign in with that password. You
   can then change the password and rename the workspace in Twenty. The `APP_SECRET` /
   `ENCRYPTION_KEY` in Secret Manager is the JWT signing secret, not a password:

   ```bash
   APP_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~twenty-app-secret" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$APP_SECRET" --project="$PROJECT"
   ```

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
   manual `kubectl scale` (a manual edit would be reverted on the next apply).

3. **Update the application version** by changing the version input via **Update** on the deployment details page; a new image builds and a rolling update replaces the pods.

4. **Manage secrets, storage, and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~twenty"
   kubectl get jobs -n "$NS"          # db-init, twenty-migrate, twenty-verify, create-admin, and any scheduled jobs
   ```

   Uploaded files (profile pictures, attachments) are kept in the bucket whose name ends in
   `-storage`. It is mounted in the pod at `/app/packages/twenty-server/.local-storage` by
   default. To prove a file survives a restart, upload a profile picture in Twenty, then:

   ```bash
   BUCKET=$(gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep -- '-storage$')
   gcloud storage ls -r "gs://$BUCKET/"        # the uploaded file is listed
   kubectl rollout restart deploy -n "$NS"
   kubectl rollout status deploy -n "$NS"
   gcloud storage ls -r "gs://$BUCKET/"        # the same file is still listed
   ```

   Reload the page in Twenty: the picture is still there. Tested on a real Twenty site on GKE
   on 25 December 2026: with the old code the file was gone after a restart (HTTP 404); with
   the default mount it was still there, identical, after a restart and after a second apply.
   Your own `gcs_volumes` are added to the default mount (checked in a plan, not on a running
   site). On a site deployed before the mount
   existed, files uploaded earlier are inside the pod and are lost when the update replaces
   it. Nothing copies them; download them from Twenty before you apply the update.

5. **Open a database session** for inspection or maintenance:

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. twentydemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^twenty" --limit=1)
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
   **uptime check** against `/healthz` (when enabled); review Monitoring → Uptime checks
   and Alerting → Policies.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with Twenty releases.

- **Pod not Ready / CrashLoopBackOff:** inspect events and logs:
  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events section shows scheduling/probe/mount errors
  kubectl logs -n "$NS" <pod> --previous       # logs from the crashed container
  ```
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the
  DB password secret materialised into the namespace, `enable_cloudsql_volume` is
  `true`, and all four initialisation jobs (`db-init`, `twenty-migrate`,
  `twenty-verify`, `create-admin`) completed.
- **Initialisation job failed:** inspect the jobs and their pod logs:
  ```bash
  kubectl get jobs -n "$NS"
  kubectl logs -n "$NS" job/db-init
  kubectl logs -n "$NS" job/twenty-migrate
  kubectl logs -n "$NS" job/twenty-verify
  kubectl logs -n "$NS" job/create-admin
  ```
- **"Unable to Reach Back-end" in the UI on an otherwise Ready pod (Twenty-specific):**
  an init-job failure does NOT fail the module apply on its own, so a raced or failed
  `twenty-migrate` on a fresh tenant can leave the pod Ready and serving against an
  **empty** database — every backend query then dies with
  `relation "core.keyValuePair" does not exist`. This is the exact failure mode the
  `twenty-verify` guard job exists to catch (it fails the apply loudly if the `core`
  schema has no tables). If you still hit this — e.g. the guard was bypassed via a
  custom `initialization_jobs` override — check `kubectl logs -n "$NS" job/twenty-migrate`
  for a Cloud SQL race on a just-provisioned instance, then re-trigger it:
  ```bash
  kubectl delete job -n "$NS" twenty-migrate twenty-verify   # allows the next apply to recreate and re-run them
  ```
- **Redis connection failure:** Twenty v0.4+ requires Redis. If `enable_redis = true`
  and pods fail to start, confirm `redis_host` is set or `enable_nfs = true`.
- **Pending pod / no address:** check `kubectl describe pod` events for resource
  or quota issues, and confirm the Gateway has an address
  (`kubectl get gateway -n "$NS"`).
- **Image pull errors:** confirm the image exists in Artifact Registry and the node
  service account can pull it.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace, Cloud SQL database, Secret Manager secrets, GCS buckets, and Artifact
Registry images. Resources owned by **Services_GCP** (the VPC, GKE cluster, shared
Cloud SQL, registry) are managed separately and are not removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module deploys the GKE workload, Cloud SQL, secrets, and runs db-init + twenty-migrate + twenty-verify + create-admin |
| 2 — Access & verify | Manual | Connect to the cluster; health check passes; sign in as `admin@example.com` with the generated password |
| 3 — Operate | Manual | Inspect workload, scale, update version, manage secrets/storage, DB access |
| 4 — Observe | Manual | Query Cloud Logging; review Cloud Monitoring metrics and uptime check |
| 5 — Troubleshoot | Manual | Diagnose pod, database, init-job (including the empty-DB guard), Redis, scheduling, and image-pull issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources |
