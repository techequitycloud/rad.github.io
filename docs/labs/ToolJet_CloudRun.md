---
title: "ToolJet on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy ToolJet on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# ToolJet on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/ToolJet_CloudRun)**

## Overview

**Estimated time:** 45–90 minutes

ToolJet is an open-source, low-code platform for building and deploying internal
tools — dashboards, admin panels, and CRUD apps — with a drag-and-drop builder over
your own databases and APIs. This lab takes you through the full operational
lifecycle of the **ToolJet on Cloud Run** module on Google Cloud: deploy it, access
and verify it, run it day-to-day, observe it, diagnose common problems, and tear it
down.

The lab focuses on operating the **Cloud Run module and the Google Cloud platform**,
not on ToolJet product features. For the complete list of provisioned services and
every configuration input (organised by group), see the
[Configuration Guide](https://docs.radmodules.dev/docs/modules/ToolJet_CloudRun) —
this lab deliberately does not duplicate that detail so it stays accurate over time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Access and verify the running service, and sign in as the administrator.
- Perform day-2 operations — inspect, scale, update, and manage secrets and backups.
- Observe the service with Cloud Logging and Cloud Monitoring.
- Diagnose and resolve the most common deployment and runtime issues.
- Tear the deployment down cleanly.

## Prerequisites

- **Services_GCP** (provides the VPC, Cloud SQL, Artifact Registry, and shared
  service accounts this module depends on). You do not need to deploy this
  yourself first — the platform automatically detects whether it already exists
  in the target project and provisions it before this module if not (see Task
  1).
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

1. In the RAD platform, open **Solutions → Solution Catalog → RAD modules**, then open **ToolJet (Cloud Run)** from the **Platform Modules** list, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id`, and review
   the inputs. Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/ToolJet_CloudRun)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment status page with real-time logs.

2. The platform provisions the Cloud Run service, a Cloud SQL (PostgreSQL 15)
   instance with **two databases** (the metadata DB and the ToolJet Database) and
   their Secret Manager secrets (`SECRET_KEY_BASE`, `LOCKBOX_MASTER_KEY`,
   `PGRST_JWT_SECRET`, the administrator's password, and the database password), builds
   the container image, and runs two one-shot jobs: `db-init` (creates both databases and the
   `CREATEROLE` app role) and `tooljet-prepare` (creates the administrator before the site
   is public). First deploys take roughly **20–35 minutes** (Cloud SQL
   creation dominates).

3. When it completes, discover the resources with name-agnostic filters (so the
   commands keep working regardless of the deployment suffix):

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~tooljet" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Task 2 — Access & verify [Manual]

1. Confirm the service is healthy and connected to its database. ToolJet exposes a
   public health endpoint that returns 200 once the server has finished its on-boot
   migrations and is listening:

   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' "$SERVICE_URL/api/health"   # expect 200
   ```

2. Read the administrator's password. The `tooljet-prepare` job created the
   administrator and the workspace "My workspace"; there is no setup wizard, and nobody
   can register (`DISABLE_SIGNUPS = "true"`). The password is in the secret
   `secret-<tenant><hash>-tooljet-admin-password` (output `admin_password_secret`):

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~tooljet.*-admin-password" --format="value(name.basename())" --limit=1)"; echo
   ```

   Open `$SERVICE_URL` in a browser and sign in with the email in `admin_email`
   (default `admin@example.com`) and that password. You land in the ToolJet app builder.

3. From the builder, create a datasource (for example a PostgreSQL or REST
   connection) to confirm credential storage works — ToolJet encrypts it at rest with
   the `LOCKBOX_MASTER_KEY`. The built-in **ToolJet Database** (served by a
   PostgREST container beside ToolJet) is also available under the *Database* tab.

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
   `min_instance_count = 1` and `cpu_always_allocated = true` so ToolJet's in-process
   background worker is never throttled to zero.

3. **Update the application version** by changing `application_version` in the RAD platform
   (the default `latest` means one tested build and does not move on its own; take a backup first)
   and applying it via **Update**; a new image builds and a new revision rolls out.
   The entrypoint re-runs `db:migrate:prod`, so schema changes for the new version are
   applied before traffic shifts.

4. **Manage secrets and backups:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~tooljet"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init, tooljet-prepare + scheduled backup jobs
   ```

5. **Open a database session** for inspection or maintenance (note the two databases):

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # The role and the metadata database are tenant-prefixed (e.g. tooljetdemo426161cf).
   # The second "ToolJet Database" is a literal name (ToolJet_Common's tooljet_db_name),
   # so it is excluded from the metadata-DB lookup below and used verbatim.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^tooljet" --limit=1)
   DB_NAME=$(gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^tooljet AND name!=tooljet_db" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database $DB_NAME, user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   echo "The other database: tooljet_db, same user"
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from the CLI or the Logs Explorer:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Logs Explorer filter:
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.
   Look for the `[cloud-entrypoint]` lines confirming the config and the
   `db:migrate:prod` run.

2. **Monitoring** — open the Cloud Run dashboard for the service and review request
   count, request latency (P50/P95/P99), instance count (scaling behaviour), and
   CPU / memory utilisation. The **uptime check** is off by default
   (`uptime_check_config`); if you enable it, confirm it is green under Monitoring →
   Uptime checks, and review Alerting → Policies.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with ToolJet releases.

- **Revision unhealthy / service won't serve:** inspect the latest revision and its
  logs for startup errors, and confirm env vars and secrets resolved. The startup
  probe targets `/` by default (override `startup_probe.path` to `/api/health` if
  preferred) with a wide budget (30 × 15 s) to absorb first-boot migrations.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **`relation "user_sessions" does not exist` (or similar):** the migrations did not
  run — check the logs for the `db:migrate:prod` step and confirm it did not fail
  (the entrypoint aborts the boot on a migration failure).
- **`the site has no users yet` in the log:** ToolJet does not start without an
  administrator. Read the `tooljet-prepare` job's log, then deploy again.
- **`permission denied to create role` when creating a workspace:** the app role is
  missing the `CREATEROLE` attribute — re-run the `db-init` job.
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the
  DB password secret exists, and the initialisation job completed successfully.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Image build failed:** review Cloud Build history for the failed build's log.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas (including the critical rule never to rotate `LOCKBOX_MASTER_KEY` after first
boot).

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Cloud Run service,
both Cloud SQL databases, Secret Manager secrets, and Artifact Registry images.
Resources owned by **Services_GCP** (the VPC, shared Cloud SQL, registry) are managed
separately and are not removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module provisions Cloud Run, Cloud SQL (two PostgreSQL 15 databases), secrets, runs DB init and creates the administrator |
| 2 — Access & verify | Manual | Health check passes; sign in as the administrator and land in the app builder |
| 3 — Operate | Manual | Inspect revisions, scale, update version, manage secrets/backups, DB access |
| 4 — Observe | Manual | Query Cloud Logging; review Cloud Monitoring metrics and uptime check |
| 5 — Troubleshoot | Manual | Diagnose revision, migration, role, database, init-job, and build issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources |
