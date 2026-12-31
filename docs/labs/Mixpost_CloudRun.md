---
title: "Mixpost on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Mixpost on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Mixpost on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Mixpost_CloudRun)**

## Overview

**Estimated time:** 45–90 minutes

Mixpost is an open-source, self-hosted social media scheduling and management
platform — a Buffer/Hootsuite alternative for composing, scheduling, publishing,
and analysing posts across multiple social accounts from one dashboard. This lab
takes you through the full operational lifecycle of the **Mixpost on Cloud Run**
module on Google Cloud: deploy it, access and verify it, run it day-to-day,
observe it, diagnose common problems, and tear it down.

The lab focuses on operating the **Cloud Run module and the Google Cloud
platform**, not on Mixpost product features. For the complete list of
provisioned services and every configuration input (organised by group), see the
[Configuration Guide](https://docs.radmodules.dev/docs/modules/Mixpost_CloudRun) —
this lab deliberately does not duplicate that detail so it stays accurate over time.

## Objectives

By the end of this lab you will be able to:

- Deploy the module from the RAD platform and locate the resources it provisions.
- Access and verify the running service.
- Perform day-2 operations — inspect, scale, update, and manage secrets and backups.
- Understand how scheduled posts are published while the site is scaled to zero,
  and how to change the interval.
- Observe the service with Cloud Logging and Cloud Monitoring.
- Diagnose and resolve the most common deployment and runtime issues.
- Tear the deployment down cleanly.

## Prerequisites

- **Services_GCP** (provides the VPC, Cloud SQL, NFS/Redis host, Artifact
  Registry, and shared service accounts this module depends on). You do not need
  to deploy this yourself first — the platform automatically detects whether it
  already exists in the target project and provisions it before this module if
  not (see Task 1).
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

1. In the RAD platform, open **Solutions → Solution Catalog → RAD modules**, then open **Mixpost (Cloud Run)** from the **Platform Modules** list, choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator), set `project_id`, and review
   the inputs. Configure only what you need — the
   [Configuration Guide](https://docs.radmodules.dev/docs/modules/Mixpost_CloudRun)
   documents every input by group, with defaults. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog when it appears and click **Submit** (if the dialog then adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**), which opens the deployment status page with real-time logs.

2. The platform provisions the Cloud Run service (the prebuilt `inovector/mixpost`
   image — no custom build), a Cloud SQL (MySQL 8.0) database with its Secret
   Manager secrets (the Laravel `APP_KEY`, the first account's password and the database
   password), a Cloud Storage bucket, mirrors the prebuilt image into Artifact
   Registry, and runs two one-shot jobs: `db-init` creates the application database
   and user, and `first-account` creates the first account. It also
   creates a timed job, `<service>-mixpost-publish`, which publishes the posts that
   are due every 5 minutes. First
   deploys take roughly **15–30 minutes** (Cloud SQL creation dominates).

3. When it completes, discover the resources with name-agnostic filters (so the
   commands keep working regardless of the deployment suffix):

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~mixpost" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"
   echo "URL:     $SERVICE_URL"
   ```

---

## Task 2 — Access & verify [Manual]

1. Confirm the service is reachable. The startup and the liveness probe ask for
   `/`, which Mixpost answers with a redirect to its login page:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 302
   ```

2. Open `$SERVICE_URL` in a browser and sign in. The job `first-account` created
   the only account before the site was public: the email is the input
   `mixpost_admin_email` (default `admin@example.com`) and the password is
   generated. Read it (the output `admin_password_secret` names the secret), and
   change it after the first sign-in:

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~mixpost.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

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
   manual `gcloud` edit (a manual edit would be reverted on the next apply).
   The maximum is 1 by default: every container runs Mixpost's scheduler and
   queue workers, so with more than one a scheduled post can be handled more
   than once. Raise `max_instance_count` only if you accept that.

3. **Understand how scheduled posts are published.** This module defaults to
   `min_instance_count = 0` and `cpu_always_allocated = false` (cold-start,
   request-based billing). Mixpost's queue worker and Laravel scheduler run
   inside the web container, so they stop while the site is scaled to zero. The
   timed job `<service>-mixpost-publish` publishes the posts that are due
   instead, at most about 5 minutes late. Look at its runs:

   ```bash
   gcloud run jobs executions list --job="${SERVICE}-mixpost-publish" \
     --project="$PROJECT" --region="$REGION"
   ```

   - Change the interval with `scheduler_schedule` and apply via **Update**. The
     default (`*/5 * * * *`) costs about US$10 a month by list price, because
     each run is billed for at least one minute; every 15 minutes costs a third.
   - The job only publishes. Mixpost refreshes the statistics of connected
     accounts only while the site is in use.
   - To have everything on time, set `cpu_always_allocated = true` **and**
     `min_instance_count = 1`, and turn the job off with
     `scheduler_schedule = ""`. One instance is then billed all the time.

4. **Update the application version** by changing the version input in the RAD platform
   and applying it via **Update**; a new image is pulled and a new revision rolls
   out — there is no separate migration job, since the image runs
   `php artisan migrate --force` on every boot.

5. **Manage secrets and backups:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~mixpost"
   gcloud run jobs list --project="$PROJECT" --region="$REGION"   # db-init, the publishing job + any scheduled backup jobs
   ```

6. **Open a database session** for inspection or maintenance:

   ```bash
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   # Role and database are tenant-prefixed (e.g. mixpostdemo426161cf) — not the bare app name.
   DB_USER=$(gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" \
     --format="value(name)" --filter="name~^mixpost" --limit=1)
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" \
     --filter="name~cloudsql.*-${DB_USER//_/-}$" | head -1)
   gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"; echo   # the password
   echo "Instance $INSTANCE, database and user $DB_USER"
   # Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio.
   # The database has no public address, so "gcloud sql connect" cannot reach it.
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
   count, request latency (P50/P95/P99), instance count (scaling behaviour), and
   CPU / memory utilisation. The module can provision an **uptime check** (disabled
   by default — `uptime_check_config.enabled = false`); enable it for a
   production deployment and confirm it is green under Monitoring → Uptime checks.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with Mixpost releases.

- **Revision unhealthy / service won't serve:** inspect the latest revision and its
  logs for startup errors, and confirm env vars and secrets resolved. The startup
  probe (60s initial delay, high failure threshold for first boot) and the liveness
  probe are HTTP on `/`.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE` and
  the `db-init` job completed. This module defaults `enable_cloudsql_volume =
  false` (TCP/private-IP, not the Auth Proxy socket) — if the app cannot reach
  the database, check the deployed revision's env to see whether a socket or TCP
  path is actually in effect.
  ```bash
  gcloud run jobs executions list --job="${SERVICE}-db-init" \
    --project="$PROJECT" --region="$REGION"
  ```
- **Scheduled posts not publishing:** wait at least 5 minutes after the due time.
  Then check that `scheduler_schedule` is not empty, and look at the runs of the
  job `<service>-mixpost-publish` (see Task 3, step 3).
- **Login credentials unknown:** the job `first-account` creates the account
  `mixpost_admin_email` with the generated password (Task 2). It does nothing on a
  site that already has an account, and the secret does not follow a password you
  change in Mixpost.
- **The site does not start and its log says it has no account:** the job
  `first-account` failed. Read its log, then run **Update** again.
- **403 / permission errors:** verify the runtime service account's IAM roles.

See the Configuration Guide's *Configuration Pitfalls & Sensible Defaults*
section for setting-specific gotchas (including the critical rule never to
rotate `APP_KEY` after first boot, and the immutability of
`application_database_name` / `application_database_user`).

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Cloud Run service,
Cloud SQL database, Secret Manager secrets, GCS buckets, and Artifact Registry
images. Resources owned by **Services_GCP** (the VPC, shared Cloud SQL, NFS/Redis
host, registry) are managed separately and are not removed here.

---

## Summary

| Task | Type | Outcome |
|---|---|---|
| 1 — Deploy | Automated | Module provisions Cloud Run, Cloud SQL (MySQL 8.0), secrets, storage bucket, the timed publishing job, and runs `db-init` |
| 2 — Access & verify | Manual | Health check passes; sign in as `mixpost_admin_email` with the generated password and change it |
| 3 — Operate | Manual | Inspect revisions, scale, update version, check the timed publishing job, secrets/backups, DB access |
| 4 — Observe | Manual | Query Cloud Logging; review Cloud Monitoring metrics and (optional) uptime check |
| 5 — Troubleshoot | Manual | Diagnose revision, database, scheduling, and IAM issues |
| 6 — Tear down | Automated | Delete (Trash) removes all module resources |
