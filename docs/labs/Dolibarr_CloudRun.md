---
title: "Dolibarr on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Dolibarr on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Dolibarr on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Dolibarr_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 35–50 minutes, most of it waiting for the first
deploy; each feature lab 10–40 minutes; every lab end to end about 7–8 hours.

Dolibarr is an open-source ERP and CRM (third parties, proposals, orders, invoices, stock,
projects and a document manager) written in PHP and backed by MySQL. The **Dolibarr on Cloud
Run** module deploys it as a Cloud Run v2 service (gen2) running Apache on port 80, backed by a
MySQL 8.0 database on Cloud SQL reached over the instance's private IP, with the shared NFS share
mounted at `/var/www/documents` — Dolibarr's own data root, where it keeps uploaded and generated
documents and its `install.lock`. It is a thin wrapper: the Dolibarr-specific pieces come from the
shared Dolibarr application configuration — a thin image built `FROM dolibarr/dolibarr` (pinned to
`24.0.4` when `application_version` is `latest`); an entrypoint that copies the foundation's
`DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` and `DB_PASSWORD` onto the `DOLI_DB_*` names Dolibarr
reads and then hands over to the image's own start script; a `db-init` job that creates the MySQL
database and user; a `dolibarr-install` job that installs or upgrades Dolibarr's tables; two generated secrets (the first administrator's password and the instance's unique id);
and `DOLI_URL_ROOT` set to the service's predicted `run.app` address. Everything else —
networking, secrets, jobs, backups, security and monitoring — comes from the App_CloudRun
foundation.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not Dolibarr's
business features. It is many labs in one: everyone deploys and verifies a baseline, then you
pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  the first sign-in to Dolibarr. Everyone does this.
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
| Task 1 | 1 | Deploy Dolibarr with defaults, sign in as the first-run administrator, and find every resource it created | 35–50 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Dolibarr as its own service account so no other app can read its administrator or database password | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Bump `application_version` and trace the new image and revision it produces, and see which identity fields do nothing | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, remove Dolibarr's cold start, see why it runs one instance, and split traffic between revisions | 30–40 min | Yes (warm instance) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL and put Google sign-in in front of the Dolibarr login page | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reschedule the database backup, take one on demand, see that it carries the documents share too, and walk through restoring it | 20–30 min | Low | A dump to restore (taken in the lab) |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Stage ordered SQL scripts in a bucket and have the module run them against the app database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Dolibarr with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Read the NFS mount on Dolibarr's data root, add a bucket and a GCS Fuse mount, and prove an uploaded document survives a new revision | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Find the app's database and credentials, read the `DOLI_DB_*` aliases, and run an automatic password rotation end to end | 30–40 min | Low | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own job after the built-in `db-init` job, and add a scheduled job that checks the login page | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Tune Dolibarr's probes to its first boot, create an uptime check and a custom alert policy | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | See which Redis variables the module injects, and why Dolibarr does not use them | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Dolibarr from the RAD platform, sign in with the first-run administrator, and locate
  every resource it provisions.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Prove that Dolibarr's documents live on the NFS share rather than on the container's disk.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, Cloud SQL, the NFS server, Artifact Registry, and shared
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
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
```

The module names the service `<application_name><tenant_id><8-character hash>` (for example
`dolibarrdemo1a2b3c4d`); app-scoped resources such as buckets and jobs are named after it, while
Dolibarr's two generated secrets are named after the tenant prefix
(`secret-<tenant><hash>-dolibarr-…`). Task 1 adds `SERVICE`, `SERVICE_URL`, `DB_SECRET`,
`ADMIN_SECRET` and `SQL_INSTANCE`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Dolibarr (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the image with Cloud Build (`FROM dolibarr/dolibarr:24.0.4`), creates the
   administrator-password, instance-id and database-password secrets, runs the `db-init` job (it
   creates the MySQL database and user and checks the user can connect, retrying up to three
   times), then the `dolibarr-install` job (it creates Dolibarr's tables, about five minutes, and
   writes `install.lock` to the share), and starts the service with the NFS share at
   `/var/www/documents`. First deploys take roughly **20–35 minutes** (Cloud SQL dominates; it is skipped when
   `Services_GCP` already provides the instance).

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~dolibarr" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~dolibarr-admin-password" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "Admin secret: $ADMIN_SECRET"; echo "SQL: $SQL_INSTANCE"
   ```

   If more than one Dolibarr deployment shares the project, add the tenant to the
   `ADMIN_SECRET` filter.

The baseline with defaults: 1 vCPU / 2 GiB, scale to zero (`min_instance_count = 0`), one
instance at most, request-based CPU billing, MySQL over the private IP (`enable_cloudsql_volume =
false`), the NFS share mounted at `/var/www/documents` (`enable_nfs = true`), Redis off, and two
buckets: `gcs-$SERVICE-data` (from `storage_buckets`) and `gcs-$SERVICE-dolibarr-documents` (added
by the Dolibarr configuration). Nothing mounts either bucket by default; Dolibarr's documents go
to NFS.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. Select an existing project on the RAD platform or enter the ID of an external GCP project. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm the service is up:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200 (the login page)
   ```

   `/` is the path the liveness probe calls (HTTP, first check after 300 s); the startup probe is
   a TCP check on port 80, every 3 s for up to 5 minutes. *`/` returning 200 and the revision serving normally were observed in the 2026-09-10 baseline.*

2. Check what the start-up wiring gave Dolibarr:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'].startswith(('DOLI_','DB_'))})"
   ```

   Expected: `DOLI_DB_TYPE = mysqli`, `DOLI_PROD = 1`, `PHP_INI_MEMORY_LIMIT = 512M`,
   `DOLI_ADMIN_LOGIN = admin`, `DOLI_URL_ROOT = https://<service>-<project-number>.<region>.run.app`;
   `DB_HOST` the Cloud SQL private IP; `DB_NAME` and `DB_USER` the tenant-prefixed names the
   foundation created (not `dolibarr`); the `DOLI_DB_HOST`, `DOLI_DB_NAME`, `DOLI_DB_USER` and
   `DOLI_DB_PORT` aliases (Lab 12); and `DOLI_ADMIN_PASSWORD`, `DOLI_INSTANCE_UNIQUE_ID`,
   `DB_PASSWORD` and `DOLI_DB_PASSWORD` as secret references. The image's entrypoint copies the
   `DB_*` values onto the `DOLI_DB_*` names again at start-up, so the `DB_*` values win.
   Dolibarr builds its links from `DOLI_URL_ROOT`, so sign in through that host; `status.url`
   may show the other `run.app` form of the same service, and both reach it.

3. Sign in as the first-run administrator. The user is **`admin`**; the password was generated
   for this deployment:

   ```bash
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Open `DOLI_URL_ROOT` in a browser and sign in. Change the password under **Users & Groups**
   and give the account your own email (`<your-admin-email>`); anyone holding the secret can
   otherwise sign in as administrator. Then enable a module (for example **Third parties**) under
   **Setup → Modules/Applications** and create a record, to confirm writes reach the database.

What the baseline provisioned, in one view:

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"
gcloud secrets list --project="$PROJECT" --filter="name~dolibarr OR name~$SERVICE" --format="value(name.basename())"
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
```

Expect the `db-init` job (plus the foundation's database and backup jobs), the two Dolibarr
secrets and the database password secret, and the two buckets listed above plus the backups
bucket.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Dolibarr as its own least-privilege service account inside a shared project.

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
resource_labels              = { environment = "lab", team = "erp" } # lowercase keys/values
dedicated_service_account_id = "dolibarr-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: dolibarr-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~dolibarr-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-dolibarr-documents" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Dolibarr still works under the new identity (secrets, DB and NFS all reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
```

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module. Sign in again afterwards: a login proves the new identity can read the
administrator secret and reach the database, which a 200 on the login page does not.

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- Read the secret's IAM policy to see the per-secret grant:
  `gcloud secrets get-iam-policy "$ADMIN_SECRET" --project="$PROJECT"`.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves Dolibarr back to the shared account.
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

> **Objective:** change how the application is named and versioned, trace a version bump through to a new image and revision, and know which identity fields do nothing.

**You will:** set a display name · bump `application_version` and watch a new build and revision roll out · see which Dolibarr-only fields in this group are inert · confirm which name must never change.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"dolibarr"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and Secret Manager secrets. Must be lowercase and contain no spaces. (e.g., 'dolibarr', 'dolibarr-prod') |
| `display_name` | `"Dolibarr"` | Yes | Human-readable name for the application. Shown in the platform UI, Cloud Run console, and monitoring dashboards. (e.g., 'Dolibarr', 'Dolibarr Production') |
| `description` | `"Dolibarr wiki on Cloud Run"` | Yes | Brief description of the application's purpose. Populates the Cloud Run service description field and platform documentation. (e.g., 'Dolibarr asset management on Cloud Run') Not shown in the form: this setting has no effect; it is not shown anywhere. |
| `application_version` | `"latest"` | Yes | Image tag for the official dolibarr/dolibarr image and deployment-tracking version. Change to deploy a different release. (e.g., 'latest', 'version-v24.10') |
| `php_memory_limit` | `"512M"` | Yes | PHP memory limit applied to the Dolibarr container. Increase for sites with heavy plugin usage or large media libraries. Must be specified with a unit suffix. (e.g., '512M', '256M', '1G') |
| `upload_max_filesize` | `"64M"` | Yes | Maximum size of a single file that can be uploaded through the Dolibarr media library or plugin installer. Must match or be less than post_max_size. (e.g., '64M', '128M') |
| `post_max_size` | `"64M"` | Yes | Maximum size of POST data accepted by PHP. Must be greater than or equal to upload_max_filesize to allow large file uploads. (e.g., '64M', '128M') |

`application_version` reaches the Dockerfile as the build argument `DOLIBARR_VERSION`; `latest` is
translated to the pinned `24.0.4` for the build, so an exact upstream tag really selects the
release (the `version-v24.10` example in its form text is from another product; Dolibarr's tags
are plain versions such as `24.0.4`).

**What the Dolibarr-only fields in this group do:**

- `display_name` is live: the Dolibarr configuration passes it to the foundation, which uses it
  for the dashboard title when monitoring is configured (Lab 2).
- `description` is **inert**. The Dolibarr configuration carries no description and this wrapper
  does not pass one on, so the Cloud Run service description stays empty whatever you type. Its
  default (`Dolibarr wiki on Cloud Run`) and example are copied from other products.
- `php_memory_limit`, `upload_max_filesize` and `post_max_size` set PHP's limits through the image's
  `PHP_INI_*` variables. A plan-time check refuses an `upload_max_filesize` larger than
  `post_max_size`. Cloud Run itself limits a request to 32 MiB over HTTP/1.

#### Step 1 — Configure

```hcl
display_name        = "Dolibarr (lab)"     # free text, safe to change any time
application_version = "24.0.4"            # was "latest" — the same release under an honest tag; a new tag forces a build
```

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build (~3–5 min) and creates a new
revision. Nothing is destroyed.

#### Step 3 — Verify

```bash
# Image tag follows application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"   # …/dolibarr:24.0.4 (or its digest)

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Then sign in and open **Home → Setup → Other setup**, or the about page (`/admin/system/dolibarr.php`),
which reports the running version. Your records are still there: they live in Cloud SQL and on
the NFS share, not in the revision. *Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module. The version page reporting `Dolibarr 23.0.3` is
from the 2026-09-10 baseline.

#### Explore further

- Re-apply with the *same* version: no new build or revision is created — a rebuild needs a version change.
- Set `upload_max_filesize = "128M"` with `post_max_size = "64M"` and read the plan-time
  rejection.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the form does not warn. Both are embedded in every resource name; a change creates a brand-new service, database, buckets and secrets and orphans or destroys the old ones.
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check rejects names that are too long.
- **Back up before a version change (Lab 7).** The upgrade job keeps its own copy of the database
  (`backup-before-upgrade.sql` with the documents), but only the latest one, and not the documents.
  Rolling the revision back does not undo an upgrade.

#### Revert

Restore `display_name = "Dolibarr"`. Leave `application_version = "24.0.4"` (it is the release
`latest` builds) or set it back to `latest`, which triggers another build.

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Dolibarr correctly, remove its cold start, understand why it runs one
> instance, and roll out safely with traffic splitting.

**You will:** raise CPU/memory · keep an instance warm · tag and split traffic between revisions ·
see which runtime fields are live.
**Time:** 30–40 min · **Cost:** yes — `min_instance_count = 1` keeps an instance alive around the
clock · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only (secrets, storage, IAM) without deploying the Dolibarr application container. Useful for staged rollouts or infrastructure-first workflows. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Use 'prebuilt' to deploy the official dolibarr/dolibarr image directly from Docker Hub, or 'custom' to build a modified image from source using Cloud Build. Defaults to 'custom' — Dolibarr needs the wrapper entrypoint that aliases the platform's DB_* variables onto Dolibarr's own DOLI_DB_* names. (e.g., 'prebuilt' or 'custom') |
| `container_image` | `""` | Yes | Full URI of the container image to deploy. Leave empty to use the official dolibarr/dolibarr image at the application_version tag. Override with a custom image URI only if you build your own. (e.g., 'dolibarr/dolibarr:latest') |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. Specified in millicores (e.g., '1000m' = 1 vCPU). Dolibarr with MySQL requires a minimum of 1 vCPU; increase for high-traffic sites or sites with heavy plugin processing. (e.g., '1000m', '2000m') |
| `memory_limit` | `"2Gi"` | Yes | Memory limit allocated to each container instance. Specified in Mi or Gi. Dolibarr (PHP 8.x) requires a minimum of 512Mi; 2Gi is recommended for production sites with caching plugins and large media libraries. (e.g., '2Gi', '4Gi') |
| `min_instance_count` | `0` | Yes | Minimum number of Cloud Run container instances to keep running at all times. Set to 1 to ensure Dolibarr is always available without cold start delays. Set to 0 to enable scale-to-zero for cost savings in non-production environments. (e.g., 1) |
| `cpu_always_allocated` | `false` | Yes | Keep CPU between requests (instance-based billing). Needed for work the app does without a request: schedulers, queue workers, timed jobs. Default `false`: CPU only while a request is served, which costs less. |
| `max_instance_count` | `1` | Yes | Maximum number of Cloud Run container instances allowed to run concurrently. For Dolibarr, limit to 1 unless session affinity and shared NFS storage are confirmed to support multi-instance deployments. (e.g., 1) |
| `container_port` | `80` | Yes | TCP port that the Dolibarr application listens on inside the container. Cloud Run routes incoming HTTP traffic to this port. Dolibarr runs on Apache which defaults to port 80. (e.g., 80) |
| `container_resources` | `null` | Yes | Structured CPU and memory resource limits for the container. When set, takes precedence over cpu_limit and memory_limit. Useful for specifying resource requests alongside limits for more precise scheduling. Leave null to use cpu_limit and memory_limit directly. Example: &#123; cpu_limit = "1000m", memory_limit = "2Gi" }. |
| `execution_environment` | `"gen2"` | Yes | `gen2` is required for NFS and GCS Fuse; `gen1` with either is rejected at plan. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds that Cloud Run allows for a single request to complete before returning a 504 timeout. Increase for long-running operations such as large CSV imports or bulk asset updates. Valid range: 0–3600. (e.g., 300) |
| `enable_cloudsql_volume` | `false` | Yes | Mounts the Cloud SQL instance on the Cloud Run service as a volume exposing a Unix domain socket (at the cloudsql_volume_mount_path), enabling secure socket connections to Cloud SQL MySQL. Required when Dolibarr connects to Cloud SQL via a socket path. Disable only if connecting via TCP with a direct IP. |
| `service_annotations` | `{}` | Yes | Custom Kubernetes-style annotations applied to the Cloud Run service resource. Use for advanced Cloud Run configuration not exposed as a first-class Terraform attribute. (e.g., &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. These are in addition to resource_labels and can be used for service-level cost attribution or operational grouping. (e.g., &#123; category = "production", tier = "cms" }) |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. The application's database configuration must reference this path when using socket-based connections. Only used when enable_cloudsql_volume is true. (e.g., '/cloudsql') |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for standard HTTP/1.1 (default for most applications) or 'h2c' for HTTP/2 cleartext when the application supports it. (e.g., 'http1' or 'h2c') |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits and improve pull reliability in production environments. Disable only if the image is already available in a private registry. |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. Each entry assigns a percentage of traffic to a specific revision or the latest revision. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. Example: [&#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 90 }, &#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "app-00002", percent = 10 }]. |

`cpu_limit`, `memory_limit`, `min_instance_count` and `max_instance_count` are this module's own
variables: the Dolibarr configuration turns them into the service's resources and scaling.
`container_resources`, when set, replaces `cpu_limit` and `memory_limit`. There is **no
`cpu_always_allocated` field** on this form, so the service always uses request-based CPU
billing, which suits Dolibarr: it does its work while answering requests. `container_protocol`'s
gRPC wording is inherited text; keep `http1`.

#### Step 1 — Configure

```hcl
cpu_limit            = "2000m"   # 2 vCPU: faster PDF generation and large lists
memory_limit         = "4Gi"
min_instance_count   = 1         # no cold start
max_instance_count   = 1         # keep 1: see Watch out for
timeout_seconds      = 600       # long imports and exports
service_labels       = { tier = "erp" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Expected: `cpu: 2000m` (or `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'true'` (request-based), `timeoutSeconds: 600`, plus your label and annotation.
Then confirm an instance stays warm: wait 20 minutes without traffic and time a request — it
should answer quickly instead of paying a cold start.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
```

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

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
  REVISION entry without `revision`, fail the plan. Two revisions serving at once is two
  instances; see the warning below.
- **Cold start, measured.** With `min_instance_count = 0`, wait 20 minutes, then time `/`: the
  first request pays the container start and Apache/PHP boot.
- Try `min_instance_count = 3` with `max_instance_count = 2` to see the plan-time validation.

#### Watch out for

- **Keep `max_instance_count = 1`.** The module's own guidance limits Dolibarr to one instance
  unless sessions are shared; PHP keeps them in files on each instance by default, so a second
  instance would not share logins.
- `container_port` must stay 80 — Apache in the image listens there and the probes call it.
- `memory_limit` must stay at or above 512Mi: gen2 Cloud Run refuses less.
- `execution_environment = "gen1"` is refused at plan time while NFS is on.
- `enable_cloudsql_volume` may stay `false`. With `true` the socket is mounted, but Dolibarr's image
  cannot use one, so the start script connects to the private address either way. *Verified.*
- `min_instance_count = 1` is what makes the uptime check in Lab 14 possible; returning to 0
  removes the uptime check.

#### Revert

```hcl
cpu_limit            = "1000m"
memory_limit         = "2Gi"
min_instance_count   = 0
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Reverting creates one more revision and stops the always-on billing.

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Dolibarr's `run.app` URL and require a Google
> sign-in before anyone sees the Dolibarr login page.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the
Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | `all`, `internal`, `internal-and-cloud-load-balancing`. Forced to the last when Cloud Armor/CDN is on (Lab 10). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | `PRIVATE_RANGES_ONLY` or `ALL_TRAFFIC` through the VPC (and its Cloud NAT). |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access the Dolibarr application. Uses Cloud Run's native IAP integration — no load balancer required. Useful for restricting admin access to authorised users only. When enabled, configure iap_authorized_users and iap_authorized_groups to grant access. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access to the application through IAP. Only applies when enable_iap is true. Use the format 'user:email@example.com' or 'serviceAccount:sa@project.iam.gserviceaccount.com'. Users must have a Google account. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access to the application through IAP. Only applies when enable_iap is true. Use the format 'group:name@example.com'. Preferred over individual users for team-level access management. At least one of iap_authorized_users or iap_authorized_groups must be specified when IAP is enabled. (e.g., ['group:engineering@example.com']) |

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
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/` returns 200. *Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  now returns **403**, while a browser signed in as an authorised user reaches the Dolibarr login.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Dolibarr reachable by
  nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Dolibarr's outbound calls (SMTP, online payment
  and bank modules, the module store) through Cloud NAT. Check the service still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; Apache's or Dolibarr's
  own 404 = wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a sign-in in front of Dolibarr; Dolibarr still requires its own login behind it.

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

### Lab 6 — Environment Variables & Secrets (Group 6)

> **Objective:** deliver configuration and credentials to the container the right way, and see the module protect a credential you put in the wrong place.

**You will:** add plain environment variables · reference an existing Secret Manager secret · watch a credential-named plain variable get converted into a secret · add a custom service annotation and service labels.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** create one secret (Step 1).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision at runtime. Use for non-sensitive Dolibarr configuration such as MAIL_* settings or feature flags. For sensitive values such as database passwords or auth keys, use secret_environment_variables instead. (e.g., &#123; DOLI_PROD = "1" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables into the Cloud Run revision. Map of environment variable name to Secret Manager secret name. The secret value is resolved at runtime; the plaintext is never stored in Terraform state. (e.g., &#123; DOLI_MAIL_SMTP_PASSWORD = "doli-smtp-password" }) |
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
- Dolibarr reads only its own `DOLI_*` variables from the environment (the documented set of the `dolibarr/dolibarr` image); most other settings, including outgoing mail, live in its database and are changed under **Setup**. A variable you add here reaches the container but Dolibarr ignores it unless the image reads it. Do not set `DOLI_URL_ROOT` here unless you mean to move the public address (Lab 10).
- Do not override `DOLI_ADMIN_PASSWORD` or `DOLI_INSTANCE_UNIQUE_ID`: the module supplies them from its own secrets.

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** schedule Dolibarr's database backups, take one on demand, see what a backup
> contains, and know how to restore one.

**You will:** change the backup schedule and retention · run an on-demand backup and open the
archive · walk through (or run) a restore.
**Time:** 20–30 min · **Cost:** low (bucket storage) · **Prerequisites / external setup:** a
restore needs a file staged in `gs://gcs-$SERVICE-backups/`. This lab uses a backup you take
yourself, and a restore **runs over the live database**.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression defining when the automated database and NFS backup job runs. Uses standard Unix cron format in UTC. Leave empty to disable scheduled backups. (e.g., '0 2 * * *' for daily at 02:00 UTC, '0 */6 * * *' for every 6 hours) |
| `backup_retention_days` | `7` | Yes | Days the backup job keeps its archives in `gcs-$SERVICE-backups`: after a new backup is complete it removes older ones and keeps the newest three. Not a bucket lifecycle rule. |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. When true, the module runs a Cloud Run job to restore the backup file specified by backup_file from the source defined in backup_source. Configure backup_source, backup_file, and backup_format before enabling. |
| `backup_source` | `"gcs"` | **No** | Source system from which the backup file is retrieved for import. Use 'gcs' to import from a Cloud Storage path, or 'gdrive' to import from a Google Drive file ID. GCS is recommended for production due to better security and performance. Only used when enable_backup_import is true. |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`: a file name in the backups bucket, or the file ID when `backup_source = "gdrive"`. |
| `backup_format` | `"sql"` | Yes | Format of the backup file to be imported. Use 'auto' to detect the format automatically from the file extension (GCS only). For Google Drive sources, use 'sql', 'tar', or 'zip'. Only used when enable_backup_import is true. (e.g., 'sql', 'gz', 'tar', 'auto') |

**`backup_uri` does nothing.** This wrapper does not pass it on; the import reads only
`backup_file`, a path inside the module's backups bucket.

#### Step 1 — Configure

First change only the schedule and retention, and take a backup:

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Step 2 — Apply

**Update**. Changes the Cloud Scheduler job and the backup job's retention setting in place (about
1 minute); the service is not touched.

#### Step 3 — Verify

```bash
# Schedule and retention
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" \
  --format="table(name.basename(),schedule,state)" | grep "$SERVICE"     # …-backup-schedule  30 4 * * *  ENABLED
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file (list recursively)
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -r -l "gs://gcs-$SERVICE-backups/"

LATEST=$(gcloud storage ls -r "gs://gcs-$SERVICE-backups/backups/" | grep tar.gz | sort | tail -1)
gcloud storage cp "$LATEST" ./dolibarr-backup.tar.gz
tar -tzf dolibarr-backup.tar.gz | head -20
```

*Verified on WordPress, the MySQL reference (see the [WordPress lab](Wordpress_CloudRun.md), Lab 7), which runs the same Foundation code on the same Cloud SQL for MySQL path; not re-run on Dolibarr.* There the export was one `.tar.gz` holding `database.sql` (a MySQL dump of the
app's tables) and `nfs_files/`, a copy of the NFS share. For Dolibarr, `database.sql` holds the
business records and settings, and `nfs_files/` should hold the documents tree and
`install.lock`, because the share is mounted on Dolibarr's data root — read the `tar` listing to
confirm.

**Restore (optional, lab deployments only).** Copy the archive's file name (the part after
`backups/`) and apply a second update:

```hcl
enable_backup_import = true                          # restore once during this apply
backup_source        = "gcs"
backup_file          = "backups/<archive-name>.tar.gz"
backup_format        = "tar.gz"
```

To restore only the database, stage a plain `.sql` file instead and set `backup_format = "sql"`.
The restore was not run on Dolibarr or on the MySQL reference — treat it as *code only*.

#### Explore further

- Trigger the scheduled path instead of the job: `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- Dolibarr has its own backup tool under **Home → Admin tools → Backup**; it writes into the
  documents tree, which is on the share and therefore inside the module's archive.

#### Watch out for

- An import never replaces the data of a running site by itself: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Restore into a new site. To replace the data on purpose, make the one-time permission that the error names; everything saved since the backup is then lost. The same file is not restored twice: a note in the backups bucket stops it. Set `enable_backup_import = false` once the restore has run.
- `backup_file` is a path inside the backups bucket, not a URI. A wrong name fails the import job, and the apply with it.
- The backups bucket is deleted with the deployment. Copy archives you want to keep elsewhere
  before Task 6.
- An import that fails with `Access denied for user` usually means the database password and
  secret have diverged (Lab 12, `database_password_length`); re-run `$SERVICE-db-create`.

#### Revert

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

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
- Cloud Deploy is a **second code path**: each stage has its own service, database and jobs. Dolibarr is a custom build, so the trigger builds the image from your repository; with the default configuration there is no repository to build from.
- The GitHub token is needed only for the first connection; it is then kept in Secret Manager.

#### Revert

Set `enable_binary_authorization = false` (and `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` if you set them). The service drops its policy reference; the trigger and pipeline are removed. The attestor and the signing key belong to the whole project and are not removed.

---

### Lab 9 — Custom Initialisation & SQL (Group 9)

> **Objective:** run your own ordered SQL scripts against the Dolibarr database as part of a
> deployment.

**You will:** stage two interdependent MySQL scripts in a bucket · run them through the module's
job · prove they ran in order, as the app user.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket for the
scripts. This lab uses the module's own backups bucket, which always exists.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket against the application database after provisioning. Useful for Dolibarr database migrations, custom table creation, or seed data loading. Configure the source bucket and path using custom_sql_scripts_bucket and custom_sql_scripts_path. |
| `custom_sql_scripts_bucket` | `""` | Yes | Name of the GCS bucket containing the SQL scripts to execute against the database (without the gs:// prefix). The Cloud Run service account must have read access to this bucket. Required when enable_custom_sql_scripts is true. (e.g., 'my-sql-scripts-bucket') |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket from which SQL scripts are synchronised and executed. All .sql files found under this prefix are run in lexicographic order. Name scripts with numeric prefixes to control execution order (e.g., '001_schema.sql', '002_data.sql'). Required when enable_custom_sql_scripts is true. (e.g., 'scripts/init/', 'migrations/v2/') |
| `custom_sql_scripts_use_root` | `false` | Yes | Executes the custom SQL scripts as the root database user instead of the application database user. Enable only when scripts require elevated privileges such as creating users, installing plugins, or modifying the MySQL system schema. Only used when enable_custom_sql_scripts is true. |
| `nfs_instance_name` | `""` | **No** | Target a specific NFS VM instead of auto-discovery. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for an inline NFS VM (standalone mode only). Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**`nfs_instance_name` and `nfs_instance_base_name`** are also in this group. They choose the NFS
server behind `enable_nfs`: an empty `nfs_instance_name` auto-discovers the shared server that
`Services_GCP` provides, a name pins a specific VM, and `nfs_instance_base_name` names the VM this
deployment creates itself only when it runs without `Services_GCP`. Leave both at their defaults
on a `Services_GCP` foundation. Changing the server moves Dolibarr onto a different share, without
its documents.

#### Step 1 — Configure

Stage two scripts where the second depends on the first, so the wrong order would fail loudly:

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id INT AUTO_INCREMENT PRIMARY KEY, note VARCHAR(100));\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n" > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-backups/sql/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-backups"   # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sql/"
custom_sql_scripts_use_root = false                     # prove the app user has enough privilege
```

#### Step 2 — Apply

**Update**. Creates and runs the `$SERVICE-custom-sql` job (about 2–3 minutes); the apply fails if
any script fails.

#### Step 3 — Verify

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=40 --format="value(textPayload)" | grep -E "Found|Executing|✓|✗|ERROR"
```

Expect `Found 2 SQL script(s)`, `Executing scripts as application user: …`, then `01-create.sql`
before `02-insert.sql`, each followed by `✓ Script … executed successfully`. *Verified on WordPress, the MySQL reference (see the [WordPress lab](Wordpress_CloudRun.md), Lab 9), which runs the same Foundation code on the same Cloud SQL for MySQL path; not re-run on Dolibarr.* To see
the row, open **Cloud SQL Studio** on `$SQL_INSTANCE`, sign in to the Dolibarr database with the
`DB_NAME`/`DB_USER` from Task 2 and the password from `$DB_SECRET`, and run `SELECT * FROM lab_order;`.

#### Explore further

- Set `enable_custom_sql_scripts = true` with an empty path and read the plan-time error (an empty
  prefix would silently run nothing).

#### Watch out for

- Every `.sql` under the prefix runs, on every apply where the job executes. Write idempotent
  scripts (`IF NOT EXISTS`).
- Do not edit Dolibarr's own `llx_` tables from SQL; use its setup pages, which also maintain
  related records and caches.
- `use_root = true` runs arbitrary SQL with instance-wide privileges on a **shared** instance.

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket and path; apply. Delete the staged
files with `gcloud storage rm "gs://gcs-$SERVICE-backups/sql/**"`. The `lab_order` table stays in
the database; drop it from Cloud SQL Studio if you like.

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Dolibarr behind a global HTTPS load balancer with a web application firewall,
> optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Dolibarr on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
on CDN.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_domains` | `[]` | Yes | List of custom domain names to associate with the Cloud Armor Load Balancer. The module provisions Google-managed SSL certificates for each domain. DNS must be configured to point to the load balancer IP before certificates can be provisioned. Only used when enable_cloud_armor is true. (e.g., ['app.example.com', 'www.example.com']) |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer to cache static assets and API responses at Google's edge locations. Reduces latency for end users and offloads traffic from the Cloud Run service. Only used when enable_cloud_armor is true. |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry for this deployment. Acts as a safety net — images beyond this count are eligible for deletion by other cleanup policies but are not deleted independently. Only applies to the inline-created repository and is scoped to this deployment's images by package name. Set to 0 to disable the retention guard. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images (dangling layers and intermediate build artefacts) from the inline-created Artifact Registry repository. Only affects images scoped to this deployment's application name — other images in the same repository are not touched. (e.g., true)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion from the inline-created Artifact Registry repository. Images within the max_images_to_retain count are always kept regardless of age. Only affects images scoped to this deployment's application name — other images in the same repository are not touched. Set to 0 to disable age-based deletion. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor Web Application Firewall (WAF) security policy fronted by a Global HTTPS Load Balancer. Provides protection against OWASP Top 10 threats, DDoS mitigation, and IP allowlist/denylist controls. When enabled, configure application_domains with your custom domain names. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted to bypass certain network restrictions for administrative access. Use to allowlist office or VPN IP ranges for direct access to the Cloud Run service or Cloud SQL. (e.g., ['203.0.113.0/24', '198.51.100.0/24']) |

`image_retention_days`, `max_images_to_retain` and `delete_untagged_images` are also in this group.
They describe a cleanup policy, but the images live in the shared Artifact Registry that
`Services_GCP` owns, which this module cannot prune.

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

# Dolibarr through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                                    # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                                         # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**. *Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

#### Explore further

- **Custom domain:** create an `A` record for `erp.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["erp.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- **Dolibarr builds its links from `DOLI_URL_ROOT`, and the module sets it to the `run.app`
  address**, which the load balancer closes. Pages reached through the load-balancer hostname
  will still point links and the login redirect at the `run.app` host. Set
  `environment_variables = { DOLI_URL_ROOT = "https://<lb-host-or-domain>" }` (Lab 6) to move it
  — your value is merged after the module's. *Code only: not run.* Dolibarr may also have
  written the address into its generated `conf.php` on the share at install time; check the
  login redirect after the change.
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
`ingress_settings` value (`all`). Remove any DNS record you created, and any `DOLI_URL_ROOT`
override.

---

### Lab 11 — Cloud Storage & NFS (Group 11)

> **Objective:** confirm Dolibarr's documents live on the NFS share, add a bucket and a GCS Fuse
> mount, and prove an uploaded document survives a new revision.

**You will:** read the NFS mount back · add a bucket and a GCS Fuse mount · do a
write-restart-read on an uploaded document.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised on this module.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Master switch for `storage_buckets`. |
| `storage_buckets` | see `variables.tf` | **No** | List of GCS buckets to provision for the application. Each entry defines a bucket with a name suffix (appended to the project and app name), storage class, versioning, lifecycle rules, and access controls. Only used when create_cloud_storage is true. Example: [&#123; name_suffix = "uploads", location = "US", storage_class = "STANDARD", force_destroy = true, versioning_enabled = false, public_access_prevention = "enforced" }]. |
| `enable_nfs` | `true` | **No** | Provisions a shared network folder (NFS) and mounts it into the Cloud Run service as a shared persistent volume. Required for Dolibarr to persist uploaded asset images, signatures, barcodes, and other files across container restarts. Requires gen2 execution environment. |
| `nfs_mount_path` | `"/var/www/documents"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Must be '/var/www/documents': that is Dolibarr's own data root (dolibarr_main_data_root in the generated conf.php) and the path the upstream image declares as a VOLUME, holding uploaded documents, generated PDFs, the ECM tree and install.lock. The earlier default '/var/lib/dolibarr' is a directory the image never writes to, so the share stayed empty while all real data sat on the container's ephemeral disk and was lost on every restart -- verified by replacing the pod: a planted document vanished and install.lock was regenerated, re-running the installer against a populated database. Only used when enable_nfs is true. (e.g., '/var/www/documents') |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes inside the container using GCS Fuse. Each entry specifies the bucket name, container mount path, and optional mount options. Requires gen2 execution environment. Example: [&#123; name = "wp-uploads", bucket_name = "my-wp-uploads", mount_path = "/var/www/html/wp-content/uploads", readonly = false }]. |
| `manage_storage_kms_iam` | `false` | **No** | Creates the project CMEK key ring/`storage-key` if absent and grants the service account encrypt/decrypt on it. |
| `enable_artifact_registry_cmek` | `false` | **No** | Creates an Artifact Registry KMS key and grants the registry service identity. **[External]** in the sense that it changes project KMS state. |

How storage works on this module, read from the code:

- **The NFS share is where Dolibarr's files live.** `enable_nfs = true` mounts the shared NFS
  server at `nfs_mount_path = "/var/www/documents"` — Dolibarr's data root and the path the
  upstream image declares as a volume. Uploaded documents, generated PDFs and `install.lock` go
  there. Keep both values: with the share off or on another path those files land on the
  container's disk and vanish with the instance, and `install.lock` goes with them (the defect
  the 2026-09-10 baseline found and fixed). `enable_nfs`'s form text describes Cloud Filestore and "asset
  images, signatures, barcodes", copied from another module; on a `Services_GCP` foundation the
  share is the shared NFS VM.
- **The two buckets are not used by Dolibarr.** `gcs-$SERVICE-data` comes from `storage_buckets`
  and `gcs-$SERVICE-dolibarr-documents` is always added by the Dolibarr configuration, but
  nothing mounts either one by default.

#### Step 1 — Configure

```hcl
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the extra mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

`storage_buckets` replaces the module's list, so restate `data`. The `dolibarr-documents` bucket
comes from the Dolibarr configuration, not from this list, and stays whatever you set here.

#### Step 2 — Apply

Creates `gcs-$SERVICE-media` and rolls a new revision with the extra volume. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucket:|bucketName|mountPath|server:|path:"
# expect gcs-$SERVICE-media at /mnt/gcs-media and the NFS volume at /var/www/documents
```

*Bucket creation and GCS Fuse mounts verified on `Odoo_CloudRun`; not re-run on Dolibarr.*

**Write-restart-read on an uploaded document.**

1. Enable the **Documents (ECM)** module under **Setup → Modules/Applications** if it is off,
   open **Documents**, and upload a small file.
2. Force a new revision:

   ```bash
   gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --update-env-vars=LAB_RESTART="$(date +%s)"
   ```

3. Reload **Documents** and download the file. It must still be there, and you must not be sent
   back to the installer. (The next **Update** removes `LAB_RESTART`; that is harmless.)

*The same test on Dolibarr — a planted document surviving replacement with an identical checksum,
and `install.lock` persisting — passed on the GKE variant in the 2026-09-10 baseline, where the Cloud Run
revision was also shown mounting the share at `/var/www/documents` and serving normally.*

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Watch out for

- **Do not change `nfs_mount_path` or turn `enable_nfs` off.** Both put Dolibarr's files back on
  the container's disk; the next start would look fresh and run the installer against the
  existing database.
- Removing an entry from `storage_buckets` (including the default `data`) deletes that bucket and
  its contents (`force_destroy` defaults to true).
- `execution_environment = "gen1"` with NFS or GCS Fuse is rejected at plan (Lab 4).

#### Revert

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-media` and removes the extra mount.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** find Dolibarr's MySQL identity, read the extra names it is exposed under, and
> rotate its password automatically — and see what a running Dolibarr does when you do.

**You will:** confirm which variables really name the database · read the `DOLI_DB_*` aliases ·
enable automatic password rotation and run it end to end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) ·
**Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"MYSQL_8_0"` | **No** | Cloud SQL database engine to provision. Dolibarr supports MySQL. Use 'MYSQL' or 'MYSQL_8_0' for version-pinned deployments, or 'NONE' to skip database provisioning. |
| `db_name` | `"dolibarr"` | Yes | Name of the database to create within the Cloud SQL MySQL instance. Injected into Dolibarr as the DB_DATABASE environment variable. (e.g., 'dolibarr', 'dolibarr_prod') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"dolibarr"` | Yes | Username of the database user created for the Dolibarr application. Injected into the application as the DB_USERNAME environment variable. (e.g., 'dolibarr', 'dolibarr_svc') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | **No** | Length of the generated password (16–64). Changing it on a running deployment breaks database login — see *Watch out for*. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job using Cloud Run and Eventarc. When enabled, the database password is rotated on the schedule defined by secret_rotation_period, and the new value is propagated to the application via Secret Manager. Requires secret_rotation_period to be set. |
| `rotation_propagation_delay_sec` | `90` | Yes | Number of seconds to wait after a database password rotation event before restarting the Cloud Run service to pick up the new secret value. Allows Secret Manager replication to complete before the application reconnects. (e.g., 90) |
| `db_host_env_var_name` | `"DOLI_DB_HOST"` | Yes | Additional environment variable name to expose the database host alongside the standard DB_HOST. (e.g., 'DOLI_DB_HOST') |
| `db_user_env_var_name` | `"DOLI_DB_USER"` | Yes | Additional environment variable name to expose the database user alongside the standard DB_USER. (e.g., 'DOLI_DB_USER') |
| `db_name_env_var_name` | `"DOLI_DB_NAME"` | Yes | Additional environment variable name to expose the database name alongside the standard DB_NAME. (e.g., 'DOLI_DB_NAME') |
| `db_port_env_var_name` | `"DOLI_DB_PORT"` | Yes | Additional environment variable name to expose the database port alongside the standard DB_PORT. (e.g., 'DOLI_DB_PORT') |
| `db_password_env_var_name` | `"DOLI_DB_PASSWORD"` | Yes | Additional environment variable name to expose the database password secret alongside the standard DB_PASSWORD. Set by wrapper modules for applications that expect a non-standard name. (e.g., 'DOLI_DB_PASSWORD') |

**`db_name` and `db_user` do not name anything.** The foundation always creates the MySQL
database and user under tenant-prefixed names derived from the service name (hyphens become
underscores) and injects those as `DB_NAME` and `DB_USER`. Leave both at their defaults.

**The five `db_*_env_var_name` fields default to Dolibarr's own names**, so the foundation already
injects `DOLI_DB_HOST` (the private IP), `DOLI_DB_USER`, `DOLI_DB_NAME`, `DOLI_DB_PORT` and
`DOLI_DB_PASSWORD` (a secret reference). They are a second copy: the image's entrypoint sets
`DOLI_DB_HOST`, `DOLI_DB_HOST_PORT`, `DOLI_DB_NAME`, `DOLI_DB_USER` and `DOLI_DB_PASSWORD` from the
`DB_*` values at start-up, overriding them. `DOLI_DB_PORT` is not a name Dolibarr reads (it reads
`DOLI_DB_HOST_PORT`). Renaming any alias is harmless; it does not change what Dolibarr connects
with.

#### Step 1 — Configure

```hcl
db_host_env_var_name           = "MYAPP_DB_HOST"     # adds a third copy of the host under a new name
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Step 2 — Apply

**Update**. Changes the alias (a new revision) and adds the rotation job, dispatcher service,
Eventarc trigger and a dedicated rotator service account (about 4 minutes).

#### Step 3 — Verify

```bash
# The database and user the foundation really created
gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)" | grep -v _schema
gcloud sql users list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)"

# Aliases next to the canonical variables
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "DB_HOST|DB_PORT|MYAPP_"
```

Expect a database and user named after the service, and `MYAPP_DB_HOST` equal to `DB_HOST`: with
`enable_cloudsql_volume = false` (this module's default) both carry the private IP.

Now rotate the password end to end:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
```

Expect `=== Rotation complete. New=… Old=… ===` and a new `ENABLED` version with the previous one
`DISABLED`. *Verified on WordPress, the MySQL reference (see the [WordPress lab](Wordpress_CloudRun.md), Lab 12), and on
`Odoo_CloudRun` for PostgreSQL; not re-run
on Dolibarr.* On WordPress the rotator rolled a new revision on the new password. Dolibarr reads
the password at start-up, so if there is no `Step 4b` line, force a fresh revision yourself with
`gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" --update-env-vars=ROTATION_CHECK="$(date +%s)"`,
then sign in. A login, not a 200 on the login page, proves the new password works.

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** It writes a new password to Secret Manager while the database still holds the old one. Recover by re-running the idempotent database job: `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Use `enable_auto_password_rotation` to change passwords.
- **Do not change `database_type`.** The Dolibarr configuration fixes MySQL (`DOLI_DB_TYPE = mysqli`).
- Dolibarr may also keep the database password in the `conf.php` it generated on the share at
  install time; if a login fails after rotation while the revision is fresh, that file is the
  next place to look. *Not tested.*

#### Revert

Set `db_host_env_var_name = "DOLI_DB_HOST"` and `enable_auto_password_rotation = false`, then
apply. The rotation job, dispatcher, trigger and rotator account are removed; the database keeps
the most recent password, which matches the latest secret version.

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring jobs around Dolibarr without losing the
> module's essential `db-init` job.

**You will:** chain your own job after the built-in `db-init` job · add a scheduled job that
checks Dolibarr's login page · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during or after deployment to initialise the application. Common uses include Dolibarr database setup, plugin activation, and initial configuration. Each job runs sequentially in the order listed unless depends_on_jobs is specified. Set execute_on_apply = true to run the job on every Terraform apply. Example: [&#123; name = "wp-install", image = "dolibarr:latest", command = ["wp", "core", "install"], execute_on_apply = true }]. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs triggered by Cloud Scheduler. Each entry defines the job container, schedule in cron format, resource limits, and optional NFS or GCS volume mounts. Set paused = true to disable a job without removing it. Example: [&#123; name = "wp-backup", schedule = "0 2 * * *", image = "dolibarr:latest", command = ["wp", "db", "export"] }]. |

The module supplies one initialization job, `db-init`, which creates the MySQL database and user.
A second job, `dolibarr-install`, installs or upgrades Dolibarr's tables. Your own jobs are added to
these two; a job with the same name replaces the built-in one.

#### Step 1 — Configure

```hcl
initialization_jobs = [
  { # your job, chained after db-init; mount_nfs mounts the share at nfs_mount_path
    name = "lab-marker", description = "Read the documents share"
    image = "alpine:3.19", mount_nfs = true, depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["echo 'lab init job ran'; ls -la /var/www/documents | head -20"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "login-check", schedule = "*/30 * * * *", image = "curlimages/curl:8.10.1"
  # a literal URL: Cloud Run does not expand $(VAR); -f makes an HTTP error fail the job
  args = ["-fsS", "-o", "/dev/null", "<your-service-url>/"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Step 2 — Apply

Creates `$SERVICE-lab-marker`, `$SERVICE-login-check` and the scheduler trigger, and runs the
init chain in order. About 5 minutes.

#### Step 3 — Verify

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)"       # "lab init job ran" and the share's listing

gcloud scheduler jobs describe "$SERVICE-login-check-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-login-check-trigger" --location="$REGION" --project="$PROJECT"
# after a minute: the latest execution succeeded (curl -f fails the job on any HTTP error)
gcloud run jobs executions list --job="$SERVICE-login-check" --project="$PROJECT" --region="$REGION" \
  --limit=1 --format="value(name,status.succeededCount,status.failedCount)"
```

Expected: both init jobs succeeded, `lab-marker` after `db-init`, and its listing shows
`install.lock` on the share; the scheduler is `ENABLED` with your cron; the manual run succeeded.
*Verified on `Odoo_CloudRun` and on
WordPress (see the [WordPress lab](Wordpress_CloudRun.md), Lab 13); not re-run on Dolibarr.*

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- A request to `/` is inbound traffic: a cron more frequent than about every 15 minutes keeps a
  scale-to-zero service warm and bills it as if `min_instance_count = 1`.
- Dolibarr's own **Scheduled jobs** module expects something to call it periodically; a cron job
  here is the natural caller, but this module does not set one up. *Not tested.*

#### Watch out for

- Jobs you list in `initialization_jobs` run **alongside** the built-in `db-init` and `dolibarr-install`. A job with the same name **replaces** the built-in one, so it must do the same work.
- `script_path` is relative to the module directory, as shown.
- Keep jobs **read-only** against `/var/www/documents`; the running app owns it.
- Init jobs bypass the image's entrypoint; they are plain containers with your command.
- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

The module's default `db-init` comes back; your jobs and the trigger are deleted.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** tune Dolibarr's probes to its first boot, get an uptime check that pages you,
> and add your own metric alert.

**You will:** inspect and adjust the live probes · create an uptime check on `/` · add a
request-volume alert.
**Time:** 20 min · **Cost:** small (uptime check; an always-on instance is required — see
below) · **Prerequisites:** `min_instance_count >= 1` (Lab 4) for the uptime check, and
`support_users` (Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe, which determines when the Dolibarr container is ready to receive traffic after starting. Cloud Run will not route requests to the instance until this probe succeeds. Dolibarr requires a generous failure_threshold due to database connection setup and plugin loading on first boot. Example: &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 15, failure_threshold = 20 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe, which periodically checks whether the running Dolibarr container is healthy. If the probe fails failure_threshold consecutive times, Cloud Run restarts the container. Uses Dolibarr's login page at '/' (HTTP 200, unauthenticated). Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 60, failure_threshold = 3 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check that periodically sends HTTP requests to the Dolibarr application from multiple global locations. Triggers an alert if the endpoint becomes unreachable. The check_interval and timeout values must be specified in seconds with an 's' suffix. Example: &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

The probes this module applies are `startup_probe` (TCP on port 80, every 3 s, 100 tries) and
`liveness_probe` (HTTP `/`, first check after 300 s, every 60 s). The Dolibarr configuration hands
them to the foundation; `startup_probe_config` and `health_check_config` are declared but not
read here.

#### Step 1 — Configure

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "dolibarr-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 120, failure_threshold = 3
}
```

#### Step 2 — Apply

Creates the uptime check, its failure alert (when `support_users` is set) and your alert policy,
and rolls a new revision for the probe change. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: the liveness probe shows `path: /` and `periodSeconds: 120`; an uptime check
`$SERVICE-uptime-check` on `/` against the service host (or the load-balancer hostname if Lab 10
is applied); a policy `$SERVICE-dolibarr-request-volume`. *Uptime checks and alert policies
verified on `Odoo_CloudRun`; not re-run on
Dolibarr. `/` returning 200 is from the 2026-09-10 baseline.*

#### Explore further

- Set `min_instance_count = 0` and re-apply: the uptime check is removed. That is deliberate — a
  check against a scale-to-zero service either reports it down while it sleeps or keeps it warm
  and silently bills it as always-on.
- Edit `startup_probe_config` and watch nothing change on the revision — confirming which fields
  are live.

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself, so
  an external check would fail forever while the service is healthy.
- The setup job installs the tables before the service starts, so the probes only have to allow for
  Apache's start.
- `/` is the login page; it proves Apache and PHP answer and that Dolibarr is installed, but not
  that the database accepts the application's password. Sign in to check that.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 300, timeout_seconds = 60, period_seconds = 60, failure_threshold = 3
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** see exactly what the module tells the application about Redis, and how setting a password changes it.

**You will:** read the injected Redis variables · change the port · set `redis_auth` and observe what is added and what is removed.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Enables Redis as the Dolibarr object cache backend. When true, configure redis_host and redis_port to point to your Redis instance. Strongly recommended for production Dolibarr deployments to reduce database load and improve page load times via persistent object caching. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server used by Dolibarr for object caching. Required when enable_redis is true. Leave empty to use the default Redis configuration. Override with an external Redis host such as a Memorystore instance. (e.g., '10.0.0.5', 'redis.example.internal') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. Must match the port configured on the Redis instance. Dolibarr uses this to connect for object cache operations. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

#### Step 1 — Configure

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Step 2 — Apply

**Update**. Creates the Redis auth secret and a new revision (~2 min).

#### Step 3 — Verify

Read the variables before and after:

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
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
- Set `enable_redis = false` for apps that do not use Redis.
- **Dolibarr does not use these variables.** Its form text calls Redis "the Dolibarr object cache
  backend", copied from WordPress; nothing in the Dolibarr configuration or image reads
  `REDIS_*`, so `enable_redis = true` adds variables and no cache. Leave it off.

*Verified on `App_CloudRun`*, for the injected variables; not re-run on Dolibarr.

#### Revert

```hcl
redis_port = "6379"
redis_auth = ""
```

`REDIS_URL` returns and the auth secret is deleted.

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
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 10 variable; VPC-SC skips when empty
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

3. **Update the application version** by changing the version input via **Update** on the deployment details page; a new image builds and a new revision rolls out. See Lab 3.

4. **Manage secrets, storage, and jobs:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Re-run a database job** when credentials and database drift apart (for example after a password-length change): `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Init jobs with `execute_on_apply = true` also re-run on every **Update**.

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
- **200 but the app is broken:** a 200 on the login page does not prove the application can use the database; sign in to prove it, and read the logs for `[dolibarr] database … on …` to see what the container was told.
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the
  DB password secret exists and is accessible to the service account, and the init job completed. `Access denied for user` after an apply that touched `database_password_length` means the secret and the database diverged — re-run `$SERVICE-db-create`.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  If you supplied `initialization_jobs` without `db-init`, the database setup no longer runs.
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use `/` (Lab 14). No uptime check at all: the service scales to zero.
- **Data missing after a restart:** prove where the app writes with a write-restart-read (Lab 11) — a mount on the wrong path looks healthy and stays empty.
- **WAF probes still return 200:** Cloud Armor rules take 5–10 minutes to take effect after the apply (Lab 10).
- **Plan fails on IAP, the fence, or a feature combination:** read the message — these guards fire before anything is changed (Labs 2, 5, 10).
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
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 22 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### Dolibarr-specific notes for Tasks 3–6

- **Upgrading Dolibarr.** Set `application_version` to an exact upstream tag (Lab 3) and
  update. The `dolibarr-install` job saves a copy of the database, runs Dolibarr's own
  upgrade, and only then is the site replaced. If a step fails, the job puts the database
  back and the old site keeps running. Going back to an older release is refused. Choose a
  quiet moment: changes made while the job runs can be lost. *Verified: 23.0.3 to 24.0.4 with
  a customer record and an uploaded file intact, a failed upgrade and a refused downgrade (the last two on GKE)*.
- **Admin credentials.** The first administrator is `admin`, with the password generated into
  `secret-<tenant><hash>-dolibarr-admin-password`. Once you change it in Dolibarr, the database
  holds the new password and the secret no longer matches — keep your own record.
- **Do not rotate `DOLI_INSTANCE_UNIQUE_ID`.** It is generated once and Dolibarr uses it as a
  per-instance salt; password rotation (Lab 12) never touches it.
- **Documents live on NFS, records in Cloud SQL.** A restart that sends you back to the installer,
  or documents that disappear, means `/var/www/documents` is not on the share — read the mounts
  (Lab 11) before anything else.
- **Database connection errors.** The entrypoint logs the `DOLI_DB_HOST`, port, database and user
  it handed to Dolibarr on every start; a host of `mysql` or a database of `dolidb` means the
  foundation's `DB_*` values did not reach the container.
- **Tear-down.** Destroying the deployment deletes the database and the buckets
  (`force_destroy`). Export first (Lab 7) if you need the content; the backup archive also carries
  the documents share.


## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. (e.g., "Dolibarr: Deploy the Dolibarr wiki and documentation platform on Google Cloud with managed Cloud SQL (MySQL 8.0), secure networking, and auto-scaling.") |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. (e.g., 'https://docs.radmodules.dev/docs/modules/Dolibarr_CloudRun') |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Used by the platform to enforce deployment ordering. Metadata only. (e.g., ['Services_GCP']) |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Used for documentation and platform service visibility. Metadata only. (e.g., ["Cloud Run", "Cloud SQL (MySQL 8.0)", "Secret Manager"]) |
| `credit_cost` | `110` | **No** | Number of platform credits consumed when this module is deployed. Used by the platform billing system. Metadata only. (e.g., 100) |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. If true, users must have sufficient credits to deploy this module. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Set to true to make it publicly listed in the catalogue; false restricts it to authorised users only. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources in the destination project. Needs the Editor role and the few admin roles that RAD's set-up script grants in the target project; Owner is not required. Override this with a project-specific service account for production deployments. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts (discovery scripts, image mirroring, NFS setup, etc.). Required for cross-project deployments where the Terraform runner does not have direct project permissions. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for the Binary Authorization policy. Use 'ALWAYS_ALLOW' (default) for initial setup, 'REQUIRE_ATTESTATION' to enforce signed images, or 'ALWAYS_DENY' for lockdown. Only used when enable_binary_authorization is true and Services_GCP has not pre-configured the policy. Not referenced — setting this variable has no effect on deployment in this application module. |
| `max_revisions_to_retain` | `7` | Yes | Maximum number of Cloud Run revisions to keep after each deployment. Older revisions beyond this limit are automatically deleted. Revisions actively serving traffic are never deleted. Set to 0 to disable pruning. (e.g., 7) Not referenced — setting this variable has no effect on deployment in this application module. |
| `service_url_env_var_name` | `""` | Yes | Extra env var for the service URL (`CLOUDRUN_SERVICE_URL`). |
| `additional_containers` | `[]` | Yes | In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). Use for sidecars the app must reach over a non-HTTP/loopback protocol that Cloud Run service-to-service cannot carry, e.g. a MongoDB the app connects to at 127.0.0.1:27017. The main (ingress) container starts after every sidecar whose startup_tcp_port is set. mount_nfs mounts the shared Filestore volume (requires enable_nfs=true) at nfs_mount_path, e.g. for a database data dir. Example: [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | Separate Cloud Run services named `$SERVICE-<name>`. Their URL is injected into the main container as `<NAME>_URL` (or `output_env_var_name`). Default ingress is internal-only. |
| `application_database_name` | `"crappdb"` | Yes | **Inert.** The database is always named after `$SERVICE` (hyphens → underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inert.** The user is always named after `$SERVICE`. |
| `application_description` | see `variables.tf` | Yes | Description recorded on the Cloud Run service. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Human-readable name for the platform UI and dashboards. |
| `backup_file` | `"backup.sql"` | **No** | A bare **filename** — the module builds `gs://gcs-$SERVICE-backups/<file>` itself. |
| `container_build_config` | see `variables.tf` | Yes | Dockerfile path/content, context, `build_args`, target repo, `base_image` for the custom build. |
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
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Dolibarr as its own service account so no other app can read its administrator or database password |
| Lab 3 — Application Identity | Bump `application_version` and trace the new image and revision it produces, and see which identity fields do nothing |
| Lab 4 — Runtime & Scaling | Size CPU/memory, remove Dolibarr's cold start, see why it runs one instance, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of the Dolibarr login page |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | Reschedule the database backup, take one on demand, see that it carries the documents share too, and walk through restoring it |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against the app database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Dolibarr with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | Read the NFS mount on Dolibarr's data root, add a bucket and a GCS Fuse mount, and prove an uploaded document survives a new revision |
| Lab 12 — Database Backend | Find the app's database and credentials, read the `DOLI_DB_*` aliases, and run an automatic password rotation end to end |
| Lab 13 — Jobs & Scheduled Tasks | Add your own job after the built-in `db-init` job, and add a scheduled job that checks the login page |
| Lab 14 — Observability & Health | Tune Dolibarr's probes to its first boot, create an uptime check and a custom alert policy |
| Lab 21 — Redis Cache | See which Redis variables the module injects, and why Dolibarr does not use them |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
