---
title: "Twenty on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Twenty on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Twenty on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Twenty_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the image
build, the first deploy and Twenty's database migration; each feature lab 10–45 minutes; every
lab end to end about 7–8 hours.

Twenty is an open-source CRM (a self-hosted alternative to Salesforce and HubSpot) built on
NestJS and React, with PostgreSQL as its system of record. The **Twenty on Cloud Run** module
deploys it as a Cloud Run v2 service (gen2) listening on port 3000, backed by Cloud SQL for
PostgreSQL 15. It is a thin wrapper: the Twenty-specific pieces come from the shared Twenty
application configuration —

- a custom image built from `twentycrm/twenty:<application_version>` (default `latest`) that adds
  one wrapper entrypoint. At every start it assembles `PG_DATABASE_URL` from the platform's
  `DB_*` variables (over TCP to the Cloud SQL private IP with `sslmode=require`, because Twenty's
  URL validator rejects a Unix-socket URL), sets `SERVER_URL` and `FRONTEND_URL` from the
  platform-injected `CLOUDRUN_SERVICE_URL`, builds `REDIS_URL` from `REDIS_HOST`/`REDIS_PORT` if
  it is not already set, and then hands over to the image's own entrypoint;
- four ordered initialization jobs: `db-init` (creates the role and database and installs
  `uuid-ossp`, plus PostGIS if available), `twenty-migrate` (runs Twenty's own entrypoint with
  migrations switched on, `max_retries = 3`), `twenty-verify` (fails the deploy if Twenty's
  `core` schema has no tables), and `create-admin` (creates the first administrator);
- two generated secrets: the app secret, mapped into the container as both `ENCRYPTION_KEY` and
  `APP_SECRET`, and the first password of `admin@example.com`;
- fixed environment: `DISABLE_DB_MIGRATIONS=true` and `DISABLE_CRON_JOBS_REGISTRATION=true` (the
  server never migrates on boot — the `twenty-migrate` job does it), `STORAGE_TYPE=local`, and
  `MESSAGE_QUEUE_TYPE=bull-mq` while `enable_redis = true` (the default).

Everything else — networking, secrets, jobs, backups, security and monitoring — comes from the
App_CloudRun foundation. Twenty keeps its records in PostgreSQL. Uploaded files (attachments,
avatars) go to the bucket `gcs-<service>-storage`, which is mounted into the container by
default (Lab 11), and
Redis is the shared NFS server's Redis.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not Twenty's
CRM features. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  creating the first workspace and user. Everyone does this.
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
| Task 1 | 1 | Deploy Twenty with defaults, sign in as the administrator, and find every resource it created | 35–50 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Twenty as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory within Twenty's 2 GiB floor, remove cold starts, and split traffic between revisions | 30–40 min | Yes (always-on instance) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL and put Google sign-in in front of Twenty | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reschedule the database backup, take one on demand, and see how a restore works | 20–30 min | Low | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Stage ordered SQL scripts in a bucket and have the module run them against the app database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Twenty with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | See the bucket and GCS Fuse mount that hold Twenty's uploads, add a bucket and a second mount, prove an uploaded file survives a restart, and see what `enable_gcs_storage` changes | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Find the app's database and credentials, add env-var aliases for them, and run an automatic password rotation end to end | 30–40 min | Low | None |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Add a scheduled Cloud Run Job, a sibling Cloud Run service and an in-revision sidecar, and prove the sibling is reachable only through the VPC | 30–40 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read Twenty's `/healthz` probes, create an uptime check on a path Cloud Run actually delivers, and add a custom alert policy | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | See exactly which Redis variables the module injects, and how setting `redis_auth` changes them | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Twenty from the RAD platform, sign in as its administrator, and locate every
  resource it provisions.
- Explain how Twenty's schema is created by ordered initialization jobs rather than on boot, and
  check that the guard job passed.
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Twenty (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   Twenty image in Cloud Build, creates the database password and the two Twenty secrets, and runs
   the four initialization jobs in order — `db-init`, `twenty-migrate`, `twenty-verify`, then
   `create-admin` — each one waiting for the previous to succeed. A failed job stops the apply
   with an error. Only then is the service created; because migrations already ran, the server
   does not migrate on boot. First deploys take roughly **25–40 minutes** (Cloud SQL, the image
   build and `twenty-migrate` dominate; the first two are skipped when `Services_GCP` already
   provides the database and the image is cached).

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~twenty" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

The baseline with defaults: 1 vCPU / 2 GiB (Twenty's floor for its migrations), scale to zero
(`min_instance_count = 0`) up to 3 instances, request-based CPU billing
(`cpu_always_allocated = false`; the background worker shares the container, so its jobs run
only while somebody uses the site), an HTTP startup probe on `/healthz` with a 12-minute window
(120 s initial delay plus 40 × 15 s) and an HTTP liveness probe on `/healthz`, the Cloud SQL
socket mounted at `/cloudsql` (Twenty itself connects over TCP to the private IP, see Task 2),
Redis on the shared NFS server (`enable_redis = true`; `enable_nfs = false` because the module
mounts no share), the application bucket `gcs-$SERVICE-storage` mounted at
`/app/packages/twenty-server/.local-storage` for uploaded files
(`enable_gcs_storage = false`, `storage_buckets = []`, `gcs_volumes = []`)
and the foundation's backups bucket `gcs-$SERVICE-backups` for the nightly database export.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The Google Cloud project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |

## Task 2 — Access & verify the baseline [Manual]

1. **Check the jobs that built the schema.** All three must show a succeeded execution:

   ```bash
   for j in db-init twenty-migrate twenty-verify; do
     echo "== $j"
     gcloud run jobs executions list --job="${SERVICE}-$j" --project="$PROJECT" --region="$REGION" \
       --format="table(name,status.succeededCount,status.failedCount,status.completionTime)" --limit=3
   done
   gcloud logging read "resource.type=cloud_run_job AND resource.labels.job_name=${SERVICE}-twenty-verify" \
     --project="$PROJECT" --freshness=2d --limit=20 --format="value(textPayload)" | grep "Verify:"
   ```

   Expected: `Verify: Twenty schema OK (core has N table(s)).` with N greater than zero. That line
   is printed by the module's own guard script; it is the one thing in this lab that proves the
   database is not empty.

2. **Check the server is healthy.** The probes call `/healthz` on the container directly. Do
   not `curl` `/healthz` through the `run.app` URL: Cloud Run's front end answers that path
   itself, so you would get Google's own `404` page while the service is perfectly healthy.
   Read the probe results from the revision's logs instead, and check that the front end
   serves:

   ```bash
   gcloud logging read "resource.type=cloud_run_revision AND resource.labels.service_name=$SERVICE \
     AND textPayload:\"probe succeeded\"" --project="$PROJECT" --freshness=1d --limit=5 \
     --format="value(timestamp,textPayload)"
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
   ```

   The 2026-08-18 baseline recorded the service as serving at its defaults; the exact
   responses were not kept, so compare yours with the probe log above rather than with a quoted
   value.

3. **Check what Twenty was told** (names only for secrets):

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DISABLE_DB_MIGRATIONS','STORAGE_TYPE','MESSAGE_QUEUE_TYPE','SERVER_URL','REDIS_HOST','REDIS_URL','CLOUDRUN_SERVICE_URL','DB_HOST','DB_IP','ENCRYPTION_KEY','APP_SECRET')})"
   ```

   Expected: `DISABLE_DB_MIGRATIONS=true`, `STORAGE_TYPE=local`, `MESSAGE_QUEUE_TYPE=bull-mq`,
   `SERVER_URL` empty (the entrypoint fills it from `CLOUDRUN_SERVICE_URL` at start-up),
   `REDIS_HOST` and `REDIS_URL` pointing at the NFS server's private IP, `DB_HOST` the socket
   directory `/cloudsql/<project>:<region>:<instance>`, `DB_IP` the instance's private IP, and
   `ENCRYPTION_KEY`/`APP_SECRET` as secret references to the same secret. `PG_DATABASE_URL` is not
   in the revision: the entrypoint builds it at start-up and logs `Twenty: PG_DATABASE_URL constructed`.

4. **Sign in as the administrator.** The `create-admin` job creates the user `admin@example.com`
   and a workspace named "Twenty" before the service is created, so no visitor can claim the site.
   The deployment's **Outputs** show `admin_password_secret`, the name of the Secret Manager secret
   that holds the password:

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Open `$SERVICE_URL` in a browser and sign in with that password. You can then change the
   password and rename the workspace in Twenty.

5. **See what else the baseline created:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~twenty" --format="value(name)"
   # the DB password plus secret-<tenant><hash>-twenty-app-secret and …-twenty-admin-password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

   **Never rotate the `…-twenty-app-secret` casually.** Twenty uses it (as `ENCRYPTION_KEY`) to
   sign sessions and encrypt values it stores; a new value logs every user out and can make
   stored encrypted values unreadable.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Twenty as its own least-privilege service account inside a shared project.

**You will:** add support users and labels · switch the runtime identity to a dedicated service
account · read how the optional IAM-deny fence works and why it needs organisation-level access.
**Time:** 20–25 min · **Cost:** none · **Prerequisites / external setup:** the fence needs
`roles/iam.denyAdmin` and `roles/resourcemanager.tagAdmin`, and `iam.denyAdmin` can only be
granted at **organisation** (or folder) scope — a project Owner alone cannot enable it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users granted IAM access to the project and added as recipients for monitoring alerts. (e.g., ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources created by this module. (e.g., &#123; env = "prod", team = "sales" }) |
| `dedicated_service_account_id` | `""` | **No** | Run this application as its OWN service account (this account ID, 6-30 characters: lowercase letters, digits and hyphens) instead of the tenant-shared cloudrun-sa-&lt;tenant>. The dedicated account gets only the network, Cloud SQL client and logging roles project-wide, plus access to this application's own secrets, buckets and jobs, so it cannot read other applications' secrets and they cannot read its. Use it for any application that runs instructions influenced by untrusted input, such as an AI agent. Empty keeps the shared account. Switching a running deployment can break an app that relied on the shared account's project-wide grants. |
| `fence_enabled` | `false` | **No** | Fences this application off inside a shared project: its secrets, buckets, service and jobs are tagged, and an IAM deny policy lets only its own service account and fence_administrators reach them, so the tenant-shared account loses its project-wide access to them. Requires dedicated_service_account_id. The deployer needs roles/resourcemanager.tagAdmin and roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Email addresses of people who may still reach this application's fenced resources when fence_enabled is on: whoever deploys it, and break-glass administrators. (e.g., ['admin@example.com']) |

#### Step 1 — Configure

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "crm" } # lowercase keys/values
dedicated_service_account_id = "twenty-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: twenty-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~twenty-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Twenty still works under the new identity: the new revision passed its /healthz startup
# probe (secrets + database reachable), and the front end serves
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" --limit=1 \
  --format="value(metadata.name,status.conditions[0].status)"          # newest revision, True
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
```

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- Read the secret's IAM policy to see the per-secret grant:
  `gcloud secrets get-iam-policy "$(gcloud secrets list --project="$PROJECT" --filter="name~twenty-app-secret" --format="value(name)" --limit=1)" --project="$PROJECT"`.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves Twenty back to the shared account.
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
| `application_name` | `"twenty"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and Secret Manager secrets. Must be lowercase and contain no spaces. (e.g., 'twenty', 'twenty-prod') |
| `display_name` | `"Twenty CRM"` | Yes | Human-readable name for the application. Shown in the platform UI and monitoring dashboards. (e.g., 'Twenty CRM', 'Twenty Production') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Twenty CRM - Open-source customer relationship management') |
| `application_version` | `"latest"` | Yes | Version tag applied to the container image and used for deployment tracking. Use 'latest' for the most recent stable release or pin to a specific version. (e.g., 'latest', '0.50.0') |

#### Step 1 — Configure

```hcl
display_name        = "Twenty CRM (lab)"                  # free text, safe to change any time
description         = "Twenty CRM lab walkthrough"
application_version = "<a-twenty-release-tag>"           # was "latest" — forces a new build + revision
```

`display_name` and `description` are what the platform and the monitoring dashboard show; the
wrapper passes them to the foundation as the application's display name and description, and
neither reaches Twenty itself. `application_version` is passed to the image build as the
`TWENTY_VERSION` build argument (`FROM twentycrm/twenty:${TWENTY_VERSION}`) and tags the image.
Pick a tag that exists on Docker Hub for `twentycrm/twenty` and is **not older** than what is
running now: the `twenty-migrate` job re-runs against the existing database, and Twenty does not
support migrating a schema backwards.

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build (~5–10 min for Twenty's
image), re-runs the four initialization jobs (their configuration changed) and creates a new
revision; the name fields update the service in place. Nothing is destroyed.

#### Step 3 — Verify

```bash
# Image tag follows application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # …/twenty:<tag> (or its @sha256 digest)

# twenty-migrate ran again and the guard still passes
gcloud run jobs executions list --job="${SERVICE}-twenty-verify" --project="$PROJECT" --region="$REGION" --limit=1 \
  --format="value(status.succeededCount,status.completionTime)"

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Sign in again with the user from Task 2: the workspace and its records are still there,
because they live in Cloud SQL, not in the revision. *Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

#### Explore further

- Set `application_version` back to `"latest"` and re-apply: the tag `latest` is reused, so you cannot tell from the tag what is running. Read the image **digest** from the revision instead (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Re-apply with the *same* version: no new build or revision is created — a rebuild needs a version change.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded in every resource name; a change creates a brand-new service, database, buckets and secrets and orphans or destroys the old ones.
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check rejects names that are too long.
- With `application_version = "latest"` the entrypoint unsets `APP_VERSION` before starting Twenty (Twenty rejects the literal `latest`); with a pinned tag `APP_VERSION` is passed through.

#### Revert

Restore `display_name = "Twenty CRM"` and the default description. Leave `application_version` at
the pinned tag; going back to `latest` later only moves forward in time, but never pin an older
tag than one that has already migrated the database.

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Twenty correctly, remove cold starts, and roll out safely with traffic
> splitting.

**You will:** raise CPU/memory · keep a warm instance · tag and split traffic between revisions ·
see which runtime fields are live and which ones Twenty ignores.
**Time:** 30–40 min · **Cost:** yes — `min_instance_count = 1` with always-allocated CPU bills
an instance around the clock (roughly an extra US$40 a month at 1 vCPU) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only without deploying the Twenty container. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. Twenty requires at least 1 vCPU; 2 vCPUs recommended for production. (e.g., '1000m', '2000m') |
| `memory_limit` | `"2Gi"` | Yes | Memory limit allocated to each container instance. Twenty requires at least 2Gi for first-boot TypeORM migrations to complete in a reasonable time. (e.g., '2Gi', '4Gi') |
| `cpu_always_allocated` | `false` | Yes | When true, CPU is allocated at all times (cpu_idle=false, instance-based billing). Twenty's background worker runs in this container. With the defaults (false, and min_instance_count = 0) workflows, webhooks, and mail and calendar sync run only while somebody uses the site. Set this true and min_instance_count to 1 to keep them running all the time, which costs more. |
| `min_instance_count` | `0` | Yes | Minimum number of Cloud Run container instances to keep running at all times. With 0 (the default) the site scales to zero, and background jobs wait until somebody uses it. Set 1 together with cpu_always_allocated = true to keep them running. |
| `max_instance_count` | `3` | Yes | Maximum number of Cloud Run container instances allowed to run concurrently. (e.g., 3) |
| `container_port` | `3000` | Yes | TCP port that the Twenty application listens on inside the container. Defaults to 3000. (e.g., 3000) |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for better networking support. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds for a single request before a 504 timeout is returned. Valid range: 0–3600. (e.g., 300) |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar into the Cloud Run service for secure Unix socket connections to Cloud SQL. Disable only if connecting via TCP with a direct IP. |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Use 'custom' to build from the included Dockerfile via Cloud Build (default), or 'prebuilt' to deploy an existing image directly from a registry. |
| `container_image` | `""` | Yes | Full URI of the container image to deploy. Leave blank to use the default Twenty image built by the module. Override when deploying a custom or pre-mirrored image. (e.g., 'us-docker.pkg.dev/my-project/my-repo/twenty:0.50.0') |
| `container_build_config` | see `variables.tf` | Yes | Build configuration for Cloud Build when container_image_source is 'custom'. Specifies the Dockerfile location, build context, and build arguments. Set enabled = false to skip the build step. |
| `max_revisions_to_retain` | `7` | Yes | Older revisions beyond this are pruned after each apply (0 = never prune). |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. (e.g., &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. (e.g., &#123; category = "crm", tier = "frontend" }) |
| `traffic_split` | `[]` | Yes | Traffic allocation across Cloud Run revisions. All entries must sum to 100. Leave empty to send all traffic to the latest revision. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for HTTP/1.1 or 'h2c' for HTTP/2 cleartext. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path where the Cloud SQL Auth Proxy Unix socket is mounted. Only used when enable_cloudsql_volume is true. (e.g., '/cloudsql') |

#### Step 1 — Configure

```hcl
cpu_limit            = "2000m"   # 2 vCPU, the module's production recommendation
memory_limit         = "4Gi"     # above Twenty's 2 GiB floor
cpu_always_allocated = true      # the background worker needs CPU between requests
min_instance_count   = 1         # background jobs keep running
max_instance_count   = 2         # a second instance during bursts or rollouts
timeout_seconds      = 600       # long imports and exports
service_labels       = { tier = "crm" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

`container_build_config` describes the Cloud Build step that produces Twenty's image (the
Dockerfile path, build context and build arguments); leave it alone — the build argument that
matters, `TWENTY_VERSION`, is set from `application_version` by the Twenty configuration.
`max_revisions_to_retain` prunes revisions older than the newest seven after each successful
apply; it matters in Explore further below, where traffic is pinned to an older revision.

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
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
```

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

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
  Twenty's background worker then stalls: a workflow you start runs only while pages are being
  opened. This is how the module's defaults behave.
- Try `min_instance_count = 3` with `max_instance_count = 2` to see the plan-time validation.

#### Watch out for

- Keep `memory_limit` at 2 GiB or more. The module's own sizing note sets that floor for
  Twenty's TypeORM migrations; the server shares the image that `twenty-migrate` uses.
- `container_port` must stay 3000 — Twenty listens there.
- `enable_cloudsql_volume` is shown as update-safe, and its description talks about an Auth
  Proxy sidecar. On Cloud Run it only mounts the Cloud SQL socket; Twenty's entrypoint does not
  use the socket either way (it connects over TCP to `DB_IP` with `sslmode=require`), so this
  setting changes nothing for the app.
- `min_instance_count = 1` is what makes an uptime check sensible (Lab 14); on a scale-to-zero
  service a check either reports cold starts as outages or keeps an instance warm on its own.
- Raising `max_instance_count` above 1 is fine for sessions and cache (they are in Redis) and
  for uploaded files: every instance mounts the same bucket (Lab 11).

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

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Twenty's `run.app` URL and require a Google
> sign-in before anyone sees Twenty's sign-in page.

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
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access Twenty. |
| `iap_authorized_users` | `[]` | Yes | Individual users granted access through IAP. Only applies when enable_iap is true. (e.g., ['user:alice@example.com']) |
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
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/` serves Twenty's front end again.
*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  now returns **403**, while a browser signed in as an authorised user reaches Twenty's sign-in.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Twenty reachable by
  nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Twenty's outbound calls (email and calendar
  providers, webhooks) through Cloud NAT. Check the service still serves `/`; the database and
  Redis are private addresses and are reached through the VPC either way.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission **or** a path the
  front end answers itself, such as `/healthz`; any other 404 comes from Twenty.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a sign-in in front of Twenty; Twenty still requires its own login behind it.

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
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision at runtime. Use for Twenty configuration such as SERVER_URL or STORAGE_TYPE. For sensitive values use secret_environment_variables instead. (e.g., &#123; SERVER_URL = "https://crm.example.com", STORAGE_TYPE = "local" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. (e.g., &#123; SMTP_PASSWORD = "twenty-smtp-password" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created before proceeding. Valid range: 0–300. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Set to null to disable rotation notifications. (e.g., '2592000s' for 30 days) |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. Requires secret_rotation_period to be set. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a password rotation event before restarting the Cloud Run service. (e.g., 90) |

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

`LAB_PASSWORD`'s value no longer appears anywhere in the service description — only a secret reference does — yet the container still sees `LAB_PASSWORD=not-a-real-secret`. Twenty ignores the `LAB_*`/`API_KEY` names; they only demonstrate delivery. *Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

Two settings in this group are about the **database** password, not your variables:
`enable_auto_password_rotation` deploys a rotation job that writes a new database password and
re-syncs the database role, and `rotation_propagation_delay_sec` is how long it waits before
restarting the service. Twenty picks the new password up on restart because its entrypoint
rebuilds `PG_DATABASE_URL` from `DB_PASSWORD` at every start. Lab 12 runs a rotation end to end.

#### Explore further

- Reference a secret that does not exist (`{ MISSING = "no-such-secret" }`) and read the failure — referenced secrets must exist before deployment.
- Change `secret_rotation_period` to `"604800s"` (7 days) and check `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Try `"604800"` without the `s` to see the plan-time format check.
- Name a variable `SMTP_PASSWORD_SECRET_NAME`: names like `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` and `*_PUBLIC_KEY` are deliberately left as plain text.

#### Watch out for

- A `run.googleapis.com/…` key in `service_annotations` fails the apply — those are system annotations.
- Secret values are read at **instance start**; adding a new secret version does not reach running instances until a new instance starts.
- `secret_rotation_period` only schedules a notification. Without `enable_auto_password_rotation` (Lab 12) nothing is rotated.
- `environment_variables` is merged **after** the Twenty configuration, so it overrides it. That is how you set `SERVER_URL` for a custom domain (Lab 10), and also how you can break Twenty — for example `DISABLE_DB_MIGRATIONS` here changes only the server, never the `twenty-migrate` job.

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** schedule database backups, take one on demand, and know how to restore one.

**You will:** change the backup schedule and retention · run an on-demand backup and find the file · see how a restore works, and which key it needs.
**Time:** 20–30 min · **Cost:** low (bucket storage) · **Prerequisites / external setup:** none. A restore (Step 4) needs a second deployment.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated database backup jobs. Leave empty to disable. (e.g., '0 2 * * *' for daily at 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Runs the job `$SERVICE-backup-import` during the apply, restoring `backup_file` into an **empty** database. It refuses a database that already has tables. |
| `backup_source` | `"gcs"` | **No** | Source system for the backup file. Use 'gcs' for Cloud Storage or 'gdrive' for Google Drive. |
| `backup_format` | `"sql"` | Yes | Format of the backup file to be imported. |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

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

*Schedule, retention and export verified on `Odoo_CloudRun`, Group 7; not re-run on Twenty.*

#### Step 4 — A restore, if you need one

A backup made by this module holds the database. The uploaded files are in the bucket `gcs-$SERVICE-storage`; the backup job copies them into the folder `files/` of the backups bucket. A backup can only be restored into an **empty** database; on a site that already has data the import stops and changes nothing. So restore into a new deployment, and keep the old one until you have checked the result.

**The key is not in the backup.** Twenty stores the credentials of connected mail and calendar accounts and other encrypted values under the key `ENCRYPTION_KEY`. The new site has to get it at its **first** deployment; on a site that exists the setting changes nothing. With another key the import stops before it changes anything. The output `data_key_secrets` of the old deployment names the secret; read the value with `gcloud secrets versions access latest --secret="<name>" --project="$PROJECT"`.

1. Find the newest backup file: `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Create a second deployment with **another `application_name`**, the `application_version` of the old
   site and `deploy_application = false`. This makes the empty database and the backups bucket, but does
   not start Twenty.
   Give it the old key now:

   ```hcl
   restore_data_keys = { ENCRYPTION_KEY = "<the old key>" }
   ```

3. Copy the file from bucket to bucket (that way it keeps its note about the key). `<NEW_SERVICE>` is the service name of the new
   deployment:

   ```bash
   gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"
   gcloud storage rsync -r "gs://gcs-$SERVICE-backups/files" "gs://gcs-<NEW_SERVICE>-backups/files"   # the files from the buckets; leave this out if there is no folder files/
   ```

4. Update the new deployment. The job `<NEW_SERVICE>-backup-import` restores the backup before Twenty starts:

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Sign in with an account of the **old** site, and open a record with an attachment. The old site's
   passwords apply, the administrator's too; the password in the new site's secret does not.
6. Set `enable_backup_import = false` and update once more. The restored data stays.

*These steps are read from the code; the restore was not run on Twenty.*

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
| `github_token` | `""` | Yes | GitHub Personal Access Token used to authenticate Cloud Build to the GitHub repository. Required when enable_cicd_trigger is true. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. (e.g., '87654321') |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced configuration for the Cloud Build trigger. Controls which branches and file paths activate the build. |
| `enable_cloud_deploy` | `false` | **No** | Switches the CI/CD pipeline to a managed Google Cloud Deploy pipeline with defined promotion stages. Requires enable_cicd_trigger to be true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of promotion stages for the Cloud Deploy delivery pipeline. Only used when enable_cloud_deploy is true. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image and lets Cloud Run check images against the project's Binary Authorization policy. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the policy requires attestations. The policy belongs to the whole project and is set in Services_GCP (binauthz_evaluation_mode). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for the Binary Authorization policy. Use 'ALWAYS_ALLOW' (default) for initial setup, 'REQUIRE_ATTESTATION' to enforce signed images, or 'ALWAYS_DENY' for lockdown. Only used when enable_binary_authorization is true. |

#### Step 1 — Configure

Binary Authorization (no external setup):

```hcl
enable_binary_authorization = true
binauthz_evaluation_mode    = "ALWAYS_ALLOW"   # every image runs; nothing is blocked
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

Expect a trigger whose name contains your tenant and application name, and a new build (and revision) for each push to the branch. *Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

#### Explore further

- **Guard rails.** Submit `cicd_enable_cloud_deploy = true` alone, then `enable_cloud_deploy = true` without `enable_cicd_trigger`: both fail at plan with an explicit message.
- **Cloud Deploy** *(external)*: with the trigger working, set `enable_cloud_deploy = true` and `cicd_enable_cloud_deploy = true`. Inspect `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` and the stage services `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. Promotion into `prod` waits for approval (`require_approval = true`).

#### Watch out for

- **This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations; that is set in `Services_GCP` (`binauthz_evaluation_mode`) and counts for the whole project, rollbacks included.
- Cloud Deploy is a **second code path**: each stage has its own service, database and jobs. For Twenty that means each stage runs its own `db-init`, `twenty-migrate` and `twenty-verify` against the stage database.
- The GitHub token is needed only for the first connection; it is then kept in Secret Manager.

#### Revert

Set `enable_binary_authorization = false` (and `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` if you set them). The service drops its policy reference; the trigger and pipeline are removed. The attestor and the signing key belong to the whole project and are not removed.

---

### Lab 9 — Custom Initialisation & SQL (Group 9)

> **Objective:** run your own ordered SQL scripts against the app database as part of a deployment.

**You will:** stage two interdependent scripts in a bucket · run them through the module's job · prove they ran in lexicographic order with the app user's privileges.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket holding your `.sql` files — this lab uses the deployment's own backups bucket (`gcs-$SERVICE-backups`), which always exists; any bucket in the project works.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket against the application database after provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | Name of the GCS bucket containing the SQL scripts to execute. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket from which SQL scripts are executed. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Executes the custom SQL scripts as the root database user instead of the application user. |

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

Expect `Found 2 SQL script(s)`, then `01-create.sql` → `CREATE TABLE` before `02-insert.sql` → `INSERT 0 1`, and no `relation does not exist`. The scripts run in Twenty's database but touch none of Twenty's schemas. *Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

#### Explore further

- Add `03-grant.sql` with `CREATE EXTENSION IF NOT EXISTS pg_trgm;` and re-run with `use_root = false`, then `true`, to see which statements need the root user.
- Set `enable_custom_sql_scripts = true` with an empty path and read the plan-time error (an empty prefix would silently run nothing).

#### Watch out for

- Every `.sql` under the prefix runs, on every apply where the job executes — write idempotent scripts (`IF NOT EXISTS`).
- `use_root = true` runs arbitrary SQL with instance-wide privileges on a **shared** instance.
- Do not use this to alter Twenty's own `core`/`metadata`/workspace schemas; those belong to the `twenty-migrate` job, which would fight your changes on the next upgrade.

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket/path; apply. Delete the staged files: `gcloud storage rm "gs://gcs-$SERVICE-backups/sqlscripts/**"`. The `lab_order` table stays in the database.

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Twenty behind a global HTTPS load balancer with a web application firewall,
> optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · tell
Twenty its new public URL · reach it on an automatic `nip.io` hostname · prove XSS and
SQL-injection probes are blocked · turn on CDN.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor WAF security policy fronted by a Global HTTPS Load Balancer. When enabled, configure application_domains with your custom domain names. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted to bypass network restrictions for administrative access. (e.g., ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | List of custom domain names to associate with the Cloud Armor Load Balancer. DNS must be configured before certificates can be provisioned. Only used when enable_cloud_armor is true. |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer. Only used when enable_cloud_armor is true. |
| `max_images_to_retain` | `7` | Yes | Maximum number of container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images from the Artifact Registry repository.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion. Set to 0 to disable age-based deletion. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

#### Step 1 — Configure

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = true                  # static assets cached at the edge
```

Twenty's browser app calls the API at `SERVER_URL`, which the entrypoint takes from the
platform's `run.app` URL — and Cloud Armor closes that URL to browsers. After the first apply,
read the load balancer's hostname (Step 3, first command) and apply once more with:

```hcl
environment_variables = {
  SERVER_URL   = "https://<ip-with-dashes>.nip.io"   # your LB_HOST
  FRONTEND_URL = "https://<ip-with-dashes>.nip.io"
}
```

A non-empty `SERVER_URL` stops the entrypoint from replacing it. *Code only* — this follows from
the entrypoint and the foundation's ingress change; it was not run on any module.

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

# Twenty through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                                # the front end
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                                    # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**. *Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

#### Explore further

- **Custom domain:** create an `A` record for `crm.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["crm.<your-domain>"]` and `SERVER_URL`/`FRONTEND_URL` to
  `https://crm.<your-domain>`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Check CDN behaviour with `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` on repeated
  requests; what is cacheable depends on the headers Twenty sends.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- Without the `SERVER_URL` override above, Twenty's page loads through the load balancer but its
  API calls go to the closed `run.app` URL, and the UI reports that it cannot reach the back end.
- The uptime check (Lab 14) moves to the load-balancer hostname when Cloud Armor is on.
- Do not combine CDN with IAP (Lab 5).

#### Revert

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Also set `environment_variables = {}` so the entrypoint goes back to the `run.app` URL.
Reverting deletes the load balancer, policy, certificate and IP and sets ingress back to your
`ingress_settings` value (`all`). Remove any DNS record you created.

---

### Lab 11 — Cloud Storage & NFS (Group 11)

> **Objective:** see the bucket and GCS Fuse mount that hold Twenty's uploads, add a bucket and a
> second mount, prove an uploaded file survives a restart, and see what `enable_gcs_storage` changes.

**You will:** read the default mount back · add a bucket and mount it · do an upload-restart-read in Twenty ·
read what `enable_gcs_storage` injects and what it still needs.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised in the group test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | List of GCS buckets to provision for the application. |
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS). Not required for Twenty CRM; included for platform compatibility. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. (e.g., '/mnt/nfs') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM created when no existing NFS server is found. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes inside the container using GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and storage encryption key. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and grants the AR service identity the encrypter/decrypter role. |
| `enable_gcs_storage` | `false` | Yes | Switches Twenty file storage to the S3-compatible API (STORAGE_TYPE=s3) on the storage bucket, which is always created. When enabled, sets STORAGE_S3_NAME, STORAGE_S3_REGION, and STORAGE_S3_ENDPOINT automatically. Provide STORAGE_S3_ACCESS_KEY_ID and STORAGE_S3_SECRET_ACCESS_KEY via secret_environment_variables. When false, the storage bucket is mounted at /app/packages/twenty-server/.local-storage and uploaded files are kept there, unless something else is mounted at that path. |

#### Step 1 — Configure

The baseline already has the application bucket `gcs-$SERVICE-storage`, mounted with GCS Fuse
at `/app/packages/twenty-server/.local-storage`. Twenty writes its uploads there. You do not
set anything for this. Add one more bucket and mount it:

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "media", storage_class = "STANDARD" },      # creates gcs-<service>-media
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

Your `gcs_volumes` entry is added to the default mount; it does not remove it. Twenty does not
read `/mnt/gcs-media`; the mount demonstrates the platform feature.

#### Step 2 — Apply

Creates `gcs-$SERVICE-media` and rolls a new revision with the extra volume. The mount of
`gcs-$SERVICE-storage` stays. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-storage at /app/packages/twenty-server/.local-storage,
# gcs-$SERVICE-media at /mnt/gcs-media, and /cloudsql
```

**Upload-restart-read.** In Twenty, upload a profile picture or attach a file to a record.
List the bucket, restart the service, then list the bucket again and reload the page in Twenty:

```bash
gcloud storage ls -r "gs://gcs-$SERVICE-storage/"        # the uploaded file is listed
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage ls -r "gs://gcs-$SERVICE-storage/"        # the same file is still listed
```

The picture or attachment still opens in Twenty after the restart, because the file is in the
bucket, not in the container. (The next **Update** removes the `LAB_RESTART` variable again;
that is harmless.) Tested on a real Twenty site on Cloud Run on 25 December 2026: with the old
code the file was gone after a restart (HTTP 404); with the default mount it was still there,
identical, after a restart and after a second apply. That test covers the default mount only;
an extra `gcs_volumes` entry next to it was checked in a plan, not on a running site.

#### Explore further

- **`enable_gcs_storage = true`** (update-safe) removes the default mount and switches
  Twenty to its S3 driver on the same bucket `gcs-$SERVICE-storage`: `STORAGE_TYPE=s3`, `STORAGE_S3_NAME=gcs-$SERVICE-storage`,
  `STORAGE_S3_REGION=$REGION`, `STORAGE_S3_ENDPOINT=https://storage.googleapis.com`. Read them
  back with the env-dump command from Task 2. The module provisions **no S3 credentials**: GCS's
  S3-compatible API needs an HMAC key, which you must create for a service account with access
  to that bucket and pass as `STORAGE_S3_ACCESS_KEY_ID` and `STORAGE_S3_SECRET_ACCESS_KEY` through
  `secret_environment_variables` (Lab 6). *Code only* — no module has run this path; upload an
  attachment in Twenty and check it appears in the bucket before relying on it.
- `manage_storage_kms_iam = true` encrypts the module's buckets with a customer-managed key; check
  with `gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(default_kms_key)"`.

#### Watch out for

- **The default mount gives way to anything else at its path.** It is left out when one of
  your `gcs_volumes` entries, or the shared disk (`enable_nfs` with `nfs_mount_path`), is
  mounted at `/app/packages/twenty-server/.local-storage`, and with
  `enable_gcs_storage = true`. Uploaded files then live on that mount instead. Checked in a
  plan, not on a running site.
- **Updating a site deployed before the default mount existed loses its earlier uploads.**
  Those files are inside the container, and the update replaces it. Nothing copies them to the
  bucket. Download them from Twenty before you apply the update.
- Removing an entry from `storage_buckets` deletes that bucket and its contents (`force_destroy`
  defaults to true).
- `enable_nfs` is off and Twenty does not need it. Redis comes from the NFS **server** that
  Services_GCP runs, not from a mounted share, so leaving `enable_nfs = false` does not affect
  Lab 21.

#### Revert

```hcl
storage_buckets    = []
gcs_volumes        = []
enable_gcs_storage = false
```

This deletes `gcs-$SERVICE-media`. `gcs-$SERVICE-storage` and its mount stay.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** find and use the application's database identity, expose it under the names an app expects, and rotate its password automatically without breaking the app.

**You will:** confirm which variables really name the database · add env-var aliases and compare them with `DB_HOST` · enable automatic password rotation and run it end to end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine to provision. Twenty requires PostgreSQL. |
| `db_name` | `"twenty"` | Yes | Name of the database to create within the Cloud SQL PostgreSQL instance. (e.g., 'twenty') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"twenty"` | Yes | Username of the database user created for the Twenty application. (e.g., 'twenty') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | **No** | Length in characters of the randomly generated database user password. Valid range: 16–64 characters. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |

#### Step 1 — Configure

First, find Twenty's database. The foundation names both the database and its role after the
service (`$SERVICE`, tenant-prefixed), not after `db_name`/`db_user`: those two fields are passed
to the foundation and the Twenty configuration, but neither uses them to name anything, so
changing them creates nothing new. `database_type` must stay `POSTGRES_15` — Twenty supports only
PostgreSQL.

```bash
# If the project has several database servers, this takes the first: compare it with
# the site's output database_instance_name.
SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)" | grep twenty
gcloud sql users list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)" | grep twenty
```

The aliases below are platform-wiring fields (Group 0, set here only for the lab). Twenty reads
none of them — its entrypoint builds `PG_DATABASE_URL` from the canonical `DB_*` variables.

```hcl
db_host_env_var_name     = "MYAPP_DB_HOST"
db_user_env_var_name     = "MYAPP_DB_USER"
db_name_env_var_name     = "MYAPP_DB_NAME"
db_port_env_var_name     = "MYAPP_DB_PORT"
db_password_env_var_name = "MYAPP_DB_PASSWORD"
service_url_env_var_name = "APP_PUBLIC_URL"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Step 2 — Apply

**Update**. Adds the aliases (new revision) and the rotation job, dispatcher service, Eventarc trigger and a dedicated rotator service account (~4 min).

#### Step 3 — Verify

```bash
# Aliases next to the canonical variables
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|MYAPP_|APP_PUBLIC_URL"
```

Expect `DB_HOST = /cloudsql/<project>:<region>:<instance>` but `MYAPP_DB_HOST = <private IP>` (equal to `DB_IP`). **They disagree on purpose**: an app wired to the alias connects over TCP to the private IP and needs `sslmode=require`; one reading `DB_HOST` uses the socket. Twenty is the first kind even without the alias — its entrypoint sees the socket directory in `DB_HOST` and connects to `DB_IP` with `sslmode=require` instead. `MYAPP_DB_PASSWORD` is a secret reference.

Now rotate the password end to end:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Expect `=== Rotation complete. New=… Old=… ===` and a new `ENABLED` version with the previous one
`DISABLED` (kept for rollback). Instances read the password at start-up, so prove a *fresh*
instance uses the new password: apply an **Update** with a harmless change (e.g.
`environment_variables = { ROTATION_CHECK = "1" }`), confirm the new revision is Ready (its
startup probe passed), then sign in to Twenty and open a record — that query uses the rotated
password. *Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

Rotation also runs on its own schedule: `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Explore further

- Set `db_name = "labdb"` and apply: no `labdb` database appears (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`) and `DB_NAME` on the revision is unchanged.
- Read the role's privileges: the Twenty `db-init` job makes the role the database owner, grants it `CREATEDB`, and installs `uuid-ossp` (and PostGIS when the instance offers it) as the `postgres` user.

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** It writes a new password to Secret Manager and destroys the old version while the database still holds the old password. Recover by re-running the idempotent database job: `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Use `enable_auto_password_rotation` to change passwords.
- **Do not change `database_type`.** The form permits it, but Twenty runs on PostgreSQL only; any other engine (or `NONE`) leaves it with no database it can use.
- When diagnosing a login failure, a `pg_hba.conf … no encryption` line under `password authentication failed` is psql's non-SSL retry, not a TLS fault — fix the credential.

#### Revert

Set all six `*_env_var_name` fields back to `""`, `db_name = "twenty"` and `enable_auto_password_rotation = false`, then apply. The rotation job, dispatcher, trigger and rotator account are removed; the database keeps the most recent password, which matches the latest secret version.

---

### Lab 13 — Cron Jobs, Additional Services & Sidecars (Group 13)

> **Objective:** run work beside the main service — a scheduled job, a sibling Cloud Run service and an in-revision sidecar — and prove how the sibling can be reached.

**You will:** add a Cloud Scheduler–triggered job · deploy a sibling service and see its URL injected · add a sidecar container · prove the sibling is reachable from inside the VPC.
**Time:** 30–40 min · **Cost:** small (one extra service, scale-to-zero) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during or after deployment to initialise the application. The default job creates the Twenty database and user. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs triggered by Cloud Scheduler. |
| `additional_services` | `[]` | Yes | List of additional Cloud Run services deployed alongside the main application. Use to provision sidecar or helper services (Twenty's own background worker needs none: it runs beside the server). Each service is deployed as an independent Cloud Run service within the same project and region. |

#### Step 1 — Configure

First get the sibling's future URL form: it is `https://$SERVICE-api-$PROJECT_NUMBER.$REGION.run.app`. Print it and paste it into the cron job below:

```bash
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format="value(projectNumber)")
echo "https://${SERVICE}-api-${PROJECT_NUMBER}.${REGION}.run.app/"
```

Leave `initialization_jobs` alone in this lab — see *Watch out for*.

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

vpc_egress_setting = "ALL_TRAFFIC"   # Group 5 — REQUIRED for the internal-only sibling to be reachable (see Watch out for)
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

From your workstation the sibling is **not** reachable — it is internal-only: `curl -s -o /dev/null -w "%{http_code}\n" "https://${SERVICE}-api-${PROJECT_NUMBER}.${REGION}.run.app/"` returns 404. The nginx sibling and curl sidecar are stand-ins; Twenty ignores `API_URL`. *Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

#### Explore further

- Set `vpc_egress_setting = "PRIVATE_RANGES_ONLY"` (the default), re-apply and re-run the job: it now prints `SIBLING_HTTP=404`. The injected URL is the sibling's public `run.app` hostname, so with private-ranges egress the call never enters the VPC and the internal-only sibling rejects it.
- Set `paused = true` on the cron job and confirm the scheduler state becomes `PAUSED` while the job remains runnable by hand.

#### Watch out for

- **Jobs in `initialization_jobs` run alongside Twenty's four jobs** (`db-init` → `twenty-migrate` → `twenty-verify` → `create-admin`). A job with the same name **replaces** the built-in one: a new deployment could then get no schema or no administrator, and an existing one could lose its migration step on the next upgrade.
- Cron jobs here run on a schedule and never block the apply.
- Twenty's own background worker needs no additional service: it runs beside the server in the same container.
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

> **Objective:** read Twenty's probes and size them to its boot, get an uptime check that pages
> you on a path Cloud Run actually delivers, and add your own metric alert.

**You will:** inspect and adjust the live probes · create an uptime check on `/` · add a
request-volume alert.
**Time:** 20 min · **Cost:** small (uptime check; an always-on instance is required — see
below) · **Prerequisites:** `min_instance_count >= 1` (Lab 4) for the uptime check, and
`support_users` (Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration. Twenty's /healthz endpoint confirms that the server is ready. The migrations run in their own job before the service starts. The window is 12 minutes (120s initial delay + 40 × 15s). Cloud Run checks for 10 minutes at most, so the first 120 seconds are a fixed wait at every start. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration. If the probe fails failure_threshold consecutive times, Cloud Run restarts the container. |
| `startup_probe_config` | see `variables.tf` | Yes | Alternative startup probe configuration using the structured object format. Takes precedence over startup_probe when both are set. |
| `health_check_config` | see `variables.tf` | Yes | Alternative liveness probe configuration using the structured object format. Takes precedence over liveness_probe when both are set. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check that periodically sends HTTP requests to Twenty. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

#### Step 1 — Configure

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "twenty-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthz"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

`startup_probe` and `liveness_probe` are the live probe settings: the Twenty configuration passes
both to the foundation, and both call Twenty's `/healthz` on port 3000. The startup probe's
12-minute window is only for the server's own start: Twenty's migrations run before it in the
`twenty-migrate` job. Cloud Run checks for 10 minutes at most, so the first 120 seconds are a fixed
wait at every start; Twenty itself needs about as long. **`uptime_check_config` defaults to path
`/healthz`**, which is the path to avoid for an external check (see *Watch out for*); set `/` as
above.

#### Step 2 — Apply

Creates the uptime check, its failure alert (when `support_users` is set) and your alert policy,
and rolls a new revision for the probe change. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: both probes on `/healthz`, the liveness probe with `periodSeconds: 60`; an uptime
check `$SERVICE-uptime-check` on `/` against the service host (or the load-balancer hostname if
Lab 10 is applied); a policy `$SERVICE-twenty-request-volume`. In the Console, **Monitoring →
Uptime checks** shows the check passing from several regions within a few minutes. *Verified on
`Odoo_CloudRun`*, which calls the same
Foundation code; this step was not re-run on this module.

#### Explore further

- Set `min_instance_count = 0` and re-apply: the uptime check is removed. That is deliberate — a
  check against a scale-to-zero service either reports it down while it sleeps or keeps it warm
  and silently bills it as always-on.
- Edit `startup_probe_config` and watch nothing change on the revision — confirming which fields
  are live.

#### Watch out for

- **Do not point an uptime check at `/healthz`, the module's default path.** Cloud Run's front end
  answers `/healthz` itself with Google's 404 page, so an external check would fail forever while
  the service is healthy. The probes are not affected: they reach the container directly.
- Do not shorten the startup probe's window to seconds: a server started against a schema that
  is still being upgraded needs minutes, and a failed startup probe leaves the previous revision
  serving with no error on the page.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/healthz" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthz"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** see exactly what the module tells the application about Redis, and how setting a password changes it.

**You will:** read the injected Redis variables · set `redis_auth` and observe what is added, what is removed, and how Twenty's entrypoint compensates.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `true` | **No** | Enables Redis for Twenty. Required in Twenty v0.4+: session and cache storage are hardcoded to Redis, so Twenty will fail to start without a valid Redis connection. Defaults to true. When true, MESSAGE_QUEUE_TYPE switches to bull-mq and the NFS VM is used as the Redis host unless redis_host is set explicitly. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server. When enable_redis = true and this is set, the specified host is used. When enable_redis = true and this is left empty, the platform NFS VM IP is used as the Redis host (requires enable_nfs = true). (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | TCP port of the Redis server. Only used when enable_redis is true. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

#### Step 1 — Configure

Twenty cannot run without Redis (its sessions and cache use it), so keep the port pointing at
the real server — a wrong `redis_port` gives a revision that never passes its startup probe.
Change only the password:

```hcl
enable_redis = true
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

The shared NFS server's Redis has no password, so Twenty will send one that the server does not
need. Whether Twenty's Redis client tolerates that was not measured on this module; if the new
revision does not become Ready, the previous one keeps serving — revert.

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
| set | `REDIS_HOST`, `REDIS_PORT` = 6379, `REDIS_AUTH` as a secret reference — **no `REDIS_URL`** |

`REDIS_HOST` equals `NFS_SERVER_IP` when `redis_host` is empty — check both in the same output.
With `redis_auth` set, Twenty's entrypoint builds `REDIS_URL` itself as
`redis://:<password>@<host>:<port>` and logs `Twenty: REDIS_URL constructed from REDIS_HOST`:

```bash
gcloud logging read "resource.type=cloud_run_revision AND resource.labels.service_name=$SERVICE \
  AND textPayload:\"REDIS_URL constructed\"" --project="$PROJECT" --freshness=1h --limit=3 --format="value(textPayload)"
```

*Verified on `App_CloudRun`* for what the foundation injects; Twenty's URL-building step is *code only*.

#### Explore further

- Set `enable_redis = true`, `redis_host = ""` and `enable_nfs = false` in a project with no discoverable NFS server: the plan fails, because there is no host to fall back to.
- Point `redis_host` at a Memorystore instance on the same VPC to give Twenty a Redis that is not shared with the tenant's other apps.

#### Watch out for

- An app that reads only `REDIS_URL` loses its Redis configuration the moment you set `redis_auth`; such an app must build the URL itself from `REDIS_HOST`, `REDIS_PORT` and `REDIS_AUTH`.
- `redis_port` and `redis_auth` describe the server; they do not change it. Setting them wrong yields an app that cannot connect while the deploy succeeds.
- **Do not set `enable_redis = false` for Twenty.** It switches `MESSAGE_QUEUE_TYPE` to `pg-boss` and removes every Redis variable, but Twenty still needs Redis for sessions and cache and will not start without it.
- The NFS server's Redis is shared by every app in the tenant. Twenty's keys share its keyspace with them.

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

Compare with the deployment's outputs on the RAD deployment page: `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. When VPC-SC was skipped, `vpc_sc_enabled = false` and `vpc_sc_perimeter_name` is empty **even though you set `enable_vpc_sc = true`** — the module reports what happened, not what was requested. Trust the output and the perimeter list, not the input. *Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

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
   / memory utilisation. The module creates CPU and memory alert policies when monitoring is configured (`support_users`, `alert_policies` or an uptime check). An **uptime check** exists only if you enabled it **and** the service keeps at least one instance warm (Lab 4, Lab 14); confirm it is green under Monitoring → Uptime checks, and review Alerting → Policies.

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
- **Page loads but the UI says it cannot reach the back end:** first check `twenty-verify` passed (Task 2) — an empty database produces exactly this; then check `SERVER_URL` is the URL you are browsing (Lab 10).
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the
  DB password secret exists and is accessible to the service account, and the init job completed. `password authentication failed` after an apply that touched `database_password_length` means the secret and the database diverged — re-run `$SERVICE-db-create`. A following `pg_hba.conf … no encryption` line is psql's non-SSL retry, not a TLS problem.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  A job in `initialization_jobs` with the name of a built-in job replaces it (Lab 13).
- **Sibling service unreachable (`404` from inside):** `additional_services` are internal-only and their injected URL is public — set `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 13).
- **App lost its Redis URL:** setting `redis_auth` withdraws `REDIS_URL`; Twenty's entrypoint rebuilds it from `REDIS_HOST`/`REDIS_PORT`/`REDIS_AUTH` (Lab 21).
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use `/` (Lab 14). The module's default `uptime_check_config` path is `/healthz`. No uptime check at all: the service scales to zero.
- **Attachments missing after a restart:** check what is mounted at `/app/packages/twenty-server/.local-storage` (the Verify command in Lab 11). Files uploaded before the update that added the mount were inside the container and are lost (Lab 11).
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
| Lab 9 | Local `01-create.sql`, `02-insert.sql` (the bucket copies go with the backups bucket) | delete locally |
| Lab 5 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 11 | An HMAC key you created for `enable_gcs_storage` | `gcloud storage hmac delete <access-id>` after deactivating it |
| Lab 22 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### Twenty-specific notes for Tasks 3–6

- **Upgrades go through the jobs, not the server.** The service runs with
  `DISABLE_DB_MIGRATIONS=true`; a new `application_version` is migrated by `twenty-migrate` before
  the new revision starts. After any version change, check `twenty-verify`'s last execution
  succeeded (Task 2, step 1) before you trust the new revision.
- **Empty database on a healthy service** (`relation "core.keyValuePair" does not exist` in the
  logs, "Unable to Reach Back-end" in the UI): the migration did not run. `twenty-verify` exists
  to fail the deploy in that case; if you still see it, re-run the migration and the guard:

  ```bash
  gcloud run jobs execute "${SERVICE}-twenty-migrate" --project="$PROJECT" --region="$REGION" --wait
  gcloud run jobs execute "${SERVICE}-twenty-verify"  --project="$PROJECT" --region="$REGION" --wait
  ```

  The documented manual fallback is to set `DISABLE_DB_MIGRATIONS = "false"` in
  `environment_variables`, let one revision start and migrate, then remove it again.
- **The generated password does not sign in:** it is the *first* password. The deployment
  never changes an existing account, and the secret does not follow a password you choose in
  Twenty.
- **Redis is mandatory.** A revision that never becomes Ready with Redis connection errors in its
  logs means the Redis host is wrong or unreachable — check `REDIS_HOST` (Task 2, step 3) against
  the NFS server's IP; do not "fix" it by setting `enable_redis = false` (Lab 21).
- **Database connection on Cloud Run** is TCP to `DB_IP` with `sslmode=require`, chosen by the
  entrypoint because Twenty rejects a socket URL. If the entrypoint logs
  `Detected Unix socket DB_HOST, using TCP via DB_IP: <not set>`, the private IP was not
  injected — check the Cloud SQL instance has a private IP on the Services_GCP network.
- **Background work does not run.** The worker runs beside the server. Look for `ERROR: the background
  worker ended` in the service logs, and if jobs must run while nobody
  uses the site, set `cpu_always_allocated = true` and `min_instance_count = 1` (Lab 4).
- **Tear-down** removes the database and every workspace in it. Take an export first (Task 3,
  step 6) and copy it out of `gcs-$SERVICE-backups`, which is deleted with the deployment.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Used by the platform to enforce deployment ordering. Metadata only. (e.g., ['Services_GCP']) |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Used for documentation and platform service visibility. Metadata only. |
| `credit_cost` | `110` | **No** | Number of platform credits consumed when this module is deployed. Used by the platform billing system. Metadata only. (e.g., 100) |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. If true, users must have sufficient credits to deploy this module. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Set to true to make it publicly listed in the catalogue; false restricts it to authorised users only. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources in the destination project. Needs the Editor role and the few admin roles that RAD's set-up script grants in the target project; Owner is not required. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `db_host_env_var_name` | `""` | Yes | Extra env var for the host — on Cloud Run this is the instance's **private IP**, not the socket path. |
| `db_user_env_var_name` | `""` | Yes | Extra env var for the user. |
| `db_name_env_var_name` | `""` | Yes | Extra env var for the database name. |
| `db_port_env_var_name` | `""` | Yes | Extra env var for the port. |
| `service_url_env_var_name` | `""` | Yes | Extra env var for the service URL (`CLOUDRUN_SERVICE_URL`). |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `additional_containers` | `[]` | Yes | In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). Use for sidecars the app must reach over a non-HTTP/loopback protocol that Cloud Run service-to-service cannot carry, e.g. a MongoDB the app connects to at 127.0.0.1:27017. The main (ingress) container starts after every sidecar whose startup_tcp_port is set. mount_nfs mounts the shared Filestore volume (requires enable_nfs=true) at nfs_mount_path, e.g. for a database data dir. Example: [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `application_database_name` | `"crappdb"` | Yes | **Inert.** The database is always named after `$SERVICE` (hyphens → underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inert.** The user is always named after `$SERVICE`. |
| `application_description` | see `variables.tf` | Yes | Description recorded on the Cloud Run service. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Human-readable name for the platform UI and dashboards. |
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
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Twenty as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size CPU/memory within Twenty's 2 GiB floor, remove cold starts, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of Twenty |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | Reschedule the database backup, take one on demand, and see how a restore works |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against the app database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Twenty with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | See the bucket and GCS Fuse mount that hold Twenty's uploads, add a bucket and a second mount, prove an uploaded file survives a restart, and see what `enable_gcs_storage` changes |
| Lab 12 — Database Backend | Find the app's database and credentials, add env-var aliases for them, and run an automatic password rotation end to end |
| Lab 13 — Cron Jobs, Additional Services & Sidecars | Add a scheduled Cloud Run Job, a sibling Cloud Run service and an in-revision sidecar, and prove the sibling is reachable only through the VPC |
| Lab 14 — Observability & Health | Read Twenty's `/healthz` probes, create an uptime check on a path Cloud Run actually delivers, and add a custom alert policy |
| Lab 21 — Redis Cache | See exactly which Redis variables the module injects, and how setting `redis_auth` changes them |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
