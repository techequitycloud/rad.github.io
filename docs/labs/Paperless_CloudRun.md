---
title: "Paperless-ngx on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Paperless-ngx on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Paperless on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Paperless_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 40–50 minutes, most of it waiting for the first
deploy; each feature lab 10–40 minutes; every lab end to end about 7–8 hours.

Paperless-ngx is an open-source document management system: it takes in scanned or uploaded
documents, runs OCR on them (Tesseract), and makes them searchable and taggable in a web UI and a
REST API. The **Paperless on Cloud Run** module deploys it as a Cloud Run v2 service (gen2)
listening on port 8000, backed by Cloud SQL for PostgreSQL 15. It is a thin wrapper. The
Paperless-specific pieces come from the shared Paperless application configuration: a custom
image built `FROM ghcr.io/paperless-ngx/paperless-ngx` whose start-up script maps the platform's
`DB_*` variables onto Paperless's own `PAPERLESS_DB*` names and then hands over to the image's
process supervisor (`/init`, s6-overlay), which starts the web server and Paperless's background
workers (the Celery task worker and scheduler, and the document consumer) in the same container;
the `db-init` job that creates the role and database; and two generated secrets, Paperless's
`PAPERLESS_SECRET_KEY` and the first admin's password. Stored documents go to a Cloud Storage
bucket, `media`, mounted with GCS Fuse at `/usr/src/paperless/media`, Paperless's media root.
Celery's broker is the Redis server on the shared NFS VM. Everything else — networking, secrets,
jobs, backups, security and monitoring — comes from the App_CloudRun foundation.

The baseline keeps one instance on, with CPU always allocated, and it is billed around the clock.
The background workers run inside that instance, so OCR and indexing of a new document go on when
nobody is using the site. You can let the site sleep instead, which is cheaper but makes that work
wait for the next visit; Lab 4 shows the trade-off.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not
Paperless's document features. It is many labs in one: everyone deploys and verifies a baseline,
then you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  the first sign-in as the generated admin user. Everyone does this.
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
| Task 1 | 1 | Deploy Paperless with defaults, sign in as the generated admin, and find every resource it created | 30–40 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Paperless as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, and see what `application_version` does and does not change in this module | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, see why one instance stays on for Paperless's background workers, learn what letting it sleep costs you, and split traffic between revisions | 30–40 min | Yes (more memory; the always-on instance is in the baseline) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL and put Google sign-in in front of Paperless | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reschedule the database backup, take one on demand, and see which file a restore actually reads | 20–30 min | Low | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Stage ordered SQL scripts in a bucket and have the module run them against the app database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Paperless with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Add buckets and a GCS Fuse mount without losing the media mount, and prove a stored document survives a new revision | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Find Paperless's database and credentials, see which settings really name them, and run an automatic password rotation end to end | 30–40 min | Low | None |
| [Lab 13](#lab-13--initialization-jobs--health-checks-group-13) | 13 | Extend the init-job chain without losing `db-init`, and see what `additional_services` can add (Tika, Gotenberg) | 20–25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read Paperless's probes, create an uptime check on a path that returns 200, and add a custom alert policy | 20 min | Small | None |
| [Lab 15](#lab-15--module-settings-group-15) | 15 | Set Paperless's time zone and OCR language, and learn which admin-user settings act only once | 15 min | No | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | See the one Redis variable Paperless reads, how setting `redis_auth` changes it, and why two Paperless deployments in one tenant share a queue | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Paperless from the RAD platform, sign in as its generated admin, and locate every
  resource it provisions.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Recognise the settings this module shows but does not use.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, Cloud SQL, Redis/NFS, Artifact Registry,
  and shared service accounts this module depends on). You do not need to deploy
  this yourself first — the platform automatically detects whether it already
  exists in the target project and provisions it before this module if not (see
  Task 1).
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Paperless-ngx (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the Paperless image in Cloud Build, creates the database password and the
   two Paperless secrets, creates the `media` bucket, runs the `db-init` job (it creates the role
   and the database and grants the role the `public` schema), and starts the service. On its
   first start Paperless runs its database migrations and creates the admin user before it
   answers; the startup probe allows up to about 11 minutes for that. First deploys take roughly
   **20–35 minutes** (Cloud SQL and the image build dominate; both are skipped when
   `Services_GCP` already provides the database and the image is cached).

3. When it completes, discover the resources with name-agnostic filters. `SERVICE_URL` is read
   from `PAPERLESS_URL`, because that is the address Paperless builds its links from and trusts
   for sign-in forms:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~paperless" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format=json | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print(next(x['value'] for x in e if x['name']=='PAPERLESS_URL'))")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

The baseline with defaults: 2 vCPU / 2 GiB, exactly one instance that stays on
(`min_instance_count = 1`, `max_instance_count = 1`) with CPU always allocated
(`cpu_always_allocated = true`), an HTTP startup
and liveness probe on `/`, the Cloud SQL socket at `/cloudsql`, the `media` bucket mounted at
`/usr/src/paperless/media`, the NFS share mounted at `/mnt/nfs` (Paperless stores nothing there;
it is mounted because the NFS VM also runs the Redis server Paperless uses), and
`PAPERLESS_REDIS` pointing at that Redis server.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The Google Cloud project ID into which all module resources are deployed. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment. Used as fallback when network discovery cannot determine the region. (e.g., 'us-central1') |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm Paperless is up:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/accounts/login/"   # expect 200
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                  # expect 302 (to the sign-in page)
   ```

   Both probes call `/`. In the GKE variant's record, `/` answered **302** to the sign-in page and
   `/accounts/login/` answered **200**; the same image runs here. One instance stays on
   by default, so a request after an idle period does not wait for a cold start.

2. Read the start-up wiring Paperless was given:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DB_HOST','DB_IP','DB_NAME','DB_USER','DB_PASSWORD','PAPERLESS_REDIS','NFS_SERVER_IP','PAPERLESS_URL','PAPERLESS_ADMIN_USER','PAPERLESS_ADMIN_PASSWORD','PAPERLESS_SECRET_KEY','PAPERLESS_MEDIA_ROOT','PAPERLESS_DATA_ROOT')})"
   ```

   Expected: `DB_HOST` is the Cloud SQL socket directory `/cloudsql/<project>:<region>:<instance>`
   and `DB_IP` the instance's private IP; `DB_NAME` and `DB_USER` are the tenant-prefixed names the
   foundation created (not `paperless`); `PAPERLESS_REDIS = redis://<NFS VM IP>:6379`, the same IP
   as `NFS_SERVER_IP`; `PAPERLESS_URL` is `https://<service>-<project-number>.<region>.run.app`;
   `PAPERLESS_ADMIN_USER = admin`; and `DB_PASSWORD`, `PAPERLESS_ADMIN_PASSWORD` and
   `PAPERLESS_SECRET_KEY` are secret references. The `PAPERLESS_DB*` variables Paperless actually
   reads are not in the revision: the start-up script sets them. When `DB_HOST` is a socket path
   it sets `PAPERLESS_DBHOST` to `DB_IP`, so on Cloud Run **Paperless connects to Cloud SQL over
   TCP to the private IP**, not through the mounted socket.

3. Sign in. Fetch the generated password and open `$SERVICE_URL` in a browser:

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~paperless-admin-password" --format="value(name)" --limit=1)"
   ```

   Sign in as `admin` with that password. Then upload a small PDF or image (**Documents → Upload**,
   or drag it onto the dashboard) and wait for it to appear in the document list — Lab 11 uses it
   to prove the media bucket persists. Processing happens in the background worker, which has
   CPU between requests with the defaults. If you changed `min_instance_count` or
   `cpu_always_allocated`, keep the page open until the document appears.

**Sign in through `$SERVICE_URL`.** Paperless derives its trusted origins for forms from
`PAPERLESS_URL`. Cloud Run also serves the service on a second address (the `status.url` form,
`https://<service>-<hash>-<region-code>.a.run.app`); a sign-in posted from that address, the load
balancer (Lab 10) or a custom domain can be refused with **403 CSRF verification failed** while
the pages themselves load. This follows from Django's origin check and was observed on the GKE
variant's record; it was not reproduced on this module.

4. See what else the baseline created:

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~paperless" --format="value(name)"
   # the DB password plus …-paperless-key and …-paperless-admin-password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   # gcs-$SERVICE-media and gcs-$SERVICE-backups
   ```

   **Do not rotate the `…-paperless-key` secret** casually: it is Paperless's Django
   `SECRET_KEY`; a new one signs every user out.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Paperless as its own least-privilege service account inside a shared project.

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
resource_labels              = { environment = "lab", team = "records" } # lowercase keys/values
dedicated_service_account_id = "paperless-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: paperless-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~paperless-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Paperless still starts under the new identity (secrets, DB, media bucket and Redis all reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/accounts/login/"   # expect 200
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
  it in a quiet period. Clearing it moves Paperless back to the shared account.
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

> **Objective:** change how Paperless is named on the platform, and see what a version change does and does not do in this module.

**You will:** change the display name and description and read them back · change
`application_version` and see that it re-tags the image without choosing the Paperless release ·
confirm which name must never change.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"paperless"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and secrets. Must be lowercase and contain no spaces. (e.g., 'paperless') |
| `display_name` | see `variables.tf` | Yes | Human-readable name for the application. Shown in the platform UI and monitoring dashboards. (e.g., 'Paperless-ngx Document Manager') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. |
| `application_version` | `"latest"` | Yes | Version tag applied to the container image. (e.g., '2.13.5', 'latest') |

**What each setting really does in this module.**

- `display_name` becomes the name of the deployment's Cloud Monitoring dashboard, and
  `description` the Cloud Run service's description.
- `application_version` becomes the image **tag** and the `APP_VERSION` variable, and a change
  triggers a build and a new revision. It does **not** choose the Paperless release: the Paperless
  configuration's Dockerfile reads a build argument named `APPLICATION_VERSION` for its `FROM`
  line, and the Paperless configuration passes no build arguments (`build_args = {}`), so the
  Dockerfile's own default, `latest`, is always used. Every build therefore starts from
  `ghcr.io/paperless-ngx/paperless-ngx:latest`, whatever you enter here, and a rebuild can move
  you to a newer Paperless release without warning.

#### Step 1 — Configure

```hcl
display_name = "Paperless (lab)"                  # free text, safe to change any time
description  = "Paperless lab walkthrough"
```

#### Step 2 — Apply

**Update** with advanced mode. The service description and the dashboard name update in place;
nothing is destroyed.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

The dashboard is under **Monitoring → Dashboards** with your display name.

#### Explore further

- Set `application_version = "2.13.5"` (any value) and apply. A build runs and a new revision
  rolls out with that tag, but the version Paperless reports (bottom of the sidebar, or
  `$SERVICE_URL/api/remote_version/` once signed in) is whatever release
  `ghcr.io/paperless-ngx/paperless-ngx:latest` was at build time. The build log's `FROM` step
  shows `ghcr.io/paperless-ngx/paperless-ngx:latest`.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the
  form does not warn. Both are embedded in every resource name, including the media bucket; a
  change creates a new service, database, bucket and secrets and orphans the old ones.
- Every rebuild may pick up a newer Paperless, whose migrations then run against your database on
  start. Take a backup (Lab 7) and copy the media bucket before any change that rebuilds the
  image.

#### Revert

```hcl
display_name = "Paperless-ngx - Document Management System"
description  = "Paperless-ngx - open-source document management system with OCR, full-text search, and automated tagging"
```

Leave `application_version` at `latest`, the default.

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Paperless correctly, understand why one instance stays on for its
> background workers, and roll out safely with traffic splitting.

**You will:** raise memory · check the always-on instance and its CPU setting · tag and split
traffic between revisions · see what scale-to-zero would do to document processing.
**Time:** 30–40 min · **Cost:** yes, for the extra memory; the baseline already bills one
2 vCPU instance around the clock · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only. |
| `cpu_limit` | `"2000m"` | Yes | CPU limit allocated to each container instance. OCR tasks are CPU-intensive; 2 vCPUs recommended for production. (e.g., '2000m') |
| `memory_limit` | `"2Gi"` | Yes | Memory limit allocated to each container instance. Paperless-ngx requires a minimum of 1Gi; 2Gi recommended. (e.g., '2Gi') |
| `cpu_always_allocated` | `true` | Yes | When true (the default here), the container keeps its CPU between requests (instance-based billing). Paperless reads uploaded and mailed documents (OCR) with a worker in the container, often for minutes after the upload, so it needs CPU without a request. Together with min_instance_count = 1 this costs one container around the clock. Set to false, with min_instance_count = 0, to pay only while the site is used; that work then waits for the next visit. |
| `min_instance_count` | `1` | Yes | Minimum number of containers that keep running. Default 1: Paperless reads uploaded and mailed documents (OCR) with a worker in the container, often for minutes after the upload, so without one that work stops while nobody uses the site. One container then runs, and is billed, around the clock. Set to 0, with cpu_always_allocated = false, to let the site sleep when idle: much cheaper, but that work waits for the next visit. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Maximum number of Cloud Run container instances. Acts as a cost ceiling. Must be >= min_instance_count. Default 1: every container runs Paperless's task scheduler, mail fetcher and folder consumer, so with more than one the same mail or document can be taken in more than once. Raise it only if you accept that. (e.g., 1) |
| `container_port` | `8000` | Yes | TCP port that the Paperless-ngx gunicorn server listens on inside the container. Defaults to 8000. |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment. Use 'gen2' (recommended) for GCS Fuse mount support required by Paperless-ngx document storage. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds for a single request. OCR on large documents can be slow; 300s or higher recommended. Valid range: 0–3600. (e.g., 300) |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar container, enabling secure Unix socket connections to Cloud SQL. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid Docker Hub / GHCR rate limits. |
| `traffic_split` | `[]` | Yes | Traffic allocation across Cloud Run revisions for canary or blue-green deployments. All entries must sum to 100. Leave empty to send all traffic to the latest revision. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. (e.g., 'http1' or 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. |

**Module-specific notes.** `cpu_limit`, `memory_limit`, `min_instance_count` and
`max_instance_count` reach the service through the Paperless configuration. Paperless's web
server listens on 8000 (`PAPERLESS_PORT`), so `container_port` must stay `8000`. The background
workers — OCR and indexing of new documents, scheduled tasks such as mail fetching and the
classifier training — run in the same container as the web server, so whatever starves the web
server between requests starves them too. `timeout_seconds` limits a single HTTP request; OCR
runs in the worker, not in the request.

#### Step 1 — Configure

```hcl
cpu_always_allocated = true      # the default: the background workers keep running between requests
min_instance_count   = 1         # the default: uploads are processed while nobody is browsing
max_instance_count   = 1         # the default, one instance: see "Watch out for"
memory_limit         = "4Gi"     # headroom for OCR on large scans
traffic_split        = []
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes, plus
Paperless's start-up.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling"
```

Expected: `memory: 4Gi`, `minScale: '1'`, `maxScale: '1'` and `cpu-throttling: 'false'`. The
first request after a long idle period does not wait for a cold start:

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/accounts/login/"
```

**See the workers run.** Upload a document and watch the worker pick it up; its log lines appear
in the service log alongside the web server's:

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
  | grep -i -E "celery|consum|redis"
```

The exact wording depends on the Paperless release; look for the Celery worker connecting to
Redis and a consumption task for your file.

#### Explore further

- **Traffic splitting / canary.** List revisions, then send 10 % to the newest and keep 90 % on
  the previous one:

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Verify with `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"`.
  Signing in through a tag URL may be refused with 403: only `$SERVICE_URL` is trusted for forms.
- **The scale-to-zero trade-off.** Set `min_instance_count = 0` and `cpu_always_allocated = false` to
  pay for Cloud Run only while the site is used. A document you upload is then stored at once, but OCR
  and indexing run only while an instance is up and has CPU, so they wait for the next visit. The
  defaults avoid that, and they belong together: `cpu_always_allocated = true` applies only while an
  instance exists, so it needs `min_instance_count >= 1` too.
- Try `min_instance_count = 3` with `max_instance_count = 2` to see the plan-time validation.

#### Watch out for

- `cpu_always_allocated = true` with `min_instance_count = 1`, the default, bills a full 2 vCPU instance 24/7.
- **One instance is the default (`max_instance_count = 1`), for a reason.** Every
  instance runs its own web server, Celery worker, task scheduler, mail fetcher and folder
  consumer against the same Redis queue and database, so with more than one the same mail or
  document can be taken in more than once. Paperless also keeps its search index and classifier model under
  `PAPERLESS_DATA_ROOT` (`/usr/src/paperless/data`), which in this module is on each instance's
  own container disk, not shared storage. From the code, a document indexed on one instance is
  therefore not in another instance's index, and every new instance starts without one. This was
  not measured. Raise `max_instance_count` only if you accept both.
- `memory_limit` must stay at or above 512Mi (gen2 Cloud Run's floor); the module's own guidance
  is at least 1Gi for Paperless and 2Gi recommended. OCR on large, many-page scans needs more.
- `min_instance_count = 1` is what makes the uptime check in Lab 14 possible.

#### Revert

```hcl
cpu_always_allocated = true
min_instance_count   = 1
max_instance_count   = 1
memory_limit         = "2Gi"
traffic_split        = []
```

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Paperless's `run.app` URL and require a Google
> sign-in before anyone sees the Paperless login page.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the
Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Controls which traffic sources can reach the Cloud Run service. Use 'all' for public access. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Controls which outbound traffic is routed through the VPC. |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy to require Google identity authentication before accessing Paperless-ngx. |
| `iap_authorized_users` | `[]` | Yes | Individual users granted access through IAP. Only applies when enable_iap is true. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. Only applies when enable_iap is true. |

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
curl -s "$SERVICE_URL/accounts/login/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/accounts/login/` returns 200.

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/accounts/login/"`
  now returns **403**, while a browser signed in as an authorised user reaches the Paperless login.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Paperless reachable by
  nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Paperless's outbound calls (fetching mail from an IMAP
  server, calls to other systems) through Cloud NAT. Check the service still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; Paperless's own 404 page =
  wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a sign-in in front of Paperless; Paperless still requires its own login behind it, and API
  clients using a Paperless token must now also pass IAP.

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
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected at runtime. Use for non-sensitive Paperless-ngx configuration. (e.g., &#123; PAPERLESS_OCR_LANGUAGE = "deu+eng" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of env var name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created before proceeding. Valid range: 0–300. (e.g., 30) |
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
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression defining when the automated database backup job runs. Leave empty to disable. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. |
| `backup_source` | `"gcs"` | **No** | Source system for backup file import: 'gcs' or 'gdrive'. |
| `backup_format` | `"sql"` | Yes | Format of the backup file to import. |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

**There is no sample dump for Paperless.** `backup_file` names a file inside
`gs://gcs-$SERVICE-backups/`, and nothing stages one, so turning on `enable_backup_import` without
uploading a dump first gives an import job with no file to read. The restore itself was not run
on this module.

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

Expect the new schedule, a single lifecycle rule that only clears `unfinished-backups/`
after 2 days (the 21 days are applied by the backup job: from its next run it removes
archives in `backups/` older than that and keeps the newest three), and a new dump file in
the backups bucket after the export.

#### Explore further

- Trigger the scheduled path instead of the job: `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restoring (read from the code, not run on this module).** A backup goes only into an **empty** database; on a site that has data the import stops and changes nothing. So make a second deployment with another `application_name` and `deploy_application = false`, and copy the backup file into its backups bucket. Then update that deployment with `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (the file name only) and `backup_format = "auto"`. Check the result, then set `enable_backup_import = false`.

#### Watch out for

- The database dump does not include the documents themselves: originals, archived PDFs and
  thumbnails are objects in `gs://gcs-$SERVICE-media`. Copy that bucket too for a complete
  backup, and keep the two from the same moment.
- A dump from a newer Paperless release than the one running may not load; Paperless migrations
  only go forward.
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
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger for automated deployment on code push. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository to connect to Cloud Build. (e.g., 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Yes | GitHub Personal Access Token for Cloud Build authentication. Required when enable_cicd_trigger is true. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. Mutually exclusive with github_token. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced configuration for the Cloud Build trigger. |
| `enable_cloud_deploy` | `false` | **No** | Switches CI/CD to a managed Google Cloud Deploy pipeline. Requires enable_cicd_trigger = true. |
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
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket holding your `.sql` files. This lab uses the backups bucket, `gcs-$SERVICE-backups`, which always exists.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket against the application database after provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | Name of the GCS bucket containing the SQL scripts (without gs:// prefix). |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket from which SQL scripts are executed. |
| `custom_sql_scripts_use_root` | `false` | Yes | Executes custom SQL scripts as the root database user. |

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

- Every `.sql` under the prefix runs, on every apply where the job executes — write idempotent scripts (`IF NOT EXISTS`).
- `use_root = true` runs arbitrary SQL with instance-wide privileges on a **shared** instance.
- Do not change Paperless's own tables this way: Paperless's migrations own that schema, and
  its search index would not see the change. Use the web UI or the REST API for data.

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket/path; apply. Delete the staged files: `gcloud storage rm "gs://gcs-$SERVICE-backups/sqlscripts/**"`. The `lab_order` table stays in the database.

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Paperless behind a global HTTPS load balancer with a web application firewall,
> optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Paperless on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
on CDN.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor WAF fronted by a Global HTTPS Load Balancer. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted for administrative access. (e.g., ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | List of custom domain names to associate with the load balancer. Only used when enable_cloud_armor is true. |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer. Only used when enable_cloud_armor is true. |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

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

# Paperless through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/accounts/login/"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/accounts/login/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/accounts/login/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/accounts/login/"                   # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**.

#### Explore further

- **Custom domain:** create an `A` record for `paperless.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["paperless.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/accounts/login/" | grep -i location`.
- Check CDN hits with `curl -sI "https://$LB_HOST/static/<a file>" | grep -i -E "age|cache"` on
  repeated requests; take a real file name under `/static/` from the sign-in page's source.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- **Sign-in on the new hostname may fail with 403 CSRF verification failed** — the pages load,
  but form posts are refused, because Paperless derives its trusted origins from `PAPERLESS_URL`,
  which names only the `run.app` URL. Paperless documents `PAPERLESS_CSRF_TRUSTED_ORIGINS` (a
  comma-separated list) for extra origins; add it in `environment_variables` (Lab 6) as
  `PAPERLESS_CSRF_TRUSTED_ORIGINS = "https://<LB_HOST or your domain>"`. Neither the failure nor
  this override was tested on this module.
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

> **Objective:** find where Paperless keeps its files, add a bucket and a second GCS Fuse mount
> without losing the media mount, and prove a stored document survives a new revision.

**You will:** read the media mount · add a bucket and a mount (restating the media mount) · force
a new revision and read the document back · see why NFS stays on, and what is still on the
container's disk.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the document you uploaded
in Task 2. The two CMEK options create a KMS key ring and keys; they were not exercised in the
reference test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | `[]` | **No** | List of additional GCS buckets to provision. The Paperless-ngx media bucket is created automatically. |
| `enable_nfs` | `true` | **No** | Provisions a shared network folder (NFS) and mounts it into the Cloud Run service. Required when enable_redis is true and no external redis_host is provided. Requires gen2 execution environment. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/mnt/nfs') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover or create one. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM created when no existing NFS server is found. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |
| `gcs_volumes` | `[]` | **No** | GCS buckets to mount as filesystem volumes via GCS Fuse. A default media volume is auto-mounted at /usr/src/paperless/media for persistent document storage. Requires gen2 execution environment. Your own entries are added to it. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and enables CMEK encryption on all storage buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables at-rest encryption of container images with a customer-managed key. |

**Where Paperless keeps its data.** Document metadata, tags and users are in PostgreSQL. The
documents themselves — originals, archived PDFs and thumbnails — go to Paperless's media root,
`/usr/src/paperless/media`, which the Paperless configuration mounts from the
`gcs-$SERVICE-media` bucket with GCS Fuse (as uid/gid 1000, the user Paperless runs as). Two
other Paperless directories are **on the container's own disk** and do not survive an instance:
the data root `/usr/src/paperless/data` (search index, classifier model, logs) and the
consumption directory `/usr/src/paperless/consume`. The module's own comment says the data root
is rebuilt on start; that was not measured. The NFS share at `nfs_mount_path` holds nothing of
Paperless's: it is mounted because `enable_redis` uses the Redis server that runs on the same NFS
VM.

**The media mount stays when you list your own `gcs_volumes`.** Your entries are added to it. Only an
entry with `mount_path = "/usr/src/paperless/media"` takes its place. (Read from the code; not re-run.)

#### Step 1 — Configure

```hcl
storage_buckets = [
  { name_suffix = "exports", storage_class = "STANDARD" },   # added to the module's media bucket
]
gcs_volumes = [
  { name = "exports", bucket_name = "", mount_path = "/mnt/exports", readonly = false },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-exports` and rolls a new revision with both mounts. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /usr/src/paperless/media, gcs-$SERVICE-exports at /mnt/exports,
# the NFS volume at /mnt/nfs and /cloudsql
gcloud storage ls -r "gs://gcs-$SERVICE-media/" | head      # your Task 2 document (documents/originals/…)
```

**Write-restart-read.** The document from Task 2 is already in the bucket. Force a new revision
and open the document in Paperless again — the preview and the download still work:

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage ls -r "gs://gcs-$SERVICE-media/" | head      # the objects are still there
```

The next **Update** removes `LAB_RESTART` again; that is harmless. This persistence was not
measured on this module; the mount mechanism is the one verified on `Odoo_CloudRun`.

#### Explore further

- Search for a word from your document after the restart. If the new instance's search index is
  empty or stale, that is the data root on the container's disk (above), not lost documents.
- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(default_kms_key)"`.

#### Watch out for

- **Do not put a volume of your own at `/usr/src/paperless/media`** unless its bucket holds the files: it takes
  the place of the media mount, and it needs the options `uid=1000` and `gid=1000`, because Paperless runs as
  uid 1000 and must write there.
- **Do not drop files into the consumption directory and expect them to stay:** it is on the
  container's disk. Upload through the web UI or the API instead.
- **Do not turn `enable_nfs` off while `enable_redis` is on and `redis_host` is empty:** Redis is
  on the NFS VM, and Paperless's task queue needs it. An empty `/mnt/nfs` is expected here and is
  not evidence the share is unused.
- The `media` bucket exists whatever you pass in `storage_buckets`. A bucket you add and later
  remove from the list is deleted with its contents (`force_destroy` defaults to true).

#### Revert

```hcl
storage_buckets = []
gcs_volumes     = []
```

The Paperless configuration's media mount comes back on its own; `gcs-$SERVICE-exports` is
deleted.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** find Paperless's database identity, see which settings really name it, and rotate its password automatically without breaking Paperless.

**You will:** read the database name, user and host from the revision · confirm which variables
are inert · enable automatic password rotation and run it end to end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine. Paperless-ngx requires PostgreSQL. |
| `db_name` | `"paperless"` | Yes | Name of the PostgreSQL database to create for Paperless-ngx. (e.g., 'paperless') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"paperless"` | Yes | Username of the PostgreSQL user created for Paperless-ngx. (e.g., 'paperless') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database user password. Valid range: 16–64. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. Requires secret_rotation_period to be set. |
| `rotation_propagation_delay_sec` | `90` | Yes | Number of seconds to wait after a database password rotation before restarting the Cloud Run service. (e.g., 90) |

**`db_name` and `db_user` do not name anything.** The Paperless configuration passes them on, but
the foundation always creates the database and user under names derived from the service name
(`$SERVICE`, hyphens become underscores) and injects those as `DB_NAME` and `DB_USER`; the
start-up script copies them into `PAPERLESS_DBNAME` and `PAPERLESS_DBUSER`. Leave both at their
defaults. Paperless needs no aliases: the start-up script does the mapping. The one alias variable
this module forwards, `db_password_env_var_name` (Appendix), only adds a second copy of the
password under another name.

**How Paperless reaches the database on Cloud Run.** The socket is mounted at `/cloudsql`, but
the start-up script sets `PAPERLESS_DBHOST` to `DB_IP` whenever `DB_HOST` is a socket path, so
Paperless connects over TCP to the instance's private IP on port 5432.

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
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|DB_NAME|DB_USER|DB_PASSWORD"
```

Expect `DB_HOST = /cloudsql/<project>:<region>:<instance>`, `DB_IP` = the private IP, `DB_NAME`
and `DB_USER` equal to the service name with underscores, and `DB_PASSWORD` as a secret
reference. Now rotate:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Expect a rotation-complete line, a new `ENABLED` version and the previous one `DISABLED`.
Paperless reads the password when an instance starts. Force a fresh instance (apply an **Update**
with a harmless change such as `environment_variables = { ROTATION_CHECK = "1" }`), sign in, and
open the document list — that reads the database. Check the log for connection errors:

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 | grep -i -E "password authentication|OperationalError"
```

#### Explore further

- Set `db_name = "labdb"` and apply: no `labdb` database appears and `DB_NAME` is unchanged.

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** It writes a
  new password to Secret Manager while the database still holds the old one. Recover by
  re-running the idempotent database job:
  `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`.
- **Do not change `database_type`.** Paperless is configured for PostgreSQL here
  (`PAPERLESS_DBENGINE = postgresql`).

#### Revert

Set `enable_auto_password_rotation = false` and apply. The rotation job, dispatcher, trigger and
rotator account are removed; the database keeps the most recent password.

---

### Lab 13 — Initialization Jobs & Health Checks (Group 13)

> **Objective:** add your own one-time jobs around Paperless next to the module's built-in `db-init` job, and see what `additional_services` adds.

**You will:** chain your own job after the built-in `db-init` job · read both executions in
order · understand `additional_services` and the Tika/Gotenberg option it is described for.
**Time:** 20–25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during or after deployment to initialise the application. |
| `additional_services` | `[]` | Yes | List of additional Cloud Run services to deploy alongside Paperless-ngx. Use to add Gotenberg (document conversion) or Tika (content extraction). |

**What the module runs by default.** One job, `db-init` (image `postgres:15-alpine`, script
`db-init.sh` from the Paperless configuration). It waits for PostgreSQL, creates or updates the
role with the current password, creates the database owned by that role, and grants the role the
`public` schema; it runs on every apply. Paperless's own migrations and the admin user are not
init jobs: the image runs them each time an instance starts. Before 2026-11-18 the Cloud Run
wrapper did not forward `initialization_jobs`, and the foundation's same-named placeholder ran
instead; the reused baseline predates the fix (see *What was tested*).

**`additional_services`** adds separate Cloud Run services next to Paperless. The Paperless
configuration defines none (`PAPERLESS_TIKA_ENABLED = false`), and Paperless's workers are not
one: they run inside the main container. The variable's description suggests Apache Tika and
Gotenberg, which Paperless can use to take in Office documents and e-mails; using them also needs
`PAPERLESS_TIKA_ENABLED`, `PAPERLESS_TIKA_ENDPOINT` and `PAPERLESS_TIKA_GOTENBERG_ENDPOINT` set to
those services' URLs in `environment_variables` (Lab 6). That combination was not tested on this
module. The foundation behaviour for caller-supplied services is verified on `App_CloudRun`; on
Cloud Run, a sibling with internal ingress is reached only with `vpc_egress_setting =
"ALL_TRAFFIC"` (Lab 5).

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
```

#### Step 2 — Apply

Creates `$SERVICE-lab-marker` and runs the chain in order. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Creating|Granting|DB Init complete"
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"
```

Expected: both jobs succeeded and `lab-marker` completed after `db-init`; the `db-init` log
contains Paperless's own lines (`Creating User …`, `PostgreSQL DB Init complete.`), not
`Sample DB Init complete`.

#### Explore further

- Set `execute_on_apply = false` on `lab-marker`: the job is still created, but the apply no
  longer runs it; run it with
  `gcloud run jobs execute "$SERVICE-lab-marker" --project="$PROJECT" --region="$REGION" --wait`.

#### Watch out for

- Jobs you list in `initialization_jobs` run **alongside** the built-in `db-init`. A job with the same name **replaces** the built-in one, so it must do the same work.
- `script_path` is resolved from the foundation's module directory, as shown.
- Cloud Run Jobs need at least 1 vCPU / 512Mi.

#### Revert

```hcl
initialization_jobs = []
additional_services = []
```

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** understand how Paperless's probes are set up, get an uptime check that pages you, and add your own metric alert.

**You will:** read the live probes · see which probe variables are live · create an uptime check
on `/accounts/login/` · add a request-volume alert.
**Time:** 20 min · **Cost:** small (an uptime check) · **Prerequisites:**
`min_instance_count >= 1` (the default) for the uptime check, and `support_users` (Lab 2) for notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. Paperless-ngx serves the login page at '/'. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 60, timeout_seconds = 10, period_seconds = 10, failure_threshold = 60 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 60, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Alternative startup probe configuration. |
| `health_check_config` | see `variables.tf` | Yes | Alternative liveness probe configuration. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Cloud Monitoring uptime check for Paperless-ngx. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

**Which probe settings are live.** `startup_probe` and `liveness_probe` reach the service through
the Paperless configuration. `startup_probe_config` and `health_check_config` are **not used** in
this module. The defaults are HTTP probes on `/`, which redirects to the sign-in page: the startup
probe starts after 60 seconds and allows 60 failures 10 seconds apart (about 11 minutes, for
first-start migrations); the liveness probe runs every 30 seconds. The baseline deployed with
these probes. An uptime check is stricter than a probe and goes through Cloud Run's front end, so
give it `/accounts/login/`, which answers **200** (GKE variant's record).

#### Step 1 — Configure

```hcl
min_instance_count  = 1      # the default; a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/accounts/login/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "paperless-request-volume"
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

Expected: both probes on `/`; an uptime check `$SERVICE-uptime-check` on `/accounts/login/`; a
policy `$SERVICE-paperless-request-volume`.

#### Explore further

- Set `min_instance_count = 0` and re-apply: the uptime check is removed, deliberately.
- Edit `startup_probe_config` and watch nothing change on the revision.

#### Watch out for

- Keep the startup probe window long: a Paperless upgrade (Lab 3) can spend minutes in
  migrations, and a revision that never passes keeps traffic on the previous one.
- Probe a path that needs no sign-in. `/accounts/login/` is public; most other pages redirect to
  it, and the API answers 401 without a token.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 15 — Module settings (Group 15)

> **Objective:** set Paperless's time zone and OCR language, and learn which of the admin-user settings act only once.

**You will:** change the time zone and OCR language and read them back · see that the admin-user
settings act only on first start · create a second admin through `admin_user`.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `time_zone` | `"UTC"` | Yes | Timezone for Paperless-ngx document timestamps and scheduled tasks. Use a valid TZ identifier. (e.g., 'UTC', 'Europe/London', 'America/New_York') |
| `ocr_language` | `"eng"` | Yes | Primary OCR language for Tesseract. Use ISO 639-2/T code. Combine multiple with '+'. (e.g., 'eng', 'deu', 'fra+eng') |
| `admin_user` | `"admin"` | Yes | Username for the automatically created Paperless-ngx admin account on first startup. (e.g., 'admin') |
| `admin_email` | `"admin@example.com"` | Yes | Email address for the automatically created Paperless-ngx admin account. (e.g., 'admin@example.com') |

**What each setting really does.**

- `time_zone` becomes `PAPERLESS_TIME_ZONE`, the zone Paperless uses for document dates and its
  scheduled tasks; it takes effect on the next revision.
- `ocr_language` becomes `PAPERLESS_OCR_LANGUAGE`, the Tesseract language(s) OCR uses for new
  documents. It does not re-OCR documents already stored. A language whose Tesseract data is not
  in the image cannot be used; Paperless documents a separate `PAPERLESS_OCR_LANGUAGES` variable
  that installs extra language packs when the container starts (set it in
  `environment_variables`, Lab 6). That was not tested on this module.
- `admin_user` and `admin_email` become `PAPERLESS_ADMIN_USER` and `PAPERLESS_ADMIN_MAIL`; the
  password is the generated `PAPERLESS_ADMIN_PASSWORD` secret. On start the image creates a
  superuser with that name and password **only if no user with that name exists**. Changing
  `admin_email` later therefore changes nothing for an existing user, and changing `admin_user`
  creates an **additional** superuser with the same generated password; the old one is not
  renamed or removed.
- The generated password stays in Secret Manager. Changing it in Paperless's own settings is the
  right way to change it; the secret is then out of date.

#### Step 1 — Configure

```hcl
time_zone    = "Europe/London"
ocr_language = "deu+eng"            # German and English
admin_user   = "labadmin"
admin_email  = "<your-admin-email>"
```

#### Step 2 — Apply

**Update**. A new revision with the new values (~3 min).

#### Step 3 — Verify

*Not verified on any module:* these four settings are Paperless's own and were not exercised in a reference test.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" \
  | grep -A1 -E "PAPERLESS_TIME_ZONE|PAPERLESS_OCR_LANGUAGE|PAPERLESS_ADMIN_USER|PAPERLESS_ADMIN_MAIL"
```

Expect `PAPERLESS_TIME_ZONE = Europe/London`, `PAPERLESS_OCR_LANGUAGE = deu+eng` and
`PAPERLESS_ADMIN_USER = labadmin`. Sign in as `labadmin` with the same generated password as
`admin`; both accounts now exist (**Settings → Users & Groups**). Upload a German document and
check its content tab for recognised text.

#### Explore further

- Change only `admin_email` back and forth: nothing changes for the existing users.

#### Watch out for

- Remove admin users you no longer need in Paperless itself; the module never deletes one.
- `time_zone` must be a valid IANA zone name, and `ocr_language` must name languages the image
  can use; a wrong value can stop Paperless from starting or make OCR fail on every document.
  A revision that never becomes ready does not receive traffic.

#### Revert

```hcl
time_zone    = "UTC"
ocr_language = "eng"
admin_user   = "admin"
admin_email  = "admin@example.com"
```

Delete the `labadmin` user in Paperless if you no longer need it.

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** see the Redis setting Paperless actually reads, how setting a password changes it, and why two Paperless deployments in one tenant would share a queue.

**You will:** read the injected Redis variables · see which one Paperless uses · read what
`redis_auth` adds and removes.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `true` | **No** | Enables Redis as the Paperless-ngx Celery task broker and result backend. Required for background document processing. When true and no redis_host is provided, defaults to the NFS server IP. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server. Leave blank to default to the NFS server IP. Override with a Memorystore instance for production. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | TCP port of the Redis server. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if authentication is not required. Treated as sensitive. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**What Paperless uses.** Paperless's Celery workers use Redis as their broker and result store,
so background processing does not work without it. Paperless reads one variable,
`PAPERLESS_REDIS`. The Paperless configuration builds it as `redis://<host>:<port>`, where the
host is `redis_host` or, when that is empty, the NFS VM (the foundation fills in its address at
deploy time). `REDIS_HOST`, `REDIS_PORT` and `REDIS_URL`, which the foundation also injects, are
not read by Paperless.

**One Paperless per tenant.** Measured 2026-11-18 on a test tenant: Paperless's Celery uses the
tenant's **shared** Redis, database 0, with the default queue name `celery`
(`_kombu.binding.celery`). Two Paperless deployments in one tenant would therefore share one task
queue, and a worker of one could pick up the other's tasks. The module has no setting that
separates them. Keep one Paperless deployment per tenant, or give a second one its own Redis
server with `redis_host`.

#### Step 1 — Configure

Read the variables first; nothing needs to change for that. To see the password path, set
`redis_auth` — but only together with a `redis_host` that really has that password:

```hcl
enable_redis = true
redis_host   = "<your-redis-ip>"        # a Redis server on the same VPC that requires a password
redis_auth   = "<its-password>"
```

The shared NFS VM's Redis has no password, so on the shared server read the table below instead
of applying it.

#### Step 2 — Apply

**Update**. Creates the Redis password secrets and a new revision (~2 min).

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 -E "REDIS|NFS_SERVER_IP"
```

| `redis_auth` | Injected |
|---|---|
| `""` (baseline) | `PAPERLESS_REDIS = redis://<NFS VM IP>:6379` as plain text; also `REDIS_HOST`, `REDIS_PORT` and `REDIS_URL`, which Paperless ignores |
| set | `PAPERLESS_REDIS` as a secret reference (`…-paperless-redis-url`, the URL with the password in it); `REDIS_HOST`, `REDIS_PORT`, and `REDIS_AUTH` as a secret reference — **no `REDIS_URL`** |

`REDIS_HOST` equals `NFS_SERVER_IP` when `redis_host` is empty.

#### Explore further

- Set `enable_redis = true`, `redis_host = ""` and `enable_nfs = false` in a project with no
  discoverable NFS server: the plan fails, because there is no host to fall back to.

#### Watch out for

- **Set `redis_auth` only together with `redis_host`.** With `redis_host` empty, the secret URL
  keeps a `$(NFS_SERVER_IP)` placeholder (the foundation fills placeholders only in plain
  variables), and the start-up script rebuilds the URL from `NFS_SERVER_IP` without the password.
  The shared NFS VM's Redis needs no password, so this only matters for a password-protected Redis
  on that VM.
- `redis_port` and `redis_auth` describe the server; they do not change it.
- Do not set `enable_redis = false`: Paperless's background workers need Redis, and documents
  would no longer be processed.

#### Revert

```hcl
redis_host = ""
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
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. |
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
  If you supplied `initialization_jobs` without `db-init`, the database setup no longer runs.
- **App lost its Redis URL:** setting `redis_auth` withdraws `REDIS_URL` (Lab 21).
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use a path the app serves (Lab 14). No uptime check at all: `min_instance_count` is 0, so the service scales to zero.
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

### Paperless-specific notes

- **Day 2 — upgrades.** The image is always built from
  `ghcr.io/paperless-ngx/paperless-ngx:latest` (Lab 3), so any rebuild can upgrade Paperless,
  and its migrations run on the next start. Take a database backup (Lab 7) and copy the media
  bucket first.
- **Day 2 — background processing.** With the defaults one instance stays on, so OCR and indexing
  of new documents, mail fetching and other scheduled tasks run on an idle site. With
  `min_instance_count = 0` they run only while an instance is up and has CPU (Lab 4).
- **Day 2 — one Paperless per tenant.** A second Paperless deployment in the same tenant would
  share the first one's Celery queue on the shared Redis (Lab 21).
- **Troubleshoot — documents uploaded but never processed.** Read the service log for the Celery
  worker and Redis connection lines (Lab 4), check `PAPERLESS_REDIS` (Lab 21), and remember that
  with `min_instance_count = 0` nothing runs between requests.
- **Troubleshoot — 403 CSRF verification failed at sign-in.** You are on an address other than
  `PAPERLESS_URL` (Task 2, Lab 10).
- **Troubleshoot — `password authentication failed` on start-up.** Read the latest
  `$SERVICE-db-init` execution log (Lab 13). If it contains `Sample DB Init complete`, the
  deployment last applied before the wrapper forwarded `initialization_jobs`; apply an **Update**
  to run Paperless's own script.
- **Troubleshoot — documents disappear.** Check the media mount is still on
  `/usr/src/paperless/media` (Lab 11); an entry of your own in
  `gcs_volumes` at the same path takes its place. Files dropped
  into the consumption directory are on the container's disk and are lost with the instance.
- **Tear down.** Deleting the deployment deletes the media bucket and every stored document; copy
  it first if you need the files.


## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. |
| `module_documentation` | `"https://docs.paperless-ngx.com"` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Used by the platform to enforce deployment ordering. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Used for documentation and platform service visibility. Metadata only. |
| `credit_cost` | `110` | **No** | Number of platform credits consumed when this module is deployed. Used by the platform billing system. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. If true, users must have sufficient credits to deploy this module. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Set to true to make it publicly listed in the catalogue; false restricts it to authorised users only. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources in the destination project. Needs the Editor role and the few admin roles that RAD's set-up script grants in the target project; Owner is not required. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for Binary Authorization policy. |
| `max_revisions_to_retain` | `7` | Yes | Maximum number of Cloud Run revisions to keep after each deployment. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs triggered by Cloud Scheduler. |
| `additional_containers` | `[]` | Yes | In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). Use for sidecars the app must reach over a non-HTTP/loopback protocol that Cloud Run service-to-service cannot carry, e.g. a MongoDB the app connects to at 127.0.0.1:27017. The main (ingress) container starts after every sidecar whose startup_tcp_port is set. mount_nfs mounts the shared Filestore volume (requires enable_nfs=true) at nfs_mount_path, e.g. for a database data dir. Example: [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `application_database_name` | `"crappdb"` | Yes | **Inert.** The database is always named after `$SERVICE` (hyphens → underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inert.** The user is always named after `$SERVICE`. |
| `application_description` | see `variables.tf` | Yes | Description recorded on the Cloud Run service. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Human-readable name for the platform UI and dashboards. |
| `container_build_config` | see `variables.tf` | Yes | Dockerfile path/content, context, `build_args`, target repo, `base_image` for the custom build. |
| `container_image` | `""` | Yes | Image URI for `prebuilt` (required then — plan-time check), or the mirroring source. |
| `container_image_source` | `"custom"` | Yes | `custom` builds the Paperless image with Cloud Build; `prebuilt` deploys `container_image` as-is. |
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
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Paperless as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, and see what `application_version` does and does not change in this module |
| Lab 4 — Runtime & Scaling | Size CPU/memory, see why one instance stays on for Paperless's background workers, learn what letting it sleep costs you, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of Paperless |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | Reschedule the database backup, take one on demand, and see which file a restore actually reads |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against the app database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Paperless with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | Add buckets and a GCS Fuse mount without losing the media mount, and prove a stored document survives a new revision |
| Lab 12 — Database Backend | Find Paperless's database and credentials, see which settings really name them, and run an automatic password rotation end to end |
| Lab 13 — Initialization Jobs & Health Checks | Extend the init-job chain without losing `db-init`, and see what `additional_services` can add (Tika, Gotenberg) |
| Lab 14 — Observability & Health | Read Paperless's probes, create an uptime check on a path that returns 200, and add a custom alert policy |
| Lab 15 — Module settings | Set Paperless's time zone and OCR language, and learn which admin-user settings act only once |
| Lab 21 — Redis Cache | See the one Redis variable Paperless reads, how setting `redis_auth` changes it, and why two Paperless deployments in one tenant share a queue |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
