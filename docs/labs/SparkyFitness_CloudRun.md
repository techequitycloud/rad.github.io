---
title: "SparkyFitness on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy SparkyFitness on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# SparkyFitness on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/SparkyFitness_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 40–50 minutes, most of it waiting for the first
deploy and the backend image build; each feature lab 10–40 minutes; every lab end to end about
7–8 hours.

SparkyFitness is a self-hosted family food, fitness, water and health tracker: a React web app
served by nginx in front of a Node.js/Express API on PostgreSQL. The **SparkyFitness on Cloud
Run** module runs both halves in **one multi-container Cloud Run v2 service** (gen2):

- the **frontend** (`codewithcj/sparkyfitness:<application_version>`, prebuilt and mirrored into
  Artifact Registry) is the main, ingress container on port 80. Its nginx serves the web app and
  reverse-proxies `/api`, `/uploads`, `/mcp` and `/health-data` to the backend;
- the **backend** runs as an in-pod **sidecar** on port 3010, reached by nginx at
  `http://127.0.0.1:3010`. Its image is a thin custom build `FROM
  codewithcj/sparkyfitness_server` that adds TLS to the app's three PostgreSQL connection pools,
  because on Cloud Run the backend reaches Cloud SQL over the private IP and Cloud SQL refuses
  unencrypted TCP there. Cloud Run sidecars have no Foundation build pipeline, so the wrapper
  builds this image itself with Cloud Build, under a tag derived from the Dockerfile and
  `application_version`.

The SparkyFitness-specific pieces come from the shared SparkyFitness application configuration:
the backend's environment (`SPARKY_FITNESS_*`), the `db-init` job that creates the admin
database role with `CREATEDB CREATEROLE` and the database, and three generated secrets —
`SPARKY_FITNESS_API_ENCRYPTION_KEY`, `BETTER_AUTH_SECRET` and `SPARKY_FITNESS_APP_DB_PASSWORD`.
The backend applies its own database migrations on every start and creates a second,
limited-privilege role (`app_db_user`) itself. Everything else — networking, secrets, jobs,
backups, security and monitoring — comes from the App_CloudRun foundation. All SparkyFitness
state that the module persists lives in PostgreSQL.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not
SparkyFitness's tracking features. It is many labs in one: everyone deploys and verifies a
baseline, then you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  signing in for the first time. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). This module's groups do not follow the foundation's numbering: Groups
  5 and 7 are SparkyFitness's own settings (application options and SMTP). After the baseline
  the labs are independent of each other and can be run in any order. Each states its
  objective, time, cost and prerequisites, then walks you through configure → apply → verify →
  explore → revert.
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
| Task 1 | 1 | Deploy SparkyFitness with defaults, sign in, and find every resource it created | 40–50 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run SparkyFitness as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the dashboard and service description, and move both SparkyFitness images to a pinned release, tracing the backend rebuild and new revision | 15–20 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size the backend's memory, remove cold starts, split traffic between revisions, and see which sizing fields the wrapper ignores | 30–40 min | Yes (always-on instance) | None |
| [Lab 5](#lab-5--module-settings-group-5) | 5 | Close self-registration, name an administrator, and set the backend's log level and time zone | 15–20 min | No | None |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--module-settings-group-7) | 7 | Send password-reset and notification email through your SMTP provider, with the password in Secret Manager | 20 min | No | **[External setup required]** an SMTP account |
| [Lab 8](#lab-8--ingress-vpc--iap-group-8) | 8 | Control who can reach the `run.app` URL and put Google sign-in in front of SparkyFitness | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 9](#lab-9--backup--maintenance-group-9) | 9 | Reschedule the database backup, take one on demand, and see how a restore works | 20–30 min | Low | None |
| [Lab 10](#lab-10--cicd--github-integration-group-10) | 10 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 11](#lab-11--custom-initialisation--sql-group-11) | 11 | Stage ordered SQL scripts in a bucket and have the module run them against the SparkyFitness database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 12](#lab-12--cloud-storage--nfs-group-12) | 12 | Add a bucket and a GCS Fuse mount, see which container gets it, and learn what SparkyFitness keeps outside PostgreSQL | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 13](#lab-13--database-backend-group-13) | 13 | Find SparkyFitness's database and credentials, see which settings really name them, and run an automatic password rotation end to end | 30–40 min | Low | None |
| [Lab 14](#lab-14--cloud-armor-domains--artifact-registry-group-14) | 14 | Front SparkyFitness with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 15](#lab-15--initialization-jobs--health-checks-group-15) | 15 | Read SparkyFitness's `db-init` job, add a job of your own, and see that it runs next to `db-init` | 20–25 min | Negligible | None |
| [Lab 16](#lab-16--observability--health-group-16) | 16 | Read the probes the wrapper fixes on both containers, create an uptime check on `/`, and add a custom alert policy | 20 min | Small | None |
| [Lab 17](#lab-17--redis-cache-group-17) | 17 | See exactly which Redis variables the module injects (SparkyFitness does not use them), and how setting `redis_auth` changes them | 15 min | No | None |
| [Lab 18](#lab-18--vpc-service-controls--audit-logging-group-18) | 18 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy SparkyFitness from the RAD platform, sign in as administrator, and locate every resource
  it provisions — including the backend sidecar and the image the module builds for it.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Recognise the settings this module shows but does not use, and which of the two containers a
  setting reaches.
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
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including everything in the feature labs — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` and `python3` on your workstation.

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

Task 1 adds `SERVICE`, `SERVICE_URL`, `DB_SECRET` and `SQL_INSTANCE`.

A helper used in several labs prints the environment of **both** containers, because the
frontend and the backend receive different variables:

```bash
show_env() {   # usage: show_env NAME_REGEX
  gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "
import json,re,sys
pat=re.compile(sys.argv[1])
for c in json.load(sys.stdin)['spec']['template']['spec']['containers']:
    print('--', c.get('name','(main)'), c['image'])
    for e in c.get('env',[]):
        if pat.search(e['name']):
            print('  ', e['name'], '=', e.get('value','<secret ref>'))
" "$1"
}
```

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **SparkyFitness (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then mirrors the
   frontend image into Artifact Registry, builds the backend image with Cloud Build
   (`sparkyfitness-backend:<hash>` in the shared repository; skipped if an image with that tag
   already exists), creates the database password and the three SparkyFitness secrets, and runs
   the one-shot jobs: the foundation's `db-create`, then SparkyFitness's `db-init` (it creates
   the admin role with `CREATEDB CREATEROLE` and the database). Cloud Run jobs finish before the
   service is created. Finally the service starts: the backend sidecar first (the frontend waits
   until port 3010 accepts connections), and on that first start the backend applies its
   migrations and creates the limited-privilege `<database user>_app` role. First deploys take roughly
   **20–35 minutes**; Cloud SQL creation dominates when `Services_GCP` is being created too.

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~sparkyfitness" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"; echo "SQL: $SQL_INSTANCE"
   ```

   If you changed `application_name`, filter on that name instead of `sparkyfitness`.

The baseline with defaults: one service, scale to zero (`min_instance_count = 0`), at most two
instances, request-based CPU billing. The frontend container is fixed at 0.5 vCPU / 512 MiB with
a TCP startup probe on port 80 and no liveness probe; the backend sidecar gets 1 vCPU and
`memory_limit` (1 GiB) with a TCP startup probe on port 3010. The Cloud SQL socket is mounted at
`/cloudsql` on the frontend container only, which does not use it (see Lab 4). The NFS share is
mounted at `/mnt/nfs` (`enable_nfs = true`) on both; the backend keeps photos there (see Lab 12). No application bucket is
created (`storage_buckets = []`); the foundation's `gcs-$SERVICE-backups` bucket holds database
exports. Redis is off.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The Google Cloud project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm the web app is served. `/` is the frontend's nginx and needs no sign-in:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # expect 200
   ```

   In the 2026-09-08 record the frontend answered **200** with the real app markup, while the
   backend API answered **401** on `/` — the backend is not meant to be opened in a browser.
   A 200 here proves only that nginx is up. The backend's own health endpoint is
   `/api/health` (the path its image's health check and the module's probe defaults use), and
   nginx forwards `/api` to the sidecar; the test records do not say what that path returned
   through the public URL, so treat it as a check to try, not a known answer. The first sign-in
   below is the step that proves the backend and the database work.

2. See both containers and what each was told (secret values are shown only as references):

   ```bash
   show_env 'SPARKY_FITNESS_(SERVER|FRONTEND|DB_|APP_DB|DISABLE|ADMIN)|BETTER_AUTH|NGINX|^DB_HOST$'
   ```

   Expected, in two blocks. The frontend (the Artifact Registry copy of
   `codewithcj/sparkyfitness`) has `SPARKY_FITNESS_SERVER_HOST = 127.0.0.1`,
   `SPARKY_FITNESS_SERVER_PORT = 3010`, `NGINX_RATE_LIMIT = 5r/s` and
   `SPARKY_FITNESS_FRONTEND_URL = https://<service>-<project-number>.<region>.run.app` — the
   wrapper computes that URL at plan time, because Cloud Run does not substitute variables in env
   values. The sidecar (`…/sparkyfitness-backend:<hash>`) has the same `SPARKY_FITNESS_FRONTEND_URL`,
   `SPARKY_FITNESS_DB_HOST` = the Cloud SQL **private IP** (not the socket — the TLS patch in its
   image is what lets that connection succeed), `SPARKY_FITNESS_DB_NAME` and
   `SPARKY_FITNESS_DB_USER` equal to the service name with hyphens as underscores (not
   `sparkyfitness_db`/`sparky`), `SPARKY_FITNESS_APP_DB_USER` empty (the start script fills it in),
   `SPARKY_FITNESS_DISABLE_SIGNUP = false`, and `SPARKY_FITNESS_DB_PASSWORD`,
   `SPARKY_FITNESS_APP_DB_PASSWORD`, `BETTER_AUTH_SECRET` as secret references.

3. Open `$SERVICE_URL` in a browser and **sign in** as `admin@example.com` (or your `admin_email`)
   with the generated password:

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~sparkyfitness.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   This is the real end-to-end check, because it goes through nginx to the backend and PostgreSQL.
   Change the password, record one entry (a food or water log) and reload the page to see it come
   back. The account is an administrator.

   **Registration is closed on a new site.** To let other people register, set
   `registration = "open"` (Lab 5).

4. See what else the baseline created:

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~sparkyfitness OR name~$SERVICE" --format="value(name)"
   # the DB password plus …-sparkyfitness-api-encryption-key, …-better-auth-secret, …-app-db-password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"   # gcs-$SERVICE-backups
   gcloud artifacts docker images list "$(gcloud artifacts repositories list --project="$PROJECT" \
     --format='value(name)' --limit=1)" --include-tags 2>/dev/null | grep -i sparkyfitness
   ```

   **Never rotate `SPARKY_FITNESS_API_ENCRYPTION_KEY` or `BETTER_AUTH_SECRET` casually.** The
   first is the key SparkyFitness encrypts stored integration credentials with; the second signs
   sessions. Replacing the first makes those stored values unreadable; replacing the second
   signs everyone out.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> SparkyFitness as its own least-privilege service account inside a shared project.

**You will:** add support users and labels · switch the runtime identity to a dedicated service
account · read how the optional IAM-deny fence works and why it needs organisation-level access.
**Time:** 20–25 min · **Cost:** none · **Prerequisites / external setup:** the fence needs
`roles/iam.denyAdmin` and `roles/resourcemanager.tagAdmin`, and `iam.denyAdmin` can only be
granted at **organisation** (or folder) scope — a project Owner alone cannot enable it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users granted IAM access and monitoring alert notifications. |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources created by this module. |
| `dedicated_service_account_id` | `""` | **No** | Run this application as its OWN service account (this account ID, 6-30 characters: lowercase letters, digits and hyphens) instead of the tenant-shared cloudrun-sa-&lt;tenant>. The dedicated account gets only the network, Cloud SQL client and logging roles project-wide, plus access to this application's own secrets, buckets and jobs, so it cannot read other applications' secrets and they cannot read its. Use it for any application that runs instructions influenced by untrusted input, such as an AI agent. Empty keeps the shared account. Switching a running deployment can break an app that relied on the shared account's project-wide grants. |
| `fence_enabled` | `false` | **No** | Fences this application off inside a shared project: its secrets, buckets, service and jobs are tagged, and an IAM deny policy lets only its own service account and fence_administrators reach them, so the tenant-shared account loses its project-wide access to them. Requires dedicated_service_account_id. The deployer needs roles/resourcemanager.tagAdmin and roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Email addresses of people who may still reach this application's fenced resources when fence_enabled is on: whoever deploys it, and break-glass administrators. (e.g., ['admin@example.com']) |

#### Step 1 — Configure

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "fitness" } # lowercase keys/values
dedicated_service_account_id = "sparkyfitness-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: sparkyfitness-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~sparkyfitness-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# SparkyFitness still starts under the new identity: a new revision becomes ready only once the
# backend has read its secrets and reached the database, then sign in again in the browser
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(status.conditions[0].status)"   # True
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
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
  it in a quiet period. Clearing it moves SparkyFitness back to the shared account.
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

### Lab 3 — Application Identity (Group 3)

> **Objective:** change how the application is named and versioned, and trace a version bump through to a new image and revision.

**You will:** set a display name and description · bump `application_version` and watch a new build and revision roll out · confirm which name must never change.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"sparkyfitness"` | **No** | Internal identifier for the application. Must be lowercase with no spaces. (e.g., 'sparkyfitness') |
| `display_name` | `"SparkyFitness"` | Yes | Human-readable name shown in the platform UI. |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. |
| `application_version` | `"latest"` | Yes | SparkyFitness release to run, as an exact tag of its image. 'latest' means the tested release 'v1.14.1', so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. The same tag is used for the frontend and the backend image; tags start with 'v'. |

**What each setting really does in this module.**

- `application_version` is the tag of **both** upstream images: the frontend is deployed as
  `codewithcj/sparkyfitness:<version>` (mirrored into Artifact Registry), and the backend sidecar
  is built `FROM codewithcj/sparkyfitness_server:<version>` (the `SPARKYFITNESS_SERVER_VERSION`
  build argument). A change gives the backend a new content-derived tag, so the wrapper runs a
  new Cloud Build and Cloud Run creates a new revision.
- `display_name` becomes the title of the monitoring dashboard; `description` is written to the
  Cloud Run service's description. Neither changes a resource name.
- `application_name` is part of every resource name (service, jobs, secrets, buckets); it is not
  flagged update-safe for that reason.

#### Step 1 — Configure

```hcl
display_name        = "SparkyFitness (lab)"                 # dashboard title
description         = "SparkyFitness lab deployment"       # Cloud Run service description
application_version = "<a release tag published for both images>"   # was "latest"; v-prefixed upstream
```

Pick a tag that exists for **both** `codewithcj/sparkyfitness` and
`codewithcj/sparkyfitness_server` on Docker Hub; the variable's description notes that tags
start with `v`; a bare `X.Y.Z` does not exist.

#### Step 2 — Apply

**Update** with advanced mode. The frontend image is mirrored at the new tag, the backend image
is rebuilt by Cloud Build (several minutes) under a new tag, and a new revision rolls out. On its
first start the backend applies any new migrations. Nothing is destroyed.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Both container images follow application_version (the backend through its new hash tag)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; [print(c.get('name','(main)'), c['image']) for c in json.load(sys.stdin)['spec']['template']['spec']['containers']]"

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description on the service, title on the dashboard
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep -i "SparkyFitness (lab)"

# The backend build the wrapper ran
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Then sign in again: your account and the entry from Task 2 are still there, because they live in
Cloud SQL, not in either container.

#### Explore further

- Re-apply with the *same* version: the backend tag is unchanged, so the wrapper skips the build
  ("Backend sidecar image already present") and no backend change rolls out.
- With `latest`, both images use the tested release `v1.14.1`. To confirm what is running,
  read the digest from the revision (`gcloud run revisions describe <rev> --project="$PROJECT" --region="$REGION" --format=yaml | grep -i digest`).

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded in
  every resource name; a change creates a new service, database and secrets — including a new
  `SPARKY_FITNESS_API_ENCRYPTION_KEY` — and orphans the old ones.
- A tag that exists for only one of the two images fails the mirror or the backend build; the
  running revision keeps serving.
- The backend's migrations do not run backwards; take an export (Lab 9) before changing the
  version.

#### Revert

```hcl
display_name        = "SparkyFitness"
description         = "SparkyFitness - self-hosted family food, fitness, water, and health tracker"
application_version = "latest"     # triggers another backend build
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size the two SparkyFitness containers, remove cold starts, and roll out safely
> with traffic splitting — and learn which runtime fields this module does not use.

**You will:** raise the backend's memory · keep one instance warm · allow a third instance · tag
and split traffic between revisions · confirm that `cpu_limit` changes nothing.
**Time:** 30–40 min · **Cost:** yes — `min_instance_count = 1` keeps an instance (1.5 vCPU across
the two containers) alive around the clock, and with `cpu_always_allocated = true` it is billed
as always-on · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run services are deployed. Set to false to provision supporting infrastructure only. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit for the SparkyFitness backend container. (e.g., '1000m') |
| `memory_limit` | `"1Gi"` | Yes | Memory limit for the SparkyFitness backend container. (e.g., '1Gi', '2Gi') |
| `cpu_always_allocated` | `false` | Yes | When true, the container keeps its CPU between requests (instance-based billing). Default false: CPU only while a request is served, which costs less. SparkyFitness runs timed jobs inside the container; with the default they pause between requests and run late or not at all. For work on time, set this to true and min_instance_count to 1; that costs an always-running container. |
| `min_instance_count` | `0` | Yes | Minimum number of instances. 0 scales to zero when idle (default). |
| `max_instance_count` | `2` | Yes | Maximum number of instances. (e.g., 2) |
| `container_port` | `3010` | Yes | TCP port that the SparkyFitness backend (codewithcj/sparkyfitness_server) listens on inside its in-pod sidecar container. Defaults to 3010 — do not change unless the upstream image changes it. |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended). |
| `timeout_seconds` | `3600` | Yes | Maximum request duration in seconds. Increase for long export operations. Valid range: 0–3600. |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar enabling Unix socket connections to Cloud SQL. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Cloud Run service resource. |
| `enable_image_mirroring` | `true` | Yes | Mirrors container images into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. SparkyFitness's bundled frontend nginx serves plain HTTP/1.1, so use 'http1'. 'h2c' sends HTTP/2 to the container, which the HTTP/1.1 nginx rejects. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Path inside the container for the Cloud SQL Auth Proxy socket. |
| `traffic_split` | `[]` | Yes | Traffic allocation across Cloud Run revisions for canary deployments. All entries must sum to 100. Leave empty for latest revision only. |

**What each setting really does in this module.** The service has two containers, and the
wrapper fixes most of their sizing itself:

- `cpu_limit` is **not used.** The frontend is fixed at `500m` / `512Mi` in the wrapper, and the
  backend sidecar's CPU is fixed at `1000m`; the value passed into the SparkyFitness
  configuration is overwritten before it reaches either container.
- `memory_limit` **is** the backend sidecar's memory.
- `min_instance_count`, `max_instance_count`, `cpu_always_allocated`, `timeout_seconds`,
  `execution_environment`, `traffic_split`, `service_labels` and `service_annotations` apply to
  the whole service as usual.
- `container_port` is only the port of the backend's TCP startup probe. nginx is wired to
  `127.0.0.1:3010` by a fixed `SPARKY_FITNESS_SERVER_PORT = 3010`, so changing this field does not
  move the backend; it only points the probe at a port nothing listens on.
- `enable_cloudsql_volume` and `cloudsql_volume_mount_path` mount the Cloud SQL socket into the
  **frontend** container, which never opens a database connection. The backend always connects
  to the instance's private IP (`SPARKY_FITNESS_DB_HOST`) with TLS, so these two fields have no
  effect on SparkyFitness.
- `enable_image_mirroring` mirrors the frontend image into Artifact Registry. The backend image
  is built into Artifact Registry regardless.

#### Step 1 — Configure

```hcl
cpu_limit            = "2000m"   # deliberately changed: see Verify (nothing moves)
memory_limit         = "2Gi"     # the backend sidecar's memory
min_instance_count   = 1         # no cold start for the first visitor
max_instance_count   = 3
service_labels       = { tier = "fitness" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "
import json,sys; s=json.load(sys.stdin)
a=s['spec']['template']['metadata'].get('annotations',{})
print('minScale', a.get('autoscaling.knative.dev/minScale'), 'maxScale', a.get('autoscaling.knative.dev/maxScale'))
for c in s['spec']['template']['spec']['containers']:
    print(c.get('name','(main)'), c['resources']['limits'])"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export | grep -E "tier:|lab/owner"
```

Expected: `minScale 1`, `maxScale 3`; the frontend still at `cpu 500m, memory 512Mi`; the backend
at `memory 2Gi` but **`cpu 1000m`** — the `cpu_limit` change went nowhere, although the apply was
green. Then confirm an instance stays warm: wait 20 minutes without traffic and time a request.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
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
  REVISION entry without `revision`, fail the plan. Note that SparkyFitness's own
  `SPARKY_FITNESS_FRONTEND_URL` stays the main `run.app` URL, so sign in through that one.
- Try `min_instance_count = 4` with `max_instance_count = 3` to see the plan-time validation.

#### Watch out for

- SparkyFitness runs timed jobs inside the container. With `cpu_always_allocated = false` (the
  default) they pause between requests and run late or not at all. For work on time, set it to
  `true` **and** keep `min_instance_count = 1`; that costs an always-running container.
- The gen2 environment enforces a 512 MiB floor; keep `memory_limit` at 512Mi or more.
- Do not change `container_port` — see above; the revision would fail its startup probe.
- `min_instance_count = 1` is what makes an uptime check possible (Lab 16); returning to 0
  removes it.

#### Revert

```hcl
cpu_limit            = "1000m"
memory_limit         = "1Gi"
min_instance_count   = 0
max_instance_count   = 2
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Reverting creates one more revision and stops the always-on billing.

---

### Lab 5 — Module settings (Group 5)

> **Objective:** run SparkyFitness the way you intend to operate it — registration closed, a named administrator, the right log level and time zone — and read each setting back from the backend container.

**You will:** close self-registration · make your account an administrator · raise the log
level and set the time zone · see where each value lands, and which container receives it.
**Time:** 15–20 min · **Cost:** none · **Prerequisites / external setup:** the
account of Task 2 (its email goes into `admin_email`).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `app_db_user` | `""` | Yes | Name of the limited database role the site works with. Leave empty: each site gets a role of its own, named after its database user. A site that already uses sparky_app keeps it. The backend creates the role at start; its password is generated. |
| `registration` | `"auto"` | Yes | Who can create an account. 'auto': closed on a new site; an existing site keeps its setting. 'closed': nobody registers. 'open': everybody who knows the address can register. |
| `disable_signup` | `false` | Yes | When true, nobody can register, whatever 'registration' says. |
| `admin_email` | `""` | Yes | First administrator of a new site (admin@example.com if empty). On an existing site, the account with this address becomes administrator at each start; set it only after that account exists. |
| `public_api_docs` | `false` | Yes | When true, makes the Swagger API docs (/api/api-docs) publicly accessible without login (SPARKY_FITNESS_PUBLIC_API_DOCS). |
| `allow_private_network_cors` | `false` | Yes | Allow CORS requests from private network address ranges (ALLOW_PRIVATE_NETWORK_CORS). Only enable on a private/self-hosted network — never on shared/public hosting. |
| `log_level` | `"ERROR"` | Yes | Backend logging level (SPARKY_FITNESS_LOG_LEVEL). One of DEBUG, INFO, WARN, ERROR. |
| `timezone` | `"Etc/UTC"` | Yes | Backend timezone (TZ), a TZ database name. (e.g., 'America/New_York', 'Etc/UTC') |

**Where these go.** Every setting in this group becomes a plain environment variable of the
**backend sidecar** only (the names are in the table); the frontend container receives none of
them. They are read when the backend starts, so each change takes effect through the new
revision the apply creates. `app_db_user` names a role the **backend** creates in the database at
start-up; the foundation's `db-init` does not create it. Unlike the main database role, this
name is used exactly as written — it is not prefixed with the tenant or service name.

#### Step 1 — Configure

```hcl
registration    = "closed"                    # "open" lets everybody register
admin_email     = "<the address of your account>"
log_level       = "INFO"                      # ERROR by default; INFO shows request handling
timezone        = "Europe/London"             # any TZ database name
public_api_docs = false                       # leave the API docs behind login
```

#### Step 2 — Apply

**Update**. One new revision; the backend restarts with the new environment and, on start,
grants administrator rights to `admin_email`. About 3 minutes.

#### Step 3 — Verify

*Code only* — this group is SparkyFitness's own configuration and no reference module exercises
it; the delivery into the container is the same plain-environment path verified on
`App_CloudRun`.

```bash
show_env 'SPARKY_FITNESS_(DISABLE_SIGNUP|ADMIN_EMAIL|LOG_LEVEL|PUBLIC_API_DOCS|APP_DB_USER)|^TZ$|ALLOW_PRIVATE'
```

Expect the new values in the **backend** block and none of these names in the frontend block.
Then check the behaviour, not just the variable:

- In a private browser window, try to register a second account: registration is refused.
- Sign in with the `admin_email` account: the administrator settings are now available to it.
- With `log_level = "INFO"`, the backend writes more lines per request; read them with
  `gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50`.

These behaviours come from SparkyFitness itself and were not measured on this module.

#### Explore further

- Set `public_api_docs = true` and open `$SERVICE_URL/api/api-docs` signed out; set it back
  afterwards — the API reference is then readable by anyone with the URL.
- List the database roles in **Cloud SQL Studio** (Lab 13): you will find both the foundation's
  role (named after the service) and the `<database user>_app` role the backend created.

#### Watch out for

- **On a site that has accounts, `admin_email` must name one that already exists.** Only on a new
  site does the start script create it (`admin@example.com` if empty). Leaving it at `""` still emits `SPARKY_FITNESS_ADMIN_EMAIL` as an empty variable.
- **Leave `app_db_user` empty.** Roles in Cloud SQL belong to the whole instance, so each site gets a
  role named after its own database user. Two sites with the same name cannot share it: the second
  one does not start.
- Do not rename `app_db_user` on a running deployment: the backend starts using a new role and
  the old one is left in the database.
- `allow_private_network_cors = true` is for self-hosted private networks; on a public `run.app`
  URL it only widens what browsers may call.

#### Revert

```hcl
registration    = "auto"      # stays closed on a site made with this version
admin_email     = ""
log_level       = "ERROR"
timezone        = "Etc/UTC"
public_api_docs = false
```

---

### Lab 6 — Environment Variables & Secrets (Group 6)

> **Objective:** deliver configuration and credentials to the container the right way, and see the module protect a credential you put in the wrong place.

**You will:** add plain environment variables · reference an existing Secret Manager secret · watch a credential-named plain variable get converted into a secret · add a custom service annotation and service labels.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** create one secret (Step 1).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision. Use for non-sensitive SparkyFitness configuration. |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of env var name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created before proceeding. Valid range: 0–300. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. (e.g., '2592000s' for 30 days) |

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
show_env '^(LOG_LEVEL|LAB_PASSWORD|API_KEY)$'
# frontend: LOG_LEVEL plain; LAB_PASSWORD and API_KEY as <secret ref>
# backend:  LOG_LEVEL plain; API_KEY as <secret ref>; LAB_PASSWORD in PLAIN TEXT (see below)

# The secret the module created for LAB_PASSWORD
gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())"

# The service account was granted access to your secret
gcloud secrets get-iam-policy lab-api-key --project="$PROJECT" --format="table(bindings.role,bindings.members)"

# Annotation and labels
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(metadata.annotations,metadata.labels)" | grep -E "lab.example.com|tier"
```

On the **frontend** container `LAB_PASSWORD` became a secret reference, as on every module. On
the **backend sidecar** it did not: this wrapper hands the backend its own copy of
`environment_variables` as plain sidecar values, which bypass the foundation's
credential-detection step, so `LAB_PASSWORD = not-a-real-secret` is readable by anyone who can
describe the service. **On this module, put every credential in `secret_environment_variables`**
— those reach both containers as secret references. Both variables in `environment_variables`
reach both containers; SparkyFitness reads only the backend's.

#### Explore further

- Reference a secret that does not exist (`{ MISSING = "no-such-secret" }`) and read the failure — referenced secrets must exist before deployment.
- Change `secret_rotation_period` to `"604800s"` (7 days) and check `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Try `"604800"` without the `s` to see the plan-time format check.
- Name a variable `SMTP_PASSWORD_SECRET_NAME`: names like `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` and `*_PUBLIC_KEY` are deliberately left as plain text.

#### Watch out for

- A `run.googleapis.com/…` key in `service_annotations` fails the apply — those are system annotations.
- Secret values are read at **instance start**; adding a new secret version does not reach running instances until a new instance starts.
- `secret_rotation_period` only schedules a notification. Without `enable_auto_password_rotation` (Lab 13) nothing is rotated.

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Module settings (Group 7)

> **Objective:** let SparkyFitness send email (password resets and notifications) through your SMTP provider, with the password kept in Secret Manager.

**You will:** store the SMTP password as a secret · turn SMTP on and point it at your provider ·
read the `SPARKY_FITNESS_EMAIL_*` variables back from the backend · send a test password-reset
email.
**Time:** 20 min · **Cost:** none on Google Cloud (your provider may charge) · **Prerequisites /
external setup:** **[External setup required]** an SMTP account (host, port, username, password
and an allowed sender address).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `smtp_enabled` | `false` | Yes | Enable SMTP email sending for password resets and notifications. When true, set smtp_host/port/user/from and supply SPARKY_FITNESS_EMAIL_PASS via secret_environment_variables. |
| `smtp_from` | `""` | Yes | Default sender email address (SPARKY_FITNESS_EMAIL_FROM). (e.g., 'noreply@example.com') |
| `smtp_host` | `""` | Yes | SMTP server hostname (SPARKY_FITNESS_EMAIL_HOST). (e.g., 'smtp.sendgrid.net') |
| `smtp_port` | `587` | Yes | SMTP server port (SPARKY_FITNESS_EMAIL_PORT). (e.g., 587 for STARTTLS, 465 for implicit TLS) |
| `smtp_user` | `""` | Yes | SMTP authentication username (SPARKY_FITNESS_EMAIL_USER). |
| `smtp_secure` | `true` | Yes | Use implicit TLS for the SMTP connection (SPARKY_FITNESS_EMAIL_SECURE). |

**How it is wired.** With `smtp_enabled = false` none of the `SPARKY_FITNESS_EMAIL_*` variables
exist. With `true`, the module adds `SPARKY_FITNESS_EMAIL_HOST`, `_PORT`, `_SECURE`, `_USER` and
`_FROM` to the backend sidecar's environment. The module has **no password field**: you supply
`SPARKY_FITNESS_EMAIL_PASS` yourself through `secret_environment_variables` (Group 6), which the
backend sidecar inherits as a secret reference. `smtp_secure` is implicit TLS — use `true` with
port 465 and `false` with 587 (STARTTLS). The defaults pair `smtp_secure = true` with
`smtp_port = 587`, which contradicts that pairing; set both deliberately.

#### Step 1 — Configure

Create the password secret (a user-managed replica in your region):

```bash
printf '%s' '<your-smtp-password>' | gcloud secrets create sparkyfitness-smtp-pass --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
smtp_enabled = true
smtp_host    = "<smtp.your-provider.example>"
smtp_port    = 587
smtp_secure  = false                       # STARTTLS on 587; use true with 465
smtp_user    = "<your-smtp-username>"
smtp_from    = "<noreply@your-domain>"
secret_environment_variables = { SPARKY_FITNESS_EMAIL_PASS = "sparkyfitness-smtp-pass" }   # Group 6
```

#### Step 2 — Apply

**Update**. The service account is granted access to your secret and a new revision rolls out
(~3 min).

#### Step 3 — Verify

*Code only* — SMTP was not exercised by either test record or by a reference module; the
secret delivery it relies on is verified on `App_CloudRun`, Group 5 there.

```bash
show_env 'SPARKY_FITNESS_EMAIL_'
```

Expect the five plain `SPARKY_FITNESS_EMAIL_*` values and `SPARKY_FITNESS_EMAIL_PASS = <secret ref>`
in the **backend** block. Then sign out, use **Forgot password** on the login page with your
account's address, and check the inbox; failures appear in the backend log:

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 | grep -i -E "mail|smtp"
```

#### Explore further

- Raise `log_level` to `DEBUG` (Lab 5) while testing, then put it back.

#### Watch out for

- Do not put the SMTP password in `environment_variables`: on this module the backend receives
  that map as **plain text** (see Lab 6).
- Many providers block outbound port 25; use 587 or 465.

#### Revert

```hcl
smtp_enabled                 = false
secret_environment_variables = {}
```

Then delete the secret: `gcloud secrets delete sparkyfitness-smtp-pass --project="$PROJECT"`.

---

### Lab 8 — Ingress, VPC & IAP (Group 8)

> **Objective:** control which networks can reach SparkyFitness's `run.app` URL and require a
> Google sign-in before anyone sees the SparkyFitness login page.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the
Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Controls which traffic sources reach the Cloud Run service. Use 'all' for public access. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Controls outbound traffic routing through the VPC. |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy to require Google identity authentication. |
| `iap_authorized_users` | `[]` | Yes | Users or service accounts granted access through IAP. |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. |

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
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/` returns 200.

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  now returns **403**, while a browser signed in as an authorised user reaches the SparkyFitness login.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave SparkyFitness reachable by
  nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends SparkyFitness's outbound calls (SMTP and any external
  service the backend calls) through Cloud NAT. Check the service still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; a page served by
  SparkyFitness's nginx = the request reached the app.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a sign-in in front of SparkyFitness; SparkyFitness still requires its own login behind it.
- With IAP on, open registration (`registration = "open"`, Lab 5) is reachable only by the users you
  authorise.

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

### Lab 9 — Backup & Maintenance (Group 9)

> **Objective:** schedule database backups, take one on demand, and know how to restore one.

**You will:** change the backup schedule and retention · run an on-demand backup and find the file · see how a restore works, and which key it needs.
**Time:** 20–30 min · **Cost:** low (bucket storage) · **Prerequisites / external setup:** none. A restore (Step 4) needs a second deployment.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated database backup. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Days to retain backup files. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Runs the job `$SERVICE-backup-import` during the apply, restoring `backup_file` into an **empty** database. It refuses a database that already has tables. |
| `backup_source` | `"gcs"` | **No** | Source for backup import: 'gcs' or 'gdrive'. |
| `backup_format` | `"sql"` | Yes | Format of the backup file. (e.g., 'sql') |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

**What a restore reads.** This wrapper forwards `backup_file` correctly: the import reads
`gs://gcs-$SERVICE-backups/<backup_file>`. Nothing stages a sample dump for SparkyFitness (the
foundation's own `backup.sql` is shipped only with its sample app), so the file must be one you
put there. The `backup_uri` field shown in older configurations is not used (Appendix).

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Step 2 — Apply

**Update**. Updates the Cloud Scheduler job and the backup job's retention setting (~2 min).

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"
```

Expect `30 4 * * *`, a single lifecycle rule that only clears `unfinished-backups/` after 2 days
(the 21 days are applied by the backup job: from its next run it removes archives in `backups/`
older than that and keeps the newest three), and a new dump file in the backups bucket.

#### Step 4 — A restore, if you need one

A backup made by this module holds the database **and** the shared disk with the uploaded photos. A backup can only be restored into an **empty** database; on a site that already has data the import stops and changes nothing. So restore into a new deployment, and keep the old one until you have checked the result.

**The key is not in the backup.** SparkyFitness stores the credentials of connected services (AI and food data providers, device accounts) under the key `SPARKY_FITNESS_API_ENCRYPTION_KEY`. The new site has to get it at its **first** deployment; on a site that exists the setting changes nothing. With another key the import stops before it changes anything. The output `data_key_secrets` of the old deployment names the secret; read the value with `gcloud secrets versions access latest --secret="<name>" --project="$PROJECT"`.

1. Find the newest backup file: `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Create a second deployment with **another `application_name`**, the `application_version` of the old
   site and `deploy_application = false`. This makes the empty database and the backups bucket, but does
   not start SparkyFitness.
   Give it the old key now:

   ```hcl
   restore_data_keys = { SPARKY_FITNESS_API_ENCRYPTION_KEY = "<the old key>" }
   ```

3. Copy the file from bucket to bucket (that way it keeps its note about the key). `<NEW_SERVICE>` is the service name of the new
   deployment:
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Update the new deployment. The job `<NEW_SERVICE>-backup-import` restores the backup before SparkyFitness starts:

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Sign in with an account of the **old** site, and check your entries and a photo. The old site's
   passwords apply, the administrator's too; the password in the new site's secret does not.
6. Set `enable_backup_import = false` and update once more. The restored data stays.

*These steps are read from the code; the restore was not run on SparkyFitness.*

#### Explore further

- Download the export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) and list what is inside (`tar tzf <file>`): `database.sql`, and the photos under `nfs_files/uploads/`.
- Trigger the scheduled path instead of the job: `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.

#### Watch out for

- An import never replaces the data of a running site: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Set `enable_backup_import = false` and update again.
- `backup_file` is a filename, not a URI. A missing file fails the import job, and the apply with it.
- The backup contains the database and the shared disk, so the uploaded photos are in it (Lab 12).
- An import that fails with `password authentication failed` usually means the database password
  and secret have diverged (Lab 13, `database_password_length`); re-run `$SERVICE-db-create`.

#### Revert

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 10 — CI/CD & GitHub Integration (Group 10)

> **Objective:** switch Binary Authorization on for the service, see what it does and does not do, and understand (or run) the GitHub-driven build and Cloud Deploy promotion pipeline.

**You will:** enable Binary Authorization and read the setting back from the service and its siblings · see a plan-time guard on the Cloud Deploy toggles · *(external)* connect a GitHub repository and build on push · *(external)* promote a release through dev → staging → prod.
**Time:** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Cost:** none (Cloud Deploy stages add services) · **Prerequisites / external setup:** **[External setup required]** for CI/CD only — a GitHub repository you control and either a Personal Access Token (scopes `repo`, `admin:repo_hook`) or a Cloud Build GitHub App installation ID. Binary Authorization needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger for automated deployments. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository. (e.g., 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Yes | GitHub Personal Access Token for Cloud Build authentication. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced Cloud Build trigger configuration. |
| `enable_cloud_deploy` | `false` | **No** | Switches CI/CD to a managed Google Cloud Deploy pipeline. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of Cloud Deploy pipeline stages. Removing a stage from the list deletes the database and the buckets of that stage. |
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

### Lab 11 — Custom Initialisation & SQL (Group 11)

> **Objective:** run your own ordered SQL scripts against the app database as part of a deployment.

**You will:** stage two interdependent scripts in a bucket · run them through the module's job · prove they ran in lexicographic order with the app user's privileges.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket holding your `.sql` files — this lab uses the `gcs-$SERVICE-media` bucket from Lab 12; re-create it from Lab 12 Step 1 if you reverted, or use any bucket in the project.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket during provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket name containing SQL scripts. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix in the GCS bucket for SQL scripts. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as root database user. |

#### Step 1 — Configure

Stage two scripts where the second depends on the first, so the wrong order would fail loudly:

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-media/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-media"   # paste the real bucket name ($SERVICE expanded)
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
- Do not create tables SparkyFitness's own migrations will later want: the backend migrates its
  schema on every start. Keep lab objects in clearly named tables such as `lab_order`.

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket/path; apply. Delete the staged files: `gcloud storage rm "gs://gcs-$SERVICE-media/sqlscripts/**"`. The `lab_order` table stays in the database.

---

### Lab 12 — Cloud Storage & NFS (Group 12)

> **Objective:** add buckets and a GCS Fuse mount, see which container the mounts land in, and
> understand what SparkyFitness actually keeps outside PostgreSQL.

**You will:** add a bucket and mount it · read back which container got the mounts · do a
write-restart-read on the mount · see why the default NFS share holds nothing of
SparkyFitness's.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; no reference test exercised them on this module.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after database password rotation before restarting the service. |
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions any additional application GCS buckets. |
| `storage_buckets` | `[]` | **No** | Additional GCS buckets to provision for the application. |
| `enable_nfs` | `true` | **No** | Provisions a shared network folder (NFS) for shared storage. Required when no external redis_host is provided. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Container path for the NFS mount. (e.g., '/mnt/nfs') |
| `nfs_instance_name` | `""` | **No** | Existing NFS GCE VM name. Leave empty to auto-discover or create one. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the NFS GCE VM when auto-creating. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |
| `gcs_volumes` | `[]` | **No** | GCS Fuse volume mounts inside the container. |
| `manage_storage_kms_iam` | `false` | **No** | Creates a CMEK KMS keyring and enables CMEK encryption on storage buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | Enables CMEK encryption of container images in Artifact Registry. |

**What this group does in this module.**

- **The two rotation settings belong with the database** — they are the foundation's automatic
  password rotation, placed in this group on this module's form. Lab 13 runs them end to end.
- **GCS mounts land on the frontend container only.** The backend sidecar, where SparkyFitness's
  code runs, gets the NFS share but no GCS mount.
- **The shared disk holds the uploaded files.** Photos are in `/mnt/nfs/uploads`, and backups made
  inside the app in `/mnt/nfs/app-backups`. Everything else (foods, logs, measurements) is in
  PostgreSQL. With `enable_nfs = false` these files stay inside the container and are lost at every
  restart; the plan shows a warning.

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-media` and rolls a new revision with the extra volume. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# Which container has which mount
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "
import json,sys
for c in json.load(sys.stdin)['spec']['template']['spec']['containers']:
    print(c.get('name','(main)'), [(m['name'], m['mountPath']) for m in c.get('volumeMounts',[])])"
```

Expect the frontend to list `/mnt/gcs-media`, the NFS volume at `/mnt/nfs` and `/cloudsql`, and
the backend to list none of them.

**Write-restart-read on the mount.** Cloud Run has no shell, so write through the bucket and read
back after a new revision:

```bash
echo "lab $(date)" | gcloud storage cp - "gs://gcs-$SERVICE-media/lab.txt"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-media/lab.txt"
```

The object survives the new revision because it lives in the bucket. That proves the mount and
bucket, not SparkyFitness: SparkyFitness does not use this path. (The next **Update** removes the
`LAB_RESTART` variable again; that is harmless.)

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(default_kms_key)"`.

#### Watch out for

- Removing an entry from `storage_buckets` deletes that bucket and its contents
  (`force_destroy` defaults to true).
- Do not turn `enable_nfs` off on a site in use: the photos stay behind on the shared disk, and new
  ones are lost at every restart.

#### Revert

```hcl
storage_buckets = []
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-media` and its object.

---

### Lab 13 — Database Backend (Group 13)

> **Objective:** find SparkyFitness's database and credentials, see which settings really name them, and rotate the database password automatically without breaking the app.

**You will:** read the `SPARKY_FITNESS_DB_*` variables the backend connects with · confirm that
`db_name` and `db_user` do not name anything · enable automatic password rotation (Group 12
fields) and run it end to end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) ·
**Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine. SparkyFitness requires PostgreSQL. |
| `db_name` | `"sparkyfitness_db"` | Yes | Name of the PostgreSQL database to create. Mapped to SPARKY_FITNESS_DB_NAME. (e.g., 'sparkyfitness_db') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"sparky"` | Yes | PostgreSQL admin/migration user. Upstream docs describe this role as the 'super user for DB initialization and migrations' — the backend connects with it on every boot to run its own migrations. Mapped to SPARKY_FITNESS_DB_USER. (e.g., 'sparky') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | **No** | Length of the generated database password. Valid range: 16–64. WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |

**What each setting really does in this module.**

- The database and its admin role are named by the foundation after the service
  (`$SERVICE` with hyphens as underscores), and that is what the backend receives as
  `SPARKY_FITNESS_DB_NAME` and `SPARKY_FITNESS_DB_USER`. **`db_name` and `db_user` are not used** —
  despite their descriptions, no `sparkyfitness_db` database or `sparky` role is created.
- The wrapper sets the foundation's alias names itself (`SPARKY_FITNESS_DB_HOST`, `_PORT`,
  `_NAME`, `_USER`, `_PASSWORD`), because those are the names SparkyFitness reads. The
  foundation's `db_*_env_var_name` fields are therefore fixed on this module (Appendix); you
  cannot add your own aliases.
- `SPARKY_FITNESS_DB_HOST` is the instance's **private IP**, always. On Cloud Run the
  foundation's host alias never carries the socket path, which is why the backend image patches
  TLS into its connection pools.
- `database_type` must stay PostgreSQL; the `db-init` script and the backend are PostgreSQL-only.

#### Step 1 — Configure

```hcl
enable_auto_password_rotation  = true    # Group 12 on this module's form
rotation_propagation_delay_sec = 90      # Group 12
```

#### Step 2 — Apply

**Update**. Adds the rotation job, dispatcher service, Eventarc trigger and a dedicated rotator
service account (~4 min). No new revision of SparkyFitness is needed.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# What the backend connects with
show_env 'SPARKY_FITNESS_DB_|^DB_(HOST|IP|NAME|USER)$'
gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)" | grep -i sparky
```

Expect `SPARKY_FITNESS_DB_HOST` equal to `DB_IP` (a private address), `SPARKY_FITNESS_DB_NAME`
and `SPARKY_FITNESS_DB_USER` equal to the service name with underscores, and
`SPARKY_FITNESS_DB_PASSWORD` a secret reference. The database list shows the service-named
database and no `sparkyfitness_db`.

Now rotate the password end to end:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Expect `=== Rotation complete. New=… Old=… ===` and a new `ENABLED` version with the previous one
`DISABLED`. Instances read the password at start-up, so prove a **fresh** instance uses the new
one: apply an **Update** with a harmless change (for example `environment_variables = { ROTATION_CHECK = "1" }`),
then sign in to SparkyFitness and record an entry. A successful sign-in after the new revision
starts is the end-to-end proof; a backend that cannot authenticate fails its start and the
revision never becomes ready.

Only the foundation's admin role is rotated. The limited role's password comes from the
separate `SPARKY_FITNESS_APP_DB_PASSWORD` secret, which this rotation does not touch.

#### Explore further

- Rotation also runs on its own schedule: `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.
- Open **Cloud SQL → your instance → Cloud SQL Studio**, sign in to the service-named database as
  the service-named user with the password from
  `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`, and list the
  tables the backend's migrations created, and the roles in `pg_roles`.

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** It writes a new
  password to Secret Manager and destroys the old version while the database still holds the old
  password. Recover by re-running the idempotent database job:
  `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`.
  Use `enable_auto_password_rotation` to change passwords.
- **Do not change `database_type` on a running deployment.** `NONE` removes the database the
  backend cannot run without.
- The backend needs its admin role to keep `CREATEROLE` (granted by `db-init`): it creates the
  limited role itself on every start, and without that attribute every start fails with
  `permission denied to create role`.

#### Revert

```hcl
enable_auto_password_rotation  = false
rotation_propagation_delay_sec = 90
```

The rotation job, dispatcher, trigger and rotator account are removed; the database keeps the
most recent password, which matches the latest secret version.

---

### Lab 14 — Cloud Armor, Domains & Artifact Registry (Group 14)

> **Objective:** put SparkyFitness behind a global HTTPS load balancer with a web application
> firewall, optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
SparkyFitness on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
on CDN.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables Cloud Armor WAF fronted by a Global HTTPS Load Balancer. |
| `admin_ip_ranges` | `[]` | Yes | IP CIDR ranges permitted for administrative access. |
| `application_domains` | `[]` | Yes | Custom domain names for the Cloud Armor Load Balancer. |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer. |
| `max_images_to_retain` | `7` | Yes | Maximum container images to keep in Artifact Registry. 0 to disable. |
| `delete_untagged_images` | `true` | Yes | Automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which container images are eligible for deletion. 0 to disable.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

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

# SparkyFitness through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**.

#### Explore further

- **Custom domain:** create an `A` record for `fitness.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["fitness.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Check CDN behaviour with `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` on repeated
  requests; what nginx marks cacheable decides what the CDN keeps.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- **SparkyFitness still believes it lives at the `run.app` URL.** `SPARKY_FITNESS_FRONTEND_URL` is
  fixed by the wrapper to the computed `run.app` address and is not changed by Cloud Armor or
  `application_domains`; the backend uses it as its own public address (for example in links it
  builds and the origins it trusts). Whether sign-in through the load-balancer hostname works
  with that value was not tested. The backend's `SPARKY_FITNESS_EXTRA_TRUSTED_ORIGINS` (empty by
  default) can be set through `environment_variables` if it does not.
- The uptime check (Lab 16) moves to the load-balancer hostname when Cloud Armor is on.
- Do not combine CDN with IAP (Lab 8).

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

### Lab 15 — Initialization Jobs & Health Checks (Group 15)

> **Objective:** see what runs before SparkyFitness starts, add a job of your own, and see that it runs next to SparkyFitness's own `db-init`.

**You will:** read the deployed `db-init` job and its script · add a job of your own and see it run
before the service · see what the list replaces · restore the default.
**Time:** 20–25 min · **Cost:** negligible · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Cloud Run jobs executed during deployment to initialise the application. Defaults to a single db-init job (creates the admin role/database) — SparkyFitness's backend runs its own migrations (and self-heals the limited-privilege app_db_user role) on every boot, so no separate migrate job is needed. |

**How the list works on this module.** Empty (the default) means the SparkyFitness
configuration's own `db-init` job: `postgres:15-alpine` running SparkyFitness's `db-init.sh`,
which creates the admin role with `CREATEDB CREATEROLE`, the database, and the schema grants.
The foundation's `db-create` job runs as well. **Your own jobs run next to it.** Only a job
that is itself named `db-init` replaces it, so choose another name: a new site would otherwise
lack the admin role it needs. The probes, uptime check and alerts are in Group 16 on this module (Lab 16).

#### Step 1 — Read what runs today

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
gcloud run jobs describe "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; c=json.load(sys.stdin)['spec']['template']['spec']['template']['spec']['containers'][0]; print(c['image']); print(' '.join(c.get('args',[]))[:400])"
```

Expect `postgres:15-alpine` and a script containing `ALTER ROLE … CREATEDB CREATEROLE`. Reading
the deployed job is the only reliable check here: a job with the same name but the foundation's
sample content would plan and apply just as cleanly.

#### Step 2 — Configure

```hcl
initialization_jobs = [
  { name = "lab-hello", image = "busybox:1.36", command = ["sh", "-c"],
    args = ["echo lab-hello ran"], execute_on_apply = true },
]
```

#### Step 3 — Apply

**Update**. `lab-hello` is created next to `db-init` and executed before the service is
updated (~3 min).

#### Step 4 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-lab-hello\"" \
  --project="$PROJECT" --limit=5 --format="value(textPayload)"          # expect: lab-hello ran
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                # still 200
```

Expect `$SERVICE-lab-hello` next to `$SERVICE-db-init`.

#### Explore further

- Set `execute_on_apply = false` on `lab-hello`: the job is still created, but the apply no
  longer runs it; run it yourself with `gcloud run jobs execute "$SERVICE-lab-hello" --project="$PROJECT" --region="$REGION" --wait`.

#### Watch out for

- **Never name a job of your own `db-init`.** Without
  SparkyFitness's `db-init` the admin role lacks `CREATEROLE`, and the backend fails every start
  with `permission denied to create role`.
- Cloud Run Jobs need at least 1 vCPU / 512Mi; init jobs complete before the service is updated
  on Cloud Run.

#### Revert

```hcl
initialization_jobs = []
```

The `lab-hello` job is deleted; SparkyFitness's `db-init` stays.

---

### Lab 16 — Observability & Health (Group 16)

> **Objective:** read the probes SparkyFitness really runs with, get an uptime check that pages
> you, and add your own metric alert — and see that this group's four probe fields change nothing.

**You will:** read the live probes on both containers · change a probe field and watch nothing
move · create an uptime check on `/` · add a request-volume alert.
**Time:** 20 min · **Cost:** small (uptime check; an always-on instance is required — see
below) · **Prerequisites:** `min_instance_count >= 1` (Lab 4) for the uptime check, and
`support_users` (Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Startup probe for the SparkyFitness backend (port 3010). The backend's own Dockerfile HEALTHCHECK confirms a real, unauthenticated HTTP GET /api/health endpoint — this probe targets the backend sidecar (via startup_tcp_port/inherit_app_env wiring in sparkyfitness.tf); the frontend main container gets its own TCP probe override in sparkyfitness.tf. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe for the SparkyFitness backend (port 3010, /api/health). |
| `startup_probe_config` | see `variables.tf` | Yes | Alternative startup probe configuration. Takes precedence over startup_probe when both are set. |
| `health_check_config` | see `variables.tf` | Yes | Alternative liveness probe configuration. Takes precedence over liveness_probe when both are set. |
| `uptime_check_config` | see `variables.tf` | **No** | Google Cloud Monitoring uptime check configuration. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

**What the probe fields really do in this module: nothing.** The wrapper replaces the
frontend's probes with its own fixed values — a TCP startup probe on port 80 (every 5 s, up to 20
failures) and no liveness probe — so nginx is ready as soon as it listens, whether or not the
backend is still migrating. The backend sidecar gets the foundation's fixed TCP startup probe on
`container_port` (3010); the frontend starts only after that probe passes. None of
`startup_probe`, `liveness_probe`, `startup_probe_config` or `health_check_config` reaches either
container, whatever their descriptions say, and there is no HTTP `/api/health` probe anywhere in
the revision. `uptime_check_config` and `alert_policies` are live.

#### Step 1 — Configure

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "sparkyfitness-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {           # deliberately changed: see Verify (nothing moves)
  enabled = true, type = "HTTP", path = "/api/health"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

The uptime check uses `/` because the 2026-09-08 record measured the frontend answering 200
there. The variable's default path, `/api/health`, is the backend's health endpoint reached
through nginx; whether it answers 200 through the public URL was not recorded.

#### Step 2 — Apply

Creates the uptime check, its failure alert (when `support_users` is set) and your alert policy.
About 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# The probes on each container — unchanged by the liveness_probe edit
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "
import json,sys
for c in json.load(sys.stdin)['spec']['template']['spec']['containers']:
    print(c.get('name','(main)'), 'startup=', c.get('startupProbe'), 'liveness=', c.get('livenessProbe'))"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: the frontend has a `tcpSocket` startup probe on port 80 and `liveness= None`; the
backend has a `tcpSocket` startup probe on 3010 and no liveness probe; an uptime check
`$SERVICE-uptime-check` on `/` against the service host (or the load-balancer hostname if Lab 14
is applied); a policy `$SERVICE-sparkyfitness-request-volume`. In the Console,
**Monitoring → Uptime checks** shows the check passing within a few minutes.

#### Explore further

- Set `min_instance_count = 0` and re-apply: the uptime check is removed. That is deliberate — a
  check against a scale-to-zero service either reports it down while it sleeps or keeps it warm
  and silently bills it as always-on.
- Point the uptime check at `/api/health` and see whether it passes; that answers the open
  question above for your deployment.

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself, so
  an external check would fail forever while the service is healthy.
- A passing uptime check on `/` proves only that nginx answers; it does not prove the backend or
  the database is up.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/api/health" }
alert_policies      = []
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

Restore `liveness_probe` to its default too, for tidiness — it has no effect either way.

---

### Lab 17 — Redis Cache (Group 17)

> **Objective:** see exactly what the module tells the application about Redis, and how setting a password changes it.

**You will:** read the injected Redis variables · change the port · set `redis_auth` and observe what is added and what is removed.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Enables the Foundation's generic Redis wiring (REDIS_HOST/PORT/URL env vars). SparkyFitness does not natively use Redis — left available as a generic Foundation capability for future backend versions. |
| `redis_host` | `""` | Yes | Hostname or IP of the Redis server. Leave blank to use the NFS server IP (default). Use a Memorystore instance for production. |
| `redis_port` | `"6379"` | Yes | TCP port of the Redis server. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty for unauthenticated instances. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

#### Step 1 — Configure

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Step 2 — Apply

**Update**. Creates the Redis auth secret and a new revision (~2 min).

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

Read the variables before and after:

```bash
show_env '^REDIS_|^NFS_SERVER_IP$' 
```

| `redis_auth` | Injected |
|---|---|
| `""` (baseline) | `REDIS_HOST` = NFS VM IP, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379` |
| set | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` as a secret reference — **no `REDIS_URL`** |

`REDIS_HOST` equals `NFS_SERVER_IP` when `redis_host` is empty — check both in the same output.

#### Explore further

- Set `enable_redis = true`, `redis_host = ""` and `enable_nfs = false` in a project with no discoverable NFS server: the plan fails, because there is no host to fall back to.

#### Watch out for

- An app that reads only `REDIS_URL` loses its Redis configuration the moment you set `redis_auth`; such an app must build the URL itself from `REDIS_HOST`, `REDIS_PORT` and `REDIS_AUTH`.
- `redis_port` and `redis_auth` describe the server; they do not change it. Setting them wrong yields an app that cannot connect while the deploy succeeds.
- **SparkyFitness does not use Redis.** With `enable_redis = true` the variables are injected into
  both containers (the backend inherits the foundation's infrastructure variables), and nothing
  reads them. Keep `enable_redis = false`; run this lab only to see the foundation's behaviour.

#### Revert

```hcl
redis_port = "6379"
redis_auth = ""
```

`REDIS_URL` returns and the auth secret is deleted.

---

### Lab 18 — VPC Service Controls & Audit Logging (Group 18)

> **Objective:** enable detailed audit logging, and request a VPC-SC perimeter while checking honestly whether one was created.

**You will:** turn on DATA_READ/DATA_WRITE/ADMIN_READ audit logs and read the project config back · request a dry-run VPC-SC perimeter · compare what you asked for with the module's outputs.
**Time:** 20–30 min · **Cost:** yes — detailed audit logs increase Cloud Logging volume · **Prerequisites / external setup:** **[External setup required]** for VPC-SC: the project must belong to a GCP **organisation**, the deployer needs org-level Access Context Manager rights, a folder-nested project needs `organization_id`, and `admin_ip_ranges` must be non-empty. Audit logging needs nothing external. In RAD-managed projects the VPC-SC fields are hidden.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Enables VPC Service Controls perimeter enforcement. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. |
| `organization_id` | `""` | Yes | GCP Organization ID for the VPC-SC Access Context Manager policy. |
| `enable_audit_logging` | `false` | **No** | Enables detailed Cloud Audit Logs for all GCP services in the project. |

#### Step 1 — Configure

```hcl
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true              # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 14 on this form; VPC-SC skips when empty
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

3. **Update the application version** by changing the version input via **Update** on the deployment details page; the frontend image is mirrored at the new tag, the backend image is rebuilt, and a new revision rolls out. See Lab 3.

4. **Manage secrets, storage, and jobs:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Re-run a database job** when credentials and database drift apart (for example after a password-length change): `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Init jobs with `execute_on_apply = true` also re-run on every **Update**.

6. **Take a backup before risky changes**: `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 9).

7. **Open a database session** for inspection or maintenance. The shared instance is usually private-IP only, so use **Cloud SQL Studio** in the console (database and user `$SERVICE`, password from `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). If the instance has a public IP, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` also works.

8. **Mind regional quotas.** An always-on service holds Cloud Run CPU quota 24/7. Scale down with `min_instance_count = 0` through **Update**; never use `gcloud run services update --scaling=0`, which pins the service to zero instances permanently while still reporting `Ready`.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from the CLI or the Logs Explorer:

   Both containers log to the same service; filter on `labels.container_name` in Logs Explorer
   to separate nginx's access log from the backend's own lines.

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
   / memory utilisation. The module creates CPU and memory alert policies when monitoring is configured (`support_users`, `alert_policies` or an uptime check). An **uptime check** exists only if you enabled it **and** the service keeps at least one instance warm (Lab 16); confirm it is green under Monitoring → Uptime checks, and review Alerting → Policies.

3. **Audit trail** — with `enable_audit_logging = true` (Lab 18), data-access entries for secrets and KMS appear under **Logging → Logs Explorer** with `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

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
- **404 with no container logs:** read the page title (Lab 8) — the app's 404, Google's 404 (missing `run.invoker` or a front-end-owned path like `/healthz`), or the ingress 404 (`404 Page not found`). Check `gcloud run services get-iam-policy "$SERVICE" …` for `allUsers` before suspecting the app.
- **200 but the app is broken:** `/` is answered by the frontend's nginx and stays 200 while the backend is failing. Sign in, or read the backend's log lines, before calling the deployment healthy.
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the
  DB password secret exists and is accessible to the service account, and the init job completed. `password authentication failed` after an apply that touched `database_password_length` means the secret and the database diverged — re-run `$SERVICE-db-create`. A following `pg_hba.conf … no encryption` line is psql's non-SSL retry, not a TLS problem.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  If a job of your own is named `db-init`, it has replaced the built-in one.
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use `/` (Lab 16). No uptime check at all: the service scales to zero.
- **Uploaded files missing after a restart:** check that `enable_nfs = true` (Lab 12). Versions of this module before this fix kept them inside the container, where every restart removed them; those files cannot be recovered. The entries in PostgreSQL are unaffected.
- **WAF probes still return 200:** Cloud Armor rules take 5–10 minutes to take effect after the apply (Lab 14).
- **Plan fails on IAP, the fence, or a feature combination:** read the message — these guards fire before anything is changed (Labs 8, 2, 14).
- **Image build or mirror failed:** review Cloud Build history for the failed build's
  log under Cloud Build → History.
- **403 / permission errors:** verify the runtime service account's IAM roles and
  that all referenced secrets exist in Secret Manager. With a fence on, an identity outside `fence_administrators` is denied by design.
- **Backend fails every start with `pg_hba.conf rejects connection … no encryption`:** the backend
  is running an image without the module's TLS patch — for example a hand-pushed upstream image.
  The wrapper builds the patched image under a tag derived from its Dockerfile and
  `application_version`; check the sidecar's image in Lab 3's Verify step.
- **Backend fails every start with `permission denied to create role`:** the admin role lacks
  `CREATEROLE`. Re-run SparkyFitness's `db-init`
  (`gcloud run jobs execute "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --wait`);
  if that job does not exist, you supplied `initialization_jobs` (Lab 15).
- **The new revision never becomes ready and the frontend never starts:** the frontend waits for
  the backend's TCP probe on `container_port`. Read the backend's log lines for a migration or
  database error, and check `container_port` is still `3010` (Lab 4).
- **Backend build failed:** the wrapper's own Cloud Build (`sparkyfitness-backend`) runs during the
  apply; read it under Cloud Build → History. A tag that exists for the frontend but not for
  `codewithcj/sparkyfitness_server` fails here.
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
| Lab 7 | Secret `sparkyfitness-smtp-pass` you created | `gcloud secrets delete sparkyfitness-smtp-pass --project="$PROJECT"` |
| Lab 11 | Local `01-create.sql` / `02-insert.sql` files (the bucket copies go with the bucket) | delete locally |
| Lab 8 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 14 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 10 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Task 1 | `sparkyfitness-backend:<hash>` images in the **shared** Artifact Registry repository (built by the wrapper, not tracked as module images) | `gcloud artifacts docker images delete` for each tag, if you want them gone |
| Lab 18 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

**SparkyFitness and teardown.** Delete removes the service-named database and its admin role, but
the `<database user>_app` role is created by the backend, not by Terraform, and is instance-wide, so it
may remain on the shared Cloud SQL instance. Take an export first (Lab 9) if you want the data.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Metadata only. |
| `credit_cost` | `75` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `cron_jobs` | `[]` | Yes | **Inert.** Declared but not forwarded by this wrapper. |
| `additional_containers` | `[]` | Yes | In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). Use for sidecars the app must reach over a non-HTTP/loopback protocol that Cloud Run service-to-service cannot carry, e.g. a MongoDB the app connects to at 127.0.0.1:27017. **Inert here:** the wrapper passes its own list (the SparkyFitness backend) and ignores this variable. |
| `additional_services` | `[]` | Yes | **Inert.** The wrapper passes an empty list and ignores this variable. |
| `application_database_name` | `"crappdb"` | Yes | **Inert.** The database is always named after `$SERVICE` (hyphens → underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inert.** The user is always named after `$SERVICE`. |
| `application_description` | see `variables.tf` | Yes | **Inert.** Not forwarded; the service description comes from `description` (Lab 3). |
| `application_display_name` | `"App_CloudRun Application"` | Yes | **Inert.** Not forwarded; the dashboard title comes from `display_name` (Lab 3). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY` (only when `Services_GCP` has not configured the policy). |
| `container_build_config` | see `variables.tf` | Yes | **Inert.** Not forwarded; the backend build uses `SparkyFitness_Common/scripts/Dockerfile`. |
| `container_image` | `""` | Yes | **Inert.** The frontend image is fixed to `codewithcj/sparkyfitness:<application_version>`. |
| `container_image_source` | `"custom"` | Yes | **Inert.** The wrapper always passes `prebuilt` for the frontend; the backend image is built by the wrapper itself. |
| `container_resources` | see `variables.tf` | Yes | **Inert.** Not forwarded; the frontend is fixed at 500m/512Mi and the backend uses `memory_limit` (Lab 4). |
| `db_password_env_var_name` | `""` | Yes | Additional environment variable name to expose the database password secret alongside the standard DB_PASSWORD. This module's main.tf hardcodes this to SPARKY_FITNESS_DB_PASSWORD (backend expects that exact name) rather than forwarding this variable — declared here only to satisfy Foundation variable mirroring. (e.g., 'WORDPRESS_DB_PASSWORD') |
| `db_host_env_var_name` | `""` | Yes | Additional environment variable name to expose the resolved DB host alongside the standard DB_HOST. This module's main.tf hardcodes this to SPARKY_FITNESS_DB_HOST — declared here only to satisfy Foundation variable mirroring. |
| `db_user_env_var_name` | `""` | Yes | Additional environment variable name to expose the resolved DB user alongside the standard DB_USER. This module's main.tf hardcodes this to SPARKY_FITNESS_DB_USER — declared here only to satisfy Foundation variable mirroring. |
| `db_name_env_var_name` | `""` | Yes | Additional environment variable name to expose the resolved DB name alongside the standard DB_NAME. This module's main.tf hardcodes this to SPARKY_FITNESS_DB_NAME — declared here only to satisfy Foundation variable mirroring. |
| `db_port_env_var_name` | `""` | Yes | Additional environment variable name to expose the resolved DB port alongside the standard DB_PORT. This module's main.tf hardcodes this to SPARKY_FITNESS_DB_PORT — declared here only to satisfy Foundation variable mirroring. |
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
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run SparkyFitness as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the dashboard and service description, and move both SparkyFitness images to a pinned release, tracing the backend rebuild and new revision |
| Lab 4 — Runtime & Scaling | Size the backend's memory, remove cold starts, split traffic between revisions, and see which sizing fields the wrapper ignores |
| Lab 5 — Module settings | Close self-registration, name an administrator, and set the backend's log level and time zone |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Module settings | Send password-reset and notification email through your SMTP provider, with the password in Secret Manager |
| Lab 8 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of SparkyFitness |
| Lab 9 — Backup & Maintenance | Reschedule the database backup, take one on demand, and see how a restore works |
| Lab 10 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 11 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against the SparkyFitness database |
| Lab 12 — Cloud Storage & NFS | Add a bucket and a GCS Fuse mount, see which container gets it, and learn what SparkyFitness keeps outside PostgreSQL |
| Lab 13 — Database Backend | Find SparkyFitness's database and credentials, see which settings really name them, and run an automatic password rotation end to end |
| Lab 14 — Cloud Armor, Domains & Artifact Registry | Front SparkyFitness with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 15 — Initialization Jobs & Health Checks | Read SparkyFitness's `db-init` job, add a job of your own, and see that it runs next to `db-init` |
| Lab 16 — Observability & Health | Read the probes the wrapper fixes on both containers, create an uptime check on `/`, and add a custom alert policy |
| Lab 17 — Redis Cache | See exactly which Redis variables the module injects (SparkyFitness does not use them), and how setting `redis_auth` changes them |
| Lab 18 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
