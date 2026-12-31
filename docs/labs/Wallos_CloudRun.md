---
title: "Wallos on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Wallos on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Wallos on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Wallos_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 20–30 minutes, most of it waiting for the first
deploy; each feature lab 10–40 minutes; every lab end to end about 6–7 hours.

Wallos is a self-hosted subscription and recurring-expense tracker: it records recurring
subscriptions, converts their prices between currencies and sends renewal notifications. It is a
plain PHP 8.3 + php-fpm application served by nginx on port 80, with an always-running cron daemon
inside the container for its scheduled tasks. The **Wallos on Cloud Run** module deploys the
prebuilt third-party image `bellamy/wallos` (there is no official Wallos-project image; the
module mirrors it into Artifact Registry rather than building it) as a single Cloud Run v2 service
(gen2). Wallos has **no SQL database**: it keeps everything — users, subscriptions, settings — in
an embedded SQLite file under `/var/www/html/db`, which the module puts on the shared **NFS**
share (`enable_nfs = true`, `nfs_mount_path = "/var/www/html/db"`). User-uploaded provider logos
go to `/var/www/html/images/uploads/logos`, which is a Cloud Storage bucket mounted with GCS Fuse
(`gcs-$SERVICE-uploads`). The split is deliberate: SQLite needs file locking, which NFS provides
and GCS Fuse does not, while logos are whole-file writes that object storage handles well. Exactly
one instance runs at all times (`min_instance_count = max_instance_count = 1`) with CPU always
allocated, because the cron daemon only runs while an instance exists and the SQLite file has a
single writer. It is a thin wrapper: the Wallos-specific pieces (image, start script, port, the two
mounts, the probes) come from the shared Wallos application configuration, which creates **one
secret** (the first administrator password) and **no initialization jobs**. Everything else —
networking, identity, security and monitoring — comes from the App_CloudRun foundation.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not Wallos's
own features. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  signing in as the administrator. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Three groups (7, 9 and 12) are mostly about a
  SQL database this app does not have; those labs show what the guardrails do instead.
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
| Task 1 | 1 | Deploy Wallos with defaults, sign in as the administrator, and find every resource it created | 20–30 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Wallos as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, pin `application_version` and trace the newly mirrored image and revision | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, and see why Wallos runs exactly one always-on instance with CPU always allocated | 20–30 min | Already always-on | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL and put Google sign-in in front of Wallos | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | See what the backup group does for an app with no SQL database, see what a backup import does on a running site, and copy the logos bucket | 15–20 min | Low | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | See the plan refuse custom SQL, and learn which NFS server holds the Wallos database | 10–15 min | No | None |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Wallos with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Read the NFS and GCS Fuse mounts, add a bucket, and prove the Wallos database survives a new revision | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Confirm from the running service that Wallos has no Cloud SQL database, and see the plan refuse password rotation | 10–15 min | No | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own initialization job and a scheduled job that reports the size of the Wallos database on NFS | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read Wallos's probes, create an uptime check on a path that returns 200, and add a custom alert policy | 20 min | Small | None |
| [Lab 23](#lab-23--vpc-service-controls--audit-logging-group-23) | 23 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Wallos from the RAD platform, sign in as its administrator, and locate every resource the
  module provisions — including the NFS share that holds the SQLite database.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket or policy back.
- Explain why the SQLite database lives on NFS rather than in a bucket, and why Wallos runs exactly
  one always-on instance.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, Artifact Registry, and shared service
  accounts this module depends on). You do not need to deploy this yourself
  first — the platform automatically detects whether it already exists in the
  target project and provisions it before this module if not (see Task 1).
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

The module names the service `<application_name><tenant_id><8-character hash>` (for example
`walloscra1b2c3d4`), and app-scoped resources after it: the buckets are `gcs-$SERVICE-uploads` and
`gcs-$SERVICE-db`. Task 1 sets `SERVICE` and `SERVICE_URL`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Wallos (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform mirrors the prebuilt `bellamy/wallos` image into Artifact Registry, creates the
   two buckets (`uploads` and `db`), finds the shared NFS server, and starts the service with the
   NFS share at `/var/www/html/db` and the `uploads` bucket at
   `/var/www/html/images/uploads/logos`. It also creates one secret, the first administrator
   password. There is no Cloud SQL database and no initialization job, so a first deploy is short:
   roughly **5–10 minutes**, longer if `Services_GCP` has to be provisioned first.

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~wallos" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

The baseline with defaults: 1 vCPU / 1 GiB, **one instance always running and never more than
one** (`min_instance_count = max_instance_count = 1`), CPU always allocated
(`cpu_always_allocated = true`, so the instance is billed around the clock), gen2, public ingress
(`ingress_settings = "all"`), port 80, HTTP startup and liveness probes on `/`, the NFS share at
`/var/www/html/db`, `gcs-$SERVICE-uploads` mounted at `/var/www/html/images/uploads/logos`, and no
Cloud SQL, Redis or secrets. The `gcs-$SERVICE-db` bucket is created but **not** mounted
(`enable_gcs_db_volume = false`; see Lab 11).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The Google Cloud project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm the service is serving, and read the body rather than trusting the status code:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"          # expect 200
   curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
   curl -s "$SERVICE_URL/" | grep -c -E "Fatal error|Warning:|Uncaught|database is locked"   # expect 0
   ```

   `/` is the path both probes call; Wallos has no dedicated health endpoint (nginx answers
   `/health` with 404). The 2026-09-10 run saw 200 with the title
   *Wallos - Subscription Tracker* and none of those error strings. A body check matters here: an
   earlier Wallos deployment answered 200 with a PHP fatal error in the page.

2. **Sign in as the administrator.** At its start, before the site is public, the container creates
   the user `admin` (e-mail `admin@example.com`) with a generated password. The deployment's
   **Outputs** show `admin_password_secret`, the name of the Secret Manager secret that holds it:

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Open `$SERVICE_URL` in a browser and sign in as `admin` with that password. You can then change
   it in Wallos. The account is stored in the SQLite database on NFS.

3. Check what the module gave the container:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']; c=s['spec']['containers'][0]; \
   print('image', c['image']); print('port', c['ports'][0]['containerPort']); \
   print('mounts', [(m['name'], m['mountPath']) for m in c.get('volumeMounts', [])]); \
   print({k: v for k, v in s['metadata']['annotations'].items() if 'Scale' in k or 'throttling' in k})"
   ```

   Expected: an Artifact Registry copy of `bellamy/wallos`; port `80`; an NFS volume at
   `/var/www/html/db` and the `uploads` GCS volume at `/var/www/html/images/uploads/logos`;
   `minScale` and `maxScale` both `1`; `cpu-throttling` `false`.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Wallos as its own least-privilege service account inside a shared project.

**You will:** add support users and labels · switch the runtime identity to a dedicated service
account · read how the optional IAM-deny fence works and why it needs organisation-level access.
**Time:** 20–25 min · **Cost:** none · **Prerequisites / external setup:** the fence needs
`roles/iam.denyAdmin` and `roles/resourcemanager.tagAdmin`, and `iam.denyAdmin` can only be
granted at **organisation** (or folder) scope — a project Owner alone cannot enable it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users granted IAM access and monitoring alert notifications. (e.g., ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources. (e.g., &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **No** | Run this application as its OWN service account (this account ID, 6-30 characters: lowercase letters, digits and hyphens) instead of the tenant-shared cloudrun-sa-&lt;tenant>. The dedicated account gets only the network, Cloud SQL client and logging roles project-wide, plus access to this application's own secrets, buckets and jobs, so it cannot read other applications' secrets and they cannot read its. Use it for any application that runs instructions influenced by untrusted input, such as an AI agent. Empty keeps the shared account. Switching a running deployment can break an app that relied on the shared account's project-wide grants. |
| `fence_enabled` | `false` | **No** | Fences this application off inside a shared project: its secrets, buckets, service and jobs are tagged, and an IAM deny policy lets only its own service account and fence_administrators reach them, so the tenant-shared account loses its project-wide access to them. Requires dedicated_service_account_id. The deployer needs roles/resourcemanager.tagAdmin and roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Email addresses of people who may still reach this application's fenced resources when fence_enabled is on: whoever deploys it, and break-glass administrators. (e.g., ['admin@example.com']) |

#### Step 1 — Configure

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "finance" } # lowercase keys/values
dedicated_service_account_id = "wallos-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: wallos-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~wallos-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-db" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Wallos still works under the new identity (the NFS share and the uploads bucket are reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
```

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- The one secret of Wallos's own is the first administrator password. Read the uploads bucket's
  IAM policy to see the
  per-bucket grant: `gcloud storage buckets get-iam-policy "gs://gcs-$SERVICE-uploads"`.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves Wallos back to the shared account.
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
account is removed by the apply. Verified on App_CloudRun
(Group 2 is Foundation code this module calls unchanged).

---

### Lab 3 — Application Identity (Group 3)

> **Objective:** change how the application is named and versioned, and trace a version change through to a newly mirrored image and revision.

**You will:** set a display name and description · pin `application_version` to an exact image tag and watch a new revision roll out · confirm which name must never change.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** the exact tag you want, from the `bellamy/wallos` tag list on Docker Hub.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"wallos"` | **No** | Internal identifier for the Wallos service. Used as base name for Cloud Run service, Artifact Registry repository, and Secret Manager secrets. Must start with a letter, 1-20 lowercase alphanumeric characters or hyphens. (e.g., 'wallos', 'wallos-prod') |
| `application_display_name` | `"Wallos"` | Yes | Human-readable name shown in the platform UI and Cloud Run console. (e.g., 'Wallos') |
| `description` | see `variables.tf` | Yes | Brief description of the deployment's purpose. (e.g., 'Subscription and recurring-expense tracker') |
| `application_version` | `"latest"` | Yes | Wallos Docker image version tag. Use 'latest' for the most recent release, or pin to a specific version. (e.g., 'latest', 'v1.9.0') |

The display name and `description` are form text and labels: `description` reaches the shared
configuration and the service description, and changes nothing about how Wallos runs.
`application_version` is the image tag. Wallos is **prebuilt**, so a version change does not run
Cloud Build; the foundation mirrors `bellamy/wallos:<tag>` into Artifact Registry and rolls a new
revision onto it.

#### Step 1 — Configure

```hcl
application_display_name = "Wallos (lab)"                          # free text, safe to change any time
description              = "Lab walkthrough of the Wallos module"
application_version      = "<exact-tag>"                            # was "latest"
```

#### Step 2 — Apply

**Update** with advanced mode. The version change mirrors the new tag (a minute or two) and creates a new revision; the name fields update the service in place. Nothing is destroyed, and the SQLite database on NFS is reused by the new revision.

#### Step 3 — Verify

```bash
# The image now carries your tag (or its digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description
```

Sign in as in Task 2: the account is still there, because the database lives on
the NFS share, not in the revision. Verified on Homepage_CloudRun (2026-11-18 representative run) for the
prebuilt mirror-and-roll path; the account surviving a new revision was measured on this module in
the 2026-09-10 run.

#### Explore further

- Leave `application_version = "latest"` and re-apply: the tag does not change, so you cannot tell from the tag what is running. Read the image **digest** from the revision instead (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Re-apply with the *same* version: no new revision is created — a new image needs a version change.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the form does not warn. Both are embedded in every resource name, including the per-deployment NFS directory; a change creates a brand-new service with an empty database and orphans or destroys the old resources.
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check rejects names that are too long.
- Moving to an older tag than the one that last wrote the database can leave Wallos reading a schema it does not know. Copy the database first (Lab 13 shows how to reach it).

#### Revert

Restore `application_display_name = "Wallos"`, the default description and `application_version = "latest"`, or keep your pinned tag.

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Wallos correctly, and understand why its scaling settings are pinned to one
> always-on instance.

**You will:** raise CPU/memory and the request timeout · read the scaling and CPU-allocation
annotations · see which runtime fields are live, and which changes would quietly break Wallos.
**Time:** 20–30 min · **Cost:** the baseline is already always-on (one instance with CPU always
allocated bills around the clock); a larger size costs proportionally more · **Prerequisites:**
none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only (secrets, storage, IAM) without deploying Wallos. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. (e.g., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Yes | Memory limit allocated to each container instance. Wallos is a plain PHP 8.3 + php-fpm app with an always-running cron daemon; 512Mi-1Gi comfortably covers the web workers plus the 8 baked-in scheduled tasks. (e.g., '512Mi', '1Gi') |
| `min_instance_count` | `1` | Yes | CRITICAL: MUST stay at 1 — do not scale to zero. Wallos runs a real always-on cron daemon (8 baked-in scheduled tasks: exchange-rate refresh, renewal notifications, an email-verification poll every 2 minutes, etc.) that only executes while an instance is running. Scaling to zero silently stops every scheduled task with no error — renewal notifications simply stop arriving. (e.g., 1) |
| `max_instance_count` | `1` | Yes | CRITICAL: MUST stay at 1 — do not scale beyond a single instance. Wallos's SQLite database has no multi-writer support, and the GCS FUSE mount backing it is only safe for a single writer; a second concurrent instance risks corrupting the database. (e.g., 1) At most one container runs, also with a higher value. |
| `container_port` | `80` | Yes | TCP port that the Wallos container listens on. Cloud Run routes incoming HTTP traffic to this port. Defaults to 80 (Wallos's HTTP listener). (e.g., 80) |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for NFS mounts and GCS Fuse. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds for a single request before returning a 504 timeout. Valid range: 0–3600. (e.g., 300) |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. (e.g., &#123; "run.googleapis.com/ingress" = "internal" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. (e.g., &#123; category = "production", tier = "database" }) |
| `enable_image_mirroring` | `true` | Yes | Mirrors the Wallos container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for standard HTTP/1.1, or 'h2c' for HTTP/2 cleartext. Wallos serves plain HTTP/1.1, so 'http1' is correct. (e.g., 'http1' or 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Cloud SQL Auth Proxy socket mount path. Not applicable — Wallos has no Cloud SQL database. |
| `container_image_source` | `"prebuilt"` | **No** | Determines how the container image is sourced. Wallos deploys bellamy/wallos, a genuine prebuilt third-party image — no Dockerfile or Cloud Build step is needed, so this defaults to 'prebuilt'. Must be forwarded to the foundation module (not just declared) or the Foundation's own default ('custom') silently wins and triggers a from-source build with no Dockerfile. (e.g., 'prebuilt' or 'custom') |
| `cpu_always_allocated` | `true` | Yes | When true the Cloud Run container is allocated CPU at all times, not only during request processing. Wallos runs a real always-on cron daemon (8 baked-in scheduled tasks — exchange-rate refresh, renewal notifications, an email-verification poll every 2 minutes, etc.) that needs CPU cycles between requests to actually execute. Defaults to TRUE here (overriding the App_CloudRun foundation default of false / request-based billing) — do not set false, or the cron daemon throttles to near-zero and scheduled tasks silently stop firing. |

Why the defaults are what they are, from the module's own descriptions: Wallos's cron daemon runs
**inside** the container (exchange-rate refresh, renewal notifications, an email-verification poll
every two minutes and more), so it runs only while an instance exists — hence `min_instance_count
= 1` — and the module keeps CPU allocated between requests so those tasks are not throttled. The
SQLite database has a single writer, hence `max_instance_count = 1`. `container_port` is forwarded
by the wrapper and must stay 80. `cloudsql_volume_mount_path` has nothing to mount: the wrapper
hard-sets `enable_cloudsql_volume = false`.

#### Step 1 — Configure

```hcl
cpu_limit            = "2000m"   # 2 vCPU
memory_limit         = "2Gi"     # the module describes 512Mi–1Gi as enough; this is headroom
timeout_seconds      = 600
service_labels       = { tier = "finance" }
service_annotations  = { "lab/owner" = "<your-email>" }
# leave min_instance_count = 1, max_instance_count = 1 and cpu_always_allocated = true
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Expected: `cpu: 2000m` (or `'2'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'false'` (always allocated), `timeoutSeconds: 600`, plus your label and
annotation. Verified on App_CloudRun and
Odoo_CloudRun (runtime fields are Foundation code);
the `minScale`/`maxScale` of 1 and an NFS-backed revision were read back on this module in the
2026-09-10 run.

#### Explore further

- **Traffic splitting** works as in the reference labs (`traffic_split` with a `LATEST` and a
  `REVISION` entry summing to 100), but think before using it here: a split keeps **two
  revisions serving at once**, so two copies of Wallos's cron daemon run (duplicate notifications)
  and two processes write the same SQLite file on NFS. Try it only on a lab deployment, and revert
  promptly.
- Try `min_instance_count = 3` with `max_instance_count = 2` to see the plan-time validation.
- The module's description says `cpu_always_allocated = false` would throttle the cron daemon so
  scheduled tasks stop firing. That was **not measured** on Wallos; on another always-on module a
  light timer kept running under request-based CPU, so treat the claim as plausible rather than
  proven, and keep the default.

#### Watch out for

- **`min_instance_count = 0` silently stops every scheduled task** once Cloud Run reaps the idle
  instance (about 15 minutes after the last request): no renewal notification is sent, and nothing
  reports an error. `cpu_always_allocated = true` does not prevent this — it governs CPU while an
  instance exists, not whether one exists.
- **`max_instance_count` above 1** lets two instances write the one SQLite file at once.
- `container_port` must stay 80 — nginx in the image listens there.
- `execution_environment = "gen1"` is refused at plan time while NFS or a GCS volume is mounted,
  and Wallos always has both.

#### Revert

```hcl
cpu_limit            = "1000m"
memory_limit         = "1Gi"
cpu_always_allocated = true
min_instance_count   = 1
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Reverting creates one more revision. The instance stays always-on, as in the baseline.

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Wallos's `run.app` URL and require a Google
> sign-in before anyone sees the Wallos sign-in page.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the
Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Controls which traffic sources are permitted to reach the Cloud Run service. Use 'all' for public internet access (needed to reach the web UI directly), 'internal' for VPC-only access, or 'internal-and-cloud-load-balancing' when fronted by a Load Balancer. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Controls which outbound traffic is routed through the VPC. Use 'PRIVATE_RANGES_ONLY' for RFC 1918 traffic, or 'ALL_TRAFFIC' for full VPC routing. |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy (IAP) to require Google identity authentication. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access through IAP. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. (e.g., ['group:engineering@example.com']) |

#### Step 1 — Configure

Start with ingress (no external setup):

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Step 2 — Apply

In-place update, about 2 minutes. No storage changes; the NFS share and the uploads bucket stay
mounted.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/` returns 200. Verified on App_CloudRun and Odoo_CloudRun (ingress, egress and IAP are Foundation code). Wallos's own cron daemon keeps running while the URL is closed: it runs inside the instance and makes outbound calls only.

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  now returns **403**, while a browser signed in as an authorised user reaches the Wallos sign-in page.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Wallos reachable by
  nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Wallos's outbound calls (exchange-rate lookups,
  email and other notification channels) through Cloud NAT. Check the service still serves 200.
  The NFS share is a private address and is reached through the VPC in either mode.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; nginx's own 404 page =
  wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a sign-in in front of Wallos; Wallos still requires its own login behind it.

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
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision. (e.g., &#123; FB_LOG_LEVEL = "info" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created before proceeding. Allows Secret Manager global replication to complete. Valid range: 0–300. (e.g., 30) |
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
- Change `secret_rotation_period` to `"604800s"` (7 days) and check the `LAB_PASSWORD` secret the module created in Step 3 with `gcloud secrets describe <that-secret-name> --project="$PROJECT" --format="yaml(rotation,topics)"`. Try `"604800"` without the `s` to see the plan-time format check. (Wallos has no database secret of its own to inspect.)
- Name a variable `SMTP_PASSWORD_SECRET_NAME`: names like `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` and `*_PUBLIC_KEY` are deliberately left as plain text.

#### Watch out for

- A `run.googleapis.com/…` key in `service_annotations` fails the apply — those are system annotations.
- Secret values are read at **instance start**; adding a new secret version does not reach running instances until a new instance starts.
- `secret_rotation_period` only schedules a notification. Without `enable_auto_password_rotation` (Lab 12) nothing is rotated.

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** understand what this group does for an app with no SQL database, see what a
> backup import does on a running site, and copy the part of Wallos's state that lives in a bucket.

**You will:** find the files backup job and its scheduler · submit a backup import and read
the job's error · copy the logos bucket to a dated backup bucket.
**Time:** 15–20 min · **Cost:** low (a copy of the bucket) · **Prerequisites / external setup:**
none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated backups in UTC. Leave empty to disable. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time backup import job during deployment. Configure backup_source, backup_file, and backup_format before enabling. |
| `backup_source` | `"gcs"` | **No** | Source system for backup import. Use 'gcs' for Cloud Storage or 'gdrive' for Google Drive. (e.g., 'gcs') |
| `backup_format` | `"tar"` | Yes | Format of the backup file. (e.g., 'tar') |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

What these do here, read from the code:

- The foundation's `db-export` job backs up a **Cloud SQL database**, and Wallos has none
  (`database_type = "NONE"` in the shared configuration and on the form). Because the site has a
  folder on the shared disk and buckets of its own, the foundation creates the job
  `$SERVICE-files-export` instead, and the scheduler `$SERVICE-backup-schedule` starts it at
  `backup_schedule`. Each run writes `backups/backup-<time>.tar.gz` to the `gcs-$SERVICE-backups`
  bucket: `nfs_files/` holds every file of the site's folder, read while Wallos runs (as after a
  power cut), and `sqlite_copies/` holds a checked copy of every SQLite file. The two buckets are
  copied to `files/db/` and `files/uploads/` of the backups bucket. `backup_retention_days` is how
  long the job keeps its archives: after a new one is complete it removes those older than that many
  days, and always keeps the newest three.
- `enable_backup_import = true` is no longer refused at plan time. The update creates the job
  `$SERVICE-files-import` and runs it. It restores an archive of the files backup job, and only
  into a new site whose folder holds no files.

#### Step 1 — Configure

Submit an import on this running site to see it stop:

```hcl
enable_backup_import = true
backup_source        = "gcs"
backup_file          = "backup.sql"   # not an archive of the files backup job
```

#### Step 2 — Apply

**Update**. Before the files backup existed, the plan refused this (`enable_backup_import = true
requires database_type to be set to a valid database engine (not "NONE")`). Now the update
creates the job `$SERVICE-files-import` and runs it. `backup.sql` is not an archive of the files
backup job, and this site's folder already holds files, so the job stops with an error and
changes nothing, and the update fails. Restore into a new site as described in the
[App_CloudRun guide](../modules/App_CloudRun.md). *Read from the foundation's code
(`App_CloudRun/files_backup.tf` and its two scripts); not run on Wallos.*

#### Step 3 — Verify

```bash
# The files backup job and its scheduler
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --format="value(name)" | grep "$SERVICE" || echo "no scheduler jobs"
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"
# expect the …-backup-schedule scheduler job and the …-files-export job (and no …-db-export job)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Now copy what *is* in a bucket — the uploaded logos:

```bash
STAMP=$(date -u +%Y%m%d-%H%M)
gcloud storage buckets create "gs://$SERVICE-backup-$STAMP" --project="$PROJECT" --location="$REGION"
gcloud storage cp -r "gs://gcs-$SERVICE-uploads/*" "gs://$SERVICE-backup-$STAMP/" || echo "no logos uploaded yet"
gcloud storage ls "gs://$SERVICE-backup-$STAMP/"
```

The plan guard that refused an import with `database_type = "NONE"` applied before the files
backup existed; the files backup job and its scheduler are *code only* on Wallos — read the two
list commands above rather than trusting this sentence.

#### Explore further

- The SQLite database is on NFS, which `gcloud storage` cannot reach. The files backup job
  mounts the share read-only and puts a checked copy of the file into its archive. Lab 13 shows
  a job of your own that mounts the same share and reads the file.

#### Watch out for

- The backup of the Wallos database is the archive of `$SERVICE-files-export`. It is as old as
  the last run; check that the job's runs succeed before you put real data in.
- Do not copy the SQLite file while Wallos is writing to it: a plain file copy mid-transaction can
  produce an unreadable backup.
- Deleting the deployment deletes `gcs-$SERVICE-uploads` with everything in it (`force_destroy`).
  Your backup bucket is yours and is not deleted with it.

#### Revert

```hcl
enable_backup_import = false
```

Delete the backup bucket when you no longer need it:
`gcloud storage rm -r "gs://$SERVICE-backup-$STAMP"`.

---

### Lab 8 — CI/CD & GitHub Integration (Group 8)

> **Objective:** switch Binary Authorization on for the service, see what it does and does not do, and understand (or run) the GitHub-driven build and Cloud Deploy promotion pipeline.

**You will:** enable Binary Authorization and read the setting back from the service and its siblings · see a plan-time guard on the Cloud Deploy toggles · *(external)* connect a GitHub repository and build on push · *(external)* promote a release through dev → staging → prod.
**Time:** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Cost:** none (Cloud Deploy stages add services) · **Prerequisites / external setup:** **[External setup required]** for CI/CD only — a GitHub repository you control and either a Personal Access Token (scopes `repo`, `admin:repo_hook`) or a Cloud Build GitHub App installation ID. Binary Authorization needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger for automated deployments. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository to connect to Cloud Build. (e.g., 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Yes | GitHub Personal Access Token (PAT) for Cloud Build authentication. Required when enable_cicd_trigger is true. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. Alternative to github_token. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced configuration for the Cloud Build trigger. |
| `enable_cloud_deploy` | `false` | **No** | Switches the CI/CD pipeline to a managed Google Cloud Deploy pipeline. Requires enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of promotion stages for the Cloud Deploy delivery pipeline. Removing a stage from the list deletes the database and the buckets of that stage. |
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

> **Objective:** see the plan refuse custom SQL on an app with no SQL database, and understand the
> two NFS discovery settings in this group — which, for Wallos, choose where the database lives.

**You will:** submit a custom-SQL configuration and read the plan error · find the NFS server
and directory that hold `/var/www/html/db`.
**Time:** 10–15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Run custom SQL scripts from a GCS bucket. Not applicable to Wallos (no SQL database). |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing SQL scripts. Not applicable to Wallos. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix for SQL scripts in GCS. Not applicable to Wallos. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as root user. Not applicable to Wallos. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

`nfs_instance_name` and `nfs_instance_base_name` are forwarded to the foundation and matter here,
because `enable_nfs = true` and the share is Wallos's database. An empty `nfs_instance_name`
auto-discovers the shared NFS server that `Services_GCP` provides; a name pins a specific VM; and
`nfs_instance_base_name` names the VM the foundation creates itself only in a standalone
deployment with no `Services_GCP`. Each deployment gets its own directory on the server.

#### Step 1 — Configure

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "gcs-<service>-uploads"   # any bucket; the plan fails before it is read
custom_sql_scripts_path   = "sqlscripts"
```

#### Step 2 — Apply

**Update**. The update fails at **plan** with `enable_custom_sql_scripts = true requires
database_type to be set to a valid database engine (not "NONE")`. Nothing is changed.

#### Step 3 — Verify

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE-custom-sql" --format="value(metadata.name)"
# expect nothing: no custom-SQL job was created

# Which NFS server and directory the revision mounts at /var/www/html/db
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; v=json.load(sys.stdin)['spec']['template']['spec'].get('volumes', []); print([x['nfs'] for x in v if 'nfs' in x])"
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,zone,networkInterfaces[0].networkIP)"
```

Expect the custom-SQL job to be absent, and an NFS volume whose `server` matches one of the NFS VMs
and whose `path` is a per-deployment directory (the 2026-09-10 run recorded
`/share/<service-name>`). The guard is foundation code (`App_CloudRun/validation.tf`); the
custom-SQL job itself is verified on Odoo_CloudRun,
which has a database to run it against.

#### Watch out for

- **Do not change `nfs_instance_name` on a running deployment.** It moves the mount to a different
  server, where this deployment's directory is empty: Wallos then starts on an empty database,
  your accounts and subscriptions appear gone, and the old file is left behind on the old server.

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Wallos behind a global HTTPS load balancer with a web application firewall,
> optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Wallos on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
on CDN.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor WAF security policy fronted by a Global HTTPS Load Balancer. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted for administrative access. (e.g., ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | List of custom domain names for the Cloud Armor Load Balancer. Only used when enable_cloud_armor is true. (e.g., ['wallos.example.com']) |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer. Only used when enable_cloud_armor is true. |
| `max_images_to_retain` | `7` | Yes | Maximum number of recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | Automatically delete untagged container images from Artifact Registry. (e.g., true)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which container images are eligible for deletion. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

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

# Wallos through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                                # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**. Verified on App_CloudRun and Odoo_CloudRun (load balancer, WAF rules, ingress switch and the CDN guard are Foundation code); not run on Wallos.

#### Explore further

- **Custom domain:** create an `A` record for `wallos.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["wallos.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Check CDN behaviour on a static asset that the login page references (read one from
  `curl -s "https://$LB_HOST/"`) with `curl -sI <asset-url> | grep -i -E "age|cache"` on repeated
  requests.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- Once Cloud Armor is on, the `run.app` URL is closed; sign in to Wallos through the
  load-balancer hostname. Any absolute links Wallos puts in its notifications were not checked
  against the new hostname.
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

> **Objective:** read where Wallos keeps its state, add a bucket and mount without disturbing the
> two module mounts, and prove the SQLite database is durable.

**You will:** read the NFS and GCS Fuse mounts · add a bucket and a second GCS Fuse mount · do a
write-restart-read on the Wallos database.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised in any record.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | `[]` | **No** | Additional GCS buckets to provision. The Wallos database (`db`) and uploads (`uploads`) buckets are automatically created. |
| `enable_nfs` | `true` | **No** | Provisions/discovers a shared NFS server and mounts it into the Cloud Run service at nfs_mount_path. Requires gen2 execution environment. Wallos defaults this to true and mounts at /var/www/html/db: Wallos keeps its state in an embedded SQLite database there, and GCS FUSE cannot provide the POSIX advisory locks SQLite needs. Confirmed live (2026-07-28) with the DB on a GCS volume — every page load died on 'SQLite3::query(): Unable to execute statement: database is locked in /var/www/html/includes/checkuser.php', then a fatal 'Call to a member function fetchArray() on false'. NFS implements real rename/fsync/locking semantics that GCS FUSE's object-storage translation layer does not, so it is safe for SQLite's default DELETE/rollback-journal mode. Same resolution as Grocy_CloudRun. |
| `nfs_mount_path` | `"/var/www/html/db"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Wallos hardcodes its SQLite database directory to /var/www/html/db with no path-override env var, so this defaults there — do not change unless the upstream image's data path changes. |
| `enable_gcs_db_volume` | `false` | **No** | Mounts a GCS FUSE bucket at Wallos's SQLite database directory (/var/www/html/db). Defaults to FALSE: GCS FUSE cannot sustain SQLite's locking, which makes every page fail with 'database is locked' (see enable_nfs). The database is served from NFS instead. Only set true if you have replaced the SQLite backend. |
| `enable_gcs_uploads_volume` | `true` | **No** | Mounts a GCS FUSE bucket at Wallos's uploaded-logo directory (/var/www/html/images/uploads/logos). Defaults to true — these are plain whole-file writes with no locking requirement, so object storage is a good fit, unlike the database directory above. |
| `gcs_volumes` | `[]` | **No** | GCS buckets to mount as filesystem volumes via GCS Fuse. The Wallos database (`db`) and uploads (`uploads`) volumes are automatically added. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and storage encryption key. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption of container images in Artifact Registry. |

How the Wallos mounts are wired (shared configuration and wrapper):

- **`enable_nfs` + `nfs_mount_path`** put the shared NFS share at `/var/www/html/db`, the directory
  Wallos hardcodes for its SQLite file. This is the module's durability for everything Wallos
  stores.
- **`enable_gcs_db_volume`** (default `false`) would mount `gcs-$SERVICE-db` at the same
  `/var/www/html/db`. The variable's description records why it is off: with the database on GCS
  Fuse every page failed with `database is locked` (confirmed live on 2026-07-28), because GCS Fuse
  does not provide the file locking SQLite needs. The `db` bucket is still created; with this off
  it is unused.
- **`enable_gcs_uploads_volume`** (default `true`) mounts `gcs-$SERVICE-uploads` at
  `/var/www/html/images/uploads/logos` — whole-file image writes, which object storage handles.
- **Your `gcs_volumes` entries are added to the module's mounts.** Only an entry named `uploads`
  replaces the logos mount, so do not use that name: with another path, new logos would land on the
  instance's own disk and vanish with the next revision. The name `db` belongs to the module in the
  same way. Read from the code, not measured.

#### Step 1 — Configure

```hcl
storage_buckets = [
  { name_suffix = "media", storage_class = "STANDARD" },   # a new bucket for the extra mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-media` and rolls a new revision with the extra volume. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|server:|path:"
# expect the NFS volume at /var/www/html/db, gcs-$SERVICE-uploads at
# /var/www/html/images/uploads/logos, and gcs-$SERVICE-media at /mnt/gcs-media
```

**Write-restart-read on the database.** In Wallos, add a subscription (any name and price). Then
force a new revision and read it back:

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Sign in again: your account and the subscription must still be there. The 2026-09-10 run
did exactly this with a registered user — new revision `00002`, and the user still authenticated —
which is the evidence that the database is on the share and not in the container. (The next
**Update** removes the `LAB_RESTART` variable again; that is harmless.) The bucket and mount
mechanics are verified on Odoo_CloudRun.

#### Explore further

- Upload a custom logo for a subscription in Wallos, then list the uploads bucket:
  `gcloud storage ls "gs://gcs-$SERVICE-uploads/"`. The file should appear there; this was not
  checked in a recorded run.
- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-uploads" --format="value(default_kms_key)"`.

#### Watch out for

- **Do not set `enable_gcs_db_volume = true`** while `enable_nfs = true`: both would mount at
  `/var/www/html/db`. Even with NFS off, the database on GCS Fuse reproduces the recorded
  `database is locked` failure on every page.
- **Do not turn `enable_nfs` off or move `nfs_mount_path`.** Without the share the SQLite file
  sits on the instance's own disk and is lost on every new revision — Wallos looks healthy,
  but only the user `admin` with the generated password exists.
- Removing an entry from `storage_buckets` deletes that bucket and its contents
  (`force_destroy` defaults to true). The module's own `uploads` bucket is not in that list; it is
  supplied by the shared configuration.

#### Revert

```hcl
storage_buckets = []
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-media` and its mount. The module's own `uploads` mount
stays.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** confirm from the running service that Wallos has no Cloud SQL database, and see
> the plan refuse password rotation.

**You will:** read the revision's database variables and volumes · submit password rotation and
read the plan error.
**Time:** 10–15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Not referenced — Wallos has no SQL database; the database_type is fixed to NONE by Wallos_Common. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not referenced — Wallos has no SQL database. Forwarded to foundation for compatibility. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys automated database password rotation. Not applicable — Wallos has no SQL database. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a database password rotation before restarting Cloud Run. Not applicable — Wallos has no SQL database. (e.g., 90) |

Nothing in this group is live for Wallos. The engine is fixed to `NONE` by the shared
configuration, which is what the foundation reads; `database_type` on the form feeds only the
foundation's plan-time guards, and the wrapper also hard-sets `enable_cloudsql_volume = false`.
Wallos's database is the SQLite file on NFS (Lab 11), which no setting here touches.

#### Step 1 — Configure

```hcl
enable_auto_password_rotation = true   # will be refused at plan
```

#### Step 2 — Apply

**Update**. The plan fails with `enable_auto_password_rotation = true requires database_type to
be set to a valid database engine (not "NONE")`. Nothing is changed.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']['spec']; \
print({e['name']: e.get('value') for e in s['containers'][0].get('env', []) if e['name'].startswith('DB_')}); \
print('volumes:', [v['name'] for v in s.get('volumes', [])])"
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
```

Expected: no Cloud SQL volume among the volumes (only the NFS and GCS ones), any `DB_*` values
empty or absent, and no database-password secret. The `database_type = "NONE"` path and its guards
are verified on App_CloudRun.

#### Watch out for

- `database_password_length` and the rotation settings have nothing to act on here; changing them
  does no harm and no good.
- Do not set `database_type` to an engine to "add a database": Wallos has no code path for one, so
  you would pay for an unused database.

#### Revert

```hcl
enable_auto_password_rotation = false
```

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring jobs around Wallos, including one that
> reaches the database directory on NFS.

**You will:** add an initialization job · add a nightly job that mounts the NFS share and reports
the size of the Wallos database · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Cloud Run jobs executed during deployment. Wallos requires no default init job; only provide jobs for custom data loading or migration tasks. |
| `cron_jobs` | `[]` | Yes | Recurring scheduled tasks deployed as Cloud Run jobs. (e.g., for collection snapshots or maintenance tasks). |

Wallos ships **no** initialization jobs, so — unlike modules with a `db-init` job — you lose
nothing by supplying your own list. A job with `mount_nfs = true` mounts the same per-deployment
NFS directory at `nfs_mount_path`, which here is `/var/www/html/db` (`App_CloudRun/jobs.tf`).

#### Step 1 — Configure

```hcl
initialization_jobs = [{
  name = "lab-marker", description = "Print the Wallos database directory"
  image = "alpine:3.19", mount_nfs = true, execute_on_apply = true
  command = ["/bin/sh", "-c"]
  args = ["echo 'lab init job ran' && ls -l /var/www/html/db"]
  cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
}]
cron_jobs = [{
  name = "wallos-db-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /var/www/html/db && ls -l /var/www/html/db"]
  mount_nfs = true, cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

Both jobs only **read** the directory. Do not write into it: it holds the live SQLite file.

#### Step 2 — Apply

Creates `$SERVICE-lab-marker`, `$SERVICE-wallos-db-size` and the scheduler trigger, and runs the
init job. About 5 minutes.

#### Step 3 — Verify

```bash
gcloud run jobs executions list --job="$SERVICE-lab-marker" --project="$PROJECT" --region="$REGION" \
  --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + the listing

gcloud scheduler jobs describe "$SERVICE-wallos-db-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-wallos-db-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-wallos-db-size\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # size and listing of /var/www/html/db
```

Expected: the init job succeeded, the scheduler is `ENABLED` with your cron, and both logs list
the Wallos SQLite file. The job and scheduler mechanics are verified on
Odoo_CloudRun; what the listing shows on Wallos was not
recorded.

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- Add `mount_gcs_volumes = ["uploads"]` to a job to see the logos bucket mounted beside the share.

#### Watch out for

- These `cron_jobs` are separate containers; they do **not** run Wallos's own scheduled tasks.
  Those run in the cron daemon inside the always-on service instance (Lab 4).
- Init jobs bypass the image's entrypoint; they are plain containers with your command.
- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

Your jobs and the trigger are deleted.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** read the probes Wallos runs with, get an uptime check that pages you on a path
> that really returns 200, and add your own metric alert.

**You will:** inspect and adjust the live probes · create an uptime check on `/` · add a
request-volume alert.
**Time:** 20 min · **Cost:** small (uptime check) · **Prerequisites:** none for the uptime check
(the baseline already keeps one instance warm), and `support_users` (Lab 2) if you want
notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. Wallos has no dedicated /health endpoint (confirmed live: nginx 404s it) — probes the root login page instead. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. Wallos has no dedicated /health endpoint (confirmed live: nginx 404s it) — probes the root login page instead, which returns 200 once the server is listening. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Alternative startup probe configuration. |
| `health_check_config` | see `variables.tf` | Yes | Alternative liveness probe configuration. Uses /health (Wallos's dedicated liveness endpoint). |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check for the Wallos service. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

What is live: `startup_probe` and `liveness_probe`, both HTTP on `/` (port 80), because Wallos has
no dedicated health endpoint. `health_check_config` and `startup_probe_config` are forwarded but
the foundation builds the probes from the shared configuration's `startup_probe`/`liveness_probe`,
so they change nothing; the `/health` path in their descriptions and defaults is a path nginx
answers with 404. `uptime_check_config` is live, and **its default path is also `/health`** — so
set the path explicitly when you enable it.

#### Step 1 — Configure

```hcl
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "wallos-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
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

Expected: the liveness probe shows `periodSeconds: 60` on path `/`; an uptime check on `/` against
the service host (or the load-balancer hostname if Lab 10 is applied); a policy
`$SERVICE-wallos-request-volume`. Verified on
Odoo_CloudRun (probes, uptime check and alert policies
are Foundation code); `/` returning 200 on Wallos is from the 2026-09-10 run.

#### Explore further

- Enable the uptime check **without** setting `path` and read where it points: `/health`, which
  nginx answers with 404, so the check would report Wallos down while it is healthy.
- Edit `startup_probe_config` and watch nothing change on the revision — confirming which fields
  are live.

#### Watch out for

- A 200 on `/` proves nginx and PHP answer, not that the page rendered: an earlier Wallos
  deployment returned 200 with a PHP fatal error in the body. Read the body (Task 2) when
  diagnosing.
- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

---

### Lab 23 — VPC Service Controls & Audit Logging (Group 23)

> **Objective:** enable detailed audit logging, and request a VPC-SC perimeter while checking honestly whether one was created.

**You will:** turn on DATA_READ/DATA_WRITE/ADMIN_READ audit logs and read the project config back · request a dry-run VPC-SC perimeter · compare what you asked for with the module's outputs.
**Time:** 20–30 min · **Cost:** yes — detailed audit logs increase Cloud Logging volume · **Prerequisites / external setup:** **[External setup required]** for VPC-SC: the project must belong to a GCP **organisation**, the deployer needs org-level Access Context Manager rights, a folder-nested project needs `organization_id`, and `admin_ip_ranges` must be non-empty. Audit logging needs nothing external. In RAD-managed projects the VPC-SC fields are hidden.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Enables VPC Service Controls perimeter enforcement for this deployment. |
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

#### Explore further

- Read a secret (Wallos has none of its own; use one you create, as in Lab 6) with `gcloud secrets versions access latest --secret=<name> --project="$PROJECT"`, and find the DATA_READ entry for it in Logs Explorer — it only exists with audit logging on.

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

5. **There is no database job to re-run.** The backup is the job `$SERVICE-files-export` (Lab 7). Wallos's data is the SQLite file on NFS (Lab 11) plus the logos bucket (Lab 7); a job that mounts the share can reach the file (Lab 13).

6. **Mind regional quotas.** This service holds one instance with allocated CPU 24/7 by design. Do not scale it to zero to save quota unless you accept that Wallos's scheduled tasks stop while it is down (Lab 4); never use `gcloud run services update --scaling=0`, which pins the service to zero instances permanently while still reporting `Ready`.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from the CLI or the Logs Explorer:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Wallos itself has no `db-init` job; substitute the name of a job you added (Lab 13).

   Logs Explorer filters:
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` and
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Monitoring** — open the Cloud Run dashboard for the service and review request
   count, request latency (P50/P95/P99), instance count (scaling behaviour), and CPU
   / memory utilisation. The module creates CPU and memory alert policies when monitoring is configured (`support_users`, `alert_policies` or an uptime check). An **uptime check** exists only if you enabled it **and** the service keeps at least one instance warm (Lab 14; Wallos does by default); confirm it is green under Monitoring → Uptime checks, and review Alerting → Policies.

3. **Audit trail** — with `enable_audit_logging = true` (Lab 23), data-access entries for secrets and KMS appear under **Logging → Logs Explorer** with `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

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
- **200 but the app is broken:** `/` can answer 200 with a PHP error in the body — read it (Task 2). `SQLite3::query(): Unable to execute statement: database is locked` means the database directory is on GCS Fuse (`enable_gcs_db_volume = true`); put it back on NFS (Lab 11).
- **Accounts gone, only `admin` with the generated password works:** the database is not on the share you think — check the NFS volume's server and path (Lab 9) and that `enable_nfs` is still on (Lab 11).
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  The module supplies no jobs of its own except the backup job `$SERVICE-files-export` (Lab 7),
  so any other job listed is one you added (Lab 13).
- **Renewal notifications stopped:** the instance is gone or throttled — check `minScale` is still `1` and `cpu-throttling` is `false` (Lab 4).
- **Uptime check failing on a healthy service:** it is probing `/health` (the module's default, a 404) or `/healthz` (answered by the front end); use `/` (Lab 14).
- **Data missing after a restart:** prove where the app writes with a write-restart-read (Lab 11) — a mount on the wrong path looks healthy and stays empty.
- **WAF probes still return 200:** Cloud Armor rules take 5–10 minutes to take effect after the apply (Lab 10).
- **Plan fails on IAP, the fence, custom SQL or password rotation:** read the message — these guards fire before anything is changed (Labs 2, 5, 9, 12).
- **Image build or mirror failed:** review Cloud Build history for the failed build's
  log under Cloud Build → History.
- **403 / permission errors:** verify the runtime service account's IAM roles and
  that all referenced secrets exist in Secret Manager. With a fence on, an identity outside `fence_administrators` is denied by design.
- **`Quota exceeded` / 503 with no logs on cold start:** regional Cloud Run CPU quota is exhausted by always-on services; scale others down with `min_instance_count = 0` and wait a few minutes.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Cloud Run service, the GCS buckets
(including `gcs-$SERVICE-uploads` with your logos), any Cloud Run Jobs you added, and Artifact
Registry images. Resources owned by **Services_GCP** (the VPC, the shared NFS server, registry)
are managed separately and are not removed here; whether this deployment's directory on the NFS
server — **your Wallos database** — is removed with it is not recorded, so copy the database out
first if you want to keep it.

Feature labs can leave things behind that the module does not own — remove them yourself:

| Left behind by | What | How to remove |
|---|---|---|
| Lab 6 | Secret `lab-api-key` you created | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 7 | The dated backup bucket you created | `gcloud storage rm -r "gs://$SERVICE-backup-<stamp>"` |
| Lab 5 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 23 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### Wallos-specific notes for Tasks 3–6

- **Upgrading Wallos.** Set `application_version` to an exact `bellamy/wallos` tag (Lab 3). The
  new image is mirrored and the new revision reuses the database on NFS; copy the database first,
  since a newer release may migrate it.
- **One secret, no Cloud SQL.** Secret Manager holds only the first administrator password, and
  there is no database in Cloud SQL; accounts and subscriptions are in the SQLite file on the NFS
  share.
- **The generated password does not sign in:** it is the *first* password. The deployment
  never changes an existing account, and the secret does not follow a password you choose in
  Wallos.
- **Keep the two pinned settings.** `min_instance_count = 1` keeps the scheduled tasks running and
  `max_instance_count = 1` keeps a single writer on the database (Lab 4).
- **The `db` bucket is empty by design.** It is created but not mounted (`enable_gcs_db_volume =
  false`); its emptiness is not a sign that data is missing.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. (e.g., "Wallos Cloud Run: Deploy the Wallos subscription and recurring-expense tracker on Google Cloud Run.") |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. (e.g., ['Services_GCP']) |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Metadata only. |
| `credit_cost` | `75` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. (e.g., 50) |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources in the destination project. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar. Wallos does not use Cloud SQL — this should remain false. |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Binary Authorization enforcement mode. Not referenced — setting this variable has no effect on deployment in this application module. |
| `max_revisions_to_retain` | `7` | Yes | Maximum number of Cloud Run revisions to keep. Not referenced — setting this variable has no effect on deployment in this application module. |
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
| `container_build_config` | see `variables.tf` | Yes | Dockerfile path/content, context, `build_args`, target repo, `base_image` for the custom build. |
| `container_image` | `""` | Yes | Image URI for `prebuilt` (required then — plan-time check), or the mirroring source. |
| `container_resources` | see `variables.tf` | Yes | CPU/memory limits (optional `cpu_request`, `mem_request`). |
| `db_password_env_var_name` | `""` | Yes | Extra env var holding the password (same secret as `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Yes | Same as above for MySQL plugins. |
| `enable_postgres_extensions` | `false` | Yes | Validation only when deploying `App_CloudRun` directly — extensions are installed only when a wrapper module supplies them. |
| `enable_redis` | `false` | Yes | Injects `REDIS_HOST`, `REDIS_PORT` and (without auth) `REDIS_URL`. With no `redis_host`, the host is the NFS VM (which runs Redis). |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for an initialization or database setup job execution to finish before it aborts. Bounds the provisioners that run jobs via `gcloud run jobs execute --wait`, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own task timeout times (max_retries + 1), plus a margin. |
| `module_writable_secret_ids` | `{}` | Yes | Secret Manager secret IDs where the workload SA needs secretVersionAdder (write) access. Set by app modules whose post-install hooks write values back to SM. Leave empty when deploying standalone. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install in the application database after provisioning. Requires enable_mysql_plugins = true and a MySQL database_type. Common plugins: 'audit_log' (audit logging for compliance), 'validate_password' (password strength enforcement). Verify plugin availability for your specific MySQL version in Cloud SQL before enabling. Not referenced — the plugin list is derived from the application module configuration (local.selected_module.mysql_plugins) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `network_name` | `""` | Yes | VPC to attach to; empty = discover the `Services_GCP` network. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name used on the revision. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database after provisioning via a Cloud Run job. Requires enable_postgres_extensions = true and a PostgreSQL database_type. Common extensions: 'postgis' (geospatial), 'uuid-ossp' (UUID generation), 'pg_trgm' (trigram text search), 'pgcrypto' (cryptographic functions). Not referenced — the extension list is derived from the application module configuration (local.selected_module.postgres_extensions) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `prereq_subnet_cidr_override` | `""` | **No** | Primary subnet CIDR of the **inline** VPC (standalone mode only). Empty = a unique /24 derived per deployment. Ignored on a `Services_GCP` foundation, so this lab does not change it. |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |
| `redis_host` | `""` | Yes | Explicit Redis host (e.g. a Memorystore IP). Memorystore is never auto-discovered. |
| `redis_port` | `"6379"` | Yes | Injected as `REDIS_PORT`. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for an inline instance (standalone only). |
| `sql_instance_name` | `""` | **No** | Target a specific instance instead of discovery. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Wallos as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, pin `application_version` and trace the newly mirrored image and revision |
| Lab 4 — Runtime & Scaling | Size CPU/memory, and see why Wallos runs exactly one always-on instance with CPU always allocated |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of Wallos |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | See what the backup group does for an app with no SQL database, see what a backup import does on a running site, and copy the logos bucket |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | See the plan refuse custom SQL, and learn which NFS server holds the Wallos database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Wallos with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | Read the NFS and GCS Fuse mounts, add a bucket, and prove the Wallos database survives a new revision |
| Lab 12 — Database Backend | Confirm from the running service that Wallos has no Cloud SQL database, and see the plan refuse password rotation |
| Lab 13 — Jobs & Scheduled Tasks | Add your own initialization job and a scheduled job that reports the size of the Wallos database on NFS |
| Lab 14 — Observability & Health | Read Wallos's probes, create an uptime check on a path that returns 200, and add a custom alert policy |
| Lab 23 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
