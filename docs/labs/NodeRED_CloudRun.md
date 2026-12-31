---
title: "NodeRED on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy NodeRED on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# NodeRED on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/NodeRED_CloudRun)**

## Overview

**Estimated time:** 45–90 minutes

Node-RED is an open-source flow-based programming tool for wiring together IoT devices,
APIs, and online services through a visual browser-based editor. This lab takes you
through the full operational lifecycle of the **Node-RED on Cloud Run** module on Google
Cloud: deploy it, access and verify it, run it day-to-day, observe it, diagnose common
problems, and tear it down.

The lab focuses on operating the **Cloud Run module and the Google Cloud platform**, not
on Node-RED product features. For the complete list of provisioned services and every
configuration input (organised by group), see the
[Configuration Guide](https://docs.radmodules.dev/docs/modules/NodeRED_CloudRun) — this
lab deliberately does not duplicate that detail so it stays accurate over time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Access and verify the running service.
- Perform day-2 operations — inspect, scale, update, and manage secrets and backups.
- Observe the service with Cloud Logging and Cloud Monitoring.
- Diagnose and resolve the most common deployment and runtime issues.
- Tear the deployment down cleanly.

## Prerequisites

- **Services_GCP** (provides the VPC, shared NFS server, Artifact Registry, and
  shared service accounts this module depends on). You do not need to deploy
  this yourself first — the platform automatically detects whether it already
  exists in the target project and provisions it before this module if not (see
  Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** authenticated: `gcloud auth login` and `gcloud auth application-default login`.
- **Project Owner** (or equivalent) IAM on the project.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input in the Configuration Guide — including the scaling and version inputs in the Day-2 tasks — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

---

## Task 1 — Deploy the module [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **NodeRED (Cloud Run)** from the **Platform Modules** list to start configuration, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id`, and review the
   inputs. Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/NodeRED_CloudRun)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment status page with real-time logs.

2. The platform provisions the Cloud Run service (gen2, required for NFS), a
   shared NFS folder mounted at `/data` for persistent flow storage, a Cloud Storage bucket and a
   Secret Manager secret with the editor password, and builds the container image. No
   database is provisioned. First deploys take roughly **8–18 minutes**.

3. When it completes, discover the resources with name-agnostic filters (so the
   commands keep working regardless of the deployment suffix):

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~nodered" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Task 2 — Access & verify [Manual]

1. Confirm the service is healthy — Node-RED's startup probe targets HTTP GET `/`,
   which returns the editor UI once the service is fully started:

   ```bash
   curl -s -o /dev/null -w "%{http_code}" "$SERVICE_URL/"
   # expect: 200
   ```

   If you see `503`, wait 30–60 seconds for the NFS remount and startup probe to
   complete, then retry.

2. Open the Node-RED editor in your browser at `$SERVICE_URL` and sign in as `admin` with the
   generated password from the secret `secret-<tenant><hash>-nodered-admin-password`:

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~nodered-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"; echo
   ```

   The login comes from the image the module builds. A `settings.js` of your own in `/data`
   with an `adminAuth` section replaces it. Keep `container_image_source = "custom"`:
   `prebuilt` runs an image without this login. For production, IAP adds a Google sign-in in
   front (see the Configuration Guide).

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the service and its revisions** (each deploy creates an immutable
   revision; traffic shifts to the newest healthy one):

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Scale** by changing the min/max instance inputs and clicking **Update** on the deployment details page —
   the module owns the service spec, so scaling is a configuration change, not a
   manual `gcloud` edit (a manual edit would be reverted on the next apply). Keep
   `max_instance_count = 1` unless flows are stateless or Redis-backed external context
   storage is enabled.

3. **Update the application version** by changing the version input via **Update** on the deployment details page; a new image is built and a new revision rolls out.

4. **Manage secrets and backup jobs:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~nodered"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # scheduled backup jobs
   ```

5. **Inspect the NFS-backed storage** — all flows, credentials, and installed palette
   nodes are persisted in the shared NFS folder mounted at `/data`:

   ```bash
   gcloud compute instances list --project="$PROJECT" --filter="tags.items=nfsserver"   # the NFS server
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format='value(spec.template.spec.volumes)'
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from the CLI or the Logs Explorer:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Logs Explorer filter:
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Monitoring** — open the Cloud Run dashboard for the service and review request
   count, request latency (P50/P95/P99), instance count (scaling behaviour), and CPU
   / memory utilisation. The module also provisions an **uptime check** against `/`
   (when enabled); confirm it is green under Monitoring → Uptime checks, and review
   Alerting → Policies.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with Node-RED releases.

- **Revision unhealthy / service won't serve:** inspect the latest revision and its
  logs for startup errors. The startup probe targets `/` with a 30-second initial
  delay; NFS remount adds to cold-start time.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **NFS mount failure:** confirm the NFS server VM is `RUNNING`, that
  `execution_environment = "gen2"` is set (NFS requires gen2), and that the VPC
  connector allows the service to reach the NFS server IP.
- **Flow credentials unreadable after an **Update**:** Node-RED encrypts them with a key that it
  keeps in `/data`, beside the flows. Confirm that `enable_nfs` and `nfs_mount_path` are
  unchanged and that the NFS folder is mounted at `/data`. If you restore `/data` from a copy,
  restore all its files together.
- **The login is rejected:** read the latest version of the admin-password secret again (Task 2).
- **Image build or pull failed:** review Cloud Build history for the failed build's
  log. Confirm the image is in Artifact Registry.
- **403 / permission errors:** verify the runtime service account's IAM roles and
  Secret Manager access.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Cloud Run service,
Secret Manager secrets, GCS bucket, and Artifact Registry
images. Resources owned by **Services_GCP** (the VPC, NFS server, shared registry) are managed
separately and are not removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module provisions Cloud Run (gen2), a shared NFS folder, GCS bucket, and the editor-password secret |
| 2 — Access & verify | Manual | Health check passes (HTTP 200 from `/`); sign in to the editor with the generated password |
| 3 — Operate | Manual | Inspect revisions, scale, update version, manage secrets/backups, inspect NFS |
| 4 — Observe | Manual | Query Cloud Logging; review Cloud Monitoring metrics and uptime check |
| 5 — Troubleshoot | Manual | Diagnose revision, NFS mount, credential, build, and IAM issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources |
