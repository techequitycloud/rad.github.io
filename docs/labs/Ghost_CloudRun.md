---
title: "Ghost on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Ghost on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Ghost on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Ghost_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 35–50 minutes, most of it waiting for the first
deploy; each feature lab 10–40 minutes; every lab end to end about 7–8 hours.

Ghost is an open-source publishing platform for blogs, newsletters and paid-membership sites, a
Node.js application backed by MySQL. The **Ghost on Cloud Run** module builds a custom image from
the official `ghost:<application_version>` image (default `6.83.0`) with Cloud Build and deploys it
as a Cloud Run v2 service (gen2) listening on port 2368, backed by a MySQL 8.0 database on Cloud SQL
reached through the Cloud SQL Unix socket. It is a thin wrapper: the Ghost-specific pieces come
from the shared Ghost application configuration — the image (it adds a CA bundle, `curl`, `jq` and
the MySQL client to the base image), a start-up script, a `db-init` job (image `mysql:8.0-debian`)
that creates the `utf8mb4` database and its user, a `ghost-first-owner` job that creates the
site's owner before the site is public, and a `content` bucket — and everything else
(networking, secrets, jobs, backups, security and monitoring) comes from the App_CloudRun
foundation.

The start-up script does five things before handing over to the base image's own entrypoint: it
sets Ghost's public `url` to the service URL the foundation injects (`CLOUDRUN_SERVICE_URL`); it
maps the foundation's `DB_*` variables to Ghost's `database__connection__*` settings (a socket path
in `DB_HOST` becomes `database__connection__socketPath`); it maps `SMTP_*` variables to Ghost's
`mail__*` settings; it releases a knex-migrator migration lock older than two minutes, which is
what an interrupted boot leaves behind; and it stops the start if the site has no owner yet.
Ghost runs its own database migrations when it starts. On a new site that happens inside the
`ghost-first-owner` job, which starts Ghost privately; after a version change it happens on the
first start of the new revision. With `enable_nfs = true` (the default) Ghost's content
directory — uploaded images, themes and settings files — lives at `/mnt/nfs/content` on the shared
NFS server, so it survives revisions and scale-to-zero.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not Ghost's
publishing features. It is many labs in one: everyone deploys and verifies a baseline, then you
pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  signing in as Ghost's owner. Everyone does this.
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
| Task 1 | 1 | Deploy Ghost with defaults, sign in as the owner, and find every resource it created | 35–50 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Ghost as its own service account so no other app can read its database password | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Change the service description, bump `application_version` to a newer Ghost release, and trace the new image and revision it produces | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, keep one warm instance and see why Ghost runs at most one, and split traffic between revisions | 30–40 min | Low | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL and put Google sign-in in front of Ghost Admin and the site | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reschedule the database backup, take one on demand, see that it holds both the database and Ghost's content, and walk through restoring it | 20–30 min | Low | A dump to restore (taken in the lab) |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Stage ordered SQL scripts in a bucket and have the module run them against the app database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Ghost with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain, and move Ghost's `url` with it | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Add buckets and a GCS Fuse mount, and prove an uploaded image survives a restart | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Find Ghost's database and credentials, and run an automatic password rotation end to end | 30–40 min | Low | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own chained initialization job and a scheduled job that reports the size of Ghost's content directory | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Tune Ghost's probes, add a custom alert policy, and see why no uptime check is created | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | See which Redis variables the module injects, and confirm that Ghost does not use them | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Ghost from the RAD platform, sign in as its owner, and locate every resource it
  provisions.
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

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

Task 1 adds `SERVICE`, `GHOST_URL`, `DB_SECRET` and `SQL_INSTANCE`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Ghost (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the Ghost image with Cloud Build, creates the database password secret and
   the owner's password secret, and runs two jobs before it starts the service: `db-init` creates
   the MySQL database with `utf8mb4` and the database user, and `ghost-first-owner` starts Ghost
   privately, lets it create its tables, and creates the owner account. First deploys take roughly **20–35 minutes** (Cloud SQL and the
   image build dominate; Cloud SQL is skipped when `Services_GCP` already provides the instance).

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~ghost" --format="value(metadata.name)" --limit=1)
   PROJECT_NUMBER=$(gcloud projects describe "$PROJECT" --format="value(projectNumber)")
   GHOST_URL="https://$SERVICE-$PROJECT_NUMBER.$REGION.run.app"   # the URL Ghost is bound to
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~MYSQL" | head -1)
   echo "Service: $SERVICE"; echo "URL: $GHOST_URL"; echo "DB secret: $DB_SECRET"; echo "SQL: $SQL_INSTANCE"
   ```

   `GHOST_URL` is the project-number form of the service's `run.app` address, the same value the
   module publishes as its `service_url` output and the one the start-up script gives Ghost.
   `gcloud run services describe … --format="value(status.url)"` may print the other `run.app`
   form; both reach the service, but Ghost writes the first into its links.

The baseline with defaults: 1 vCPU / 512 MiB, scale to zero with at most **one** instance
(`max_instance_count = 1` — see Lab 4), request-based CPU billing, MySQL 8.0 over the Cloud SQL socket
(`enable_cloudsql_volume = true`), the NFS share mounted at `/mnt/nfs` with Ghost's content at
`/mnt/nfs/content` (`enable_nfs = true`), Redis variables injected (`enable_redis = true`, unused
by Ghost — Lab 21), and two buckets: `gcs-$SERVICE-data` (from `storage_buckets`) and
`gcs-$SERVICE-content` (added by the Ghost configuration; nothing mounts it by default).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. Select an existing project on the RAD platform or enter the ID of an external GCP project. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm the site is up:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$GHOST_URL/"         # expect 200 (the default Casper theme)
   curl -s -o /dev/null -w "%{http_code}\n" "$GHOST_URL/ghost/"   # expect 200 (Ghost Admin)
   ```

   `/` is what both the startup and liveness probes call. The startup probe waits 90 s before its
   first check and allows ten failures, because Ghost migrates its database when it starts on a new
   version (creating the whole schema took about 61 s in the test record; on a new site the
   `ghost-first-owner` job does that before the service starts).

2. Check what the start-up wiring gave Ghost:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('CLOUDRUN_SERVICE_URL','database__client','DB_HOST','DB_NAME','DB_USER','DB_PASSWORD','paths__contentPath','GHOST_CONTENT','SMTP_HOST','REDIS_HOST')})"
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
     | grep -E "Using CLOUDRUN_SERVICE_URL|Unix socket|migration lock|Content directory ready"
   ```

   Expected: `database__client = mysql`; `DB_HOST` = `/cloudsql/<project>:<region>:<instance>`
   (the socket); `DB_NAME` and `DB_USER` are the tenant-prefixed names the foundation created (not
   `ghost`); `DB_PASSWORD` is a secret reference; `paths__contentPath` and `GHOST_CONTENT` are both
   `/mnt/nfs/content`; `SMTP_HOST` is empty. The log shows `Using CLOUDRUN_SERVICE_URL`,
   `Detected Unix socket`, a migration-lock line and `Content directory ready and writable by
   node`.

3. Sign in as the owner: open `$GHOST_URL/ghost/` in a browser. The `ghost-first-owner` job created
   the owner before the site was public, so no setup page appears and a stranger cannot claim the site.
   Sign in with `admin@example.com` (the `admin_email` setting) and the generated password, stored in
   the secret `secret-<tenant><hash>-ghost-admin-password` (output `admin_password_secret`):

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret "$(gcloud secrets list --project "$PROJECT" --filter='name~ghost-admin-password' --format='value(name)' --limit=1)"
   ```

   Change the password and the address under your profile; the secret keeps the first password only. Then publish a short post and
   open it at `$GHOST_URL/` to confirm writes reach the database.

4. **Mail is not configured by default.** `SMTP_HOST` is empty, so Ghost has no working mail
   transport (Google Cloud blocks outbound port 25). Ghost 6 normally mails a code at every
   sign-in from a browser it does not know; because that code could not be sent, the module
   switches it off while no mail server is set, and you sign in with the password alone.
   Configure SMTP (Lab 6) for member sign-ups and newsletters; from then on Ghost mails the
   sign-in code to the staff member's address, so use an address you read.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Ghost as its own least-privilege service account inside a shared project.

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
resource_labels              = { environment = "lab", team = "blog" } # lowercase keys/values
dedicated_service_account_id = "ghost-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: ghost-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~ghost-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-content" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Ghost still works under the new identity (DB password, Cloud SQL socket and NFS reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$GHOST_URL/"   # expect 200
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
  it in a quiet period. Clearing it moves Ghost back to the shared account.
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

*Verified on `App_CloudRun`; not re-run on Ghost.*

---

### Lab 3 — Application Identity (Group 3)

> **Objective:** change how the application is named and versioned, and trace a version bump through to a new image and revision.

**You will:** set a display name and description · bump `application_version` and watch a new build and revision roll out · confirm which name must never change.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"ghost"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and Secret Manager secrets. Must be lowercase and contain no spaces. (e.g., 'ghost', 'ghost-prod') |
| `display_name` | `"Ghost Publishing"` | Yes | Human-readable name for the application. Shown in the platform UI, Cloud Run console, and monitoring dashboards. (e.g., 'Ghost Publishing', 'Ghost Production') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. Populates the Cloud Run service description field and platform documentation. (e.g., 'Ghost Publishing Platform on Cloud Run') |
| `application_version` | `"6.83.0"` | Yes | Version tag applied to the container image and used for deployment tracking. Increment this value to trigger a new image build and revision. (e.g., '6.83.0', 'latest') |

#### Step 1 — Configure

```hcl
description         = "Ghost publishing platform (lab)"   # becomes the Cloud Run service description
application_version = "<a newer 6.x tag>"                 # must exist as ghost:<tag> on Docker Hub
```

Pick a tag listed on Docker Hub's `ghost` page that is newer than the one running; the build uses
it as the base image (`FROM ghost:<application_version>`).

**What the Ghost-only fields in this group do:**

- `description` is **live**: the wrapper puts it in the Ghost configuration, and the foundation
  writes it to the Cloud Run service's description field. The `db-init` job's description is the
  same text.
- `display_name` is **inert** on this variant. The wrapper passes it as the foundation's display
  name, but the foundation takes the display name from the Ghost configuration, which sets none,
  so the monitoring dashboard is still titled `Cloud Run Application` whatever you type.

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build (about 3–5 minutes) and
creates a new revision; the description updates the service in place. Nothing is destroyed. On the
first start of the new revision Ghost migrates the database forward. Take a backup first (Lab 7) —
rolling the revision back does not undo a migration.

#### Step 3 — Verify

```bash
# The image tag follows application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/ghost:<your tag> (or its digest)

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Then read the version Ghost reports and check that your post is still there:

```bash
curl -s "$GHOST_URL/ghost/api/admin/site/" | python3 -m json.tool | grep -E '"version"|"url"'
curl -s "$GHOST_URL/" | grep -o "<title>[^<]*</title>"
```

The post survives because it is in Cloud SQL and the content directory is on NFS, not in the
revision. *Version bump, build and new revision verified on `App_CloudRun`; the
Ghost custom build itself is evidenced by the 2026-09-14 baseline, which rebuilt the image and
rolled revisions on it.*

#### Explore further

- The value `latest` is accepted, but the tag is then reused for every build, so you cannot tell from the tag what is running. To see exactly what runs, read the image **digest** from the revision instead (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Re-apply with the *same* version: no new build or revision is created — a rebuild needs a version change.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the form does not warn. Both are embedded in every resource name; a change creates a brand-new service, database, buckets and secrets and orphans or destroys the old ones.
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check rejects names that are too long.

#### Revert

Restore `description = "Ghost - Professional publishing platform"`. Leave `application_version` at
the bumped value: Ghost does not support running an older release against a database a newer one
has migrated.

---


---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Ghost correctly, set how many instances run and see why the maximum is one,
> and roll out safely with traffic splitting.

**You will:** raise CPU/memory · switch to always-allocated CPU · keep one instance warm and read
back the instance counts · tag and split traffic between revisions.
**Time:** 30–40 min · **Cost:** low — one always-on instance with always-allocated CPU while the lab's
settings are applied; revert at the end · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only (secrets, storage, IAM) without deploying the Ghost application container. Useful for staged rollouts or infrastructure-first workflows. |
| `container_image_source` | `"custom"` | Yes | Determines how the container image is sourced. Use '' to deploy the official Ghost image directly, or 'custom' to build a modified image from source using Cloud Build. Leave blank to use the module default. (e.g., '' or 'custom') |
| `container_image` | `""` | Yes | Full URI of the container image to deploy to Cloud Run. Leave blank to use the default Ghost image. Override when deploying a custom or mirrored image. (e.g., 'us-docker.pkg.dev/my-project/my-repo/ghost:6.83.0') |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. Specified in millicores (e.g., '1000m' = 1 vCPU) or whole numbers (e.g., '2'). Ghost requires a minimum of 1 vCPU for reliable operation; 2 vCPUs recommended for production. Defaulted to 1 vCPU for light/typical usage (observed CPU well under one core); raise to 2000m for production with heavy image processing/membership. (e.g., '2000m') |
| `memory_limit` | `"512Mi"` | Yes | Memory limit allocated to each container instance. Specified in Mi or Gi (e.g., '512Mi', '4Gi'). Ghost requires a minimum of 512Mi for reliable operation; 4Gi is recommended for production with active membership features. Defaulted to 512Mi for light/typical usage (observed ~150Mi); raise to 1Gi+ for production with active membership. (e.g., '4Gi') |
| `cpu_always_allocated` | `false` | Yes | When true, CPU is allocated at all times (cpu_idle=false, instance-based billing). Defaulted to false (request-based billing): Ghost serves content on request. Set true if you rely on Ghost's in-process scheduler running WITHOUT an inbound request — scheduled-post publishing and member/newsletter email batches (in the RAD stack email goes through Listmonk, so false is usually fine). |
| `container_port` | `2368` | Yes | TCP port that the Ghost application listens on inside the container. Cloud Run routes incoming HTTP traffic to this port. Must match the port Ghost binds to. Defaults to 2368. (e.g., 2368) |
| `execution_environment` | `"gen2"` | Yes | `gen2` is required for NFS and GCS Fuse; `gen1` with either is rejected at plan. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds that Cloud Run allows for a single request to complete before returning a 504 timeout. Increase for long-running Ghost operations such as newsletter sends or image processing. Valid range: 0–3600. (e.g., 300) |
| `enable_cloudsql_volume` | `true` | Yes | Mounts the Cloud SQL instance on the Cloud Run service as a volume exposing a Unix domain socket (at the cloudsql_volume_mount_path), enabling secure socket connections to Cloud SQL MySQL. Required when Ghost connects to Cloud SQL via a socket path. Disable only if connecting via TCP with a direct IP. |
| `service_annotations` | `{}` | Yes | Custom Kubernetes-style annotations applied to the Cloud Run service resource. Use for advanced Cloud Run configuration not exposed as a first-class Terraform attribute. (e.g., &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. These are in addition to resource_labels and can be used for service-level cost attribution or operational grouping. (e.g., &#123; category = "production", tier = "frontend" }) |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits and improve pull reliability in production environments. Disable only if the image is already available in a private registry. |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. Each entry assigns a percentage of traffic to a specific revision or the latest revision. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. Example: [&#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 90 }, &#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "app-00002", percent = 10 }]. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for standard HTTP/1.1 (default for most applications) or 'h2c' for HTTP/2 cleartext when the application supports it. (e.g., 'http1' or 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. The application's database configuration must reference this path when using socket-based connections. Only used when enable_cloudsql_volume is true. (e.g., '/cloudsql') |
| `max_instance_count` | `1` | Yes | Maximum number of Cloud Run container instances allowed to run concurrently. Acts as a cost ceiling and prevents runaway scaling. Must be greater than or equal to min_instance_count. Default 1: Ghost does not support several instances; each would run its own scheduler for scheduled posts and newsletters. Raise it only if you accept that. (e.g., 1) |
| `min_instance_count` | `0` | Yes | Instances kept warm. `0` = scale to zero. |

**Module-specific notes.** `min_instance_count` and `max_instance_count` reach the service. The
defaults are 0 and 1: Ghost scales to zero and runs at most one instance. The maximum is 1 because
Ghost does not support several instances; each would run its own scheduler for scheduled posts and
newsletters. `container_port`, `cpu_limit`, `memory_limit`, `cpu_always_allocated`,
`enable_cloudsql_volume` and `container_image_source` are live.

#### Step 1 — Configure

```hcl
cpu_limit            = "2000m"   # 2 vCPU: faster image processing and Admin
memory_limit         = "1Gi"     # the module's guidance for active membership sites (default 512Mi)
cpu_always_allocated = true      # CPU between requests, for Ghost's in-process scheduler
min_instance_count   = 1         # one warm instance: no cold start, the scheduler keeps running
max_instance_count   = 1         # the default: one Ghost process
timeout_seconds      = 600       # large image uploads and imports
service_labels       = { tier = "blog" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Expected: `cpu: 2000m` (or `'2'`), `memory: 1Gi`, `cpu-throttling: 'false'` (always-allocated),
`timeoutSeconds: 600`, plus your label and annotation — and `minScale: '1'` with `maxScale: '1'`.
*Resource, billing-mode and label changes verified on
`App_CloudRun`; not re-run on Ghost. That the instance counts reach the
service is read from the module's code.*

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
  REVISION entry without `revision`, fail the plan. Both revisions share one database, so split
  only between revisions of the same Ghost version.
- **Scheduled posts.** Ghost publishes scheduled posts from inside the running process. With the
  instance reaped at idle (the default, `min_instance_count = 0`), nothing runs that scheduler; a post scheduled
  for a quiet hour is not published at that time. Whether Ghost catches up on its next start was
  not measured. `cpu_always_allocated = true` only helps while an instance is alive.

#### Watch out for

- **One instance at most by default.** Ghost is designed to run as a single process: its scheduler
  and caches are per process, and the start-up script releases a migration lock on the assumption
  that no other instance is migrating. If you raise `max_instance_count`, a burst of traffic can
  start several Ghost instances against one database and one content directory, each with its own
  scheduler for scheduled posts and newsletters. Raise it only if you accept that.
- `memory_limit` below 512 MiB is rejected by gen2 Cloud Run.
- `container_port` must stay 2368 — Ghost listens there.
- `execution_environment = "gen1"` is refused at plan time while NFS is on.
- Changing `container_image_source` to anything but `custom` deploys an image without the start-up
  script, so Ghost gets no database mapping, no `url` and no content-directory preparation. Its
  form text suggests `''` deploys the official image; an empty value in fact falls back to the
  module's `custom` build.

#### Revert

```hcl
cpu_limit            = "1000m"
memory_limit         = "512Mi"
cpu_always_allocated = false
min_instance_count   = 0
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Reverting creates one more revision.

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Ghost's `run.app` URL and require a Google
> sign-in before anyone sees the site or Ghost Admin.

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
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access the Ghost application. Uses Cloud Run's native IAP integration — no load balancer required. When enabled, configure iap_authorized_users and iap_authorized_groups to grant access. Recommended for internal or admin-facing deployments. |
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
curl -s "$GHOST_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `$GHOST_URL/ghost/` returns 200.
*Verified on `Odoo_CloudRun`; not re-run on Ghost.*

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$GHOST_URL/"`
  now returns **403**, while a browser signed in as an authorised user reaches the site. IAP
  covers the whole service, so the public blog is closed too — use it for a private or staging
  Ghost, not a public publication.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Ghost reachable by
  nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Ghost's outbound calls (SMTP, Stripe, oEmbed lookups)
  through Cloud NAT. Check the service still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; Ghost's own 404 page =
  wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a sign-in in front of Ghost; Ghost Admin still requires its own staff login behind it.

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
| `environment_variables` | see `variables.tf` | Yes | Plain-text environment variables injected into the Cloud Run revision at runtime. Use for non-sensitive Ghost configuration such as SMTP settings, feature flags, or API endpoints. The entrypoint maps SMTP_* into Ghost's native mail__* config when SMTP_HOST is set (explicit mail__* vars win). Use port 587 (STARTTLS, SMTP_SSL=false) or 465 (implicit SSL, SMTP_SSL=true) — Google Cloud blocks all outbound port-25 traffic. For sensitive values use secret_environment_variables instead. (e.g., &#123; SMTP_HOST = "smtp.example.com", SMTP_PORT = "587" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables into the Cloud Run revision. Map of environment variable name to Secret Manager secret name. The secret value is resolved at runtime; the plaintext is never stored in Terraform state. (e.g., &#123; API_KEY = "my-api-key-secret", DB_PASSWORD = "ghost-db-password" }) |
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

`LAB_PASSWORD`'s value no longer appears anywhere in the service description — only a secret reference does — yet the container still sees `LAB_PASSWORD=not-a-real-secret`. *Verified on `App_CloudRun`; not re-run on Ghost.*

**Ghost's own use of this group: mail.** `environment_variables` ships with Ghost's SMTP keys
(`SMTP_HOST` empty, `SMTP_PORT = "587"`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SSL = "false"`,
`EMAIL_FROM = "ghost@example.com"`). When `SMTP_HOST` is non-empty the start-up script maps them to
Ghost's `mail__transport = SMTP`, `mail__options__*` and `mail__from`; any `mail__*` variable you
set yourself wins. Passing `environment_variables` replaces the whole map, so to turn mail on
restate the SMTP keys with real values, and put the password in Secret Manager:

```hcl
environment_variables = {
  SMTP_HOST  = "<your-smtp-host>"
  SMTP_PORT  = "587"            # 587 with SMTP_SSL = "false" (STARTTLS), or 465 with "true"
  SMTP_USER  = "<your-smtp-user>"
  SMTP_SSL   = "false"
  EMAIL_FROM = "<your-sender-address>"
}
secret_environment_variables = { SMTP_PASSWORD = "<a secret holding the SMTP password>" }
```

Then look for `Mapped SMTP_* to Ghost mail__* config` in the service log. This mapping comes from
the module's start-up script; sending mail through it was not part of the test record — *code
only*.

#### Explore further

- Reference a secret that does not exist (`{ MISSING = "no-such-secret" }`) and read the failure — referenced secrets must exist before deployment.
- Change `secret_rotation_period` to `"604800s"` (7 days) and check `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Try `"604800"` without the `s` to see the plan-time format check.
- Name a variable `SMTP_PASSWORD_SECRET_NAME`: names like `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` and `*_PUBLIC_KEY` are deliberately left as plain text.

#### Watch out for

- A `run.googleapis.com/…` key in `service_annotations` fails the apply — those are system annotations.
- Secret values are read at **instance start**; adding a new secret version does not reach running instances until a new instance starts.
- `secret_rotation_period` only schedules a notification. Without `enable_auto_password_rotation` (Lab 12) nothing is rotated.
- `SMTP_PASSWORD` set in `environment_variables` is moved into Secret Manager automatically (it is credential-named), so it is not exposed even if you put it there; `secret_environment_variables` is still the cleaner place.

#### Revert

Set `environment_variables` back to the module's SMTP defaults shown in the settings table (or `{}`), `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** schedule Ghost's backups, take one on demand, see what a backup contains, and
> know how to restore one.

**You will:** change the backup schedule and retention · run an on-demand backup and open the
archive · walk through (or run) a restore.
**Time:** 20–30 min · **Cost:** low (bucket storage) · **Prerequisites / external setup:** a
restore needs a file staged in `gs://gcs-$SERVICE-backups/`. Ghost ships no validation dump, so
the restore step uses a backup you take in this lab, and it **restores over the live database**.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression defining when the automated database and NFS backup job runs. Uses standard Unix cron format in UTC. Leave empty to disable scheduled backups. (e.g., '0 2 * * *' for daily at 02:00 UTC, '0 */6 * * *' for every 6 hours) |
| `backup_retention_days` | `7` | Yes | Days the backup job keeps its archives in `gcs-$SERVICE-backups`: after a new backup is complete it removes older ones and keeps the newest three. Not a bucket lifecycle rule. |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. When true, the module runs a Cloud Run job to restore the backup file specified by backup_file from the source defined in backup_source. Configure backup_source, backup_file, and backup_format before enabling. |
| `backup_source` | `"gcs"` | **No** | Source system from which the backup file is retrieved for import. Use 'gcs' to import from a Cloud Storage path, or 'gdrive' to import from a Google Drive file ID. GCS is recommended for production due to better security and performance. Only used when enable_backup_import is true. |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`: a file name in the backups bucket, or the file ID when `backup_source = "gdrive"`. |
| `backup_format` | `"sql"` | Yes | Format of the backup file to be imported. For GCS sources, all formats are supported. For Google Drive sources, use 'sql', 'tar', or 'zip'. Only used when enable_backup_import is true. (e.g., 'sql', 'gz', 'tar') |

#### Step 1 — Configure

**`backup_uri` does nothing.** This module also has a `backup_uri` field asking for a full
`gs://` URI. The wrapper does not pass it on, so its value is never used; the import reads only
`backup_file` (on the form), a path inside the module's backups bucket.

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
gcloud storage cp "$LATEST" ./ghost-backup.tar.gz
tar -tzf ghost-backup.tar.gz | head -20
```

*Verified on WordPress, the MySQL reference (see the [WordPress lab](Wordpress_CloudRun.md)), Lab 7, which runs the same export job against the same Cloud SQL
for MySQL path and, like Ghost, has NFS on; not re-run on Ghost.* There the export was one
`.tar.gz` holding `database.sql` (a MySQL dump of the app's tables) and `nfs_files/`, a copy of the
NFS share. For Ghost that means `database.sql` holds posts, members, staff users and settings, and
`nfs_files/` should hold `content/` — uploaded images, themes and settings files — because that is
where Ghost writes them on this module (Task 2).

**Restore (optional, lab deployments only).** The import reads the file named in
`backup_file` on the form (default `backup.sql`) inside the backups bucket. Stage the
database part of the archive under that name, then apply a second update:

```bash
tar -xzf ghost-backup.tar.gz                      # then find database.sql in the listing above
gcloud storage cp <path-to>/database.sql "gs://gcs-$SERVICE-backups/backup.sql"
```

```hcl
enable_backup_import = true     # restore once during this apply
backup_source        = "gcs"
backup_format        = "sql"
```

This restores the database only; Ghost's content files stay as they are on the NFS share. The
restore was not run on Ghost or on the MySQL reference — treat it as *code only*.

#### Explore further

- Trigger the scheduled path instead of the job: `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- For a portable copy of the content alone, use Ghost's own **Settings → Advanced → Import/Export**
  (a JSON export of posts and settings); it does not include images or themes.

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

`binauthz_evaluation_mode` is not on Ghost's form, and this wrapper does not pass it on: the
evaluation mode comes from the project's Binary Authorization policy (created as `ALWAYS_ALLOW`
when the module creates it). A CI/CD trigger builds from **your** repository, so point it at a fork
that carries Ghost's Dockerfile and start-up script; the default deployment builds from the
module's own files and needs no repository.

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

> **Objective:** run your own ordered SQL scripts against the Ghost database as part of a
> deployment.

**You will:** stage two interdependent MySQL scripts in a bucket · run them through the module's
job · prove they ran in order, as the app user.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket for the
scripts. This lab uses the module's own backups bucket, which always exists.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs job `$SERVICE-custom-sql`, executing every `.sql` under the path in lexicographic order. Requires a bucket, a path and a database (plan-time checks). |
| `custom_sql_scripts_bucket` | `""` | Yes | Name of the GCS bucket containing the SQL scripts to execute against the database (without the gs:// prefix). The Cloud Run service account must have read access to this bucket. Required when enable_custom_sql_scripts is true. (e.g., 'my-sql-scripts-bucket') |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket from which SQL scripts are synchronised and executed. All .sql files found under this prefix are run in lexicographic order. Name scripts with numeric prefixes to control execution order (e.g., '001_schema.sql', '002_data.sql'). Required when enable_custom_sql_scripts is true. (e.g., 'scripts/init/', 'migrations/v2/') |
| `custom_sql_scripts_use_root` | `false` | Yes | `true` runs as the instance's root user instead of the app user. |
| `nfs_instance_name` | `""` | **No** | Target a specific NFS VM instead of auto-discovery. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for an inline NFS VM (standalone mode only). Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**`nfs_instance_name` and `nfs_instance_base_name`** are also in this group on Ghost. They choose
the NFS server behind `enable_nfs`: an existing VM by name, or the base name for one this
deployment creates when none is found. Leave both at their defaults on a `Services_GCP`
foundation, which provides the server Ghost's content lives on.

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
before `02-insert.sql`, each followed by `✓ Script … executed successfully`. *Verified on
WordPress, the MySQL reference (see the [WordPress lab](Wordpress_CloudRun.md)), Lab 9; not re-run on Ghost.* To see the row, open **Cloud SQL Studio** on
`$SQL_INSTANCE`, sign in to the Ghost database with the user and password from Lab 12 and run
`SELECT * FROM lab_order;`.

#### Explore further

- Add `03-user.sql` with `CREATE USER IF NOT EXISTS 'labreader'@'%' IDENTIFIED BY '<pw>';` and
  run it with `use_root = false`, then `true`, to see which statements need the root user.
- Set `enable_custom_sql_scripts = true` with an empty path and read the plan-time error (an empty
  prefix would silently run nothing).

#### Watch out for

- Every `.sql` under the prefix runs, on every apply where the job executes. Write idempotent
  scripts (`IF NOT EXISTS`).
- Do not edit Ghost's own tables from SQL: Ghost caches settings in memory and its migrations
  expect its schema. Use Ghost Admin or the Admin API.
- `use_root = true` runs arbitrary SQL with instance-wide privileges on a **shared** instance.

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket and path; apply. Delete the staged
files with `gcloud storage rm "gs://gcs-$SERVICE-backups/sql/**"`. The `lab_order` table stays in
the database; drop it from Cloud SQL Studio if you like.

---



---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Ghost behind a global HTTPS load balancer with a web application firewall,
> optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Ghost on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
on CDN.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor Web Application Firewall (WAF) security policy fronted by a Global HTTPS Load Balancer. Provides protection against OWASP Top 10 threats, DDoS mitigation, and IP allowlist/denylist controls. When enabled, configure application_domains with your custom domain names. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted to bypass certain network restrictions for administrative access. Use to allowlist office or VPN IP ranges for direct access to the Cloud Run service or Cloud SQL. (e.g., ['203.0.113.0/24', '198.51.100.0/24']) |
| `application_domains` | `[]` | Yes | List of custom domain names to associate with the Cloud Armor Load Balancer. The module provisions Google-managed SSL certificates for each domain. DNS must be configured to point to the load balancer IP before certificates can be provisioned. Only used when enable_cloud_armor is true. (e.g., ['app.example.com', 'www.example.com']) |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer to cache static assets and API responses at Google's edge locations. Reduces latency for end users and offloads traffic from the Cloud Run service. Only used when enable_cloud_armor is true. |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry for this deployment. Acts as a safety net — images beyond this count are eligible for deletion by other cleanup policies but are not deleted independently. Only applies to the inline-created repository and is scoped to this deployment's images by package name. Set to 0 to disable the retention guard. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images (dangling layers and intermediate build artefacts) from the inline-created Artifact Registry repository. Only affects images scoped to this deployment's application name — other images in the same repository are not touched. (e.g., true)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion from the inline-created Artifact Registry repository. Images within the max_images_to_retain count are always kept regardless of age. Only affects images scoped to this deployment's application name — other images in the same repository are not touched. Set to 0 to disable age-based deletion. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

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

# Ghost through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                                 # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$GHOST_URL/"                               # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**. *Verified on `Odoo_CloudRun`; not re-run on Ghost.*

**Move Ghost's `url` to the new hostname.** Ghost writes its configured `url` into every link,
image URL, canonical tag and RSS entry, and serves Ghost Admin only on that origin. The module
sets it from `CLOUDRUN_SERVICE_URL` — the `run.app` address the load balancer has just closed. The
start-up script gives an explicit `url` environment variable the highest priority, so set it
(Lab 6) and apply once more:

```hcl
environment_variables = {
  url       = "https://<lb-host-or-domain>"   # Ghost's public URL; admin__url follows it unless set
  SMTP_HOST = ""                              # restate the SMTP defaults you want to keep
  SMTP_PORT = "587"
  SMTP_SSL  = "false"
  EMAIL_FROM = "ghost@example.com"
}
```

Then the log shows `Using explicit URL from environment` and `/ghost/` loads through the load
balancer — *code only*: the priority order is in the start-up script, but this was not run.

#### Explore further

- **Custom domain:** create an `A` record for `blog.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["blog.<your-domain>"]` and use that host for `url`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Check CDN hits with `curl -sI "https://$LB_HOST/favicon.ico" | grep -i -E "age|cache"`
  on repeated requests.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- Changing `url` rewrites links Ghost generates from then on; links already stored in post
  content keep the old host. Decide on the final hostname before you publish.
- CDN caches public pages; Ghost Admin (`/ghost/`) and member pages are personalised. Watch for
  stale pages after you publish until the cache expires.
- Do not combine CDN with IAP (Lab 5).

#### Revert

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Reverting deletes the load balancer, policy, certificate and IP and sets ingress back to your
`ingress_settings` value (`all`). Remove the `url` entry from `environment_variables` too, or
Ghost keeps pointing at the deleted hostname. Remove any DNS record you created.

---


---

### Lab 11 — Cloud Storage & NFS (Group 11)

> **Objective:** add buckets and GCS Fuse mounts, and prove that an image uploaded to Ghost
> survives a restart.

**You will:** add a bucket and a GCS Fuse mount · read the NFS mount back · do a
write-restart-read on an uploaded image.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised in the group test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Master switch for `storage_buckets`. |
| `storage_buckets` | see `variables.tf` | **No** | List of GCS buckets to provision for the application. Each entry defines a bucket with a name suffix (appended to the project and app name), storage class, versioning, lifecycle rules, and access controls. Only used when create_cloud_storage is true. Example: [&#123; name_suffix = "content", location = "US", storage_class = "STANDARD", force_destroy = true, versioning_enabled = false, public_access_prevention = "enforced" }]. |
| `enable_nfs` | `true` | **No** | Provisions a shared network folder (NFS) and mounts it into the Cloud Run service as a shared persistent volume. REQUIRED for durable Ghost content: uploaded images, themes and settings are written under &lt;nfs_mount_path>/content. With enable_nfs = false Ghost keeps its content on the container's own disk, which does not survive an instance replacement. When enabled, configure the container mount path using nfs_mount_path. Requires gen2 execution environment. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Ghost's content directory (uploaded images, themes, settings) is placed at &lt;nfs_mount_path>/content, and GHOST_CONTENT plus paths__contentPath are set to it automatically -- without both, uploads land on ephemeral container disk and are lost when the instance is replaced. Only used when enable_nfs is true. (e.g., '/mnt/nfs', '/mnt', '/data') |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes inside the container using GCS Fuse. Each entry specifies the bucket name, container mount path, and optional mount options. Requires gen2 execution environment. Example: [&#123; name = "content", bucket_name = "my-ghost-content", mount_path = "/var/lib/ghost/content", readonly = false }]. |
| `manage_storage_kms_iam` | `false` | **No** | Creates the project CMEK key ring/`storage-key` if absent and grants the service account encrypt/decrypt on it. |
| `enable_artifact_registry_cmek` | `false` | **No** | Creates an Artifact Registry KMS key and grants the registry service identity. **[External]** in the sense that it changes project KMS state. |

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the extra mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

`storage_buckets` replaces the module's list, so restate `data`. The `content` bucket comes from
the Ghost configuration, not from this list, and stays whatever you set here. Do not mount a bucket
under `/var/lib/ghost/content` while `enable_nfs = true`: Ghost reads `/mnt/nfs/content`, so such a
mount stays permanently empty (the module's example configuration used to do exactly that).

#### Step 2 — Apply

Creates `gcs-$SERVICE-media` and rolls a new revision with the extra volume. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|server:|path:"
# expect gcs-$SERVICE-media at /mnt/gcs-media, the NFS volume at /mnt/nfs, and /cloudsql
```

*Bucket creation and GCS Fuse mounts verified on `Odoo_CloudRun`; not re-run on Ghost.*

**Write-restart-read on an uploaded image.**

1. In Ghost Admin, open a post, insert an image from your computer, and publish or update it.
2. Force a new revision (scale-to-zero has the same effect):

   ```bash
   gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --update-env-vars=LAB_RESTART="$(date +%s)"
   ```

3. Reload the post: the image must still load. Its URL has the form
   `$GHOST_URL/content/images/<year>/<month>/<file>`, and the file lives at
   `/mnt/nfs/content/images/…` on the share. (The next **Update** removes `LAB_RESTART`; that is
   harmless.)

*Verified on Ghost itself in the 2026-09-14 baseline: an image uploaded through the Admin API
landed under `/mnt/nfs/content/images/` and was read back byte-identical after two revision
changes and a full image rebuild.*

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.
- Change `nfs_mount_path` to `/mnt/share`: the module moves `paths__contentPath` and
  `GHOST_CONTENT` with it to `/mnt/share/content`. That is a new, **empty** directory — Ghost
  seeds it with the default theme on start, but your uploaded images stay behind in the old
  directory on the share. Do this only on a fresh deployment.

#### Watch out for

- **Do not turn `enable_nfs` off on a site with content.** Ghost then keeps its content on the
  container's own disk: uploads disappear on the next restart or scale-to-zero while the posts
  that reference them survive in the database, so the site shows broken images rather than an
  error.
- Removing an entry from `storage_buckets` (including the default `data`) deletes that bucket and
  its contents (`force_destroy` defaults to true).
- `enable_nfs`'s form text describes "a Cloud Filestore (NFS) instance"; on a `Services_GCP`
  foundation the share is the shared NFS VM.
- `execution_environment = "gen1"` with NFS or GCS Fuse is rejected at plan (Lab 4).

#### Revert

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-media` and removes the extra mount.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** find Ghost's MySQL identity and rotate its password automatically — and see what
> a running Ghost does when you do.

**You will:** confirm which variables really name the database · enable automatic password
rotation and run it end to end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) ·
**Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"MYSQL_8_0"` | **No** | Cloud SQL database engine to provision. Ghost requires MySQL. Use 'MYSQL' or 'MYSQL_8_0' for version-pinned deployments. (e.g., 'MYSQL_8_0') |
| `db_name` | `"ghost"` | Yes | Name of the database to create within the Cloud SQL MySQL instance. Injected into the Ghost application as the database name configuration. (e.g., 'ghost', 'ghost_prod') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"ghost"` | Yes | Username of the database user created for the Ghost application. Injected into the application as the database user configuration. (e.g., 'ghost', 'ghost_svc') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | **No** | Length of the generated password (16–64). Changing it on a running deployment breaks database login — see *Watch out for*. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job using Cloud Run and Eventarc. When enabled, the database password is rotated on the schedule defined by secret_rotation_period, and the new value is propagated to the application via Secret Manager. Requires secret_rotation_period to be set. |
| `rotation_propagation_delay_sec` | `90` | Yes | Number of seconds to wait after a database password rotation event before restarting the Cloud Run service to pick up the new secret value. Allows Secret Manager replication to complete before the application reconnects. (e.g., 90) |

**`db_name`, `db_user` and `database_type` do not change anything.** Their form text says the name
and user are injected into Ghost; they are not. The foundation always creates the MySQL database and
user under tenant-prefixed names derived from the service name (hyphens become underscores) and
injects those as `DB_NAME` and `DB_USER`, which the start-up script hands to Ghost. The engine is
fixed to `MYSQL_8_0` by the Ghost configuration; the `database_type` field is not read. Leave all
three at their defaults. (The same `db_name`/`db_user` behaviour was read back live on WordPress.)
The env-var alias fields the foundation offers (`db_host_env_var_name` and the like) are not on
Ghost's form, and Ghost does not need them: the start-up script already maps the canonical names.

#### Step 1 — Configure

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Step 2 — Apply

**Update**. Adds the rotation job, dispatcher service, Eventarc trigger and a dedicated rotator
service account (about 4 minutes).

#### Step 3 — Verify

```bash
# The database and user the foundation really created
gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)" | grep -v _schema
gcloud sql users list --instance="$SQL_INSTANCE" --project="$PROJECT" --format="value(name)"
```

Expect a database and a user named after the service (for example `ghost<tenant><hash>`), not
`ghost`.

Now rotate the password end to end:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -o /dev/null -w "%{http_code}\n" "$GHOST_URL/ghost/api/admin/site/"
```

Expect `=== Rotation complete. New=… Old=… ===` and a new `ENABLED` version with the previous one
`DISABLED`. *Verified on WordPress, the MySQL reference (see the [WordPress lab](Wordpress_CloudRun.md)), Lab 12, and on `Odoo_CloudRun` for PostgreSQL; not re-run on Ghost.* On WordPress the rotator rolled a new revision on the new
password (a `Step 4b: Rolling a new revision` line) and the site returned after about 36 seconds.
Ghost reads `DB_PASSWORD` once, at start-up, and keeps a pool of open connections, so expect the
same: if there is no `Step 4b` line, force a fresh revision yourself with
`gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" --update-env-vars=ROTATION_CHECK="$(date +%s)"`,
then sign in to Ghost Admin and open a post.

#### Explore further

- The `db-init` job drops and re-creates the Ghost user with the password currently in Secret
  Manager. Run it by hand after a rotation
  (`gcloud run jobs execute "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --wait`) and
  read its log (`User created with privileges`) — the database and the secret stay in step.
- With Cloud SQL Studio, open the Ghost database as the service user and run
  `SELECT locked, acquired_at, released_at FROM migrations_lock;` — the lock the start-up script
  releases when a previous boot was interrupted.

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** It writes a new password to Secret Manager while the database still holds the old one. Recover by re-running the idempotent database job: `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Use `enable_auto_password_rotation` to change passwords.
- **Do not change `database_type`** expecting a different engine: the field is ignored, and Ghost
  6 supports MySQL 8 only in production.

#### Revert

Set `enable_auto_password_rotation = false` and apply. The rotation job, dispatcher, trigger and
rotator account are removed; the database keeps the most recent password, which matches the latest
secret version.

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring jobs around Ghost while keeping the module's
> own jobs, `db-init` and `ghost-first-owner`.

**You will:** chain a job after `db-init` · add a nightly job that reports the size of Ghost's
content directory · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during or after deployment to initialise the application. Common uses include database schema migrations, seed data loading, and Ghost configuration setup. Each job runs sequentially in the order listed unless depends_on_jobs is specified. Set execute_on_apply = true to run the job on every Terraform apply. Example: [&#123; name = "db-migrate", image = "ghost:6.83.0", command = ["node", "-e", "require('./core/boot')"], execute_on_apply = true }]. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs triggered by Cloud Scheduler. Each entry defines the job container, schedule in cron format, resource limits, and optional NFS or GCS volume mounts. Set paused = true to disable a job without removing it. Example: [&#123; name = "newsletter-send", schedule = "0 9 * * 1", image = "ghost:6.83.0", command = ["node", "newsletter.js"] }]. |

#### Step 1 — Configure

```hcl
initialization_jobs = [
  { # your job, chained after the module's db-init; mount_nfs mounts the share at nfs_mount_path
    name = "lab-marker", description = "Write a marker to the NFS share"
    image = "alpine:3.19", mount_nfs = true, depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["date -u > /mnt/nfs/lab-marker.txt && echo 'lab init job ran' && cat /mnt/nfs/lab-marker.txt"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "content-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /mnt/nfs/content && ls /mnt/nfs/content"]
  mount_nfs = true, cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

The foundation merges your list with the module's jobs **by name**, so Ghost's `db-init` and
`ghost-first-owner` stay without being restated. An entry with one of these names replaces that job.

#### Step 2 — Apply

Creates `$SERVICE-lab-marker`, `$SERVICE-content-size` and the scheduler trigger, and runs the
init chain in order. About 5 minutes.

#### Step 3 — Verify

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-content-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-content-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-content-size\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # the size, then Ghost's content sub-directories (images, themes, …)
```

Expected: both init jobs succeeded, `lab-marker` after `db-init`; the scheduler is `ENABLED` with
your cron; and the manual run logs the content directory's size and its sub-directories.
*Verified on `Odoo_CloudRun` and on WordPress, the MySQL reference (see the [WordPress lab](Wordpress_CloudRun.md)), Lab 13; not re-run on Ghost.*

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- Add `secret_env_vars` to a job to give it a secret, as `db-init` receives the database password.

#### Watch out for

- Naming one of your jobs `db-init` replaces Ghost's database job — the database and user would
  then no longer be created on a fresh deployment. Naming one `ghost-first-owner` replaces the job
  that creates the owner, and a new site does not start without an owner.
- Init jobs bypass the image's entrypoint; they are plain containers with your command. A job
  that runs the Ghost image gets none of the start-up script's database or content wiring.
- Do not write into `/mnt/nfs/content` from a job: the start-up script and the base image
  require every file there to be owned by the `node` user, and fail the boot otherwise.
- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

Your jobs and the trigger are deleted; `db-init` and `ghost-first-owner` are unaffected. The marker file stays on the share;
it is a few bytes.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** tune Ghost's probes to its boot time, add your own metric alert, and see why this
> module gets no uptime check while it scales to zero.

**You will:** inspect and adjust the live probes · add a request-volume alert · request an uptime
check and read back that none is created.
**Time:** 20 min · **Cost:** small · **Prerequisites:** `support_users` (Lab 2) if you want
notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe, which determines when the Ghost container is ready to receive traffic after starting. Cloud Run will not route requests to the instance until this probe succeeds. Ghost 6.x requires a generous initial_delay_seconds due to database migration and theme compilation on first boot. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 90, timeout_seconds = 10, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe, which periodically checks whether the running Ghost container is healthy. If the probe fails failure_threshold consecutive times, Cloud Run restarts the container. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check that periodically sends HTTP requests to the Ghost application from multiple global locations. Triggers an alert if the endpoint becomes unreachable. The check_interval and timeout values must be specified in seconds with an 's' suffix. Example: &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

On this module `startup_probe` and `liveness_probe` are live (the Ghost configuration passes them
to the service) and both default to `GET /`, Ghost's public home page, which only answers once
Ghost has migrated and connected to MySQL. The startup probe allows 90 s + 10 × 10 s.

#### Step 1 — Configure

```hcl
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "ghost-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

#### Step 2 — Apply

Creates your alert policy (and the CPU and memory policies, if not already present) and rolls a
new revision for the probe change. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
```

Expected: the liveness probe shows `periodSeconds: 60`; a policy `$SERVICE-ghost-request-volume`;
and **no uptime check**, even though you enabled one. The foundation creates an uptime check only
for a service whose deployed minimum is at least one instance, and this module's default minimum
is 0 (Lab 4), so `uptime_check_config` has no effect on Ghost until you set `min_instance_count = 1`. *Probe changes, and the uptime-check
gate reading the deployed minimum, verified on `Odoo_CloudRun`; not
re-run on Ghost. That Ghost's deployed minimum is 0 by default is read from the module's code.*

#### Explore further

- Watch a cold start: let the service idle for 20 minutes, then time
  `curl -s -o /dev/null -w "%{http_code} %{time_total}\n" "$GHOST_URL/"`. The first request
  pays Ghost's boot (no migrations after the first deploy).
- Edit `health_check_config` or `startup_probe_config` (group 0) and watch nothing change on the
  revision — confirming which fields are live.

#### Watch out for

- Do not point a probe or an external monitor at `/healthz`: Cloud Run's front end answers that
  path itself, so an external check would fail forever while the service is healthy.
- Do not shorten the startup probe's delay much below its default: after every version upgrade Ghost runs its migrations before `/` answers.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** see exactly what the module tells the application about Redis, and how setting a password changes it.

**You will:** read the injected Redis variables · change the port · set `redis_auth` and observe what is added and what is removed.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `true` | **No** | Enables Redis as the Ghost caching backend. When true and no redis_host is provided, the module defaults to using the NFS server IP as the Redis host. Recommended for production deployments to improve page load times and reduce database load. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server used by Ghost for caching. Leave blank to default to the NFS server IP when enable_redis is true. Override with an external Redis host such as a Memorystore instance. (e.g., '10.0.0.5', 'redis.example.internal') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. Must match the port configured on the Redis instance. Ghost uses this to connect for cache operations. (e.g., '6379') |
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
| `""` (baseline) | `REDIS_HOST` = NFS VM IP, `REDIS_PORT` = 6379, and `REDIS_URL` — as a secret reference, with `RAD_REDIS_PASSWORD`, `RAD_REDIS_USERNAME` and `RAD_REDIS_AUTH_REQUIRED`, when the tenant has a Redis password; otherwise plain |
| set | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` as a secret reference — **no `REDIS_URL`** |

`REDIS_HOST` equals `NFS_SERVER_IP` when `redis_host` is empty — check both in the same output.
*The injected variables were verified on `App_CloudRun`; not re-run on Ghost.*

**Ghost does not use these variables.** The form describes Redis as "the Ghost caching backend",
but nothing in the module maps `REDIS_*` into Ghost's configuration, and Ghost does not read
`REDIS_HOST` or `REDIS_URL` by those names; its cache stays in process memory. Turning
`enable_redis` off removes the variables and changes nothing Ghost does. Wiring Ghost to Redis
would take Ghost's own cache-adapter settings, which this module does not provide.

#### Explore further

- Set `enable_redis = true`, `redis_host = ""` and `enable_nfs = false` in a project with no discoverable NFS server: the plan fails, because there is no host to fall back to.

#### Watch out for

- An app that reads only `REDIS_URL` loses its Redis configuration the moment you set `redis_auth`; such an app must build the URL itself from `REDIS_HOST`, `REDIS_PORT` and `REDIS_AUTH`.
- `redis_port` and `redis_auth` describe the server; they do not change it. Setting them wrong yields an app that cannot connect while the deploy succeeds.
- Set `enable_redis = false` for apps that do not use Redis — Ghost is one. It is not update-safe
  on the form only because it can change which NFS resources the deployment needs; with the shared
  NFS server it removes the Redis environment variables and nothing else.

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

*Audit logging and the VPC-SC skip path verified on `App_CloudRun`; not re-run on Ghost.*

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

2. **Scale** by changing the min/max instance inputs and clicking **Update** on the deployment
   details page (Lab 4). By default Ghost scales to zero and runs at most one instance, because
   each instance would run its own scheduler for scheduled posts and newsletters. Size the
   instance with `cpu_limit` and `memory_limit`. A manual `gcloud` edit of the scaling would be
   reverted on the next apply.

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; a new image builds and a new revision rolls out, and Ghost migrates the database on its first start. See Lab 3.

4. **Manage secrets, storage, and jobs:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Re-run a database job** when credentials and database drift apart (for example after a password-length change): `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. The init jobs run again on an **Update** only when a job's definition or script, or the app's image, has changed.

6. **Take a backup before risky changes**: `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Open a database session** for inspection or maintenance. The shared instance is usually private-IP only, so use **Cloud SQL Studio** in the console (database and user `$SERVICE` with hyphens as underscores, as listed in Lab 12; password from `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). If the instance has a public IP, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="<db-user>"` also works.

8. **Mind regional quotas.** Never use `gcloud run services update --scaling=0`, which pins the service to zero instances permanently while still reporting `Ready`.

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
   / memory utilisation. The module creates CPU and memory alert policies when monitoring is configured (`support_users`, `alert_policies` or an uptime check). It creates no **uptime check** for Ghost while the service scales to zero, which is the default (Lab 14); review Alerting → Policies instead.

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
  DB password secret exists and is accessible to the service account, and the init job completed. `Access denied for user` after an apply that touched `database_password_length` means the secret and the database diverged — re-run `$SERVICE-db-create`.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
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
Cloud SQL, registry, the shared NFS server) are managed separately and are not removed here.

Feature labs can leave things behind that the module does not own — remove them yourself:

| Left behind by | What | How to remove |
|---|---|---|
| Lab 6 | Secret `lab-api-key` you created (and any SMTP password secret) | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 9 | Local `01-create.sql` / `02-insert.sql` files (the bucket copies go with the bucket) | delete locally |
| Lab 5 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 22 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### Ghost-specific notes for Tasks 3–6

- **Upgrading Ghost.** Set `application_version` to an exact `ghost` tag (Lab 3). The image is
  rebuilt and Ghost migrates the database on the first start of the new revision. Take a backup
  first (Lab 7): rolling the revision back does not undo a migration.
- **"This site has no owner yet" in the log.** Ghost does not start on a database without an owner.
  Read the log of the `$SERVICE-ghost-first-owner` job, run it again with `gcloud run jobs execute`,
  then deploy again.
- **Crash loop on "Migration lock was never released".** An interrupted boot (an apply that
  was cancelled, an out-of-memory kill) can leave Ghost's `migrations_lock` row held. The start-up
  script releases a lock older than two minutes before Ghost starts, so a new revision normally
  recovers on its own; look for `Released a stale migration lock if one was held` in the log. If
  it still loops, check that the script could reach the database (`Could not reach the database to
  check the migration lock`).
- **Broken images after a restart.** Uploads are on NFS only while `enable_nfs = true`; check
  `paths__contentPath` (Task 2) and the write-restart-read in Lab 11.
- **Content directory not writable.** `… is not writable by the 'node' user` in the log means the
  NFS share refused the `node` user (uid 1000); Ghost does not start until the directory under
  `nfs_mount_path` is writable by it.
- **Sign-in asks for a code that never arrives.** With `SMTP_HOST` set, Ghost mails a code at every
  sign-in from a browser it does not know. Check the SMTP settings (Lab 6) and that the staff
  member's address is one you read. Without a mail server the module switches the code off.
- **Links point at the wrong host.** Ghost writes its `url` into links and images; it is the
  project-number `run.app` address unless you set `url` (Lab 10).
- **Tear-down.** Destroying the deployment deletes the database and the buckets
  (`force_destroy`); Ghost's content directory on the shared NFS server is not part of the
  module's resources. Export first (Lab 7) if you need the site.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. (e.g., "Ghost: Deploy Ghost publishing platform on Google Cloud Run with managed MySQL 8.0, GCS Fuse content storage, and optimized caching.") |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. (e.g., 'https://docs.radmodules.dev/docs/modules/Ghost_CloudRun') |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Used by the platform to enforce deployment ordering. Metadata only. (e.g., ['Services_GCP']) |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Used for documentation and platform service visibility. Metadata only. (e.g., ["Cloud Run", "Cloud SQL (MySQL 8.0)", "Artifact Registry"]) |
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
| `container_resources` | see `variables.tf` | Yes | CPU/memory limits (optional `cpu_request`, `mem_request`). |
| `db_password_env_var_name` | `""` | Yes | Extra env var holding the password (same secret as `DB_PASSWORD`). |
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


On Ghost the wrapper passes on only these from the table above: the metadata fields at the top (except `shared_users`, which the platform enforces itself), `resource_creator_identity`, `impersonation_service_account`, the five `db_*_env_var_name` aliases and `backup_file`. Every other variable here is declared and never used — setting it has no effect.

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Ghost as its own service account so no other app can read its database password |
| Lab 3 — Application Identity | Change the service description, bump `application_version` to a newer Ghost release, and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size CPU/memory, keep one warm instance and see why Ghost runs at most one, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of Ghost Admin and the site |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | Reschedule the database backup, take one on demand, see that it holds both the database and Ghost's content, and walk through restoring it |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against the app database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Ghost with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain, and move Ghost's `url` with it |
| Lab 11 — Cloud Storage & NFS | Add buckets and a GCS Fuse mount, and prove an uploaded image survives a restart |
| Lab 12 — Database Backend | Find Ghost's database and credentials, and run an automatic password rotation end to end |
| Lab 13 — Jobs & Scheduled Tasks | Add your own chained initialization job and a scheduled job that reports the size of Ghost's content directory |
| Lab 14 — Observability & Health | Tune Ghost's probes, add a custom alert policy, and see why no uptime check is created |
| Lab 21 — Redis Cache | See which Redis variables the module injects, and confirm that Ghost does not use them |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
