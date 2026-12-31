---
title: "Dify on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Dify on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Dify on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Dify_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 40–55 minutes, most of it waiting for the first
deploy and the image build; each feature lab 15–45 minutes; every lab end to end about 7 hours.

Dify is an open-source platform for building LLM applications — chat apps, agents, workflows and
retrieval-augmented knowledge bases — with a web console for designing them and an API for
calling them. The **Dify on Cloud Run** module deploys it as **two Cloud Run services**:

- **`<service>`, the API** — a custom image built as a thin layer over `langgenius/dify-api` that
  runs, under `supervisord` in one container, the API server (port 5001), the Celery
  worker that does background work such as document indexing, and Celery beat, the scheduler of
  Dify's periodic tasks (schedule triggers of workflows, clean-up, dataset maintenance). Its start-up script points Dify at
  Cloud SQL over TCP (`sslmode=require`), builds the Celery and event-bus Redis URLs, and tells the
  API where the web front end lives.
- **`<service>-web`, the web console** — the stock `langgenius/dify-web` image on port 3000, added
  by this module as an additional service, with `CONSOLE_API_URL` and `APP_API_URL` set to the
  API's `run.app` URL so the browser calls the API directly.

Behind them: Cloud SQL for PostgreSQL 15 with the `vector` (pgvector) extension, Redis on the
shared NFS server (`enable_redis = true` and `enable_nfs = true` by default), a generated
`SECRET_KEY` in Secret Manager, and a bucket `gcs-<service>-storage` intended for uploaded files.
A job, `dify-prepare`, creates the first administrator before the site is public. Dify applies its own database migrations on start (`MIGRATION_ENABLED = true`). Everything else —
networking, secrets, jobs, backups, security and monitoring — comes from the App_CloudRun
foundation. The API's service also runs Dify's plugin daemon as a second container
(`enable_plugin_daemon = true`): since Dify 1.0 every model provider and tool is a plugin. The module
deploys no Dify sandbox, so Code and Template steps in workflows do not work.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not designing
Dify apps. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  signing in as the Dify administrator. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). Groups with no settings of their own on this module have no lab. After
  the baseline the labs are independent of each other and can be run in any order. Each states
  its objective, time, cost and prerequisites, then walks you through configure → apply → verify
  → explore → revert.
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
| Task 1 | 1 | Deploy Dify's API and web console with defaults, sign in as the administrator, and find every resource it created | 40–55 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Dify as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size the Dify API, keep its Celery worker running between requests, remove cold starts, and split traffic between revisions | 30–40 min | Yes (always-on instance) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL and put Google sign-in in front of the Dify API | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reschedule the backup, take one on demand, and walk through a restore | 20–30 min | Low | None for the shipped sample dump |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Stage ordered SQL scripts in a bucket and have the module run them against the app database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front the Dify API with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Add a bucket and a GCS Fuse mount, prove a file survives a new revision, and see why the NFS share carries Redis | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Find the app's database and credentials and run an automatic password rotation end to end | 30–40 min | Low | None |
| [Lab 13](#lab-13--initialization-jobs-group-13) | 13 | Chain your own initialization job after Dify's `db-init` | 20 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Tune the Dify API's probes, create an uptime check and a latency alert | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | See which Redis variables Dify is given, how its Celery URLs are built, and what a wrong port does | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Dify's API and web console from the RAD platform, sign in as the administrator, and
  locate every resource the module provisions.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed services, job, bucket, secret or policy back.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, Cloud SQL, Artifact Registry, and shared
  service accounts this module depends on). You do not need to deploy this
  yourself first — the platform automatically detects whether it already exists
  in the target project and provisions it before this module if not (see Task
  1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** authenticated: `gcloud auth login` and `gcloud auth application-default login`.
- **Project Owner** (or equivalent) IAM on the project.
- **Bringing your own project?** Before the first deploy into it, the deployment confirmation dialog asks you to prove you control it (**Get verification code**, run the commands it shows as a project Owner, then **Verify**) and to give the RAD deployment service account the **Owner** role. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including everything in the feature labs — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- An API key for at least one model provider (OpenAI, Anthropic, Gemini or another) if you want
  Dify to answer anything after the lab; the module configures none.

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
```

Task 1 adds `SERVICE`, `SERVICE_URL` (the API), `WEB_URL` (the console), `DB_SECRET`,
`MASTER_SECRET` and `SQL_INSTANCE`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Dify (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the API image in Cloud Build, creates the database password and the
   `SECRET_KEY` secret and the administrator's password, runs the `db-init` job (role and database),
   creates the `vector` extension, and runs the `dify-prepare` job, which creates Dify's tables and the
   first administrator. Then it starts both services. First deploys take roughly **25–40 minutes**.

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~dify AND NOT metadata.name~-web$" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   WEB_URL=$(gcloud run services describe "$SERVICE-web" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   MASTER_SECRET="$DB_SECRET"
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   echo "API: $SERVICE_URL"; echo "Console: $WEB_URL"; echo "DB secret: $DB_SECRET"
   ```

   The deployment's `service_url` output is the **console** (`$WEB_URL`); `api_url` is the API.

The baseline with defaults: the API at 2 vCPU / 4 GiB, scale-to-zero (`min_instance_count = 0`),
at most one instance (`max_instance_count = 1`), request-based CPU billing (`cpu_always_allocated = false`), HTTP startup
and liveness probes on `/health`, the Cloud SQL socket mounted at `/cloudsql` (the start-up script
switches Dify to TCP on the private IP anyway), the NFS share at `/mnt/nfs` and Redis on the NFS
server. The web service runs at 1 vCPU / 512 MiB with the same instance counts and Cloud Run's
default TCP startup probe. Buckets: `gcs-$SERVICE-data` (the default `storage_buckets` entry),
`gcs-$SERVICE-storage` (from the Dify configuration) and the foundation's `gcs-$SERVICE-backups`.

**Background work needs a warm, always-allocated instance.** The Celery worker that indexes
documents and runs asynchronous jobs lives in the API container, and so does Celery beat, which
starts Dify's periodic tasks. With the defaults they get CPU
only while a request is being served and disappear when the service scales to zero; the
`cpu_always_allocated` description itself says Celery pipelines *"stop"* in this mode. Lab 4
shows how to turn it on.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The Google Cloud project ID into which all module resources are deployed. You must grant the Owner role to the module creator service account 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com'. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm both services are up:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"    # API: expect 200 (the probe path)
   curl -s "$SERVICE_URL/health"; echo                                # Dify's health JSON, with its version
   curl -s -o /dev/null -w "%{http_code}\n" "$WEB_URL/"               # console: 200
   ```

   The API answers `404` on `/` — it is an API, not a page. Open the console URL, not the API URL,
   in a browser. (On GKE the same split was measured on 2026-09-10: API `/` 404, console 200.)

2. **Check the version the two services actually run.** Read the `version` field of the health
   response above and compare it with the console image tag:

   ```bash
   gcloud run services describe "$SERVICE-web" --project="$PROJECT" --region="$REGION" \
     --format="value(spec.template.spec.containers[0].image)"   # langgenius/dify-web:<application_version>
   ```

   Both run the release in `application_version` (`1.19.0` by default): the console as
   `dify-web:<application_version>`, and the API as an image built
   `FROM langgenius/dify-api:<application_version>`.

3. **Sign in as the administrator.** Nobody has to set up Dify in the browser: the job `dify-prepare`
   created the account with the e-mail in `admin_email` (`admin@example.com` by default) and a
   generated password. Read the password from the secret `secret-$SERVICE-dify-admin-password` (output
   `admin_password_secret`), then open `$WEB_URL`:

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~dify-admin-password" --format="value(name)" | head -1)"
   ```

   You can change the password in Dify afterwards; the module never resets it. The job leaves a site that
   is already set up alone, so a site made before this job keeps the administrator it has. Then add a
   model provider under **Settings → Model Provider**; the plugin daemon installs and runs it.

4. Read what the platform gave the API:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.spec.containers[0].env)" \
     | grep -A2 -E "DB_HOST|DB_NAME|REDIS_HOST|CELERY_BROKER_URL|GOOGLE_STORAGE_BUCKET_NAME|PGVECTOR_HOST|SECRET_KEY|CONSOLE_API_URL|DIFY_WEB_URL"
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
     | grep -E "Remapped Cloud SQL socket|Running migrations|migrat"
   ```

   Expected: `DB_HOST` is the socket directory, and the log shows the start-up script's
   `Remapped Cloud SQL socket to TCP: DB_HOST=<private-ip> sslmode=require`. `REDIS_HOST` and the
   host inside `CELERY_BROKER_URL` are the NFS server's IP. `SECRET_KEY` is a secret reference.
   `DIFY_WEB_URL` is the console's address, which the script copies into `CONSOLE_WEB_URL` and
   `APP_WEB_URL`.

   One value to check, because the code suggests it is wrong on this variant (it was not checked in
   the baseline): `PGVECTOR_HOST`, `PGVECTOR_USER` and `PGVECTOR_DATABASE` are set to `$(DB_IP)`,
   `$(DB_USER)` and `$(DB_NAME)`. Cloud Run does not expand that syntax and the start-up script only
   replaces the password, so the vector store would be given those literal strings. Test a knowledge
   base (upload a small document and wait for indexing) before relying on retrieval.

5. See what else the baseline created:

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~dify" --format="value(name)"   # DB password, SECRET_KEY, administrator, plugin daemon keys
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

   **Never rotate `SECRET_KEY` casually.** Dify signs sessions with it and uses it to protect
   stored credentials such as model-provider keys; a new key signs everyone out and can leave those
   credentials unreadable.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Dify as its own least-privilege service account inside a shared project.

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
resource_labels              = { environment = "lab", team = "ai" }  # lowercase keys/values
dedicated_service_account_id = "dify-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Step 2 — Apply

Expect new IAM bindings and the dedicated account (created on first use), notification channels
and three alert policies, label changes on existing resources, and a **new revision** (the
service account is part of the revision template). About 5–8 minutes.

#### Step 3 — Verify

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: dify-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~dify-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Dify still works under the new identity (secrets + DB + NFS all reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"   # expect 200
```

*Verified on `Odoo_CloudRun`, Group 2; not re-run on Dify.*

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- Read the secret's IAM policy to see the per-secret grant:
  `gcloud secrets get-iam-policy "$MASTER_SECRET" --project="$PROJECT"`.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves Dify back to the shared account.
- The `web` service runs as the same account; check it too with `--format="value(spec.template.spec.serviceAccountName)"` on `$SERVICE-web`.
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
| `application_name` | `"dify"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and Secret Manager secrets. Must be lowercase and contain no spaces. (e.g., 'dify', 'dify-prod') |
| `display_name` | `"Dify - LLM Application Platform"` | Yes | Human-readable name for the application. Shown in the platform UI and monitoring dashboards. (e.g., 'Dify LLM Platform', 'Dify Production') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Dify - Open-source LLM application development platform') |
| `application_version` | `"1.19.0"` | Yes | Version tag applied to the container image and used for deployment tracking. (e.g., '0.14.0', 'latest') |

#### Step 1 — Configure

On this module the two name fields are `display_name` and `description`. Both pass through
the Dify configuration to the foundation: `description` becomes the API service's description and
`display_name` is the human-readable name on the platform and the monitoring dashboard.

```hcl
display_name        = "Dify (lab)"                       # free text, safe to change any time
description         = "Dify lab walkthrough"
application_version = "<a newer Dify release>"             # forces a new build + revision of both services
```

**`application_version` is the Dify release of both services.** The web service runs
`langgenius/dify-web:<application_version>`, and the API image is built from
`langgenius/dify-api:<application_version>`. Name a release that Dify has published, and never an older
one than the site runs: Dify migrates its database on start and cannot go back. Take a backup first
(Lab 7).

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build (~5–10 min) and creates a new API revision and a new web revision; the name fields update the service in place. Nothing is destroyed.

#### Step 3 — Verify

```bash
# Image tags follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # …/dify:<version> (or its @sha256 digest)
gcloud run services describe "$SERVICE-web" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # langgenius/dify-web:<version>
curl -s "$SERVICE_URL/health"; echo                                 # the release the API really runs

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Sign in to the console again: your account is still there — the database survives a new revision.

*Verified on `App_CloudRun`, Group 3; not re-run on Dify.* *The module-supplied `additional_services` path (here, Dify's `web` service) was verified on N8N_AI (2026-11-18 representative run).*

#### Explore further

- Set `application_version = "latest"`: it means the release this module was tested with (`1.19.0`), not Dify's newest one, so do not choose it on a site that already runs something newer.
- Re-apply with the *same* version: no new build or revision is created — a rebuild needs a version change.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the form does not warn. Both are embedded in every resource name; a change creates a brand-new service, database, buckets and secrets and orphans or destroys the old ones.
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check rejects names that are too long.

#### Revert

Restore `display_name` and `description` to their defaults (see the settings table). Leave `application_version` at the bumped value: going back would run an older Dify against a database that a newer one has migrated.

---


---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size the Dify API correctly, keep its Celery worker running between requests,
> remove cold starts, and roll out safely with traffic splitting.

**You will:** raise CPU/memory · switch to always-allocated CPU and a warm instance · allow a
second instance · tag and split traffic between revisions · see which runtime fields are live.
**Time:** 30–40 min · **Cost:** yes — `min_instance_count = 1` with always-allocated CPU bills
an instance around the clock (roughly an extra US$40 a month at 1 vCPU) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only without deploying the Dify application container. |
| `cpu_limit` | `"2000m"` | Yes | CPU limit allocated to each container instance. Specified in millicores (e.g., '2000m' = 2 vCPU). Dify API requires a minimum of 1 vCPU; 2 vCPUs recommended for production. (e.g., '2000m') |
| `memory_limit` | `"4Gi"` | Yes | Memory limit allocated to each container instance. Specified in Mi or Gi (e.g., '2Gi', '4Gi'). Dify requires a minimum of 1Gi; 4Gi recommended for production with active LLM workflows. (e.g., '4Gi') |
| `cpu_always_allocated` | `false` | Yes | When true, CPU is allocated at all times (cpu_idle=false, instance-based billing). Defaulted to FALSE for cost-first COLD-START (request-based billing, paired with min_instance_count=0): CPU is billed only while serving a request and the service scales to zero when idle. TRADE-OFF: Celery async pipelines (dataset embedding, scheduled/batch jobs) stop; interactive chat and apps work on-request. Set this true AND min_instance_count>=1 to restore continuous operation. |
| `min_instance_count` | `0` | Yes | Minimum number of Cloud Run container instances to keep running at all times. Set to 1 or more to eliminate cold starts; Dify uses session state so at least 1 is recommended. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Maximum number of Cloud Run container instances allowed to run concurrently. Acts as a cost ceiling. Must be greater than or equal to min_instance_count. Default 1: every container runs Dify's worker and its scheduler of periodic tasks (beat), so with more than one each periodic task runs once per container. Raise it only if you accept that. (e.g., 1) |
| `container_port` | `5001` | Yes | TCP port that the Dify API server listens on inside the container. Defaults to 5001. |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for faster startup, improved networking, and full Linux compatibility including NFS mounts. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds that Cloud Run allows for a single request to complete. Increase for long-running LLM inference requests. Valid range: 0–3600. (e.g., 300) |
| `enable_cloudsql_volume` | `true` | Yes | Mounts the Cloud SQL instance on the Cloud Run service as a volume exposing a Unix domain socket (at the cloudsql_volume_mount_path), enabling secure socket connections to Cloud SQL. Required when Dify connects to Cloud SQL via a socket path. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. (e.g., &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. (e.g., &#123; category = "production", tier = "llm-platform" }) |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for standard HTTP/1.1 or 'h2c' for HTTP/2 cleartext. (e.g., 'http1' or 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. Only used when enable_cloudsql_volume is true. (e.g., '/cloudsql') |

#### Step 1 — Configure

```hcl
cpu_limit            = "2000m"   # the default; document indexing is CPU-heavy
memory_limit         = "4Gi"     # the default; embedding and parsing large files needs headroom
cpu_always_allocated = true      # the Celery worker in this container needs CPU between requests
min_instance_count   = 1         # no cold starts; the worker exists even with no traffic
max_instance_count   = 2         # a second instance during bursts; it runs a second beat (see Watch out for)
timeout_seconds      = 600       # long LLM calls and streaming responses
service_labels       = { tier = "llm" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Expected: `cpu: 2000m` (or `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '2'`,
`cpu-throttling: 'false'` (always-allocated), `timeoutSeconds: 600`, plus your label and
annotation. Then confirm an instance stays warm: wait 20 minutes without traffic and time a request —
it should answer in well under a second instead of paying a cold start.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"
```

*Verified on `Odoo_CloudRun`, Group 4; not re-run on Dify.*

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
  `min_instance_count = 1`: the instance stays alive, but CPU is throttled between requests, so
  Celery tasks such as document indexing slow down or stall. Upload a document to a knowledge base
  and watch how long it stays in *Queuing* or *Indexing*. How much slower Dify gets was not
  measured; the foundation's own description of `cpu_always_allocated` names Dify among the
  modules that must turn it on.
- The `web` service has its own fixed size (1 vCPU / 512 MiB) and follows `min_instance_count` and
  `max_instance_count`; it is not governed by `cpu_limit` or `memory_limit`.
- Try `min_instance_count = 3` with `max_instance_count = 2` to see the plan-time validation.

#### Watch out for

- The module's descriptions give Dify's minimum as 1 vCPU and 1 GiB; the API and the Celery worker
  share the container's allowance.
- `container_port` must stay 5001 — the Dify API listens there (`DIFY_PORT`).
- With `min_instance_count = 0` (the default) the worker and the scheduler (beat) exist only while
  a request keeps an instance alive; queued background work and periodic tasks stop when the
  service scales to zero.
- `execution_environment = "gen1"` is refused at plan time while NFS is on.
- `min_instance_count = 1` is what makes the uptime check in Lab 14 possible; returning to 0
  removes the uptime check.
- Before raising `max_instance_count` above 1, read Lab 21 and decide on Redis; the module's
  guidance pairs multiple instances with Redis.
- `max_instance_count` defaults to 1 because every instance runs its own beat. With two instances
  each periodic task (a schedule trigger of a workflow, a clean-up) runs once per instance. Go
  back to 1 after this lab unless you accept that.

#### Revert

```hcl
cpu_limit            = "2000m"
memory_limit         = "4Gi"
cpu_always_allocated = false
min_instance_count   = 0
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Reverting creates one more revision and stops the always-on billing — and with it, background work between requests.

---


---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach the Dify API's `run.app` URL and require a
> Google sign-in in front of it.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the
Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Controls which traffic sources are permitted to reach the Cloud Run service. Use 'all' to allow public internet traffic (required for Dify API access). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Controls which outbound traffic from the Cloud Run service is routed through the VPC network. |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access the Dify application. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access through IAP. Only applies when enable_iap is true. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. Only applies when enable_iap is true. (e.g., ['group:engineering@example.com']) |

#### Step 1 — Configure

Start with ingress (no external setup):

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Step 2 — Apply

In-place update, about 2 minutes. No new database or storage changes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/health" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/health` returns 200.

*Verified on `Odoo_CloudRun`, Group 5; not re-run on Dify.*

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"`
  now returns **403**, while a browser signed in as an authorised user reaches the API.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Dify reachable by
  nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Dify's outbound calls (model providers, web tools)
  through Cloud NAT. Check the service still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; Dify's own 404 response =
  wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- **These settings apply to the API only.** The `web` service is created with ingress `all` by the module and is not changed by `ingress_settings` or IAP here. Closing the API's ingress (or putting IAP on it) also breaks the console, because the **browser** calls the API's `run.app` URL directly — and IAP's Google sign-in cannot be completed by those background API calls. Test with the console after each change.
- IAP adds a sign-in in front of Dify; Dify still requires its own login behind it.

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
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision at runtime. Use for non-sensitive Dify configuration such as log level, CORS origins, or feature flags. (e.g., &#123; LOG_LEVEL = "INFO", WEB_API_CORS_ALLOW_ORIGINS = "https://my-app.example.com" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. (e.g., &#123; OPENAI_API_KEY = "my-openai-key" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created or updated before proceeding. Allows Secret Manager global replication to complete. Valid range: 0–300. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Specified as a duration in seconds with an 's' suffix. Set to null to disable rotation notifications. (e.g., '2592000s' for 30 days) |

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

*Verified on `App_CloudRun`, Group 6; not re-run on Dify.*

#### Explore further

- Reference a secret that does not exist (`{ MISSING = "no-such-secret" }`) and read the failure — referenced secrets must exist before deployment.
- Change `secret_rotation_period` to `"604800s"` (7 days) and check `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Try `"604800"` without the `s` to see the plan-time format check.
- Name a variable `SMTP_PASSWORD_SECRET_NAME`: names like `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` and `*_PUBLIC_KEY` are deliberately left as plain text.

#### Watch out for

- A `run.googleapis.com/…` key in `service_annotations` fails the apply — those are system annotations.
- Secret values are read at **instance start**; adding a new secret version does not reach running instances until a new instance starts.
- `secret_rotation_period` only schedules a notification. Without `enable_auto_password_rotation` (Lab 12) nothing is rotated.

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** schedule backups, take one on demand, and understand how a restore works.

**You will:** change the backup schedule and retention · run an on-demand backup and find the file · read how a restore into a new site works.
**Time:** 20–30 min · **Cost:** low (bucket storage) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression defining when the automated database backup job runs. Leave empty to disable scheduled backups. (e.g., '0 2 * * *' for daily at 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7 for one week, 30 for one month) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. When true, restores the backup file specified by backup_file. |
| `backup_source` | `"gcs"` | **No** | Source system for backup file import. Use 'gcs' to import from a Cloud Storage path, or 'gdrive' to import from Google Drive. |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`: a file name in the backups bucket, or the file ID when `backup_source = "gdrive"`. |
| `backup_format` | `"sql"` | Yes | Format of the backup file to be imported. (e.g., 'sql', 'gz', 'tar') |

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

Leave `enable_backup_import = false`; the restore is a walkthrough in *Explore further*.

This module never reads `backup_uri` — the import takes the bare filename in `backup_file`. Setting `backup_uri` changes nothing.

#### Step 2 — Apply

**Update**. Updates the scheduler and the backup job's retention setting (~2–3 min).

#### Step 3 — Verify

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Expect a new backup file. It holds Dify's database and the plugin daemon's; the uploaded files of `gcs-$SERVICE-storage` are copied beside it (`backup_include_buckets = true`).

*Verified on `App_CloudRun`, Group 7; not re-run on Dify.*

#### Explore further

- Trigger the scheduled path instead of the job: `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restoring into a new site (walkthrough; not run on this module).** Make a new deployment with `deploy_application = false`, upload the backup to its backups bucket, then set `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<its name>"` and the matching `backup_format`, and apply. A Dify backup belongs with the `SECRET_KEY` it was taken under and with the copied files.

#### Watch out for

- An import never replaces the data of a running site: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Set `enable_backup_import = false` and update again.
- `backup_file` is a filename, not a URI. A wrong name fails the import job, and the apply with it.
- An import that fails with `password authentication failed` usually means the database password and secret have diverged (see Lab 12, `database_password_length`); re-run `$SERVICE-db-create`.

#### Revert

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---


---

### Lab 8 — CI/CD & GitHub Integration (Group 8)

> **Objective:** switch Binary Authorization on for the service, see what it does and does not do, and understand (or run) the GitHub-driven build and Cloud Deploy promotion pipeline.

**You will:** enable Binary Authorization and read the setting back from the service and its siblings · see a plan-time guard on the Cloud Deploy toggles · *(external)* connect a GitHub repository and build on push · *(external)* promote a release through dev → staging → prod.
**Time:** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Cost:** none (Cloud Deploy stages add services) · **Prerequisites / external setup:** **[External setup required]** for CI/CD only — a GitHub repository you control and either a Personal Access Token (scopes `repo`, `admin:repo_hook`) or a Cloud Build GitHub App installation ID. Binary Authorization needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger that automatically builds and deploys the application when code is pushed to the configured GitHub repository. |
| `github_repository_url` | `""` | Yes | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | GitHub Personal Access Token (PAT) used to authenticate Cloud Build to the GitHub repository. Required when enable_cicd_trigger is true. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. Mutually exclusive with github_token. (e.g., '12345678') |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced configuration for the Cloud Build trigger. Controls which branches and file paths activate the build. |
| `enable_cloud_deploy` | `false` | **No** | Switches the CI/CD pipeline from direct Cloud Build deployments to a managed Google Cloud Deploy pipeline. Requires enable_cicd_trigger to be true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of promotion stages for the Cloud Deploy delivery pipeline. Only used when enable_cloud_deploy is true. Removing a stage from the list deletes the database and the buckets of that stage. |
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

*Verified on `App_CloudRun`, Group 8; not re-run on Dify.*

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
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket holding your `.sql` files — this lab uses the module's default `gcs-$SERVICE-data` bucket, which always exists and which Dify does not use.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket against the application database after provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | Name of the GCS bucket containing the SQL scripts to execute (without the gs:// prefix). Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket from which SQL scripts are synchronised and executed. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Executes the custom SQL scripts as the root database user instead of the application database user. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover or create one. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM created when no existing NFS server is found. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**`nfs_instance_name` and `nfs_instance_base_name`** are also in this group. They choose the NFS
server mounted at `nfs_mount_path` — which on Dify also hosts Redis: an existing VM by name, or the
base name for one this deployment creates when none is found. Leave both empty on a
`Services_GCP` foundation, which provides the server.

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

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Expect `Found 2 SQL script(s)`, then `01-create.sql` → `CREATE TABLE` before `02-insert.sql` → `INSERT 0 1`, and no `relation does not exist`.

*Verified on `App_CloudRun`, Group 9; not re-run on Dify.*

#### Explore further

- Add `03-grant.sql` with `CREATE EXTENSION IF NOT EXISTS pg_trgm;` and re-run with `use_root = false`, then `true`, to see which statements need the root user.
- Set `enable_custom_sql_scripts = true` with an empty path and read the plan-time error (an empty prefix would silently run nothing).

#### Watch out for

- Every `.sql` under the prefix runs, on every apply where the job executes — write idempotent scripts (`IF NOT EXISTS`).
- `use_root = true` runs arbitrary SQL with instance-wide privileges on a **shared** instance.

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket/path; apply. Delete the staged files: `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. The `lab_order` table stays in the database; Dify ignores it.

---


---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put the Dify API behind a global HTTPS load balancer with a web application firewall,
> optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
the API on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
on CDN.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor Web Application Firewall (WAF) security policy fronted by a Global HTTPS Load Balancer. When enabled, configure application_domains with your custom domain names. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted to bypass certain network restrictions for administrative access. (e.g., ['203.0.113.0/24', '198.51.100.0/24']) |
| `application_domains` | `[]` | Yes | List of custom domain names to associate with the Cloud Armor Load Balancer. Only used when enable_cloud_armor is true. (e.g., ['dify.example.com']) |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer. Only used when enable_cloud_armor is true. |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry for this deployment. Set to 0 to disable the retention guard. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images from the inline-created Artifact Registry repository.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion from the inline-created Artifact Registry repository. Set to 0 to disable age-based deletion. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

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

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# The Dify API through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"                            # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**.

*Verified on `Odoo_CloudRun`, Group 10; not re-run on Dify.*

#### Explore further

- **Custom domain:** create an `A` record for `dify-api.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["dify-api.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/health" | grep -i location`.
- The API serves almost nothing cacheable, so CDN does little here; the console's static files are
  served by the `web` service, which the load balancer does not front.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- **This breaks the console unless you rewire it.** Cloud Armor closes the API's `run.app` URL,
  but the `web` service still has `CONSOLE_API_URL` and `APP_API_URL` set to that URL, and the
  Dify API still builds `SERVICE_API_URL` and `FILES_URL` from it. Nothing in this module points
  them at the load-balancer hostname; you would have to override them yourself (the web service's
  values are fixed by the module, so that is not possible from the form). Treat this lab as a
  Foundation exercise on Dify and revert afterwards. Not tested on Dify.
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

> **Objective:** add a bucket and a GCS Fuse mount, prove a file survives a new revision, and
> understand why the NFS share must stay on even though nothing is written to it.

**You will:** add a bucket and a GCS Fuse mount · do a write-restart-read on it · confirm that the
NFS server carries Dify's Redis.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised in the reference test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. Set to false to skip bucket creation. |
| `storage_buckets` | see `variables.tf` | **No** | List of GCS buckets to provision for the application. Each entry defines a bucket with a name suffix, storage class, versioning, lifecycle rules, and access controls. |
| `enable_nfs` | `true` | **No** | Provisions a shared network folder (NFS) and mounts it into the Cloud Run service as a shared persistent volume. Required when enable_redis is true with no external redis_host. Requires gen2 execution environment. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. (e.g., '/mnt/nfs') |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes inside the container using GCS Fuse. Each entry specifies the bucket name, container mount path, and optional mount options. Requires gen2 execution environment. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and storage encryption key, and enables CMEK encryption on all storage buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and enables at-rest encryption of container images with a customer-managed key. |

**Where Dify keeps its data.** Apps, conversations, users and dataset metadata are in PostgreSQL;
document embeddings are meant to be there too (pgvector; see Task 2, step 4). Uploaded files go to object storage:
`STORAGE_TYPE = google-storage` with the bucket `gcs-$SERVICE-storage`, named in
`GOOGLE_STORAGE_BUCKET_NAME`. `gcs-$SERVICE-data` is the default
`storage_buckets` entry and Dify does not use it.

**`enable_nfs` is load-bearing.** The share at `/mnt/nfs` stays empty, but the NFS server also runs
the Redis that Dify's Celery queue and event bus use. Turning NFS off without setting `redis_host`
removes the queue (Lab 21).

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-media` and rolls a new API revision with the extra volume. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# expect gcs-$SERVICE-data, gcs-$SERVICE-media, gcs-$SERVICE-storage and gcs-$SERVICE-backups
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /mnt/gcs-media, the NFS volume at /mnt/nfs, and /cloudsql

# NFS carries Redis: the two addresses are equal
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "NFS_SERVER_IP|REDIS_HOST"
```

**Write-restart-read.** Write an object into the bucket, force a new revision, and confirm the
object is still there:

```bash
echo "lab file $(date -u)" | gcloud storage cp - "gs://gcs-$SERVICE-media/lab.txt"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-media/lab.txt"     # the same text
```

(The next **Update** removes the `LAB_RESTART` variable again; that is harmless.)

*Verified on `Odoo_CloudRun`, Group 11; not re-run on Dify.*

#### Explore further

- **Where do Dify uploads go?** In the console, create a knowledge base and upload a small text
  file, then run `gcloud storage ls -r "gs://gcs-$SERVICE-storage/"`. Objects there mean uploads
  reach the module's bucket.
- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Watch out for

- Removing an entry from `storage_buckets` (including the default `data`) deletes that bucket and
  its contents (`force_destroy` defaults to true). Passing the list **replaces** the default, so
  restate `data` if you use it.
- Do not turn `enable_nfs` off while `enable_redis = true` and `redis_host` is empty: the plan
  fails, or Celery loses its broker.

#### Revert

```hcl
storage_buckets = [{ name_suffix = "data", location = "" }]
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-media` and the extra mount.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** find the application's database identity and rotate its password automatically without breaking the app.

**You will:** confirm which variables really name the database · enable automatic password rotation and run it end to end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine to provision. Dify requires PostgreSQL — use 'POSTGRES_15' (recommended) or 'POSTGRES_14'. |
| `db_name` | `"dify_db"` | Yes | Name of the database to create within the Cloud SQL PostgreSQL instance. Injected as the DB_NAME environment variable. (e.g., 'dify_db', 'dify_prod') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"dify_user"` | Yes | Username of the database user created for the Dify application. Injected as the DB_USER environment variable. (e.g., 'dify_user', 'dify_svc') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | **No** | Length in characters of the randomly generated database user password. Valid range: 16–64 characters. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. Requires secret_rotation_period to be set. |
| `rotation_propagation_delay_sec` | `90` | Yes | Number of seconds to wait after a database password rotation event before restarting the Cloud Run service. (e.g., 90) |

#### Step 1 — Configure

**Three settings here change nothing.** `db_name` and `db_user` say they are injected as
`DB_NAME` and `DB_USER`, but the foundation always names the database and user after the service
(`$SERVICE`, hyphens as underscores). `database_type` is passed on, but the foundation takes the
engine from the Dify configuration, which fixes `POSTGRES_15`; `POSTGRES_14` and `NONE` have no
effect. This module has no `*_env_var_name` alias settings: the start-up script maps the
platform's `DB_USER` and `DB_NAME` to the `DB_USERNAME` and `DB_DATABASE` names Dify reads.

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Step 2 — Apply

**Update**. Adds the rotation job, dispatcher service, Eventarc trigger and a dedicated rotator service account (~4 min).

#### Step 3 — Verify

```bash
# What the API is given; its start-up script switches to DB_IP over TLS
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|DB_NAME|DB_USER"
```

Now rotate the password end to end:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"     # 200
```

Expect `=== Rotation complete. New=… Old=… ===` and a new `ENABLED` version with the previous one
`DISABLED` (kept for rollback). Dify reads `DB_PASSWORD` at start (the start-up script also copies
it into `PGVECTOR_PASSWORD`), so to prove a *fresh* instance uses the new password, force one:
apply an **Update** with a harmless change (e.g. `environment_variables = { ROTATION_CHECK = "1" }`),
then sign in to the console — a successful sign-in reads the users table.

Rotation also runs on its own schedule: `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

*Verified on `App_CloudRun`, Group 12; not re-run on Dify.*

#### Explore further

- Set `db_name = "labdb"` and apply: no `labdb` database appears (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`) and `DB_NAME` is unchanged.
- Check the `vector` extension from **Cloud SQL Studio** (database and user `$SERVICE` with hyphens as underscores): `SELECT extname FROM pg_extension;`.

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** It writes a new password to Secret Manager and destroys the old version while the database still holds the old password. Recover by re-running the idempotent database job: `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Use `enable_auto_password_rotation` to change passwords.
- `database_type` is offered on the form but does not change the engine on this module (see above).
- When diagnosing a login failure, a `pg_hba.conf … no encryption` line under `password authentication failed` is psql's non-SSL retry, not a TLS fault — fix the credential.

#### Revert

Set `enable_auto_password_rotation = false` (and `db_name = "dify_db"` if you changed it), then apply. The rotation job, dispatcher, trigger and rotator account are removed; the database keeps the most recent password, which matches the latest secret version.

---


---

### Lab 13 — Initialization Jobs (Group 13)

> **Objective:** add your own one-time job after Dify's `db-init`.

**You will:** chain a job after the module's `db-init` · prove the order.
**Time:** 20 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during or after deployment to initialise the application. Dify runs its own database migrations on startup via MIGRATION_ENABLED=true; use this for additional setup tasks. |

`cron_jobs` is declared by this module but hidden (Group 0) and not passed to the foundation, so
scheduled jobs cannot be added to Dify through it. Dify's own periodic tasks are started by
Celery beat, which runs in the API container beside the worker.

#### Step 1 — Configure

```hcl
# Your jobs are ADDED to the module's own db-init and dify-prepare
initialization_jobs = [
  { name = "post-init", image = "busybox:1.36", command = ["sh", "-c"],
    args = ["echo post-init ran"], depends_on_jobs = ["db-init"], execute_on_apply = true },
]
```

Only a job with the same name (`db-init` or `dify-prepare`) replaces the module's own. Jobs that leave
out `cpu_limit` and `memory_limit` get 1 vCPU / 512 MiB, the Cloud Run Jobs floor.

#### Step 2 — Apply

**Update**. Runs `post-init` (~3 min).

#### Step 3 — Verify

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE-(db-init|post-init)$"
for J in db-init post-init; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-post-init\"" \
  --project="$PROJECT" --limit=5 --format="value(textPayload)"          # expect: post-init ran
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"           # 200
```

Expected: `post-init` completes after `db-init`, and the API still answers.

*Verified on `App_CloudRun`, Group 13; not re-run on Dify.*

#### Explore further

- Set `execute_on_apply = false` on `post-init`: the job is still created, but the apply no longer
  runs it; run it yourself with `gcloud run jobs execute "$SERVICE-post-init" --project="$PROJECT" --region="$REGION" --wait`.

#### Watch out for

- **Do not name a job of your own `db-init` or `dify-prepare`**: it replaces the module's job, and a
  new site then has no database or no administrator.
- Init jobs complete before the service is created on Cloud Run. A job on an image of your own does not
  run the Dify image's entrypoint.

#### Revert

```hcl
initialization_jobs = []      # removes post-init; the module's own jobs stay
```

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** tune Dify's probes, get an uptime check that pages you, and add your own metric
> alert.

**You will:** inspect and adjust the live probes · create an uptime check on `/health` · add a
latency alert.
**Time:** 20 min · **Cost:** small (uptime check; a warm instance is required) ·
**Prerequisites:** `min_instance_count >= 1` (Lab 4) for the uptime check, and `support_users`
(Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. Dify API exposes a /health endpoint. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. Periodically checks whether the running Dify container is healthy. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Alternative startup probe configuration. Takes precedence over startup_probe when both are set. |
| `health_check_config` | see `variables.tf` | Yes | Alternative liveness probe configuration. Takes precedence over liveness_probe when both are set. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check that periodically sends HTTP requests to the Dify application. Example: &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

**On this module `startup_probe` and `liveness_probe` are live**; the foundation reads both from
the Dify configuration this wrapper builds from them. `startup_probe_config` and
`health_check_config` are passed too, but the foundation does not use them — despite their
descriptions saying they *"take precedence"*, changing them changes nothing. All four govern the
**API** service only; the web service keeps Cloud Run's default TCP startup probe.

#### Step 1 — Configure

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "dify-api-latency"
  metric_type        = "run.googleapis.com/request_latencies"
  comparison         = "COMPARISON_GT"
  threshold_value    = 5000          # ms; LLM calls are slow by nature
  duration_seconds   = 300
  aggregation_period = "60s"
  per_series_aligner = "ALIGN_PERCENTILE_99"   # REQUIRED: latency is a DISTRIBUTION metric
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/health"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 60, failure_threshold = 3
}
```

#### Step 2 — Apply

Creates the uptime check, its failure alert (when `support_users` is set) and your alert policy,
and rolls a new revision for the probe change. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: the liveness probe on `/health` shows `periodSeconds: 60`; an uptime check
`$SERVICE-uptime-check` on `/health` against the API host (or the load-balancer hostname if Lab 10
is applied); a policy `$SERVICE-dify-api-latency`.

*Verified on `Odoo_CloudRun`, Group 14; not re-run on Dify.*

#### Explore further

- Set `min_instance_count = 0` and re-apply: the uptime check is removed. That is deliberate — a
  check against a scale-to-zero service either reports it down while it sleeps or keeps it warm
  and silently bills it as always-on.
- Change `health_check_config.path` and re-apply: the live liveness probe does not change.

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself, so
  an external check would fail forever while the service is healthy.
- `/health` proves the API process is up; it does not prove Celery is working. Watch for
  documents stuck in *Queuing* in a knowledge base instead.
- `request_latencies` with the default `ALIGN_MEAN` is rejected by Cloud Monitoring — use an
  `ALIGN_PERCENTILE_*` aligner.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/health" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/health"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** see exactly what Dify is told about Redis, and understand which settings change
> the server and which only change what the app is told.

**You will:** read the injected Redis variables and the URLs Dify's start-up script builds from
them · change the port and watch Celery lose its broker · restore it.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM
co-hosts Redis).

> **More than one Dify per tenant.** On the tenant's shared Redis every deployment gets its own block of
> databases (`RAD_REDIS_DATABASE` is the first one), and Dify keeps its data in the first and its Celery
> queues in the second, so two Dify sites do not take each other's tasks. If that variable is missing
> on a site — an older Redis server, or a Redis of your own — Dify uses databases 0 and 1: do not
> let two Dify sites share such a server.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `true` | **No** | Enables Redis as the Dify Celery task queue backend and cache store. Required for Dify's background task processing (LLM inference, document indexing). When true and no redis_host is provided, defaults to the NFS server IP. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server. Only used when enable_redis is true. Leave blank to default to the NFS server IP address. Override with an external Redis host such as a Memorystore instance for production. (e.g., '10.0.0.5', 'redis.example.internal') |
| `redis_port` | `"6379"` | Yes | TCP port of the Redis server. Only used when enable_redis is true. Must match the port configured on the Redis instance. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

Dify reads `REDIS_HOST`, `REDIS_PORT` and `REDIS_PASSWORD`. Its start-up script builds
`EVENT_BUS_REDIS_URL` (the site's first Redis database) and `CELERY_BROKER_URL` and `CELERY_BACKEND`
(the second) from those at every start, adding the password when there is one: yours from `redis_auth`,
or the one the platform gives for the tenant's shared Redis (`RAD_REDIS_PASSWORD`). Both reach the
container as a Secret Manager reference — never as plain text. The foundation also injects
`REDIS_URL`, which Dify does not read.

#### Step 1 — Read the baseline

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" \
  | grep -A2 -E "REDIS_|CELERY_|EVENT_BUS|NFS_SERVER_IP"
```

Expect `REDIS_HOST` equal to `NFS_SERVER_IP`, `REDIS_PORT` 6379, `REDIS_PASSWORD` empty (it is filled only by `redis_auth`), and
Celery and event-bus URLs on that host. (These are the values in the revision; the start-up
script rebuilds the URLs from the same parts.)

#### Step 2 — Configure and apply

```hcl
enable_redis = true
redis_port   = "6380"     # changes only what Dify is told; the Redis server still listens on 6379
```

**Update**. A new API revision starts (~2 min).

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "REDIS_PORT|CELERY_BROKER_URL"
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 \
  | grep -i -E "redis|celery|connection refused"
```

Expect `REDIS_PORT` 6380 and a broker URL with port 6380; the worker logs connection errors,
because nothing listens there. `/health` still answers 200 — a Redis fault does not fail Dify's
health check, which is why it goes unnoticed.

*Verified on `App_CloudRun`, Group 21; not re-run on Dify.*

#### Explore further

- Set `enable_redis = true`, `redis_host = ""` and `enable_nfs = false` in a project with no
  discoverable NFS server: the plan fails, because there is no host to fall back to.

#### Watch out for

- `redis_port` and `redis_auth` describe the server; they do not change it. The password of the
  tenant's shared Redis is handled by the platform. Use `redis_auth` only with a Redis you
  run with authentication, via `redis_host`.
- Dify needs Redis: `enable_redis = false` leaves the Celery and event-bus URLs empty.

#### Revert

```hcl
redis_port = "6379"
redis_auth = ""
```

---

### Lab 22 — VPC Service Controls & Audit Logging (Group 22)

> **Objective:** enable detailed audit logging, and request a VPC-SC perimeter while checking honestly whether one was created.

**You will:** turn on DATA_READ/DATA_WRITE/ADMIN_READ audit logs and read the project config back · request a dry-run VPC-SC perimeter · compare what you asked for with the module's outputs.
**Time:** 20–30 min · **Cost:** yes — detailed audit logs increase Cloud Logging volume · **Prerequisites / external setup:** **[External setup required]** for VPC-SC: the project must belong to a GCP **organisation**, the deployer needs org-level Access Context Manager rights, a folder-nested project needs `organization_id`, and `admin_ip_ranges` must be non-empty. Audit logging needs nothing external. In RAD-managed projects the VPC-SC fields are hidden.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Enables VPC Service Controls perimeter enforcement for this deployment. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. When empty, subnets are auto-discovered from the VPC network. |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. Set to false to actively enforce the perimeter. |
| `organization_id` | `""` | Yes | GCP Organization ID for the VPC-SC Access Context Manager policy. Auto-discovered from the project when empty. |
| `enable_audit_logging` | `false` | **No** | Enables detailed Cloud Audit Logs for all supported GCP services in the project. |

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

*Verified on `App_CloudRun`, Group 22; not re-run on Dify.*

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

5. **Re-run a database job** when credentials and database drift apart (for example after a password-length change): `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Init jobs with `execute_on_apply = true` also re-run on every **Update**.

6. **Take a backup before risky changes**: `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Open a database session** for inspection or maintenance. The shared instance is usually private-IP only, so use **Cloud SQL Studio** in the console (database and user `$SERVICE` with hyphens as underscores, password from `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). If the instance has a public IP, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` also works.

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
- **200 but the app is broken:** the API's `/health` answers 200 even when Redis, the vector store or the bucket is unreachable. Exercise the feature: sign in, run a chat, index a document.
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the
  DB password secret exists and is accessible to the service account, and the init job completed. `password authentication failed` after an apply that touched `database_password_length` means the secret and the database diverged — re-run `$SERVICE-db-create`. A following `pg_hba.conf … no encryption` line is psql's non-SSL retry, not a TLS problem.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  If you supplied `initialization_jobs` without `db-init`, the database setup no longer runs.
- **Console loads but every action fails:** the browser cannot reach the API at `CONSOLE_API_URL` — check the API's ingress and IAP (Lab 5) and Cloud Armor (Lab 10).
- **Documents stay in *Queuing*:** the Celery worker is not running or cannot reach Redis — see Lab 4 (`cpu_always_allocated`, `min_instance_count`) and Lab 21.
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use `/health` (Lab 14). No uptime check at all: the service scales to zero.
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
| Lab 6 | Secret `lab-api-key` you created | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 9 | Local `01-create.sql` / `02-insert.sql` files (the bucket copies go with the bucket) | delete locally |
| Lab 5 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 2 | An extra role granted to the **shared** `cloudrun-sa-…` account | `gcloud projects remove-iam-policy-binding` |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 22 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### Dify-specific notes for Tasks 3–6

- **Two services.** Every command in Tasks 3–5 that names `$SERVICE` covers the API; repeat it
  for `$SERVICE-web` when the console is the problem (`gcloud run services logs read
  "$SERVICE-web" …`).
- **Upgrading Dify.** Change `application_version` (Lab 3); the console and the API move together.
  Dify migrates its database on the API's first start; take a backup first (Lab 7).
- **Background work stops when idle.** With the defaults (`min_instance_count = 0`,
  `cpu_always_allocated = false`) the Celery worker and beat in the API container run only while
  requests keep an instance alive. Turn both on for knowledge-base work (Lab 4).
- **Not deployed by this module:** the Dify sandbox. Code and Template steps in workflows fail at run
  time; set `CODE_EXECUTION_ENDPOINT` through `environment_variables` (Lab 6) only if you run a
  sandbox yourself.
- **Tear-down.** Deleting the deployment drops Dify's database (apps, conversations, users and the
  embeddings), the `SECRET_KEY` secret and `gcs-$SERVICE-storage`. Take an export first (Lab 7) and
  keep the matching `SECRET_KEY` value with it.

## Appendix — Group 0 platform-wiring variables

**Not passed to the foundation by this module, so inert here** whatever the table below says:
`cron_jobs`, `additional_services` (the module supplies its own `web` service),
`postgres_extensions` and `enable_postgres_extensions` (the Dify configuration fixes `vector`),
`container_image` and `container_resources`.

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Used by the platform to enforce deployment ordering. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Used for documentation and platform service visibility. Metadata only. |
| `credit_cost` | `175` | **No** | Number of platform credits consumed when this module is deployed. Used by the platform billing system. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. If true, users must have sufficient credits to deploy this module. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Set to true to make it publicly listed in the catalogue; false restricts it to authorised users only. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources in the destination project. Must be granted the Owner role in the target project. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for the Binary Authorization policy. Not referenced — setting this variable has no effect on deployment in this application module. |
| `max_revisions_to_retain` | `7` | Yes | Maximum number of Cloud Run revisions to keep after each deployment. Not referenced — setting this variable has no effect on deployment in this application module. |
| `db_host_env_var_name` | `""` | Yes | Extra env var for the host — on Cloud Run this is the instance's **private IP**, not the socket path. |
| `db_user_env_var_name` | `""` | Yes | Extra env var for the user. |
| `db_name_env_var_name` | `""` | Yes | Extra env var for the database name. |
| `db_port_env_var_name` | `""` | Yes | Extra env var for the port. |
| `service_url_env_var_name` | `""` | Yes | Extra env var for the service URL (`CLOUDRUN_SERVICE_URL`). |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs triggered by Cloud Scheduler. Not referenced — setting this variable has no effect on deployment in this application module. |
| `additional_containers` | `[]` | Yes | In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). Use for sidecars the app must reach over a non-HTTP/loopback protocol that Cloud Run service-to-service cannot carry, e.g. a MongoDB the app connects to at 127.0.0.1:27017. The main (ingress) container starts after every sidecar whose startup_tcp_port is set. mount_nfs mounts the shared Filestore volume (requires enable_nfs=true) at nfs_mount_path, e.g. for a database data dir. Example: [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | Separate Cloud Run services named `$SERVICE-<name>`. Their URL is injected into the main container as `<NAME>_URL` (or `output_env_var_name`). Default ingress is internal-only. |
| `application_database_name` | `"crappdb"` | Yes | **Inert.** The database is always named after `$SERVICE` (hyphens → underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inert.** The user is always named after `$SERVICE`. |
| `application_description` | see `variables.tf` | Yes | Description recorded on the Cloud Run service. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Human-readable name for the platform UI and dashboards. |
| `backup_file` | `"backup.sql"` | **No** | A bare **filename** — the module builds `gs://gcs-$SERVICE-backups/<file>` itself. |
| `container_build_config` | see `variables.tf` | Yes | Dockerfile path/content, context, `build_args`, target repo, `base_image` for the custom build. |
| `container_image` | `""` | Yes | Image URI for `prebuilt` (required then — plan-time check), or the mirroring source. |
| `container_image_source` | `"custom"` | Yes | `custom` builds the sample app with Cloud Build; `prebuilt` deploys `container_image` as-is. |
| `container_resources` | see `variables.tf` | Yes | CPU/memory limits (optional `cpu_request`, `mem_request`). |
| `db_password_env_var_name` | `""` | Yes | Extra env var holding the password (same secret as `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Yes | Same as above for MySQL plugins. |
| `enable_postgres_extensions` | `false` | Yes | Validation only when deploying `App_CloudRun` directly — extensions are installed only when a wrapper module supplies them. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for an initialization or database setup job execution to finish before it aborts. Bounds the provisioners that run jobs via `gcloud run jobs execute --wait`, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own task timeout times (max_retries + 1), plus a margin. |
| `module_writable_secret_ids` | `{}` | Yes | Secret Manager secret IDs where the workload SA needs secretVersionAdder (write) access. Set by app modules whose post-install hooks write values back to SM. Leave empty when deploying standalone. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install in the application database after provisioning. Requires enable_mysql_plugins = true and a MySQL database_type. Common plugins: 'audit_log' (audit logging for compliance), 'validate_password' (password strength enforcement). Verify plugin availability for your specific MySQL version in Cloud SQL before enabling. Not referenced — the plugin list is derived from the application module configuration (local.selected_module.mysql_plugins) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `network_name` | `""` | Yes | VPC to attach to; empty = discover the `Services_GCP` network. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name used on the revision. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database after provisioning via a Cloud Run job. Requires enable_postgres_extensions = true and a PostgreSQL database_type. Common extensions: 'postgis' (geospatial), 'uuid-ossp' (UUID generation), 'pg_trgm' (trigram text search), 'pgcrypto' (cryptographic functions). Not referenced — the extension list is derived from the application module configuration (local.selected_module.postgres_extensions) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `prereq_subnet_cidr_override` | `""` | **No** | Primary subnet CIDR of the **inline** VPC (standalone mode only). Empty = a unique /24 derived per deployment. Ignored on a `Services_GCP` foundation, so this lab does not change it. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for an inline instance (standalone only). |
| `sql_instance_name` | `""` | **No** | Target a specific instance instead of discovery. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Dify as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size the Dify API, keep its Celery worker running between requests, remove cold starts, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of the Dify API |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | Reschedule the backup, take one on demand, and walk through a restore |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against the app database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front the Dify API with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | Add a bucket and a GCS Fuse mount, prove a file survives a new revision, and see why the NFS share carries Redis |
| Lab 12 — Database Backend | Find the app's database and credentials and run an automatic password rotation end to end |
| Lab 13 — Initialization Jobs | Chain your own initialization job after Dify's `db-init` |
| Lab 14 — Observability & Health | Tune the Dify API's probes, create an uptime check and a latency alert |
| Lab 21 — Redis Cache | See which Redis variables Dify is given, how its Celery URLs are built, and what a wrong port does |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
