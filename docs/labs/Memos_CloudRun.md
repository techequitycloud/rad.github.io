---
title: "Memos on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Memos on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Memos on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Memos_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 30–40 minutes, most of it waiting for the first
deploy; each feature lab 10–40 minutes; every lab end to end about 7–8 hours.

Memos is an open-source, self-hosted, markdown-native note-taking service — a single Go binary
with a web front end. The **Memos on Cloud Run** module deploys it as a Cloud Run v2 service
(gen2) listening on port 5230, backed by Cloud SQL for PostgreSQL 15. It is a thin wrapper: the
Memos-specific pieces come from the shared Memos application configuration — a custom image built
from `ghcr.io/usememos/memos` (the tag comes from `application_version`; `latest` is mapped to the
pinned release `0.28.0`) that adds an entrypoint which assembles Memos's single `MEMOS_DSN`
connection string from the platform's `DB_*` variables (URL-encoding the password, and using the
Cloud SQL socket form on Cloud Run) and then hands over to the image's own entrypoint; and the
`db-init` and `create-admin` jobs that create the database role and database, and then the first
administrator. Memos creates its own schema at start-up. The one Memos-specific secret is the
**generated first password of the user `admin`**, so no visitor can claim the site. Everything else —
networking, secrets, jobs, backups, security and monitoring — comes from the App_CloudRun
foundation.

Memos keeps notes in PostgreSQL, but **uploaded attachments are files** under `/var/opt/memos`,
not rows in the database. The module therefore mounts the shared NFS share there
(`enable_nfs = true`, `nfs_mount_path = "/var/opt/memos"`). It creates no application bucket, and
Redis is off.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not Memos's
note-taking features. It is many labs in one: everyone deploys and verifies a baseline, then you
pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  signing in as the administrator. Everyone does this.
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
| Task 1 | 1 | Deploy Memos with defaults, sign in as the administrator, and find every resource it created | 25–35 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Memos as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Pin `application_version` and trace the new image and revision it produces | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, remove cold starts, see why Memos keeps request-based CPU, and split traffic between revisions | 30–40 min | Yes (always-on instance) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL, put Google sign-in in front of Memos, and grant the runtime account an extra role | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reschedule the database backup, take one on demand, and see what a database backup does not contain | 20–30 min | Low | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Stage ordered SQL scripts in a bucket and have the module run them against the Memos database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Memos with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | See where Memos keeps uploaded attachments, prove one survives a new revision, and add a bucket with a GCS Fuse mount | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Find Memos's database and credentials, see which settings really name them, and run an automatic password rotation end to end | 30–40 min | Low | None |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Add your own chained initialization job, a scheduled job that checks Memos answers, and a sibling Cloud Run service whose URL is injected | 30–40 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read Memos's HTTP probes on `/`, create an uptime check and a custom alert policy | 20 min | Small | None |
| [Lab 15](#lab-15--access--networking-group-15) | 15 | Restrict ingress, route all egress through the VPC, and tell the three Cloud Run 404s apart | 20–30 min | No | None |
| [Lab 16](#lab-16--redis-cache-group-16) | 16 | See which Redis variables the module injects (Memos reads none of them) and that `redis_auth` is not passed on | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Memos from the RAD platform, sign in as its administrator, and locate every
  resource it provisions.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Prove that an uploaded attachment survives a new revision, and explain why.
- Recognise the settings this module shows but does not use.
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Memos (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the Memos image in Cloud Build, creates the database password and
   administrator password secrets, runs the `db-init` job (it creates the role and the database) and
   the `create-admin` job (it has Memos create its schema, then creates the user `admin`), and starts
   the service. First deploys take roughly **15–25 minutes** (Cloud SQL
   creation dominates when `Services_GCP` does not already provide the database; Memos itself is
   small and starts quickly).

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~memos" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

The baseline with defaults: 1 vCPU / 512 MiB, scale to zero (`min_instance_count = 0`), one
instance at most, request-based CPU billing, an HTTP startup probe and an HTTP liveness probe on
`/`, the Cloud SQL socket mounted at `/cloudsql`, the NFS share mounted at `/var/opt/memos`, and no
application bucket — only the foundation's `gcs-$SERVICE-backups`.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |

`region` is **not update-safe**: the service, its jobs and its regional supporting resources
are created in that region, so changing it on a running deployment re-creates them rather than
moving them. Choose it once, at first deploy. (The 2026-09-10 baseline did not exercise a region
change.)

## Task 2 — Access & verify the baseline [Manual]

1. Confirm Memos is up:

   ```bash
   curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "$SERVICE_URL/"   # expect 200 and a non-zero size
   ```

   `/` is what both probes call; in the 2026-09-10 record it answered a literal 200. Memos also
   has a purpose-built `/healthz` (it answered `Service ready.` on the GKE variant), but **do not
   use `/healthz` through the `run.app` URL**: Cloud Run's front end answers that path itself, so
   from outside you get Google's 404 page, not Memos's.

2. Check what the start-up wiring gave Memos:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DB_HOST','DB_PORT','DB_NAME','DB_USER','DB_PASSWORD')})"
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
     | grep -A4 "Starting Memos"
   ```

   Expected: `DB_HOST` is the Cloud SQL socket directory `/cloudsql/<project>:<region>:<instance>`;
   `DB_NAME` and `DB_USER` are the tenant-prefixed names the foundation created (not `memos`);
   `DB_PASSWORD` is a secret reference. `MEMOS_DSN` is not in the revision: the entrypoint builds
   it at start-up and prints a banner (`DB host`, `DB name`, `DB user`, `Port : 5230`) without the
   password.

3. **Sign in as the administrator.** The deployment's **Outputs** show `admin_password_secret`, the
   name of the Secret Manager secret that holds the first password of the user `admin`:

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Open `$SERVICE_URL` in a browser and sign in as `admin` with that password. You can then change
   the password in Memos. Visitors can still create ordinary accounts: consider turning off public
   sign-up in Memos's own settings if nobody else should register.

4. Write a note, and attach a small file to a second one — Lab 11 uses it to prove attachments
   survive a new revision. Then see what else the baseline created:

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # the DB and administrator passwords
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"   # gcs-$SERVICE-backups
   ```

   The 2026-09-10 record also found that this Memos version's API is Connect-RPC
   (`/memos.api.v1.<Service>/<Method>`, authenticated with a Bearer access token), not the REST
   paths in older Memos documentation — worth knowing if you script against it.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Memos as its own least-privilege service account inside a shared project.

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
resource_labels              = { environment = "lab", team = "notes" } # lowercase keys/values
dedicated_service_account_id = "memos-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Step 2 — Apply

Expect new IAM bindings and the dedicated account (created on first use), notification channels
and three alert policies, label changes on existing resources, and a **new revision** (the
service account is part of the revision template). About 5–8 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: memos-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~memos-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Memos still works under the new identity (DB secret, Cloud SQL and the NFS share all reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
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
  it in a quiet period. Clearing it moves Memos back to the shared account.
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
| `application_name` | `"memos"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and Secret Manager secrets. (e.g., 'memos', 'memos-analytics') |
| `application_display_name` | `"Memos"` | Yes | Human-readable name for the application. Shown in the platform UI and Cloud Run console. (e.g., 'Memos', 'Memos Analytics') |
| `application_description` | `"Memos note-taking service on Cloud Run"` | Yes | Brief description of the application's purpose. (e.g., 'Memos on Cloud Run') |
| `application_version` | `"latest"` | Yes | Version tag applied to the container image (e.g., 'latest', '0.28.0'). |

**What each setting really does in this module.**

- `application_version` is the `ghcr.io/usememos/memos` tag the image is built from: the Memos
  configuration passes it as the `MEMOS_VERSION` build argument, mapping `latest` to the pinned
  release `0.28.0` so a fresh build never resolves an unknown tag. The foundation also injects it
  into the revision as `APP_VERSION`.
- `application_display_name` and `application_description` are labels for the service; changing
  them updates it in place and does not touch Memos.
- `application_name` is embedded in every resource name (see *Watch out for*).

#### Step 1 — Configure

```hcl
application_display_name = "Memos (lab)"     # free text, safe to change any time
application_version      = "0.28.0"          # was "latest" — the same Memos release, now pinned by tag
```

Pinning `0.28.0` builds the release `latest` already resolves to, so Memos does not migrate
anything; only the image tag changes. To move to a newer Memos, use a tag that exists for
`ghcr.io/usememos/memos` and take a backup first (Lab 7).

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build (a few minutes for this small
image) and creates a new revision; the name field updates the service in place. Nothing is
destroyed.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Image and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect a tag of 0.28.0 (or its digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect 0.28.0

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

Expect a new image reference, a new revision at 100 %, and your notes still there after a reload:
they live in Cloud SQL, not in the revision.

#### Explore further

- Re-apply with the *same* version: no new build or revision is created — a rebuild needs a
  version change.
- With `latest`, read the image **digest** from the revision rather than trusting the tag
  (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the
  form does not warn. Both are embedded in every resource name; a change creates a new service,
  database and secret and orphans the old ones — and the new service would mount a fresh,
  empty attachment directory.
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check
  rejects names that are too long.
- Memos migrates its schema forward on start; a downgrade is not something it supports. Back up
  before moving `application_version` in either direction.

#### Revert

```hcl
application_display_name = "Memos"
application_version      = "latest"
```

Moving back to `latest` triggers another build of the same release.

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Memos, remove cold starts, and roll out safely with traffic splitting —
> and know which runtime fields this module really uses.

**You will:** raise memory · keep a warm instance · allow a second instance · tag and split
traffic between revisions · see which runtime fields are live.
**Time:** 30–40 min · **Cost:** yes — `min_instance_count = 1` keeps an instance alive around the
clock, and an idle instance is still billed · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only without deploying the Memos container. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Use 'custom' (default) to build a wrapper image via Cloud Build with automatic DB_* environment mapping, or 'prebuilt' to deploy the official Memos image directly (requires manual database configuration). |
| `container_image` | `"ghcr.io/usememos/memos"` | Yes | Full URI of the container image to deploy. Defaults to the official Memos image from GitHub Container Registry. Override to use a custom-built image or a mirrored copy. (e.g., 'us-docker.pkg.dev/my-project/my-repo/memos:latest') |
| `container_build_config` | see `variables.tf` | Yes | Build configuration for Cloud Build when container_image_source is 'custom'. Example: &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = "" }. |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid GitHub Container Registry rate limits in production. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. (e.g., '1000m', '2000m') |
| `memory_limit` | `"512Mi"` | Yes | Memory limit allocated to each container instance. (e.g., '512Mi', '1Gi', '2Gi') |
| `min_instance_count` | `0` | Yes | Minimum number of Cloud Run container instances. Set to 0 to enable scale-to-zero. Valid range: 0–1000. |
| `max_instance_count` | `1` | Yes | Maximum number of Cloud Run container instances allowed to run concurrently. Valid range: 1–1000. |
| `container_port` | `5230` | Yes | TCP port that the application listens on inside the container. Memos defaults to 5230. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for standard HTTP/1.1 or 'h2c' for HTTP/2 cleartext. |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for faster startup and improved networking. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds that Cloud Run allows for a single request. Valid range: 0–3600. (e.g., 300) |
| `cpu_always_allocated` | `false` | Yes | When true, the Cloud Run container is allocated CPU at all times (always-on billing). Memos is a plain request/response note-taking app with no background workers or queues, so the module defaults to request-based billing (false) — CPU is billed only while serving a request and the service scales to zero when idle. |
| `enable_cloudsql_volume` | `true` | Yes | Mounts the Cloud SQL instance on the Cloud Run service as a volume exposing a Unix domain socket for socket connections to Cloud SQL. The entrypoint resolves socket paths to TCP localhost automatically. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. (e.g., '/cloudsql') |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. |

**What the module-specific settings do.**

- `container_image_source = "custom"` (the default) builds the Memos image with this module's
  entrypoint, which is the only thing that turns the platform's `DB_*` variables into Memos's
  `MEMOS_DSN`. `"prebuilt"` deploys `container_image` (the official Memos image) **without** that
  entrypoint, so Memos is given no connection string for the Cloud SQL database the module
  created — keep `custom`. `container_image` matters only with `prebuilt`.
- `container_build_config` is **layered over** the Memos build settings (Dockerfile, context and
  the `MEMOS_VERSION` build argument): any non-empty field you set replaces the Memos value, and
  `build_args` you add are merged in (the foundation then adds `APP_VERSION` last). The default
  `{ enabled = true }` changes nothing. Leave it alone unless you mean it — a `MEMOS_VERSION`
  build argument here overrides the version `application_version` chose, and on this variant
  `enabled = false` is not blocked.
- `container_port` must stay `5230`: the entrypoint starts Memos on 5230 (`MEMOS_PORT`) whatever
  this field says, so another value points the probes and traffic at a port nothing listens on.
- `enable_cloudsql_volume = true` mounts the Cloud SQL socket and the entrypoint uses it directly
  (a `?host=/cloudsql/…` DSN with `sslmode=disable`). The field's description says the entrypoint
  "resolves socket paths to TCP localhost" — it does not; there is no localhost proxy on Cloud
  Run. With `false`, `DB_HOST` is no longer a socket path and the entrypoint connects to it over
  TCP with `sslmode=require`.
- `cpu_always_allocated` stays `false`: the module describes Memos as plain request/response with
  no background workers, so CPU between requests buys nothing.

#### Step 1 — Configure

```hcl
memory_limit       = "1Gi"     # headroom for large attachments
min_instance_count = 1         # no cold starts for the first page load
max_instance_count = 2         # a second instance during bursts or rollouts
service_labels     = { tier = "notes" }
service_annotations = { "lab/owner" = "<your-email>" }
```

More than one instance is safe here: notes are in Cloud SQL and every instance mounts the same NFS
share for attachments.

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|tier:|lab/owner"
```

Expected: `memory: 1Gi`, `minScale: '1'`, `maxScale: '2'`, `cpu-throttling: 'true'` (request-based
CPU, unchanged), plus your label and annotation. Then confirm an instance stays warm: wait 20
minutes without traffic and time a request — it should answer without a cold start.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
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
- Try `min_instance_count = 3` with `max_instance_count = 2` to see the plan-time validation.

#### Watch out for

- `memory_limit` below `512Mi` is refused on gen2, and `cpu_limit` below 1 vCPU requires
  request-based CPU.
- `execution_environment = "gen1"` is refused at plan time while NFS is on — and Memos needs NFS
  for its attachments.
- `min_instance_count = 1` is what makes the uptime check in Lab 14 possible; returning to 0
  removes the uptime check.

#### Revert

```hcl
memory_limit        = "512Mi"
min_instance_count  = 0
max_instance_count  = 1
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Reverting creates one more revision and returns the service to scale-to-zero.

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Memos's `run.app` URL, require a Google
> sign-in before anyone sees the Memos sign-in page, and give the runtime account an extra role.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails · grant one extra project role to the runtime account.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the
Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Controls which traffic sources are permitted to reach the Cloud Run service. (e.g., 'all', 'internal', 'internal-and-cloud-load-balancing') |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Controls which outbound traffic is routed through the VPC network. |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access Memos. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access through IAP. Only applies when enable_iap is true. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. Only applies when enable_iap is true. (e.g., ['group:engineering@example.com']) |
| `additional_cloudrun_sa_roles` | `[]` | Yes | Extra IAM roles to grant the Cloud Run service account in addition to the standard set. |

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

Then set `ingress_settings = "all"` again and confirm `/` returns 200.

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  now returns **403**, while a browser signed in as an authorised user reaches the Memos sign-in page.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Memos reachable by
  nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Memos's outbound calls through the VPC and Cloud
  NAT. Check the service still serves 200.
- **`additional_cloudrun_sa_roles`** grants extra project roles to the account the app runs as —
  the tenant-shared `cloudrun-sa-…` account unless you set `dedicated_service_account_id`
  (Lab 2). Memos needs none. Try `additional_cloudrun_sa_roles = ["roles/cloudtrace.agent"]` and
  read it back with `gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members"
  --filter="bindings.role=roles/cloudtrace.agent" --format="value(bindings.members)"`. Owner,
  Editor, IAM-admin and similar roles are refused at plan time. *Verified on `App_CloudRun`*; not re-run on Memos.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission (or a path the front end
  owns, such as `/healthz`); Memos's own response = the request reached the app.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a sign-in in front of Memos; Memos still requires its own account behind it.
- **On the shared account an extra role reaches every app of the tenant**, and removing a role
  from `additional_cloudrun_sa_roles` does **not** revoke it — remove it yourself with
  `gcloud projects remove-iam-policy-binding`. Roles on a dedicated account go with that account.

#### Revert

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
additional_cloudrun_sa_roles = []   # then revoke any role granted to the shared account by hand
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
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision at runtime. Use for non-sensitive Memos configuration (e.g., &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. (e.g., &#123; APP_SECRET = "memos-app-secret" }) |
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

`LAB_PASSWORD`'s value no longer appears anywhere in the service description — only a secret reference does — yet the container still sees `LAB_PASSWORD=not-a-real-secret`.

#### Explore further

- Reference a secret that does not exist (`{ MISSING = "no-such-secret" }`) and read the failure — referenced secrets must exist before deployment.
- Change `secret_rotation_period` to `"604800s"` (7 days) and check `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Try `"604800"` without the `s` to see the plan-time format check.
- Name a variable `SMTP_PASSWORD_SECRET_NAME`: names like `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` and `*_PUBLIC_KEY` are deliberately left as plain text.

#### Watch out for

- A `run.googleapis.com/…` key in `service_annotations` fails the apply — those are system annotations.
- Secret values are read at **instance start**; adding a new secret version does not reach running instances until a new instance starts.
- `secret_rotation_period` only schedules a notification. Without `enable_auto_password_rotation` (Lab 12) nothing is rotated.
- Memos's entrypoint sets `MEMOS_DSN`, `MEMOS_DRIVER`, `MEMOS_MODE` and `MEMOS_PORT` itself on every
  start, so entries with those names in `environment_variables` are overwritten before Memos reads
  them. Other `MEMOS_*` settings reach Memos unchanged.

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** schedule database backups, take one on demand, and know what a database backup of Memos does and does not contain.

**You will:** change the backup schedule and retention · run an on-demand backup and find the
file · see which file a restore actually reads · see why attachments are not in the dump.
**Time:** 20–30 min · **Cost:** low (bucket storage) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression defining when the automated database backup job runs. Leave empty to disable scheduled backups. (e.g., '0 2 * * *' for daily at 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7, 30) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. Configure backup_source, backup_file, and backup_format before enabling. |
| `backup_source` | `"gcs"` | **No** | Source system from which the backup file is retrieved. Use 'gcs' or 'gdrive'. Only used when enable_backup_import is true. |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to import. Only used when enable_backup_import is true. (e.g., 'backup.sql') |
| `backup_format` | `"sql"` | Yes | Format of the backup file to be imported. (e.g., 'sql', 'gz', 'tar', 'auto') |

**What a restore reads, and what a backup covers.** `backup_file` is a bare file name inside the
module's `gcs-$SERVICE-backups` bucket; the import reads exactly that object. The Memos
configuration ships no sample dump, so nothing is staged there for you — upload your own dump
under that name before enabling the import. The backup job dumps the **PostgreSQL database**
only: notes, users and the metadata rows of attachments. The attachment **files** live on the NFS
share at `/var/opt/memos` (Lab 11) and are not in the dump.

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

- **A database restore does not bring attachments back.** A restored note that references an
  attachment shows it as broken unless the file is still on the NFS share. Keep a copy of the
  share's contents alongside the dumps if attachments matter to you.
- Turning `enable_backup_import` on without uploading the file first gives an import job with
  nothing to read, and the apply fails with it.
- `backup_file` is a file name, not a URI.

#### Revert

```hcl
backup_schedule       = "0 2 * * *"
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

`binauthz_evaluation_mode` is **not on this form**: the Memos wrapper does not pass it on
(Appendix), so a policy the module creates uses the foundation's default, `ALWAYS_ALLOW`.
Enforcement is therefore observe-only here unless the project policy already says otherwise.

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

> **Objective:** run your own ordered SQL scripts against the Memos database as part of a deployment.

**You will:** stage two interdependent scripts in a bucket · run them through the module's job · prove they ran in lexicographic order with the app user's privileges.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket for the
scripts. Memos has no application bucket, so this lab uses the foundation's
`gcs-$SERVICE-backups` bucket, which always exists, under its own `sqlscripts/` prefix.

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

**The NFS settings in this group** (`nfs_volume_name`, `nfs_instance_name`,
`nfs_instance_base_name`) belong to the share Memos keeps its attachments on (Lab 11), not to SQL
scripts. `nfs_instance_name` targets a specific NFS server by name instead of discovering the one
`Services_GCP` provides; `nfs_instance_base_name` names one this deployment creates when none is
found (standalone mode only); `nfs_volume_name` is only the volume's name inside the revision.
Leave all three at their defaults on a `Services_GCP` foundation: pointing a running Memos at a
different NFS server makes every existing attachment disappear from its view.

#### Step 1 — Configure

Stage two scripts where the second depends on the first, so the wrong order would fail loudly.
They use their own table and do not touch Memos's tables:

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

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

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
- Do not edit Memos's own tables this way: Memos owns that schema and migrates it on start.
- Keep the scripts under their own prefix, apart from the backups in `backups/`. Nothing removes them: the backup job (Lab 7) removes only its own old archives.
- `use_root = true` runs arbitrary SQL with instance-wide privileges on a **shared** instance.

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket/path; apply. Delete the staged files: `gcloud storage rm "gs://gcs-$SERVICE-backups/sqlscripts/**"`. The `lab_order` table stays in the database.

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Memos behind a global HTTPS load balancer with a web application firewall,
> optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Memos on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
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

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Memos through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                                         # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"      # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"              # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**.

#### Explore further

- **Custom domain:** create an `A` record for `memos.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["memos.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Check CDN hits on a static asset: copy a script or image URL from the page source (browser
  developer tools → Network), then request it twice with `curl -sI "https://$LB_HOST/<asset-path>" | grep -i -E "age|cache"`.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- Once Cloud Armor is on, the `run.app` URL is closed: sign in to Memos through the
  load-balancer hostname.
- Large attachment uploads are ordinary request bodies; if the WAF's preconfigured rules reject
  one, read the policy's logs before loosening a rule.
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

> **Objective:** see where Memos keeps uploaded attachments, prove one survives a new revision,
> and add your own bucket with a GCS Fuse mount.

**You will:** read the NFS mount from the revision · do a write-restart-read with an attachment ·
add a bucket and a GCS Fuse mount.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the attachment from
Task 2. The two CMEK options create a KMS key ring and keys; they were not exercised in the
reference test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | List of GCS buckets to provision alongside the Memos deployment. Memos does not require file storage; leave as default unless you need additional buckets. |
| `enable_nfs` | `true` | **No** | Provisions a shared network folder (NFS) and mounts it into the Cloud Run service. Requires gen2 execution environment. |
| `nfs_mount_path` | `"/var/opt/memos"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. (e.g., '/mnt/nfs') |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes inside the container using GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and grants the GCS service account the Cloud KMS encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and enables at-rest encryption of container images with a customer-managed key. |

**Where Memos keeps its data.** Notes, users and settings are in PostgreSQL. Uploaded
attachments are **files** that Memos writes under its data directory, `/var/opt/memos` (the
2026-09-10 record found them under `/var/opt/memos/assets`). `enable_nfs = true` with
`nfs_mount_path = "/var/opt/memos"` puts that directory on the shared NFS server that
`Services_GCP` provides, so attachments outlive revisions and scale-to-zero. (The share is the
`Services_GCP` NFS server — a Compute Engine VM — whatever the `enable_nfs` description says
about Filestore.) The `storage_buckets` description saying Memos "does not require file storage"
is true only of buckets: Memos needs the NFS share.

#### Step 1 — Configure

First, the write-restart-read with what the baseline already has. Force a new revision without
changing anything else:

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Then add a bucket and a mount of your own:

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Step 2 — Apply

The `gcloud` update rolls a new revision in about a minute (the next **Update** removes the
`LAB_RESTART` variable again; that is harmless). The **Update** creates `gcs-$SERVICE-media` and
rolls a revision with the extra volume, about 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

In the browser, reload the note from Task 2 and open its attachment after the forced revision: it
must still open. Then read the mounts:

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|server:|path:"
# expect the NFS volume at /var/opt/memos, gcs-$SERVICE-media at /mnt/gcs-media, and /cloudsql
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# expect gcs-$SERVICE-media and gcs-$SERVICE-backups
```

The attachment survives because it is on the NFS share, not in the container. The NFS mount and
the GCS Fuse mount are Foundation behaviour proven on `Odoo_CloudRun`; for Memos itself, the
2026-09-10 record proved the attachment fix on the GKE variant (upload, pod replaced, identical
bytes fetched back) and found that, before the fix, the same fetch returned **404** after a
restart. On Cloud Run the write-restart-read above was not repeated.

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(default_kms_key)"`.

#### Watch out for

- **Never set `enable_nfs = false` or move `nfs_mount_path` away from `/var/opt/memos`.** Memos would
  then write attachments to the container's own disk. The upload succeeds and the note looks fine
  until the instance goes away — with the default `min_instance_count = 0`, that is the next
  scale-to-zero. Memos's database row for the attachment survives while the file does not, so the
  note shows a **broken attachment** rather than an error.
- Moving `nfs_mount_path` on a running deployment also hides every attachment already on the share.
- Removing an entry from `storage_buckets` deletes that bucket and its contents
  (`force_destroy` defaults to true).

#### Revert

```hcl
storage_buckets = []
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-media` and the extra mount. The NFS mount is unchanged.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** find Memos's database identity, see which settings really name it, and rotate its password automatically without breaking Memos.

**You will:** confirm which variables really name the database · add env-var aliases and compare them with `DB_HOST` · enable automatic password rotation and run it end to end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine to provision. Memos requires PostgreSQL. (e.g., 'POSTGRES_15') |
| `application_database_name` | `"memos"` | Yes | Name of the database to create within the Cloud SQL instance. (e.g., 'memos') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"memos"` | Yes | Username of the database user created for the Memos application. (e.g., 'memos') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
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
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins. Not applicable to Memos (PostgreSQL only). Not shown in the form: this setting has no effect; the app brings its own list of database plugins. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. Not applicable to Memos (PostgreSQL only). Not shown in the form: this setting has no effect; the app brings its own list of database plugins. |

**What the settings really do in this module.**

- The database and user are named after the service (`DB_NAME`, `DB_USER`); as the table says,
  `application_database_name` and `application_database_user` are **inert**.
- The `*_env_var_name` aliases add extra names for the same values, but Memos's entrypoint reads
  only `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` and `DB_PASSWORD`, so an alias changes nothing
  Memos does. Note that on Cloud Run a `db_host_env_var_name` alias carries the **private IP**, not
  the socket path in `DB_HOST`.
- `enable_postgres_extensions` / `postgres_extensions` install extensions into the database after
  provisioning. Memos needs none; the mechanism is *verified on `Wikijs_CloudRun` (2026-11-18
  representative run)*. `enable_mysql_plugins` / `mysql_plugins` do nothing for a PostgreSQL
  database.
- `database_type` offers `POSTGRES` and `NONE`. Memos needs PostgreSQL (see *Watch out for*).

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
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|DB_NAME|DB_USER|DB_PASSWORD"
```

Expect `DB_HOST = /cloudsql/<project>:<region>:<instance>` (the socket Memos connects through),
`DB_IP` = the private IP, `DB_NAME` and `DB_USER` equal to the service name with underscores, and
`DB_PASSWORD` as a secret reference.

Now rotate the password end to end:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Expect a rotation-complete line, a new `ENABLED` version and the previous one `DISABLED` (kept for
rollback). Memos's entrypoint puts the password into `MEMOS_DSN` once, at start-up, so force a
fresh instance (apply an **Update** with a harmless change such as
`environment_variables = { ROTATION_CHECK = "1" }`), then sign in and open your notes — listing
them reads the database — and check the revision log for authentication errors:

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 \
  | grep -i -E "password authentication|failed to connect|error"
```

Rotation also runs on its own schedule: `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Explore further

- Set `application_database_name = "labdb"` and apply: no `labdb` database appears
  (`gcloud sql databases list --instance=<instance> --project="$PROJECT"`) and `DB_NAME` is
  unchanged.

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** It writes a new password to Secret Manager and destroys the old version while the database still holds the old password. Recover by re-running the idempotent database job: `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Use `enable_auto_password_rotation` to change passwords.
- **Do not set `database_type = "NONE"`.** The entrypoint always builds a PostgreSQL `MEMOS_DSN`
  and the `db-init` job uses `psql`; without a database Memos has nowhere to keep notes.
- When diagnosing a login failure, a `pg_hba.conf … no encryption` line under `password authentication failed` is psql's non-SSL retry, not a TLS fault — fix the credential.

#### Revert

Set `enable_auto_password_rotation = false` and apply. The rotation job, dispatcher, trigger and
rotator account are removed; the database keeps the most recent password, which matches the latest
secret version.

---

### Lab 13 — Cron Jobs, Additional Services & Sidecars (Group 13)

> **Objective:** run your own work beside Memos — one-time jobs, a scheduled job and a sibling
> Cloud Run service — without losing the module's essential `db-init` and `create-admin` jobs.

**You will:** chain a job after the default init jobs · add a scheduled job that
checks Memos answers · deploy a sibling service and see its URL injected.
**Time:** 30–40 min · **Cost:** small (one extra service, scale-to-zero) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during deployment to initialise the application. Memos initialises its schema automatically at startup; this list is used for the db-init job that pre-creates the database and user. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs triggered by Cloud Scheduler. |
| `additional_services` | `[]` | Yes | List of additional Cloud Run services deployed alongside the main application. |

**What the defaults are.** The Memos configuration supplies two jobs, which run at the first deployment and again whenever a job or its image changes
(`execute_on_apply = true`): `db-init` (`postgres:15-alpine`, running its
`create-db-and-user.sh`) waits for the database and creates the role and database if they are
missing; `create-admin` then creates the user `admin` if Memos has no user yet. There is no migrate
job: Memos creates and migrates its schema on start. Jobs you pass in `initialization_jobs` run
alongside these; a job with the same name replaces the built-in one. For entries
you add, the Memos configuration fills defaults for anything you leave out (1 vCPU / 512 MiB,
1200 s timeout, one retry, `execute_on_apply = false`).

The in-revision sidecar part of the Foundation lab (`additional_containers`) is not available
here: this wrapper does not pass `additional_containers` on (Appendix).

#### Step 1 — Configure

```hcl
initialization_jobs = [
  {
    name = "lab-marker", description = "Prove a chained init job runs"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab init job ran' && date -u"]
  },
]
cron_jobs = [{
  name = "memos-ping", schedule = "17 * * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -fsS -o /dev/null <service-url>/ && echo memos-ok"]   # paste $SERVICE_URL
  cpu_limit = "1000m", memory_limit = "512Mi"            # Cloud Run Jobs floor: 1 vCPU / 512Mi
}]
additional_services = [{
  name = "hello", image = "us-docker.pkg.dev/cloudrun/container/hello", port = 8080
  output_env_var_name = "LAB_HELLO_URL"                   # injected into Memos's container
}]
```

A relative `script_path` resolves next to the foundation module, which is why the restated entry
starts with `../Memos_Common`; it is the same script the default uses.

#### Step 2 — Apply

Creates `$SERVICE-lab-marker`, `$SERVICE-memos-ping` and its scheduler trigger, and the sibling
service; runs `db-init` (idempotent) and then `lab-marker`. The main service gets a new revision
carrying `LAB_HELLO_URL`. About 5–8 minutes.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-memos-ping-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"                              # expect 17 * * * *   ENABLED
gcloud scheduler jobs run "$SERVICE-memos-ping-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-memos-ping\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # memos-ok
gcloud run services list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE" \
  --format="table(metadata.name,status.url)"                     # the main service and the sibling
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 LAB_HELLO_URL
```

Expected: both init jobs succeeded, `lab-marker` after `db-init`; the scheduler is `ENABLED` with
your cron and the manual run logs `memos-ok`; a second service exists; and `LAB_HELLO_URL` holds
the sibling's URL. *Job ordering and the scheduler verified on `Odoo_CloudRun`; caller-supplied `additional_services`
verified on `App_CloudRun`; not re-run on
Memos.*

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED` while
  the job remains runnable by hand.
- The sibling's ingress defaults to internal only, so `curl` from your laptop gets the internal
  ingress 404, while a caller inside the VPC with `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 5)
  reaches it.

#### Watch out for

- A job named `db-init` or `create-admin` in `initialization_jobs` **replaces** the built-in one. A
  `db-init` that does not create the database role stops Memos from starting.
- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.
- Init jobs bypass Memos's entrypoint; a job using the Memos image does not get `MEMOS_DSN` built
  for it.
- An `additional_services` entry inherits `cpu_always_allocated` from the main service and is
  probed over HTTP on `/` by default; choose an image that answers there.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

The module's default `db-init` comes back (`create-admin` was never replaced); your jobs, the trigger and the sibling service are
deleted, and the main service gets a revision without `LAB_HELLO_URL`.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** read and tune Memos's probes, get an uptime check that pages you, and add your
> own metric alert.

**You will:** inspect and adjust the live probes · see which probe fields are not used · create an
uptime check on `/` · add a request-volume alert.
**Time:** 20 min · **Cost:** small (uptime check; an always-on instance is required — see
below) · **Prerequisites:** `min_instance_count >= 1` (Lab 4) for the uptime check, and
`support_users` (Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. Memos exposes /health for health checks. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check. Example: &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe passed to Memos_Common. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe passed to Memos_Common. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |

**Which probe fields are live.** `startup_probe` and `liveness_probe` reach the revision: both
default to HTTP `GET /` (startup: 30 s initial delay, every 10 s, up to 30 failures; liveness:
every 30 s, 3 failures). `startup_probe_config` and `health_check_config` are **not used** — the
Memos configuration's probes take precedence. Ignore the `/health` in the descriptions' examples:
the shipped default is `/`, which answered a literal 200 in the 2026-09-10 record.

#### Step 1 — Configure

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "memos-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 60, failure_threshold = 3
}
```

#### Step 2 — Apply

Creates the uptime check, its failure alert (when `support_users` is set) and your alert policy,
and rolls a new revision for the probe change. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: the liveness probe shows `periodSeconds: 60`; an uptime check
`$SERVICE-uptime-check` on `/` against the service host (or the load-balancer hostname if Lab 10
is applied); a policy `$SERVICE-memos-request-volume`. In the Console, **Monitoring → Uptime
checks** shows the check passing from several regions within a few minutes.

#### Explore further

- Set `min_instance_count = 0` and re-apply: the uptime check is removed. That is deliberate — a
  check against a scale-to-zero service either reports it down while it sleeps or keeps it warm
  and silently bills it as always-on.
- Edit `health_check_config` and watch nothing change on the revision — confirming which fields
  are live.

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself, so
  an external check would fail forever while the service is healthy — even though Memos has a
  `/healthz` of its own.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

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

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "ingress|vpc-access-egress|network-interfaces" -A2
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # expect 404
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"     # expect <title>404 Page not found</title>
```

Three different 404s present as "404 with no container logs" — the title tells them apart:

| Title | Meaning | Fix |
|---|---|---|
| Memos's own response | The request reached Memos | Check the path |
| `Error 404 (Not Found)!!1` (Google's page) | Missing `run.invoker` for the caller, or a path the front end owns (`/healthz`) | Check `gcloud run services get-iam-policy`; avoid `/healthz` externally |
| `404 Page not found` | Ingress rejected the request (internal-only) | Call from inside the VPC or relax `ingress_settings` |

#### Explore further

- With ingress `internal`, add the Lab 13 scheduled job pointing at `$SERVICE_URL/`: from inside the VPC with `ALL_TRAFFIC` egress it gets 200.

#### Watch out for

- `PRIVATE_RANGES_ONLY` sends calls to *public* addresses — including another service's `run.app` URL — straight to the internet, outside the VPC. Internal-only targets then reject them (Lab 13).
- `ALL_TRAFFIC` changes the app's outbound IP to the VPC's Cloud NAT address.
- Pinning `network_name` to a network that is not `Services_GCP`'s disables discovery of the shared database and NFS server, and the plan fails if the app needs them — Memos needs both.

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
| `enable_redis` | `false` | **No** | Enables Redis configuration for the application by injecting REDIS_HOST and REDIS_PORT environment variables into the Cloud Run service. Memos does not require Redis; leave as false unless integrating an external Redis instance. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server injected as the REDIS_HOST environment variable. Only used when enable_redis is true. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | Injected as `REDIS_PORT`. |

**What the Redis settings do in this module.** Memos does not use Redis, and its entrypoint never
reads a Redis variable. `enable_redis = true` makes the foundation inject `REDIS_HOST` (the
`redis_host` you give, or the shared NFS server's address, which co-hosts Redis), `REDIS_PORT` and
`REDIS_URL` into the revision, and that is all. `redis_auth` is **not passed on** by this wrapper
(Appendix): setting it changes nothing.

#### Step 1 — Configure

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
```

#### Step 2 — Apply

**Update**. A new revision with the Redis variables (~2 min). `enable_redis` is not update-safe,
so the form warns; nothing is destroyed.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 -E "REDIS|NFS_SERVER_IP"
```

Expect `REDIS_HOST` equal to `NFS_SERVER_IP` (because `redis_host` is empty), `REDIS_PORT = 6380` and
a `REDIS_URL`. Memos behaves exactly as before.

#### Watch out for

- Setting `redis_auth` in this module does not create a secret or remove `REDIS_URL`, unlike the
  Foundation lab: the value never reaches the foundation.
- `redis_port` describes the server; it does not change it.

#### Revert

```hcl
enable_redis = false
redis_port   = "6379"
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
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 10 variable (Lab 10); VPC-SC skips when empty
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
- **404 with no container logs:** read the page title (Lab 15) — the app's 404, Google's 404 (missing `run.invoker` or a front-end-owned path like `/healthz`), or the ingress 404 (`404 Page not found`). Check `gcloud run services get-iam-policy "$SERVICE" …` for `allUsers` before suspecting the app.
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the
  DB password secret exists and is accessible to the service account, and the init job completed. `password authentication failed` after an apply that touched `database_password_length` means the secret and the database diverged — re-run `$SERVICE-db-create`. A following `pg_hba.conf … no encryption` line is psql's non-SSL retry, not a TLS problem.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  If your `initialization_jobs` has its own `db-init`, that one runs instead of the built-in job.
- **Sibling service unreachable (`404` from inside):** `additional_services` are internal-only and their injected URL is public — set `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 13).
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use `/` (Lab 14). No uptime check at all: the service scales to zero.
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
| Lab 5 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 5 | An extra role granted to the **shared** `cloudrun-sa-…` account | `gcloud projects remove-iam-policy-binding` |
| Lab 6 | Secret `lab-api-key` you created | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 9 | Local `01-create.sql` / `02-insert.sql` files (the bucket copies go with the bucket) | delete locally |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 22 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### Memos-specific notes for Tasks 3–6

- **Attachments are on the NFS share, not in the database.** The `db-export` backups (Lab 7) cover
  notes and users only; attachment files live under `/var/opt/memos` on the `Services_GCP` NFS
  server. Back them up separately if they matter, and never turn `enable_nfs` off (Lab 11).
- **A broken attachment after a restart** means the file was written somewhere other than the
  share. Confirm the revision mounts NFS at `/var/opt/memos` (Lab 11, Step 3); the database row
  surviving while the file is gone is exactly the symptom the 2026-09-10 round fixed.
- **Upgrading Memos.** Pin `application_version` to a Memos release tag (Lab 3); Memos migrates
  its schema on the first start of the new revision. Take a backup first — rolling the revision
  back does not undo a migration.
- **Revision never becomes ready.** Read the revision log for the entrypoint banner
  (`Starting Memos…`, `DB host`, `DB name`, `DB user`). A `DB host` that is not
  `/cloudsql/…` means the socket is not mounted (`enable_cloudsql_volume`); an authentication error
  after a password-length change needs `$SERVICE-db-create` re-run (Task 3, step 5). A build failure that
  names a missing tag means `application_version` is not a published Memos tag.
- **Who is the administrator?** The user `admin`, created by the `create-admin` job. On a site that
  already had users the job changes nothing: the first account ever registered is the administrator,
  so check the user list for accounts you do not know.
- **The generated password does not sign in:** it is the *first* password. The
  deployment never changes an existing account, and the secret does not follow a
  password you choose in Memos.
- **Tear-down.** Deleting the deployment drops the Memos database. The attachment files are on the
  shared NFS server, which `Services_GCP` owns; copy anything you want to keep before deleting.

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
| `additional_containers` | `[]` | Yes | In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). Use for sidecars the app must reach over a non-HTTP/loopback protocol that Cloud Run service-to-service cannot carry, e.g. a MongoDB the app connects to at 127.0.0.1:27017. The main (ingress) container starts after every sidecar whose startup_tcp_port is set. mount_nfs mounts the shared Filestore volume (requires enable_nfs=true) at nfs_mount_path, e.g. for a database data dir. Example: [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. **Not passed on by this wrapper**, so setting it has no effect here (Lab 13). |
| `container_resources` | see `variables.tf` | Yes | CPU/memory limits (optional `cpu_request`, `mem_request`). |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for an initialization or database setup job execution to finish before it aborts. Bounds the provisioners that run jobs via `gcloud run jobs execute --wait`, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own task timeout times (max_retries + 1), plus a margin. |
| `module_writable_secret_ids` | `{}` | Yes | Secret Manager secret IDs where the workload SA needs secretVersionAdder (write) access. Set by app modules whose post-install hooks write values back to SM. Leave empty when deploying standalone. |
| `prereq_subnet_cidr_override` | `""` | **No** | Primary subnet CIDR of the **inline** VPC (standalone mode only). Empty = a unique /24 derived per deployment. Ignored on a `Services_GCP` foundation, so this lab does not change it. |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Memos as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Pin `application_version` and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size CPU/memory, remove cold starts, see why Memos keeps request-based CPU, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL, put Google sign-in in front of Memos, and grant the runtime account an extra role |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | Reschedule the database backup, take one on demand, and see what a database backup does not contain |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against the Memos database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Memos with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | See where Memos keeps uploaded attachments, prove one survives a new revision, and add a bucket with a GCS Fuse mount |
| Lab 12 — Database Backend | Find Memos's database and credentials, see which settings really name them, and run an automatic password rotation end to end |
| Lab 13 — Cron Jobs, Additional Services & Sidecars | Add your own chained initialization job, a scheduled job that checks Memos answers, and a sibling Cloud Run service whose URL is injected |
| Lab 14 — Observability & Health | Read Memos's HTTP probes on `/`, create an uptime check and a custom alert policy |
| Lab 15 — Access & Networking | Restrict ingress, route all egress through the VPC, and tell the three Cloud Run 404s apart |
| Lab 16 — Redis Cache | See which Redis variables the module injects (Memos reads none of them) and that `redis_auth` is not passed on |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
