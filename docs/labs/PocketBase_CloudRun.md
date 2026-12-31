---
title: "PocketBase on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy PocketBase on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# PocketBase on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/PocketBase_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 20–30 minutes, most of it waiting for the image
build and the first deploy; each feature lab 10–40 minutes; every lab end to end about 6–7 hours.

PocketBase is an open-source backend in a single Go binary: an embedded SQLite database, a REST
and realtime API, built-in authentication, file storage and an admin dashboard at `/_/`. The
**PocketBase on Cloud Run** module deploys it as a single Cloud Run v2 service (gen2) listening on
port 8090. It has **no Cloud SQL database** (`database_type = "NONE"`): PocketBase keeps its whole
state — the SQLite database files, uploaded files and settings — under `/pb_data`, and the module
mounts the Cloud Storage bucket `gcs-$SERVICE-storage` there with GCS Fuse. One instance is kept
running (`min_instance_count = 1`), and the wrapper refuses at plan time any
`max_instance_count` above 1, because the embedded database has a single writer. It is a thin
wrapper: the app-specific pieces (a small Dockerfile built `FROM ghcr.io/muchobien/pocketbase`,
pinned to `0.22.21` when `application_version` is `latest`, a start script that creates the first
administrator, the port, the `/pb_data` mount and the `/api/health` probes) come from the shared
PocketBase application configuration; it creates one secret (the first administrator password), no
initialization jobs and no Redis. Everything else — networking, identity, security
and monitoring — comes from the App_CloudRun foundation.

> **Read before you put real data in it.** SQLite on GCS Fuse is the storage combination this
> repository's own rules warn against: GCS Fuse provides no byte-range or shared-memory locking,
> which SQLite needs, and Cloud Run briefly runs the old and the new revision side by side during
> every rollout. The module's own GKE variant says the same thing in its description ("SQLite over
> GCS FUSE is unreliable for locking") and uses a block disk instead. Lab 11 explains what this
> means in practice and what has and has not been measured. Treat this Cloud Run deployment as a
> lab or low-stakes backend, and back up `/pb_data` before every change (Lab 7).

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not
PocketBase's collections, rules and API features. It is many labs in one: everyone deploys and
verifies a baseline, then you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  signing in as the PocketBase administrator and finding the database files in the storage
  bucket. Everyone does this.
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
| Task 1 | 1 | Deploy PocketBase with defaults, sign in as the administrator, and find every resource it created | 20–30 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run PocketBase as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, see the plan refuse a second instance, and understand what scale-to-zero means for PocketBase | 20–30 min | No | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL and put Google sign-in in front of PocketBase | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | See what the scheduled backup copies when there is no Cloud SQL database, learn what a backup import does here, and back up `/pb_data` yourself | 15–20 min | Low | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Watch the plan refuse custom SQL on a database-less app, and learn what the NFS discovery settings in this group would do | 10–15 min | No | None |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front PocketBase with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Add a bucket and a second GCS Fuse mount without losing the `/pb_data` mount, and understand the SQLite-on-GCS-Fuse risk | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Confirm from the running service that PocketBase has no Cloud SQL database, and see which settings in this group do nothing | 10–15 min | No | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own initialization job and a scheduled job that reports the size of `/pb_data` from the storage bucket | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Tune PocketBase's `/api/health` probes, create an uptime check and a custom alert policy | 20 min | Small | None |
| [Lab 23](#lab-23--vpc-service-controls--audit-logging-group-23) | 23 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy PocketBase from the RAD platform, sign in as its administrator, and locate every
  resource the module provisions — including the bucket that holds the whole database.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket or policy back.
- Explain why this app runs exactly one instance, and why its storage is the weak point on Cloud
  Run.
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
`pocketbasedemo1a2b3c4d`), and app-scoped resources after it: the storage bucket is
`gcs-$SERVICE-storage`. Task 1 sets `SERVICE` and `SERVICE_URL`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests of the foundation this module calls found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **PocketBase (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the image with Cloud Build (a thin wrapper,
   `FROM ghcr.io/muchobien/pocketbase:<POCKETBASE_VERSION>`), creates the `storage` bucket and the
   secret with the first administrator password, and starts the service with that bucket mounted at
   `/pb_data`. There is no database and no initialization job — PocketBase creates its SQLite schema
   itself on first start — so a first deploy is mostly the image build: roughly **10–20 minutes**,
   longer if `Services_GCP` has to be provisioned first.

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~pocketbase" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

The baseline with defaults: 1 vCPU / 1 GiB, **one instance always running and never more than
one** (`min_instance_count = max_instance_count = 1`), request-based CPU billing (this wrapper
does not declare `cpu_always_allocated`, so the foundation's default `false` applies), gen2,
public ingress (`ingress_settings = "all"`), no NFS, no Redis, no Cloud SQL, and the bucket
`gcs-$SERVICE-storage` mounted at `/pb_data`. The service is public by design — PocketBase's REST
API is meant to be called by your client apps — and the admin dashboard at `/_/` is protected only
by the administrator account you sign in with in Task 2.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The Google Cloud project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm the service is serving:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"     # expect 200
   curl -s "$SERVICE_URL/api/health"                                       # a small JSON body with "code":200
   ```

   `/api/health` is the path both the startup and the liveness probe call; it is public and needs
   no sign-in. The test record is a
   default-config PASS (the service deployed and served traffic); it does not quote a response body,
   so treat the body above as what to look for, not as recorded output.

2. **Sign in as the administrator.** At its start, before the site is public, the container creates
   the administrator `admin@example.com` with a generated password. The deployment's **Outputs**
   show `admin_password_secret`, the name of the Secret Manager secret that holds it:

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Open `$SERVICE_URL/_/` in a browser and sign in with that password. You can then change the
   e-mail address and the password in the dashboard. Then create a small collection (for example
   `notes` with one text field) and add one record; Lab 11 uses it.

   > If you set `application_version` to a 0.23 or later release, the first-run flow is different
   > (newer PocketBase releases print a one-time installer link in the container log instead, and
   > the generated password is not used). This guide describes the pinned default only.

3. **Find the database in the bucket.** `/pb_data` is the mounted bucket, so the files PocketBase
   writes are visible from outside the container:

   ```bash
   gcloud storage ls "gs://gcs-$SERVICE-storage/"
   # expect PocketBase's SQLite files (data.db and logs.db, possibly with -wal/-shm companions)
   # and a storage/ prefix once a record has an uploaded file
   ```

   The exact file list was not recorded for this module; compare it with what you see after
   Lab 11's restart.

4. Check what the module told the container:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']; c=s['spec']['containers'][0]; \
   print({e['name']: e.get('value') for e in c.get('env', []) if e['name'] in ('APP_NAME','APP_VERSION','CLOUDRUN_SERVICE_URL','DB_HOST','DB_PORT')}); \
   print('port', c['ports'][0]['containerPort']); print([m['mountPath'] for m in c.get('volumeMounts', [])]); \
   print({k: v for k, v in s['metadata']['annotations'].items() if 'Scale' in k or 'throttling' in k})"
   ```

   Expected: port `8090`; a volume mount at `/pb_data`; `minScale` and `maxScale` both `1`;
   `cpu-throttling` `true`; `CLOUDRUN_SERVICE_URL` set to the project-number form of the service
   URL. You will also see `DB_HOST` empty and `DB_PORT` `0`: the foundation injects its `DB_*`
   variables even when there is no database (verified on Homepage_CloudRun (2026-11-18
   representative run)). PocketBase does not read them.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> PocketBase as its own least-privilege service account inside a shared project.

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
resource_labels              = { environment = "lab", team = "monitoring" } # lowercase keys/values
dedicated_service_account_id = "pocketbase-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: pocketbase-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~pocketbase-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# PocketBase still works under the new identity (the /pb_data bucket is reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"   # expect 200
gcloud storage buckets get-iam-policy "gs://gcs-$SERVICE-storage" --format=json | grep -c "pocketbase-lab-sa@"   # expect 1 or more
```

Verified on App_CloudRun (Group 2 is Foundation code
this module calls unchanged; `dedicated_service_account_id` postdates this module's baseline and
has not been run on PocketBase). The one app-specific check is the last line: the new identity
must be able to read and write the `/pb_data` bucket. Also open `$SERVICE_URL/_/` and sign in —
the collection you created in Task 2 should still be there.

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- The app's only secret of its own is the first administrator password, so the other per-app grant
  to look at is the one on the `/pb_data` bucket (the last command above).
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves PocketBase back to the shared account. Each change
  creates a new revision, and every new revision is a moment when two instances briefly share the
  SQLite files on `/pb_data` (Lab 11) — back up first (Lab 7).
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

> **Objective:** change how the application is named and versioned, and trace a version bump through to a new image and revision.

**You will:** set a display name and description · bump `application_version` and watch a new build and revision roll out · confirm which name must never change.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"pocketbase"` | **No** | Internal identifier for the PocketBase service. Used as base name for Cloud Run service, Artifact Registry repository, and Secret Manager secrets. Must start with a letter, 1-20 lowercase alphanumeric characters or hyphens. (e.g., 'pocketbase', 'pocketbase-prod') |
| `application_display_name` | `"PocketBase"` | Yes | Human-readable name shown in the platform UI and Cloud Run console. (e.g., 'PocketBase') |
| `description` | see `variables.tf` | Yes | Brief description of the deployment's purpose. (e.g., 'PocketBase backend for your app') |
| `application_version` | `"latest"` | Yes | PocketBase Docker image version tag. Use 'latest' for the most recent release, or pin to a specific version. (e.g., 'latest', 'v1.9.0') |

#### Step 1 — Configure

```hcl
application_display_name = "PocketBase (lab)"             # free text, safe to change any time
description              = "Lab: PocketBase backend"      # becomes the Cloud Run service description
application_version      = "0.22.21"                      # was "latest" — a new tag forces a new build + revision
```

`description` is this module's own variable: the shared configuration passes it to the foundation
as the application description, which is written onto the Cloud Run service. The foundation's
`application_description` (Appendix) is not read by this wrapper. `application_version` reaches
the Dockerfile as the build argument `POCKETBASE_VERSION` (not the foundation's own
`APP_VERSION`, which would force `latest`); `latest` is translated to the pinned `0.22.21` for the
build, so moving from `latest` to `0.22.21` builds the same release under an honest tag. The
upstream image `ghcr.io/muchobien/pocketbase` is tagged with bare version numbers (`0.22.21`), so
the `v1.9.0` example in the variable's description is not a tag that exists there.

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build (~3–5 min) and creates a new revision; the name fields update the service in place. Nothing is destroyed.

#### Step 3 — Verify

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/pocketbase:0.22.21 (or its @sha256 digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect 0.22.21

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

The collection and record you created in Task 2 are still in the dashboard at `$SERVICE_URL/_/` — the database lives in the bucket, not in the revision. Verified on App_CloudRun (version bump → new build and revision); not re-run on PocketBase.

#### Explore further

- Set `application_version = "latest"` and re-apply: the tag `latest` is reused, so you cannot tell from the tag what is running. Read the image **digest** from the revision instead (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Re-apply with the *same* version: no new build or revision is created — a rebuild needs a version change.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy** — the form warns, because neither is update-safe. Both are embedded in every resource name; a change creates a brand-new service and storage bucket and destroys the old ones — and the old bucket is your whole PocketBase database.
- **A version bump is a database upgrade.** PocketBase migrates the SQLite files in `/pb_data` on the first start of a newer release. Copy the bucket first (Lab 7); there is no going back to the old tag with upgraded data. Release 0.23 and later also change the admin model and first-run flow, so test a jump across that line on a copy, not on your live data.
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check rejects names that are too long.

#### Revert

Restore `application_display_name = "PocketBase"` and the default `description`. Leaving `application_version = "0.22.21"` is harmless (it is the same release `latest` builds); setting it back to `latest` triggers another build.


---


---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size PocketBase, see why it runs exactly one instance, and understand what
> scale-to-zero and traffic splitting mean for an app whose database is a file.

**You will:** raise CPU/memory and read the revision back · submit `max_instance_count = 2` and
read the plan error · see what `min_instance_count = 0` changes.
**Time:** 20–30 min · **Cost:** none beyond the one instance the default already keeps running ·
**Prerequisites:** Task 2 done (an admin account and one collection exist).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only (secrets, storage, IAM) without deploying PocketBase. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. (e.g., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Yes | Memory limit allocated to each container instance. PocketBase is a lightweight single Go binary; 512Mi is comfortable for most workloads. (e.g., '1Gi', '4Gi') |
| `min_instance_count` | `1` | Yes | Minimum Cloud Run container instances to keep running. Set to 1 or more to avoid cold starts during PocketBase index loading. (e.g., 1) |
| `cpu_always_allocated` | `false` | Yes | Keep CPU between requests (instance-based billing). Needed for work the app does without a request: schedulers, queue workers, timed jobs. Default `false`: CPU only while a request is served, which costs less. |
| `max_instance_count` | `1` | Yes | Maximum Cloud Run container instances. For a single PocketBase instance, keep at 1 for data consistency. (e.g., 1) At most one container runs, also with a higher value. |
| `container_port` | `8090` | Yes | TCP port that the PocketBase container listens on. Cloud Run routes incoming HTTP traffic to this port. Defaults to 8090 (PocketBase HTTP API + admin UI). (e.g., 8090) |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for NFS mounts and GCS Fuse. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds for a single request before returning a 504 timeout. Valid range: 0–3600. (e.g., 300) |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. (e.g., &#123; "run.googleapis.com/ingress" = "internal" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. (e.g., &#123; category = "production", tier = "database" }) |
| `enable_image_mirroring` | `true` | Yes | Mirrors the PocketBase container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for standard HTTP/1.1, or 'h2c' for HTTP/2 cleartext (required for PocketBase gRPC). (e.g., 'http1' or 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Cloud SQL Auth Proxy socket mount path. Not applicable — PocketBase has no Cloud SQL database. |

`cpu_limit` and `memory_limit` are this module's own variables: the shared configuration turns
them into the container's resource limits (the foundation's `container_resources` in the
Appendix is not read by this wrapper). `min_instance_count` and `max_instance_count` also travel
through the shared configuration. **`cpu_always_allocated` is not declared by this wrapper**, so
it is not on the form and the foundation's default (`false`, request-based CPU) always applies;
PocketBase runs no in-process scheduled work that the default would starve unless you add cron
hooks of your own. Three descriptions above are inherited text and do not describe this app:
PocketBase has no gRPC interface (keep `container_protocol = "http1"`), its image comes from
`ghcr.io`, not Docker Hub, and the "index loading" in `min_instance_count`'s description is not
something this module measured — a cold start here is the binary opening its SQLite files over
GCS Fuse.

#### Step 1 — Configure

First submit a second instance on its own, and read the plan error:

```hcl
max_instance_count = 2     # refused: PocketBase has a single embedded SQLite writer
```

Then apply the sizing change:

```hcl
cpu_limit            = "2000m"   # 2 vCPU
memory_limit         = "2Gi"
min_instance_count   = 1         # the default
max_instance_count   = 1         # the default, and the only value the wrapper accepts above 0
service_labels       = { tier = "backend" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Step 2 — Apply

The first update fails at **plan** with `max_instance_count (2) must be 1: PocketBase uses a single
embedded SQLite database and cannot run multiple concurrent writers against the same /pb_data path.`
(a precondition in this module's `validation.tf`); nothing changes. The second creates an in-place
update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|tier:|lab/owner"
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"       # 200 on the new revision
```

Expected: `cpu: 2000m` (or `'2'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'true'` (request-based — this module cannot change it), plus your label and
annotation. Sizing and labels are verified on App_CloudRun;
the `max_instance_count` precondition is this module's own code and was not exercised by its
baseline.

#### Explore further

- **Scale to zero.** Set `min_instance_count = 0`, apply, leave the service alone for 30 minutes
  and then time a request: `time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"`.
  The first request pays a cold start (the binary opens its SQLite files over GCS Fuse). Nothing is
  lost — the files are in the bucket — but realtime subscriptions are dropped when the instance is
  reaped, and the uptime check in Lab 14 is removed. How long the cold start takes on this module
  was never measured. Set `min_instance_count = 1` again afterwards.
- **Traffic splitting** (read, do not run on data you care about). `traffic_split` keeps two
  revisions serving at once, which means two instances opening the same SQLite files on the same
  bucket. The wrapper's one-instance check looks only at `max_instance_count`, so the plan accepts
  a split; nothing protects the database from the second writer.
- Try `min_instance_count = 1` with `max_instance_count = 0` to see the wrapper's
  `min_instance_count must not exceed max_instance_count` check.

#### Watch out for

- **Keep one instance.** The plan enforces `max_instance_count <= 1`; do not work around it with
  `traffic_split`.
- `container_port` must stay 8090 — the image serves `--http=0.0.0.0:8090` and the probes call it.
- `memory_limit` below 512Mi is rejected by gen2 Cloud Run.
- `execution_environment` must stay `gen2`: the GCS Fuse mount at `/pb_data` needs it.
- `min_instance_count = 1` is what makes the uptime check in Lab 14 possible.

#### Revert

```hcl
cpu_limit            = "1000m"
memory_limit         = "1Gi"
min_instance_count   = 1
max_instance_count   = 1
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Reverting creates one more revision.

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach PocketBase's `run.app` URL and require a
> Google sign-in before anyone reaches the API or the `/_/` dashboard.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the
Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Controls which traffic sources are permitted to reach the Cloud Run service. Use 'internal' for cluster-only access (recommended for database workloads), 'all' for public internet access, or 'internal-and-cloud-load-balancing' when fronted by a Load Balancer. PocketBase is a user-facing web app (admin UI at /_/ and public REST API), so it defaults to 'all'. |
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

In-place update, about 2 minutes. No storage changes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/api/health" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/api/health` returns 200. Verified on App_CloudRun (ingress, egress and IAP are Foundation code); not re-run on PocketBase. While ingress is `internal`, every client app that calls PocketBase's REST API from the internet is cut off too — PocketBase has no separate public and admin listeners.

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"`
  now returns **403**, while a browser signed in as an authorised user reaches the dashboard.
  IAP also blocks every non-browser client of the REST API that cannot present a Google identity,
  so use it when PocketBase serves people you can list, not a public mobile or web app.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave the app reachable by
  nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends PocketBase's own outbound calls (SMTP mail, OAuth2
  provider calls, S3 if you configure it in the dashboard) through the VPC and Cloud NAT. Check the
  service still serves 200 afterwards.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; a small PocketBase JSON
  body with `"code":404` = wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- With `ingress_settings = "all"` and no IAP, the service grants `allUsers` the invoker role, so
  anyone who finds the URL reaches the dashboard's sign-in page. PocketBase's own collection API
  rules decide who may read or write data; ingress alone does not identify users.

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
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision. (e.g., &#123; TZ = "UTC" }) |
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
- Change `secret_rotation_period` to `"604800s"` (7 days) and check the secret the module created for `LAB_PASSWORD`: `gcloud secrets describe "$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name)" --limit=1)" --project="$PROJECT" --format="yaml(rotation,topics)"`. Try `"604800"` without the `s` to see the plan-time format check.
- Name a variable `SMTP_PASSWORD_SECRET_NAME`: names like `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` and `*_PUBLIC_KEY` are deliberately left as plain text.

#### Watch out for

- A `run.googleapis.com/…` key in `service_annotations` fails the apply — those are system annotations.
- Secret values are read at **instance start**; adding a new secret version does not reach running instances until a new instance starts.
- `secret_rotation_period` only schedules a notification; nothing rotates a value. This app has no database password, so `enable_auto_password_rotation` (Lab 12) does not apply.
- Verified on App_CloudRun; not re-run on PocketBase. Apart from the first administrator password, the module passes PocketBase no configuration through the environment: SMTP, S3 and OAuth2 settings are entered in the `/_/` dashboard and stored in the SQLite database. `LOG_LEVEL` and `LAB_PASSWORD` above only demonstrate the module's handling; PocketBase does not use them.



#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** understand what this group does for an app with no Cloud SQL database, learn
> what a backup import does here, and back up PocketBase's `/pb_data` the way that actually works.

**You will:** find the files backup job and its scheduler · learn what a backup import does
here · copy the `/pb_data` bucket to a dated backup and know how to restore from it.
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

- The foundation's `db-export` job backs up a **Cloud SQL database**, and with `database_type =
  "NONE"` (fixed by the shared configuration) there is none. Because this site has a bucket of its
  own, the foundation creates the job `$SERVICE-files-export` instead, and the scheduler
  `$SERVICE-backup-schedule` starts it at `backup_schedule`. The job copies the files of
  `gcs-$SERVICE-storage` into `files/storage/` of the `gcs-$SERVICE-backups` bucket, as they are:
  SQLite files in a bucket are not checked. A site without a folder on the shared disk gets no
  `backups/backup-<time>.tar.gz` archive, only this copy. `backup_retention_days` has nothing to
  remove on this site: the backup job removes archives older than that many days, and a site with
  only buckets has none; the running copy in `files/` is never pruned.
- `enable_backup_import = true` is no longer refused at plan time. The update creates the job
  `$SERVICE-files-import` and runs it. On a site with only buckets that job needs no archive: it
  copies each bucket back from `files/<bucket>/` of the backups bucket, into a new site whose
  buckets hold no files, so `backup_file` and `backup_format` can stay as they are
  (`backup_source` must be `"gcs"`). (The older `backup_uri` is hidden in the Appendix
  and does nothing.)

#### Step 1 — Configure

Nothing to configure. Do not submit an import on this running site:

```hcl
enable_backup_import = false          # leave it off
```

#### Step 2 — Apply

Nothing to apply. Before the files backup existed, the plan refused an import (`enable_backup_import
= true requires database_type to be set to a valid database engine (not "NONE")`). Now the update
would create the job `$SERVICE-files-import` and run it. This running site's bucket holds files,
so the job stops with *"ERROR: bucket … already holds files. Files that are there are never
replaced. Nothing has been changed."* and the update fails.
To restore, deploy a new site with `deploy_application = false`, copy the folder `files/` of the
old site's backups bucket into the new one
(`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), then update with
`deploy_application = true` and `enable_backup_import = true`; see *A site that has only buckets*
in the [App_CloudRun guide](../modules/App_CloudRun.md).
*Read from the foundation's code (`App_CloudRun/files_backup.tf` and its two scripts); not
run on PocketBase.*

#### Step 3 — Verify

```bash
# The files backup job and its scheduler
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --format="value(name)" | grep "$SERVICE" || echo "no scheduler jobs"
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"
# expect the …-backup-schedule scheduler job and the …-files-export job (and no …-db-export job)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Now back up what matters — the `/pb_data` bucket:

```bash
STAMP=$(date -u +%Y%m%d-%H%M)
gcloud storage buckets create "gs://$SERVICE-backup-$STAMP" --project="$PROJECT" --location="$REGION"
gcloud storage cp -r "gs://gcs-$SERVICE-storage/*" "gs://$SERVICE-backup-$STAMP/"
gcloud storage ls "gs://$SERVICE-backup-$STAMP/"          # the SQLite files and the storage/ prefix
```

The plan guard that refused an import applied before the files backup existed; the "no database"
configuration is verified on App_CloudRun. The files
backup job and its scheduler are *code only* for this module — read the two list commands above
rather than trusting this sentence.

**A bucket copy of a live SQLite database is not guaranteed consistent.** That holds for the
nightly copy of `$SERVICE-files-export` too. The copy above reads
`data.db` while PocketBase may be writing it (and any `-wal` file alongside it). For a backup you
can rely on, use PocketBase's own backup feature: in the dashboard at `$SERVICE_URL/_/`, open
**Settings → Backups** and create one. PocketBase writes a zip under `/pb_data/backups`, which is
the same bucket, so the copy command above then captures a consistent archive. This guide did not
run either path on this module.

#### Explore further

- Restore by copying files back only while nothing is writing: set `min_instance_count = 0`
  (Lab 4), wait for the instance count to reach zero, copy the files back into
  `gs://gcs-$SERVICE-storage/`, then set `min_instance_count = 1` again. Or restore a zip from
  **Settings → Backups** in the dashboard, which PocketBase applies itself and then restarts.
- Take a backup before every version bump (Lab 3) and every change that creates a new revision.

#### Watch out for

- A restore by copying files under a running instance can be overwritten by the app's own next
  write, or leave the database and its WAL file out of step. Stop writes first, as above.
- Deleting the deployment deletes `gcs-$SERVICE-storage` with everything in it (`force_destroy`
  is set in the shared configuration). Your backup bucket is yours and is not deleted with it.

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
- Cloud Deploy is a **second code path**: each stage has its own service and storage. For this app that means each stage has its **own `/pb_data` bucket** — its own SQLite database, admin account and collections — so data created in `dev` does not appear in `prod`.
- Verified on App_CloudRun (Binary Authorization read-back and the plan-time Cloud Deploy guards); the GitHub and Cloud Deploy paths need external setup and are *code only* for this module.
- The GitHub token is needed only for the first connection; it is then kept in Secret Manager.

#### Revert

Set `enable_binary_authorization = false` (and `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` if you set them). The service drops its policy reference; the trigger and pipeline are removed. The attestor and the signing key belong to the whole project and are not removed.

---

### Lab 9 — Custom Initialisation & SQL (Group 9)

> **Objective:** see the plan refuse custom SQL on an app with no database, and understand the
> two NFS discovery settings that share this group.

**You will:** submit a custom-SQL configuration and read the plan error · read what the NFS
discovery settings would select if you turned NFS on.
**Time:** 10–15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Run custom SQL scripts from a GCS bucket. Not applicable to PocketBase (no SQL database). |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing SQL scripts. Not applicable to PocketBase. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix for SQL scripts in GCS. Not applicable to PocketBase. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as root user. Not applicable to PocketBase. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

`nfs_instance_name` and `nfs_instance_base_name` are forwarded to the foundation but only matter
when `enable_nfs = true` (Lab 11), which this module leaves off: PocketBase keeps everything in
`/pb_data`, which is the storage bucket, not NFS. With NFS on, an empty `nfs_instance_name`
auto-discovers the shared NFS server that `Services_GCP` provides; a name pins a specific VM; and
`nfs_instance_base_name` names the VM the foundation creates itself only in a standalone
deployment with no `Services_GCP`.

#### Step 1 — Configure

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "gcs-<service>-storage"   # any bucket; the plan fails before it is read
custom_sql_scripts_path   = "sqlscripts"
```

#### Step 2 — Apply

**Update**. The update fails at **plan** with `enable_custom_sql_scripts = true requires
database_type to be set to a valid database engine (not "NONE")`. Nothing is changed.

#### Step 3 — Verify

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE-custom-sql" --format="value(metadata.name)"
# expect nothing: no custom-SQL job was created
```

The guard is foundation code (`App_CloudRun/validation.tf`); the custom-SQL job itself is
verified on Odoo_CloudRun, which has a database to run it against.

#### Explore further

- Read the foundation's NFS discovery result without enabling NFS for this app: list the NFS VMs
  `Services_GCP` runs with `gcloud compute instances list --project="$PROJECT" --filter="name~nfs"`.
  That is the server an empty `nfs_instance_name` would select.

#### Watch out for

- Do not turn `enable_nfs` on for this app to "make it persistent": `/pb_data` is already the
  bucket, and an NFS share at the default `/mnt/nfs` is a path PocketBase never writes to. The
  Cloud Run wrapper always mounts the bucket at `/pb_data` (it does not expose the shared
  configuration's `enable_gcs_storage_volume` switch), so pointing `nfs_mount_path` at `/pb_data`
  would put two volumes on one path rather than move the database. Our storage rules also list SQLite
  among the stores whose locking network filesystems do not reliably provide, so NFS would not be a
  sanctioned fix even if it could be mounted there.


#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put PocketBase behind a global HTTPS load balancer with a web application firewall,
> optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
PocketBase on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are
blocked · turn on CDN · point PocketBase's own links at the new hostname.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor WAF security policy fronted by a Global HTTPS Load Balancer. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted for administrative access. (e.g., ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | List of custom domain names for the Cloud Armor Load Balancer. Only used when enable_cloud_armor is true. (e.g., ['pocketbase.example.com']) |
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

# PocketBase through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/health"                            # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"                            # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**. Verified on App_CloudRun (load balancer, WAF rules, ingress switch and the CDN guard are Foundation code); not re-run on PocketBase.

#### Explore further

- **Custom domain:** create an `A` record for `pb.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["pb.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Check CDN hits on a static asset of the admin dashboard: find one in the page source
  (`curl -s "https://$LB_HOST/_/" | grep -o 'src="[^"]*"' | head`), then repeat
  `curl -sI "https://$LB_HOST/<that-path>" | grep -i -E "age|cache"` a few times. API responses are
  per-user and should not be cached; check that `/api/...` responses do not come back with an `age`
  header.
- **PocketBase's own links.** PocketBase builds the links in its emails (verification, password
  reset) from the **Application URL** stored in its settings, not from an environment variable.
  After the load balancer is serving, open `https://$LB_HOST/_/`, go to **Settings → Application**
  and set the Application URL to `https://<LB_HOST>`. The module stores the `run.app` address of the service there;
  one that you type in is kept.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- Once Cloud Armor is on, use the load-balancer hostname for the dashboard **and in every client
  app's PocketBase SDK configuration**; the `run.app` URL returns the ingress 404.
- The preconfigured SQLi/XSS rules inspect query strings and bodies. PocketBase's API filter syntax
  (`?filter=...`) can look like SQL to them; test your client app's real queries before relying
  on the WAF in front of it. This was not measured on this module.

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

> **Objective:** add a bucket and a second GCS Fuse mount without losing the `/pb_data` mount,
> prove your data survives a new revision, and understand why SQLite on GCS Fuse is this module's
> weak point.

**You will:** add a bucket and a mount beside the `/pb_data` mount · read the mounts back ·
do a write-restart-read on a PocketBase record · read the storage risk and decide how much to
trust this deployment.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised on this module.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | `[]` | **No** | Additional GCS buckets to provision. The PocketBase storage bucket is automatically created. |
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) mounted into the Cloud Run service. Requires gen2 execution environment. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/mnt/nfs') |
| `gcs_volumes` | `[]` | **No** | GCS buckets to mount as filesystem volumes via GCS Fuse. The PocketBase storage bucket is automatically added. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and storage encryption key. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption of container images in Artifact Registry. |

How storage works on this module, read from the code:

- The `storage` bucket (`gcs-$SERVICE-storage`) is always added by the shared configuration, and
  `storage_buckets` entries are **added** to it, matched by `name_suffix`.
- Your `gcs_volumes` entries are added to the module's own `/pb_data` mount, matched by `name`. Only
  an entry named `storage` replaces it, so do not use that name: with another path, PocketBase starts
  a brand-new, empty database on the container's temporary disk — with a new `admin@example.com`
  that has the generated password (Task 2).
- `enable_nfs` stays `false`: nothing in this app writes to `nfs_mount_path` (Lab 9).

#### The storage risk: SQLite on GCS Fuse

PocketBase's whole state is SQLite files under `/pb_data`, and on Cloud Run that path is a GCS Fuse
mount of an object-storage bucket. This catalogue's own storage rules name SQLite as a store that network storage fails: what is missing is the
**byte-range and shared-memory locking** SQLite relies on, not the storage itself. Two facts make
that a live concern here rather than a theoretical one:

- **Cloud Run overlaps revisions.** During every rollout — a version bump, an env change, a new
  service account, even Lab 11's restart trick below — the new revision's instance starts and opens
  the database while the old one is still serving. The wrapper's `max_instance_count <= 1` check
  (Lab 4) limits instances per revision, not this overlap.
- **SQLite's locks do not cross a GCS Fuse mount.** Two instances on two machines each see their
  own view of the files; neither sees the other's locks or WAL index.

The GKE variant of this module stores the same data on a block disk and says why in its own
setting description ("SQLite over GCS FUSE is unreliable for locking"); the Cloud Run variant has
no block-device option. What has **not** been established for this module: no corruption has been
reproduced, PocketBase's journal mode on this image was not read back, and the baseline
(2026-08-18) only showed that a default deploy served traffic. Treat a successful write–restart–read
below as evidence that data persists across a quiet restart, **not** as evidence that concurrent
writes during a rollout are safe. Keep writes quiet during rollouts, back up before each one
(Lab 7), and use the GKE variant for data you cannot afford to lose.

#### Step 1 — Configure

```hcl
storage_buckets = [
  { name_suffix = "exports", storage_class = "STANDARD" },  # a new bucket for the extra mount
]
gcs_volumes = [
  # A new mount; bucket_name empty = derived from the storage_buckets entry "exports"
  { name = "exports", bucket_name = "", mount_path = "/mnt/exports", readonly = false },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-exports` and rolls a new revision with the extra volume. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucket:|bucketName|mountPath"
# expect gcs-$SERVICE-storage at /pb_data and gcs-$SERVICE-exports at /mnt/exports
```

**Write-restart-read on a record.** In the dashboard, add a second record to the collection you
created in Task 2 and note it. Wait a minute without using the app, then force a new revision and
read the bucket back:

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage ls -l "gs://gcs-$SERVICE-storage/"      # data.db's update time follows your write
```

Reload `$SERVICE_URL/_/`: you should still be signed in as the same administrator (or able to sign
in again), and both records must still be in the collection. This write–restart–read was **not**
run on this module — its baseline is a default-config PASS only. The
bucket-name derivation is Foundation code verified on
Odoo_CloudRun. (The next **Update** removes the
`LAB_RESTART` variable again; that is harmless.)

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(default_kms_key)"`.

#### Watch out for

- **Do not name a `gcs_volumes` entry `storage`.** It would replace the module's `/pb_data` mount.
- `create_cloud_storage = false` removes the storage bucket, and with it the database.
- Removing an entry from `storage_buckets` deletes that bucket and its contents (`force_destroy`
  defaults to true).
- **SQLite on GCS Fuse has no reliable locking** (above). One instance is enforced; the overlap
  during a rollout is not. Do not run Lab 4's traffic split, and back up before every change.

#### Revert

```hcl
storage_buckets = []
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-exports` and returns to the module's own `/pb_data` mount.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** confirm from the running service that PocketBase has no Cloud SQL database, see
> the plan refuse password rotation, and know which settings in this group do nothing here.

**You will:** read the revision's database variables and mounts · submit password rotation and
read the plan error.
**Time:** 10–15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Not referenced — PocketBase has no SQL database; the database_type is fixed to NONE by PocketBase_Common. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not referenced — PocketBase has no SQL database. Forwarded to foundation for compatibility. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys automated database password rotation. Not applicable — PocketBase has no SQL database. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a database password rotation before restarting Cloud Run. Not applicable — PocketBase has no SQL database. (e.g., 90) |

Nothing in this group is live on PocketBase. The engine is fixed to `NONE` by the shared
configuration, which is what the foundation reads; `database_type` on the form feeds only the
foundation's plan-time guards, and the wrapper hard-sets `enable_cloudsql_volume = false`. So the
foundation creates no Cloud SQL database, user, password secret, proxy or database job, and
`database_password_length` and the rotation settings have nothing to act on. PocketBase's database
is the SQLite file in `/pb_data` (Lab 11).

Two related Appendix settings behave differently on this wrapper: the `db_*_env_var_name`
aliases are forwarded (since 2026-09-15) but have no database to alias, and
`service_url_env_var_name` is declared but **not forwarded** by `main.tf`, so setting it injects
nothing.

#### Step 1 — Configure

```hcl
enable_auto_password_rotation = true     # will be refused at plan
```

#### Step 2 — Apply

**Update**. The plan fails with `enable_auto_password_rotation = true requires database_type to
be set to a valid database engine (not "NONE")`. Nothing is changed.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']['spec']; \
print({e['name']: e.get('value') for e in s['containers'][0].get('env', []) if e['name'].startswith(('DB_','CLOUDRUN'))}); \
print('volumes:', [v['name'] for v in s.get('volumes', [])]); print('containers:', len(s['containers']))"
gcloud sql instances list --project="$PROJECT" --format="value(name)"   # nothing created for this app
```

Expected: one container (no Cloud SQL proxy), no Cloud SQL socket among the volumes (only the
`/pb_data` bucket volume), `DB_HOST` and `DB_IP` empty, `DB_PORT` `0`, and `DB_NAME`/`DB_USER`
set to service-derived names that point at nothing. The `database_type = "NONE"` path and its
guards are verified on App_CloudRun; the leftover
`DB_*` values are verified on Homepage_CloudRun (2026-11-18 representative run). PocketBase does
not read any `DB_*` variable.

#### Watch out for

- **Do not try to give PocketBase a Cloud SQL database.** It cannot use one: its storage engine is
  the embedded SQLite. Changing `database_type` on the form does not change the engine the
  foundation provisions (that comes from the shared configuration); it only changes which plan
  guards fire.
- `database_password_length` and the rotation settings change nothing here.

#### Revert

```hcl
enable_auto_password_rotation = false
```

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring Cloud Run jobs next to PocketBase,
> including one that reads `/pb_data` from the storage bucket.

**You will:** add a chained pair of initialization jobs · add a nightly job that reports the size
of `/pb_data` through a GCS Fuse mount · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Cloud Run jobs executed during deployment. PocketBase requires no default init job; only provide jobs for custom data loading or migration tasks. |
| `cron_jobs` | `[]` | Yes | Recurring scheduled tasks deployed as Cloud Run jobs. (e.g., for collection snapshots or maintenance tasks). |

Unlike database-backed modules, this one supplies **no** initialization jobs of its own, so there
is nothing to restate: whatever you list is the whole set. A job can mount the database bucket by
naming its volume in `mount_gcs_volumes` (`"storage"`), and it is then mounted at the same
`/pb_data` path the service uses.

#### Step 1 — Configure

```hcl
initialization_jobs = [
  { name = "lab-first", description = "First job in the chain"
    image = "alpine:3.19", execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab-first ran'; date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi" },     # Cloud Run Jobs floor: 1 vCPU / 512Mi
  { name = "lab-second", description = "Runs after lab-first"
    image = "alpine:3.19", execute_on_apply = true, depends_on_jobs = ["lab-first"]
    command = ["/bin/sh", "-c"], args = ["echo 'lab-second ran after lab-first'"]
    cpu_limit = "1000m", memory_limit = "512Mi" },
]
cron_jobs = [{
  name = "pbdata-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /pb_data && ls -l /pb_data | head -20"]
  mount_gcs_volumes = ["storage"], cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Step 2 — Apply

Creates `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-pbdata-size` and the scheduler
trigger, and runs the init chain in order. About 5 minutes.

#### Step 3 — Verify

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-pbdata-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-pbdata-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-pbdata-size\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)"     # the size of /pb_data and its file list
```

Expected: both init jobs succeeded, `lab-second` completing after `lab-first`; the scheduler is
`ENABLED` with your cron; the manual run lists PocketBase's SQLite files. Job
chaining and cron scheduling are verified on Odoo_CloudRun; mounting the module's own GCS volume
into a job is *code only* on this module.

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.

#### Watch out for

- Keep jobs **read-only** against `/pb_data`, and never open `data.db` with a SQLite client from a
  job. The running app is the database's only writer (Lab 4), and SQLite's locks do not cross the
  GCS Fuse mount (Lab 11), so a job that writes would corrupt it rather than wait its turn.
- Init jobs run plain containers with your command; they do not run PocketBase. To script
  PocketBase itself (collections, admins), call its REST API from a job instead of touching files.

- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

Your jobs and the trigger are deleted.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** tune PocketBase's probes, get an uptime check that pages you, and add
> your own metric alert.

**You will:** inspect and adjust the live probes · create an uptime check on `/api/health` · add a
request-volume alert.
**Time:** 20 min · **Cost:** small (uptime check; an always-on instance is required — see
below) · **Prerequisites:** `min_instance_count >= 1` (the default here) for the uptime check, and
`support_users` (Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. PocketBase exposes /health once fully ready. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. Uses /health (PocketBase's dedicated liveness endpoint). Do not change to /health — PocketBase marks itself not-ready while loading large collections, causing spurious container restarts. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Alternative startup probe configuration. |
| `health_check_config` | see `variables.tf` | Yes | Alternative liveness probe configuration. Uses /health (PocketBase's dedicated liveness endpoint). |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check for the PocketBase service. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

#### Step 1 — Configure

```hcl
min_instance_count  = 1      # Group 4 default; a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/api/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/health"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

`startup_probe` and `liveness_probe` are this module's own variables and are the live ones: the
shared configuration hands them to the foundation, which builds the revision's probes from them.
Both default to **`/api/health`**, PocketBase's public health endpoint. Their descriptions on the
form say `/health` — and the liveness one says "Do not change to /health" while describing
`/health` as the endpoint it uses; that text is wrong, the defaults are right. Keep
`/api/health`. `startup_probe_config` and `health_check_config` (also in this group) are **not
read** by this wrapper's foundation path — editing them changes nothing.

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

Expected: the liveness probe shows `path: /api/health` and `periodSeconds: 60`; an uptime check
`$SERVICE-uptime-check` on `/api/health` against the service host (or the load-balancer hostname if Lab 10
is applied); a policy `$SERVICE-request-volume`. In the Console, **Monitoring → Uptime checks**
shows the check passing from several regions within a few minutes. Probe, uptime-check and alert
wiring are verified on App_CloudRun. The module's own
baseline (default config, 2026-08-18) deployed
with these `/api/health` probes and served traffic, which a failing startup probe would have
prevented; the uptime check itself was not run on this module.

#### Explore further

- Set `min_instance_count = 0` and re-apply: the uptime check is removed. That is deliberate — a
  check against a scale-to-zero service either reports it down while it sleeps or keeps it warm
  and silently bills it as always-on.
- Edit `startup_probe_config` or `health_check_config` and watch nothing change on the revision —
  confirming which fields are live.

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself, so
  an external check would fail forever while the service is healthy.
- A healthy `/api/health` proves the binary answers, not that `/pb_data` is the mounted bucket.
  If the mount was lost (Lab 11), PocketBase is "healthy" on an empty database. Check the mount
  (Lab 11, Step 3) when data seems to be missing.
- The uptime check here does not change the cost profile, because the module already keeps one
  instance running. On a module at `min_instance_count = 0` a frequent check would silently keep
  it warm.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/api/health" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/health"

  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

---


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

- List the `/pb_data` bucket (`gcloud storage ls "gs://gcs-$SERVICE-storage/"`) and find the DATA_READ entry for it in Logs Explorer — it only exists with audit logging on. Note that GCS Fuse reads and writes made by the running app are logged the same way, so on a busy PocketBase this group can produce a lot of log volume.
- Verified on App_CloudRun (audit configuration read-back, and VPC-SC reported as skipped in a project without an organisation).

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

5. **Take a backup before risky changes** — every change that rolls a new revision (Lab 7). Use PocketBase's own **Settings → Backups** for a consistent archive, then copy the bucket. There is no Cloud SQL database and no database export job for this app; the nightly `$SERVICE-files-export` copies the bucket as it is.

6. **Mind regional quotas.** This service holds one instance 24/7 by default. `min_instance_count = 0` is safe for the data (it stays in the bucket) at the cost of cold starts and dropped realtime connections (Lab 4); never use `gcloud run services update --scaling=0`, which pins the service to zero instances permanently while still reporting `Ready`.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from the CLI or the Logs Explorer:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-<job>\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Logs Explorer filters:
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` and
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Monitoring** — open the Cloud Run dashboard for the service and review request
   count, request latency (P50/P95/P99), instance count (scaling behaviour), and CPU
   / memory utilisation. The module creates CPU and memory alert policies when monitoring is configured (`support_users`, `alert_policies` or an uptime check). An **uptime check** exists only if you enabled it **and** the service keeps at least one instance warm (Lab 14); confirm it is green under Monitoring → Uptime checks, and review Alerting → Policies.

3. **Application logs** — PocketBase keeps its own request log in the SQLite database (`logs.db`), browsable in the dashboard under **Logs**; that is often more useful than the container log for API errors, since it records the request path, status and auth context.

4. **Audit trail** — with `enable_audit_logging = true` (Lab 23), data-access entries for secrets and KMS appear under **Logging → Logs Explorer** with `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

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
- **Healthy, but your own administrator no longer signs in, or data is gone:** PocketBase is running on an empty database — almost always because `/pb_data` is no longer the bucket mount (see the next item). Do not start working in the new database; fix the mount first, or your new data lands on temporary disk.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
  The module supplies no jobs of its own except the backup job `$SERVICE-files-export` (Lab 7),
  so any other job listed is one you added (Lab 13).
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use `/api/health` (Lab 14). No uptime check at all: the service scales to zero.
- **Data missing after a restart:** read the revision's mounts (Lab 11). A `gcs_volumes` entry of your own named `storage` with another path replaces the mount, and the app starts empty on temporary disk.
- **`database disk image is malformed` or `database is locked` in the logs:** the SQLite-on-GCS-Fuse risk in Lab 11. Stop writes (`min_instance_count = 0`, wait for zero instances), restore the last good backup from Lab 7, and avoid rolling revisions under write load. If it recurs, move the data to the GKE variant.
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

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Cloud Run service,
the GCS buckets (including `gcs-$SERVICE-storage`, **your whole PocketBase database and uploaded files**), any Cloud Run Jobs
you added, and Artifact Registry images. Resources owned by **Services_GCP** (the VPC, registry)
are managed separately and are not removed here.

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

### PocketBase-specific notes for Tasks 3–6

- **Upgrading PocketBase.** Set `application_version` to an exact tag of
  `ghcr.io/muchobien/pocketbase` (bare numbers such as `0.22.21`) (Lab 3). The image is rebuilt
  from that tag and PocketBase migrates the SQLite files in `/pb_data` on its first start. Take a
  backup first (Lab 7); there is no downgrade path for migrated data, and 0.23 and later change
  the admin model and first-run flow.
- **One secret, no Cloud SQL.** Secret Manager holds only the first administrator password; the
  only state is the bucket. The administrator account, collection rules, SMTP and OAuth2 settings
  are all rows in that SQLite database.
- **The generated password does not sign in:** it is the *first* password. The deployment
  never changes an existing account, and the secret does not follow a password you choose in
  PocketBase.
- **Lost the admin password?** There is no platform-side reset. The PocketBase binary has an
  `admin` command for this, but this module gives you no shell inside the Cloud Run container, so
  on Cloud Run the practical option is restoring a backup whose password you know. This was not
  exercised on this module.
- **A site deployed before the first administrator was generated** keeps its accounts. Check its
  list of administrators for accounts you do not know.
- **Before you delete,** copy `/pb_data` out if you want to keep your data:
  `gcloud storage cp -r "gs://gcs-$SERVICE-storage" ./pocketbase-pb_data`.


## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. (e.g., "PocketBase Cloud Run: Deploy the PocketBase open-source backend on Google Cloud Run.") |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. (e.g., ['Services_GCP']) |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Metadata only. |
| `credit_cost` | `40` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. (e.g., 50) |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources in the destination project. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `enable_cloudsql_volume` | `false` | Yes | Hard-set to `false` by `main.tf` regardless of this value: PocketBase does not use Cloud SQL, and the foundation refuses a proxy when `database_type` is `NONE`. |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. Binary Authorization is switched on with `enable_binary_authorization` (Lab 8). |
| `max_revisions_to_retain` | `7` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. |
| `db_host_env_var_name` | `""` | Yes | Forwarded (since 2026-09-15), but with no database the aliased value is empty. PocketBase reads none of these. |
| `db_user_env_var_name` | `""` | Yes | Forwarded; aliases a service-derived user name that points at nothing (no database). |
| `db_name_env_var_name` | `""` | Yes | Forwarded; aliases a service-derived database name that points at nothing (no database). |
| `db_port_env_var_name` | `""` | Yes | Forwarded; would carry `0` (no database). |
| `service_url_env_var_name` | `""` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. `CLOUDRUN_SERVICE_URL` is still injected by the foundation. |
| `additional_containers` | `[]` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. |
| `additional_services` | `[]` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. |
| `application_database_name` | `"crappdb"` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. There is no database (Lab 12). |
| `application_database_user` | `"crappuser"` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. There is no database (Lab 12). |
| `application_description` | see `variables.tf` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. The service description comes from `description` (Lab 3). |
| `container_build_config` | see `variables.tf` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. The shared configuration supplies the build: Cloud Build builds the one-line Dockerfile `FROM ghcr.io/muchobien/pocketbase:<POCKETBASE_VERSION>`. |
| `container_image` | `""` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. The image comes from the shared configuration. |
| `container_image_source` | `"custom"` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. The shared configuration fixes the image source to `custom` (a Cloud Build of the one-line wrapper Dockerfile). The module's checked-in `config/deploy.tfvars` sets `prebuilt`, which therefore has no effect. |
| `container_resources` | see `variables.tf` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. The container's limits come from `cpu_limit` and `memory_limit` (Lab 4). |
| `db_password_env_var_name` | `""` | Yes | Forwarded; there is no database password secret on this module, so it has nothing to carry. |
| `enable_mysql_plugins` | `false` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. No database. |
| `enable_postgres_extensions` | `false` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. No database. |
| `enable_redis` | `false` | Yes | **Inert here.** `main.tf` hard-sets `enable_redis = false` for the foundation: PocketBase does not use Redis. Since 2026-09-21 the default is `false`, so the platform no longer provisions the shared NFS/Redis VM for this module. |
| `job_execution_wait_timeout` | `900` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. The foundation's default applies. |
| `module_writable_secret_ids` | `{}` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. |
| `mysql_plugins` | `[]` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. No database. |
| `network_name` | `""` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. The foundation discovers the `Services_GCP` network. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. NFS is off by default (Lab 11). |
| `postgres_extensions` | `[]` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. No database. |
| `prereq_subnet_cidr_override` | `""` | **No** | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. |
| `redis_auth` | `""` | Yes | **Not forwarded by this wrapper** Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |
| `redis_host` | `""` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. Redis is off (`enable_redis`). |
| `redis_port` | `"6379"` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. Redis is off (`enable_redis`). |
| `sql_instance_base_name` | `"app-sql"` | Yes | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. No database. |
| `sql_instance_name` | `""` | **No** | **Not forwarded by this wrapper** (`main.tf` never passes it), so setting it changes nothing. No database. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run PocketBase as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size CPU/memory, see the plan refuse a second instance, and understand what scale-to-zero means for PocketBase |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of PocketBase |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | See what the scheduled backup copies when there is no Cloud SQL database, learn what a backup import does here, and back up `/pb_data` yourself |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Watch the plan refuse custom SQL on a database-less app, and learn what the NFS discovery settings in this group would do |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front PocketBase with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | Add a bucket and a second GCS Fuse mount without losing the `/pb_data` mount, and understand the SQLite-on-GCS-Fuse risk |
| Lab 12 — Database Backend | Confirm from the running service that PocketBase has no Cloud SQL database, and see which settings in this group do nothing |
| Lab 13 — Jobs & Scheduled Tasks | Add your own initialization job and a scheduled job that reports the size of `/pb_data` from the storage bucket |
| Lab 14 — Observability & Health | Tune PocketBase's `/api/health` probes, create an uptime check and a custom alert policy |
| Lab 23 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
