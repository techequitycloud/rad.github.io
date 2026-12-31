---
title: "Budibase on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Budibase on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Budibase on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Budibase_CloudRun)**

> **Budibase is no longer offered on Cloud Run. Use [Budibase on GKE](../modules/Budibase_GKE.md) instead.** Budibase keeps
> its whole database inside the container, and Cloud Run replaces containers: at an update, and at
> times of its own choosing. Every replacement erases all apps, users and files. A **new** deployment
> of this module is therefore refused. An **existing** one can still be deleted, and its update stops
> until you confirm with `erase_data_on_update = true`. **Export your data now, before anything else:**
> see [Move an existing site to GKE](../modules/Budibase_CloudRun.md#move-an-existing-site-to-gke).
>
> To learn Budibase, follow the [GKE lab](Budibase_GKE.md). This page stays for owners of an existing
> Cloud Run site: Task 1 no longer works, and every feature lab that applies a change needs
> `erase_data_on_update = true` and can erase the site.

## Overview

**Estimated time:** core path (Tasks 1–2) about 40–55 minutes, most of it waiting for the image
build and the first deploy; each feature lab 10–30 minutes; every lab end to end about 6–7 hours.

Budibase is an open-source low-code platform for building internal tools, forms and portals on
top of your data. The **Budibase on Cloud Run** module runs the all-in-one `budibase/budibase`
image, which bundles CouchDB, MinIO, Redis and the Budibase apps, worker and nginx proxy in **one
container** serving HTTP on port 80. The module builds a thin wrapper image with Cloud Build
(`FROM budibase/budibase:<application_version>`, default `3.39.29`; it adds nothing, it only pins
the tag) and runs it as a Cloud Run v2 service (gen2) sized at 4 vCPU / 8 GiB, with CPU always
allocated and exactly one instance (`min_instance_count = max_instance_count = 1`). There is **no
Cloud SQL database** (`database_type = "NONE"`): Budibase's state lives inside the container. It is
a thin wrapper: the Budibase-specific pieces (the wrapper Dockerfile, seven generated internal
credentials in Secret Manager — `INTERNAL_API_KEY`, `JWT_SECRET`, `MINIO_ACCESS_KEY`,
`MINIO_SECRET_KEY`, `API_ENCRYPTION_KEY`, `REDIS_PASSWORD`, `COUCH_DB_PASSWORD` — the
generated password of the first administrator, and the environment `BUDIBASE_ENVIRONMENT=PRODUCTION`, `SELF_HOSTED=1`, `COUCH_DB_USER`, `LOG_LEVEL`)
come from the shared Budibase application configuration, and everything else — networking,
secrets, jobs, security and monitoring — comes from the App_CloudRun foundation.

> **Every new revision starts with an empty Budibase.** Budibase keeps all of its state — the
> bundled CouchDB documents (users, apps, data) and the MinIO object store — under `/data` inside
> the container, and this module mounts nothing there. Any update that creates a new revision
> (a new image, a changed environment variable, a resized container, a new mount) starts a fresh
> instance whose `/data` is empty, and so does Cloud Run replacing an instance. Treat this variant
> as a demo; for a Budibase you keep, use the GKE variant, which puts `/data` on a persistent
> disk.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not
Budibase's app-building features. It is many labs in one: everyone deploys and verifies a
baseline, then you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  signing in as the first Budibase administrator. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Two groups (custom SQL, database) have
  nothing to act on because there is no database; their labs explain why and show the guards.
  The backup group copies the module's buckets, which hold none of Budibase's own data.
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
| Task 1 | 1 | Deploy Budibase with defaults, sign in as the administrator, and find every resource it created | 40–55 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Budibase as its own service account so no other app can read its internal credentials | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Understand why Budibase runs as one always-on 4 vCPU / 8 GiB instance, and what scaling or a new revision does to its data | 20–30 min | Yes (always-on instance) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL and put Google sign-in in front of Budibase | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager-backed environment variables and see credential-named values moved into Secret Manager automatically | 20 min | Negligible | None |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | See what the scheduled backup copies when there is no database, and what does protect a Budibase app | 10 min | No | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | See why custom SQL scripts are refused on Budibase, which has no SQL database | 5 min | No | None |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Budibase with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Add a bucket and a GCS Fuse mount, and see why neither can hold Budibase's `/data` | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Understand Budibase's "no database" configuration and the plan-time guards that keep it consistent | 10 min | No | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own chained initialization jobs and a scheduled job that checks Budibase's status endpoint | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read Budibase's probes, see why the revision is Ready before the app is, and add an uptime check and a custom alert | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | See exactly which Redis variables the module injects, and how setting `redis_auth` changes them | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Budibase from the RAD platform, sign in as its administrator, and locate every
  resource it provisions.
- Explain why this variant is ephemeral, and which changes wipe its data.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, Artifact Registry, and shared service
  accounts this module depends on). You do not need to deploy this yourself
  first — the platform automatically detects whether it already exists in the
  target project and provisions it before this module if not (see Task 1).
- A Google Cloud project with **billing enabled**, and enough regional Cloud Run CPU quota for
  one always-on 4 vCPU instance.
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

Task 1 adds `SERVICE`, `SERVICE_URL` and `JWT_SECRET_ID`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on the Foundation found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Budibase (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform generates the seven internal credentials and the administrator's password into Secret Manager, builds the wrapper
   image with Cloud Build (`FROM budibase/budibase:3.39.29`), and starts the service. There is no
   database and no initialization job. First deploys take roughly **20–35 minutes**, most of it the
   image build.

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~budibase" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   JWT_SECRET_ID=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~budibase-jwt-secret" --format="value(name.basename())" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "JWT secret: $JWT_SECRET_ID"
   ```

The baseline with defaults: 4 vCPU / 8 GiB, CPU always allocated, exactly one instance, gen2,
no database (`database_type = "NONE"`, `enable_cloudsql_volume = false`), no NFS, Redis off, and
three buckets: `gcs-$SERVICE-data` (from `storage_buckets`), `gcs-$SERVICE-storage` (added by the
Budibase configuration) and `gcs-$SERVICE-backups` (always created by the foundation). **Nothing
mounts any of them**: Budibase's own data stays on the container's `/data`.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |

## Task 2 — Access & verify the baseline [Manual]

1. Wait for Budibase to answer. The revision is `Ready` before the app is, so poll rather than
   trusting one request:

   ```bash
   for i in $(seq 20); do
     code=$(curl -s -o /dev/null -w "%{http_code}" "$SERVICE_URL/builder"); echo "$(date +%T) $code"
     [ "$code" = "200" ] && break; sleep 15
   done
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$SERVICE_URL/"   # 301 …/builder
   ```

   Expect `502` for the first minute or two after a new instance starts, then `200`. *The ~80 s of
   502 behind a `Ready` revision is from the 2026-08-15 baseline.* `/` redirects to `/builder`; the liveness probe calls `/` and accepts the
   redirect.

2. Check what the start-up wiring gave Budibase:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('BUDIBASE_ENVIRONMENT','SELF_HOSTED','COUCH_DB_USER','LOG_LEVEL','INTERNAL_API_KEY','JWT_SECRET','MINIO_ACCESS_KEY','MINIO_SECRET_KEY','API_ENCRYPTION_KEY','REDIS_PASSWORD','COUCH_DB_PASSWORD','DB_HOST')})"
   ```

   Expected: `BUDIBASE_ENVIRONMENT = PRODUCTION`, `SELF_HOSTED = 1`, a `COUCH_DB_USER`, a
   `LOG_LEVEL`, the seven credentials as `<secret>` references, and **no** `DB_HOST` — there is
   no Cloud SQL database.

3. **Sign in as the administrator.** Budibase already created the account, so nobody else can claim
   the site. Read the password (the secret's name is also the deployment output
   `admin_password_secret`):

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~budibase AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Open `$SERVICE_URL/builder` in a browser, sign in with the email in `admin_email` (default
   `admin@example.com`) and this password, then create an app to confirm writes work.

4. See the ephemerality for yourself (optional, 5 minutes): after creating the app,
   force a new revision with a harmless change — **Update** with
   `environment_variables = { LAB_REVISION = "2" }` — wait for `/builder` to return 200, and
   reload: you must sign in again and your app is gone. Revert the variable afterwards (that
   is another new revision). *This follows from the code (nothing is mounted at `/data`); it was
   not part of the test record.*

What the baseline provisioned, in one view:

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # $SERVICE-files-export
gcloud secrets list --project="$PROJECT" --filter="name~budibase" --format="value(name.basename())"
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
```

Expect one job (`$SERVICE-files-export`, the files backup of Lab 7), eight `secret-<tenant><hash>-budibase-…` secrets (seven credentials and `…-admin-password`), and the three buckets listed
above.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Budibase as its own least-privilege service account inside a shared project.

**You will:** add support users and labels · switch the runtime identity to a dedicated service
account · read how the optional IAM-deny fence works and why it needs organisation-level access.
**Time:** 20–25 min · **Cost:** none · **Prerequisites / external setup:** the fence needs
`roles/iam.denyAdmin` and `roles/resourcemanager.tagAdmin`, and `iam.denyAdmin` can only be
granted at **organisation** (or folder) scope — a project Owner alone cannot enable it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users granted IAM access and monitoring alerts. (e.g., ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources created by this module. (e.g., &#123; env = "prod", team = "support" }) |
| `dedicated_service_account_id` | `""` | **No** | Run this application as its OWN service account (this account ID, 6-30 characters: lowercase letters, digits and hyphens) instead of the tenant-shared cloudrun-sa-&lt;tenant>. The dedicated account gets only the network, Cloud SQL client and logging roles project-wide, plus access to this application's own secrets, buckets and jobs, so it cannot read other applications' secrets and they cannot read its. Use it for any application that runs instructions influenced by untrusted input, such as an AI agent. Empty keeps the shared account. Switching a running deployment can break an app that relied on the shared account's project-wide grants. |
| `fence_enabled` | `false` | **No** | Fences this application off inside a shared project: its secrets, buckets, service and jobs are tagged, and an IAM deny policy lets only its own service account and fence_administrators reach them, so the tenant-shared account loses its project-wide access to them. Requires dedicated_service_account_id. The deployer needs roles/resourcemanager.tagAdmin and roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Email addresses of people who may still reach this application's fenced resources when fence_enabled is on: whoever deploys it, and break-glass administrators. (e.g., ['admin@example.com']) |

#### Step 1 — Configure

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "erp" } # lowercase keys/values
dedicated_service_account_id = "budibase-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: budibase-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~budibase-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Budibase still works under the new identity (its secrets are readable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/builder"   # expect 200 (after the ~2 min start-up)
```

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- Read the secret's IAM policy to see the per-secret grant:
  `gcloud secrets get-iam-policy "$JWT_SECRET_ID" --project="$PROJECT"`.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves Budibase back to the shared account. Switching the
  identity creates a new revision, so the Budibase data is reset (see the Overview).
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

*Dedicated service account verified on `Odoo_CloudRun`; the fence was not exercised there either (it needs organisation roles); not re-run on Budibase.*

---

### Lab 3 — Application Identity (Group 3)

> **Objective:** change how the application is named and versioned, and trace a version bump through to a new image and revision.

**You will:** set a display name and description · bump `application_version` and watch a new build and revision roll out · confirm which name must never change.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"budibase"` | **No** | Internal identifier for the application. Used as a base name for Cloud Run service and Secret Manager secrets. (e.g., 'budibase') |
| `display_name` | `"Budibase"` | Yes | Human-readable name for the application. Shown in the platform UI. (e.g., 'Budibase Low-code Platform') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Budibase open-source low-code platform on Cloud Run') |
| `application_version` | `"3.39.29"` | Yes | Budibase release to run, as an exact tag of its image. 'latest' means the tested release 'v4.6.0', so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. |
| `admin_email` | `"admin@example.com"` | **No** | Sign-in email of the first administrator, created with a generated password (Secret Manager, output `admin_password_secret`). Only used while the site has no user yet. (e.g., 'admin@example.com') |

#### Step 1 — Configure

```hcl
display_name        = "Budibase (lab)"                 # free text
description         = "Budibase lab deployment"        # becomes the Cloud Run service description
application_version = "<an exact budibase/budibase tag>"   # default 3.39.29
```

**What the Budibase fields in this group do:**

- `display_name` is the name shown in the platform and on the monitoring dashboard.
- `description` is passed to the Budibase application configuration **and** merged back into it by
  this wrapper, so it does reach the Cloud Run service description.
- `application_version` is the `budibase/budibase` tag the wrapper image is built `FROM`. It is
  passed as the build argument `BUDIBASE_VERSION` (not `APP_VERSION`, which the foundation sets
  itself), so the tag you choose is the tag you get. Pick one that exists on Docker Hub's
  `budibase/budibase` page.

#### Step 2 — Apply

**Update** with advanced mode. A version change runs a **Cloud Build** build of the wrapper image
(a few minutes) and creates a new revision; the description updates the service in place.
**The new revision starts with an empty Budibase** — export any app you built first (Lab 7).

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(description,spec.template.spec.containers[0].image)"
# Budibase lab deployment   …/budibase:<your tag> (or its digest)
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
```

Then open `/builder` and sign in with the password from Secret Manager (new revision, empty `/data`); the version is shown
in the builder's settings. *Version bump, build and new revision verified on `App_CloudRun`; not re-run on Budibase.*

#### Explore further

- Leave `application_version` unchanged and set `container_build_config` only to see that the
  wrapper is rebuilt from the same tag; the image digest changes only if Docker Hub's tag moved.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the form does not warn. Both are embedded in every resource name; a change creates a brand-new service, buckets and secrets and orphans or destroys the old ones — including the seven internal credentials.
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check rejects names that are too long.
- A tag that does not exist fails the Cloud Build step; the service keeps its previous revision.
- `application_version = "latest"` builds the tested release `v4.6.0`, not whatever Docker Hub
  currently calls latest.

#### Revert

```hcl
display_name        = "Budibase"
description         = "Budibase - Open-source low-code platform for building internal tools, forms, and portals"
application_version = "3.39.29"
```

(Copy the exact default `description` from the form if it differs.)

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** understand why Budibase runs as one always-on 4 vCPU / 8 GiB instance, and
> what changing that does to its data.

**You will:** read the runtime settings back · tag the service with labels and annotations · see
why scale-to-zero, a second instance and traffic splitting all lose or split Budibase data.
**Time:** 20–30 min · **Cost:** the baseline already holds an always-on 4 vCPU instance ·
**Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision infrastructure only. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Use 'prebuilt' to deploy an existing image directly, or 'custom' to build a modified image from source using Cloud Build. |
| `container_image` | `""` | Yes | Full URI of the container image to deploy. Leave blank to use the default Budibase image. |
| `cpu_limit` | `"4000m"` | Yes | CPU limit allocated to each container instance. The all-in-one image cold-starts ~10 heavyweight processes (CouchDB/Erlang, clouseau/JVM, LiteLLM/Python, bundled Postgres, Redis, MinIO, Node app+worker, nginx); on Cloud Run gen2 the first exec of each large binary page-faults in from the streamed image, which is CPU-bound, so 4 vCPU (8 with startup boost) is needed to bind the nginx port before the startup window elapses. (e.g., '4000m') |
| `memory_limit` | `"8Gi"` | Yes | Memory limit allocated to each container instance. The Budibase all-in-one image co-locates CouchDB + MinIO + Redis + bundled LiteLLM (Python) + its own Postgres + clouseau (Java -Xmx2G) + the Node app/worker in ONE container; at just-booted idle that is already ~2.75Gi, and on Cloud Run gen2 the writable /data dir (CouchDB/MinIO/SQS/litellm-postgres state) is in-memory and ALSO counts against this limit — so 4Gi OOM-loops (instance restarts ~every 60s). 8Gi is the reliable minimum (also the max allowed for 2 vCPU). (e.g., '8Gi') |
| `cpu_always_allocated` | `true` | Yes | When true, CPU is allocated at all times (cpu_idle=false, instance-based billing). Defaulted TRUE for Budibase: the container runs SERVER_ROLE=all_in_one (web + Celery worker + beat), and the worker/beat must keep processing ingested error events, scheduled cleanup, and notifications between requests. Request-based billing would throttle the worker to ~0 CPU when idle. Keep true with min_instance_count>=1. |
| `container_resources` | `null` | Yes | CPU and memory resource limits allocated to each container instance. cpu_limit is specified in millicores (e.g., '2000m'). memory_limit is specified in Mi or Gi (e.g., '4Gi'). When set, overrides cpu_limit and memory_limit. |
| `min_instance_count` | `1` | Yes | Minimum number of Cloud Run container instances to keep running. Budibase defaults to 1: the all-in-one container runs bundled CouchDB + MinIO + Redis and holds all state locally, so scale-to-zero would lose the running data store. NOTE: Cloud Run has no durable local disk, so a Cloud Run deployment is ephemeral/demo-only — use the GKE variant (block PVC on /data) for persistence. |
| `max_instance_count` | `1` | Yes | Maximum number of Cloud Run container instances. Budibase holds all state in the single all-in-one container, so it must run as ONE instance — keep at 1 (multiple replicas would not share data). |
| `container_port` | `80` | Yes | TCP port that Budibase listens on inside the container. The all-in-one image's nginx proxy serves the whole app on port 80. |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended). |
| `timeout_seconds` | `300` | Yes | Maximum request duration in seconds before Cloud Run returns a 504. (e.g., 300) |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar for secure PostgreSQL Unix socket connections. Budibase bundles its own CouchDB and uses no external SQL database, so this defaults false. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Cloud Run service resource. |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Always true for Budibase (Docker Hub image). |
| `traffic_split` | `[]` | Yes | Traffic allocation across Cloud Run revisions for canary deployments. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. (e.g., 'http1' or 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path for the Cloud SQL Auth Proxy Unix socket. (e.g., '/cloudsql') |

**Why the defaults are what they are.** The one container runs CouchDB, MinIO, Redis, LiteLLM and
the Budibase apps, worker and proxy under pm2. That is why it needs 4 vCPU / 8 GiB, and why
`cpu_always_allocated = true`: the background processes keep working between requests, and with
request-based CPU they would be throttled. `min_instance_count = 1` keeps the one instance alive —
at `0`, Cloud Run removes the idle instance after about 15 minutes and, with it, every app and
user in `/data`. `max_instance_count = 1` stops a second instance from starting with its own,
separate, empty CouchDB.

#### Step 1 — Configure

Change only settings that do not touch the data path:

```hcl
timeout_seconds     = 600                            # long-running builder requests
service_labels      = { tier = "lowcode" }
service_annotations = { "lab/owner" = "<your-name>" }
```

#### Step 2 — Apply

**Update**. A new revision is created (labels and annotations are part of the template), so the
Budibase data is reset (see the Overview). About 3–5 minutes plus Budibase's own start-up.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier|lab/owner|execution-environment"
```

Expected: `cpu: 4000m` (or `'4'`), `memory: 8Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'false'` (always allocated), `execution-environment: gen2`,
`timeoutSeconds: 600`, plus your label and annotation. *Verified on `App_CloudRun`; not re-run on Budibase.*

#### Explore further

- **Read, don't change, the data-path settings.** `traffic_split` would send part of the traffic
  to an older revision — whose instance has its own, different `/data` — so users would see two
  different Budibases depending on the request. `min_instance_count = 0` loses everything after
  15 idle minutes. `max_instance_count = 2` gives each instance its own CouchDB. None of these is
  useful on this variant.
- `container_image_source = "prebuilt"` with `container_image = "budibase/budibase:<tag>"` would
  skip the wrapper build and mirror the upstream image instead (*code only*).

#### Watch out for

- **Memory.** Do not go below the 8 GiB default without measuring: the five processes share it,
  and an out-of-memory kill restarts the container with an empty `/data`.
- `container_port` must stay 80 — the bundled nginx proxy listens there.
- `enable_cloudsql_volume = true` is refused at plan time: there is no database for the proxy
  to connect to.
- `cloudsql_volume_mount_path` and `container_protocol` have nothing to act on here.
- An always-on 4 vCPU instance holds a quarter of a typical 16-vCPU regional Cloud Run quota
  around the clock.

#### Revert

```hcl
timeout_seconds     = 300
service_labels      = {}
service_annotations = {}
```

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Budibase's `run.app` URL and require a
> Google sign-in before anyone sees the Budibase login page.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the
Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Controls which traffic sources can reach the Cloud Run service. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Controls which outbound traffic is routed through the VPC. |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy to require Google identity authentication. |
| `iap_authorized_users` | `[]` | Yes | Users granted access through IAP. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. (e.g., ['group:support@example.com']) |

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
curl -s "$SERVICE_URL/builder" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/builder` returns 200. *Verified on `App_CloudRun`; not re-run on Budibase.*

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  now returns **403**, while a browser signed in as an authorised user reaches the Budibase login.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Budibase reachable
  by nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Budibase's outbound calls (the REST and database
  data sources your apps query, SMTP, AI providers) through Cloud NAT. Use it when a data source
  sits on a private network or allowlists a fixed egress address. Check the service still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; Budibase's own 404
  page = wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a sign-in in front of Budibase; Budibase still requires its own login behind it.
- Every apply in this lab creates a new revision, which resets Budibase's data.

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

> **Objective:** pass configuration and credentials to Budibase safely, and see the module keep
> credential-looking values out of plain text.

**You will:** add plain env vars · reference an existing Secret Manager secret · watch a
credential-named variable get converted to a secret automatically.
**Time:** 20 min · **Cost:** negligible (one or two secrets) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision. Use for non-sensitive Budibase configuration. (e.g., &#123; ZAMMAD_RAILSSERVER_HOST = "0.0.0.0" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of env var name to secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values written directly into Secret Manager during deployment. Use when the secret value is known at plan time and must be injected without referencing an existing secret. All values are treated as sensitive. (e.g., &#123; MY_API_KEY = "secret-value" }) |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created before proceeding. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets in Secret Manager. (e.g., '2592000s' for 30 days) |

#### Step 1 — Configure

Create the secret you will reference (pinned to your region, which RAD-managed projects require):

```bash
printf 'lab-secret-value' | gcloud secrets create budibase-lab-secret --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  LOG_LEVEL         = "debug"                 # a Budibase setting: overrides the module's value
  BUDIBASE_LAB_MARK = "group-6"
  SMTP_PASSWORD     = "not-a-real-password"   # credential-named: will be moved to Secret Manager
}
secret_environment_variables            = { BUDIBASE_LAB_SECRET = "budibase-lab-secret" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

#### Step 2 — Apply

Expect one new secret (for `SMTP_PASSWORD`), IAM grants on the secrets, and a new revision (which
resets the Budibase data). About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (LOG_LEVEL|BUDIBASE_LAB_MARK|BUDIBASE_LAB_SECRET|SMTP_PASSWORD)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-smtp-password"
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50   # more verbose with LOG_LEVEL=debug
```

Expected: `LOG_LEVEL` (now `debug`) and `BUDIBASE_LAB_MARK` have plain `value:` lines;
`BUDIBASE_LAB_SECRET` and `SMTP_PASSWORD` have `secretKeyRef` blocks (no plaintext); a secret
named `secret-$SERVICE-env-smtp-password-...` exists. *Verified on `App_CloudRun`; not re-run on Budibase.*

#### Explore further

- Set `protect_sensitive_environment_variables = false` and re-apply: `SMTP_PASSWORD` now shows
  as plain text to anyone with read access to the service — the reason the default is `true`.
- Reference a secret that does not exist: the plan prints a warning naming it (it does not fail),
  and the revision then fails to start because the secret cannot be resolved.
- **Budibase settings by environment variable.** Budibase reads its self-hosting options from the
  environment, so this group is where you would set them (for example SMTP for invitation
  emails). Check the variable names against the Budibase documentation for your tag.

#### Watch out for

- **Do not override the seven internal credentials** (`INTERNAL_API_KEY`, `JWT_SECRET`, the MinIO
  keys, `API_ENCRYPTION_KEY`, `REDIS_PASSWORD`, `COUCH_DB_PASSWORD`) and do not add versions to
  their secrets: Budibase keys its stored data with them.
- `secret_rotation_period` only schedules rotation notifications on secrets; it rotates nothing.
- Secrets are read when an instance starts. A new version of a referenced secret reaches Budibase
  only on the next revision or instance restart.
- In a RAD-managed project, secrets must be pinned to the deployment region; a secret with
  automatic (global) replication is refused by the location policy.

#### Revert

```hcl
environment_variables                   = {}
secret_environment_variables            = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

Then delete the secret you created: `gcloud secrets delete budibase-lab-secret --project="$PROJECT" --quiet`.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** see what the foundation's scheduled backup copies on a module without a database,
> and what does protect a Budibase app.

**You will:** find the files backup job and its schedule · see what `backup_retention_days`
does here · learn what an import does here · export an app from Budibase itself.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated database backup. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. |
| `backup_source` | `"gcs"` | **No** | Source for backup import: 'gcs' or 'gdrive'. |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to import. For GCS source, provide the filename within the backups bucket (e.g., 'backup.sql'). For Google Drive source, provide the file ID. Only used when enable_backup_import is true. |
| `backup_format` | `"sql"` | Yes | Format of the backup file. (e.g., 'sql', 'gz') |

**What applies here.** With `database_type = "NONE"` the foundation finds no Cloud SQL instance, so
it creates no `db-export` job. Because this site has buckets of its own, it creates the job
`$SERVICE-files-export` instead, and the scheduler `$SERVICE-backup-schedule` starts it at
`backup_schedule`. The job copies the files of `gcs-$SERVICE-data` and `gcs-$SERVICE-storage` into
`files/data/` and `files/storage/` of the backups bucket `gcs-$SERVICE-backups`; there is no
`backups/backup-<time>.tar.gz` archive, because the site has no folder on the shared disk.
**Budibase's own data is not in this backup**: it stays on the container's `/data`, and nothing
mounts the two buckets. `backup_retention_days` has nothing to remove on this site: the backup job
removes archives older than that many days, and a site with only buckets has none; the running copy
in `files/` is never pruned. `enable_backup_import = true` is no longer refused at plan time; the
end of Step 3 says what it does here. The remaining import fields (`backup_source`, `backup_file`,
`backup_format`) are only read by an import.

#### Step 1 — Configure

```hcl
backup_retention_days = 21          # how long the backup job keeps archives (this site has none)
```

#### Step 2 — Apply

**Update**. Only the backup job's retention setting changes; the
service is not touched. About 1 minute.

#### Step 3 — Verify

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-files-export"   # one job
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep "$SERVICE"                       # $SERVICE-backup-schedule
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle            # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Do not submit `enable_backup_import = true` on this running site. Before the files backup existed
the plan refused it (*"enable_backup_import = true requires database_type to be set to a valid
database engine (not "NONE")."*); now the update creates the job `$SERVICE-files-import` and runs
it. A site without a folder on the shared disk has no archive, so `backup_file` can stay as it is:
the job copies each bucket back from `files/<bucket>/` of the site's backups bucket, and only when
none of the site's buckets holds a file. On this site the two buckets hold none of Budibase's data
and are empty unless you put something there, so the backups bucket holds no copy of them either:
the job stops with *"… holds no copy of a bucket of this site, so there is nothing to restore.
Nothing has been changed."* and the update fails. With files in a bucket it stops with *"… already
holds files"* instead. An import could not bring a Budibase app back in any case: the apps are not
in the buckets. To restore, deploy a new site with `deploy_application = false`, copy the folder
`files/` of the old site's backups bucket into the new one (`gcloud storage rsync -r
gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), then update with `deploy_application = true` and
`enable_backup_import = true`; see *A site that has only buckets* in the [App_CloudRun
guide](../modules/App_CloudRun.md). *Read from the foundation's code (`App_CloudRun/files_backup.tf`
and its two scripts); not run on Budibase. The "no database" configuration is proven on `App_CloudRun`.*

**Protecting a Budibase app.** Use Budibase's own export: in the builder, open an app's menu and
export it to a file on your workstation; import it into a new Budibase later. Because every new
revision of this variant starts empty, export before any **Update**. *Budibase product behaviour,
not tested here.*

#### Watch out for

- The backups bucket is deleted with the deployment, and on this module it holds only the copies
  of the two buckets, which are empty unless you put something there.

#### Revert

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 8 — CI/CD & GitHub Integration (Group 8)

> **Objective:** switch Binary Authorization on for the service, see what it does and does not do, and understand (or run) the GitHub-driven build and Cloud Deploy promotion pipeline.

**You will:** enable Binary Authorization and read the setting back from the service and its siblings · see a plan-time guard on the Cloud Deploy toggles · *(external)* connect a GitHub repository and build on push · *(external)* promote a release through dev → staging → prod.
**Time:** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Cost:** none (Cloud Deploy stages add services) · **Prerequisites / external setup:** **[External setup required]** for CI/CD only — a GitHub repository you control and either a Personal Access Token (scopes `repo`, `admin:repo_hook`) or a Cloud Build GitHub App installation ID. Binary Authorization needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger for automatic deployment from GitHub. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository. (e.g., 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Yes | GitHub Personal Access Token for Cloud Build authentication. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced configuration for the Cloud Build trigger. |
| `enable_cloud_deploy` | `false` | **No** | Switches CI/CD from direct Cloud Build deployments to a Cloud Deploy pipeline. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of promotion stages for the Cloud Deploy pipeline. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image and lets Cloud Run check images against the project's Binary Authorization policy. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the policy requires attestations. The policy belongs to the whole project and is set in Services_GCP (binauthz_evaluation_mode). |

#### Step 1 — Configure

Binary Authorization (no external setup):

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` is declared on this module but **not forwarded** by
`Budibase_CloudRun/main.tf`, so the foundation's default (`ALWAYS_ALLOW`) applies whatever you
set; Binary Authorization is recorded on the service but nothing is blocked.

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

Expect a trigger whose name contains your tenant and application name, and a new build (and revision) for each push to the branch. *Binary Authorization verified on `App_CloudRun`; the GitHub pipeline is external setup and is not part of that record.*

Budibase is already built from a Dockerfile (the one-line wrapper in the Budibase configuration), so a repository holding that Dockerfile is enough for the trigger to build it. Every pushed build creates a new revision, and with it an empty Budibase.

#### Explore further

- **Guard rails.** Submit `cicd_enable_cloud_deploy = true` alone, then `enable_cloud_deploy = true` without `enable_cicd_trigger`: both fail at plan with an explicit message.
- **Cloud Deploy** *(external)*: with the trigger working, set `enable_cloud_deploy = true` and `cicd_enable_cloud_deploy = true`. Inspect `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` and the stage services `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. Promotion into `prod` waits for approval (`require_approval = true`).

#### Watch out for

- A stricter policy (`REQUIRE_ATTESTATION`) is set in `Services_GCP`, not here. It counts for the whole project and refuses every image that has not been signed by each attestor in the policy, rollbacks included.
- Cloud Deploy is a **second code path**: each stage has its own service and jobs — and, on Budibase, its own empty `/data`. A Cloud Deploy prebuilt deployment mirrors its image like the direct path.
- The GitHub token is needed only for the first connection; it is then kept in Secret Manager.

#### Revert

Set `enable_binary_authorization = false` (and `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` if you set them). The service drops its policy reference; the trigger and pipeline are removed. The attestor and the signing key belong to the whole project and are not removed.

---

### Lab 9 — Custom Initialisation & SQL (Group 9)

> **Objective:** see that custom SQL scripts need a database, and that the module refuses them
> rather than silently doing nothing.

**You will:** submit the feature and read the plan-time refusal.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket after provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing custom SQL scripts. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket for SQL scripts. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as the root database user. |

Custom SQL scripts run against the app's Cloud SQL database. Budibase has none — its CouchDB is
inside the container and does not speak SQL.

#### Step 1 — Configure

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Step 2 — Apply

**Update**. The plan fails: *"enable_custom_sql_scripts = true requires database_type to be set to
a valid database engine (not "NONE")."* Nothing is changed. `custom_sql_scripts_use_root` is read
only by that job.

#### Step 3 — Verify

The deployment's last operation shows the plan failure and the service still serves its current
revision (`curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/builder"` → 200). *The guard is
in the foundation's validation; "no database" is proven on `App_CloudRun`.*

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Budibase behind a global HTTPS load balancer with a web application firewall,
> optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Budibase on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
on CDN.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables Cloud Armor WAF fronted by a Global HTTPS Load Balancer. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted for administrative access. |
| `application_domains` | `[]` | Yes | Custom domain names for the Cloud Armor Load Balancer. |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer. |
| `max_images_to_retain` | `7` | Yes | Maximum number of container images to keep in Artifact Registry. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | Automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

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

# Budibase through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/builder"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/builder?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/builder?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**. *Verified on `Odoo_CloudRun`; not re-run on Budibase.*

#### Explore further

- **Custom domain:** create an `A` record for `apps.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["apps.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/builder" | grep -i location`.
- Check CDN hits with `curl -sI "https://$LB_HOST/builder" | grep -i -E "age|cache"`
  on repeated requests.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- Sign in through the load-balancer hostname, not the closed `run.app` URL, once Cloud Armor is
  on. Budibase's sessions are tied to the host you signed in on.
- The OWASP rules can block legitimate builder requests that carry code or SQL-like text (for
  example a query or a JavaScript binding you save). If saving in the builder starts returning
  403, read the load balancer's request log for the rule that fired.
- Turning Cloud Armor on creates a new revision (ingress changes), which resets Budibase's data.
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

### Lab 11 — Cloud Storage & NFS (Group 11)

> **Objective:** add a bucket and a GCS Fuse mount, and understand why neither GCS Fuse nor NFS
> can make Budibase's `/data` durable on Cloud Run.

**You will:** add a bucket and mount it · read the mount back from the revision · read why
`/data` stays in the container.
**Time:** 20 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised in the group test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | see `variables.tf` | **No** | List of GCS buckets to provision for the application. |
| `enable_nfs` | `false` | **No** | Attaches a shared NFS volume to the Cloud Run service. MUST default false for Budibase: Cloud Run blocks container startup until every configured volume mount succeeds, so an NFS mount whose server/export is not reachable makes the container never start (no app logs, nothing ever binds port 80, ~60s restart loop). It is also useless here — the all-in-one image keeps ALL of its state (CouchDB/MinIO/Redis/bundled Postgres) under /data, NOT the nfs_mount_path (/opt/budibase/storage), so the mount persists nothing. Cloud Run has no durable local disk anyway, so this variant is ephemeral/demo-only; use the GKE variant (block PVC on /data) for real persistence. |
| `nfs_mount_path` | `"/opt/budibase/storage"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/opt/budibase/storage') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes using GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and enables CMEK encryption on storage buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption on the Artifact Registry repository. |

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                            # restate the default, or it is deleted
  { name_suffix = "lab-files", versioning_enabled = true },
]
gcs_volumes = [
  { name = "lab-files", mount_path = "/mnt/lab-files", readonly = false },   # bucket_name derived from name
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-lab-files` and a new revision with the GCS Fuse volume (the new revision
resets Budibase's data). About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -B2 -A6 "lab-files"          # a csi gcsfuse volume and a volumeMount at /mnt/lab-files
```

*Verified on `App_CloudRun`, GCS Fuse mount on a Cloud Run revision; not re-run on Budibase.* Budibase itself never reads `/mnt/lab-files`; the mount only demonstrates the mechanism.

**Why not mount something at `/data`?** CouchDB and MinIO need a local, POSIX filesystem with
reliable locking and `fsync`. GCS Fuse does not provide byte-range locking, and running a database
over network storage is the failure class this platform has documented for SQLite, MongoDB and
LevelDB. The Budibase module does not offer it, and pointing `gcs_volumes` or `nfs_mount_path` at
`/data` is *untested and not supported*. The durable option is the GKE variant, which mounts a
persistent disk at `/data`.

The other fields: `enable_nfs` (default `false`) would mount the shared NFS share at
`nfs_mount_path` (`/opt/budibase/storage`), which Budibase does not use for its data;
`nfs_instance_name` / `nfs_instance_base_name` choose the NFS server when it is on. The
`gcs-$SERVICE-storage` bucket added by the Budibase configuration is created but not mounted.

#### Watch out for

- `storage_buckets` replaces the whole list: leaving `data` out **deletes** `gcs-$SERVICE-data`
  (`force_destroy` defaults to true).
- `image_retention_days`, `max_images_to_retain` and `delete_untagged_images` (Lab 10) cannot
  prune the shared registry that Services_GCP owns.

#### Revert

```hcl
storage_buckets = [{ name_suffix = "data" }]   # DELETES gs://gcs-<SERVICE>-lab-files and its objects
gcs_volumes     = []
```

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** understand Budibase's "no database" configuration and the guards that keep it
> consistent.

**You will:** confirm there is no Cloud SQL database or proxy · see the plan refuse rotation and
the proxy · learn which fields in this group do nothing on Budibase.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Budibase bundles its own CouchDB inside the all-in-one image, so it provisions NO external managed database. |
| `db_name` | `"budibase"` | Yes | Name of the PostgreSQL database for Budibase. (e.g., 'budibase') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"budibase"` | Yes | Username of the PostgreSQL database user for Budibase. (e.g., 'budibase') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database user password. Valid range: 16-64. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after password rotation before restarting the Cloud Run service. (e.g., 90) |

**What applies here.** `database_type = "NONE"` is the Budibase default and must stay so:
Budibase's CouchDB is inside the container. With it, the foundation creates no database, no user,
no password secret for the app and no database jobs. `db_name`, `db_user` and
`database_password_length` therefore change nothing (their form text still mentions
PostgreSQL), and `rotation_propagation_delay_sec` is only read by rotation.

#### Step 1 — Configure

Submit, one at a time, each of these and read the plan error:

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

```hcl
enable_cloudsql_volume = true            # Group 4 field; refused: no instance for the proxy
```

#### Step 2 — Apply

**Update**. Each fails at plan with a message naming `database_type = "NONE"`; nothing changes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -c -E "cloudsql|DB_HOST|DB_PASSWORD"           # 0
gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-$SERVICE$" --format="value(name)"   # none
```

*`database_type = "NONE"` with `enable_cloudsql_volume = false` is proven on `App_CloudRun`; not re-run on Budibase.*

#### Watch out for

- **Do not change `database_type`.** A Cloud SQL engine would create a database Budibase never
  reads, and the plan then requires the proxy settings that go with it.

#### Revert

```hcl
enable_auto_password_rotation = false
enable_cloudsql_volume        = false
```

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring jobs next to Budibase.

**You will:** add a chained pair of initialization jobs · add a scheduled job that checks
Budibase's status endpoint · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed during deployment to initialise Budibase. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks for Budibase maintenance. |

Budibase has **no default initialization job** — it sets up its bundled CouchDB and MinIO itself
on first start — so nothing needs restating. Jobs run as separate Cloud Run Jobs: they cannot
reach the CouchDB inside the service's container, only its public endpoints.

#### Step 1 — Configure

```hcl
initialization_jobs = [
  { name = "lab-first", description = "First lab job"
    image = "alpine:3.19", execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab first job ran'"]
    cpu_limit = "1000m", memory_limit = "512Mi" },        # Cloud Run Jobs floor: 1 vCPU / 512Mi
  { name = "lab-second", description = "Runs after lab-first"
    image = "alpine:3.19", execute_on_apply = true, depends_on_jobs = ["lab-first"]
    command = ["/bin/sh", "-c"], args = ["echo 'lab second job ran'"]
    cpu_limit = "1000m", memory_limit = "512Mi" },
]
cron_jobs = [{
  name = "status-check", schedule = "*/30 * * * *", image = "curlimages/curl:8.10.1"
  # a literal URL: Cloud Run does not expand $(VAR); -f fails the job on an HTTP error
  args = ["-fsS", "<your-service-url>/builder"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Step 2 — Apply

Creates `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-status-check` and the scheduler
trigger, and runs the two init jobs in order. The service itself is not changed. About 5 minutes.

#### Step 3 — Verify

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-status-check-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-status-check-trigger" --location="$REGION" --project="$PROJECT"
gcloud run jobs executions list --job="$SERVICE-status-check" --project="$PROJECT" --region="$REGION" \
  --limit=1 --format="value(name,status.succeededCount,status.failedCount)"
```

Expected: both init jobs succeeded, `lab-second` after `lab-first`; the scheduler is `ENABLED`;
the manual run succeeded. *Verified on `Odoo_CloudRun`, Lab 13 job ordering and scheduler; not re-run on Budibase.*

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- Point the cron job at `/` instead: `curl -f` follows no redirect and treats the 301 as success,
  so it proves less than `/builder`.

#### Watch out for

- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.
- `script_path` is resolved relative to the foundation's directory; Budibase ships no job scripts.
- A job cannot back up `/data`: it runs in its own container with its own filesystem.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

Your jobs and the trigger are deleted.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** understand Budibase's probes — and why the revision is Ready before the app is —
> then add an uptime check and your own alert.

**You will:** read the live probes · add an uptime check on `/builder` · add a request-volume
alert · see which probe fields are inert.
**Time:** 20 min · **Cost:** small (uptime check) · **Prerequisites:** `support_users` (Lab 2) if
you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. The Budibase all-in-one image's nginx proxy binds port 80 within seconds but returns 502 until the bundled CouchDB/MinIO/app upstreams finish booting (~1-2 min). An HTTP probe on '/' therefore keeps failing (502) for the whole upstream-boot window and never marks the revision Ready, so the service stays down. A TCP probe passes as soon as nginx binds the port, letting the revision go Ready while the upstreams finish in the background (same pattern as the Dify web-probe). |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. Cloud Run does NOT support TCP liveness probes (only startup), so this is HTTP on '/'. A large initial_delay_seconds (240s) clears the ~1-2 min post-startup window where the proxy still returns 502 while the bundled upstreams boot; by then '/' returns 301 (a 2xx-3xx pass). |
| `startup_probe_config` | see `variables.tf` | Yes | Cloud Run service-level startup probe configuration. Determines when the container is ready to receive traffic after starting. Budibase has a slow startup due to schema migration on first boot. |
| `health_check_config` | see `variables.tf` | Yes | Cloud Run service-level liveness probe configuration. Periodically checks whether the running container is healthy. If it fails failure_threshold consecutive times, Cloud Run restarts the container. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

**The live probes come from `startup_probe` and `liveness_probe`**, which the Budibase
configuration hands to the foundation:

- `startup_probe` — **TCP** on port 80, 30 s initial delay, every 15 s, up to 40 failures (about
  ten minutes). It passes as soon as the nginx proxy binds the port, which is before the bundled
  services are ready — hence the 502s right after a start.
- `liveness_probe` — **HTTP** `GET /`, 240 s initial delay, every 30 s, 3 failures. `/` answers
  301 to `/builder`, which counts as a pass. (Cloud Run does not accept a TCP liveness probe.)

`startup_probe_config` and `health_check_config` are declared and forwarded but the foundation
uses the application configuration's probes instead, so changing them has no effect on the
revision. The Budibase configuration also defines a `readiness_probe`, which nothing reads.

#### Step 1 — Configure

```hcl
uptime_check_config = { enabled = true, path = "/builder", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "budibase-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

`min_instance_count` is already 1, so the uptime check is created (the foundation skips it on a
scale-to-zero service).

#### Step 2 — Apply

**Update**. Creates the uptime check and alert policy; the revision is unchanged. About 2 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A8 -E "startupProbe|livenessProbe"        # tcpSocket port 80 / httpGet path /
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,httpCheck.path,period)"                                  # /builder 60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~budibase-request-volume" \
  --format="table(displayName,enabled)"
```

*Verified on `App_CloudRun`; not re-run on Budibase.*

#### Explore further

- Change `health_check_config.path` to `/nope` and apply: the revision's liveness probe still
  calls `/`. That is the inert field, demonstrated.
- Restart the instance (any new revision) and watch the uptime check: it can fail for the first
  minute or two while the bundled services start.

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself.
- Do not shorten `liveness_probe.initial_delay_seconds` far below 240 s: a liveness failure
  restarts the container, and a restarted container has an empty `/data`.
- `/builder` is served by Budibase's main server; `/api/system/status` and `/health` are served by
  the worker process, so a check on them can pass while the main server is down (observed on the
  GKE variant, 2026-09-11).

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** see exactly what the module tells the application about Redis, and how setting a password changes it.

**You will:** read the injected Redis variables · change the port · set `redis_auth` and observe what is added and what is removed.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis). **Read the Budibase note under *Watch out for* before applying.**

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Enables Redis. Budibase bundles its own internal Redis inside the all-in-one image and does not consume this toggle; leave false. |
| `redis_host` | `""` | Yes | Hostname or IP of the Redis server. Leave blank to use the NFS server IP when enable_redis is true. |
| `redis_port` | `"6379"` | Yes | TCP port for the Redis server. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if not required. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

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
- **Budibase brings its own Redis** inside the container (its password is the generated
  `REDIS_PASSWORD`), so `enable_redis` defaults to `false` and should stay there. Budibase's
  services locate Redis through `REDIS_URL`; whether a `REDIS_URL` injected by this group would
  override the bundled one is *untested*. Run this lab only to read the variables, and revert
  straight away — the apply creates a new revision, which resets Budibase's data anyway.

*Verified on `App_CloudRun`, injected variables; not re-run on Budibase.*

#### Revert

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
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
| `enable_vpc_sc` | `false` | Yes | Enables VPC Service Controls perimeter enforcement. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. |
| `organization_id` | `""` | Yes | GCP Organization ID for the VPC-SC Access Context Manager policy. |
| `enable_audit_logging` | `false` | **No** | Enables detailed Cloud Audit Logs for all supported GCP services. |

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

- Read a secret's metadata (`gcloud secrets describe "$JWT_SECRET_ID" --project="$PROJECT"`) and find the entry for it in Logs Explorer — data-access entries only exist with audit logging on. Do not print Budibase's internal credentials.

#### Watch out for

- `vpc_sc_dry_run = false` on first enable can block Cloud Build, deployments and the running app at once if any identity or IP is missing from the access levels.
- With an empty `admin_ip_ranges`, VPC-SC is skipped to avoid locking administrators out.

*Verified on `App_CloudRun`, audit logging and the VPC-SC skip path; not re-run on Budibase.*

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

5. **Re-run a job** you added (Lab 13): `gcloud run jobs execute "$SERVICE-<job>" --project="$PROJECT" --region="$REGION" --wait`. Init jobs with `execute_on_apply = true` also re-run on every **Update**. Budibase has no database jobs.

6. **Export your Budibase apps before any Update** (Lab 7): every new revision starts with an empty Budibase.

7. **Mind regional quotas.** An always-on service holds Cloud Run CPU quota 24/7. Scale down with `min_instance_count = 0` through **Update**; never use `gcloud run services update --scaling=0`, which pins the service to zero instances permanently while still reporting `Ready`.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from the CLI or the Logs Explorer:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-status-check\"" \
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
- **502 right after a deploy or restart, while the revision is `Ready`:** expected for a minute or two — the TCP startup probe passes before Budibase's bundled services are up (Task 2).
- **The apps and other users are gone:** a new revision or a replaced instance started with an empty `/data` (Overview). Nothing is wrong with the deployment; re-import exported apps.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
- **App lost its Redis URL:** setting `redis_auth` withdraws `REDIS_URL` (Lab 21).
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use `/builder` (Lab 14). No uptime check at all: `min_instance_count` was lowered to 0 (Lab 4).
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

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Cloud Run service
(and with it all Budibase data), Secret Manager secrets, GCS buckets, Cloud Run Jobs,
and Artifact Registry images. Resources owned by **Services_GCP** (the VPC, shared
registry) are managed separately and are not removed here.

Feature labs can leave things behind that the module does not own — remove them yourself:

| Left behind by | What | How to remove |
|---|---|---|
| Lab 6 | Secret `budibase-lab-secret` you created | `gcloud secrets delete budibase-lab-secret --project="$PROJECT"` |
| Lab 5 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 22 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### Budibase-specific notes for Tasks 3–6

- **Ephemeral by design.** Every new revision, instance replacement or out-of-memory restart
  starts with an empty `/data`: no apps, no data, and the administrator with the password from
  Secret Manager again. Export apps from the builder
  before any **Update**, and use the GKE variant for anything you keep.
- **Never rotate the internal credentials.** `INTERNAL_API_KEY`, `JWT_SECRET`, the MinIO keys,
  `API_ENCRYPTION_KEY`, `REDIS_PASSWORD` and `COUCH_DB_PASSWORD` are generated once
  (`secret-<tenant><hash>-budibase-…`); adding a secret version would make data keyed with the
  old value unreadable on any variant that keeps its data.
- **First administrator.** Budibase creates `admin_email` with the password from Secret Manager when
  it starts without a user. A password changed in Budibase lasts until the next new revision.
- **Slow, misleading start.** Expect 502 for a minute or two after each start while the revision
  already reports `Ready`; read the logs for the pm2 processes coming up before acting.
- **Upgrades.** Change `application_version` (Lab 3); the wrapper is rebuilt by Cloud Build.
- **Tear-down.** Deleting the deployment deletes the buckets (`force_destroy`) and the secrets.
  There is no database to export.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them. Many are declared only to mirror the foundation: `Budibase_CloudRun/main.tf` does not pass them on, so changing them has no effect — those rows say so.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. |
| `credit_cost` | `300` | **No** | Number of platform credits consumed when this module is deployed. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `false` | **No** | Controls whether this module is visible to all platform users. |
| `require_services_gcp_module` | `true` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Enforcement mode for Binary Authorization. Not referenced in this application module. |
| `max_revisions_to_retain` | `7` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Maximum number of Cloud Run revisions to keep. Not referenced in this application module. |
| `db_host_env_var_name` | `""` | Yes | Extra env var for the host — on Cloud Run this is the instance's **private IP**, not the socket path. |
| `db_user_env_var_name` | `""` | Yes | Extra env var for the user. |
| `db_name_env_var_name` | `""` | Yes | Extra env var for the database name. |
| `db_port_env_var_name` | `""` | Yes | Extra env var for the port. |
| `service_url_env_var_name` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Extra env var for the service URL (`CLOUDRUN_SERVICE_URL`). |
| `elasticsearch_url` | `""` | Yes | **Inert: declared but never read by this module or the foundation** (no Elasticsearch variable reaches Budibase). Elasticsearch HTTP endpoint for Budibase full-text search. Set to the elasticsearch_endpoint output from Elasticsearch_GKE (e.g., 'http://10.0.0.20:9200'). Leave empty to disable Elasticsearch. |
| `elasticsearch_username` | `""` | Yes | **Inert: declared but never read by this module or the foundation** (no Elasticsearch variable reaches Budibase). Username for Elasticsearch authentication. Leave empty when xpack.security.enabled is false. |
| `elasticsearch_password_secret` | `""` | Yes | **Inert: declared but never read by this module or the foundation** (no Elasticsearch variable reaches Budibase). Secret Manager secret ID holding the Elasticsearch password (output as elasticsearch_password_secret_id by the Elasticsearch module). When set, injected as ELASTICSEARCH_PASSWORD and the foundation grants the workload SA secretAccessor. Leave empty for an unauthenticated cluster. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | **Not forwarded; the foundation receives `display_name` (Lab 3) instead.** Human-readable name for the platform UI and dashboards. |
| `application_description` | see `variables.tf` | Yes | **Not forwarded; the service description comes from `description` (Lab 3) instead.** Description recorded on the Cloud Run service. |
| `container_build_config` | see `variables.tf` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Build configuration for Cloud Build when container_image_source is 'custom'. Specifies the Dockerfile location, build context, build arguments, and target Artifact Registry repository. Set enabled = false to skip the build step. |
| `additional_services` | `[]` | Yes | **Not forwarded by this wrapper — the foundation default applies.** List of supplementary Cloud Run services deployed alongside the main application (sidecar pattern such as a dedicated Redis, worker, or proxy). The URL of each can be injected into the main app via output_env_var_name. |
| `additional_containers` | `[]` | Yes | **Not forwarded by this wrapper — the foundation default applies.** In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). The main (ingress) container starts after every sidecar whose startup_tcp_port is set. |
| `module_writable_secret_ids` | `{}` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Secret Manager secret IDs where the workload SA needs secretVersionAdder (write) access. Set by app modules whose post-install hooks write values back to SM. Leave empty when deploying standalone. |
| `network_name` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** VPC to attach to; empty = discover the `Services_GCP` network. |
| `prereq_subnet_cidr_override` | `""` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Primary subnet CIDR of the **inline** VPC (standalone mode only). Empty = a unique /24 derived per deployment. Ignored on a `Services_GCP` foundation, so this lab does not change it. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Cloud Run volume name used for the NFS mount. Override when a deployment requires a second NFS share with a distinct volume name. (e.g., 'nfs-data-volume', 'nfs-media-volume') |
| `sql_instance_name` | `""` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Target a specific instance instead of discovery. |
| `sql_instance_base_name` | `"app-sql"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Base name for an inline instance (standalone only). |
| `application_database_name` | `"crappdb"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Name of the database to create within the Cloud SQL instance. Injected into the application as the DB_NAME environment variable. Only used when database_type is not 'NONE'. (e.g., 'app_db') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"crappuser"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Username of the database user created for the application. Injected into the application as the DB_USER environment variable. Only used when database_type is not 'NONE'. (e.g., 'app_user') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `db_password_env_var_name` | `""` | Yes | Extra env var holding the password (same secret as `DB_PASSWORD`). |
| `enable_postgres_extensions` | `false` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Enables installation of PostgreSQL extensions listed in postgres_extensions after the database is provisioned. Only applies when database_type is a PostgreSQL variant. The list and enabled flag are normally injected from the application module configuration when called from a wrapper. |
| `postgres_extensions` | `[]` | Yes | **Not forwarded by this wrapper — the foundation default applies.** List of PostgreSQL extensions to install in the application database after provisioning via a Cloud Run job. Requires enable_postgres_extensions = true and a PostgreSQL database_type. Common extensions: 'postgis', 'uuid-ossp', 'pg_trgm', 'pgcrypto'. |
| `enable_mysql_plugins` | `false` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Enables installation of MySQL plugins listed in mysql_plugins after the database is provisioned. Only applies when database_type is a MySQL variant. Used for input validation only. |
| `mysql_plugins` | `[]` | Yes | **Not forwarded by this wrapper — the foundation default applies.** List of MySQL plugins to install in the application database after provisioning. Requires enable_mysql_plugins = true and a MySQL database_type. Common plugins: 'audit_log', 'validate_password'. |
| `job_execution_wait_timeout` | `900` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Maximum seconds a deployment waits for an initialization or database setup job execution to finish before it aborts. Bounds the provisioners that run jobs via `gcloud run jobs execute --wait`. Set it to at least the job's own task timeout times (max_retries + 1), plus a margin. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Budibase as its own service account so no other app can read its internal credentials |
| Lab 3 — Application Identity | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Understand why Budibase runs as one always-on 4 vCPU / 8 GiB instance, and what scaling or a new revision does to its data |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of Budibase |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager-backed environment variables and see credential-named values moved into Secret Manager automatically |
| Lab 7 — Backup & Maintenance | See what the scheduled backup copies when there is no database, and what does protect a Budibase app |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | See why custom SQL scripts are refused on Budibase, which has no SQL database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Budibase with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | Add a bucket and a GCS Fuse mount, and see why neither can hold Budibase's `/data` |
| Lab 12 — Database Backend | Understand Budibase's "no database" configuration and the plan-time guards that keep it consistent |
| Lab 13 — Jobs & Scheduled Tasks | Add your own chained initialization jobs and a scheduled job that checks Budibase's status endpoint |
| Lab 14 — Observability & Health | Read Budibase's probes, see why the revision is Ready before the app is, and add an uptime check and a custom alert |
| Lab 21 — Redis Cache | See exactly which Redis variables the module injects, and how setting `redis_auth` changes them |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
