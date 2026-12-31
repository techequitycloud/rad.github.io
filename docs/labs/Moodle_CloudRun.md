---
title: "Moodle on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Moodle on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Moodle on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Moodle_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 40–60 minutes, most of it waiting for the first
deploy; each feature lab 10–40 minutes; every lab end to end about 7–8 hours.

Moodle is an open-source learning management system (courses, assignments, quizzes, gradebooks).
The **Moodle on Cloud Run** module runs it as a Cloud Run v2 service (gen2) on port 8080, backed by
Cloud SQL for PostgreSQL 15 (with the `pg_trgm` extension) and an NFS share (on the shared NFS server VM) for
`moodledata`. It is a thin wrapper: the Moodle-specific pieces come from the shared Moodle
application configuration — a **custom image** built by Cloud Build from `ubuntu:24.04` with PHP 8.3,
Apache, `cron` and `tini`, which downloads the Moodle release tagged `v<application_version>`
(default `4.5.17`) from GitHub and bakes in a `config.php` that reads every setting from environment
variables; a `db-init` job (database role, database and `pg_trgm`); an `nfs-init` job; a
`moodle-install` job that installs Moodle and creates the administrator; generated administrator,
cron and SMTP passwords in Secret Manager; a `moodle-data` bucket; and, in this wrapper, a Cloud
Scheduler job that calls `admin/cron.php` every minute. By default Moodle stores sessions in the
Redis co-hosted on the shared NFS server VM. Everything else — networking, secrets, jobs, backups,
security and monitoring — comes from the App_CloudRun foundation.

> **Moodle is installed for you.** On the first deploy the `moodle-install` job installs Moodle into
> the empty database and creates the administrator: user name `admin`, with a generated password in
> the Secret Manager secret `secret-moodle-…-moodle-admin-password`
> (the output `admin_password_secret` names it). There is no web installer to complete, and the
> container does not serve Moodle before the install has finished. A site you installed earlier
> through the web installer keeps its own administrator and password.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not Moodle
itself. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including the first sign-in.
  Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert.
- **Part 3 — Operate, observe, troubleshoot, tear down (Tasks 3–6).**

### What was tested, and how

This lab was put together from tests of the shared Foundation code and earlier deployments of this
catalogue. Not every step was run again on this module. Each *Verify* step says what it rests on:

- *Verified on* another module: the step was run there, and this module uses the same Foundation
  code.
- *Code only*: the step describes what the code does and has not been run.

### Lab menu

| Lab | Group | Objective (what you will be able to do) | Time | Adds cost? | External setup |
|---|---|---|---|---|---|
| Task 1 | 1 | Deploy Moodle with defaults, sign in as the generated administrator, and find every resource it created | 40–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Moodle as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, keep CPU allocated between requests, remove cold starts, and split traffic between revisions | 30–40 min | Yes (always-on instance) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL and put Google sign-in in front of Moodle | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reschedule the database backup, take one on demand, and see which file a restore actually reads | 20–30 min | Low | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Stage ordered SQL scripts in a bucket and have the module run them against the app database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Moodle with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Add buckets and a GCS Fuse mount, and prove an uploaded course file survives a new revision | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | See which database settings are live, how Moodle's `wwwroot` is set, and run an automatic password rotation end to end | 30–40 min | Low | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Chain your own job after the default init jobs, and add a nightly job that reports `moodledata` size | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Tune Moodle's probes, create an uptime check and a custom alert policy | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | See exactly which Redis variables Moodle's session handler reads, and how setting `redis_auth` changes them | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Moodle from the RAD platform, sign in as its administrator, and locate every resource it
  provisions.
- Explain how the module wires Moodle to PostgreSQL, NFS, Redis, cron and its public URL.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Recognise the settings this module shows but does not use.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, Cloud SQL, Filestore NFS, Redis, Artifact
  Registry, and shared service accounts this module depends on). You do not need
  to deploy this yourself first — the platform automatically detects whether it
  already exists in the target project and provisions it before this module if
  not (see Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** authenticated: `gcloud auth login` and `gcloud auth application-default login`.
- **Project Owner** (or equivalent) IAM on the project.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including everything in the feature labs — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

Task 1 adds `SERVICE`, `SERVICE_URL` and `DB_SECRET`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Moodle (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the Moodle image in Cloud Build (it downloads the Moodle release archive
   for `application_version`), creates the database password and Moodle's administrator, cron and
   SMTP password secrets, runs the init jobs (`db-create`, `db-extensions`, `db-init` — database
   role, database and `pg_trgm` — `nfs-init`/`nfs-setup` for the share, and `moodle-install`, which
   installs Moodle and takes several minutes), starts the service and creates the Cloud Scheduler
   cron job. On start the entrypoint fixes ownership of `moodledata`, resolves the Redis host,
   checks that the install has finished, and starts the container's own `cron` and Apache on port
   8080. First deploys take roughly **25–45 minutes** (Cloud SQL, the NFS server and the image build
   dominate).

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~moodle" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

The baseline with defaults: 1 vCPU / 2 GiB, request-based CPU (`cpu_always_allocated = false`),
scale to zero (`min_instance_count = 0`), up to three instances, an HTTP startup probe and an HTTP
liveness probe on `/health.php` (liveness after 120 s), the Cloud SQL socket at `/cloudsql`, the NFS
share at `/mnt/nfs` (which is also Moodle's `dataroot`), Redis sessions on (`enable_redis = true`,
served by the NFS server VM), a Cloud Scheduler job calling `admin/cron.php` every minute, and two
buckets — `gcs-$SERVICE-moodle-data` from the Moodle configuration and `gcs-$SERVICE-data` from the
default `storage_buckets` list — plus the foundation's backups bucket.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. Select an existing project on the RAD platform or enter the ID of an external GCP project. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm the service is up:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health.php"   # expect 200
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$SERVICE_URL/"
   # the front page; it must not redirect to …/admin/index.php
   ```

   `/health.php` is a static file that always answers `200 OK`; it proves Apache and PHP are
   serving, **not** that Moodle or its database work. Moodle redirects page requests for any host
   other than its `wwwroot` (`CLOUDRUN_SERVICE_URL`, the `<service>-<project-number>.<region>.run.app`
   address) to that address, so if `status.url` shows the other `run.app` alias, expect one extra
   redirect. With `min_instance_count = 0` the first request pays a cold start.

2. See how the module wired Moodle:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.spec.containers[0].env)" \
     | grep -A2 -E "DB_HOST|DB_NAME|DB_USER|MOODLE_DATA_DIR|MOODLE_REDIS|CLOUDRUN_SERVICE_URL|ENABLE_REVERSE_PROXY|APP_URL"
   ```

   Expected, from the code: `DB_HOST` is the Cloud SQL socket directory, which Moodle's
   `config.php` uses as a socket (`dbhost = localhost` plus `dbsocket`); `DB_NAME` and `DB_USER`
   are the service-derived names; `MOODLE_DATA_DIR` is `/mnt/nfs`; `MOODLE_REDIS_ENABLED` is
   `true` with `MOODLE_REDIS_HOST` set to `$(NFS_SERVER_IP)` (the entrypoint replaces it with the
   real IP at start); `ENABLE_REVERSE_PROXY` is `FALSE`; and there is **no `APP_URL`**, so Moodle's
   `wwwroot` is `CLOUDRUN_SERVICE_URL`.

3. **Sign in as the administrator.** Read the generated password, then open `$SERVICE_URL/login/index.php`
   and sign in as `admin`:

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~moodle.*-admin-password$" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   If the project holds several Moodle deployments, take the secret name from the output
   `admin_password_secret` instead. Change the password and the address `admin@example.com` in the
   administrator's profile. The secret holds only the first password: it is not updated when you
   change it in Moodle, and a later **Update** does not put it back.

4. See what else the baseline created:

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~moodle" --format="value(name)"
   # the DB password plus …-admin-password, …-cron-password and …-smtp-password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --filter="name~moodle-cron"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

   The scheduler job sends `POST …/admin/cron.php` with the cron password in the request body, so
   the password does not appear in the request logs.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Moodle as its own least-privilege service account inside a shared project.

**You will:** add support users and labels · switch the runtime identity to a dedicated service
account · read how the optional IAM-deny fence works and why it needs organisation-level access.
**Time:** 20–25 min · **Cost:** none · **Prerequisites / external setup:** the fence needs
`roles/iam.denyAdmin` and `roles/resourcemanager.tagAdmin`, and `iam.denyAdmin` can only be
granted at **organisation** (or folder) scope — a project Owner alone cannot enable it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users granted IAM access to the project and added as recipients for monitoring alerts and notifications. (e.g., ['admin@example.com', 'ops@example.com']) |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources created by this module. Use to enforce organisational tagging policies such as cost centre, environment, or team ownership. (e.g., &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **No** | Run this application as its OWN service account (this account ID, 6-30 characters: lowercase letters, digits and hyphens) instead of the tenant-shared cloudrun-sa-&lt;tenant>. The dedicated account gets only the network, Cloud SQL client and logging roles project-wide, plus access to this application's own secrets, buckets and jobs, so it cannot read other applications' secrets and they cannot read its. Use it for any application that runs instructions influenced by untrusted input, such as an AI agent. Empty keeps the shared account. Switching a running deployment can break an app that relied on the shared account's project-wide grants. |
| `fence_enabled` | `false` | **No** | Fences this application off inside a shared project: its secrets, buckets, service and jobs are tagged, and an IAM deny policy lets only its own service account and fence_administrators reach them, so the tenant-shared account loses its project-wide access to them. Requires dedicated_service_account_id. The deployer needs roles/resourcemanager.tagAdmin and roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Email addresses of people who may still reach this application's fenced resources when fence_enabled is on: whoever deploys it, and break-glass administrators. (e.g., ['admin@example.com']) |

#### Step 1 — Configure

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "docs" } # lowercase keys/values
dedicated_service_account_id = "moodle-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Step 2 — Apply

Expect new IAM bindings and the dedicated account (created on first use), notification channels
and three alert policies, label changes on existing resources, and a **new revision** (the
service account is part of the revision template). About 5–8 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: moodle-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~moodle-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-moodle-data" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Moodle still works under the new identity (secrets, database and NFS reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health.php"   # expect 200
```

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- Read the secret's IAM policy to see the per-secret grant:
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves Moodle back to the shared account.
- The dedicated account and its project roles **are deleted on destroy** (it is app-scoped); the
  tenant-shared account is not.
- `support_users` are real IAM grants on the project, not just email recipients.

#### Revert

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
# keep support_users and resource_labels if you want alerts and labels for later labs
```

Reverting the account creates a new revision running as the shared account; the dedicated
account is removed by the apply.

---


---

### Lab 3 — Application Identity (Group 3)

> **Objective:** change how the application is named and versioned, and trace a version bump through to a new image and revision.

**You will:** set a display name and description · bump `application_version` and watch a new build and revision roll out · confirm which name must never change.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"moodle"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and Secret Manager secrets. Must be lowercase and contain no spaces. (e.g., 'moodle', 'moodle-prod') |
| `display_name` | `"Moodle LMS"` | Yes | Human-readable name for the application. Shown in the platform UI, Cloud Run console, and monitoring dashboards. (e.g., 'Moodle LMS', 'Moodle Production') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. Populates the Cloud Run service description field and platform documentation. (e.g., 'Moodle LMS - Online learning and course management platform') |
| `application_version` | `"4.5.17"` | Yes | Version tag applied to the container image and used for deployment tracking. Increment this value to trigger a new image build and revision. (e.g., '4.5.1', 'latest') |

#### Step 1 — Configure

```hcl
display_name        = "Moodle (lab)"                    # accepted, but has no effect here (see below)
description         = "Moodle LMS - lab deployment"     # becomes the Cloud Run service description
application_version = "<moodle-release>"                # a Moodle release newer than the default 4.5.17
```

**What these do in this module.**

- `application_version` is passed to the image build as the `MOODLE_VERSION` argument; the
  Dockerfile downloads the GitHub archive for tag `v<application_version>`, so the value selects
  the Moodle release, and it also tags the image in Artifact Registry. `latest` is mapped to
  `4.5.17`, because GitHub has no `vlatest` archive. A version with no matching tag fails the Cloud
  Build step.
- `description` is live: the Moodle configuration passes it to the foundation as the application
  description, which becomes the Cloud Run service's description.
- `display_name` is **inert in this module**. The wrapper passes it to the foundation as
  `application_display_name`, but the foundation takes the display name from the application
  configuration, and the Moodle configuration sets none, so the monitoring dashboard is titled
  with the foundation default `Cloud Run Application`. The group 0 `application_display_name` and
  `application_description` (Flask-sample defaults) are not used either.

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build (~5–10 min, it downloads and
unpacks the Moodle archive), then the `moodle-install` job upgrades the database, and then a new
revision starts. Nothing is destroyed. Visitors see a maintenance page for a few minutes. **Take a
backup first** (Lab 7) and **do not move to an older release** than the one already installed: Moodle
cannot be downgraded, and the job refuses it, so the update fails and the site stays on the release
it has. Moves within 4.5 were tested; a 5.x release was not.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Image tag and APP_VERSION follow application_version; the description is on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/moodle:<moodle-release> (or its digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect <moodle-release>
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/description'])"   # expect your description

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# The dashboard title (only when monitoring is configured) — expect "Cloud Run Application", not your display_name
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep -i "Cloud Run Dashboard"

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Sign in again; *Site administration → Notifications* shows the release now running. Your courses and users are still there, because they live in Cloud SQL and uploaded files live on the NFS share (`moodledata`), not in the revision.

#### Explore further

- Only while the site is still on 4.5.17: set `application_version = "latest"` and re-apply. The build still downloads 4.5.17, but the image is tagged `latest`, so the tag no longer tells you what is running. Read the image **digest** from the revision instead (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Re-apply with the *same* version: no new build or revision is created — a rebuild needs a version change.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the form does not warn. Both are embedded in every resource name; a change creates a brand-new service, database, buckets and secrets and orphans or destroys the old ones.
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check rejects names that are too long.

#### Revert

Restore `display_name = "Moodle LMS"` and the default `description`. Leave `application_version` at the release you chose. The default `4.5.17` (and `latest`, which means the same) is refused once the database was upgraded past it.

---


---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Moodle correctly, keep its background work running, remove cold starts,
> and roll out safely with traffic splitting.

**You will:** raise CPU/memory · switch to always-allocated CPU and a warm instance · allow a
second instance · tag and split traffic between revisions · see which runtime fields are live.
**Time:** 30–40 min · **Cost:** yes — `min_instance_count = 1` with always-allocated CPU bills
an instance around the clock (roughly an extra US$40 a month at 1 vCPU) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only (secrets, storage, IAM) without deploying the Moodle application container. Useful for staged rollouts or infrastructure-first workflows. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. Specified in millicores (e.g., '1000m' = 1 vCPU) or whole numbers (e.g., '2'). Moodle requires a minimum of 1 vCPU; 2 vCPUs recommended for production with concurrent students. (e.g., '2000m') |
| `memory_limit` | `"2Gi"` | Yes | Memory limit allocated to each container instance. Specified in Mi or Gi (e.g., '512Mi', '4Gi'). Moodle with PHP 8.3 requires a minimum of 1Gi; 4Gi is recommended for production with active course delivery. (e.g., '4Gi') |
| `cpu_always_allocated` | `false` | Yes | When true, CPU is allocated at all times (cpu_idle=false, instance-based billing). Defaulted to FALSE for cost-first COLD-START (request-based billing, paired with min_instance_count=0): CPU is billed only while serving a request and the service scales to zero when idle. TRADE-OFF: in-container Moodle cron stops, but Moodle officially supports EXTERNAL cron — point Cloud Scheduler at admin/cli/cron.php so it runs while the service scales to zero (no feature loss). Set this true AND min_instance_count>=1 to restore continuous operation. |
| `min_instance_count` | `0` | Yes | Minimum number of Cloud Run container instances to keep running at all times. Set to 0 to enable scale-to-zero (instances shut down when idle, reducing cost). Set to 1 or more to eliminate cold starts. Moodle defaults to 1 to ensure consistent availability for students. (e.g., 0, 1) |
| `max_instance_count` | `3` | Yes | Maximum number of Cloud Run container instances allowed to run concurrently. Acts as a cost ceiling and prevents runaway scaling during peak course activity. Must be greater than or equal to min_instance_count. (e.g., 5, 20) |
| `container_port` | `8080` | Yes | TCP port that the Moodle application listens on inside the container. Cloud Run routes incoming HTTP traffic to this port. Must match the port Apache/PHP-FPM binds to. Defaults to 8080. (e.g., 8080) |
| `execution_environment` | `"gen2"` | Yes | `gen2` is required for NFS and GCS Fuse; `gen1` with either is rejected at plan. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds that Cloud Run allows for a single request to complete before returning a 504 timeout. Increase for long-running Moodle operations such as course imports, report generation, or large file uploads. Valid range: 0–3600. (e.g., 300) |
| `service_annotations` | `{}` | Yes | Custom Kubernetes-style annotations applied to the Cloud Run service resource. Use for advanced Cloud Run configuration not exposed as a first-class Terraform attribute. (e.g., &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. These are in addition to resource_labels and can be used for service-level cost attribution or operational grouping. (e.g., &#123; category = "production", tier = "frontend" }) |
| `enable_image_mirroring` | `false` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits and improve pull reliability in production environments. Disable only if the image is already available in a private registry. |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. Each entry assigns a percentage of traffic to a specific revision or the latest revision. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. Example: [&#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 90 }, &#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "app-00002", percent = 10 }]. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for standard HTTP/1.1 (default for most applications) or 'h2c' for HTTP/2 cleartext when the application supports it. (e.g., 'http1' or 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. The application's database configuration must reference this path when using socket-based connections. Only used when enable_cloudsql_volume is true. (e.g., '/cloudsql') |

#### Step 1 — Configure

```hcl
cpu_limit            = "2000m"   # 2 vCPU: faster page rendering, backups and course restores
memory_limit         = "4Gi"     # the module's production guidance
cpu_always_allocated = true      # full CPU between requests, instance-based billing
min_instance_count   = 1         # no cold starts
max_instance_count   = 2         # a second instance during bursts or rollouts
timeout_seconds      = 600       # long course restores and imports
service_labels       = { tier = "lms" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Expected: `cpu: 2000m` (or `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '2'`,
`cpu-throttling: 'false'` (always-allocated), `timeoutSeconds: 600`, plus your label and
annotation. Then confirm an instance stays warm: wait 20 minutes without traffic and time a request —
it should answer in well under a second instead of paying a cold start.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health.php"
```

#### Explore further

- **Traffic splitting / canary.** List revisions, then send 10 % to the newest and keep 90 % on
  the previous one, with a stable tag for each:

  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" --limit=2
  ```

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Verify with `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"`;
  each tag gets its own URL (`https://canary---...run.app`). Entries that do not sum to 100, or a
  REVISION entry without `revision`, fail the plan.
- **Request-based CPU with a warm instance.** Set `cpu_always_allocated = false` but keep
  `min_instance_count = 1`: the instance stays alive, but CPU is throttled between requests.
  Moodle's scheduled tasks do not need `cpu_always_allocated`: Cloud Scheduler calls
  `admin/cron.php` every minute, and each call is a request that gets full CPU. The image also has
  its own hourly `cron` entry, but that one is started without the database settings, so do not
  rely on it (from the code; not tested).
- Try `min_instance_count = 3` with `max_instance_count = 2` to see the plan-time validation.

#### Watch out for

- `memory_limit` must stay at or above 512Mi (gen2 Cloud Run's floor); the module's own guidance is
  at least 1Gi and 4Gi for production; the default is 2Gi.
- `container_port` (default 8080) is live: Cloud Run passes it to the container as `PORT`, and
  the start script rewrites Apache's listen port to `PORT`, so the two stay in step.
- `execution_environment = "gen1"` is refused at plan time while NFS is on.
- `min_instance_count = 1` is what makes the uptime check in Lab 14 possible; returning to 0
  removes the uptime check.
- Keep `enable_redis = true` when `max_instance_count` is above 1: Redis is where Moodle keeps
  sessions, so a user stays signed in whichever instance answers. `moodledata` is on the shared
  NFS share, so every instance sees the same files.

#### Revert

```hcl
cpu_limit            = "1000m"
memory_limit         = "2Gi"
cpu_always_allocated = false
min_instance_count   = 0
max_instance_count   = 3
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Reverting creates one more revision and stops the always-on billing.

---


---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Moodle's `run.app` URL and require a Google
> sign-in before anyone sees Moodle.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the
Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | `all`, `internal`, `internal-and-cloud-load-balancing`. Forced to the last when Cloud Armor/CDN is on (Lab 17). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | `PRIVATE_RANGES_ONLY` or `ALL_TRAFFIC` through the VPC (and its Cloud NAT). |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access the Moodle application. Uses Cloud Run's native IAP integration — no load balancer required. When enabled, configure iap_authorized_users and iap_authorized_groups to grant access. Recommended for internal institutional deployments. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access to the application through IAP. Only applies when enable_iap is true. Use the format 'user:email@example.com' or 'serviceAccount:sa@project.iam.gserviceaccount.com'. Users must have a Google account. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access to the application through IAP. Only applies when enable_iap is true. Use the format 'group:name@example.com'. Preferred over individual users for institution-level access management. At least one of iap_authorized_users or iap_authorized_groups must be specified when IAP is enabled. (e.g., ['group:staff@university.edu']) |

#### Step 1 — Configure

Start with ingress (no external setup):

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Step 2 — Apply

In-place update, about 2 minutes. No new database or storage changes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/health.php" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/health.php` returns 200.

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health.php"`
  now returns **403**, while a browser signed in as an authorised user reaches Moodle.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Moodle reachable by
  nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Moodle's outbound calls (for example SMTP) through
  Cloud NAT. Check the service still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; Moodle's own 404 =
  wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a Google sign-in in front of Moodle; Moodle's own login still applies behind it.
- The Cloud Scheduler cron job calls the `run.app` URL with no identity token. With `internal`
  ingress or IAP on, those calls are rejected and Moodle's scheduled tasks stop. This follows from
  the code and was not tested.

#### Revert

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

Disabling IAP restores the public invoker binding.

---


---

### Lab 6 — Environment Variables & Secrets (Group 6)

> **Objective:** deliver configuration and credentials to the container the right way, and see the module protect a credential you put in the wrong place.

**You will:** add plain environment variables · reference an existing Secret Manager secret · watch a credential-named plain variable get converted into a secret · add a custom service annotation and service labels.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** create one secret (Step 1).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision at runtime. Use for non-sensitive Moodle configuration such as feature flags, log levels, or PHP settings. For sensitive values use secret_environment_variables instead. (e.g., &#123; PHP_MEMORY_LIMIT = "256M", LOG_LEVEL = "info" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables into the Cloud Run revision. Map of environment variable name to Secret Manager secret name. The secret value is resolved at runtime; the plaintext is never stored in Terraform state. (e.g., &#123; API_KEY = "my-api-key-secret", DB_PASSWORD = "moodle-db-password" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created or updated before proceeding with dependent operations. Allows Secret Manager global replication to complete before the application attempts to read the secret value. Increase if deployments fail with secret not found errors. Valid range: 0–300. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Configures a Pub/Sub notification to alert when rotation is due. Specified as a duration in seconds with an 's' suffix. Set to null to disable rotation notifications. (e.g., '2592000s' for 30 days, '7776000s' for 90 days) |

#### Step 1 — Configure

Create the secret the service will reference (a user-managed replica in your region, which satisfies location-restricting org policies):

```bash
printf 'lab-demo-value' | gcloud secrets create lab-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Then set:

```hcl
environment_variables = {
  LOG_LEVEL    = "info"                 # plain configuration
  LAB_PASSWORD = "not-a-real-secret"    # credential-named: will be moved into Secret Manager
}
secret_environment_variables = { API_KEY = "lab-api-key" }               # existing secret by NAME
service_annotations          = { "lab.example.com/owner" = "platform-team" }  # NOT run.googleapis.com/*
service_labels               = { tier = "frontend" }
secret_propagation_delay     = 45
```

#### Step 2 — Apply

**Update**. Creates one new secret for `LAB_PASSWORD`, IAM grants on both secrets, and a new revision (~3 min).

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Plain vs secret-backed variables on the live revision
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A4 -E "LOG_LEVEL|LAB_PASSWORD|API_KEY"
# expect LOG_LEVEL with a plain value; LAB_PASSWORD and API_KEY with valueFrom.secretKeyRef

# The secret the module created for LAB_PASSWORD
gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())"

# The service account was granted access to your secret
gcloud secrets get-iam-policy lab-api-key --project="$PROJECT" --format="table(bindings.role,bindings.members)"

# Annotation and labels
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(metadata.annotations,metadata.labels)" | grep -E "lab.example.com|tier"
```

`LAB_PASSWORD`'s value no longer appears anywhere in the service description — only a secret reference does — yet the container still sees `LAB_PASSWORD=not-a-real-secret`.

#### Explore further

- Reference a secret that does not exist (`{ MISSING = "no-such-secret" }`) and read the failure — referenced secrets must exist before deployment.
- Change `secret_rotation_period` to `"604800s"` (7 days) and check `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Try `"604800"` without the `s` to see the plan-time format check.
- Name a variable `SMTP_PASSWORD_SECRET_NAME`: names like `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` and `*_PUBLIC_KEY` are deliberately left as plain text.

#### Watch out for

- A `run.googleapis.com/…` key in `service_annotations` fails the apply — those are system annotations.
- Secret values are read at **instance start**; adding a new secret version does not reach running instances until a new instance starts.
- `secret_rotation_period` only schedules a notification. Without `enable_auto_password_rotation` (Lab 12) nothing is rotated.
- An environment variable only changes Moodle if Moodle's `config.php` reads it, and that file
  reads only the database, `MOODLE_DATA_DIR`, `MOODLE_REDIS_*`, `MOODLE_THEME_DIR`,
  `MOODLE_PLUGIN_DIR`, `MOODLE_CRON_PASSWORD`, `ENABLE_REVERSE_PROXY`, the platform's `RAD_REDIS_*`
  and the service-URL variables. The `MOODLE_SMTP_*`, `MOODLE_SITE_*`, `MOODLE_ADMIN_*` and
  `LANGUAGE` variables on the service do not change a running site, so outgoing mail is configured in Moodle's own admin pages
  (*Site administration → Server → Email*), not here.

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** schedule database backups, take one on demand, and restore a dump into the database.

**You will:** change the backup schedule and retention · run an on-demand backup and find the file · learn which file a restore actually reads.
**Time:** 20–30 min · **Cost:** low (bucket storage) · **Prerequisites / external setup:** none. A restore needs a dump of your own staged as `gs://gcs-$SERVICE-backups/backup.sql`; Moodle ships no sample dump.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression defining when the automated database and NFS backup job runs. Uses standard Unix cron format in UTC. Leave empty to disable scheduled backups. (e.g., '0 2 * * *' for daily at 02:00 UTC, '0 */6 * * *' for every 6 hours) |
| `backup_retention_days` | `7` | Yes | Days the backup job keeps its archives in `gcs-$SERVICE-backups`: after a new backup is complete it removes older ones and keeps the newest three. Not a bucket lifecycle rule. |
| `enable_backup_import` | `false` | **No** | Runs `$SERVICE-backup-import` during the apply to restore `backup_file`. With `database_type = "NONE"` it runs `$SERVICE-files-import` instead, which restores the files of a site that has a folder on the shared disk or a bucket of its own, and is rejected at plan when the site has neither. |
| `backup_source` | `"gcs"` | **No** | Source system from which the backup file is retrieved for import. Use 'gcs' to import from a Cloud Storage path, or 'gdrive' to import from a Google Drive file ID. GCS is recommended for production due to better security and performance. Only used when enable_backup_import is true. |
| `backup_format` | `"sql"` | Yes | Format of the backup file to be imported. For GCS sources, all formats are supported. For Google Drive sources, use 'sql', 'tar', or 'zip'. Only used when enable_backup_import is true. (e.g., 'sql', 'gz', 'tar') |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

**Restoring (read from the code, not run on this module).** A backup goes only into an **empty** database; on a site that has data the import stops and changes nothing. So make a second deployment with another `application_name` and `deploy_application = false`, and copy the backup file into its backups bucket. Then update that deployment with `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (the file name only) and `backup_format = "auto"`. Check the result, then set `enable_backup_import = false`.

#### Step 2 — Apply

**Update**. Updates the Cloud Scheduler job and the backup job's retention setting (~2 min). A later restore update runs the import job; the apply fails loudly if the import exits non-zero.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Expect the new schedule, a single lifecycle rule that only clears `unfinished-backups/` after 2 days
(the 21 days are applied by the backup job: from its next run it removes archives in `backups/`
older than that and keeps the newest three) and a new dump file in the backups bucket. The dump
holds Moodle's database (courses, users, grades, file *metadata*); the files themselves are in
`moodledata` on the NFS share and are not in it, so a database restored without its matching
`moodledata` shows missing files.

#### Explore further

- Trigger the scheduled path instead of the job: `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- Restore one of your own exports: copy it to `gs://gcs-$SERVICE-backups/backup.sql` (the only name this form can reach) and enable the import.

#### Watch out for

- An import never replaces the data of a running site: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Set `enable_backup_import = false` and update again.
- The import reads `backup.sql` and nothing else; a missing file fails the import job, and the apply with it. Filling in `backup_uri` changes nothing.
- An import that fails with `password authentication failed` usually means the database password and secret have diverged (see Lab 12, `database_password_length`); re-run `$SERVICE-db-create`.

#### Revert

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

If you ran a restore, set `enable_backup_import = false` in the same revert.

---


---

### Lab 8 — CI/CD & GitHub Integration (Group 8)

> **Objective:** switch Binary Authorization on for the service, see what it does and does not do, and understand (or run) the GitHub-driven build and Cloud Deploy promotion pipeline.

**You will:** enable Binary Authorization and read the setting back from the service and its siblings · see a plan-time guard on the Cloud Deploy toggles · *(external)* connect a GitHub repository and build on push · *(external)* promote a release through dev → staging → prod.
**Time:** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Cost:** none (Cloud Deploy stages add services) · **Prerequisites / external setup:** **[External setup required]** for CI/CD only — a GitHub repository you control and either a Personal Access Token (scopes `repo`, `admin:repo_hook`) or a Cloud Build GitHub App installation ID. Binary Authorization needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Creates a Cloud Build v2 GitHub connection and a push trigger. Needs `github_repository_url` (plan-time check) and a token or an existing stored token. |
| `github_repository_url` | `""` | Yes | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | GitHub Personal Access Token (PAT) used to authenticate Cloud Build to the GitHub repository. Required when enable_cicd_trigger is true. To generate: GitHub Settings → Developer settings → Personal access tokens → Generate new token (classic). Required scopes: repo, admin:repo_hook, workflow, read:user, user:email, read:org. Mutually exclusive with github_app_installation_id. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App, used as an alternative to a Personal Access Token for authenticating to GitHub. To locate: GitHub Settings → Applications → Configure Google Cloud Build → copy the ID from the URL (e.g., .../installations/12345678). Mutually exclusive with github_token. Preferred for organisation-level repositories. |
| `cicd_trigger_config` | see `variables.tf` | Yes | `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `description`, `substitutions`. |
| `enable_cloud_deploy` | `false` | **No** | Switches the CI/CD pipeline from direct Cloud Build deployments to a managed Google Cloud Deploy pipeline with defined promotion stages. Enables controlled progressive delivery with optional approvals between stages. When enabled, Cloud Build creates a Cloud Deploy release deploying to dev automatically; promote to staging and prod via the Cloud Console or 'gcloud deploy releases promote'. Requires enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of promotion stages for the Cloud Deploy delivery pipeline. Each stage creates a Cloud Deploy target and associated Cloud Run service. Stage names become Skaffold profile names and must be unique. Set require_approval = true to enforce manual sign-off before promotion. Only used when enable_cloud_deploy is true. Default pipeline: dev → staging → prod (prod requires approval). Example: [&#123; name = "dev", require_approval = false, auto_promote = true }, &#123; name = "prod", require_approval = true }]. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image and lets Cloud Run check images against the project's Binary Authorization policy. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the policy requires attestations. The policy belongs to the whole project and is set in Services_GCP (binauthz_evaluation_mode). |

#### Step 1 — Configure

Binary Authorization (no external setup):

```hcl
enable_binary_authorization = true
```

CI/CD (external — only if you have a repository and credentials):

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$", ignored_files = ["**.md"] }
```

#### Step 2 — Apply

**Update**. `enable_binary_authorization` is not update-safe: the service is updated with a Binary Authorization policy reference and the image is signed (~5 min). CI/CD adds the connection, repository link and trigger (~3 min).

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Binary Authorization is set on the service (and on any additional_services sibling)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i "binary-authorization"
# expect run.googleapis.com/binary-authorization: default

# The project policy and its evaluation mode
gcloud container binauthz policy export --project="$PROJECT"
gcloud container binauthz attestors list --project="$PROJECT"
```

If you configured CI/CD:

```bash
gcloud builds triggers list --project="$PROJECT" --region="$REGION" --format="table(name,disabled)"
# push a commit to the matching branch, then:
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=5 --format="table(id,status,createTime)"
```

Expect a trigger whose name contains your tenant and application name, and a new build (and revision) for each push to the branch.

#### Explore further

- **Guard rails.** Submit `cicd_enable_cloud_deploy = true` alone, then `enable_cloud_deploy = true` without `enable_cicd_trigger`: both fail at plan with an explicit message.
- **Cloud Deploy** *(external)*: with the trigger working, set `enable_cloud_deploy = true` and `cicd_enable_cloud_deploy = true`. Inspect `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` and the stage services `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. Promotion into `prod` waits for approval (`require_approval = true`).

#### Watch out for

- **This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations; that is set in `Services_GCP` (`binauthz_evaluation_mode`) and counts for the whole project, rollbacks included.
- Cloud Deploy is a **second code path**: each stage has its own service, database and jobs. A Cloud Deploy prebuilt deployment mirrors its image like the direct path.
- The GitHub token is needed only for the first connection; it is then kept in Secret Manager.

#### Revert

Set `enable_binary_authorization = false` (and `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` if you set them). The service drops its policy reference; the trigger and pipeline are removed. The attestor and the signing key belong to the whole project and are not removed.

---

### Lab 9 — Custom Initialisation & SQL (Group 9)

> **Objective:** run your own ordered SQL scripts against the app database as part of a deployment.

**You will:** stage two interdependent scripts in a bucket · run them through the module's job · prove they ran in lexicographic order with the app user's privileges.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket holding your `.sql` files — this lab uses the module's own `gcs-$SERVICE-data` bucket.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs job `$SERVICE-custom-sql`, executing every `.sql` under the path in lexicographic order. Requires a bucket, a path and a database (plan-time checks). |
| `custom_sql_scripts_bucket` | `""` | Yes | Name of the GCS bucket containing the SQL scripts to execute against the database (without the gs:// prefix). The Cloud Run service account must have read access to this bucket. Required when enable_custom_sql_scripts is true. (e.g., 'my-sql-scripts-bucket') |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket from which SQL scripts are synchronised and executed. All .sql files found under this prefix are run in lexicographic order. Name scripts with numeric prefixes to control execution order (e.g., '001_schema.sql', '002_data.sql'). Required when enable_custom_sql_scripts is true. (e.g., 'scripts/init/', 'migrations/v2/') |
| `custom_sql_scripts_use_root` | `false` | Yes | `true` runs as the instance's root user instead of the app user. |
| `nfs_instance_name` | `""` | **No** | Target a specific NFS VM instead of auto-discovery. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for an inline NFS VM (standalone mode only). Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**`nfs_instance_name` and `nfs_instance_base_name`** are also in this group. They choose the NFS
server: `nfs_instance_name` targets an existing NFS VM by name instead of auto-discovery, and
`nfs_instance_base_name` names the inline VM created only when no `Services_GCP` NFS server exists.
On a `Services_GCP` foundation leave both at their defaults; this lab does not change them. The NFS
VM also hosts Moodle's Redis, so pointing at a different VM moves Redis too.

#### Step 1 — Configure

Stage two scripts where the second depends on the first, so the wrong order would fail loudly:

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-data/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-data"     # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sqlscripts"
custom_sql_scripts_use_root = false                    # prove the app user has enough privilege
```

#### Step 2 — Apply

**Update**. Creates and runs the job (~2–3 min).

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Expect `Found 2 SQL script(s)`, then `01-create.sql` → `CREATE TABLE` before `02-insert.sql` → `INSERT 0 1`, and no `relation does not exist`.

#### Explore further

- Add `03-grant.sql` with `CREATE EXTENSION IF NOT EXISTS pg_trgm;` and re-run with `use_root = false`, then `true`, to see which statements need the root user.
- Set `enable_custom_sql_scripts = true` with an empty path and read the plan-time error (an empty prefix would silently run nothing).

#### Watch out for

- Every `.sql` under the prefix runs, on every apply where the job executes — write idempotent scripts (`IF NOT EXISTS`).
- `use_root = true` runs arbitrary SQL with instance-wide privileges on a **shared** instance.

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket/path; apply. Delete the staged files: `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. The `lab_order` table stays in the database.

---


---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Moodle behind a global HTTPS load balancer with a web application firewall,
> optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Moodle on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
on CDN.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor Web Application Firewall (WAF) security policy fronted by a Global HTTPS Load Balancer. Provides protection against OWASP Top 10 threats, DDoS mitigation, and IP allowlist/denylist controls. When enabled, configure application_domains with your custom domain names. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted to bypass certain network restrictions for administrative access. Use to allowlist office or VPN IP ranges for direct access to the Cloud Run service or Cloud SQL. (e.g., ['203.0.113.0/24', '198.51.100.0/24']) |
| `application_domains` | `[]` | Yes | List of custom domain names to associate with the Cloud Armor Load Balancer. The module provisions Google-managed SSL certificates for each domain. DNS must be configured to point to the load balancer IP before certificates can be provisioned. Only used when enable_cloud_armor is true. (e.g., ['app.example.com', 'www.example.com']) |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer to cache static assets and API responses at Google's edge locations. Reduces latency for end users and offloads traffic from the Cloud Run service. Only used when enable_cloud_armor is true. |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry for this deployment. Acts as a safety net — images beyond this count are eligible for deletion by other cleanup policies but are not deleted independently. Only applies to the inline-created repository and is scoped to this deployment's images by package name. Set to 0 to disable the retention guard. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images (dangling layers and intermediate build artefacts) from the inline-created Artifact Registry repository. Only affects images scoped to this deployment's application name — other images in the same repository are not touched. (e.g., true)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion from the inline-created Artifact Registry repository. Images within the max_images_to_retain count are always kept regardless of age. Only affects images scoped to this deployment's application name — other images in the same repository are not touched. Set to 0 to disable age-based deletion. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

#### Step 1 — Configure

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

#### Step 2 — Apply

Expect about 15–17 new resources (security policy, NEG, backend service, URL map, global IP,
certificate, HTTPS proxy, forwarding rules) and an ingress change on the service. The apply takes
5–10 minutes; the managed certificate then needs to become `ACTIVE`, which can take another
15–60 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Moodle through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health.php"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health.php?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health.php?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health.php"                            # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**. `/health.php` is used because it is a static file that does not depend on Moodle's `wwwroot`.

#### Explore further

- **Custom domain:** create an `A` record for `learn.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["learn.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/health.php" | grep -i location`.
- Check CDN behaviour on repeated requests for one of Moodle's static files (for example a theme
  image under `/theme/`) with `curl -sI "https://$LB_HOST/<static-path>" | grep -i -E "age|cache"`.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- **Moodle redirects to its own `wwwroot`.** `wwwroot` is `APP_URL` when that is set, otherwise
  `CLOUDRUN_SERVICE_URL` (the `run.app` URL), and Moodle redirects page requests for any other
  host to it — so after this lab every Moodle page on the load-balancer host redirects to the
  now-closed `run.app` URL (`/health.php` is a static file and is unaffected). In the same update
  set `environment_variables = { APP_URL = "https://<lb-host>" }`; the start script keeps only
  the host and forces `https://`. With a custom domain in `application_domains` the module also
  sets `ENABLE_REVERSE_PROXY = TRUE`, which turns on Moodle's `reverseproxy` setting — and Moodle
  core refuses requests whose host equals `wwwroot` while that is on (*"Reverse proxy enabled so
  the server cannot be accessed directly"*), which is exactly the case once `APP_URL` is your
  domain. If you see that message, also set `ENABLE_REVERSE_PROXY = "FALSE"` in
  `environment_variables` and check the revision to see which value won the merge. This all
  follows from the code and was not tested.
- The Cloud Scheduler cron job targets the `run.app` URL, which this lab closes, so its calls are
  rejected while Cloud Armor is on and Moodle's scheduled tasks stop.
- The uptime check (Lab 14) moves to the load-balancer hostname when Cloud Armor is on.
- Do not combine CDN with IAP (Lab 5).

#### Revert

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Reverting deletes the load balancer, policy, certificate and IP and sets ingress back to your
`ingress_settings` value (`all`). Remove any DNS record you created.

---


---

### Lab 11 — Cloud Storage & NFS (Group 11)

> **Objective:** add buckets and a GCS Fuse mount, and prove that Moodle's uploaded files
> (`moodledata`) are durable.

**You will:** add a bucket and a GCS Fuse mount · do a write-restart-read on an uploaded course file.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised in the group test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Master switch for `storage_buckets`. |
| `storage_buckets` | see `variables.tf` | **No** | List of GCS buckets to provision for the application. Each entry defines a bucket with a name suffix (appended to the project and app name), storage class, versioning, lifecycle rules, and access controls. Only used when create_cloud_storage is true. Example: [&#123; name_suffix = "courses", location = "US", storage_class = "STANDARD", force_destroy = true, versioning_enabled = false, public_access_prevention = "enforced" }]. |
| `enable_nfs` | `true` | **No** | Provisions a shared network folder (NFS) and mounts it into the Cloud Run service as a shared persistent volume. Use for Moodle moodledata storage including uploaded course files, user submissions, and plugin data. When enabled, configure the container mount path using nfs_mount_path. Requires gen2 execution environment. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Moodle will read and write shared moodledata files to this path. Only used when enable_nfs is true. (e.g., '/mnt/nfs', '/mnt', '/data') |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes inside the container using GCS Fuse. Each entry specifies the bucket name, container mount path, and optional mount options. Requires gen2 execution environment. Example: [&#123; name = "courses", bucket_name = "my-moodle-courses", mount_path = "/var/moodledata", readonly = false }]. |
| `manage_storage_kms_iam` | `false` | **No** | Creates the project CMEK key ring/`storage-key` if absent and grants the service account encrypt/decrypt on it. |
| `enable_artifact_registry_cmek` | `false` | **No** | Creates an Artifact Registry KMS key and grants the registry service identity. **[External]** in the sense that it changes project KMS state. |

**Where Moodle keeps its data.** Courses, users, grades and settings are in PostgreSQL. Uploaded
files, caches and sessions-on-disk go to Moodle's `dataroot` (`moodledata`), which `config.php`
reads from `MOODLE_DATA_DIR`; the wrapper sets that to `nfs_mount_path` (default `/mnt/nfs`), so
`dataroot` follows the NFS mount wherever you put it. The `gcs-$SERVICE-moodle-data` bucket the
Moodle configuration creates is **not** used by Moodle: nothing mounts it. It is a spare bucket,
used below as a mount. `config.php` also honours `MOODLE_THEME_DIR` and `MOODLE_PLUGIN_DIR`
(set through `environment_variables`) to load themes or plugins from a mounted bucket.

`nfs_mount_path` and `enable_nfs` are in this group too. The `nfs-init` job creates `filedir`,
`temp`, `cache` and `localcache` under `nfs_mount_path` on the share and gives them to the web
server's user.

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "moodle-data" },                            # restate the Moodle configuration's bucket
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "moodle-data"
  { name = "moodle-data", bucket_name = "", mount_path = "/mnt/gcs-storage", readonly = false },
]
```

#### Step 2 — Apply

Rolls a new revision with the extra volume; no bucket is created or destroyed. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# expect gcs-$SERVICE-data, gcs-$SERVICE-moodle-data and gcs-$SERVICE-backups
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-moodle-data at /mnt/gcs-storage, the NFS volume at /mnt/nfs, and /cloudsql
```

**Write-restart-read on an uploaded file.** Signed in as the administrator, open a course (create
one if needed), add a **File** resource with a small image or PDF, and save. Then force a new
revision and read it back:

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Reload the course and open the file: it must still download. The file lives under `moodledata`
on NFS (`/mnt/nfs/filedir/…`), not in the container, so it should survive revisions and
scale-to-zero. (The next **Update** removes the `LAB_RESTART` variable again; that is
harmless.)

#### Explore further

- Copy a file into the storage bucket (`gcloud storage cp <file> "gs://gcs-$SERVICE-moodle-data/"`) and
  confirm a new revision sees it under `/mnt/gcs-storage` (Moodle itself will not).
- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Watch out for

- Leaving `moodle-data` out of `storage_buckets` does not delete it — the Moodle configuration owns it.
- Removing an entry from `storage_buckets` (including the default `data`) deletes that bucket and
  its contents (`force_destroy` defaults to true).
- Do not turn `enable_nfs` off: the plan refuses it (*"Moodle keeps its uploaded files in
  nfs_mount_path, and nothing is mounted there"*). Changing `nfs_mount_path` only moves where the
  same share directory is mounted, and `dataroot` follows it, so Moodle keeps its files; there is
  no reason to change it.
- Do not point `MOODLE_DATA_DIR` at a GCS Fuse mount: Moodle relies on file locking in
  `moodledata`, which object storage does not provide.

#### Revert

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

This removes the extra mount; the `moodle-data` bucket stays.

---


---

### Lab 12 — Database Backend (Group 12)

> **Objective:** see which database settings are live, how Moodle gets its public URL (`wwwroot`), and rotate the database password automatically without breaking the app.

**You will:** confirm which variables really name the database · read Moodle's connection target and `wwwroot` source · enable automatic password rotation and run it end to end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine to provision. Use 'POSTGRES' or 'MYSQL' to deploy the latest supported version, a specific version such as 'POSTGRES_15' or 'MYSQL_8_0' for version-pinned deployments, or 'NONE' to skip database provisioning entirely. |
| `db_name` | `"moodle"` | Yes | Name of the database to create within the Cloud SQL PostgreSQL instance. Injected into the Moodle application as the database name configuration. (e.g., 'moodle', 'moodle_prod') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"moodle"` | Yes | Username of the database user created for the Moodle application. Injected into the application as the database user configuration. (e.g., 'moodle', 'moodle_svc') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | **No** | Length of the generated password (16–64). Changing it on a running deployment breaks database login — see *Watch out for*. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job using Cloud Run and Eventarc. When enabled, the database password is rotated on the schedule defined by secret_rotation_period, and the new value is propagated to the application via Secret Manager. Requires secret_rotation_period to be set. |
| `rotation_propagation_delay_sec` | `90` | Yes | Number of seconds to wait after a database password rotation event before restarting the Cloud Run service to pick up the new secret value. Allows Secret Manager replication to complete before the application reconnects. (e.g., 90) |

**What each setting really does in this module.**

- `db_name` and `db_user` do not name anything: the database and user are named after the service
  (`$SERVICE`, hyphens as underscores), and the foundation injects those names as `DB_NAME` and
  `DB_USER`, which Moodle's `config.php` reads. The two variables reach the Moodle configuration
  and stop there.
- Moodle connects through the Cloud SQL **socket**: the wrapper forces
  `enable_cloudsql_volume = true`, the foundation sets `DB_HOST` to the socket directory, and
  `config.php` treats a `DB_HOST` starting with `/` as a socket.
- `database_type` is **inert**: the foundation takes the engine from the Moodle configuration
  (`POSTGRES_15`), not from this field, and `config.php` hardcodes `dbtype = 'pgsql'` anyway.
- The `pg_trgm` extension is created twice over — by the `db-init` script and by the foundation's
  extension job, which the Moodle configuration turns on with `postgres_extensions = ["pg_trgm"]`.
  *Verified on Wikijs_CloudRun (2026-11-18 representative run)*, which uses the same foundation
  extension path.
- `service_url_env_var_name` is a group 0 variable (not on the form) and defaults to empty here,
  so no `APP_URL` is injected and Moodle's `wwwroot` comes from `CLOUDRUN_SERVICE_URL`. To give
  Moodle a different public URL, set `APP_URL` in `environment_variables` (Lab 10's
  load-balancer case); `config.php` prefers it.
- The `db_*_env_var_name` aliases are not on this form.

#### Step 1 — Configure

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Step 2 — Apply

**Update**. Adds the rotation job, dispatcher service, Eventarc trigger and a dedicated rotator service account (~4 min).

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_NAME|DB_USER|DB_HOST|CLOUDRUN_SERVICE_URL"
```

Expect `DB_NAME` and `DB_USER` equal to the service name (not `moodle`), `DB_HOST` the
`/cloudsql/<project>:<region>:<instance>` socket directory Moodle connects through, and
`CLOUDRUN_SERVICE_URL` the URL Moodle uses as `wwwroot`.

Now rotate the password end to end:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health.php"
```

Expect `=== Rotation complete. New=… Old=… ===` and a new `ENABLED` version with the previous one
`DISABLED` (kept for rollback). Instances read the password at start-up, so to prove a *fresh*
instance uses the new password, force one (apply an **Update** with a harmless change, e.g.
`environment_variables = { ROTATION_CHECK = "1" }`), then sign in to Moodle and open a course —
that reads the database. `/health.php` does not touch the database, so its 200 proves nothing
here.

Rotation also runs on its own schedule: `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Explore further

- Set `db_name = "labdb"` and apply: no `labdb` database appears (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`) and `DB_NAME` is unchanged.
- Read the start-up log for `APP_URL not set or has no hostname, skipping APP_URL configuration`:
  that line from the start script confirms Moodle is using `CLOUDRUN_SERVICE_URL` as `wwwroot`.

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** It writes a new password to Secret Manager and destroys the old version while the database still holds the old password. Recover by re-running the idempotent database job: `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Use `enable_auto_password_rotation` to change passwords.
- Changing `database_type` changes nothing (see above), but a value the form validation rejects still fails the plan; leave it at the default.
- When diagnosing a login failure, a `pg_hba.conf … no encryption` line under `password authentication failed` is psql's non-SSL retry, not a TLS fault — fix the credential.

#### Revert

Set `enable_auto_password_rotation = false`, and `db_name = "moodle"`, then apply. The rotation job, dispatcher, trigger and rotator account are removed; the database keeps the most recent password, which matches the latest secret version.

---


---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring jobs around Moodle without losing the
> module's two default jobs, `db-init` and `nfs-init`.

**You will:** chain your own job after the built-in jobs · add a nightly job that
reports `moodledata` size · run the scheduled job on demand · find the module's own cron
scheduler job.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during or after deployment to initialise the application. Common uses include Moodle database installation, plugin setup, and initial configuration. Each job runs sequentially in the order listed unless depends_on_jobs is specified. Set execute_on_apply = true to run the job on every Terraform apply. Example: [&#123; name = "moodle-install", image = "moodle:4.5.1", command = ["/install.sh"], execute_on_apply = true }]. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs triggered by Cloud Scheduler. Each entry defines the job container, schedule in cron format, resource limits, and optional NFS or GCS volume mounts. Set paused = true to disable a job without removing it. Moodle requires a cron job for course notifications, grade calculations, and scheduled tasks. Example: [&#123; name = "moodle-cron", schedule = "*/5 * * * *", image = "moodle:4.5.1", command = ["php", "/var/www/html/admin/cli/cron.php"] }]. |

#### Step 1 — Configure

```hcl
initialization_jobs = [
  # moodle-install needs no entry: the module's own jobs always run, listed here or not
  { # your job, chained after db-init
    name = "lab-marker", description = "Write a marker to the NFS share"
    image = "alpine:3.19", mount_nfs = true, depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["date -u > /mnt/nfs/lab-marker.txt && echo 'lab init job ran' && cat /mnt/nfs/lab-marker.txt"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "storage-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /mnt/nfs && ls /mnt/nfs"]
  mount_nfs = true, cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Step 2 — Apply

Creates `$SERVICE-lab-marker`, `$SERVICE-storage-size` and the scheduler trigger, and runs the
init chain in order. About 5 minutes. A job with `mount_nfs = true` mounts the share at the
module's `nfs_mount_path`, `/mnt/nfs` — Moodle's `dataroot`.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-storage-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-storage-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-storage-size\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # the moodledata size

# The module's own Moodle cron call (not a cron_jobs entry)
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --filter="name~moodle-cron" \
  --format="value(name,schedule,state,httpTarget.httpMethod)"   # * * * * *, ENABLED, POST
```

Expected: each init job succeeded in chain order (`lab-marker` completes after `db-init`), the
scheduler is `ENABLED` with your cron, and the manual run logs the `moodledata` size (directories
such as `filedir` and `cache`).

**The module's own cron job.** Besides `cron_jobs`, the wrapper always creates a Cloud Scheduler
job named `…-moodle-cron` that sends `POST <service URL>/admin/cron.php` every minute, with the cron
password in the request body; no variable turns it off or changes its schedule. This is what runs
Moodle's scheduled tasks. The image's `config.php` allows web cron and sets its password from the
`…-cron-password` secret, so there is nothing to set in Moodle.

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- Add `secret_env_vars` to a job to give it a secret (env name to secret name).

#### Watch out for

- The module's own `db-init`, `nfs-init` and `moodle-install` always run, whether you list them or
  not. A job of yours with the same name **replaces** the built-in one, so change those entries
  with care. A job of yours without `depends_on_jobs` runs after `db-init` and `nfs-init`; name
  `moodle-install` there if it needs an installed Moodle.
- `script_path` is relative to the module directory, as shown.
- Init jobs bypass the image's entrypoint and start script, so a job run on the Moodle image
  gets the platform's `DB_*` variables but no resolved `MOODLE_REDIS_HOST` and no `/root/env.sh`.
- Do not use the example in the `initialization_jobs` description (`moodle-install` on an image
  `moodle:4.5.1` running `/install.sh`): it would replace the module's own `moodle-install` job.
- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

The module's own `db-init` and `nfs-init` definitions come back; your jobs and the trigger are deleted.
The marker file stays at the top of `moodledata`; it is a few bytes and Moodle ignores it.

---


---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** tune Moodle's probes to its boot time, get an uptime check that pages you, and add
> your own metric alert.

**You will:** inspect and adjust the live probes · create an uptime check on `/health.php` ·
add a request-volume alert.
**Time:** 20 min · **Cost:** small (uptime check; an always-on instance is required — see
below) · **Prerequisites:** `min_instance_count >= 1` (Lab 4) for the uptime check, and
`support_users` (Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe, which determines when the Moodle container is ready to receive traffic after starting. Cloud Run will not route requests to the instance until this probe succeeds. Uses the '/health.php' endpoint which reflects PHP and database readiness. A high failure_threshold is recommended as Moodle performs database schema checks on first boot. Example: &#123; enabled = true, type = "HTTP", path = "/health.php", initial_delay_seconds = 0, timeout_seconds = 10, period_seconds = 30, failure_threshold = 20 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe, which periodically checks whether the running Moodle container is healthy. If the probe fails failure_threshold consecutive times, Cloud Run restarts the container. Uses the '/health.php' endpoint which reflects live application and database status. Example: &#123; enabled = true, type = "HTTP", path = "/health.php", initial_delay_seconds = 120, timeout_seconds = 10, period_seconds = 60, failure_threshold = 3 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check that periodically sends HTTP requests to the Moodle application from multiple global locations. Triggers an alert if the endpoint becomes unreachable. The check_interval and timeout values must be specified in seconds with an 's' suffix. Example: &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

**Which probe settings are live.** `startup_probe` and `liveness_probe` reach the service, both
HTTP on `/health.php` (startup immediately, every 30 s, 20 failures allowed — about ten minutes;
liveness after 120 s, every 60 s, three failures). `startup_probe_config` and
`health_check_config` are not on the form. **`/health.php` is a static PHP file that always
returns `200 OK`**: it proves Apache and PHP are serving, not that Moodle or the database work,
whatever the probe descriptions say. That makes it a safe probe (Moodle's own pages redirect to
`wwwroot` on any other host), but a weak uptime check.

The uptime check's default path is `/`, and the uptime check accepts only 2xx, while Moodle
redirects when it is asked under another host name than its `wwwroot`. Use `/health.php` as below,
or a Moodle page such as `/login/index.php` after a `curl` against the uptime check's host has
shown it returns 200 there.

#### Step 1 — Configure

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/health.php", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "moodle-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/health.php"
  initial_delay_seconds = 60, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3
}
```

#### Step 2 — Apply

Creates the uptime check, its failure alert (when `support_users` is set) and your alert policy,
and rolls a new revision for the probe change. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: the liveness probe shows `periodSeconds: 30` and `initialDelaySeconds: 60`; an uptime check
`$SERVICE-uptime-check` on `/health.php` against the service host (or the load-balancer
hostname if Lab 10 is applied); a policy `$SERVICE-moodle-request-volume`. In the Console,
**Monitoring → Uptime checks** shows the check passing from several regions within a few minutes.

#### Explore further

- Set `min_instance_count = 0` and re-apply: the uptime check is removed. That is deliberate — a
  check against a scale-to-zero service either reports it down while it sleeps or keeps it warm
  and silently bills it as always-on.
- Edit `startup_probe_config` and watch nothing change on the revision — confirming which fields
  are live.

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself, so
  an external check would fail forever while the service is healthy.
- The startup probe allows about ten minutes (20 failures, 30 s apart). The `moodle-install` job
  installs and upgrades Moodle before the new revision starts, so boot itself is short. The
  container waits up to five minutes for a pending database upgrade before it serves.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/health.php"
  initial_delay_seconds = 120, timeout_seconds = 10, period_seconds = 60, failure_threshold = 3
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---


---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** see exactly what Moodle's session handler is told about Redis, and how a password would change it.

**You will:** read the injected Redis variables · turn Redis sessions off and on · see how `redis_auth` reaches Moodle.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `true` | **No** | Enables Redis as the Moodle session store and application cache backend. When true and no redis_host is provided, the module defaults to using the NFS server IP as the Redis host. Strongly recommended for production deployments with multiple instances to ensure consistent session handling across Cloud Run revisions. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server used by Moodle for session storage and caching. Leave blank to default to the NFS server IP when enable_redis is true. Override with an external Redis host such as a Memorystore instance. (e.g., '10.0.0.5', 'redis.example.internal') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. Must match the port configured on the Redis instance. Moodle uses this to connect for session and cache operations. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**What Moodle uses Redis for here.** Sessions only. Moodle's `config.php` switches to the Redis
session handler when `MOODLE_REDIS_ENABLED` is `true`, using `MOODLE_REDIS_HOST`,
`MOODLE_REDIS_PORT` and `MOODLE_REDIS_PASSWORD`; it does not configure Moodle's application cache
(MUC) — that would be set up in Moodle's own admin pages. The wrapper sets `MOODLE_REDIS_HOST` to
`redis_host`, or to the literal `$(NFS_SERVER_IP)` when that is empty; Cloud Run does not expand
`$(…)`, so the image's entrypoint replaces it with the real `NFS_SERVER_IP` at start. With
`enable_redis = false` Moodle keeps sessions as files in `moodledata` on the NFS share, which
still works across instances. The default Redis, on the shared NFS server VM, listens on 6379. On a
new tenant it asks for a password; the platform passes the tenant's password to Moodle by itself
(`RAD_REDIS_PASSWORD`), so leave `redis_auth` empty. Changing `redis_port` or `redis_auth` against
the default Redis breaks every sign-in. Change them only when `redis_host` points at a Redis that
really uses those values.

#### Step 1 — Configure

Keep the defaults and read what they inject:

```hcl
enable_redis = true
redis_host   = ""          # empty = the NFS server VM
redis_port   = 6379
redis_auth   = ""
```

#### Step 2 — Apply

Nothing to apply if the values are unchanged; otherwise **Update** (~2 min).

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

Read the variables before and after:

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 -E "REDIS|NFS_SERVER_IP"
```

`MOODLE_REDIS_ENABLED` is `true`, `MOODLE_REDIS_HOST` is the literal `$(NFS_SERVER_IP)` in the
service spec (resolved inside the container at start), `MOODLE_REDIS_PORT` is `6379` and
`MOODLE_REDIS_PASSWORD` is empty. The foundation also injects its generic Redis variables. Of these
Moodle reads only the `RAD_REDIS_*` ones:

| `redis_auth` | Foundation injects |
|---|---|
| `""` (baseline) | `REDIS_HOST` = NFS VM IP, `REDIS_PORT` = 6379, and `REDIS_URL` — as a secret reference, with `RAD_REDIS_PASSWORD`, `RAD_REDIS_USERNAME` and `RAD_REDIS_AUTH_REQUIRED`, when the tenant has a Redis password; otherwise plain |
| set | `REDIS_HOST`, `REDIS_PORT`, `REDIS_AUTH` as a secret reference — **no `REDIS_URL`** |

`REDIS_HOST` equals `NFS_SERVER_IP` when `redis_host` is empty — check both in the same output.
Then sign in to Moodle: a working sign-in is the end-to-end proof that the session store is
reachable.

#### Explore further

- Set `enable_redis = false` and apply: `MOODLE_REDIS_ENABLED` becomes `false` and
  `MOODLE_REDIS_HOST` empty, existing sessions are lost (everyone signs in again), and new
  sessions are files in `moodledata`.
- Set `enable_nfs = false`: the plan fails, because Moodle would have no place for its files (and the default Redis would have no host).

#### Watch out for

- `redis_port` and `redis_auth` describe the server; they do not change it. Setting them wrong yields an app that cannot connect while the deploy succeeds.
- With a password-protected Redis of your own, `redis_auth` is delivered to Moodle as
  `MOODLE_REDIS_PASSWORD` through a Secret Manager secret the Moodle configuration creates; with
  no password the variable is set to an empty string. This path is read from the code and was not
  tested.
- A Redis outage breaks every sign-in while `/health.php` still returns 200, so the probes do not
  notice.

#### Revert

```hcl
enable_redis = true
redis_host   = ""
redis_port   = "6379"
redis_auth   = ""
```

`MOODLE_REDIS_ENABLED` returns to `true` and any password secret is deleted.

---

### Lab 22 — VPC Service Controls & Audit Logging (Group 22)

> **Objective:** enable detailed audit logging, and request a VPC-SC perimeter while checking honestly whether one was created.

**You will:** turn on DATA_READ/DATA_WRITE/ADMIN_READ audit logs and read the project config back · request a dry-run VPC-SC perimeter · compare what you asked for with the module's outputs.
**Time:** 20–30 min · **Cost:** yes — detailed audit logs increase Cloud Logging volume · **Prerequisites / external setup:** **[External setup required]** for VPC-SC: the project must belong to a GCP **organisation**, the deployer needs org-level Access Context Manager rights, a folder-nested project needs `organization_id`, and `admin_ip_ranges` must be non-empty. Audit logging needs nothing external. In RAD-managed projects the VPC-SC fields are hidden.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Enables VPC Service Controls perimeter enforcement for this deployment. When true, access to GCP APIs is restricted to requests originating from within the configured VPC-SC perimeter, preventing data exfiltration. Requires an existing VPC-SC perimeter in the project. |
| `vpc_cidr_ranges` | `[]` | Yes | CIDRs for the network access level; empty = discover the VPC's subnets. |
| `vpc_sc_dry_run` | `true` | Yes | Log violations without blocking. Keep `true` until the logs are clean. |
| `organization_id` | `""` | Yes | Numeric org ID; required for folder-nested projects. |
| `enable_audit_logging` | `false` | **No** | Enables detailed Cloud Audit Logs for all supported GCP services in the project. Captures DATA_READ, DATA_WRITE, and ADMIN_READ events in addition to the default ADMIN_WRITE. Recommended for compliance-sensitive environments. Increases log volume and associated Cloud Logging storage costs. |

#### Step 1 — Configure

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 17 variable; VPC-SC skips when empty
# organization_id    = "<your-org-id>"   # required if the project sits under a folder
```

#### Step 2 — Apply

**Update** (~3–5 min). In a project without an organisation, or folder-nested without `organization_id`, the log shows `WARNING: VPC Service Controls skipped — …` and no perimeter is created; the apply still succeeds.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Compare with the deployment's outputs on the RAD deployment page: `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. When VPC-SC was skipped, `vpc_sc_enabled = false` and `vpc_sc_perimeter_name` is empty **even though you set `enable_vpc_sc = true`** — the module reports what happened, not what was requested. Trust the output and the perimeter list, not the input.

If a dry-run perimeter exists, read its would-be denials:

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Explore further

- Read a secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) and find the DATA_READ entry for it in Logs Explorer — it only exists with audit logging on.

#### Watch out for

- `vpc_sc_dry_run = false` on first enable can block Cloud Build, deployments and the running app at once if any identity or IP is missing from the access levels.
- With an empty `admin_ip_ranges`, VPC-SC is skipped to avoid locking administrators out.

#### Revert

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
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
   manual `gcloud` edit (a manual edit would be reverted on the next apply). See Lab 4.

3. **Update the application version** by changing the version input via **Update** on the deployment details page; a new image builds or is mirrored and a new revision rolls out. See Lab 3.

4. **Manage secrets, storage, and jobs:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Re-run a database job** when credentials and database drift apart (for example after a password-length change): `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. The init jobs run again on an **Update** only when a job's definition or script, or the app's image, has changed.

6. **Take a backup before risky changes**: `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Open a database session** for inspection or maintenance. The shared instance is usually private-IP only, so use **Cloud SQL Studio** in the console (database and user `$SERVICE`, password from `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). If the instance has a public IP, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` also works.

8. **Mind regional quotas.** An always-on service holds Cloud Run CPU quota 24/7. Scale down with `min_instance_count = 0` through **Update**; never use `gcloud run services update --scaling=0`, which pins the service to zero instances permanently while still reporting `Ready`.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from the CLI or the Logs Explorer:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Logs Explorer filters:
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` and
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Monitoring** — open the Cloud Run dashboard for the service and review request
   count, request latency (P50/P95/P99), instance count (scaling behaviour), and CPU
   / memory utilisation. The module creates CPU and memory alert policies when monitoring is configured (`support_users`, `alert_policies` or an uptime check). An **uptime check** exists only if you enabled it **and** the service keeps at least one instance warm (Lab 14); confirm it is green under Monitoring → Uptime checks, and review Alerting → Policies.

3. **Audit trail** — with `enable_audit_logging = true` (Lab 22), data-access entries for secrets and KMS appear under **Logging → Logs Explorer** with `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with the workload deployed inside
the container.

- **Revision unhealthy / service won't serve:** inspect the latest revision and its
  logs for startup errors, and confirm env vars and secrets resolved. A wrong `container_port` or a startup probe on a path the app does not serve keeps the revision from ever becoming ready, while traffic stays on the previous revision.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 with no container logs:** read the page title (Lab 5) — the app's 404, Google's 404 (missing `run.invoker` or a front-end-owned path like `/healthz`), or the ingress 404 (`404 Page not found`). Check `gcloud run services get-iam-policy "$SERVICE" …` for `allUsers` before suspecting the app.
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the
  DB password secret exists and is accessible to the service account, and the init job completed. `password authentication failed` after an apply that touched `database_password_length` means the secret and the database diverged — re-run `$SERVICE-db-create`. A following `pg_hba.conf … no encryption` line is psql's non-SSL retry, not a TLS problem.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  A job of your own named `db-init`, `nfs-init` or `moodle-install` replaces the built-in one.
- **App lost its Redis URL:** setting `redis_auth` withdraws `REDIS_URL` (Lab 21).
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use a path the app serves (Lab 14). No uptime check at all: the service scales to zero.
- **Data missing after a restart:** prove where the app writes with a write-restart-read (Lab 11) — a mount on the wrong path looks healthy and stays empty.
- **WAF probes still return 200:** Cloud Armor rules take 5–10 minutes to take effect after the apply (Lab 10).
- **Plan fails on IAP, the fence, or a feature combination:** read the message — these guards fire before anything is changed (Labs 5, 2, 10).
- **Image build or mirror failed:** review Cloud Build history for the failed build's
  log under Cloud Build → History.
- **403 / permission errors:** verify the runtime service account's IAM roles and
  that all referenced secrets exist in Secret Manager. With a fence on, an identity outside `fence_administrators` is denied by design.
- **`Quota exceeded` / 503 with no logs on cold start:** regional Cloud Run CPU quota is exhausted by always-on services; scale others down with `min_instance_count = 0` and wait a few minutes.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Cloud Run service,
the app's database and user, Secret Manager secrets, GCS buckets, Cloud Run Jobs,
and Artifact Registry images. Resources owned by **Services_GCP** (the VPC, shared
Cloud SQL, registry) are managed separately and are not removed here.

Feature labs can leave things behind that the module does not own — remove them yourself:

| Left behind by | What | How to remove |
|---|---|---|
| Lab 5 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 6 | Secret `lab-api-key` you created | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 9 | Local `01-create.sql` / `02-insert.sql` files (the bucket copies go with the bucket) | delete locally |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 22 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### Moodle-specific notes for Tasks 3–6

- **The service does not start, and the log says `Waiting for the moodle-install job to finish`.**
  The install has not finished. Read the job's log:
  `gcloud run jobs executions list --job="$SERVICE-moodle-install" --project="$PROJECT" --region="$REGION"`.
  After an interrupted first install the job reports a partly filled database and changes nothing;
  empty the database (or delete the deployment) and run it again.
- **Administrator password.** User `admin`, password in the `…-admin-password` secret (Task 2). It is
  only the first password; the secret is not updated when you change it in Moodle.
- **Upgrades.** Export the database first (Lab 7), then set `application_version` to a newer Moodle
  release (Lab 3). The `moodle-install` job upgrades the database before the new revision serves;
  visitors see a maintenance page meanwhile. Upgrades run forward only: an older release is refused.
- **Healthy service, broken Moodle.** `/health.php` is static and returns 200 even when the
  database, Redis or `moodledata` is unreachable. Check a real page (`/login/index.php`) and the
  logs: `gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100`.
- **Every sign-in fails or loops.** Sessions are in Redis (Lab 21): confirm the NFS server VM
  (which hosts Redis) is `RUNNING` and that the start-up log shows the resolved Redis host.
- **Pages redirect to the wrong host.** Moodle redirects every page to its `wwwroot`
  (`APP_URL`, else `CLOUDRUN_SERVICE_URL`). Behind a load balancer or a custom domain set
  `APP_URL` (Lab 10).
- **Scheduled tasks never run.** The every-minute scheduler call runs them (Lab 13). It is rejected
  while ingress is restricted, IAP is on (Lab 5) or Cloud Armor closes the `run.app` address
  (Lab 10). In *Site administration → Server → Tasks → Scheduled tasks*, check each task's
  *Last run*.
- **Uploaded files are missing.** They live on the NFS share (Lab 11): confirm that the NFS server VM
  is `RUNNING` and that the share is mounted at `nfs_mount_path`.
- **Image build failed.** The build downloads `v<application_version>` from Moodle's GitHub
  releases; a version with no such tag fails Cloud Build.
- **Tear-down.** Deleting the deployment drops the Moodle database, the administrator, cron and
  SMTP password secrets and the module's buckets; `moodledata` on the NFS share goes with the app's share
  directory. Back up first (Lab 7) if you need the content.

---

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. (e.g., "Moodle: Deploy a scalable Learning Management System on Google Cloud Run with PostgreSQL 15 and GCS Fuse storage for course materials.") |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. (e.g., 'https://docs.radmodules.dev/docs/modules/Moodle_CloudRun') |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Used by the platform to enforce deployment ordering. Metadata only. (e.g., ['Services_GCP']) |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Used for documentation and platform service visibility. Metadata only. (e.g., ["Cloud Run", "Cloud SQL (PostgreSQL 15)", "Artifact Registry"]) |
| `credit_cost` | `110` | **No** | Number of platform credits consumed when this module is deployed. Used by the platform billing system. Metadata only. (e.g., 100) |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. If true, users must have sufficient credits to deploy this module. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Set to true to make it publicly listed in the catalogue; false restricts it to authorised users only. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources. Must have the necessary IAM permissions in the target project. Override this with a project-specific service account for production deployments. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts (discovery scripts, image mirroring, NFS setup, etc.). Required for cross-project deployments where the Terraform runner does not have direct project permissions. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for the Binary Authorization policy. Use 'ALWAYS_ALLOW' (default) for initial setup, 'REQUIRE_ATTESTATION' to enforce signed images, or 'ALWAYS_DENY' for lockdown. Only used when enable_binary_authorization is true and Services_GCP has not pre-configured the policy. Not referenced — setting this variable has no effect on deployment in this application module. |
| `max_revisions_to_retain` | `7` | Yes | Maximum number of Cloud Run revisions to keep after each deployment. Older revisions beyond this limit are automatically deleted. Revisions actively serving traffic are never deleted. Set to 0 to disable pruning. (e.g., 7) Not referenced — setting this variable has no effect on deployment in this application module. |
| `db_host_env_var_name` | `""` | Yes | Extra env var for the host — on Cloud Run this is the instance's **private IP**, not the socket path. |
| `db_user_env_var_name` | `""` | Yes | Extra env var for the user. |
| `db_name_env_var_name` | `""` | Yes | Extra env var for the database name. |
| `db_port_env_var_name` | `""` | Yes | Extra env var for the port. |
| `service_url_env_var_name` | `""` | Yes | Extra env var for the service URL (`CLOUDRUN_SERVICE_URL`). |
| `additional_containers` | `[]` | Yes | In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). Use for sidecars the app must reach over a non-HTTP/loopback protocol that Cloud Run service-to-service cannot carry, e.g. a MongoDB the app connects to at 127.0.0.1:27017. The main (ingress) container starts after every sidecar whose startup_tcp_port is set. mount_nfs mounts the shared Filestore volume (requires enable_nfs=true) at nfs_mount_path, e.g. for a database data dir. Example: [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | Separate Cloud Run services named `$SERVICE-<name>`. Their URL is injected into the main container as `<NAME>_URL` (or `output_env_var_name`). Default ingress is internal-only. |
| `application_database_name` | `"crappdb"` | Yes | **Inert.** The database is always named after `$SERVICE` (hyphens → underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inert.** The user is always named after `$SERVICE`. |
| `application_description` | see `variables.tf` | Yes | Description recorded on the Cloud Run service. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Human-readable name for the platform UI and dashboards. |
| `container_build_config` | see `variables.tf` | Yes | Dockerfile path/content, context, `build_args`, target repo, `base_image` for the custom build. |
| `container_image` | `""` | Yes | Image URI for `prebuilt` (required then — plan-time check), or the mirroring source. |
| `container_image_source` | `"custom"` | Yes | `custom` builds the sample app with Cloud Build; `prebuilt` deploys `container_image` as-is. |
| `container_resources` | see `variables.tf` | Yes | CPU/memory limits (optional `cpu_request`, `mem_request`). |
| `db_password_env_var_name` | `""` | Yes | Extra env var holding the password (same secret as `DB_PASSWORD`). |
| `enable_cloudsql_volume` | `true` | Yes | Mounts the Cloud SQL socket. Must be `false` when `database_type = "NONE"`. |
| `enable_mysql_plugins` | `false` | Yes | Same as above for MySQL plugins. |
| `enable_postgres_extensions` | `false` | Yes | Validation only when deploying `App_CloudRun` directly — extensions are installed only when a wrapper module supplies them. |
| `health_check_config` | see `variables.tf` | Yes | Liveness probe; restarts the container after `failure_threshold` (3) failures every `period_seconds` (30). |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for an initialization or database setup job execution to finish before it aborts. Bounds the provisioners that run jobs via `gcloud run jobs execute --wait`, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own task timeout times (max_retries + 1), plus a margin. |
| `module_writable_secret_ids` | `{}` | Yes | Secret Manager secret IDs where the workload SA needs secretVersionAdder (write) access. Set by app modules whose post-install hooks write values back to SM. Leave empty when deploying standalone. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install in the application database after provisioning. Requires enable_mysql_plugins = true and a MySQL database_type. Common plugins: 'audit_log' (audit logging for compliance), 'validate_password' (password strength enforcement). Verify plugin availability for your specific MySQL version in Cloud SQL before enabling. Not referenced — the plugin list is derived from the application module configuration (local.selected_module.mysql_plugins) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `network_name` | `""` | Yes | VPC to attach to; empty = discover the `Services_GCP` network. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name used on the revision. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database after provisioning via a Cloud Run job. Requires enable_postgres_extensions = true and a PostgreSQL database_type. Common extensions: 'postgis' (geospatial), 'uuid-ossp' (UUID generation), 'pg_trgm' (trigram text search), 'pgcrypto' (cryptographic functions). Not referenced — the extension list is derived from the application module configuration (local.selected_module.postgres_extensions) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `prereq_subnet_cidr_override` | `""` | **No** | Primary subnet CIDR of the **inline** VPC (standalone mode only). Empty = a unique /24 derived per deployment. Ignored on a `Services_GCP` foundation, so this lab does not change it. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for an inline instance (standalone only). |
| `sql_instance_name` | `""` | **No** | Target a specific instance instead of discovery. |
| `startup_probe_config` | see `variables.tf` | Yes | Gate before an instance gets traffic. Fields: `type` (HTTP/TCP), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (10). |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Moodle as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size CPU/memory, keep CPU allocated between requests, remove cold starts, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of Moodle |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | Reschedule the database backup, take one on demand, and see which file a restore actually reads |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against the app database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Moodle with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | Add buckets and a GCS Fuse mount, and prove an uploaded course file survives a new revision |
| Lab 12 — Database Backend | See which database settings are live, how Moodle's `wwwroot` is set, and run an automatic password rotation end to end |
| Lab 13 — Jobs & Scheduled Tasks | Chain your own job after the default init jobs, and add a nightly job that reports `moodledata` size |
| Lab 14 — Observability & Health | Tune Moodle's probes, create an uptime check and a custom alert policy |
| Lab 21 — Redis Cache | See exactly which Redis variables Moodle's session handler reads, and how setting `redis_auth` changes them |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
