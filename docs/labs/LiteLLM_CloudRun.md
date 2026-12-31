---
title: "LiteLLM on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy LiteLLM on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# LiteLLM on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/LiteLLM_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 40–50 minutes, most of it waiting for the first
deploy; each feature lab 10–40 minutes; every lab end to end about 7–8 hours.

LiteLLM is an open-source AI gateway: one OpenAI-compatible API in front of many model providers,
with virtual keys, per-key and per-team budgets, spend tracking and an admin UI. The **LiteLLM on
Cloud Run** module deploys the LiteLLM proxy as a Cloud Run v2 service (gen2) on port 4000,
backed by Cloud SQL for PostgreSQL 15 through the Cloud SQL socket. It is a thin wrapper: the
LiteLLM-specific pieces come from the shared LiteLLM application configuration — a custom image
built from the `ghcr.io/berriai/litellm-database` release named in `application_version` (default
`main-stable`) with a start-up script that builds
`DATABASE_URL` from the platform's database variables (URL-encoding the password), the `db-init`
job, `STORE_MODEL_IN_DB = true` so models are managed in the UI and stored in the database, and
two secrets: the master key (the admin credential) and the salt key (which encrypts provider API
keys stored in the database). Everything else — networking, secrets, jobs, backups, security and
monitoring — comes from the App_CloudRun foundation.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not LiteLLM's
routing features. It is many labs in one: everyone deploys and verifies a baseline, then you pick
the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  the first sign-in to the LiteLLM admin UI and a call to the API with the master key. Everyone
  does this.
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
| Task 1 | 1 | Deploy LiteLLM with defaults, sign in to the admin UI, call the API with the master key, and find every resource it created | 30–40 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run LiteLLM as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, keep the warm instance that budget resets depend on, and split traffic between revisions | 30–40 min | Yes (bigger instances) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL and put Google sign-in in front of LiteLLM, and see what that does to API clients | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reschedule the database backup, take one on demand, and see which file a restore actually reads | 20–30 min | Low | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Stage ordered SQL scripts in a bucket and have the module run them against the app database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front LiteLLM with a global HTTPS load balancer and a WAF on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Add a bucket and a GCS Fuse mount, and see why LiteLLM needs neither for durability | 20 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Find LiteLLM's database identity, see which settings are inert, and run an automatic password rotation end to end | 30–40 min | Low | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own chained initialization job and a scheduled job that checks LiteLLM answers | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read LiteLLM's probes, create an uptime check and a custom alert policy | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | See exactly which Redis variables the module injects, and how setting `redis_auth` changes them | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy LiteLLM from the RAD platform, sign in to the admin UI, call the API, and locate every
  resource it provisions.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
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
- **To route real model calls:** an API key for at least one model provider (added inside
  LiteLLM, Task 2). None of the feature labs needs one.

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **LiteLLM (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the LiteLLM image in Cloud Build, creates the database password and the
   master-key and salt-key secrets, runs the `db-init` job (it creates the role and the
   database), and starts the service. On first start LiteLLM applies its Prisma schema before it
   reports ready, which is why the startup probe waits on `/health/readiness`. First deploys take
   roughly **20–35 minutes** (Cloud SQL and the image build dominate; both are skipped when
   `Services_GCP` already provides the database and the image is cached).

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~litellm" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   MASTER_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~litellm-master-key" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

The baseline with defaults: 1 vCPU / 2 GiB (LiteLLM's own floor — 512 MiB and 1 GiB crash it on
start), **one instance always warm** (`min_instance_count = 1`) and up to three, request-based
CPU billing, a 600-second request timeout for long model calls, an HTTP startup probe on
`/health/readiness` and an HTTP liveness probe on `/health/liveliness`, the Cloud SQL socket
mounted at `/cloudsql`, no NFS share and no Redis, and one bucket, the foundation's
`gcs-$SERVICE-backups`. The service is public (`allUsers` may invoke it); the master key is what
protects the API and the admin UI.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The Google Cloud project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm LiteLLM is up and connected to its database:

   ```bash
   curl -s "$SERVICE_URL/health/liveliness"; echo                        # I'm alive!
   curl -s "$SERVICE_URL/health/readiness"; echo                         # JSON including "db":"connected"
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"        # 401: needs a key
   ```

   These are the answers recorded in the 2026-09-12 test: `/health/liveliness` answers 200
   *I'm alive!* without touching the database, `/health/readiness` answers 200 and reports the
   database connection, and `/health` itself requires a key.

2. Call the API with the master key:

   ```bash
   MASTER_KEY=$(gcloud secrets versions access latest --secret="$MASTER_SECRET" --project="$PROJECT")
   curl -s "$SERVICE_URL/v1/models" -H "Authorization: Bearer $MASTER_KEY"; echo
   ```

   The key starts with `sk-`. The model list is empty on a new deployment: the module configures
   no providers, and with `STORE_MODEL_IN_DB = true` you add models in the admin UI.

3. Open `$SERVICE_URL/ui` and sign in. The module sets neither `UI_USERNAME` nor `UI_PASSWORD`,
   so LiteLLM falls back to its upstream default: username **`admin`**, password = the master
   key. Treat the master key as the admin password — anyone holding it can create keys and spend
   your provider credit.

4. Check what the start-up wiring gave LiteLLM:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DB_HOST','DB_NAME','DB_USER','DB_PASSWORD','LITELLM_MASTER_KEY','LITELLM_SALT_KEY','STORE_MODEL_IN_DB','PROXY_BASE_URL','LITELLM_PROXY_BASE_URL','REDIS_HOST')})"
   ```

   Expected: `DB_HOST` is the Cloud SQL socket directory `/cloudsql/<project>:<region>:<instance>`;
   `DB_NAME` and `DB_USER` are the tenant-prefixed names the foundation created (not
   `litellm_db`); `DB_PASSWORD`, `LITELLM_MASTER_KEY` and `LITELLM_SALT_KEY` are secret
   references; `STORE_MODEL_IN_DB = true`; `PROXY_BASE_URL` is
   `https://<service>-<project-number>.<region>.run.app`. `DATABASE_URL` is not in the revision:
   the start-up script builds it at start, URL-encoding the user and password so a generated
   password containing `@`, `:` or `/` cannot break it.

5. *(Optional, needs a provider key.)* In the admin UI open **Models → Add Model**, choose a
   provider, and paste its API key. LiteLLM stores the key in the database, encrypted with the
   salt key. Then create a virtual key with a budget and call the model through the gateway:

   ```bash
   curl -s "$SERVICE_URL/key/generate" -H "Authorization: Bearer $MASTER_KEY" \
     -H "Content-Type: application/json" -d '{"max_budget": 1}'; echo
   ```

   This step has not been run on this module for the lab.

6. See what else the baseline created:

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~litellm OR name~$SERVICE" --format="value(name)"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

   **Never rotate `LITELLM_SALT_KEY`.** It encrypts the provider API keys LiteLLM stored in the
   database; a new salt key leaves every stored model credential unreadable. Rotating the master
   key changes the admin login and every call that uses it.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> LiteLLM as its own least-privilege service account inside a shared project.

**You will:** add support users and labels · switch the runtime identity to a dedicated service
account · read how the optional IAM-deny fence works and why it needs organisation-level access.
**Time:** 20–25 min · **Cost:** none · **Prerequisites / external setup:** the fence needs
`roles/iam.denyAdmin` and `roles/resourcemanager.tagAdmin`, and `iam.denyAdmin` can only be
granted at **organisation** (or folder) scope — a project Owner alone cannot enable it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users granted IAM access to the project and added as recipients for monitoring alerts. (e.g., ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources created by this module. (e.g., &#123; env = "prod", team = "ai" }) |
| `dedicated_service_account_id` | `""` | **No** | Run this application as its OWN service account (this account ID, 6-30 characters: lowercase letters, digits and hyphens) instead of the tenant-shared cloudrun-sa-&lt;tenant>. The dedicated account gets only the network, Cloud SQL client and logging roles project-wide, plus access to this application's own secrets, buckets and jobs, so it cannot read other applications' secrets and they cannot read its. Use it for any application that runs instructions influenced by untrusted input, such as an AI agent. Empty keeps the shared account. Switching a running deployment can break an app that relied on the shared account's project-wide grants. |
| `fence_enabled` | `false` | **No** | Fences this application off inside a shared project: its secrets, buckets, service and jobs are tagged, and an IAM deny policy lets only its own service account and fence_administrators reach them, so the tenant-shared account loses its project-wide access to them. Requires dedicated_service_account_id. The deployer needs roles/resourcemanager.tagAdmin and roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Email addresses of people who may still reach this application's fenced resources when fence_enabled is on: whoever deploys it, and break-glass administrators. (e.g., ['admin@example.com']) |

#### Step 1 — Configure

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "ai-gateway" } # lowercase keys/values
dedicated_service_account_id = "litellm-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: litellm-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~litellm-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# LiteLLM still works under the new identity (its secrets and the database reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health/readiness"   # expect 200
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/v1/models" -H "Authorization: Bearer $MASTER_KEY"   # expect 200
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
  it in a quiet period. Clearing it moves LiteLLM back to the shared account.
- LiteLLM forwards prompts — often from untrusted users — to model providers; the dedicated
  account is the safer default for a shared project.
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

> **Objective:** change how LiteLLM is named and versioned, and trace a version bump through to a new image and revision.

**You will:** set a display name and description · bump `application_version` and watch a new
build and revision roll out · see how the version chooses the LiteLLM release.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"litellm"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and Secret Manager secrets. Must be lowercase and contain no spaces. (e.g., 'litellm', 'litellm-prod') |
| `display_name` | `"LiteLLM AI Gateway"` | Yes | Human-readable name for the application. Shown in the platform UI and monitoring dashboards. (e.g., 'LiteLLM AI Gateway', 'LiteLLM Production') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'LiteLLM AI Gateway - Unified LLM API proxy') |
| `application_version` | `"main-stable"` | Yes | Version tag applied to the container image and used for deployment tracking. (e.g., 'main-stable', 'v1.74.0') |

**What each setting really does in this module.**

- `application_version` **chooses the LiteLLM release**. It is the tag of the
  `ghcr.io/berriai/litellm-database` image the build starts from, and the tag of the image built.
  A tag that does not exist makes the build fail, and the running site stays as it was. Moving to
  a newer release can upgrade the database, which cannot be undone without a backup. The default,
  `main-stable`, is a moving tag: a rebuild on it can bring a newer release.
  The foundation also injects the value as `APP_VERSION`, which LiteLLM does not read.
- `display_name` names the deployment in dashboards; `description` is recorded on the Cloud Run
  service.

This lab uses `v1.110.4`, a fixed tag that was the same image as `main-stable` when this guide
was written. `main-stable` moves, so your deployment may run a newer release by now (the admin UI
shows the version). If it does, use that release's tag instead: do not move to an older one. Take
a backup first (Lab 7).

#### Step 1 — Configure

```hcl
display_name        = "LiteLLM AI Gateway (lab)"        # free text, safe to change any time
description         = "LiteLLM gateway — lab walkthrough"
application_version = "v1.110.4"                        # was "main-stable" — forces a new build + revision
```

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build (about 3–5 minutes) and
creates a new revision; the name fields update the service in place. Nothing is destroyed.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/litellm:v1.110.4 (or its @sha256 digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect v1.110.4

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

`/v1/models` with the master key still answers 200 and your models and keys are still there —
they live in Cloud SQL, not in the revision.

#### Explore further

- Re-apply with the *same* version: no new build or revision is created — a rebuild needs a
  version change.
- Read the image **digest** from the revision rather than trusting the tag
  (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).

#### Watch out for

- **A newer release can upgrade your database.** LiteLLM applies its own database migrations on
  start, both for a newer `application_version` and for a rebuild on `main-stable`, which moves.
  An upgrade cannot be undone without a backup, so take one (Lab 7) before a change.
- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the
  form does not warn. Both are embedded in every resource name; a change creates a brand-new
  service, database and secrets — including a new salt key, so stored provider keys could not be
  carried over — and orphans or destroys the old ones.
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check
  rejects names that are too long.

#### Revert

Restore `display_name = "LiteLLM AI Gateway"` and the default description. Leave
`application_version` at `v1.110.4`, or set it back to `main-stable` (another build, which can
bring a newer release).

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size LiteLLM, understand why one instance must stay warm, and roll out safely
> with traffic splitting.

**You will:** raise CPU/memory · read the warm-instance setting and why it is not a cold-start
knob here · allow more instances · tag and split traffic between revisions.
**Time:** 30–40 min · **Cost:** yes — bigger instances, and the always-warm instance the
baseline already keeps · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only without deploying the LiteLLM container. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. (e.g., '2000m' for 2 vCPUs) |
| `memory_limit` | `"2Gi"` | Yes | Memory limit allocated to each container instance. LiteLLM requires at least 2Gi in practice — 512Mi and 1Gi both OOM-crash the container on startup (confirmed on Cloud Run against the main-stable image with Redis enabled) despite the lower figure once being documented as sufficient. (e.g., '2Gi') |
| `cpu_always_allocated` | `false` | Yes | When true, the container keeps its CPU between requests (instance-based billing). Default false: CPU only while a request is served, which costs less. LiteLLM runs timed jobs inside the container (spend records, budget resets, key and model reloads); with the default they get hardly any CPU between requests and can run late, so spend and budget figures can be late until the next call. min_instance_count stays at 1 so that a container exists at all; set this to true if budgets must reset on time. |
| `min_instance_count` | `1` | Yes | Minimum number of Cloud Run container instances. Must stay >= 1. LiteLLM runs its periodic work on an APScheduler started at boot -- the proxy logs it as 'APScheduler started' with eight staggered jobs: add_deployment_job, get_credentials_job, periodic_reload_job, proxy_worker_heartbeat_job, reset_budget_job, update_daily_tag_spend_job, update_gateway_requests_job and update_spend_job, plus a 2s spend-logs queue monitor and a 30s Prisma DB health watchdog. reset_budget_job is the load-bearing one: budget windows for keys, users, teams and the budget table are reset ONLY by that job. Verified in the shipped source -- litellm/proxy/common_utils/reset_budget_job.py defines the resets and its only caller is proxy/proxy_server.py registering scheduler.add_job(..., id='reset_budget_job'); there is no lazy reset on the request path. At 0, Cloud Run reaps the instance about 15 minutes after the last request -- measured on 2026-09-12, started 17:37 and 'Shutting down LiteLLM Proxy Server / Application shutdown complete' at 17:52:53 with NO traffic sent, since Cloud Run's own once-a-minute health probe does not reset the idle timer -- and every one of those jobs stops with it. A key or team that exhausts its budget then stays blocked past the window expiry, because the reset that should unblock it needs a running instance. The GKE variant and LiteLLM_Common already default to 1; this was a direct sibling asymmetry. NOTE cpu_always_allocated CANNOT substitute: it governs whether CPU is allocated while an instance is ALIVE, not whether one EXISTS. |
| `max_instance_count` | `3` | Yes | Maximum number of Cloud Run container instances allowed to run concurrently. (e.g., 3) |
| `container_port` | `4000` | Yes | TCP port that the LiteLLM application listens on inside the container. Defaults to 4000. (e.g., 4000) |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for better networking and NFS support. |
| `timeout_seconds` | `600` | Yes | Maximum duration in seconds for a single request before a 504 timeout is returned. Increase for long-running LLM inference calls. Valid range: 0–3600. (e.g., 600) |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar into the Cloud Run service for secure Unix socket connections to Cloud SQL. Disable only if connecting via TCP with a direct IP. |
| `service_annotations` | `{}` | Yes | Custom Kubernetes-style annotations applied to the Cloud Run service resource. (e.g., &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. (e.g., &#123; category = "ai", tier = "gateway" }) |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid GHCR rate limits. |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. All entries must sum to 100. Leave empty to send all traffic to the latest revision. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for HTTP/1.1 or 'h2c' for HTTP/2 cleartext. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path where the Cloud SQL Auth Proxy Unix socket is mounted. Only used when enable_cloudsql_volume is true. (e.g., '/cloudsql') |

**Why `min_instance_count` is 1.** LiteLLM runs its periodic work on a scheduler inside the
process. The 2026-09-12 test recorded eight scheduled jobs at start-up, including
`reset_budget_job`, and found that budget windows for keys, users and teams are reset **only** by
that job — nothing resets them on the request path. At `min_instance_count = 0` Cloud Run removed
the idle instance about 15 minutes after the last request, so a key that had used up its budget
stayed blocked past the end of its window. With one instance warm, a container exists in which the reset
can run. With request-based CPU (`cpu_always_allocated = false`, the default) the scheduled jobs
get hardly any CPU between requests, so spend and budget figures can be late until the next call. Set
`cpu_always_allocated = true` if budgets must reset on time; the warm instance is then billed as
always-on.

#### Step 1 — Configure

```hcl
cpu_limit            = "2000m"   # 2 vCPU: more concurrent streaming calls per instance
memory_limit         = "4Gi"     # never below 2Gi: LiteLLM crashes on start under it
cpu_always_allocated = false     # default; true if budgets must reset on time
min_instance_count   = 1         # keep: budget resets need a live instance
max_instance_count   = 5
timeout_seconds      = 900       # long generations and streaming responses
service_labels       = { tier = "ai-gateway" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Expected: `cpu: 2000m` (or `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '5'`,
`cpu-throttling: 'true'` (request-based), `timeoutSeconds: 900`, plus your label and annotation.
Then confirm the instance stayed warm: wait 20 minutes without traffic, and check the log for a
shutdown line — there should be none.

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
  | grep -E "APScheduler started|Shutting down"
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
  REVISION entry without `revision`, fail the plan. Both revisions share one database, so keys
  and models are the same on each.
- Try `min_instance_count = 3` with `max_instance_count = 2` to see the plan-time validation.

#### Watch out for

- **Do not set `min_instance_count = 0`.** The service keeps answering requests, so nothing looks
  wrong — only budget resets stop (measured 2026-09-12, above).
- `memory_limit` must stay at or above 2Gi; the module's description records that 512Mi and 1Gi
  both crash LiteLLM on start.
- `container_port` must stay 4000 — the start-up script runs `litellm --port 4000`.
- Several instances share keys, models and spend through the database. Per-instance counters
  such as request-rate limits are a LiteLLM concern: upstream recommends Redis for limits that
  must hold across instances (Lab 21). Not tested on this module.

#### Revert

```hcl
cpu_limit            = "1000m"
memory_limit         = "2Gi"
cpu_always_allocated = false
min_instance_count   = 1
max_instance_count   = 3
timeout_seconds      = 600
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Reverting creates one more revision.

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach LiteLLM's `run.app` URL and require a Google
> sign-in before anyone reaches the LiteLLM admin UI.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the
Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Controls which traffic sources are permitted to reach the Cloud Run service. Use 'all' to allow public internet traffic, 'internal' for VPC-only access. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Controls which outbound traffic is routed through the VPC network. Use 'ALL_TRAFFIC' to route all egress via VPC, or 'PRIVATE_RANGES_ONLY' for RFC 1918 traffic only. |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access LiteLLM. Note: this blocks public API calls to the proxy. |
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

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/health/readiness" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/health/readiness` returns 200.

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health/readiness"`
  now returns **403**, while a browser signed in as an authorised user reaches the LiteLLM
  admin UI at `/ui`.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave LiteLLM reachable
  by nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends LiteLLM's calls to model providers through Cloud
  NAT. Check the service still serves 200. The NAT's outbound address is Google-managed and can
  change, so a provider account that allowlists source IPs needs a pinned NAT address from
  `Services_GCP`.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; LiteLLM's own JSON
  404 = wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a sign-in in front of LiteLLM; LiteLLM still requires the master key or a virtual
  key behind it.
- **IAP covers the API too.** OpenAI-compatible clients and SDKs send a bearer key, not a Google
  identity, so every API call from them gets **403** once IAP is on. IAP suits an admin-only
  deployment; for a gateway other programs call, keep IAP off and rely on LiteLLM's keys, or use
  `ingress_settings = "internal"` for callers inside the VPC.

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
| `environment_variables` | see `variables.tf` | Yes | Plain-text environment variables injected into the Cloud Run revision at runtime. Use for LiteLLM configuration such as logging level or custom settings. For sensitive values use secret_environment_variables instead. (e.g., &#123; LITELLM_LOG = "INFO", NUM_WORKERS = "1" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables into the Cloud Run revision. Map of environment variable name to Secret Manager secret name. (e.g., &#123; OPENAI_API_KEY = "my-openai-key" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created before proceeding with dependent operations. Valid range: 0–300. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Set to null to disable rotation notifications. (e.g., '2592000s' for 30 days) |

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

- Provider API keys for LiteLLM belong in the admin UI (stored encrypted in the database) or, if
  you prefer environment variables such as `OPENAI_API_KEY`, in `secret_environment_variables` —
  never as plain values. A credential-named plain variable is moved into Secret Manager anyway.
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
**Time:** 20–30 min · **Cost:** low (bucket storage) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression defining when the automated database backup job runs. Leave empty to disable scheduled backups. (e.g., '0 2 * * *' for daily at 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. Configure backup_source, backup_file, and backup_format before enabling. |
| `backup_source` | `"gcs"` | **No** | Source system from which the backup file is retrieved for import. Use 'gcs' for Cloud Storage or 'gdrive' for Google Drive. |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`: a file name in the backups bucket, or the file ID when `backup_source = "gdrive"`. |
| `backup_format` | `"sql"` | Yes | Format of the backup file to be imported. |

**`backup_uri` is not used.** The import reads the file named in `backup_file` on the form (default `backup.sql`)
from `gs://gcs-$SERVICE-backups/`; nothing stages that file for LiteLLM, so you must upload
your dump under that name first (see *Explore further*). The database is all of LiteLLM's state:
models (with provider keys encrypted by the salt key), virtual keys, teams, budgets and spend logs.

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
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Expect the new schedule, a single lifecycle rule that only clears `unfinished-backups/`
after 2 days (the 21 days are applied by the backup job: from its next run it removes
archives in `backups/` older than that and keeps the newest three), and a new dump file in
the backups bucket after the export.

#### Explore further

- Trigger the scheduled path instead of the job: `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restoring (read from the code, not run on this module).** A backup goes only into an **empty** database; on a site that has data the import stops and changes nothing. So make a second deployment with another `application_name` and `deploy_application = false`, and copy the backup file into its backups bucket. Then update that deployment with `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (the file name only) and `backup_format = "auto"`. Check the result, then set `enable_backup_import = false`.

#### Watch out for

- A dump restored into a **different** deployment brings its stored provider keys encrypted with
  the **source** deployment's salt key; they are unreadable unless the target has the same
  `LITELLM_SALT_KEY`. Keep the salt-key value with any backup you may restore elsewhere.
- Spend logs grow with traffic; a busy gateway's dumps grow with them.
- Turning `enable_backup_import` on without uploading `backup.sql` first gives an import job
  with no file to read.

#### Revert

```hcl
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
| `github_token` | `""` | Yes | GitHub Personal Access Token used to authenticate Cloud Build to the GitHub repository. Required when enable_cicd_trigger is true. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App, used as an alternative to a Personal Access Token. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced configuration for the Cloud Build trigger. Controls which branches and file paths activate the build. |
| `enable_cloud_deploy` | `false` | **No** | Switches the CI/CD pipeline to a managed Google Cloud Deploy pipeline with defined promotion stages. Requires enable_cicd_trigger to be true. |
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

> **Objective:** run your own ordered SQL scripts against the LiteLLM database as part of a deployment.

**You will:** stage two interdependent scripts in a bucket · run them through the module's job ·
prove they ran in lexicographic order with the app user's privileges. **Time:** 20–30 min ·
**Cost:** none · **Prerequisites / external setup:** a bucket for the scripts. LiteLLM has no bucket
of its own, so this lab uses the foundation's `gcs-$SERVICE-backups` bucket under a `sqlscripts/`
prefix (nothing removes them there: the backup job removes only its own old archives in `backups/`).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket against the application database after provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | Name of the GCS bucket containing the SQL scripts to execute (without gs:// prefix). Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket from which SQL scripts are executed. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Executes the custom SQL scripts as the root database user instead of the application user. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover or create an inline instance. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM created when no existing NFS server is found. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**`nfs_instance_name` and `nfs_instance_base_name`** sit in this group but have nothing to do with
SQL: they name the NFS server the foundation should use or create, and matter only when
`enable_nfs = true` (Lab 11). LiteLLM ships with NFS off, so leave both alone.

#### Step 1 — Configure

Stage two scripts where the second depends on the first, so the wrong order would fail loudly:

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-backups/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-backups"  # paste the real bucket name ($SERVICE expanded)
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

- Do not write into LiteLLM's own tables from a script: LiteLLM's Prisma migrations own that
  schema and expect it untouched. Keep lab tables separate, as here.
- Every `.sql` under the prefix runs, on every apply where the job executes — write idempotent scripts (`IF NOT EXISTS`).
- `use_root = true` runs arbitrary SQL with instance-wide privileges on a **shared** instance.

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket/path; apply. Delete the staged files: `gcloud storage rm "gs://gcs-$SERVICE-backups/sqlscripts/**"`. The `lab_order` table stays in the database.

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put LiteLLM behind a global HTTPS load balancer with a web application firewall,
> optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
LiteLLM on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked ·
see why CDN buys nothing for an API gateway.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor WAF security policy fronted by a Global HTTPS Load Balancer. When enabled, configure application_domains with your custom domain names. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted to bypass network restrictions for administrative access. (e.g., ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | List of custom domain names to associate with the Cloud Armor Load Balancer. DNS must be configured before certificates can be provisioned. Only used when enable_cloud_armor is true. |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer to cache responses at Google's edge. Only used when enable_cloud_armor is true. |
| `max_images_to_retain` | `7` | Yes | Maximum number of container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images from the Artifact Registry repository.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion. Set to 0 to disable age-based deletion. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

#### Step 1 — Configure

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = false                 # API responses are per-key and must not be cached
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

# LiteLLM through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health/readiness"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health/readiness?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health/readiness?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health/readiness"                            # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `False`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**.

#### Explore further

- **Custom domain:** create an `A` record for `llm.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["llm.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/health/readiness" | grep -i location`.
- **WAF and prompts.** The preconfigured SQLi/XSS rules inspect request content; a prompt that
  quotes code or SQL could match them. Send a realistic completion request through the load
  balancer and check it is not blocked before you move clients over. Not tested on this module.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- Point clients at the load-balancer hostname once Cloud Armor is on; the `run.app` URL is closed.
  LiteLLM's `PROXY_BASE_URL` still names the `run.app` address (the wrapper computes it), so
  anything LiteLLM builds from it — such as single-sign-on callbacks, if you configure them —
  would point at the closed URL. Override it in `environment_variables` with the new host.
- The uptime check (Lab 14) moves to the load-balancer hostname when Cloud Armor is on.
- Do not turn on CDN for a gateway: responses depend on the caller's key and are not
  cacheable. (CDN with IAP is also refused.)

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

> **Objective:** add a bucket and a GCS Fuse mount, and see why LiteLLM needs neither for
> durability.

**You will:** add a bucket · mount it into the container · confirm where LiteLLM's state really
lives.
**Time:** 20 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised in the group test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | List of GCS buckets to provision for the application. |
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the Cloud Run service as a shared persistent volume. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. (e.g., '/mnt/nfs') |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes inside the container using GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and storage encryption key, granting the GCS service account encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and grants the AR service identity the encrypter/decrypter role. |

**LiteLLM writes nothing durable to disk.** Its models, keys, teams, budgets and spend logs all
live in Cloud SQL, so a new revision or a replaced instance loses nothing. The LiteLLM
configuration creates no bucket and no mount, and NFS (`enable_nfs`) is not used. A bucket mount
is useful only if you choose to hand LiteLLM files — for example a `config.yaml` you point it at
yourself, which this module does not do.

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "config", storage_class = "STANDARD" },     # a new bucket
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry of the same name: gcs-<service>-config
  { name = "config", bucket_name = "", mount_path = "/mnt/gcs-config", readonly = true },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-config` and rolls a new revision with the read-only GCS Fuse volume. About
3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|readOnly"
# expect gcs-$SERVICE-config at /mnt/gcs-config (read-only), and /cloudsql
```

Then prove durability lives in the database: note your models and keys in the admin UI, force a
new revision, and look again.

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
curl -s "$SERVICE_URL/v1/models" -H "Authorization: Bearer $MASTER_KEY"; echo
```

The same models are listed. (The next **Update** removes the `LAB_RESTART` variable again; that is
harmless.)

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-config" --format="value(default_kms_key)"`.

#### Watch out for

- Removing an entry from `storage_buckets` deletes that bucket and its contents (`force_destroy`
  defaults to true).
- `enable_nfs = true` mounts a share LiteLLM never writes to.

#### Revert

```hcl
storage_buckets = []
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-config` and removes the mount.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** find LiteLLM's database identity, see which settings really name it, and rotate its password automatically without breaking LiteLLM.

**You will:** read the database name, user and host from the revision · confirm which variables
are inert · enable automatic password rotation and run it end to end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine to provision. LiteLLM requires PostgreSQL for usage tracking. |
| `db_name` | `"litellm_db"` | Yes | Name of the database to create within the Cloud SQL PostgreSQL instance. (e.g., 'litellm_db') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"litellm_user"` | Yes | Username of the database user created for the LiteLLM application. (e.g., 'litellm_user') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | **No** | Length in characters of the randomly generated database user password. Valid range: 16–64 characters. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. Requires secret_rotation_period to be set. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a password rotation event before restarting the Cloud Run service. (e.g., 90) |

**`db_name` and `db_user` do not name anything.** The foundation always creates the database and
user under names derived from the service name (`$SERVICE`, hyphens become underscores) and
injects those as `DB_NAME` and `DB_USER`; LiteLLM's start-up script builds `DATABASE_URL` from
them. Leave both at their defaults. The `DB_*` alias variables (`db_host_env_var_name` and the
rest) are platform-wiring variables in this module (Appendix), not on the form; LiteLLM does not
need them. `database_type` must stay PostgreSQL: the start-up script builds a `postgresql://`
URL and LiteLLM's Prisma schema is PostgreSQL-only.

#### Step 1 — Configure

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Step 2 — Apply

**Update**. Adds the rotation job, a dispatcher service, an Eventarc trigger and a dedicated
rotator service account (~4 min).

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# The database identity the revision uses
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_NAME|DB_USER|DB_PASSWORD"
```

Expect `DB_HOST = /cloudsql/<project>:<region>:<instance>`, `DB_NAME` and `DB_USER` equal to the
service name with underscores, and `DB_PASSWORD` as a secret reference.

Now rotate the password end to end:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Expect a rotation-complete line, a new `ENABLED` version and the previous one `DISABLED` (kept
for rollback). Instances read the password at start-up — the start-up script puts it into
`DATABASE_URL` once — so force a fresh instance (apply an **Update** with a harmless change such
as `environment_variables = { ROTATION_CHECK = "1" }`), then confirm the database connection:

```bash
curl -s "$SERVICE_URL/health/readiness"; echo        # still reports the database connected
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 \
  | grep -i -E "prisma|P1000|P1001|authentication"
```

Rotation also runs on its own schedule: `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Explore further

- Set `db_name = "labdb"` and apply: no `labdb` database appears
  (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`) and `DB_NAME` is
  unchanged.

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** It writes a
  new password to Secret Manager while the database still holds the old one. Recover by
  re-running the idempotent database job:
  `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`.
  Use `enable_auto_password_rotation` to change passwords.
- Rotation changes the **database** password only. The master key and salt key are separate
  secrets and are not rotated — and the salt key must never be.
- Keep `enable_cloudsql_volume = true` (Lab 4): the start-up script uses the socket form of
  `DATABASE_URL` when `DB_HOST` is a directory.

#### Revert

Set `enable_auto_password_rotation = false` and apply. The rotation job, dispatcher, trigger and
rotator account are removed; the database keeps the most recent password, which matches the
latest secret version.

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring jobs around LiteLLM without losing the
> module's essential `db-init` job.

**You will:** chain your own job after the built-in `db-init` job · add a scheduled job that
checks LiteLLM answers · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during or after deployment to initialise the application. The default job creates the LiteLLM database and user. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs triggered by Cloud Scheduler. Each entry defines the job container, schedule in cron format, resource limits, and optional NFS or GCS volume mounts. Set paused = true to disable a job without removing it. Example: [&#123; name = "daily-report", schedule = "0 6 * * *", image = "my-app:latest", command = ["python", "report.py"] }]. |

The module's only default job is `db-init`; your own jobs run next to it. LiteLLM's own periodic work —
budget resets, spend roll-ups — runs inside the service process, not as a job (Lab 4).

#### Step 1 — Configure

```hcl
initialization_jobs = [
  { # your job, chained after db-init
    name = "lab-marker", description = "Prove a chained init job runs"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab init job ran' && date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "litellm-ping", schedule = "17 * * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -fsS -o /dev/null <service-url>/health/readiness && echo litellm-ok"]   # paste $SERVICE_URL
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Step 2 — Apply

Creates `$SERVICE-lab-marker`, `$SERVICE-litellm-ping` and its scheduler trigger, and runs the
init chain in order. About 5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-litellm-ping-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-litellm-ping-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-litellm-ping\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # litellm-ok
```

Expected: each init job succeeded in chain order (`lab-marker` completes after `db-init`), the
scheduler is `ENABLED` with your cron, and the manual run logs `litellm-ok`.

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- A cron ping is **not** a substitute for `min_instance_count = 1`: an hourly request keeps an
  instance alive for only part of the hour, and budget resets need one continuously.

#### Watch out for

- Jobs you list in `initialization_jobs` run **alongside** the built-in `db-init`. A job with the same name **replaces** the built-in one, so it must do the same work.
- `script_path` is relative to the module directory, as shown.
- Init jobs bypass LiteLLM's container entrypoint; they are plain containers with your command.
- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

The module's default `db-init` comes back; your jobs and the trigger are deleted.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** understand how LiteLLM's probes are set up, get an uptime check that pages you,
> and add your own metric alert.

**You will:** read the live probes · see which probe variables are live · create an uptime check
· add a request-volume alert.
**Time:** 20 min · **Cost:** small (uptime check) · **Prerequisites:** `support_users` (Lab 2) if
you want notifications. The baseline already keeps one instance warm, which an uptime check needs.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. Uses /health/readiness which validates DB connectivity and confirms Prisma migrations have completed before the service is marked ready. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. If the probe fails failure_threshold consecutive times, Cloud Run restarts the container. |
| `startup_probe_config` | see `variables.tf` | Yes | Alternative startup probe configuration using the structured object format. Takes precedence over startup_probe when both are set. |
| `health_check_config` | see `variables.tf` | Yes | Alternative liveness probe configuration using the structured object format. Takes precedence over liveness_probe when both are set. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check that periodically sends HTTP requests to the LiteLLM application. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

**Which probe settings are live.** `startup_probe` and `liveness_probe` reach the service through
the LiteLLM configuration. `startup_probe_config` and `health_check_config` are forwarded to the
foundation but **not used**: the foundation takes its probes from the LiteLLM configuration, so
their descriptions' "takes precedence" is not true here. The defaults are deliberate. The startup
probe calls `/health/readiness` (60 s initial delay, up to 6 failures 10 s apart), which answers
200 only once the database is connected. The liveness probe calls `/health/liveliness` every 30 s,
which does not touch the database — so a database outage does not make Cloud Run restart a
healthy process in a loop it cannot fix. The 2026-09-12 test reviewed exactly this choice and kept
it.

#### Step 1 — Configure

```hcl
uptime_check_config = { enabled = true, path = "/health/liveliness", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "litellm-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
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
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: a `startupProbe` with `httpGet` on `/health/readiness` and a `livenessProbe` with
`httpGet` on `/health/liveliness`; an uptime check `$SERVICE-uptime-check` on
`/health/liveliness` against the service host (or the load-balancer hostname if Lab 10 is
applied); a policy `$SERVICE-litellm-request-volume`. In the Console, **Monitoring → Uptime
checks** shows the check passing from several regions within a few minutes.

#### Explore further

- Point the uptime check at `/health/readiness` instead to be paged when the database is
  unreachable too; that is a reasonable choice for an uptime check, unlike for a liveness probe.
- Edit `startup_probe_config` and watch nothing change on the revision — confirming which fields
  are live.

#### Watch out for

- Do not use `/health` for a probe or uptime check: it requires a key and answers 401.
- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert — model
  latency is long-tailed, so a mean hides the slow calls.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/health/liveliness" }
alert_policies      = []
```

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** see exactly what the module tells LiteLLM about Redis, and how setting a password changes it.

**You will:** read the injected Redis variables · change the port · set `redis_auth` and observe what is added and what is removed.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Enables Redis as a caching backend for LiteLLM by injecting REDIS_HOST and REDIS_PORT environment variables. Reduces latency for repeated LLM requests with identical inputs. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server. Only used when enable_redis is true. (e.g., '10.0.0.5', 'redis.example.internal') |
| `redis_port` | `"6379"` | Yes | TCP port of the Redis server. Only used when enable_redis is true. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**What LiteLLM does with it.** The LiteLLM configuration passes `REDIS_HOST`, `REDIS_PORT` and
`REDIS_PASSWORD` (a secret reference once `redis_auth` is set) — the names LiteLLM reads. This
module ships no LiteLLM config file that turns on a Redis cache or Redis-backed rate limiting, so
whether LiteLLM uses the injected variables without one has not been tested here; the variable's
"reduces latency" description is a claim about LiteLLM, not something this module sets up.
LiteLLM also deploys with `enable_nfs = false`, and the foundation looks up the shared NFS VM that
co-hosts Redis only when NFS is on — so with no `redis_host`, set `enable_nfs = true` as well, or
`REDIS_HOST` comes out empty.

#### Step 1 — Configure

```hcl
enable_redis = true
enable_nfs   = true                       # lets the foundation find the NFS VM that hosts Redis
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Step 2 — Apply

**Update**. Creates the Redis auth secret and a new revision (~2 min).

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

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

- With `redis_auth` set, LiteLLM receives the password as `REDIS_PASSWORD` (from the LiteLLM
  configuration) as well as the foundation's `REDIS_AUTH`.
- An app that reads only `REDIS_URL` loses its Redis configuration the moment you set `redis_auth`; such an app must build the URL itself from `REDIS_HOST`, `REDIS_PORT` and `REDIS_AUTH`.
- `redis_port` and `redis_auth` describe the server; they do not change it. Setting them wrong yields an app that cannot connect while the deploy succeeds.
- Set `enable_redis = false` for apps that do not use Redis.

#### Revert

```hcl
enable_redis = false
enable_nfs   = false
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
| `enable_vpc_sc` | `false` | Yes | Enables VPC Service Controls perimeter enforcement for this deployment. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. Set to false to actively enforce the perimeter. |
| `organization_id` | `""` | Yes | GCP Organization ID for the VPC-SC Access Context Manager policy. |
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

3. **Update the application version** by changing the version input via **Update** on the deployment details page; a new image builds and a new revision rolls out. See Lab 3.

4. **Manage secrets, storage, and jobs:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE OR name~litellm" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Re-run a database job** when credentials and database drift apart (for example after a password-length change): `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Init jobs with `execute_on_apply = true` also re-run on every **Update**.

6. **Take a backup before risky changes**: `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Open a database session** for inspection or maintenance. The shared instance is usually private-IP only, so use **Cloud SQL Studio** in the console (database and user `$SERVICE` with hyphens as underscores, password from `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). If the instance has a public IP, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user=<db-user>` also works.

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
  If you supplied `initialization_jobs` without `db-init`, the database setup no longer runs.
- **Uptime check failing on a healthy service:** it is probing a path that does not answer 200 without a login, or `/healthz` through the front end; use a public path (Lab 14). No uptime check at all: the service scales to zero.
- **Data missing after a restart:** prove where the app writes with a write-restart-read (Lab 11) — a mount on the wrong path looks healthy and stays empty.
- **WAF probes still return 200:** Cloud Armor rules take 5–10 minutes to take effect after the apply (Lab 10).
- **Plan fails on IAP, the fence, or a feature combination:** read the message — these guards fire before anything is changed (Labs 5, 2, 10).
- **Image build failed:** review Cloud Build history for the failed build's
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

### LiteLLM-specific notes for Tasks 3–6

- **Upgrading LiteLLM.** Set `application_version` to a newer release tag (Lab 3). On the default
  `main-stable`, any rebuild can also bring a newer release. LiteLLM migrates its schema on start,
  and this cannot be undone without a backup, so take a backup (Lab 7) first.
- **Keep one instance warm.** `min_instance_count = 0` silently stops budget resets (Lab 4).
- **The two LiteLLM secrets.** The master key is the admin credential and UI password; the salt
  key encrypts stored provider keys and must never change (Task 2, step 6).
- **Revision never becomes ready.** Read the revision log. An out-of-memory exit means
  `memory_limit` is under 2 GiB. A Prisma `P1000`/`P1001` error means the database credentials or
  connection are wrong (Lab 12); the startup probe on `/health/readiness` waits for exactly that.
- **Model calls fail but the service is healthy.** The gateway is up; check the provider key
  stored on the model in the admin UI, and that outbound egress reaches the provider (Lab 5).
- **Tear-down.** Deleting the deployment drops the LiteLLM database — every model, key, team,
  budget and spend record. Take an export first (Lab 7) and keep it with the matching
  `LITELLM_SALT_KEY` value if you may restore it elsewhere.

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
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for the Binary Authorization policy. Not referenced — setting this variable has no effect on deployment in this application module. |
| `max_revisions_to_retain` | `7` | Yes | Maximum number of Cloud Run revisions to keep after each deployment. Set to 0 to disable pruning. Not referenced — setting this variable has no effect on deployment in this application module. |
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
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run LiteLLM as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size CPU/memory, keep the warm instance that budget resets depend on, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of LiteLLM, and see what that does to API clients |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | Reschedule the database backup, take one on demand, and see which file a restore actually reads |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against the app database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front LiteLLM with a global HTTPS load balancer and a WAF on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | Add a bucket and a GCS Fuse mount, and see why LiteLLM needs neither for durability |
| Lab 12 — Database Backend | Find LiteLLM's database identity, see which settings are inert, and run an automatic password rotation end to end |
| Lab 13 — Jobs & Scheduled Tasks | Add your own chained initialization job and a scheduled job that checks LiteLLM answers |
| Lab 14 — Observability & Health | Read LiteLLM's probes, create an uptime check and a custom alert policy |
| Lab 21 — Redis Cache | See exactly which Redis variables the module injects, and how setting `redis_auth` changes them |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
