---
title: "NocoDB on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy NocoDB on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# NocoDB on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/NocoDB_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 30–40 minutes, most of it waiting for the first
deploy; each feature lab 10–40 minutes; every lab end to end about 7–8 hours.

NocoDB is an open-source no-code database platform: it puts a spreadsheet-style interface, forms,
views and a REST API on top of a SQL database. The **NocoDB on Cloud Run** module deploys it as a
Cloud Run v2 service (gen2) on port 8080, backed by Cloud SQL for PostgreSQL 15 over the
instance's private IP. It is a thin wrapper: the NocoDB-specific pieces come from the shared
NocoDB application configuration — a custom image built `FROM nocodb/nocodb` with a start-up
script that assembles NocoDB's `NC_DB` connection string from the platform's database variables
(URL-encoding the password and turning on SSL for the private-IP connection) and sets the public
URL; the `db-init` job that creates the role and the database; and two generated secrets,
`NC_AUTH_JWT_SECRET`, which signs NocoDB's sign-in tokens, and the first password of the super admin
`admin@example.com`. Everything else — networking, secrets,
jobs, backups, security and monitoring — comes from the App_CloudRun foundation.

NocoDB keeps its own metadata and the tables you create in PostgreSQL. **File attachments are
not**: the module creates an `uploads` bucket and mounts it at `/usr/app/data`, where NocoDB
writes them, so attachments are kept in the bucket when the instance goes away (Lab 11). The
baseline scales to zero when idle.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not NocoDB's
no-code features. It is many labs in one: everyone deploys and verifies a baseline, then you pick
the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  creating NocoDB's first (super admin) account. Everyone does this.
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
| Task 1 | 1 | Deploy NocoDB with defaults, sign in as the administrator, and find every resource it created | 25–35 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run NocoDB as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Change the display name and description, pin `application_version` to a NocoDB release, and trace the new image and revision | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, remove cold starts, choose the image source safely, and split traffic between revisions | 30–40 min | Yes (always-on instance) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL, put Google sign-in in front of NocoDB, and grant the service account extra roles | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reschedule the database backup, take one on demand, and see which file a restore reads | 20–30 min | Low | A dump of your own to restore (optional) |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Stage ordered SQL scripts in a bucket and have the module run them against the app database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front NocoDB with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | See where NocoDB's attachments are kept, read back the default GCS Fuse mount, and prove a file survives a new revision | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | See how NocoDB finds its database through the `NC_DB_*` aliases, add an extension, and run an automatic password rotation end to end | 30–40 min | Low | None |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Extend the init-job chain without losing `db-init`, add a scheduled Cloud Run Job and a sibling Cloud Run service, and prove the sibling is reachable only through the VPC | 30–40 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Tune NocoDB's probes, create an uptime check and a custom alert policy | 20 min | Small | None |
| [Lab 15](#lab-15--access--networking-group-15) | 15 | Pin the VPC network the service attaches to | 10 min | No | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Turn on Redis for NocoDB and see exactly which variable carries it, with and without a password | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy NocoDB from the RAD platform, sign in as its administrator, and locate every resource it
  provisions.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Recognise the settings this module shows but does not use, and where NocoDB's data does and
  does not persist.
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

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
export PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format="value(projectNumber)")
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **NocoDB (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the NocoDB image in Cloud Build, creates the database password, the JWT
   secret and the first administrator password, creates the buckets, runs the `db-init` job (it creates the role and the database),
   and starts the service. NocoDB creates its own tables on first start. First deploys take
   roughly **15–30 minutes**.

3. When it completes, discover the resources with name-agnostic filters:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~nocodb" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

The baseline with defaults: 1 vCPU / 1 GiB, scale to zero (`min_instance_count = 0`,
`max_instance_count = 3`) with CPU billed only during requests, HTTP startup and liveness probes on
`/api/v1/health`, **no** Cloud SQL socket (NocoDB connects to the private IP over SSL), no NFS and
no Redis, and three buckets: `gcs-$SERVICE-data` (from `storage_buckets`), `gcs-$SERVICE-uploads`
(from the NocoDB configuration) and the foundation's `gcs-$SERVICE-backups`. The `uploads` bucket
is mounted into the container at `/usr/app/data`; the other two are not mounted.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm NocoDB is up. `/api/v1/health` is what both probes call:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/health"   # expect 200
   ```

   The first request after an idle period waits for a cold start.

2. Read the wiring NocoDB was given:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'].startswith(('NC_','DB_','GCS_'))})"
   ```

   Expected: `DB_HOST` and `NC_DB_HOST` are the Cloud SQL private IP, `NC_DB_NAME`/`NC_DB_USER`
   equal the tenant-prefixed names the foundation created, `NC_PUBLIC_URL` is the service URL,
   and `NC_DB_PASSWORD`, `DB_PASSWORD` and `NC_AUTH_JWT_SECRET` are secret references. `NC_DB`,
   the connection string NocoDB actually reads, is not in the revision: the start-up script builds
   it from the `NC_DB_*` values. `GCS_BUCKET_NAME` is unused (Lab 11).

3. **Sign in as the administrator.** At its first start, before the site is public, NocoDB creates
   the super admin `admin@example.com` with a generated password. The deployment's **Outputs** show
   `admin_password_secret`, the name of the Secret Manager secret that holds it:

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Open `$SERVICE_URL` in a browser and sign in with that password. You can then change it in
   NocoDB. Visitors can still create ordinary accounts; IAP (Lab 5) keeps them out.

4. See what else the baseline created:

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~nocodb" --format="value(name)"
   # the DB password, …-nocodb-jwt-secret and …-nocodb-admin-password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

   Rotating `NC_AUTH_JWT_SECRET` signs every user out; it does not lose data.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> NocoDB as its own least-privilege service account inside a shared project.

**You will:** add support users and labels · switch the runtime identity to a dedicated service
account · read how the optional IAM-deny fence works and why it needs organisation-level access.
**Time:** 20–25 min · **Cost:** none · **Prerequisites / external setup:** the fence needs
`roles/iam.denyAdmin` and `roles/resourcemanager.tagAdmin`, and `iam.denyAdmin` can only be
granted at **organisation** (or folder) scope — a project Owner alone cannot enable it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users granted IAM access to the project and added as recipients for monitoring alerts. (e.g., ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources created by this module. (e.g., &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **No** | Run this application as its OWN service account (this account ID, 6-30 characters: lowercase letters, digits and hyphens) instead of the tenant-shared cloudrun-sa-&lt;tenant>. The dedicated account gets only the network, Cloud SQL client and logging roles project-wide, plus access to this application's own secrets, buckets and jobs, so it cannot read other applications' secrets and they cannot read its. Use it for any application that runs instructions influenced by untrusted input, such as an AI agent. Empty keeps the shared account. Switching a running deployment can break an app that relied on the shared account's project-wide grants. |
| `fence_enabled` | `false` | **No** | Fences this application off inside a shared project: its secrets, buckets, service and jobs are tagged, and an IAM deny policy lets only its own service account and fence_administrators reach them, so the tenant-shared account loses its project-wide access to them. Requires dedicated_service_account_id. The deployer needs roles/resourcemanager.tagAdmin and roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Email addresses of people who may still reach this application's fenced resources when fence_enabled is on: whoever deploys it, and break-glass administrators. (e.g., ['admin@example.com']) |

#### Step 1 — Configure

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "data" } # lowercase keys/values
dedicated_service_account_id = "nocodb-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Step 2 — Apply

Expect new IAM bindings and the dedicated account (created on first use), notification channels
and three alert policies, label changes on existing resources, and a **new revision** (the
service account is part of the revision template). About 5–8 minutes.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: nocodb-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~nocodb-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-uploads" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# NocoDB still starts under the new identity (secrets and DB reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/health"   # expect 200
```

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
  it in a quiet period. Clearing it moves NocoDB back to the shared account.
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

> **Objective:** change how NocoDB is named and which NocoDB release it runs, and trace a version change through to a new image and revision.

**You will:** set a display name and description · pin `application_version` to a NocoDB release
and watch a new build and revision roll out · confirm which name must never change.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"nocodb"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and Secret Manager secrets. (e.g., 'nocodb', 'nocodb-hr') |
| `application_display_name` | `"NocoDB"` | Yes | Human-readable name for the application. Shown in the platform UI and Cloud Run console. (e.g., 'NocoDB', 'NocoDB Production') |
| `application_description` | `"NocoDB on Cloud Run"` | Yes | Brief description of the application's purpose. (e.g., 'NocoDB on Cloud Run') |
| `application_version` | `"latest"` | Yes | Version tag applied to the container image and used for deployment tracking. (e.g., '0.204.0', 'latest') |

**What each setting really does in this module.** `application_display_name` names the
deployment's monitoring dashboard and `application_description` becomes the service description;
both pass through the NocoDB configuration. `application_version` is the NocoDB release: the
NocoDB configuration passes it to the Dockerfile as `NOCODB_VERSION`, which picks the
`nocodb/nocodb` tag the image is built from, and it also becomes the image tag. The default
`latest` follows whatever release is newest at build time.

#### Step 1 — Configure

```hcl
application_display_name = "NocoDB (lab)"                  # free text, safe to change any time
application_description  = "NocoDB lab walkthrough"
application_version      = "<a NocoDB release tag>"        # a tag that exists on Docker Hub for nocodb/nocodb
```

Pick the release from the `nocodb/nocodb` tags on Docker Hub. Moving **forward** from the release
you run is the safe direction; NocoDB migrates its metadata on start and does not migrate back.

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build (~3–5 min) and creates a new
revision; the name fields update in place. Nothing is destroyed.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # …/nocodb:<your tag>
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

The build log's `FROM` step names `nocodb/nocodb:<your tag>`. Sign in again: your bases are
still there, because they live in Cloud SQL.

#### Explore further

- Re-apply with the *same* version: no new build or revision is created.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded
  in every resource name; a change creates a new service, database and secrets.
- A tag that does not exist fails the build, and the service keeps the previous revision.
- Take a backup (Lab 7) before a version change; NocoDB's metadata migrations go forward only.

#### Revert

```hcl
application_display_name = "NocoDB"
application_description  = "NocoDB on Cloud Run"
```

Leave `application_version` where it is, or set `latest` (another build) — not an older release.

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size NocoDB, remove cold starts when you need to, keep the image source safe, and
> roll out with traffic splitting.

**You will:** raise CPU/memory and keep one instance warm · read the image-source settings and
see why `prebuilt` is risky here · tag and split traffic between revisions.
**Time:** 30–40 min · **Cost:** yes — `min_instance_count = 1` bills an instance around the clock ·
**Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only without deploying the NocoDB container. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Use 'custom' (default) to build a wrapper image via Cloud Build with automatic DB_* → NC_DB_* env var mapping, or 'prebuilt' to deploy the official NocoDB image directly (requires manual NC_DB_* configuration). (e.g., 'prebuilt' or 'custom') |
| `container_image` | `"nocodb/nocodb"` | Yes | Full URI of the container image to deploy. Defaults to the official NocoDB image from Docker Hub. Override to use a custom-built image or a mirrored copy. (e.g., 'us-docker.pkg.dev/my-project/my-repo/nocodb:latest') |
| `container_build_config` | see `variables.tf` | Yes | Build configuration for Cloud Build when container_image_source is 'custom'. Example: &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = "" }. |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits in production. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. (e.g., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Yes | Memory limit allocated to each container instance. (e.g., '512Mi', '1Gi', '2Gi') |
| `min_instance_count` | `0` | Yes | Minimum number of Cloud Run container instances. Set to 0 to enable scale-to-zero. Valid range: 0–1000. |
| `max_instance_count` | `3` | Yes | Maximum number of Cloud Run container instances allowed to run concurrently. Valid range: 1–1000. |
| `container_port` | `8080` | Yes | TCP port that the application listens on inside the container. NocoDB defaults to 8080. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for standard HTTP/1.1 or 'h2c' for HTTP/2 cleartext. |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for faster startup and improved networking. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds that Cloud Run allows for a single request. Valid range: 0–3600. (e.g., 300) |
| `cpu_always_allocated` | `false` | Yes | When true (default) the Cloud Run container is allocated CPU at all times, not only during request processing. Set to false for low-traffic or cost-sensitive workloads where CPU throttling between requests is acceptable. Maps to the Cloud Run v2 'cpu_idle = !cpu_always_allocated' setting. |
| `enable_cloudsql_volume` | `false` | Yes | Mounts the Cloud SQL instance on the Cloud Run service as a volume exposing a Unix domain socket for socket connections to Cloud SQL. Disabled by default for NocoDB because it constructs database URLs via new URL() which rejects Unix socket paths — the private IP TCP connection is used instead. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. (e.g., '/cloudsql') |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. |

**Module-specific notes.**

- `cpu_always_allocated` defaults to **false** (request-based billing), whatever its description
  says about "true (default)". NocoDB answers requests and runs nothing on its own between them,
  so the default suits it.
- `container_image_source = "custom"` builds the NocoDB configuration's Dockerfile, whose
  start-up script is what connects NocoDB to Cloud SQL. **`prebuilt` deploys
  `container_image` (`nocodb/nocodb`) without that script**, so `NC_DB` is never set and NocoDB
  falls back to a local SQLite database on the container's disk — a working-looking app that
  loses everything on the next instance. Do not use `prebuilt` with this module.
- `container_build_config` adjusts that build (for example extra `build_args`); the NocoDB
  configuration keeps the Dockerfile and context it needs.
- `enable_cloudsql_volume` (default `false`) adds the Cloud SQL socket. NocoDB does not use it:
  the start-up script connects through `NC_DB_HOST`, which is the private IP in either case.
- `container_port` must stay `8080`.

#### Step 1 — Configure

```hcl
cpu_limit          = "2000m"
memory_limit       = "2Gi"     # large imports and big views
min_instance_count = 1         # no cold starts
max_instance_count = 3
traffic_split      = []
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling"
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/health"
```

Expected: `cpu: 2000m` (or `'2'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '3'`, and
`cpu-throttling: 'true'` (CPU only during requests, the default). The health call answers without
a cold-start delay.

#### Explore further

- **Traffic splitting / canary.** Send 10 % to the newest revision and keep 90 % on the previous
  one, with a stable tag for each:

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Verify with `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"`.
- Try `min_instance_count = 3` with `max_instance_count = 2` to see the plan-time validation.

#### Watch out for

- Several instances are fine for NocoDB's data, which is in PostgreSQL. **Attachments are in
  the `uploads` bucket, which every instance mounts** (Lab 11), so a file uploaded through one
  instance is visible from another. This was not tested with two instances.
- `memory_limit` must stay at or above 512Mi (gen2 Cloud Run's floor).

#### Revert

```hcl
cpu_limit          = "1000m"
memory_limit       = "1Gi"
min_instance_count = 0
max_instance_count = 3
traffic_split      = []
```

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach NocoDB's `run.app` URL, require a Google
> sign-in before anyone sees the NocoDB sign-in page, and grant the service account extra roles.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the
Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Controls which traffic sources are permitted to reach the Cloud Run service. (e.g., 'all', 'internal', 'internal-and-cloud-load-balancing') |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Controls which outbound traffic is routed through the VPC network. |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access NocoDB. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access through IAP. Only applies when enable_iap is true. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. Only applies when enable_iap is true. (e.g., ['group:engineering@example.com']) |
| `additional_cloudrun_sa_roles` | `[]` | Yes | Extra IAM roles to grant the Cloud Run service account in addition to the standard set. Use when the application requires GCP permissions not included in the base role list (e.g. roles/datastore.owner for Firestore user management). |

**`additional_cloudrun_sa_roles`** grants extra project-level IAM roles to the service account the
revision runs as. It is for an application that calls a Google API the standard role set does not
cover; NocoDB needs none. On the tenant-shared account (the default, Lab 2) the grant applies to
every application that shares it, so prefer a dedicated account first.

#### Step 1 — Configure

Start with ingress (no external setup):

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Step 2 — Apply

In-place update, about 2 minutes. No new database or storage changes.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/api/v1/health" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/api/v1/health` returns 200.

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/health"`
  now returns **403**, while a browser signed in as an authorised user reaches the NocoDB sign-in page.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave NocoDB reachable by
  nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends NocoDB's outbound calls (webhooks, external data
  sources) through Cloud NAT. Check the service still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; NocoDB's own response =
  wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a sign-in in front of NocoDB; NocoDB still requires its own sign-in behind it, and
  API clients using a NocoDB token must now pass IAP too. Shared views and forms meant for the
  public stop working for anyone not on the IAP list.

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
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision at runtime. Use for non-sensitive NocoDB configuration. (e.g., &#123; NC_DISABLE_TELE = "true" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. (e.g., &#123; NC_AUTH_JWT_SECRET = "nocodb-jwt-secret" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Specified as a duration in seconds with an 's' suffix. Set to null to disable rotation notifications. (e.g., '2592000s' for 30 days) |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created before proceeding. Valid range: 0–300. (e.g., 30) |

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

NocoDB ignores the `LAB_*` and `API_KEY` variables; they only show the mechanism. Real NocoDB
settings (for example `NC_SMTP_HOST`, `NC_SMTP_FROM` and, as a secret, `NC_SMTP_PASSWORD`, or
the `NC_S3_*` storage settings in Lab 11) go in the same two maps.

`LAB_PASSWORD`'s value no longer appears anywhere in the service description — only a secret reference does — yet the container still sees `LAB_PASSWORD=not-a-real-secret`.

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

> **Objective:** schedule database backups, take one on demand, and understand what this module lets you restore.

**You will:** change the backup schedule and retention · run an on-demand backup and find the
file · see which file a restore actually reads.
**Time:** 20–30 min · **Cost:** low (bucket storage) · **Prerequisites / external setup:** none;
a restore needs a dump of your own in the backups bucket.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression defining when the automated database backup job runs. Leave empty to disable scheduled backups. (e.g., '0 2 * * *' for daily at 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7, 30) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. Configure backup_source, backup_file, and backup_format before enabling. |
| `backup_source` | `"gcs"` | **No** | Source system from which the backup file is retrieved. Use 'gcs' or 'gdrive'. Only used when enable_backup_import is true. |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to import. Only used when enable_backup_import is true. (e.g., 'backup.sql') |
| `backup_format` | `"sql"` | Yes | Format of the backup file to be imported. (e.g., 'sql', 'gz', 'tar', 'auto') |

**There is no sample dump for NocoDB.** `backup_file` names a file inside
`gs://gcs-$SERVICE-backups/`, and nothing stages one, so turning on `enable_backup_import` without
uploading a dump first gives an import job with no file to read. The restore was not run on this
module.

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Step 2 — Apply

**Update**. Updates the Cloud Scheduler job and the backup job's retention setting (~2 min).

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Expect the new schedule, a single lifecycle rule that only clears `unfinished-backups/` after 2 days
(the 21 days are applied by the backup job: from its next run it removes archives in `backups/`
older than that and keeps the newest three), and a new dump file.

#### Explore further

- **Restoring (read from the code, not run on this module).** A backup goes only into an **empty** database; on a site that has data the import stops and changes nothing. So make a second deployment with another `application_name` and `deploy_application = false`, and copy the backup file into its backups bucket. Then update that deployment with `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (the file name only) and `backup_format = "auto"`. Check the result, then set `enable_backup_import = false`.

#### Watch out for

- The database dump holds NocoDB's metadata and your tables, not attachments (Lab 11).
- `backup_file` is a filename, not a URI.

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
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger that automatically builds and deploys the application when code is pushed to the configured GitHub repository. |
| `github_repository_url` | `""` | Yes | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | GitHub Personal Access Token (PAT) used to authenticate Cloud Build to the GitHub repository. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. Preferred for organisation-level repositories. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced configuration for the Cloud Build trigger. Only used when enable_cicd_trigger is true. |
| `enable_cloud_deploy` | `false` | **No** | Switches the CI/CD pipeline to a managed Google Cloud Deploy pipeline. Requires enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of promotion stages for the Cloud Deploy delivery pipeline. Only used when enable_cloud_deploy is true. Removing a stage from the list deletes the database and the buckets of that stage. |
| `cicd_enable_cloud_deploy` | `false` | Yes | Trigger creates Cloud Deploy releases instead of updating the service. Requires `enable_cloud_deploy` (plan-time check). |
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
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket holding your `.sql` files. This lab uses the baseline's `gcs-$SERVICE-data` bucket.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket against the application database after provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | Name of the GCS bucket containing the SQL scripts to execute against the database. Required when enable_custom_sql_scripts is true. (e.g., 'my-sql-scripts-bucket') |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket from which SQL scripts are synchronised and executed. Required when enable_custom_sql_scripts is true. (e.g., 'scripts/init/') |
| `custom_sql_scripts_use_root` | `false` | Yes | Executes the custom SQL scripts as the root database user. Only used when enable_custom_sql_scripts is true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name used on the revision. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover or create one. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. The deployment ID is appended to ensure uniqueness. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**`nfs_volume_name`, `nfs_instance_name` and `nfs_instance_base_name`** are also in this group.
They name the NFS volume and choose the NFS server (an existing VM by name, or the base name for
one this deployment creates), and they matter only with `enable_nfs = true` (Lab 11), which the
baseline leaves off. Leave them at their defaults.

A table you create this way shows up in NocoDB only if you add the database as an external data
source; NocoDB's own bases use tables it manages itself. Do not change NocoDB's tables this way.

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

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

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

> **Objective:** put NocoDB behind a global HTTPS load balancer with a web application firewall,
> optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
NocoDB on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
on CDN.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor WAF security policy fronted by a Global HTTPS Load Balancer. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted for administrative access. (e.g., ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | List of custom domain names to associate with the Cloud Armor Load Balancer. Only used when enable_cloud_armor is true. (e.g., ['nocodb.example.com']) |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer. Only used when enable_cloud_armor is true. |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry for this deployment. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion from Artifact Registry. Set to 0 to disable age-based deletion. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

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

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# NocoDB through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/v1/health"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/v1/health?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/v1/health?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/health"                            # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**.

#### Explore further

- **Custom domain:** create an `A` record for `nocodb.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["nocodb.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/api/v1/health" | grep -i location`.
- Check CDN hits by fetching the same static asset twice (a path from the page source) and
  looking for an `Age` header; NocoDB's API responses are dynamic.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- **`NC_PUBLIC_URL` still names the `run.app` URL**, so links NocoDB builds (shared views,
  invitation e-mails) point at the closed address. Override it in `environment_variables`
  (Lab 6) with `https://$LB_HOST` or your domain. This was not tested on this module.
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

> **Objective:** see where NocoDB's attachments are kept, read back the default GCS Fuse mount, and
> prove an attached file survives a new revision.

**You will:** confirm the `uploads` bucket is mounted by default · attach a file,
force a new revision and open it again · see what NFS would and would not change.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options create
a KMS key ring and keys; they were not exercised in the reference test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | see `variables.tf` | **No** | List of GCS buckets to provision for the NocoDB application. |
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the Cloud Run service. Requires gen2 execution environment. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. (e.g., '/mnt/nfs') |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes inside the container using GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and grants the GCS service account the Cloud KMS encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and enables at-rest encryption of container images with a customer-managed key. |

**Where NocoDB keeps its data.** NocoDB's metadata and the tables you create are in PostgreSQL.
**Attachments are in the `uploads` bucket.** The NocoDB configuration creates
`gcs-$SERVICE-uploads` and mounts it at `/usr/app/data` with GCS Fuse. NocoDB writes uploaded
files under that path, so an attachment is still there after the instance that received it has
gone. The wrapper also injects a `GCS_BUCKET_NAME` variable; nothing in NocoDB or the start-up
script reads it. Tested on `NocoDB_GKE` on 25 December 2026: an attached file was still there,
identical, after a restart and a second apply. Cloud Run uses the same mount but was not tested.
That files are lost without the mount is NocoDB's documented default; we did not test it.

**If this deployment is older than the mount, download your attachments before you update.**
Files uploaded before the update are inside the container. The update replaces the container and
they are lost. Nothing copies them into the bucket.

NocoDB has its own storage settings for attachments (an S3-compatible bucket configured through
`NC_S3_*` variables or the app's settings). Connecting them to Cloud Storage's S3-compatible API
was not tested here. `enable_nfs` mounts the NFS share at `nfs_mount_path`, but NocoDB does not
write there unless you point its data directory at it, which was also not tested.

#### Step 1 — Configure

The mount is there by default, so there is nothing to set. These are the defaults:

```hcl
create_cloud_storage = true
storage_buckets      = [{ name_suffix = "data" }]
gcs_volumes          = []     # the module adds the uploads mount at /usr/app/data itself
```

#### Step 2 — Apply

Nothing to apply on a deployment that already has the mount. On an older deployment, download
your attachments first, then run an **Update**: it rolls a new revision with the volume. About
3–5 minutes.

#### Step 3 — Verify

*Not run on this module.* The mount was tested on `NocoDB_GKE` on 25 December 2026.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# gcs-$SERVICE-data, -uploads and -backups
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"                              # gcs-$SERVICE-uploads at /usr/app/data
```

**Attach-restart-open.** In NocoDB, add an **Attachment** field to a table, attach a small file to
a record, and download it once. Then confirm the file is in the bucket, force a new revision, and
confirm it is still there:

```bash
gcloud storage ls -r "gs://gcs-$SERVICE-uploads/" | head      # the attached file is listed
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage ls -r "gs://gcs-$SERVICE-uploads/" | head      # the same object
```

Open the record again in NocoDB and download the attachment: it is the same file.

The next **Update** removes `LAB_RESTART`; that is harmless.

#### Explore further

- Mount a second bucket: add `{ name_suffix = "media" }` to `storage_buckets` and
  `{ name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false }` to
  `gcs_volumes`. Your entries are added to the `uploads` mount. Only an entry with
  `mount_path = "/usr/app/data"` takes its place (checked in a plan, not on
  a running site).
- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key.

#### Watch out for

- `storage_buckets` replaces the default list, which holds `data`; restate it when you add an
  entry. The `uploads` bucket comes from the NocoDB configuration and exists regardless. A bucket
  you remove from the list is deleted with its contents (`force_destroy` defaults to true).
- With `create_cloud_storage = false` the module creates no bucket but still mounts
  `gcs-$SERVICE-uploads`. Create a bucket with that name first, or the service does not start
  (from the code, not tested).
- With `enable_nfs = true` and `nfs_mount_path = "/usr/app/data"` the bucket mount gives way and
  attachments are then on the NFS share (checked in a plan, not on a running site).
- Links to attachments are temporary (signed). A saved link stops working; open the record again.
- The `uploads` bucket is deleted with the deployment and is not in the database backup. Copy the
  files out first if you need to keep them.

#### Revert

Nothing to revert, unless you added the second bucket under *Explore further*:

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** see how NocoDB finds its database, add a PostgreSQL extension, and rotate the database password without breaking NocoDB.

**You will:** read the `NC_DB_*` aliases and see why they matter · install an extension · enable
automatic rotation and run it end to end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine to provision. NocoDB supports PostgreSQL and MySQL. (e.g., 'POSTGRES_15', 'MYSQL_8_0', 'NONE') |
| `application_database_name` | `"nocodb"` | Yes | Name of the database to create within the Cloud SQL instance. (e.g., 'nocodb', 'nocodb_db') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"nocodb"` | Yes | Username of the database user created for the NocoDB application. (e.g., 'nocodb', 'nocodb_svc') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length in characters of the randomly generated database user password. Valid range: 16–64 characters. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. Requires secret_rotation_period to be set. |
| `rotation_propagation_delay_sec` | `90` | Yes | Number of seconds to wait after a database password rotation event before restarting the Cloud Run service. (e.g., 90) |
| `sql_instance_name` | `""` | **No** | Target a specific instance instead of discovery. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for an inline instance (standalone only). |
| `db_password_env_var_name` | `"NC_DB_PASSWORD"` | Yes | Additional environment variable name to expose the database password secret alongside the standard DB_PASSWORD. Defaults to NC_DB_PASSWORD so the official NocoDB image can read it directly. (e.g., 'NC_DB_PASSWORD') |
| `db_host_env_var_name` | `"NC_DB_HOST"` | Yes | Additional environment variable name to expose the database host alongside the standard DB_HOST. Defaults to NC_DB_HOST so the official NocoDB image can read it directly. (e.g., 'NC_DB_HOST') |
| `db_user_env_var_name` | `"NC_DB_USER"` | Yes | Additional environment variable name to expose the database user alongside the standard DB_USER. Defaults to NC_DB_USER so the official NocoDB image can read it directly. (e.g., 'NC_DB_USER') |
| `db_name_env_var_name` | `"NC_DB_NAME"` | Yes | Additional environment variable name to expose the database name alongside the standard DB_NAME. Defaults to NC_DB_NAME so the official NocoDB image can read it directly. (e.g., 'NC_DB_NAME') |
| `db_port_env_var_name` | `"NC_DB_PORT"` | Yes | Additional environment variable name to expose the database port alongside the standard DB_PORT. Defaults to NC_DB_PORT so the official NocoDB image can read it directly. (e.g., 'NC_DB_PORT') |
| `service_url_env_var_name` | `"NC_PUBLIC_URL"` | Yes | Additional environment variable name to expose the Cloud Run service URL alongside the standard CLOUDRUN_SERVICE_URL. Defaults to NC_PUBLIC_URL so the official NocoDB image can read it directly. (e.g., 'NC_PUBLIC_URL') |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions after the database is provisioned. Only applies when database_type is a PostgreSQL variant (e.g., 'POSTGRES', 'POSTGRES_15'). Not referenced in deployment resources — used for input validation only (validates that database_type is a PostgreSQL variant when true). The extension list and enabled flag are injected from the application module configuration when this foundation module is called from a wrapper such as Django_CloudRun; setting this variable when deploying App_CloudRun standalone has no effect. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database after provisioning via a Cloud Run job. Requires enable_postgres_extensions = true and a PostgreSQL database_type. Common extensions: 'postgis' (geospatial), 'uuid-ossp' (UUID generation), 'pg_trgm' (trigram text search), 'pgcrypto' (cryptographic functions). Not referenced — the extension list is derived from the application module configuration (local.selected_module.postgres_extensions) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins listed in mysql_plugins after the database is provisioned. Only applies when database_type is a MySQL variant (e.g., 'MYSQL', 'MYSQL_8_0'). Not referenced in deployment resources — used for input validation only (validates that database_type is a MySQL variant when true). Plugin installation is injected from the application module configuration when this foundation module is called from a wrapper; setting this variable when deploying App_CloudRun standalone has no effect. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install in the application database after provisioning. Requires enable_mysql_plugins = true and a MySQL database_type. Common plugins: 'audit_log' (audit logging for compliance), 'validate_password' (password strength enforcement). Verify plugin availability for your specific MySQL version in Cloud SQL before enabling. Not referenced — the plugin list is derived from the application module configuration (local.selected_module.mysql_plugins) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |

**The aliases are load-bearing here.** Unlike most modules, NocoDB's defaults set the five
`db_*_env_var_name` settings to `NC_DB_HOST`, `NC_DB_PORT`, `NC_DB_USER`, `NC_DB_PASSWORD` and
`NC_DB_NAME`, and `service_url_env_var_name` to `NC_PUBLIC_URL`. The start-up script prefers the
`NC_DB_*` names when it builds `NC_DB`. On Cloud Run the foundation always fills an alias host
with the private IP, which is why NocoDB connects over TCP with SSL. Do not clear them.

`application_database_name` and `application_database_user` do not name anything: the database
and user are always named after the service (hyphens become underscores). `sql_instance_name` and
`sql_instance_base_name` choose the Cloud SQL instance (an existing one by name, or the base name
for one this deployment creates); leave them on a `Services_GCP` foundation.
`enable_mysql_plugins`/`mysql_plugins` apply only to MySQL.

#### Step 1 — Configure

```hcl
enable_postgres_extensions     = true
postgres_extensions            = ["pg_trgm"]
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Step 2 — Apply

**Update**. Runs the extensions job and adds the rotation job, a dispatcher service, an Eventarc
trigger and a dedicated rotator service account (~5 min).

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "NC_DB_|DB_HOST|NC_PUBLIC_URL"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-extensions\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -i -E "extension|pg_trgm"
```

Expect `NC_DB_HOST` equal to `DB_HOST` (the private IP), `NC_DB_PASSWORD` as a secret reference,
and the extensions job reporting `pg_trgm`. The extensions behaviour on Cloud Run is verified on
`Wikijs_CloudRun` (2026-11-18 representative run). Now rotate:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Expect a new `ENABLED` version and the previous one `DISABLED`. NocoDB reads the password when an
instance starts; force a fresh one (an **Update** with a harmless change such as
`environment_variables = { ROTATION_CHECK = "1" }`), sign in and open a base, then check the log:

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 | grep -i -E "password authentication|ECONNREFUSED|knex"
```

#### Explore further

- Set `db_host_env_var_name = ""` on a throwaway deployment and read the start-up log: the script
  falls back to `DB_HOST` (only safe while it is the private IP).

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** Recover by
  re-running `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`.
- **Do not change `database_type`.** The start-up script builds a PostgreSQL (`pg://`) connection.

#### Revert

```hcl
enable_postgres_extensions    = false
postgres_extensions           = []
enable_auto_password_rotation = false
```

The extension stays in the database (harmless).

---

### Lab 13 — Cron Jobs, Additional Services & Sidecars (Group 13)

> **Objective:** run work beside the main service — a scheduled job, a sibling Cloud Run service and an in-revision sidecar — and prove how the sibling can be reached.

**You will:** see the default init job · add a Cloud Scheduler–triggered job · deploy a sibling service and see its URL injected · prove the sibling is reachable from inside the VPC.
**Time:** 30–40 min · **Cost:** small (one extra service, scale-to-zero) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during deployment to initialise the application. NocoDB handles its own database migrations on first start. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs triggered by Cloud Scheduler. |
| `additional_services` | `[]` | Yes | List of additional Cloud Run services deployed alongside the main application. |

**`initialization_jobs`** is in this group too. By default the NocoDB configuration runs one job,
`db-init` (image `postgres:15-alpine`, script `create-db-and-user.sh`): it waits for PostgreSQL,
creates or updates the role with the current password, creates the database owned by it, and
grants privileges; it runs again whenever a job or its image changes. Check it ran:
`gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --limit=1`.
`PROJECT_NUMBER` below was set in **Prerequisites**.

#### Step 1 — Configure

First get the sibling's future URL form: it is `https://$SERVICE-api-$PROJECT_NUMBER.$REGION.run.app`. Print it and paste it into the cron job below:

```bash
echo "https://${SERVICE}-api-${PROJECT_NUMBER}.${REGION}.run.app/"
```

```hcl
additional_services = [{
  name  = "api"                 # becomes service $SERVICE-api, URL injected as API_URL
  image = "nginx:alpine"
  port  = 80
}]


cron_jobs = [{
  name     = "sibling-probe"    # job $SERVICE-sibling-probe, trigger $SERVICE-sibling-probe-trigger
  schedule = "0 3 * * *"        # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  # %%{ escapes HCL's template syntax; curl receives %{http_code}
  args     = ["curl -sS -o /dev/null -w 'SIBLING_HTTP=%%{http_code}\\n' --max-time 30 <sibling-url-from-above> || echo SIBLING_UNREACHABLE"]
}]

vpc_egress_setting = "ALL_TRAFFIC"   # Group 5 — REQUIRED for the internal-only sibling to be reachable (see Watch out for)
```

#### Step 2 — Apply

**Update**. Creates the sibling service, the cron job and its scheduler trigger, and a new revision of the main service with `API_URL` (~4–6 min).

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# The sibling service exists with internal-only ingress
gcloud run services describe "$SERVICE-api" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i "ingress"

# Its URL was injected into the main container
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers)" | grep -A1 API_URL


# Scheduler trigger and job
gcloud scheduler jobs describe "$SERVICE-sibling-probe-trigger" --project="$PROJECT" --location="$REGION" \
  --format="value(schedule,state)"                    # expect 0 3 * * *   ENABLED

# Run the job now and read its result
gcloud run jobs execute "$SERVICE-sibling-probe" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-sibling-probe\"" \
  --project="$PROJECT" --limit=5 --format="value(textPayload)"     # expect SIBLING_HTTP=200
```

From your workstation the sibling is **not** reachable — it is internal-only: `curl -s -o /dev/null -w "%{http_code}\n" "https://${SERVICE}-api-${PROJECT_NUMBER}.${REGION}.run.app/"` returns 404.

#### Explore further

- Set `vpc_egress_setting = "PRIVATE_RANGES_ONLY"` (the default), re-apply and re-run the job: it now prints `SIBLING_HTTP=404`. The injected URL is the sibling's public `run.app` hostname, so with private-ranges egress the call never enters the VPC and the internal-only sibling rejects it.
- Set `paused = true` on the cron job and confirm the scheduler state becomes `PAUSED` while the job remains runnable by hand.

#### Watch out for

- Cron jobs run on a schedule and never block the apply; init jobs (below) run before the service is updated, whenever a job or its image has changed.
- Jobs you pass in `initialization_jobs` run alongside `db-init`. A job named `db-init` **replaces** it; it then needs `script_path = "scripts/create-db-and-user.sh"` (relative to the NocoDB configuration's directory in this module), `image = "postgres:15-alpine"`, `execute_on_apply = true` and `secret_env_vars = { DB_PASSWORD = "DB_PASSWORD", ROOT_PASSWORD = "ROOT_PASSWORD" }`.
- `additional_services` inherit `cpu_always_allocated`; under always-on CPU they need at least 1000m/512Mi (the defaults).
- In HCL strings, `%{` starts a template directive — escape it as `%%{`.
- `additional_containers` (sidecars) is declared on this module but **not forwarded**; setting it changes nothing.

#### Revert

```hcl
additional_services   = []
cron_jobs             = []
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
```

The sibling service, job and trigger are deleted, and `API_URL` is removed from the main revision.

---


---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** understand NocoDB's probes, get an uptime check that pages you, and add your own metric alert.

**You will:** read the live probes · see which probe variables are live · create an uptime check
on `/api/v1/health` · add a request-volume alert.
**Time:** 20 min · **Cost:** small (an always-on instance and an uptime check) · **Prerequisites:**
`min_instance_count >= 1` (Lab 4) for the uptime check, and `support_users` (Lab 2) for notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. NocoDB exposes /api/v1/health for health checks. Example: &#123; enabled = true, type = "HTTP", path = "/api/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. Example: &#123; enabled = true, type = "HTTP", path = "/api/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check. Example: &#123; enabled = true, path = "/api/v1/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. Example: &#123; enabled = true, type = "HTTP", path = "/api/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. Example: &#123; enabled = true, type = "HTTP", path = "/api/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |

**Which probe settings are live.** `startup_probe` and `liveness_probe` reach the service through
the NocoDB configuration. `startup_probe_config` and `health_check_config` are **not used** in
this module, whatever their descriptions say. The defaults are HTTP probes on `/api/v1/health`:
the startup probe starts after 30 seconds and allows 30 failures 10 seconds apart; the liveness
probe runs every 30 seconds.

#### Step 1 — Configure

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/api/v1/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "nocodb-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 50
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Step 2 — Apply

Creates the uptime check, its failure alert (when `support_users` is set) and your alert policy.
About 3–5 minutes.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|path:|periodSeconds|initialDelaySeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: both probes on `/api/v1/health`; an uptime check `$SERVICE-uptime-check`; a policy
`$SERVICE-nocodb-request-volume`.

#### Explore further

- Set `min_instance_count = 0` and re-apply: the uptime check is removed, deliberately.
- Edit `startup_probe_config` and watch nothing change on the revision.

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself.
- `/api/v1/health` proves the server is up; it does not exercise a base. A sign-in is the
  stronger check after any database change.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/api/v1/health" }
alert_policies      = []
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---

### Lab 15 — Access & Networking (Group 15)

> **Objective:** pin the VPC network the service attaches to, and know when to.

**You will:** read the network the service uses today · pin it by name · see what a wrong name does.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_name` | `""` | Yes | VPC to attach to; empty = discover the `Services_GCP` network. |

**What this group holds here.** Only `network_name`. Ingress, egress and IAP are in Group 5
(Lab 5). Empty means "discover the `Services_GCP` network", which is what the baseline uses.

#### Step 1 — Configure

Find the network the service uses today, then pin it explicitly:

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -A3 network-interfaces
```

```hcl
network_name = "<services-gcp-network>"    # the network shown above
```

#### Step 2 — Apply

**Update**. With the same network the plan shows no change to the service.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A3 network-interfaces
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/health"     # 200
```

#### Watch out for

- Pinning `network_name` to a network that is not `Services_GCP`'s disables discovery of the
  shared database, and the plan fails or NocoDB cannot reach Cloud SQL's private IP.

#### Revert

```hcl
network_name = ""
```

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** turn on Redis for NocoDB and see exactly which variable carries it, with and without a password.

**You will:** enable Redis on the shared NFS VM · read `NC_REDIS_URL` · see how `redis_auth` moves it into a secret.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Enables Redis as the NocoDB cache backend. When true, configure redis_host and redis_port. |
| `redis_host` | `null` | Yes | Hostname or IP address of the Redis server. Required when enable_redis is true. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**What NocoDB uses.** NocoDB reads one variable, `NC_REDIS_URL`, and uses Redis as a cache when it
is set. The NocoDB configuration builds it as `redis://<host>:<port>`, where the host is
`redis_host`, or the NFS server's address when `redis_host` is empty; the start-up script fills in
that address. The baseline has Redis off; NocoDB runs without it. Turning it on was not tested on
this module.

#### Step 1 — Configure

```hcl
enable_redis = true
enable_nfs   = true          # Group 11: the NFS VM is where Redis runs when redis_host is empty
redis_host   = ""
```

#### Step 2 — Apply

**Update**. A new revision with the Redis variables and the NFS mount (~3 min).

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 -E "REDIS|NFS_SERVER_IP"
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 | grep -i -E "Expanded NC_REDIS_URL|redis"
```

| `redis_auth` | What NocoDB gets |
|---|---|
| `""` | `NC_REDIS_URL = redis://$(NFS_SERVER_IP):6379` (filled in at start-up; the log shows `Expanded NC_REDIS_URL: redis://<ip>:6379`), plus the foundation's `REDIS_HOST`/`REDIS_PORT`/`REDIS_URL` |
| set | `NC_REDIS_URL` as a secret reference, with the password inside it; `REDIS_URL` withdrawn |

The foundation's `REDIS_*` behaviour is verified on `Odoo_CloudRun`; the `NC_REDIS_URL` rows come from the
NocoDB configuration's code.

#### Watch out for

- `enable_redis = true` with `redis_host` empty and `enable_nfs = false` leaves no host to use.
- The shared NFS VM's Redis has no password; set `redis_auth` only for a server that requires it.

#### Revert

```hcl
enable_redis = false
enable_nfs   = false
redis_auth   = ""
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
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. Auto-discovered when empty. (e.g., ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked — recommended for initial rollout. |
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
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the
  DB password secret exists and is accessible to the service account, and the init job completed. `password authentication failed` after an apply that touched `database_password_length` means the secret and the database diverged — re-run `$SERVICE-db-create`. A following `pg_hba.conf … no encryption` line is psql's non-SSL retry, not a TLS problem.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  A job named `db-init` in `initialization_jobs` replaces the built-in database setup.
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
| Lab 6 | Secret `lab-api-key` you created | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 9 | Local `01-create.sql` / `02-insert.sql` files (the bucket copies go with the bucket) | delete locally |
| Lab 5 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 22 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### NocoDB-specific notes

- **Day 2 — upgrades.** `application_version` picks the NocoDB release (Lab 3); take a database
  backup (Lab 7) first, because NocoDB migrates its metadata forward on start.
- **Day 2 — attachments.** They are in the `uploads` bucket, mounted at `/usr/app/data`, and are
  not in the database backup (Lab 11).
- **The generated password does not sign in:** it is the *first* password. The deployment
  never changes an existing account, and the secret does not follow a password you choose in
  NocoDB.
- **Troubleshoot — NocoDB starts with an empty instance after a change.** Check
  `container_image_source` is still `custom` (Lab 4); `prebuilt` drops the start-up script and
  NocoDB falls back to a local SQLite file.
- **Troubleshoot — `password authentication failed` or SSL errors on start-up.** Check the
  `NC_DB_*` aliases are still set (Lab 12) and re-run `$SERVICE-db-init`.
- **Tear down.** Export any base you want to keep (NocoDB's CSV/Excel download) before deleting.


## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Used by the platform to enforce deployment ordering. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Used for documentation and platform service visibility. Metadata only. |
| `credit_cost` | `75` | **No** | Number of platform credits consumed when this module is deployed. Used by the platform billing system. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. If true, users must have sufficient credits to deploy this module. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Set to true to make it publicly listed in the catalogue; false restricts it to authorised users only. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources in the destination project. Needs the Editor role and the few admin roles that RAD's set-up script grants in the target project; Owner is not required. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `max_revisions_to_retain` | `7` | Yes | Maximum number of Cloud Run revisions to keep after each deployment. Set to 0 to disable pruning. Not referenced — setting this variable has no effect on deployment in this application module. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for the Binary Authorization policy. Not referenced — setting this variable has no effect on deployment in this application module. |
| `additional_containers` | `[]` | Yes | In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). Use for sidecars the app must reach over a non-HTTP/loopback protocol that Cloud Run service-to-service cannot carry, e.g. a MongoDB the app connects to at 127.0.0.1:27017. The main (ingress) container starts after every sidecar whose startup_tcp_port is set. mount_nfs mounts the shared Filestore volume (requires enable_nfs=true) at nfs_mount_path, e.g. for a database data dir. Example: [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `container_resources` | see `variables.tf` | Yes | CPU/memory limits (optional `cpu_request`, `mem_request`). |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for an initialization or database setup job execution to finish before it aborts. Bounds the provisioners that run jobs via `gcloud run jobs execute --wait`, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own task timeout times (max_retries + 1), plus a margin. |
| `module_writable_secret_ids` | `{}` | Yes | Secret Manager secret IDs where the workload SA needs secretVersionAdder (write) access. Set by app modules whose post-install hooks write values back to SM. Leave empty when deploying standalone. |
| `prereq_subnet_cidr_override` | `""` | **No** | Primary subnet CIDR of the **inline** VPC (standalone mode only). Empty = a unique /24 derived per deployment. Ignored on a `Services_GCP` foundation, so this lab does not change it. |

**Not forwarded by this wrapper.** `additional_containers` and `container_resources` reach no
resource in this module, whatever their descriptions say; `cpu_limit`/`memory_limit` (Lab 4) are
the live size settings.

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run NocoDB as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Change the display name and description, pin `application_version` to a NocoDB release, and trace the new image and revision |
| Lab 4 — Runtime & Scaling | Size CPU/memory, remove cold starts, choose the image source safely, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL, put Google sign-in in front of NocoDB, and grant the service account extra roles |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | Reschedule the database backup, take one on demand, and see which file a restore reads |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against the app database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front NocoDB with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | See where NocoDB's attachments are kept, read back the default GCS Fuse mount, and prove a file survives a new revision |
| Lab 12 — Database Backend | See how NocoDB finds its database through the `NC_DB_*` aliases, add an extension, and run an automatic password rotation end to end |
| Lab 13 — Cron Jobs, Additional Services & Sidecars | Extend the init-job chain without losing `db-init`, add a scheduled Cloud Run Job and a sibling Cloud Run service, and prove the sibling is reachable only through the VPC |
| Lab 14 — Observability & Health | Tune NocoDB's probes, create an uptime check and a custom alert policy |
| Lab 15 — Access & Networking | Pin the VPC network the service attaches to |
| Lab 21 — Redis Cache | Turn on Redis for NocoDB and see exactly which variable carries it, with and without a password |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
