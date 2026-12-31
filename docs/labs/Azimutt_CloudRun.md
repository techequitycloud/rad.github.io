---
title: "Azimutt on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Azimutt on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Azimutt on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Azimutt_CloudRun)**

## Overview

**Estimated time:** 45–90 minutes

Azimutt is an open-source, next-generation database-schema explorer and ERD
(entity relationship diagram) tool for real-world databases, built with
Elixir/Phoenix. This lab takes you through the full operational lifecycle of
the **Azimutt on Cloud Run** module on Google Cloud: deploy it, access and
verify it, run it day-to-day, observe it, diagnose common problems, and tear
it down.

The lab focuses on operating the **Cloud Run module and the Google Cloud
platform**, not on Azimutt product features. For the complete list of
provisioned services and every configuration input (organised by group), see
the
[Configuration Guide](https://docs.radmodules.dev/docs/modules/Azimutt_CloudRun) —
this lab deliberately does not duplicate that detail so it stays accurate over
time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Access and verify the running service and create the first Azimutt account.
- Perform day-2 operations — inspect, scale, update, and manage secrets and the database.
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

1. In the RAD platform, open **Solutions → Solution Catalog → RAD modules**, then open **Azimutt (Cloud Run)** from the **Platform Modules** list, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id`, and review
   the inputs. Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/Azimutt_CloudRun)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment status
   page with real-time logs.

2. The platform provisions the Cloud Run service, a Cloud SQL (PostgreSQL 15)
   database with its Secret Manager secrets (`SECRET_KEY_BASE` and the database
   password), a Cloud Storage bucket, builds the container image (a thin wrapper
   FROM `ghcr.io/azimuttapp/azimutt`), and runs a one-shot database-initialisation
   job that creates the application role and database. First deploys take roughly
   **20–35 minutes** (Cloud SQL creation dominates).

3. When it completes, discover the resources with name-agnostic filters (so the
   commands keep working regardless of the deployment suffix):

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~azimutt" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Task 2 — Access & verify [Manual]

1. Confirm the service is healthy and connected to its database. Azimutt has no
   dedicated health JSON endpoint — the startup and readiness probes target the
   Phoenix root `/`, which only returns `200` once the server has booted,
   applied its migrations, and connected to Postgres:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
   ```

2. Open `$SERVICE_URL` in a browser. On first visit Azimutt shows its sign-up
   page — no pre-seeded admin credential exists in Secret Manager. Create your
   first account with an email and password. Sign-up is **open by default**, so
   after creating your account, restrict further access (custom domain + IAP, or
   Azimutt's own auth settings via `environment_variables`).

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the service and its revisions** (each deploy creates an immutable
   revision; traffic shifts to the newest healthy one):

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Scale** by changing the min/max instance inputs and clicking **Update** on
   the deployment details page — the module owns the service spec, so scaling is
   a configuration change, not a manual `gcloud` edit (a manual edit would be
   reverted on the next apply). Unlike apps with an in-memory job queue, Azimutt
   uses PostgreSQL (Oban) for background work, so scaling beyond one instance
   needs no Redis. Note that `min_instance_count = 0` (the default) enables
   scale-to-zero; set `1` to avoid the few seconds of cold-start latency after
   idle.

3. **Update the application version** by changing the version input in the RAD
   platform and applying it via **Update**; a new image builds and a new revision
   rolls out. Migrations run automatically on every boot
   (`/app/bin/migrate && /app/bin/server`), so an upgrade applies its schema
   changes on start — allow extra time on the first boot after a version bump.
   Azimutt publishes no numbered releases (`application_version = "latest"` means
   the tested build of its `main` tag, fixed by digest), so the site does not
   change version on its own.

4. **Manage secrets:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~azimutt"
   ```

   Never rotate `SECRET_KEY_BASE` outside a maintenance window — rotating it
   invalidates every active session cookie and signs out all users.

5. **Open a database session** for inspection or maintenance:

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   # Role and database are tenant-prefixed (e.g. azimuttdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^azimutt" --limit=1)
   DB_NAME=$(gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^azimutt" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database $DB_NAME, user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
   ```

6. **Stored projects are kept in the storage bucket.** Azimutt keeps the content
   of every project that is "stored in Azimutt" as a file in `./uploads`
   (`FILE_STORAGE_ADAPTER = local`). Postgres holds only the project's row. The
   module mounts the bucket `gcs-<service>-storage` at `/app/uploads` by default,
   so the file survives a restart. See the mount:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.spec.volumes)"      # volume "storage" -> gcs-<service>-storage
   ```

   Prove that a file survives a restart: in Azimutt, create a project and save
   it as "stored in Azimutt". List the bucket; the project's file is there:

   ```bash
   gcloud storage ls -r "gs://gcs-$SERVICE-storage/"
   ```

   Restart the service (apply any **Update** from the RAD platform, or leave it
   unused until it scales to zero), then open the project again. Tested on a
   real site on 25 December 2026: the project was still there, identical, after
   a restart and after a second apply. With the earlier code, a stored project
   could not be opened after a restart.

   Your own `gcs_volumes` are added to this mount. It is left out only when
   something else already sits at `/app/uploads` (your own volume with that
   `mount_path`, or NFS mounted there); project files then live on that mount
   instead. Checked in a plan, not on a running site.

   **Existing sites:** project files saved before this update are inside the
   container. They are lost when the update replaces the container. Nothing
   copies them. Download every stored project from Azimutt before you apply the
   update.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from the CLI or the Logs Explorer. The `cloud-entrypoint` lines
   show the resolved `DATABASE_URL` path, `PHX_HOST`, and `PORT`:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Logs Explorer filter:
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Monitoring** — open the Cloud Run dashboard for the service and review request
   count, request latency (P50/P95/P99), instance count (scaling behaviour), and
   CPU / memory utilisation. The module can provision an **uptime check** (when
   enabled); confirm it is green under Monitoring → Uptime checks, and review
   Alerting → Policies.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with Azimutt releases.

- **Revision unhealthy / service won't serve:** inspect the latest revision and
  its logs for startup errors, and confirm env vars and secrets resolved. The
  startup probe targets `/` with a 60-second initial delay — allow ~1–2 minutes
  on first boot for migrations to finish before the endpoint binds.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`.
  Azimutt connects over the instance's **private IP with SSL**
  (`DATABASE_ENABLE_SSL=true`) — Ecto/postgrex cannot parse the Cloud SQL socket
  DSN, so the socket mount (`enable_cloudsql_volume = true`) exists solely for
  the `db-init` job, not the running app.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Image build failed:** review Cloud Build history for the failed build's log
  — the base tag comes from the `AZIMUTT_VERSION` build arg (`latest` maps to
  the tested build of `main`, fixed by digest).
- **403 / permission errors:** verify the runtime service account's IAM roles.

See the Configuration Guide's *Configuration Pitfalls* section for
setting-specific gotchas (including the critical rule never to rotate
`SECRET_KEY_BASE` after first boot, and why `db_name`/`db_user` are immutable
after first deploy).

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Cloud Run service,
Cloud SQL database, Secret Manager secrets, GCS bucket, and Artifact Registry
images. Resources owned by **Services_GCP** (the VPC, shared Cloud SQL, registry)
are managed separately and are not removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module provisions Cloud Run, Cloud SQL (PostgreSQL 15), secrets, storage bucket, and runs DB init |
| 2 — Access & verify | Manual | Health check (`/`) passes; create the first Azimutt account in the UI |
| 3 — Operate | Manual | Inspect revisions, scale, update version, manage secrets, DB access |
| 4 — Observe | Manual | Query Cloud Logging; review Cloud Monitoring metrics and uptime check |
| 5 — Troubleshoot | Manual | Diagnose revision, database, init-job, build, and IAM issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources |
