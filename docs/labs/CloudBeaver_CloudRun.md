---
title: "CloudBeaver on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy CloudBeaver on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# CloudBeaver on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/CloudBeaver_CloudRun)**

## Overview

**Estimated time:** 45–90 minutes

CloudBeaver is the web-based database management console from the DBeaver project — a single browser UI for connecting to and querying PostgreSQL, MySQL, SQL Server, Oracle, and many other engines. This lab takes you through the full operational lifecycle of the **CloudBeaver on Cloud Run** module on Google Cloud: deploy it, access and verify it, run it day-to-day, observe it, diagnose common problems, and tear it down.

The lab focuses on operating the **Cloud Run module and the Google Cloud platform**, not on CloudBeaver product features. For the complete list of provisioned services and every configuration input (organised by group), see the [Configuration Guide](https://docs.radmodules.dev/docs/modules/CloudBeaver_CloudRun) — this lab deliberately does not duplicate that detail so it stays accurate over time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Access the service through its default `all` (public) ingress and verify it is healthy.
- Sign in as the administrator that the module created and read its password from Secret Manager.
- Perform day-2 operations — inspect revisions, manage the GCS-backed workspace, and update the version.
- Observe the service with Cloud Logging and Cloud Monitoring.
- Diagnose and resolve the most common deployment and runtime issues.
- Tear the deployment down cleanly.

## Prerequisites

- **Services_GCP** (provides the VPC, Artifact Registry, and shared service
  accounts this module depends on). You do not need to deploy this yourself
  first — the platform automatically detects whether it already exists in the
  target project and provisions it before this module if not (see Task 1).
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **CloudBeaver (Cloud Run)** from the **Platform Modules** list to start configuration, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id`, and review the
   inputs. Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/CloudBeaver_CloudRun)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment status page with real-time logs.

2. The platform builds the container image (a thin wrapper `FROM dbeaver/cloudbeaver`
   — no custom entrypoint, the upstream image's own startup is used unchanged),
   provisions the Cloud Run service (port 8978, 1 vCPU / 1 GiB), and
   creates a dedicated GCS **workspace bucket** mounted via GCS FUSE at
   `/opt/cloudbeaver/workspace`. There is **no Cloud SQL instance, no Redis, and no
   application secret** — CloudBeaver keeps all of its own state in the workspace.
   First deploys typically take **10–20 minutes** (the container build dominates —
   there is no database to wait for).

3. When it completes, discover the resources with name-agnostic filters (so the
   commands keep working regardless of the deployment suffix):

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~cloudbeaver" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Task 2 — Access & verify [Manual]

1. **Mind the ingress mode first.** The module defaults to `ingress_settings = "all"`
   — the service URL is reachable from the public internet immediately after deploy,
   which is convenient for this lab but a real consideration for a database admin
   console (see Task 2 step 3 on claiming the admin account promptly). Check the
   current mode:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="value(metadata.annotations['run.googleapis.com/ingress'])"
   ```

   To restrict access to within the VPC, set `ingress_settings = "internal"` via
   **Update** on the deployment details page, or front the service with an external
   HTTPS load balancer and IAP for controlled public access.

2. Once reachable, confirm the service is healthy. CloudBeaver's health path is `/`,
   which returns HTTP 200 once the JVM has finished starting (allow ~15–30 seconds
   after a cold start):

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
   ```

3. Open `$SERVICE_URL` in a browser. The module already created the administrator
   `cbadmin`, so nobody else can claim the site. Read its password (the secret's name is also the
   deployment output `admin_password_secret`), sign in, and change it in your user profile:

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudbeaver AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

4. After logging in as admin, add a database connection (New Connection → choose the
   driver → supply host/port/credentials). To reach private databases on the VPC
   (including the shared Cloud SQL from Services_GCP), the foundation-managed VPC
   egress must be in place — verify with:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="value(spec.template.metadata.annotations)"
   ```

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the service and its revisions** (each deploy creates an immutable
   revision; traffic shifts to the newest healthy one):

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Do not scale out.** This module deliberately defaults to
   `min_instance_count = 1` (avoids slow JVM cold starts) and
   `max_instance_count = 1`. The workspace is a **single-writer store** (an embedded
   H2 database on the GCS FUSE mount) — raising `max_instance_count` above 1 risks
   corrupting it. Scaling changes, like all spec changes, go through **Update** on
   the deployment details page, not manual `gcloud` edits (a manual edit would be
   reverted on the next apply).

3. **Update the application version** by changing the version input via **Update** on
   the deployment details page; a new image builds from `dbeaver/cloudbeaver:<version>`
   and a new revision rolls out. `latest` means the tested release `26.3.1`; to
   move to a newer release, set its exact tag.

4. **Manage the workspace and storage** — the GCS workspace bucket is the durable
   heart of the deployment (saved connections, users, settings, the embedded metadata
   DB). Back it up before risky changes:

   ```bash
   gcloud storage buckets list --project="$PROJECT" --filter="name~cloudbeaver"
   WORKSPACE_BUCKET=$(gcloud storage buckets list --project="$PROJECT" \
     --filter="name~cloudbeaver" --format="value(name)" --limit=1)
   gcloud storage ls -r "gs://$WORKSPACE_BUCKET/" | head -20
   # One-off backup copy:
   gcloud storage cp -r "gs://$WORKSPACE_BUCKET" "gs://<your-backup-bucket>/cloudbeaver-$(date +%F)"
   ```

5. **There is no application database to manage.** `database_type = "NONE"` — no
   Cloud SQL instance, no db-init job, no DB password secret. The databases
   CloudBeaver *manages* are external targets you register in its UI.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from the CLI or the Logs Explorer:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Logs Explorer filter:
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Monitoring** — open the Cloud Run dashboard for the service and review request
   count, request latency (P50/P95/P99), instance count (should sit flat at 1), and
   CPU / memory utilisation (watch memory — CloudBeaver is JVM-based). Note that
   `uptime_check_config.enabled` defaults to `false`, so Monitoring → Uptime checks is
   legitimately empty unless you turn it on; if you do, a Cloud Monitoring uptime
   check is only provisioned when the endpoint is publicly reachable — the default
   `all` ingress qualifies, but switching to `ingress_settings = "internal"` removes
   the public endpoint and the ability to provision one.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with CloudBeaver releases.

- **URL returns 404 from your machine:** if you switched `ingress_settings` to
  `internal` for a tighter deployment, that is the ingress policy working, not an
  outage — the service is only reachable from inside the VPC in that mode. Check the
  ingress annotation (Task 2) before reading logs.
- **Revision unhealthy / service won't serve:** the startup probe targets `/` with a
  15-second initial delay and a 10-failure retry window (the JVM boot is quick but
  not instant). Inspect the latest revision and its logs:
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Workspace state missing / settings reset:** confirm the GCS FUSE mount is present
  and the workspace bucket still exists — all CloudBeaver state lives there. GCS FUSE
  requires the `gen2` execution environment (the module default; don't override to
  `gen1`).
- **Corrupted workspace / odd metadata errors:** check whether `max_instance_count`
  was raised above 1 — two concurrent writers corrupt the embedded H2 store. Restore
  the workspace bucket from a backup copy.
- **Can't reach a private database from the UI:** verify VPC egress is configured on
  the service (Task 2, step 4) and the target database accepts connections from the
  VPC.
- **Image build failed:** review Cloud Build history for the failed build's log. The
  image is custom-built from `dbeaver/cloudbeaver:<version>` via the
  `CLOUDBEAVER_VERSION` build ARG.
- **403 / permission errors:** verify the runtime service account's IAM roles.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Cloud Run service, the GCS workspace bucket (and with it **all saved connections, users, and settings**), and Artifact Registry images. Copy the workspace bucket first if you want to keep the configuration. Resources owned by **Services_GCP** (the VPC, shared Cloud SQL, registry) are managed separately and are not removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module builds the image and provisions Cloud Run + the GCS workspace bucket (no DB, no Redis, no secrets) |
| 2 — Access & verify | Manual | Understand the default `all` (public) ingress; health check passes; sign in as `cbadmin` with the password from Secret Manager |
| 3 — Operate | Manual | Inspect revisions, keep single-instance scaling, update version, back up the workspace bucket |
| 4 — Observe | Manual | Query Cloud Logging; review Cloud Monitoring metrics; understand when the uptime check exists |
| 5 — Troubleshoot | Manual | Diagnose ingress, revision, workspace, VPC-egress, build, and IAM issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources including the workspace bucket |
