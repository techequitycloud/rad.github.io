---
title: "Superset on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Superset on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Superset on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Superset_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the image
build, Cloud SQL and the two initialisation jobs; each feature lab 10–40 minutes; every lab end to
end about 7–8 hours.

Apache Superset is an open-source data exploration and visualisation platform: SQL Lab, charts
and dashboards on top of the databases you connect to it. The **Superset on Cloud Run** module
deploys it as a Cloud Run v2 service (gen2) listening on port **8088**, with its own metadata
database in Cloud SQL for PostgreSQL 15. It is a thin wrapper. The Superset-specific pieces come
from the shared Superset application configuration:

- a **custom image** built with Cloud Build from `FROM apache/superset:<application_version>` (default
  `latest`, which means `6.1.0`), which adds the `psycopg2-binary` PostgreSQL driver (the lean upstream image ships none), a
  `superset_config.py` and an entrypoint. The entrypoint builds `SQLALCHEMY_DATABASE_URI` from
  the platform's `DB_*` variables — a Unix-socket URI when `DB_HOST` is the `/cloudsql/…` path,
  TCP otherwise — and starts Gunicorn with 4 workers × 20 threads;
- two generated secrets: `SUPERSET_SECRET_KEY` (Flask's session-signing key, also used to encrypt
  the passwords of databases you connect) and the first admin's password;
- two initialisation jobs: `db-init` (`postgres:15-alpine`) creates the database role and
  database, then `app-init` (the Superset image) runs `superset db upgrade`, creates the `admin`
  user and runs `superset init`;
- a `data` bucket (`gcs-<service>-data`) that Superset itself never reads or writes.

Everything else — networking, secrets, jobs, backups, security and monitoring — comes from the
App_CloudRun foundation. All of Superset's state (users, dashboards, charts, saved queries,
connection definitions) lives in the PostgreSQL metadata database. Redis is **off** by default
(`enable_redis = false`); Superset then caches in each instance's memory and the container runs only
the Gunicorn web server. With Redis on (Lab 21) each container also runs a Celery worker, which
takes asynchronous SQL Lab queries, thumbnails and cache warming from the queue. Alerts & Reports
are not available in either case: they need a browser, which the image does not have, and there is
no beat process.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not
Superset's charting features. It is many labs in one: everyone deploys and verifies a baseline,
then you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  the first sign-in as the `admin` user. Everyone does this.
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
| Task 1 | 1 | Deploy Superset with defaults, sign in as `admin`, and find every resource it created | 45–60 min | Baseline (one warm instance) | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Superset as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, add a second warm instance, see why Superset needs no always-on CPU here, and split traffic between revisions | 30–40 min | Yes (larger / extra instance) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL and put Google sign-in in front of Superset | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reschedule the metadata-database backup, take one on demand, and see what a restore reads | 20–30 min | Low | A dump of your own to restore (optional) |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Stage ordered SQL scripts in a bucket and have the module run them against the app database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Superset with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Add buckets and a GCS Fuse mount, and prove a dashboard survives a new revision because it lives in PostgreSQL | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Find Superset's metadata database and credentials, add env-var aliases, rotate the password automatically, and add your own init job without losing Superset's | 30–40 min | Low | None |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Add a scheduled Cloud Run Job that checks Superset's health endpoint on a schedule | 20 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Tune Superset's probes (and see which probe fields are live), create an uptime check and a custom alert policy | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Turn on Redis for Superset's caches, see which variables it reads, and how several sites share the tenant's Redis | 15–20 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Superset from the RAD platform, sign in as its first administrator, and locate every
  resource it provisions.
- Explain where Superset keeps its state, which secret holds the first admin password, and
  what the two initialisation jobs do.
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
- `curl` and `python3` on your workstation.

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
export PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format="value(projectNumber)")
```

`SERVICE`, `SERVICE_URL` and the secret names are discovered after the deploy (Task 1). The
service is named `superset` + `tenant_id` + an 8-character hash (for example
`supersetdemo1a2b3c4d`), and the database, its user, the jobs and the buckets are named after it.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Superset (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the Superset image with Cloud Build, creates the database password,
   `SUPERSET_SECRET_KEY` and admin password secrets, runs `db-init` (database role and database) and then
   `app-init` (`superset db upgrade`, `superset fab create-admin`, `superset init`), and starts
   the service. On Cloud Run the init jobs finish before the service is created. First deploys
   take roughly **25–40 minutes** (Cloud SQL and the image build dominate; both are shorter when
   `Services_GCP` already provides the database and the base image is cached).

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~superset" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   KEY_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~superset-key" --format="value(name)" --limit=1)
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~superset-admin-password" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   echo "DB secret: $DB_SECRET"; echo "Key secret: $KEY_SECRET"; echo "Admin secret: $ADMIN_SECRET"; echo "SQL: $SQL_INSTANCE"
   ```

The baseline with defaults: 2 vCPU / 2 GiB (`container_resources`), **one warm instance**
(`min_instance_count = 1`, because Superset takes 30–60 s to start) and at most 5, request-based
CPU billing (`cpu_always_allocated = false`), a 600 s request timeout, the Cloud SQL socket mounted at `/cloudsql`, Redis and NFS off,
and one bucket, `gcs-$SERVICE-data`. Startup and liveness probes call `/health` (startup: 60 s
initial delay, 12 × 10 s; liveness: every 30 s).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. Select an existing project on the RAD platform or enter the ID of an external GCP project. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm the service answers:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"   # expect 200
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/login/"   # expect 200: the sign-in page
   ```

   `/health` is what the startup and liveness probes call. It shows that Gunicorn and the Flask
   app are up; it does **not** query the metadata database, so signing in (step 3) is the real
   database check.

2. Retrieve the first admin's password. The `app-init` job creates user **`admin`** (email
   `admin@superset.local`) with the generated password in the secret
   `secret-<tenant><hash>-superset-admin-password` (output `admin_password_secret`):

   ```bash
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"; echo
   ```

3. Open `$SERVICE_URL/login/` and sign in as `admin` with that value. You can change the password
   from the user menu (top right); the secret does not follow the change.

4. Check what the start-up wiring gave Superset:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DB_HOST','DB_USER','DB_NAME','DB_PASSWORD','SUPERSET_SECRET_KEY','SUPERSET_PORT','SUPERSET_LOAD_EXAMPLES','REDIS_HOST')})"
   ```

   Expected: `DB_HOST = /cloudsql/<project>:<region>:<instance>`, so the entrypoint builds a
   socket URI (`postgresql+psycopg2://…@/<db>?host=/cloudsql/…`) and logs `Using Unix socket`;
   `DB_USER` and `DB_NAME` are the tenant-prefixed names the foundation created (not
   `superset_user` / `superset_db`); `DB_PASSWORD` and `SUPERSET_SECRET_KEY` are secret
   references; `SUPERSET_PORT = 8088`; `SUPERSET_LOAD_EXAMPLES = no`; and no `REDIS_HOST`.

5. Read the two initialisation jobs' last runs:

   ```bash
   for j in db-init app-init; do
     gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-$j\"" \
       --project="$PROJECT" --limit=40 --format="value(textPayload)" | grep -E ">>>|complete|skipping"
   done
   ```

   `db-init` ends with `Database initialisation complete.`; `app-init` with
   `Superset initialisation complete.`. On a re-run `app-init` prints
   `Admin user already exists — skipping creation.` — the admin is created once.

> **Do not share or replace `SUPERSET_SECRET_KEY`.** Superset signs its sessions with it and
> encrypts the passwords of the databases you connect with it; a new key makes them unreadable.
> On a site made before the admin password had its own secret, the first admin password is still the
> value of `SUPERSET_SECRET_KEY` until you change it in Superset.

*The baseline deploy (service healthy at the defaults) is the 2026-08-18
record; the endpoint, sign-in and job-log details above are read from the
module's code and scripts, not quoted from that run.*

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Superset as its own least-privilege service account inside a shared project.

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
resource_labels              = { environment = "lab", team = "analytics" } # lowercase keys/values
dedicated_service_account_id = "superset-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: superset-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~superset-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Superset still starts under the new identity (both secrets and the socket reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"   # expect 200
```

The new revision only becomes ready if the dedicated account can read `DB_PASSWORD` and
`SUPERSET_SECRET_KEY`; sign in once more to prove the database connection under it.
*Verified on `Odoo_CloudRun`, Group 2; not re-run on Superset.*

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- Read the secret's IAM policy to see the per-secret grant:
  `gcloud secrets get-iam-policy "$KEY_SECRET" --project="$PROJECT"`.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves Superset back to the shared account.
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
| `application_name` | `"superset"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and Secret Manager secrets. Must start with a letter and be 1-20 lowercase alphanumeric characters or hyphens. (e.g., 'superset', 'analytics') |
| `application_display_name` | `"Apache Superset"` | Yes | Human-readable name for the application. Shown in the platform UI, Cloud Run console, and monitoring dashboards. (e.g., 'Data Analytics Platform', 'Superset Production') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. Populates the Cloud Run service description field and platform documentation. (e.g., 'Apache Superset - Data Exploration and Visualisation Platform') |
| `application_version` | `"latest"` | Yes | Superset release to run, as an exact tag of its image. 'latest' means the tested release '6.1.0', so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. |

This lab uses `6.1.0`, the tested release that `latest` means. Check what you run now
(**Settings → About**). If it is already 6.1.0, setting it changes nothing: to watch a build, use
a newer exact tag published for the image. Do not move to an older release. Take a backup first (Lab 7).

#### Step 1 — Configure

```hcl
application_display_name = "Superset (lab)"                # free text, safe to change any time
application_description  = "Superset lab walkthrough"
application_version      = "6.1.0"                         # same release as latest; a newer exact tag forces a new build + revision
```

**What `application_version` really does here.** It **chooses the Superset release**: it is the
tag of the `apache/superset` image the build starts from, the tag of the image built in Artifact
Registry and the `APP_VERSION` variable. A change triggers a rebuild and a new revision. A tag
that does not exist makes the build fail, and the running site stays as it was. Moving to a newer
release can upgrade the metadata database, which cannot be undone without a backup.

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build (~3–5 min) and creates a new revision; the name fields update the service in place. Nothing is destroyed.

#### Step 3 — Verify

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/superset:6.1.0 (or its @sha256 digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect 6.1.0

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Sign in again: your admin password change from Task 2 still holds, because users live in the
PostgreSQL metadata database, not in the container. The new image also ran `app-init` again
(its script is part of the job), which re-applies `superset db upgrade` — a no-op unless the new
image holds a newer release with new migrations. *Verified on `Odoo_CloudRun`, Group 3; not re-run on Superset.*

#### Explore further

- Set `application_version = "latest"` and re-apply: it means `6.1.0`, and the built image is tagged `6.1.0`. To tell two builds of one release apart, read the image **digest** from the revision (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Re-apply with the *same* version: no new build or revision is created — a rebuild needs a version change.
- `latest` means `6.1.0`, so two builds of it a month apart contain the same Superset release. Take
  a backup (Lab 7) before any version change: a newer release runs schema migrations on the
  metadata database that rolling the revision back does not undo.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the form does not warn. Both are embedded in every resource name; a change creates a brand-new service, database, buckets and secrets and orphans or destroys the old ones.
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check rejects names that are too long.

#### Revert

Restore `application_display_name = "Apache Superset"` and the default description. Leave `application_version` at `6.1.0`, or set it back to `latest` (the same release) if you prefer.

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Superset correctly, keep a second instance warm, understand why it needs no
> always-allocated CPU here, and roll out safely with traffic splitting.

**You will:** raise CPU/memory · keep two warm instances · raise the request timeout · tag and
split traffic between revisions · read how the custom build is configured.
**Time:** 30–40 min · **Cost:** yes — the baseline already keeps one instance warm; a larger
instance and a second warm one add to that while they exist · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only (secrets, storage, IAM) without deploying the Superset application container. Useful for staged rollouts or infrastructure-first workflows. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. 'custom' (default) builds from the Dockerfile in scripts_dir — required to add psycopg2-binary and superset_config.py to the lean base image. Use 'prebuilt' only when supplying an already-extended image via container_image. (e.g., 'prebuilt' or 'custom') |
| `container_image` | `"apache/superset:latest"` | Yes | Full URI of the container image to deploy. Defaults to the official Apache Superset image. Override with a custom image URI when container_image_source is 'custom' or you have a privately hosted image. (e.g., 'apache/superset:4.1.0', 'us-docker.pkg.dev/my-project/my-repo/superset:v1.0.0') |
| `container_build_config` | see `variables.tf` | Yes | Dockerfile path/content, context, `build_args`, target repo, `base_image` for the custom build. |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits and improve pull reliability in production environments. Disable only if the image is already available in a private registry. |
| `container_resources` | see `variables.tf` | Yes | CPU and memory resource limits allocated to each container instance. cpu_limit is specified in millicores (e.g., '2000m' = 2 vCPU). memory_limit is specified in Mi or Gi (e.g., '2Gi'). Superset requires at least 2 vCPU and 2 Gi for comfortable operation. Example: &#123; cpu_limit = "2000m", memory_limit = "2Gi" }. |
| `min_instance_count` | `1` | Yes | Minimum number of Cloud Run container instances to keep running at all times. Set to 1 or more to avoid Superset cold-start delays (Superset takes ~30–60 s to initialise). Set to 0 only in non-production environments. (e.g., 1) |
| `cpu_always_allocated` | `false` | Yes | Keep CPU between requests (instance-based billing). Needed for work the app does without a request: schedulers, queue workers, timed jobs. Default `false`: CPU only while a request is served, which costs less. |
| `max_instance_count` | `5` | Yes | Maximum number of Cloud Run container instances allowed to run concurrently. Acts as a cost ceiling and prevents runaway scaling. Must be greater than or equal to min_instance_count. (e.g., 5) |
| `container_port` | `8088` | Yes | TCP port that the Superset application listens on inside the container. Cloud Run routes incoming HTTP traffic to this port. Superset defaults to 8088. (e.g., 8088) |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for standard HTTP/1.1 (default for Superset). (e.g., 'http1' or 'h2c') |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for faster startup, improved networking, and full Linux compatibility including NFS mounts. |
| `timeout_seconds` | `600` | Yes | Maximum duration in seconds that Cloud Run allows for a single request to complete before returning a 504 timeout. Increase for long-running Superset queries or chart renders. Valid range: 0–3600. (e.g., 600) |
| `enable_cloudsql_volume` | `true` | Yes | Mounts the Cloud SQL instance on the Cloud Run service as a volume exposing a Unix domain socket (at the cloudsql_volume_mount_path), enabling secure socket connections to Cloud SQL. Required when Superset connects to Cloud SQL via a socket path. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. Only used when enable_cloudsql_volume is true. (e.g., '/cloudsql') |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. Each entry assigns a percentage of traffic to a specific revision or the latest revision. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. |
| `service_annotations` | `{}` | Yes | Custom Kubernetes-style annotations applied to the Cloud Run service resource. (e.g., &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. (e.g., &#123; category = "analytics", tier = "frontend" }) |

#### Step 1 — Configure

```hcl
container_resources = { cpu_limit = "4000m", memory_limit = "4Gi" }  # 4 Gunicorn workers x 20 threads
min_instance_count  = 2          # two warm instances (baseline is 1)
max_instance_count  = 3
timeout_seconds     = 900        # long SQL Lab queries and chart renders
service_labels      = { tier = "analytics" }
service_annotations = { "lab/owner" = "<your-email>" }
```

`cpu_always_allocated` defaults to `false`, so CPU is request-based. With the default settings that is enough: the container runs only Gunicorn, with no work
between requests. With Redis on (Lab 21) the container also runs a Celery worker, and that worker has
CPU only while the instance answers requests, unless you set `cpu_always_allocated = true`. The warm instance exists to avoid Superset's 30–60 s
start-up, not to keep background work running.

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Expected: `cpu: 4000m` (or `'4'`), `memory: 4Gi`, `minScale: '2'`, `maxScale: '3'`,
`timeoutSeconds: 900`, plus your label and annotation; `cpu-throttling` stays `true`
(request-based). Then confirm an instance stays warm: wait 20 minutes without traffic and time a
request — it should answer in well under a second instead of paying Superset's start-up.
*Verified on `Odoo_CloudRun`, Group 4; not re-run on Superset.* The size fields reach the revision through
`container_resources` here, where Odoo uses `cpu_limit`/`memory_limit`; *that mapping is read
from this module's code.*

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"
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
  REVISION entry without `revision`, fail the plan.
- **The custom build.** `container_build_config` (default `{ enabled = true }`) is merged over
  the build the Superset configuration declares (Dockerfile `Dockerfile` in the Superset
  scripts directory, context `.`). Non-empty fields you set win; `build_args` are merged and
  `APP_VERSION` is always added. Superset's Dockerfile declares one `ARG`, `APP_VERSION`, which
  chooses the release; other build arguments have no effect on it. Read the last build's steps with
  `gcloud builds list --project="$PROJECT" --region="$REGION" --limit=1` and
  `gcloud builds log <build-id> --project="$PROJECT" --region="$REGION"`: you should see the
  `uv pip install psycopg2-binary` step. *Code only.*
- Try `min_instance_count = 3` with `max_instance_count = 2` to see the plan-time validation.
- With more than one instance and no Redis, each instance keeps its own in-memory cache, so a
  chart can show a cached result on one instance and a fresh one on another. Lab 21 moves the
  cache to Redis.

#### Watch out for

- The module describes 2 vCPU / 2 GiB as Superset's comfortable minimum; going below it was not
  measured and risks a revision that fails its 180 s startup probe.
- `container_port` must stay 8088: the entrypoint starts Gunicorn on `SUPERSET_PORT`, which the
  module sets from the same value, but the probes and Superset's defaults assume 8088.
- `container_image_source = "prebuilt"` with the default `container_image`
  (`apache/superset:latest`) deploys the lean upstream image, which has no PostgreSQL driver and
  none of this module's start-up wiring. Use `prebuilt` only with an image you extended the same
  way.
- `min_instance_count = 1` is what makes the uptime check in Lab 14 possible; returning to 0
  removes it, and every cold start then costs Superset's 30–60 s boot.

#### Revert

```hcl
container_resources = { cpu_limit = "2000m", memory_limit = "2Gi" }
min_instance_count  = 1
max_instance_count  = 5
timeout_seconds     = 600
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Reverting creates one more revision and returns to one warm instance.

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Superset's `run.app` URL and require a Google
> sign-in before anyone sees the Superset login page.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the
Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Controls which traffic sources are permitted to reach the Cloud Run service. Use 'all' to allow public internet traffic, 'internal' to restrict to VPC, or 'internal-and-cloud-load-balancing' when fronted by a Google Cloud Load Balancer. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Controls which outbound traffic from the Cloud Run service is routed through the VPC network. Use 'ALL_TRAFFIC' to route all egress via VPC, or 'PRIVATE_RANGES_ONLY' to route only private IP traffic through VPC. |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access Superset. Uses Cloud Run's native IAP integration. Recommended for internal or admin-facing deployments. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access to the application through IAP. Only applies when enable_iap is true. Use the format 'user:email@example.com'. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access to the application through IAP. Only applies when enable_iap is true. Use the format 'group:name@example.com'. (e.g., ['group:analytics@example.com']) |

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

Then set `ingress_settings = "all"` again and confirm `/login/` returns 200. *Verified on `Odoo_CloudRun`, Group 5; not re-run on Superset.*

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"`
  now returns **403**, while a browser signed in as an authorised user reaches the Superset login.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Superset reachable by
  nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Superset's outbound calls — including connections
  to the data sources you add — through the VPC and Cloud NAT. Choose it when a data source
  allowlists a fixed egress address (see Services_GCP's `nat_static_ip_count`). Check the service
  still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; Superset's own 404 page =
  wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a sign-in in front of Superset; Superset still requires its own login behind it.
  The IAP plan-time guard was verified on `Odoo_CloudRun` (Group 5); a full IAP sign-in was not
  run there (no OAuth brand), nor on Superset.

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
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision at runtime. Use for non-sensitive Superset configuration such as feature flags, log levels, or SUPERSET_LOAD_EXAMPLES. (e.g., &#123; SUPERSET_LOAD_EXAMPLES = "no", LOG_LEVEL = "INFO" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables into the Cloud Run revision. Map of environment variable name to Secret Manager secret name. (e.g., &#123; CUSTOM_SECRET = "my-custom-secret" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Configures a Pub/Sub notification to alert when rotation is due. Specified as a duration in seconds with an 's' suffix. Set to null to disable rotation notifications. (e.g., '2592000s' for 30 days) |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created or updated before proceeding with dependent operations. Allows Secret Manager global replication to complete before the application attempts to read the secret value. Valid range: 0–300. (e.g., 30) |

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

`LAB_PASSWORD`'s value no longer appears anywhere in the service description — only a secret reference does — yet the container still sees `LAB_PASSWORD=not-a-real-secret`. Superset ignores the `LAB_*` and `API_KEY` variables; they only demonstrate delivery. *Verified on `Odoo_CloudRun`, Group 6; not re-run on Superset.* The credential-to-secret conversion was verified on `App_CloudRun`.

#### Explore further

- Reference a secret that does not exist (`{ MISSING = "no-such-secret" }`) and read the failure — referenced secrets must exist before deployment.
- Change `secret_rotation_period` to `"604800s"` (7 days) and check `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Try `"604800"` without the `s` to see the plan-time format check.
- Name a variable `SMTP_PASSWORD_SECRET_NAME`: names like `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` and `*_PUBLIC_KEY` are deliberately left as plain text.

#### Watch out for

- A `run.googleapis.com/…` key in `service_annotations` fails the apply — those are system annotations.
- Secret values are read at **instance start**; adding a new secret version does not reach running instances until a new instance starts.
- `secret_rotation_period` only schedules a notification. Without `enable_auto_password_rotation` (Lab 12) nothing is rotated.
- Do not set `SECRET_KEY`, `SUPERSET_SECRET_KEY`, `DB_*` or `SQLALCHEMY_DATABASE_URI` here. The
  entrypoint and `superset_config.py` build the database URI and the Flask key from the injected
  values; overriding them either breaks the start-up or replaces the key that encrypts your
  connected databases' passwords.
- Superset reads its own settings from `superset_config.py` in the image, not from arbitrary
  environment variables, so most Superset options cannot be changed here; they need a change to
  that file and a rebuild.

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** schedule backups of Superset's metadata database, take one on demand, and understand what a restore reads.

**You will:** change the backup schedule and retention · run an on-demand backup and find the file · see which file a restore actually reads.
**Time:** 20–30 min · **Cost:** low (bucket storage) · **Prerequisites / external setup:** none for the schedule and the on-demand backup. A restore needs a PostgreSQL dump you upload yourself: unlike the foundation's sample app, the Superset configuration ships no `backup.sql`, so nothing is staged in the backups bucket for you.

The database backed up here is Superset's **metadata** database — users, roles, dashboards,
charts, saved queries and connection definitions. The data in the databases you connect Superset
to is not part of it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression defining when the automated database backup job runs. Uses standard Unix cron format in UTC. Leave empty to disable scheduled backups. (e.g., '0 2 * * *' for daily at 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7 for one week, 30 for one month) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. When true, the module runs a Cloud Run job to restore the backup file specified by backup_source. |
| `backup_source` | `"gcs"` | **No** | Source system from which the backup file is retrieved for import. Use 'gcs' to import from the automatically created backups bucket, or 'gdrive' to import from a Google Drive file ID. |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |
| `backup_format` | `"sql"` | Yes | Format of the backup file to be imported. (e.g., 'sql', 'gz', 'tar') |

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

Leave `enable_backup_import = false` for this step — there is no file to import yet.

#### Step 2 — Apply

**Update**. Updates the Cloud Scheduler job and the backup job's retention setting (~2 min).

#### Step 3 — Verify

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Expect the new schedule, a single lifecycle rule that only clears `unfinished-backups/` after 2 days
(the 21 days are applied by the backup job: from its next run it removes archives in `backups/`
older than that and keeps the newest three), and a new dump file in the backups bucket after the
export. *Verified on `Odoo_CloudRun`, Group 7;
not re-run on Superset.* The on-demand export and the import were not run there or on Superset.

#### Explore further

- Trigger the scheduled path instead of the job: `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restoring (read from the code, not run on this module).** A backup goes only into an **empty** database; on a site that has data the import stops and changes nothing. So make a second deployment with another `application_name` and `deploy_application = false`, and copy the backup file into its backups bucket. Then update that deployment with `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (the file name only) and `backup_format = "auto"`. Check the result, then set `enable_backup_import = false`.

#### Watch out for

- An import never replaces the data of a running site: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Set `enable_backup_import = false` and update again.
- `backup_file` is a filename, not a URI, and this module does forward it. A wrong name fails the import job, and the apply with it.
- A metadata dump restored into a **different** deployment carries that deployment's encrypted
  connection passwords. They decrypt only with the same `SUPERSET_SECRET_KEY`. Give it to the new
  site at its **first** deployment with `restore_data_keys = { SUPERSET_SECRET_KEY = "..." }`; otherwise
  every connected database has to be re-entered. The admin user and its password also come from the
  dump.
- A dump from an older Superset release is migrated only when `app-init` runs
  `superset db upgrade`, which happens on the next **Update**, not on a plain restart.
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
| `github_token` | `""` | Yes | GitHub Personal Access Token (PAT) used to authenticate Cloud Build to the GitHub repository. Required when enable_cicd_trigger is true. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. Mutually exclusive with github_token. Preferred for organisation-level repositories. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced configuration for the Cloud Build trigger. Controls which branches and file paths activate the build. |
| `enable_cloud_deploy` | `false` | **No** | Switches the CI/CD pipeline from direct Cloud Build deployments to a managed Google Cloud Deploy pipeline with defined promotion stages. Requires enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of promotion stages for the Cloud Deploy delivery pipeline. Only used when enable_cloud_deploy is true. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image and lets Cloud Run check images against the project's Binary Authorization policy. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the policy requires attestations. The policy belongs to the whole project and is set in Services_GCP (binauthz_evaluation_mode). |

#### Step 1 — Configure

Binary Authorization (no external setup):

```hcl
enable_binary_authorization = true
```

This module has no form field for the policy's evaluation mode: `binauthz_evaluation_mode` is
declared but not passed on (Appendix), so the project policy keeps whatever mode it has or the
foundation's default.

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

Expect a trigger whose name contains your tenant and application name, and a new build (and revision) for each push to the branch. *Binary Authorization verified on `Odoo_CloudRun`, Group 8; CI/CD needs an external GitHub repository and was not run there or on Superset.* A repository you connect must contain a Dockerfile that builds Superset the way this module's does (driver, `superset_config.py`, entrypoint), or the pushed image will not start.

#### Explore further

- **Guard rail.** Submit `enable_cloud_deploy = true` without `enable_cicd_trigger`: the plan fails with an explicit message.
- **Cloud Deploy** *(external)*: with the trigger working, set `enable_cloud_deploy = true`. Inspect `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` and the stage services `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. Promotion into `prod` waits for approval (`require_approval = true`).

#### Watch out for

- **This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations; that is set in `Services_GCP` (`binauthz_evaluation_mode`) and counts for the whole project, rollbacks included.
- Cloud Deploy is a **second code path**: each stage has its own service, database and jobs. A Cloud Deploy prebuilt deployment mirrors its image like the direct path.
- The GitHub token is needed only for the first connection; it is then kept in Secret Manager.

#### Revert

Set `enable_binary_authorization = false` (and `enable_cicd_trigger = false`, `enable_cloud_deploy = false` if you set them). The service drops its policy reference; the trigger and pipeline are removed. The attestor and the signing key belong to the whole project and are not removed.

---

### Lab 9 — Custom Initialisation & SQL (Group 9)

> **Objective:** run your own ordered SQL scripts against the app database as part of a deployment.

**You will:** stage two interdependent scripts in a bucket · run them through the module's job · prove they ran in lexicographic order with the app user's privileges.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket holding your `.sql` files — this lab uses the module's own `gcs-$SERVICE-data` bucket, which Superset does not otherwise use.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket against the application database after provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | Name of the GCS bucket containing the SQL scripts to execute against the database (without the gs:// prefix). Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket from which SQL scripts are synchronised and executed. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Executes the custom SQL scripts as the root database user. Enable only when scripts require elevated privileges. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover a Services_GCP-managed instance. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM created when no existing NFS server is found. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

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

Expect `Found 2 SQL script(s)`, then `01-create.sql` → `CREATE TABLE` before `02-insert.sql` → `INSERT 0 1`, and no `relation does not exist`. *Verified on `Odoo_CloudRun`, Group 9; not re-run on Superset.*

The scripts run against Superset's **metadata** database. Adding your own tables there is harmless,
but never alter Superset's own tables: `superset db upgrade` owns that schema.

#### Explore further

- Add `03-grant.sql` with `CREATE EXTENSION IF NOT EXISTS pg_trgm;` and re-run with `use_root = false`, then `true`, to see which statements need the root user.
- Set `enable_custom_sql_scripts = true` with an empty path and read the plan-time error (an empty prefix would silently run nothing).

#### Watch out for

- Every `.sql` under the prefix runs, on every apply where the job executes — write idempotent scripts (`IF NOT EXISTS`).
- `use_root = true` runs arbitrary SQL with instance-wide privileges on a **shared** instance.

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket/path; apply. Delete the staged files: `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. The `lab_order` table stays in the database.

---

**The two NFS fields in this group.** `nfs_instance_name` and `nfs_instance_base_name` choose
which NFS server the module uses — an existing VM by name, or the base name of one created inline
when no `Services_GCP` server is found. Superset mounts no NFS share by default
(`enable_nfs = false`), so they matter only if you turn NFS on (Lab 11) or use the NFS server's
co-hosted Redis (Lab 21). Leave both at their defaults on a `Services_GCP` project, where the
shared server is discovered automatically.

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Superset behind a global HTTPS load balancer with a web application firewall,
> optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Superset on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
on CDN.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor Web Application Firewall (WAF) security policy fronted by a Global HTTPS Load Balancer. Provides protection against OWASP Top 10 threats. When enabled, configure application_domains with your custom domain names. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted to bypass certain network restrictions for administrative access. (e.g., ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | List of custom domain names to associate with the Cloud Armor Load Balancer. Only used when enable_cloud_armor is true. (e.g., ['superset.example.com']) |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer. Only used when enable_cloud_armor is true. |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry. Set to 0 to disable the retention guard. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images from the Artifact Registry repository.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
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

# Superset through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/login/"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/login/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/login/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"                            # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**. *Verified on `Odoo_CloudRun`, Group 10; not re-run on Superset.* (XSS/SQLi 403 through the
`nip.io` hostname; `run.app` 404 by design).

#### Explore further

- **Custom domain:** create an `A` record for `superset.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["superset.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/login/" | grep -i location`.
- Check CDN behaviour on a static asset: copy any `/static/…` path from the login page's source and
  run `curl -sI "https://$LB_HOST/<static-path>" | grep -i -E "age|cache"` on repeated requests.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- Once Cloud Armor is on, sign in through the load-balancer hostname, not the closed `run.app`
  URL. Superset's `superset_config.py` enables `ENABLE_PROXY_FIX` for the protocol, so redirects
  that Superset builds (for example after sign-in) keep `https://`.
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

> **Objective:** add buckets and a GCS Fuse mount, and prove where Superset's content is durable.

**You will:** add a bucket and turn on versioning for the module's `data` bucket · mount a bucket
with GCS Fuse · create a dashboard and prove it survives a new revision.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised in the group test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. Set to false to skip bucket creation when buckets are managed externally. |
| `storage_buckets` | `[]` | **No** | List of GCS buckets to provision for the application. Each entry defines a bucket with a name suffix, storage class, versioning, lifecycle rules, and access controls. |
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the Cloud Run service as a shared persistent volume. Requires gen2 execution environment. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. (e.g., '/mnt/nfs') |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes inside the container using GCS Fuse. Requires gen2 execution environment. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and storage encryption key, and enables CMEK encryption on all storage buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and grants the Artifact Registry service identity the encrypter/decrypter role. |

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data", versioning_enabled = true },        # keep (and version) the default bucket
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry with the same name
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

Superset has no default mount, so there is nothing to restate in `gcs_volumes`. It also never
reads the mount: this step shows the plumbing, not a Superset feature.

#### Step 2 — Apply

Creates `gcs-$SERVICE-media`, turns on versioning for `data`, and rolls a new revision with the
volume. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /mnt/gcs-media, and the Cloud SQL volume at /cloudsql
```

**Where Superset's content lives.** In Superset, open **Dashboards → + Dashboard**, give it a
title and save it. Then force a new revision and read it back:

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Reload **Dashboards**: the dashboard is still listed. Superset keeps dashboards, charts, users
and saved queries in the PostgreSQL metadata database, not on the container's disk, so they
survive new revisions and instance replacement. (The next **Update** removes the `LAB_RESTART`
variable again; that is harmless.) *Verified on `Odoo_CloudRun`, Group 11; not re-run on Superset.* (buckets and the GCS
volume). The Superset durability claim is read from the module's code, which mounts no
persistent volume and points all metadata at Cloud SQL — *not measured on Superset*.

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Watch out for

- Removing an entry from `storage_buckets` (including the default `data`) deletes that bucket and
  its contents (`force_destroy` defaults to true). Superset does not use `data`, but Lab 9 does.
- `enable_nfs = true` mounts the shared NFS share at `nfs_mount_path`; Superset writes nothing
  there. Turn it on only if you need the NFS server's co-hosted Redis without one being
  discoverable (Lab 21).
- Superset's per-instance cache (without Redis) lives in memory and is lost on every restart;
  that is expected and harmless.

#### Revert

```hcl
storage_buckets = []
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-media`, removes the mount, and turns versioning on `data` off again.
Delete the lab dashboard in Superset if you do not want it.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** find and use the application's database identity, expose it under the names an app expects, and rotate its password automatically without breaking the app.

**You will:** confirm which variables really name the database · add env-var aliases and compare them with `DB_HOST` · enable automatic password rotation and run it end to end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine to provision. Superset requires PostgreSQL. Use 'POSTGRES_15' for the latest supported version. |
| `application_database_name` | `"superset_db"` | Yes | Name of the database to create within the Cloud SQL instance for Superset metadata. (e.g., 'superset_db', 'superset_prod') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"superset_user"` | Yes | Username of the database user created for the Superset application. (e.g., 'superset_user', 'superset_svc') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length in characters of the randomly generated database user password. Valid range: 16–64 characters. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job using Cloud Run and Eventarc. |
| `rotation_propagation_delay_sec` | `90` | Yes | Number of seconds to wait after a database password rotation event before restarting the Cloud Run service. (e.g., 90) |
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during or after deployment to initialise Superset. Common uses: database migrations (superset db upgrade), Superset initialisation (superset init), and admin user creation. |

#### Step 1 — Configure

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

Expect `DB_HOST = /cloudsql/<project>:<region>:<instance>` but `MYAPP_DB_HOST = <private IP>` (equal to `DB_IP`). **They disagree on purpose**: an app wired to the alias connects over TCP to the private IP and needs `sslmode=require`; one reading `DB_HOST` uses the socket. `MYAPP_DB_PASSWORD` is a secret reference. Superset reads none of the aliases — its entrypoint and `superset_config.py` use only `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` and `DB_PASSWORD` — so they only demonstrate the wiring.

Now rotate the password end to end:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Expect `=== Rotation complete. New=… Old=… ===` and a new `ENABLED` version with the previous one `DISABLED` (kept for rollback). Then sign in to Superset again: a successful sign-in reads the metadata database (`/health` does not). Instances read the password at start-up, and the job starts a new revision itself (`Step 4b` in its log). To check once more with another *fresh* instance, force one: apply an **Update** with a harmless change (e.g. `environment_variables = { ROTATION_CHECK = "1" }`) and sign in once more. *Verified on `Odoo_CloudRun`, Group 12; not re-run on Superset.* (a real rotation followed by a fresh revision, with no authentication failures).

Rotation also runs on its own schedule: `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Explore further

- Set `application_database_name = "labdb"` and apply: no `labdb` database appears (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`) and `DB_NAME` is unchanged. A validation block on a variable does not prove anything consumes it.
- `database_type = "NONE"`: submit it with `enable_cloudsql_volume` still `true` and read the plan error. **Do not go further on Superset**: it cannot run without its metadata database, and `db-init` and `app-init` would fail against a database that is no longer there.

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** It writes a new password to Secret Manager and destroys the old version while the database still holds the old password. Recover by re-running the idempotent database job: `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Use `enable_auto_password_rotation` to change passwords.
- **Do not change `database_type` on a running deployment.** The form permits it, but Superset's image carries only the PostgreSQL driver and its entrypoint builds only `postgresql+psycopg2://` URIs, so any other engine (or none) leaves it unable to start.
- When diagnosing a login failure, a `pg_hba.conf … no encryption` line under `password authentication failed` is psql's non-SSL retry, not a TLS fault — fix the credential.

#### Revert

Set all six `*_env_var_name` fields back to `""` and `enable_auto_password_rotation = false`, then apply. The rotation job, dispatcher, trigger and rotator account are removed; the database keeps the most recent password, which matches the latest secret version.

#### Adding your own initialization job (without losing Superset's)

`initialization_jobs` sits in this group. Superset's own two jobs, `db-init` and `app-init`,
always run; your list is added to them, so you do not restate them. A job of yours with the name
`db-init` or `app-init` **replaces** the built-in one, so use other names:

```hcl
initialization_jobs = [
  { name = "lab-marker", image = "alpine:3.19", command = ["/bin/sh", "-c"],
    args = ["echo LAB_MARKER after app-init"], depends_on_jobs = ["app-init"],
    execute_on_apply = true },
]
```

Verify:

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" \
  --format="value(metadata.name)"                          # expect …-db-init, …-app-init, …-lab-marker
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-lab-marker\"" \
  --project="$PROJECT" --limit=5 --format="value(textPayload)"     # expect LAB_MARKER after app-init
```

*Chaining a caller job after the module's jobs was verified on
`Odoo_CloudRun`, Group 13 (Odoo carries
its jobs in a different group); not re-run on Superset.* Revert with `initialization_jobs = []`,
which removes `lab-marker`; Superset's own two jobs stay.

Two more settings in this table are worth knowing: `application_database_name` and
`application_database_user` are **inert**, as their descriptions say — `DB_NAME`/`DB_USER` are
always the service name. Superset's scripts fall back to `superset` only when `DB_*` is unset,
which never happens here.

---

### Lab 13 — Cron Jobs, Additional Services & Sidecars (Group 13)

> **Objective:** run scheduled work beside Superset with a Cloud Scheduler–triggered Cloud Run Job.

**You will:** add a scheduled job that calls Superset's health endpoint · run it on demand and read its result · pause it.
**Time:** 20 min · **Cost:** small (a job run a day) · **Prerequisites / external setup:** none.

**Only `cron_jobs` is on this module's form.** The foundation's sibling services
(`additional_services`) and in-revision sidecars (`additional_containers`) are declared in this
wrapper but never passed to the foundation (Appendix), so setting them does nothing. That
includes the `additional_services` description's suggestion of Celery workers or beat
schedulers: there is no way to add one as a service of its own through this module. For
asynchronous queries none is needed: with Redis on, each container runs its own worker (Lab 21).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs triggered by Cloud Scheduler. Useful for Superset cache warmup, report generation, or cleanup tasks. |

#### Step 1 — Configure

```hcl
cron_jobs = [{
  name     = "health-ping"      # job $SERVICE-health-ping, trigger $SERVICE-health-ping-trigger
  schedule = "0 3 * * *"        # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  # %%{ escapes HCL's template syntax; curl receives %{http_code}
  args     = ["curl -sS -o /dev/null -w 'SUPERSET_HTTP=%%{http_code}\\n' --max-time 30 <your-service-url>/health || echo SUPERSET_UNREACHABLE"]
}]
```

Paste the real `$SERVICE_URL` in place of `<your-service-url>`. The job runs as its own Cloud Run
Job, not inside Superset, so it reaches Superset over its public URL like any other client.

#### Step 2 — Apply

**Update**. Creates the job and its scheduler trigger; the service itself is not changed (~2 min).

#### Step 3 — Verify

```bash
gcloud scheduler jobs describe "$SERVICE-health-ping-trigger" --project="$PROJECT" --location="$REGION" \
  --format="value(schedule,state)"                    # expect 0 3 * * *   ENABLED
gcloud run jobs execute "$SERVICE-health-ping" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-health-ping\"" \
  --project="$PROJECT" --limit=5 --format="value(textPayload)"     # expect SUPERSET_HTTP=200
```

*Scheduled cron jobs verified on `Odoo_CloudRun`, Group 13; not re-run on Superset.*

#### Explore further

- Set `paused = true` on the cron job and confirm the scheduler state becomes `PAUSED` while the
  job remains runnable by hand.
- A cron job can run Superset's own CLI by leaving `image` empty (the Superset image) — but the
  job bypasses the image's entrypoint, so it has no `SQLALCHEMY_DATABASE_URI` unless your command
  builds it the way `Superset_Common/scripts/app-init.sh` does. *Code only.*

#### Watch out for

- In HCL strings, `%{` starts a template directive — escape it as `%%{`.
- Init jobs (run once per apply, before the service) are in Group 12 — see Lab 12. Cron jobs here
  run on a schedule and never block the apply.
- A health ping from a cron job counts as a request: on a scale-to-zero service it would wake an
  instance. The baseline keeps one instance warm anyway.

#### Revert

```hcl
cron_jobs = []
```

The job and its trigger are deleted.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** tune Superset's probes to its boot time, get an uptime check that pages you, and
> add your own metric alert.

**You will:** inspect and adjust the live probes · see which probe fields are inert · create an
uptime check on `/health` · add a request-volume alert.

**Which probe fields are live.** Four probe fields appear in this group. Only `startup_probe` and
`liveness_probe` reach the revision: they travel through the Superset configuration, and the
foundation takes its probes from there. `startup_probe_config` and `health_check_config` are
passed to the foundation too, but it ignores them in favour of the configuration's values — so
editing them changes nothing. The live defaults probe `/health` over HTTP: startup after 60 s,
every 10 s, 12 failures allowed (about 180 s of boot budget); liveness after 30 s, every 30 s,
3 failures allowed.
**Time:** 20 min · **Cost:** small (uptime check; an always-on instance is required — see
below) · **Prerequisites:** `min_instance_count >= 1` (Lab 4) for the uptime check, and
`support_users` (Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. Superset has a longer startup time — use generous initial_delay and failure_threshold values. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 10, failure_threshold = 12 }. |
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. Uses the Superset '/health' endpoint to check application health. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check that periodically sends HTTP requests to the Superset application from multiple global locations. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe for Superset. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe for Superset. Superset requires longer startup time. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 10, failure_threshold = 12 }. |

#### Step 1 — Configure

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "superset-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/health"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

`min_instance_count = 1` is already the baseline.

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

Expected: the liveness probe shows `periodSeconds: 60` on `/health`; an uptime check
`$SERVICE-uptime-check` on `/health` against the service host (or the load-balancer hostname if
Lab 10 is applied); a policy `$SERVICE-superset-request-volume`. In the Console,
**Monitoring → Uptime checks** shows the check passing from several regions within a few minutes.
*Verified on `Odoo_CloudRun`, Group 14; not re-run on Superset.* The `/health` probes themselves carried the 2026-08-18 Superset baseline to a
healthy revision.

#### Explore further

- Set `min_instance_count = 0` and re-apply: the uptime check is removed. That is deliberate — a
  check against a scale-to-zero service either reports it down while it sleeps or keeps it warm
  and silently bills it as always-on.
- Edit `startup_probe_config` or `health_check_config` and watch nothing change on the revision —
  confirming which fields are live. Then edit `startup_probe` (for example
  `failure_threshold = 18`) and see `startupProbe` change. *Inertness read from the foundation's
  code; not re-run on Superset.*

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself, so
  an external check would fail forever while the service is healthy.
- Do not shorten the startup budget much below 180 s: Superset loads its whole Flask app in each
  of 4 Gunicorn workers before `/health` answers. A count of the catalogue found most heavy apps on
  similar or larger budgets; a too-tight one fails as a startup timeout with little in the log.
- `/health` proves the web workers are up, not that the metadata database is reachable — pair
  the uptime check with an occasional real sign-in after changes.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/health" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/health"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** move Superset's caches to Redis, start the worker for asynchronous queries, see exactly which Redis settings Superset reads, and see how several sites share the tenant's Redis.

**You will:** turn Redis on · read the injected variables and the ones Superset actually uses · see what `redis_auth` changes.
**Time:** 15–20 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis; `enable_redis` is not update-safe, so expect the warning).

**What Superset does with Redis.** Superset's `superset_config.py` switches on Redis only when
`REDIS_HOST` is set. It reads `REDIS_HOST` and `REDIS_PORT`, the login (`RAD_REDIS_USERNAME` and
`RAD_REDIS_PASSWORD` for the tenant's shared Redis, `REDIS_AUTH` for a Redis of your own) and the
site's first database number, `RAD_REDIS_DATABASE`. The Celery broker uses that first database; the
result backend, the metadata cache (key prefix `superset_`) and the query-result cache
(`superset_results_`) use the next one. `REDIS_CELERY_DB` and `REDIS_RESULTS_DB` override the two
numbers. The start script then
runs a Celery worker next to Gunicorn in the same container. The worker takes asynchronous SQL Lab
queries, thumbnails and cache warming from the broker. The script watches both processes; if one
ends, the container restarts. With Redis off (the
baseline) no worker runs, and both caches are in-process `SimpleCache`, one per Gunicorn worker. The wrapper injects
`REDIS_HOST = redis_host` and the foundation then overrides it with the NFS VM's address when
`redis_host` is empty.

**Several sites, one Redis.** The NFS VM's Redis is **shared by every app in the tenant**.
On the tenant's shared Redis every site has its own block of ten databases: the foundation gives the first
number as `RAD_REDIS_DATABASE`. Two Superset sites in one tenant therefore keep
separate caches and queues. On a file server that does not have these blocks yet, or with `redis_host` set, Superset
uses databases 0 and 1; two sites on the same server would then share them, so give the second one
a Redis of its own. *This is read from the code; it was not measured on Superset.*

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Enables Redis for Superset. It holds the dashboard and query caches, and it is the queue of asynchronous SQL Lab queries, thumbnails and cache warming: a worker in each container takes them from there. Alerts & Reports are not available, because they need a browser that the image does not have. When true, set redis_host and redis_port to your Redis instance. Each container then needs more memory: allow 1 GiB on top. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server used by Superset for caching and Celery. Required when enable_redis is true. Override with a Memorystore instance IP for production. (e.g., '10.0.0.5') |
| `redis_port` | `6379` | Yes | TCP port on which the Redis server is listening. (e.g., 6379) |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

#### Step 1 — Configure

```hcl
enable_redis = true
container_resources = { cpu_limit = "2000m", memory_limit = "3Gi" }  # 1 GiB on top for the worker
redis_host   = ""      # empty: the foundation fills in the NFS VM's address
redis_port   = 6379
redis_auth   = ""      # only for a Redis of your own — see below
```

#### Step 2 — Apply

**Update**. A new revision with the Redis variables (~2–3 min). The plan fails if `redis_host` is
empty and no NFS server can be discovered and `enable_nfs` is off — there would be no host to
fall back to.

#### Step 3 — Verify

Read the variables before and after:

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

Expect `REDIS_HOST` = the NFS VM's IP, `REDIS_PORT = 6379`, `RAD_REDIS_DATABASE` = the site's first
database, and, when the tenant's Redis has a password, `RAD_REDIS_USERNAME = default` and
`RAD_REDIS_PASSWORD` as a secret reference. `REDIS_URL` is there too (a secret reference when it
holds the password); Superset does not read it.
*Verified on `Odoo_CloudRun`, Group 21; not re-run on Superset.* (`REDIS_HOST=10.0.0.2`); that Superset then caches in Redis is read
from its configuration, *not measured on Superset*.

**What `redis_auth` is for.** It is the password of a Redis of your own (`redis_host`). Setting it makes the foundation inject
`REDIS_AUTH` as a secret and stop injecting `REDIS_URL` (verified on `App_CloudRun`,
evidence). Superset's configuration puts
`REDIS_AUTH` into its connection to `REDIS_HOST:REDIS_PORT`. For the tenant's shared Redis leave
`redis_auth` empty: the foundation supplies that password itself. *Read from the code; not run on
Superset.*

#### Explore further

- **Run a query asynchronously.** In Superset, edit the database connection and switch on
  **Asynchronous query execution**. Run a query in SQL Lab, then look for the worker in the log:
  `gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100`.
  The start script prints `Starting the Celery worker`. *Read from the code; not run on Superset.*
- With Redis on, the same chart opened on two instances (Lab 4, `min_instance_count = 2`) is
  served from one shared cache instead of two private ones.
- Set `enable_redis = true`, `redis_host = ""` and `enable_nfs = false` in a project with no discoverable NFS server: the plan fails, because there is no host to fall back to.

#### Watch out for

- `redis_port` and `redis_auth` describe the server; they do not change it. Setting them wrong yields an app that cannot connect while the deploy succeeds.
- Redis alone does not make a query asynchronous. **Asynchronous query execution** must also be on
  for the database connection in Superset.
- With `cpu_always_allocated = false` the worker has CPU only while the instance answers requests (Lab 4).
- Alerts & Reports stay unavailable with Redis on: the image has no browser and there is no beat
  process.
- The cache holds query results from the databases you connect. On the tenant-shared Redis any
  other app in the tenant can read them; use a dedicated Redis (`redis_host`) for sensitive data.

#### Revert

```hcl
enable_redis = false
container_resources = { cpu_limit = "2000m", memory_limit = "2Gi" }
redis_host   = ""
redis_port   = 6379
redis_auth   = ""
```

Switch **Asynchronous query execution** off again on your database connections first: without Redis
no worker runs. Superset returns to in-process caches on the next revision; the cached entries stay in Redis until
they expire.

---

### Lab 22 — VPC Service Controls & Audit Logging (Group 22)

> **Objective:** enable detailed audit logging, and request a VPC-SC perimeter while checking honestly whether one was created.

**You will:** turn on DATA_READ/DATA_WRITE/ADMIN_READ audit logs and read the project config back · request a dry-run VPC-SC perimeter · compare what you asked for with the module's outputs.
**Time:** 20–30 min · **Cost:** yes — detailed audit logs increase Cloud Logging volume · **Prerequisites / external setup:** **[External setup required]** for VPC-SC: the project must belong to a GCP **organisation**, the deployer needs org-level Access Context Manager rights, a folder-nested project needs `organization_id`, and `admin_ip_ranges` must be non-empty. Audit logging needs nothing external. In RAD-managed projects the VPC-SC fields are hidden.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Enables VPC Service Controls perimeter enforcement for this deployment. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. When empty, subnets are auto-discovered from the VPC network. (e.g., ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked — recommended for initial rollout. |
| `organization_id` | `""` | Yes | GCP Organization ID for the VPC-SC Access Context Manager policy. Auto-discovered from the project when empty. |
| `enable_audit_logging` | `false` | **No** | Enables detailed Cloud Audit Logs for all supported GCP services in the project. Recommended for compliance-sensitive environments. |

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

- Read a secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) and find the DATA_READ entry for it in Logs Explorer — it only exists with audit logging on.

*Verified on `Odoo_CloudRun`, Group 22; not re-run on Superset.* (VPC-SC in dry run and audit logging).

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

6. **Take a backup before risky changes**: `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 13).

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
   / memory utilisation. The module creates CPU and memory alert policies when monitoring is configured (`support_users`, `alert_policies` or an uptime check). An **uptime check** exists only if you enabled it **and** the service keeps at least one instance warm (Lab 6); confirm it is green under Monitoring → Uptime checks, and review Alerting → Policies.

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
- **404 with no container logs:** read the page title (Lab 15) — the app's 404, Google's 404 (missing `run.invoker` or a front-end-owned path like `/healthz`), or the ingress 404 (`404 Page not found`). Check `gcloud run services get-iam-policy "$SERVICE" …` for `allUsers` before suspecting the app.
- **200 but the app is broken:** `/health` answers 200 without touching the metadata database — sign in to prove the database path, and read the service log for `Using Unix socket` / `Using TCP` and any `psycopg2` error.
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the
  DB password secret exists and is accessible to the service account, and the init job completed. `password authentication failed` after an apply that touched `database_password_length` means the secret and the database diverged — re-run `$SERVICE-db-create`. A following `pg_hba.conf … no encryption` line is psql's non-SSL retry, not a TLS problem.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  If you supplied `initialization_jobs` without `db-init`, the database setup no longer runs.
- **Sibling service unreachable (`404` from inside):** `additional_services` are internal-only and their injected URL is public — set `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 7).
- **App lost its Redis URL:** setting `redis_auth` withdraws `REDIS_URL` (Lab 11).
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use `/` (Lab 6). No uptime check at all: the service scales to zero.
- **Data missing after a restart:** prove where the app writes with a write-restart-read (Lab 9/10) — a mount on the wrong path looks healthy and stays empty.
- **WAF probes still return 200:** Cloud Armor rules take 5–10 minutes to take effect after the apply (Lab 17).
- **Plan fails on IAP, the fence, or a feature combination:** read the message — these guards fire before anything is changed (Labs 2, 5 and 10).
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
| Lab 5 | Secret `lab-api-key` you created | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 14 | Local `01-create.sql` / `02-insert.sql` files (the bucket copies go with the bucket) | delete locally |
| Lab 16 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 17 | DNS A record for a custom domain | remove at your DNS provider |
| Lab I | An extra role granted to the **shared** `cloudrun-sa-…` account | `gcloud projects remove-iam-policy-binding` (shown in Lab I) |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 18 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### Superset-specific notes for Tasks 3–6

- **Upgrading Superset.** Set `application_version` to a newer release (Lab 3). The default
  `latest` means `6.1.0` and does not change on its own. Take a backup first (`$SERVICE-db-export`,
  Lab 7). `app-init` runs `superset db upgrade` on that **Update**; rolling the revision back
  afterwards does not undo the migrations.
- **Two jobs, in order.** `db-init` creates the role and database; `app-init` migrates, creates
  `admin` and runs `superset init`. Both re-run on every **Update** (`execute_on_apply = true`)
  and are idempotent. To re-run the schema step by hand:
  `gcloud run jobs execute "$SERVICE-app-init" --project="$PROJECT" --region="$REGION" --wait`.
- **Locked out of `admin`.** `app-init` never resets an existing user's password (it prints
  `Admin user already exists — skipping creation.`). Reset it from Superset's CLI in a one-off
  job, or through another administrator; the value of the admin password secret is the password only until someone
  changes it.
- **Startup probe failures.** A revision that never becomes ready usually logs a
  `psycopg2.OperationalError` (database credentials or socket) or runs out of the ~180 s startup
  budget; read `gcloud run services logs read "$SERVICE" …` before changing probes.
- **Asynchronous work needs Redis.** Asynchronous SQL Lab queries, thumbnails and cache warming run
  only with `enable_redis = true`, when each container has a Celery worker (Lab 21). With Redis off,
  leave **Asynchronous query execution** off on the database connections you add.
- **Alerts & Reports are not available**, with or without Redis: they need a browser, which the image
  does not have, and there is no beat process.
- **Several Superset sites in one tenant** each use their own databases on the shared Redis (Lab 21).
- **Tear-down.** Destroying the deployment drops the metadata database with every dashboard,
  chart and saved query. Export what you need first (`$SERVICE-db-export`, or Superset's own
  dashboard export), and copy the backups bucket if you want the dumps:
  `gcloud storage cp -r "gs://gcs-$SERVICE-backups" ./superset-backups`.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Used by the platform to enforce deployment ordering. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Used for documentation and platform service visibility. Metadata only. |
| `credit_cost` | `110` | **No** | Number of platform credits consumed when this module is deployed. Used by the platform billing system. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. If true, users must have sufficient credits to deploy this module. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Set to true to make it publicly listed in the catalogue; false restricts it to authorised users only. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources in the destination project. Needs the Editor role and the few admin roles that RAD's set-up script grants in the target project; Owner is not required. Override this with a project-specific service account for production deployments. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts (discovery scripts, image mirroring, NFS setup, etc.). Required for cross-project deployments where the Terraform runner does not have direct project permissions. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `max_revisions_to_retain` | `7` | Yes | Maximum number of Cloud Run revisions to keep after each deployment. Older revisions beyond this limit are automatically deleted. Set to 0 to disable pruning. (e.g., 7) Not referenced — setting this variable has no effect on deployment in this application module. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for the Binary Authorization policy. Not referenced — setting this variable has no effect on deployment in this application module. |
| `db_host_env_var_name` | `""` | Yes | Extra env var for the host — on Cloud Run this is the instance's **private IP**, not the socket path. |
| `db_user_env_var_name` | `""` | Yes | Extra env var for the user. |
| `db_name_env_var_name` | `""` | Yes | Extra env var for the database name. |
| `db_port_env_var_name` | `""` | Yes | Extra env var for the port. |
| `service_url_env_var_name` | `""` | Yes | Extra env var for the service URL (`CLOUDRUN_SERVICE_URL`). |
| `additional_services` | `[]` | Yes | List of additional Cloud Run services deployed alongside the main Superset application. Use to provision Celery workers or beat schedulers as independent Cloud Run services. Not referenced — setting this variable has no effect on deployment in this application module. |
| `additional_containers` | `[]` | Yes | In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). Use for sidecars the app must reach over a non-HTTP/loopback protocol that Cloud Run service-to-service cannot carry, e.g. a MongoDB the app connects to at 127.0.0.1:27017. The main (ingress) container starts after every sidecar whose startup_tcp_port is set. mount_nfs mounts the shared Filestore volume (requires enable_nfs=true) at nfs_mount_path, e.g. for a database data dir. Example: [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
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
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Superset as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size CPU/memory, add a second warm instance, see why Superset needs no always-on CPU here, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of Superset |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | Reschedule the metadata-database backup, take one on demand, and see what a restore reads |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against the app database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Superset with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | Add buckets and a GCS Fuse mount, and prove a dashboard survives a new revision because it lives in PostgreSQL |
| Lab 12 — Database Backend | Find Superset's metadata database and credentials, add env-var aliases, rotate the password automatically, and add your own init job without losing Superset's |
| Lab 13 — Cron Jobs, Additional Services & Sidecars | Add a scheduled Cloud Run Job that checks Superset's health endpoint on a schedule |
| Lab 14 — Observability & Health | Tune Superset's probes (and see which probe fields are live), create an uptime check and a custom alert policy |
| Lab 21 — Redis Cache | Turn on Redis for Superset's caches, see which variables it reads, and how several sites share the tenant's Redis |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
