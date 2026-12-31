---
title: "Unleash on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Unleash on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Unleash on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Unleash_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 40–50 minutes, most of it waiting for the first
deploy; each feature lab 10–40 minutes; every lab end to end about 7–8 hours.

Unleash is an open-source feature-flag and toggle-management platform for progressive delivery,
A/B testing and gradual rollouts, with an admin UI and a REST API backed by PostgreSQL. The
**Unleash on Cloud Run** module deploys it as a Cloud Run v2 service (gen2) listening on port
**4242**, backed by Cloud SQL for PostgreSQL 15. It is a thin wrapper: the Unleash-specific pieces
come from the shared Unleash application configuration — a custom image built with Cloud Build
(`FROM unleashorg/unleash-server:<application_version>`, default `7.6.5`) whose entrypoint
assembles Unleash's `DATABASE_URL` from the platform's `DB_*` variables at container start and
then runs the Unleash server; a `db-init` job (`postgres:15-alpine`) that creates the database
role and database; and one generated secret, the bootstrap admin API token, injected as
`INIT_ADMIN_API_TOKENS`. Everything else — networking, secrets, jobs, backups, security and
monitoring — comes from the App_CloudRun foundation. Unleash keeps all of its state (flags,
strategies, users, tokens) in PostgreSQL and applies its own schema migrations on start-up; the
module creates no application bucket and no NFS mount for it, and Redis is off.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not Unleash's
feature-flag features. It is many labs in one: everyone deploys and verifies a baseline, then you
pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  the first sign-in and one feature flag evaluated through the API. Everyone does this.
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
| Task 1 | 1 | Deploy Unleash with defaults, sign in, evaluate a flag through the API, and find every resource it created | 30–40 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Unleash as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, remove cold starts, see what the custom image adds over the prebuilt one, and split traffic between revisions | 30–40 min | Yes (warm instance) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL and put Google sign-in in front of the Unleash UI — and see why that breaks SDK clients | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reschedule the database backup, take one on demand, and see how a restore works | 20–30 min | Low | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Stage ordered SQL scripts in a bucket and have the module run them against the app database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Unleash with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Add a bucket and a GCS Fuse mount, prove a file survives a new revision, and see why Unleash itself needs neither | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Find the app's database and credentials, add env-var aliases for them, and run an automatic password rotation end to end | 30–40 min | Low | None |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Add a scheduled Cloud Run Job, a sibling Cloud Run service and an in-revision sidecar, and prove the sibling is reachable only through the VPC | 30–40 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Tune Unleash's `/health` probes, create an uptime check and a custom alert policy | 20 min | Small | None |
| [Lab 15](#lab-15--access--networking-group-15) | 15 | Restrict ingress, route all egress through the VPC, and tell the three Cloud Run 404s apart | 20–30 min | No | None |
| [Lab 16](#lab-16--redis-cache-group-16) | 16 | See exactly which Redis variables the module injects, and how setting `redis_auth` changes them | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |
| [Lab 99](#lab-99--module-settings-group-99) | 99 | Grant the account Unleash runs as one extra project role, and see why removing it does not revoke it | 10 min | No | None |

## Objectives

By the end of this lab you will be able to:

- Deploy Unleash from the RAD platform, sign in, evaluate a feature flag through the API, and
  locate every resource it provisions.
- Explain how the module turns the platform's `DB_*` variables and the Cloud SQL socket into
  Unleash's `DATABASE_URL`, and why that needs the custom image.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Recognise the settings this module shows but does not use.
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
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
export PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format="value(projectNumber)")
```

Task 1 adds `SERVICE`, `SERVICE_URL`, `DB_SECRET`, `ADMIN_SECRET` and `SQL_INSTANCE`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

The baseline is the module's defaults. Group 1 (`project_id`, `tenant_id`, `region`) is the only
group you must set, so it is covered here rather than in its own lab.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Unleash (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   Unleash image in Cloud Build, creates the database password and the admin-token secret, runs
   the foundation's `db-create` job and Unleash's `db-init` job (both create the role and the
   database idempotently), and starts the service. On first start Unleash applies its schema
   migrations before it answers `/health`, which the startup probe allows for (up to 30 checks
   10 s apart after a 30 s delay). First deploys take roughly **20–35 minutes** (Cloud SQL and
   the image build dominate; both are skipped when `Services_GCP` already provides the database
   and the image is cached).

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~unleash" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~unleash-admin-token" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"; echo "Admin token secret: $ADMIN_SECRET"
   ```

The baseline with defaults: 1 vCPU / 512 MiB, scale to zero (`min_instance_count = 0`), up to
three instances, request-based CPU billing (`cpu_always_allocated = false`), an HTTP startup
probe and an HTTP liveness probe on `/health`, the Cloud SQL socket mounted at `/cloudsql`, no
NFS (`enable_nfs = false`), no Redis (`enable_redis = false`), no application bucket
(`storage_buckets = []`) — only the foundation's backups bucket — and a nightly database
export. There is no uptime check by default (`uptime_check_config.enabled = false`).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** `/health` is public and unauthenticated, and is the path of both probes:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"   # expect 200
   curl -s "$SERVICE_URL/health"; echo                                # Unleash's health JSON
   ```

   *That the default deploy served traffic was recorded in the 2026-08-18 baseline; the exact body was not recorded.*

2. **Check what Unleash was told** (names and non-secret values only):

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DB_HOST','DB_IP','DB_PORT','DB_NAME','DB_USER','DB_PASSWORD','INIT_ADMIN_API_TOKENS','DATABASE_URL')})"
   ```

   Expected: `DB_HOST` is the Cloud SQL socket directory `/cloudsql/<project>:<region>:<instance>`;
   `DB_NAME` and `DB_USER` are the names the foundation derived from the service name (not
   `unleash`); `DB_PASSWORD` and `INIT_ADMIN_API_TOKENS` are secret references. `DATABASE_URL`
   is **not** in the revision — the entrypoint builds it at start-up. Because `DB_HOST` starts
   with `/`, it uses the socket form `postgres://<user>:<password>@/<db>?host=<socket-dir>` with
   SSL off; the start-up log prints `DB host : /cloudsql/…`:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
     | grep -E "Starting Unleash|DB host|DB name|Found Unleash entry point"
   ```

3. **Sign in.** Open `$SERVICE_URL` in a browser. Sign in as **`admin`** with the password
   the deployment generated: `gcloud secrets versions access latest --secret=<admin_password_secret>`
   (the secret's name is in the deployment's outputs).

4. **Evaluate a flag through the API.** The module seeds an all-access admin API token
   (`*:*.<48 random characters>`) into Secret Manager and hands it to Unleash as
   `INIT_ADMIN_API_TOKENS`:

   ```bash
   ADMIN_TOKEN=$(gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT")
   # create a flag in the default project and enable it in "development"
   curl -s -X POST "$SERVICE_URL/api/admin/projects/default/features" \
     -H "Authorization: $ADMIN_TOKEN" -H "Content-Type: application/json" \
     -d '{"name":"welcome-banner","type":"release"}'
   curl -s -X POST "$SERVICE_URL/api/admin/projects/default/features/welcome-banner/environments/development/on" \
     -H "Authorization: $ADMIN_TOKEN"
   # a client token, the credential an SDK uses (never ship the admin token to clients)
   curl -s -X POST "$SERVICE_URL/api/admin/api-tokens" \
     -H "Authorization: $ADMIN_TOKEN" -H "Content-Type: application/json" \
     -d '{"tokenName":"lab-client","type":"client","environment":"development","projects":["default"]}'
   export CLIENT_TOKEN="<secret-from-response>"
   curl -s "$SERVICE_URL/api/client/features" -H "Authorization: $CLIENT_TOKEN" \
     | python3 -c "import sys,json; [print(f['name'], f['enabled']) for f in json.load(sys.stdin)['features']]"
   ```

   Expected: `welcome-banner True`. A `401` on the first call means the bootstrap token was not
   seeded — read the start-up log. *Code only: this flow comes from the module's earlier lab and
   Unleash's API; it was not run in the baseline.* The flag is a row in PostgreSQL, so it
   survives scale-to-zero and every new revision — confirm that after any lab that rolls a
   revision by listing `$SERVICE_URL/api/admin/projects/default/features` again.

5. **See what else the baseline created:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE OR name~unleash-admin-token" --format="value(name)"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

   Expect the DB-password secret and `secret-<tenant><hash>-unleash-admin-token`, the jobs
   `$SERVICE-db-create`, `$SERVICE-db-init` and `$SERVICE-db-export`, and the bucket
   `gcs-$SERVICE-backups`.

   **Treat the admin token as a bootstrap credential.** Unleash reads `INIT_ADMIN_API_TOKENS` at
   boot to seed a token; what a changed secret value does to the token already stored in the
   database was not tested. Give integrations their own client tokens (as above) rather than the
   admin token.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Unleash as its own least-privilege service account inside a shared project.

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
resource_labels              = { environment = "lab", team = "platform" } # lowercase keys/values
dedicated_service_account_id = "unleash-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: unleash-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~unleash-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"   # the only bucket Unleash has

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Unleash still works under the new identity (its secrets and the database are reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"   # expect 200
```

The dedicated account must be able to read both of Unleash's secrets — the DB password and the
admin token — or the revision cannot start. *Verified on `Odoo_CloudRun`, Group 2 (runs as the dedicated account; the fence refused without the org-level role); not re-run on Unleash.*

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
  it in a quiet period. Clearing it moves Unleash back to the shared account.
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
| `application_name` | `"unleash"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and Secret Manager secrets. (e.g., 'unleash', 'unleash-analytics') |
| `application_display_name` | `"Unleash"` | Yes | Human-readable name for the application. Shown in the platform UI and Cloud Run console. (e.g., 'Unleash', 'Unleash Analytics') |
| `application_description` | `"Unleash Analytics on Cloud Run"` | Yes | Brief description of the application's purpose. (e.g., 'Unleash on Cloud Run') |
| `application_version` | `"7.6.5"` | Yes | Version tag for the unleashorg/unleash-server image. 'latest' is remapped to a pinned tag at build time (e.g., '7.6.5', 'latest'). |

#### Step 1 — Configure

```hcl
application_display_name = "Unleash (lab)"                       # free text, safe to change any time
application_description  = "Unleash feature flags on Cloud Run"  # the shipped default says "Unleash Analytics" — see Watch out for
application_version      = "<a newer 7.x tag>"                   # was 7.6.5 — forces a new build + revision
```

Pick a tag that exists for `unleashorg/unleash-server`, never one older than the version already
running: Unleash changes its database when it starts and cannot go back. From 8.0 Unleash has another licence (AGPL);
read it before you choose that version; the build is
`FROM unleashorg/unleash-server:<application_version>`, so a non-existent tag fails Cloud Build. The
value reaches the Dockerfile as the build argument `UNLEASH_VERSION` (not the generic
`APP_VERSION`, which the foundation injects and would overwrite).

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build (~3–5 min) and creates a new revision; the name fields update the service in place. Nothing is destroyed.

#### Step 3 — Verify

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/unleash:<your tag> (or its @sha256 digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect your tag

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"

# Unleash came back, migrated, and kept its data
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"   # 200
```

The `welcome-banner` flag from Task 2 is still listed — it lives in PostgreSQL, not in the
revision. Unleash applies any schema migrations for the new version on start-up.
*Verified on `Odoo_CloudRun`, Group 3; not re-run on Unleash.*

#### Explore further

- Set `application_version = "latest"` and re-apply: the module maps `latest` to the pinned
  `7.6.5` at build time (`UNLEASH_VERSION = … == "latest" ? "7.6.5" : …`), so `latest` does
  **not** follow upstream. Read the image digest from the revision to see what actually runs.
- Re-apply with the *same* version: no new build or revision is created — a rebuild needs a version change.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded in every resource name; a change creates a brand-new service, database and secrets — including a new admin token — and orphans or destroys the old ones.
- **Downgrading is not supported by Unleash's migrations.** Moving `application_version` backwards starts an older server against a schema a newer one migrated; keep a backup (Lab 7) before any version change.
- The shipped `application_description` default, `Unleash Analytics on Cloud Run`, is a copy from another module; Unleash is not an analytics product. It is display text only.

#### Revert

Restore `application_display_name = "Unleash"` and the default description. Leave
`application_version` at the bumped value rather than downgrading.

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Unleash, remove cold starts, understand what the custom image does that
> the prebuilt one cannot, and roll out safely with traffic splitting.

**You will:** raise CPU/memory · keep one instance warm · allow more instances · read the build
configuration behind the custom image · tag and split traffic between revisions.
**Time:** 30–40 min · **Cost:** yes — `min_instance_count = 1` keeps an instance alive around
the clock · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only without deploying the Unleash container. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Use 'custom' (default) to build a wrapper image via Cloud Build with automatic DB_* to DATABASE_URL mapping, or 'prebuilt' to deploy the official Unleash image directly (requires manual DATABASE_URL configuration). |
| `container_image` | `"ghcr.io/unleash-software/unleash"` | Yes | Full URI of the container image to deploy. Defaults to the official Unleash image from GitHub Container Registry. Override to use a custom-built image or a mirrored copy. (e.g., 'us-docker.pkg.dev/my-project/my-repo/unleash:latest') |
| `container_build_config` | see `variables.tf` | Yes | Build configuration for Cloud Build when container_image_source is 'custom'. Example: &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = "" }. |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid GitHub Container Registry rate limits in production. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. (e.g., '1000m', '2000m') |
| `memory_limit` | `"512Mi"` | Yes | Memory limit allocated to each container instance. (e.g., '512Mi', '1Gi', '2Gi') |
| `min_instance_count` | `0` | Yes | Minimum number of Cloud Run container instances. Set to 0 to enable scale-to-zero. Valid range: 0–1000. |
| `max_instance_count` | `3` | Yes | Maximum number of Cloud Run container instances allowed to run concurrently. Valid range: 1–1000. |
| `container_port` | `4242` | Yes | TCP port that the application listens on inside the container. Unleash defaults to 4242. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for standard HTTP/1.1 or 'h2c' for HTTP/2 cleartext. |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for faster startup and improved networking. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds that Cloud Run allows for a single request. Valid range: 0–3600. (e.g., 300) |
| `cpu_always_allocated` | `false` | Yes | When true (default) the Cloud Run container is allocated CPU at all times, not only during request processing. Set to false for low-traffic workloads where CPU throttling between requests is acceptable. |
| `enable_cloudsql_volume` | `true` | Yes | Mounts the Cloud SQL instance on the Cloud Run service as a volume exposing a Unix domain socket for socket connections to Cloud SQL. The entrypoint resolves socket paths to TCP localhost automatically. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. (e.g., '/cloudsql') |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. |

#### Step 1 — Configure

```hcl
cpu_limit           = "2000m"   # 2 vCPU
memory_limit        = "1Gi"     # headroom above the 512 MiB default
min_instance_count  = 1         # no cold start (Unleash connects to PostgreSQL and checks migrations on boot)
max_instance_count  = 5         # Unleash is stateless; any instance can serve any request
timeout_seconds     = 300
service_labels      = { tier = "feature-flags" }
service_annotations = { "lab/owner" = "<your-email>" }
```

Leave `cpu_always_allocated = false`. Unleash's work is request-driven (flag evaluation and the
admin API); a previous review of this module concluded its scheduled work is a metrics roll-up
and does not need always-allocated CPU at `min = 0`.

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Expected: `cpu: 2000m` (or `'2'`), `memory: 1Gi`, `minScale: '1'`, `maxScale: '5'`,
`cpu-throttling: 'true'` (request-based CPU), `timeoutSeconds: 300`, plus your label and
annotation. Then confirm an instance stays warm: wait 20 minutes without traffic and time a
request — it should answer without a cold start.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"
```

*Verified on `Odoo_CloudRun`, Group 4 (2 vCPU / 4 GiB, min 1 / max 2 read back); not re-run on Unleash.*

**The custom image (`container_build_config`, `container_image_source`).** Read what the build
does instead of changing it:

```bash
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=5 --format="table(id,status,createTime,images)"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"   # an Artifact Registry path, not Docker Hub
```

The wrapper always builds `Dockerfile` from the Unleash configuration's `scripts` directory
(`FROM unleashorg/unleash-server:${UNLEASH_VERSION}` plus `unleash-entrypoint.sh`). The form's
`container_build_config` is forwarded to the foundation, where its non-empty fields override the
Unleash configuration's and its `build_args` are merged in (with `APP_VERSION` added last). The
default, `{ enabled = true }`, therefore leaves the Unleash build untouched. The
entrypoint is what turns `DB_HOST`/`DB_USER`/`DB_PASSWORD`/`DB_NAME` into `DATABASE_URL`
(URL-encoding the password) and picks the socket, loopback or private-IP form from `DB_HOST`.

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
  REVISION entry without `revision`, fail the plan. Both revisions talk to the same database, so
  a canary that migrates the schema affects the stable revision too.
- Try `min_instance_count = 3` with `max_instance_count = 2` to see the plan-time validation.

#### Watch out for

- **`container_image_source = "prebuilt"` skips the entrypoint**, so nothing builds
  `DATABASE_URL` and Unleash cannot reach PostgreSQL unless you supply it yourself (the
  variable's own description says so). In addition, the prebuilt image would be the
  `container_image` default, `ghcr.io/unleash-software/unleash`, which is **not** the
  `unleashorg/unleash-server` image the custom build uses. *Code only — the prebuilt path was
  never deployed.* Keep `custom`.
- `container_port` must stay `4242`; the Dockerfile exposes it and the probes target it.
- `memory_limit` cannot go below `512Mi` on gen2, the module's default.
- `enable_cloudsql_volume = false` makes `DB_HOST` the instance's private IP; the entrypoint then
  uses `?ssl=true` with certificate verification **on** (`DATABASE_SSL_REJECT_UNAUTHORIZED=true`)
  and no CA supplied, while Cloud SQL's server certificate carries no IP SAN — expect the
  connection to fail. *Code only.* Keep the socket.
- `container_build_config` with `enabled = false`, or a `dockerfile_path`/`context_path` that
  is not the Unleash `Dockerfile`, replaces the Unleash build — the entrypoint, and with it
  `DATABASE_URL`, is gone. Use `build_args` only for extra arguments; `UNLEASH_VERSION` is driven
  by `application_version`.

#### Revert

```hcl
cpu_limit           = "1000m"
memory_limit        = "512Mi"
min_instance_count  = 0
max_instance_count  = 3
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Reverting creates one more revision and lets the service scale to zero again.

---


---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Unleash's `run.app` URL and require a Google
> sign-in before anyone sees the Unleash login page — and understand what that does to SDKs.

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
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access Unleash. |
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
*Verified on `Odoo_CloudRun`, Group 5 (ingress and egress read back; IAP guardrail refused without an OAuth brand); not re-run on Unleash.*

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"`
  now returns **403**, while a browser signed in as an authorised user reaches the Unleash login.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Unleash reachable by
  nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Unleash's outbound calls (webhooks and
  integrations you configure, e-mail) through Cloud NAT. Check the service still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; Unleash's own 404 =
  wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a sign-in in front of Unleash; Unleash still requires its own login behind it.
- **IAP also blocks every SDK and server-side client** calling `/api/client/*` or
  `/api/frontend/*` with an Unleash token, because those callers cannot complete a Google
  sign-in. Use IAP only when no application needs to reach this URL directly; restrict with
  ingress (or Cloud Armor, Lab 10) instead when they do.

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
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision at runtime. Use for non-sensitive Unleash configuration (e.g., &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. (e.g., &#123; APP_SECRET = "unleash-app-secret" }) |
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

`LAB_PASSWORD`'s value no longer appears anywhere in the service description — only a secret reference does — yet the container still sees `LAB_PASSWORD=not-a-real-secret`. `LOG_LEVEL` is one of Unleash's own settings, so the new revision logs at that level; Unleash ignores `LAB_PASSWORD` and `API_KEY`, which only demonstrate delivery. Do not set `DATABASE_URL` here: the entrypoint exports its own at start-up and overwrites it.

*Verified on `Odoo_CloudRun`, Group 6 (plain env var and Secret Manager reference on the container); not re-run on Unleash.*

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

> **Objective:** schedule backups of Unleash's PostgreSQL database, take one on demand, and know how to restore one.

**You will:** change the backup schedule and retention · run an on-demand backup and find the file · see how a restore works.
**Time:** 20–30 min · **Cost:** low (bucket storage) · **Prerequisites / external setup:** none. A restore (Step 4) needs a second deployment.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression defining when the automated database backup job runs. Leave empty to disable scheduled backups. (e.g., '0 2 * * *' for daily at 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7, 30) |
| `enable_backup_import` | `false` | **No** | Runs the job `$SERVICE-backup-import` during the apply, restoring `backup_file` into an **empty** database. It refuses a database that already has tables. |
| `backup_source` | `"gcs"` | **No** | Source system from which the backup file is retrieved. Use 'gcs' or 'gdrive'. Only used when enable_backup_import is true. |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to import. Only used when enable_backup_import is true. (e.g., 'backup.sql') |
| `backup_format` | `"sql"` | Yes | Format of the backup file to be imported. (e.g., 'sql', 'gz', 'tar', 'auto') |

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Step 2 — Apply

**Update**. Updates the Cloud Scheduler job and the backup job's retention setting (~2 min).

#### Step 3 — Verify

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"
```

Expect the new schedule, a single lifecycle rule that only clears `unfinished-backups/` after 2 days
(the 21 days are applied by the backup job: from its next run it removes archives in `backups/`
older than that and keeps the newest three), and a new `backup-<time>.tar.gz`.
To query the database directly, open **Cloud SQL → your instance → Cloud SQL Studio** and sign in
to database `$SERVICE` (hyphens become underscores) as user `$SERVICE` with the password from
`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`.

*Schedule, retention and export verified on `Odoo_CloudRun`, Group 7; not re-run on Unleash.*

#### Step 4 — A restore, if you need one

A backup made by this module holds the database. Everything Unleash knows — flags, strategies, users, API tokens — is in it, so the nightly export is the whole backup of the application. A backup can only be restored into an **empty** database; on a site that already has data the import stops and changes nothing. So restore into a new deployment, and keep the old one until you have checked the result.

1. Find the newest backup file: `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Create a second deployment with **another `application_name`**, the `application_version` of the old
   site and `deploy_application = false`. This makes the empty database and the backups bucket, but does
   not start Unleash.
3. Copy the file from bucket to bucket. `<NEW_SERVICE>` is the service name of the new
   deployment:
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Update the new deployment. The job `<NEW_SERVICE>-backup-import` restores the backup before Unleash starts:

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Sign in with an account of the **old** site, and check your flags and API tokens. The old site's
   passwords apply, the administrator's too; the password in the new site's secret does not.
6. Set `enable_backup_import = false` and update once more. The restored data stays.

*These steps are read from the code; the restore was not run on Unleash.*

#### Explore further

- Download the export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) and list what is inside (`tar tzf <file>`): `database.sql`.
- Trigger the scheduled path instead of the job: `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.

#### Watch out for

- An import never replaces the data of a running site: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Set `enable_backup_import = false` and update again.
- `backup_file` is a filename, not a URI. A wrong name fails the import job, and the apply with it.
- An import that fails with `password authentication failed` usually means the database password and secret have diverged (see Lab 12, `database_password_length`); re-run `$SERVICE-db-create`.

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
| `cicd_enable_cloud_deploy` | `false` | Yes | Controls whether the CI/CD Cloud Build trigger creates Google Cloud Deploy releases (true) or updates the Cloud Run service directly (false). |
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

Expect a trigger whose name contains your tenant and application name, and a new build (and revision) for each push to the branch. A repository you connect must contain a buildable Unleash image definition; pushing an unrelated app replaces Unleash.

*Verified on `Odoo_CloudRun`, Group 8 (Binary Authorization `default` on the service; CI/CD needs external credentials and was not run); not re-run on Unleash.*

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
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket holding your `.sql` files — this lab uses the foundation's backups bucket (`gcs-$SERVICE-backups`), which every deployment has; any bucket in the project works.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket against the application database after provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | Name of the GCS bucket containing the SQL scripts to execute. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket from which SQL scripts are synchronised and executed. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Executes the custom SQL scripts as the root database user. Only used when enable_custom_sql_scripts is true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Cloud Run volume name used for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover or create one. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. The deployment ID is appended to ensure uniqueness. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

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

```bash
gcloud run jobs executions list --job="$SERVICE-custom-sql" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-custom-sql\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "Found|\.sql|CREATE|INSERT|ERROR"
```

Expect `Found 2 SQL script(s)`, then `01-create.sql` → `CREATE TABLE` before `02-insert.sql` → `INSERT 0 1`, and no `relation does not exist`. The scripts run in Unleash's own database; keep their table names clear of Unleash's schema.

*Verified on `Odoo_CloudRun`, Group 9 (script executed); not re-run on Unleash.*

#### Explore further

- Add `03-grant.sql` with `CREATE EXTENSION IF NOT EXISTS pg_trgm;` and re-run with `use_root = false`, then `true`, to see which statements need the root user.
- Set `enable_custom_sql_scripts = true` with an empty path and read the plan-time error (an empty prefix would silently run nothing).

#### Watch out for

- Every `.sql` under the prefix runs, on every apply where the job executes — write idempotent scripts (`IF NOT EXISTS`).
- `use_root = true` runs arbitrary SQL with instance-wide privileges on a **shared** instance.
- **Never write to Unleash's own tables** from these scripts. Unleash owns its schema and migrates
  it on every version change; a hand-made row can break a later migration.
- `nfs_volume_name`, `nfs_instance_name` and `nfs_instance_base_name` sit in this group on the
  form but belong to the NFS feature (Lab 11). They are forwarded to the foundation and matter
  only when `enable_nfs = true`: the Cloud Run volume name, an existing NFS VM to use, and the base
  name for an inline NFS VM when no `Services_GCP` one is found. Unleash does not use NFS, so
  leave them at their defaults.

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket/path; apply. Delete the staged files: `gcloud storage rm "gs://gcs-$SERVICE-backups/sqlscripts/**"`. The `lab_order` table stays in the database.

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Unleash behind a global HTTPS load balancer with a web application firewall,
> optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Unleash on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
on CDN.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor WAF security policy fronted by a Global HTTPS Load Balancer. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted for administrative access. (e.g., ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | List of custom domain names to associate with the Cloud Armor Load Balancer. Only used when enable_cloud_armor is true. (e.g., ['analytics.example.com']) |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer. Only used when enable_cloud_armor is true. |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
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

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Unleash through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"                            # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**. *Verified on `Odoo_CloudRun`, Group 10 (HTTPS via nip.io, XSS/SQLi 403, CDN on, run.app 404); not re-run on Unleash.*

#### Explore further

- **Custom domain:** create an `A` record for `flags.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["flags.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/health" | grep -i location`.
- Check CDN behaviour on a static UI asset: open the UI through `https://$LB_HOST`, copy one
  asset URL from the browser's network panel, and `curl -sI` it twice looking for `age`/`cache`
  headers. Do not expect caching of `/api/*` responses — flag state must not be served stale.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- Once Cloud Armor is on, the `run.app` URL is closed: point the UI **and every SDK** at the
  load-balancer hostname. The module sets no `UNLEASH_URL`, so links Unleash itself generates
  (in e-mails, for example) are not rewritten to the new host — *code only*.
- The WAF's preconfigured rules inspect request bodies and query strings. Strategy constraints
  or flag descriptions containing SQL- or script-like text can be blocked with 403 when saved
  through the UI or Admin API; test your own content before enforcing.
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

> **Objective:** add a bucket and a GCS Fuse mount to the Unleash service, prove a file written
> there is durable, and understand why Unleash itself needs no file storage.

**You will:** add a versioned bucket · mount it with GCS Fuse · do a write-restart-read on the
mount · see where Unleash's real state lives.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised in the group test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | List of GCS buckets to provision alongside the Unleash deployment. Unleash does not require file storage; leave as default unless you need additional buckets. |
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the Cloud Run service. Requires gen2 execution environment. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. (e.g., '/mnt/nfs') |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes inside the container using GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and grants the GCS service account the Cloud KMS encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and enables at-rest encryption of container images with a customer-managed key. |

#### Step 1 — Configure

Unleash stores everything in PostgreSQL; the module's `storage_buckets` default is empty and
nothing is mounted. This lab adds storage purely to exercise the foundation:

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "exports", versioning_enabled = true },   # a new bucket gcs-<service>-exports
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry with the same name
  { name = "exports", bucket_name = "", mount_path = "/mnt/exports", readonly = false },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-exports` with versioning and rolls a new revision with the volume. About
3–5 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-exports at /mnt/exports, and /cloudsql
```

**Write-restart-read.** Cloud Run has no exec, so write through the bucket and read it back
across a new revision:

```bash
echo "lab $(date +%s)" | gcloud storage cp - "gs://gcs-$SERVICE-exports/lab.txt"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-exports/lab.txt"
```

The object survives the new revision. Unleash never reads `/mnt/exports`; its flags survive for
a different reason — they are rows in Cloud SQL. Confirm that with the Task 2 flag:
`curl -s "$SERVICE_URL/api/admin/projects/default/features" -H "Authorization: $ADMIN_TOKEN"`
still lists `welcome-banner`. (The next **Update** removes the `LAB_RESTART` variable again;
that is harmless.)

*Verified on `Odoo_CloudRun`, Group 11 (bucket and GCS volume on the revision; CMEK options not exercised); not re-run on Unleash.*

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-exports" --format="value(default_kms_key)"`.
- `enable_nfs = true` would mount the shared NFS share at `nfs_mount_path`; Unleash writes
  nothing there, so it only adds a dependency on the NFS VM.

#### Watch out for

- Removing an entry from `storage_buckets` deletes that bucket and its contents
  (`force_destroy` defaults to true). The variable is not update-safe for that reason.
- Turning `enable_nfs` on also requires the gen2 execution environment (the default) and an NFS
  server the foundation can discover.
- Nothing here backs up Unleash. The database export (Lab 7) is the backup.

#### Revert

```hcl
storage_buckets = []
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-exports` and removes the mount.

---


---

### Lab 12 — Database Backend (Group 12)

> **Objective:** find and use the application's database identity, expose it under the names an app expects, and rotate its password automatically without breaking the app.

**You will:** confirm which variables really name the database · add env-var aliases and compare them with `DB_HOST` · enable automatic password rotation and run it end to end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine to provision. Unleash requires PostgreSQL. (e.g., 'POSTGRES_15') |
| `application_database_name` | `"unleash"` | Yes | Name of the database to create within the Cloud SQL instance. (e.g., 'unleash') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"unleash"` | Yes | Username of the database user created for the Unleash application. (e.g., 'unleash') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length in characters of the randomly generated database user password. Valid range: 16–64 characters. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. Requires secret_rotation_period to be set. |
| `rotation_propagation_delay_sec` | `90` | Yes | Number of seconds to wait after a database password rotation event before restarting the Cloud Run service. (e.g., 90) |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance to use. Leave empty to auto-discover a Services_GCP-managed instance. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance created when no existing instance is found. The deployment ID is appended to ensure uniqueness. (e.g., 'app-sql') |
| `db_password_env_var_name` | `""` | Yes | Additional environment variable name to expose the database password secret alongside the standard DB_PASSWORD. Leave empty to use DB_PASSWORD only. |
| `db_host_env_var_name` | `""` | Yes | Additional environment variable name to expose the database host alongside the standard DB_HOST. Leave empty to use DB_HOST only. |
| `db_user_env_var_name` | `""` | Yes | Additional environment variable name to expose the database user alongside the standard DB_USER. Leave empty to use DB_USER only. |
| `db_name_env_var_name` | `""` | Yes | Additional environment variable name to expose the database name alongside the standard DB_NAME. Leave empty to use DB_NAME only. |
| `db_port_env_var_name` | `""` | Yes | Additional environment variable name to expose the database port alongside the standard DB_PORT. Leave empty to use DB_PORT only. |
| `service_url_env_var_name` | `""` | Yes | Additional environment variable name to expose the Cloud Run service URL alongside the standard CLOUDRUN_SERVICE_URL. Leave empty to use CLOUDRUN_SERVICE_URL only. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions after the database is provisioned. Not shown in the form: this setting has no effect; the app brings its own list of database extensions. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database after provisioning. Requires enable_postgres_extensions = true. Not shown in the form: this setting has no effect; the app brings its own list of database extensions. |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins. Not applicable to Unleash (PostgreSQL only). Not shown in the form: this setting has no effect; the app brings its own list of database plugins. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. Not applicable to Unleash (PostgreSQL only). Not shown in the form: this setting has no effect; the app brings its own list of database plugins. |

#### Step 1 — Configure

```hcl
db_host_env_var_name     = "MYAPP_DB_HOST"
db_user_env_var_name     = "MYAPP_DB_USER"
db_name_env_var_name     = "MYAPP_DB_NAME"
db_port_env_var_name     = "MYAPP_DB_PORT"
db_password_env_var_name = "MYAPP_DB_PASSWORD"
service_url_env_var_name = "UNLEASH_URL"   # Unleash's own public-URL setting (see below)
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

Unleash does not need the `MYAPP_*` aliases — its entrypoint reads the canonical `DB_*` names —
so they only demonstrate what the foundation can inject. `UNLEASH_URL` is different: it is the
setting Unleash uses for the links it generates, and the module sets nothing for it by default.
Exposing the service URL under that name gives Unleash its real address. *Code only — not run on
Unleash.*

#### Step 2 — Apply

**Update**. Adds the aliases (new revision) and the rotation job, dispatcher service, Eventarc trigger and a dedicated rotator service account (~4 min).

#### Step 3 — Verify

```bash
# Aliases next to the canonical variables
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|MYAPP_|APP_PUBLIC_URL"
```

Expect `DB_HOST = /cloudsql/<project>:<region>:<instance>` but `MYAPP_DB_HOST = <private IP>` (equal to `DB_IP`). **They disagree on purpose**: an app wired to the alias connects over TCP to the private IP and needs `sslmode=require`; one reading `DB_HOST` uses the socket. `MYAPP_DB_PASSWORD` is a secret reference.

Now rotate the password end to end:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"
```

Expect `=== Rotation complete. New=… Old=… ===`, a new `ENABLED` version with the previous one `DISABLED` (kept for rollback), and `/health` still 200. Instances read the password at start-up — Unleash's entrypoint builds `DATABASE_URL` from `DB_PASSWORD` once, when the container starts — so to prove a *fresh* instance uses the new password, force one: apply an **Update** with a harmless change (e.g. `environment_variables = { ROTATION_CHECK = "1" }`), call `/health` again and list the Task 2 flag.

*Verified on `Odoo_CloudRun`, Group 12 (real rotation plus a fresh revision, zero authentication failures); not re-run on Unleash.*

Rotation also runs on its own schedule: `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Explore further

- Set `application_database_name = "labdb"` and apply: no `labdb` database appears (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`) and `DB_NAME` is unchanged. A validation block on a variable does not prove anything consumes it.
- `database_type = "NONE"`: submit it with `enable_cloudsql_volume` still `true` and read the plan error. **Do not go further on Unleash** — it cannot run without PostgreSQL, and its entrypoint would fall back to `127.0.0.1:5432`, where nothing listens.
- **Extensions and plugins.** `enable_postgres_extensions` + `postgres_extensions` install PostgreSQL extensions into the Unleash database after provisioning (for example `["pg_stat_statements"]` for query diagnostics); Unleash needs none. `enable_mysql_plugins` / `mysql_plugins` apply only to MySQL and do nothing here. *Cloud Run Postgres extensions verified on `Wikijs_CloudRun` (2026-11-18 representative run); not re-run on Unleash.*

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** It writes a new password to Secret Manager and destroys the old version while the database still holds the old password. Recover by re-running the idempotent database job: `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Use `enable_auto_password_rotation` to change passwords.
- **Do not change `database_type` on a running deployment.** The form permits it, but it moves Unleash to a different engine (or none), and Unleash supports PostgreSQL only. On a `Services_GCP` foundation, `MYSQL` also requires the foundation to provide a MySQL instance — otherwise the plan fails.
- `application_database_name` / `application_database_user` are inert (their descriptions say so): the foundation names the database and role after the service. The Unleash configuration's `db_name`/`db_user` defaults (`unleash`) are only the entrypoint's fallback when `DB_NAME`/`DB_USER` are unset, which they never are here.
- When diagnosing a login failure, a `pg_hba.conf … no encryption` line under `password authentication failed` is psql's non-SSL retry, not a TLS fault — fix the credential.

#### Revert

Set all six `*_env_var_name` fields back to `""` (or keep `service_url_env_var_name = "UNLEASH_URL"` if you want Unleash to know its address) and `enable_auto_password_rotation = false`, then apply. The rotation job, dispatcher, trigger and rotator account are removed; the database keeps the most recent password, which matches the latest secret version.

---

### Lab 13 — Cron Jobs, Additional Services & Sidecars (Group 13)

> **Objective:** run work beside the main service — a scheduled job, a sibling Cloud Run service and an in-revision sidecar — and prove how the sibling can be reached.

**You will:** add a Cloud Scheduler–triggered job · deploy a sibling service and see its URL injected · add a sidecar container · prove the sibling is reachable from inside the VPC.
**Time:** 30–40 min · **Cost:** small (one extra service, scale-to-zero) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during deployment to initialise the application. Unleash runs Prisma migrations automatically at startup; this list is used for the db-init job that pre-creates the database and user. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs triggered by Cloud Scheduler. |
| `additional_services` | `[]` | Yes | List of additional Cloud Run services deployed alongside the main application. |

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

additional_containers = [{
  name    = "sidecar"           # runs inside the main revision
  image   = "curlimages/curl:8.11.1"
  command = ["sh", "-c"]
  args    = ["while true; do sleep 3600; done"]
}]

cron_jobs = [{
  name     = "sibling-probe"    # job $SERVICE-sibling-probe, trigger $SERVICE-sibling-probe-trigger
  schedule = "0 3 * * *"        # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  # %%{ escapes HCL's template syntax; curl receives %{http_code}
  args     = ["curl -sS -o /dev/null -w 'SIBLING_HTTP=%%{http_code}\\n' --max-time 30 <sibling-url-from-above> || echo SIBLING_UNREACHABLE"]
}]

vpc_egress_setting = "ALL_TRAFFIC"   # Group 15 — REQUIRED for the internal-only sibling to be reachable (see Watch out for)
```

#### Step 2 — Apply

**Update**. Creates the sibling service, the cron job and its scheduler trigger, and a new two-container revision of the main service (~4–6 min).

#### Step 3 — Verify

```bash
# The sibling service exists with internal-only ingress
gcloud run services describe "$SERVICE-api" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i "ingress"

# Its URL was injected into the main container
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers)" | grep -A1 API_URL

# The main revision now has two containers
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[].name)"

# Scheduler trigger and job
gcloud scheduler jobs describe "$SERVICE-sibling-probe-trigger" --project="$PROJECT" --location="$REGION" \
  --format="value(schedule,state)"                    # expect 0 3 * * *   ENABLED

# Run the job now and read its result
gcloud run jobs execute "$SERVICE-sibling-probe" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-sibling-probe\"" \
  --project="$PROJECT" --limit=5 --format="value(textPayload)"     # expect SIBLING_HTTP=200
```

From your workstation the sibling is **not** reachable — it is internal-only: `curl -s -o /dev/null -w "%{http_code}\n" "https://${SERVICE}-api-${PROJECT_NUMBER}.${REGION}.run.app/"` returns 404. Unleash ignores `API_URL` and the sidecar; they only demonstrate the mechanism.

*Verified on `App_CloudRun`, its Group 7 (sibling service, sidecar, cron job); cron and caller init jobs also on `Odoo_CloudRun`, Group 13; not re-run on Unleash.*

**`initialization_jobs` (also in this group).** Its default is `[]`, which means *use the Unleash
configuration's job list*: one job, `db-init`, running `create-db-and-user.sh` in
`postgres:15-alpine` with `DB_PASSWORD` and `ROOT_PASSWORD` from Secret Manager. It waits for the
database, creates or re-passwords the role, creates the database owned by it, and grants
privileges; it registers its Cloud SQL proxy shutdown as an `EXIT` trap before its first
`exit`. Read its last run:

```bash
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
  --project="$PROJECT" --limit=40 --format="value(textPayload)" | grep -E "Database|Role|Privileges|completed"
```

Your own `initialization_jobs` run next to this job; only a job that is itself named `db-init`
replaces it. Unleash's schema is not created by a job at all: the
server migrates it on start-up.

#### Explore further

- Set `vpc_egress_setting = "PRIVATE_RANGES_ONLY"` (the default), re-apply and re-run the job: it now prints `SIBLING_HTTP=404`. The injected URL is the sibling's public `run.app` hostname, so with private-ranges egress the call never enters the VPC and the internal-only sibling rejects it.
- Set `paused = true` on the cron job and confirm the scheduler state becomes `PAUSED` while the job remains runnable by hand.

#### Watch out for

- Init jobs run during the apply, before the service; cron jobs run on a schedule and never block the apply.
- `additional_services` inherit `cpu_always_allocated`; under always-on CPU they need at least 1000m/512Mi (the defaults).
- In HCL strings, `%{` starts a template directive — escape it as `%%{`.
- A sidecar with `mount_nfs = true` mounts the share at **its own** `nfs_mount_path` (default `/data/db`), not the main container's path.

#### Revert

```hcl
additional_services   = []
additional_containers = []
cron_jobs             = []
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
```

The sibling service, job and trigger are deleted, and the main revision returns to one container.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** tune Unleash's `/health` probes to its boot time, get an uptime check that pages
> you, and add your own metric alert.

**You will:** inspect and adjust the live probes · create an uptime check on `/health` · add a
request-volume alert · see which probe variables are live.
**Time:** 20 min · **Cost:** small (uptime check; an always-on instance is required — see
below) · **Prerequisites:** `min_instance_count >= 1` (Lab 4) for the uptime check, and
`support_users` (Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. Unleash exposes /health for health checks. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check. Example: &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe passed to Unleash_Common. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe passed to Unleash_Common. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |

**Which probe variables are live.** The Unleash configuration passes `startup_probe` and
`liveness_probe` to the foundation, and the foundation builds the revision's probes from those
two. `startup_probe_config` and `health_check_config` are forwarded too but are **not** used for
the probes — editing them changes nothing. Both pairs default to HTTP `/health`.

#### Step 1 — Configure

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "unleash-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
  per_series_aligner = "ALIGN_RATE"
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
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: the liveness probe on `/health` with `periodSeconds: 60`, the startup probe unchanged
(`/health`, `failureThreshold: 30`); an uptime check `$SERVICE-uptime-check` on `/health`
against the service host (or the load-balancer hostname if Lab 10 is applied); a policy
`$SERVICE-unleash-request-volume`. In the Console, **Monitoring → Uptime checks** shows the check
passing from several regions within a few minutes.

*Verified on `Odoo_CloudRun`, Group 14 (uptime check and alert policy created); not re-run on Unleash.*

#### Explore further

- Set `min_instance_count = 0` and re-apply: the uptime check is removed. That is deliberate — a
  check against a scale-to-zero service either reports it down while it sleeps or keeps it warm
  and silently bills it as always-on.
- Edit `startup_probe_config` (for example `failure_threshold = 5`) and watch nothing change on
  the revision — confirming that `startup_probe` is the live variable.

#### Watch out for

- Keep probes on `/health`. Unleash's admin and client APIs (`/api/admin/*`, `/api/client/*`)
  require a token, so a probe there gets 401 and the revision never becomes ready.
- Do not shorten the startup window much: on a fresh database, or after a version bump, Unleash
  runs its migrations before `/health` answers. The default allows 30 s plus 30 × 10 s.
- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself, so
  an external check would fail forever while the service is healthy.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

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


---

### Lab 15 — Access & Networking (Group 15)

> **Objective:** control who can reach the service and how it reaches out, and read Cloud Run's 404s correctly.

**You will:** restrict ingress to internal and see the internal-ingress 404 · route all egress through the VPC · pin the network by name · learn the three 404 shapes.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_name` | `""` | Yes | VPC to attach to; empty = discover the `Services_GCP` network. |

#### Step 1 — Configure

Find the network the service uses today, then pin it explicitly and restrict ingress:

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -A3 network-interfaces
```

```hcl
ingress_settings   = "internal"                  # no direct internet access
vpc_egress_setting = "ALL_TRAFFIC"               # all outbound traffic through the VPC
network_name       = "<services-gcp-network>"    # the network shown above, e.g. vpc-network-<tenant-prefix>
```

#### Step 2 — Apply

**Update**. Updates the service's ingress and creates a new revision for the egress/network change (~2 min).

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "ingress|vpc-access-egress|network-interfaces" -A2
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # expect 404
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"     # expect <title>404 Page not found</title>
```

Three different 404s present as "404 with no container logs" — the title tells them apart:

| Title | Meaning | Fix |
|---|---|---|
| `404 Not Found` (the app's page) | The path does not exist in the app | Use a real path |
| `Error 404 (Not Found)!!1` (Google's page) | Missing `run.invoker` for the caller, or a path the front end owns (`/healthz`) | Check `gcloud run services get-iam-policy`; avoid `/healthz` externally |
| `404 Page not found` | Ingress rejected the request (internal-only) | Call from inside the VPC or relax `ingress_settings` |

With ingress `internal`, every SDK and browser outside the VPC loses Unleash as well — only
callers inside the VPC (or through the load balancer of Lab 10, with
`internal-and-cloud-load-balancing`) still reach it.

*Verified on `App_CloudRun`, its Group 15; not re-run on Unleash.*

#### Explore further

- With ingress `internal`, add the Lab 13 cron job pointing at `$SERVICE_URL/health`: from inside the VPC with `ALL_TRAFFIC` egress it gets 200.
- Unleash has no request-echo endpoint, so egress changes are invisible from outside: ingress governs who reaches Unleash, egress only how Unleash reaches out (webhooks, integrations).

#### Watch out for

- `PRIVATE_RANGES_ONLY` sends calls to *public* addresses — including another service's `run.app` URL — straight to the internet, outside the VPC. Internal-only targets then reject them (Lab 13).
- `ALL_TRAFFIC` changes the app's outbound IP to the VPC's Cloud NAT address.
- Pinning `network_name` to a network that is not `Services_GCP`'s disables discovery of the shared database and NFS server, and the plan fails if the app needs them.

#### Revert

```hcl
ingress_settings   = "all"
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
network_name       = ""
```

---

### Lab 16 — Redis Cache (Group 16)

> **Objective:** see exactly what the module tells the application about Redis, and how setting a password changes it.

**You will:** read the injected Redis variables · change the port · set `redis_auth` and observe what is added and what is removed.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Enables Redis configuration for the application by injecting REDIS_HOST and REDIS_PORT environment variables into the Cloud Run service. Unleash does not require Redis; leave as false unless integrating an external Redis instance. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server injected as the REDIS_HOST environment variable. Only used when enable_redis is true. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | Injected as `REDIS_PORT`. |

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
Unleash itself has no Redis integration: these variables reach the container and nothing reads
them, so the service keeps serving exactly as before. Note that `enable_redis = true` with an
empty `redis_host` relies on the NFS VM, which co-hosts Redis.

*Verified on `Odoo_CloudRun`, Group 21 (Redis on that module's form; `REDIS_HOST` injected); not re-run on Unleash.*

#### Explore further

- Set `enable_redis = true`, `redis_host = ""` and `enable_nfs = false` in a project with no discoverable NFS server: the plan fails, because there is no host to fall back to.

#### Watch out for

- An app that reads only `REDIS_URL` loses its Redis configuration the moment you set `redis_auth`; such an app must build the URL itself from `REDIS_HOST`, `REDIS_PORT` and `REDIS_AUTH`.
- `redis_port` and `redis_auth` describe the server; they do not change it. Setting them wrong yields an app that cannot connect while the deploy succeeds.
- Leave `enable_redis = false` for Unleash, which does not use Redis; turning it on only adds variables and a dependency on the NFS VM.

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

```bash
# Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

Compare with the deployment's outputs on the RAD deployment page: `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. *Verified on `Odoo_CloudRun`, Group 22 (applied with the service still serving 200); not re-run on Unleash.* A perimeter actually created around Unleash is *code only*. When VPC-SC was skipped, `vpc_sc_enabled = false` and `vpc_sc_perimeter_name` is empty **even though you set `enable_vpc_sc = true`** — the module reports what happened, not what was requested. Trust the output and the perimeter list, not the input.

If a dry-run perimeter exists, read its would-be denials:

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Explore further

- Read a secret (`gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"`) and find the DATA_READ entry for it in Logs Explorer — it only exists with audit logging on. Every read of Unleash's admin token is then attributable.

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

### Lab 99 — Module settings (Group 99)

> **Objective:** grant the account Unleash runs as one extra project role, and see why removing it later does not revoke it.

**You will:** add a role · read it back on the project IAM policy · remove it from the list and remove the binding by hand.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `additional_cloudrun_sa_roles` | `[]` | **No** | Extra IAM roles to grant the Cloud Run service account in addition to the standard set. |

Unleash needs no extra role: it talks only to its database and to Secret Manager, which the
foundation already grants. This lab shows the mechanism for a module that does.

#### Step 1 — Configure

```hcl
additional_cloudrun_sa_roles = ["roles/cloudtrace.agent"]   # a harmless, read-mostly example
```

Owner, Editor, `roles/iam.*`, `roles/resourcemanager.*`, `roles/orgpolicy.*`,
`roles/accesscontextmanager.*` and `roles/billing.*` are refused at plan time, as is anything not
shaped `roles/<name>`.

#### Step 2 — Apply

**Update**. A one-shot `gcloud projects add-iam-policy-binding` runs for the account Unleash runs
as — the tenant-shared `cloudrun-sa-…` account, or the dedicated one from Lab 2. No new revision.
About 1–2 minutes.

#### Step 3 — Verify

```bash
SA=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)")
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members:serviceAccount:$SA" --format="value(bindings.role)" | grep cloudtrace
# expect roles/cloudtrace.agent
```

*Code only* — no group test exercised this variable; the behaviour above is read from
`App_CloudRun/prerequisites.tf` (`inline_cloudrun_sa_additional_roles`).

#### Explore further

- Compare the role list of the shared account with that of a dedicated account (Lab 2): on the
  shared account, the extra role is visible to every app of the tenant.

#### Watch out for

- **Grants are create-only.** Removing a role from the list does not revoke it — the module never
  runs `remove-iam-policy-binding`, so that a teardown cannot strip a role another app relies on.
- On the **shared** account the role applies to every Cloud Run app in the tenant.

#### Revert

```hcl
additional_cloudrun_sa_roles = []
```

Then remove the binding yourself:
`gcloud projects remove-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA" --role="roles/cloudtrace.agent" --condition=None`.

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

6. **Take a backup before risky changes** — above all before an `application_version` change, since Unleash migrates its schema forward on start-up: `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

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
   / memory utilisation. The module creates CPU and memory alert policies when monitoring is configured (`support_users`, `alert_policies` or an uptime check). An **uptime check** exists only if you enabled it **and** the service keeps at least one instance warm (Lab 14) — none exists by default; confirm it is green under Monitoring → Uptime checks, and review Alerting → Policies.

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
- **404 with no container logs:** read the page title (Lab 15) — the app's 404, Google's 404 (missing `run.invoker` or a front-end-owned path like `/healthz`), or the ingress 404 (`404 Page not found`). Check `gcloud run services get-iam-policy "$SERVICE" …` for `allUsers` before suspecting the app.
- **200 but the app is broken:** `/health` is the readiness signal; to prove the database path end to end, list flags with the admin token (`$SERVICE_URL/api/admin/projects/default/features`). A `401` there with a healthy `/health` means the bootstrap token was not seeded.
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the
  DB password secret exists and is accessible to the service account, and the init job completed. `password authentication failed` after an apply that touched `database_password_length` means the secret and the database diverged — re-run `$SERVICE-db-create`. A following `pg_hba.conf … no encryption` line is psql's non-SSL retry, not a TLS problem.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  If you supplied `initialization_jobs` without `db-init`, the database setup no longer runs.
- **Sibling service unreachable (`404` from inside):** `additional_services` are internal-only and their injected URL is public — set `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 13).
- **App lost its Redis URL:** setting `redis_auth` withdraws `REDIS_URL` (Lab 16). Unleash does not use Redis, so this cannot break it.
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use `/health` (Lab 14). No uptime check at all: the service scales to zero, or it was never enabled.
- **Data missing after a restart:** Unleash keeps everything in PostgreSQL; if flags vanished, the service is pointing at a different database (check `DB_NAME` on the revision) rather than at lost files (Lab 11).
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
| Lab 99 | An extra role granted to the **shared** `cloudrun-sa-…` account | `gcloud projects remove-iam-policy-binding` (shown in Lab 99) |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 22 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### Unleash-specific notes for Tasks 3–6

- **Day-2 — first sign-in.** Sign in as `admin` with the generated password (Task 2) and create
  named users before anything else.
- **Day-2 — tokens.** Give each application its own client or frontend token from the UI or
  `/api/admin/api-tokens`. The bootstrap admin token in `secret-…-unleash-admin-token` has
  all-project, all-environment admin rights.
- **Day-2 — public URL.** The module sets no `UNLEASH_URL`; set `service_url_env_var_name =
  "UNLEASH_URL"` (Lab 12) if links Unleash generates should carry the real address.
- **Troubleshoot — revision never becomes ready.** Read the start-up lines `Starting Unleash on
  :4242`, `DB host : …` and `Found Unleash entry point: …`. `DB host : /cloudsql/…` is the
  expected socket path. An `ECONNREFUSED 127.0.0.1:5432` means `DB_HOST` was empty, so the
  entrypoint fell back to loopback — check that the Cloud SQL volume is still mounted
  (`enable_cloudsql_volume = true`).
- **Troubleshoot — `db-init` failed.** Its log prints `DB_HOST`, `DB_USER` and `DB_NAME` first,
  then `Waiting for database... (n/60)`. Sixty failed attempts means the job could not reach the
  instance; `ERROR: ROOT_PASSWORD is not set` means the root-password secret was not injected.
- **Tear down.** Deleting the deployment drops Unleash's database with everything in it — flags,
  strategies, users, tokens. Export first (Lab 7) if you might need them.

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
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Unleash as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size CPU/memory, remove cold starts, see what the custom image adds over the prebuilt one, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of the Unleash UI — and see why that breaks SDK clients |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | Reschedule the database backup, take one on demand, and see how a restore works |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against the app database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Unleash with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | Add a bucket and a GCS Fuse mount, prove a file survives a new revision, and see why Unleash itself needs neither |
| Lab 12 — Database Backend | Find the app's database and credentials, add env-var aliases for them, and run an automatic password rotation end to end |
| Lab 13 — Cron Jobs, Additional Services & Sidecars | Add a scheduled Cloud Run Job, a sibling Cloud Run service and an in-revision sidecar, and prove the sibling is reachable only through the VPC |
| Lab 14 — Observability & Health | Tune Unleash's `/health` probes, create an uptime check and a custom alert policy |
| Lab 15 — Access & Networking | Restrict ingress, route all egress through the VPC, and tell the three Cloud Run 404s apart |
| Lab 16 — Redis Cache | See exactly which Redis variables the module injects, and how setting `redis_auth` changes them |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
| Lab 99 — Module settings | Grant the account Unleash runs as one extra project role, and see why removing it does not revoke it |
