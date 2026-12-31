---
title: "Navidrome on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Navidrome on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Navidrome on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Navidrome_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 25–35 minutes, most of it waiting for the first
deploy; each feature lab 10–40 minutes; every lab end to end about 6–7 hours.

Navidrome is a self-hosted, Subsonic-compatible music streaming server: it scans a music library,
serves a web player, and answers the Subsonic API that mobile and desktop clients use. The
**Navidrome on Cloud Run** module deploys it as a single Cloud Run v2 service (gen2) listening on
port 4533. The image is a one-line wrapper built `FROM deluan/navidrome` (pinned to `0.54.5` when
`application_version` is `latest`) so the foundation can build and store it in Artifact Registry.
Navidrome needs **no Cloud SQL**: its whole state — an embedded **SQLite** database
(`navidrome.db`), the metadata cache and cover art — lives under `ND_DATAFOLDER = /data`, and the
module mounts the tenant's **shared NFS share** there (`enable_nfs = true`,
`nfs_mount_path = "/data"`). The music itself is read from `ND_MUSICFOLDER = /music`, which the
module does **not** provision: you supply a library yourself (Lab 11). One instance is kept
running and never more than one (`min_instance_count = max_instance_count = 1`) because the
database has a single writer. With `enable_admin_password = true` (the default) the module
generates a 24-character password into Secret Manager and injects it as
`ND_DEVAUTOCREATEADMINPASSWORD`, so Navidrome creates its `admin` user on first boot instead of
leaving the first-run wizard open. There are no initialization jobs and no Redis. Everything else
— networking, identity, security and monitoring — comes from the App_CloudRun foundation.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not
Navidrome's player and library features. It is many labs in one: everyone deploys and verifies a
baseline, then you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  the first sign-in with the generated admin password. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Three groups (7, 9 and 12) are mostly about a
  Cloud SQL database this app does not use; those labs show what the guardrails do instead.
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
| Task 1 | 1 | Deploy Navidrome with defaults, sign in as `admin` with the generated password, and find every resource it created | 25–35 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Navidrome as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory for library scans, see why the module keeps one instance, and choose between a warm instance and scale-to-zero | 25–35 min | Yes, while an instance is kept warm | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL, see the plan refuse a public URL without the generated password, and put Google sign-in in front of Navidrome | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | See what the scheduled backup archives for an app without Cloud SQL, what a backup import does here, and where Navidrome's real data lives | 15 min | No | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Watch the plan refuse custom SQL, and pin or discover the NFS server that holds Navidrome's data | 15–20 min | No | None |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Navidrome with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Mount a music library at `/music` from a bucket, and prove the database on the NFS share survives a new revision | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Confirm Navidrome uses its own SQLite database rather than Cloud SQL, and see the plan refuse password rotation | 15 min | No | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own initialization jobs and a scheduled job that reports the size of Navidrome's data on the NFS share | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Tune the `/ping` probes, create an uptime check and a custom alert policy | 20 min | Small | None |
| [Lab 23](#lab-23--vpc-service-controls--audit-logging-group-23) | 23 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Navidrome from the RAD platform, sign in with the admin password the module generates,
  and locate every resource the module provisions.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket or policy back.
- Explain where Navidrome's database and music library live, and prove the database survives a
  new revision.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, the shared NFS server, Artifact Registry,
  and shared service accounts this module depends on — Navidrome itself needs no
  Cloud SQL instance). You do not need to deploy this yourself first — the
  platform automatically detects whether it already exists in the target project
  and provisions it before this module if not (see Task 1).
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
`navidromedemo1a2b3c4d`), and app-scoped resources after it: the storage bucket is
`gcs-$SERVICE-storage`. The admin-password secret is named
`secret-<application_name><tenant_id><hash>-<application_name>-admin-password`, where that hash is
a different, app-scoped one, so find it with a filter (Task 2). Task 1 sets `SERVICE` and
`SERVICE_URL`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests of the foundation this module calls found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Navidrome (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the image with Cloud Build (the upstream Navidrome image, unchanged),
   creates the `storage` bucket and the admin-password secret, and starts the service with the
   tenant's NFS share mounted at `/data`. On its first boot Navidrome creates its SQLite database
   on the share and, because the password variable is set, the `admin` user. There is no Cloud
   SQL and no initialization job, so a first deploy is mostly the image build: roughly **10–20
   minutes**, longer if `Services_GCP` has to be provisioned first. The shared NFS server must be
   running for the share to mount.

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~navidrome" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~navidrome-admin-password" --format="value(name)"
   ```

The baseline with defaults: 1 vCPU / 1 GiB, one instance kept warm and never more than one
(`min_instance_count = max_instance_count = 1`), gen2, public ingress
(`ingress_settings = "all"`, which the plan accepts only because `enable_admin_password = true`),
the NFS share at `/data`, nothing at `/music`, no Redis, no Cloud SQL. The bucket
`gcs-$SERVICE-storage` is created but **not mounted** while NFS is on — the shared configuration
mounts it at `/data` only when `enable_nfs = false`, which puts the SQLite database back on GCS
Fuse (Lab 11).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The Google Cloud project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm the service is serving:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/ping"     # expect 200
   ```

   `/ping` is the public, unauthenticated path both the startup and the liveness probe call. It
   returned 200 on the fixed revision in the baseline run.

2. **First sign-in.** Read the generated password from Secret Manager:

   ```bash
   SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~navidrome-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT"
   ```

   Open `$SERVICE_URL`, sign in as **`admin`** with that password, and change it in the user
   settings. Navidrome reads `ND_DEVAUTOCREATEADMINPASSWORD` only when its database has **no users
   yet**, so the secret is a first-boot credential: after you change the password, or once any
   user exists, the secret no longer matches anything. With `enable_admin_password = false`
   Navidrome instead shows a *create admin* wizard to whoever opens the URL first — complete it
   yourself immediately. (Code-derived: the test record does not include a sign-in.)

3. **Prove the database is on the share.** Read the volumes and the data-folder variables the
   module configured:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
     | grep -E "containerPort|mountPath|nfs:|server:|path:|ND_|minScale|maxScale"
   ```

   Expected: `containerPort: 4533`, exactly one volume — NFS — mounted at `/data`, `ND_DATAFOLDER`
   `/data`, `ND_MUSICFOLDER` `/music`, `ND_PORT` `4533`, `minScale: '1'` and `maxScale: '1'`. This
   is the shape the baseline's fixed revision had. No GCS Fuse volume should appear at `/data`.

4. **Confirm no storage errors.** A database on a filesystem without locking shows up as GCS Fuse
   write errors, not as a failed probe:

   ```bash
   gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"OutOfOrderError\"" \
     --project="$PROJECT" --freshness=1d --limit=5 --format="value(timestamp,textPayload)"
   ```

   Expected: nothing. The baseline found these errors on the original GCS Fuse layout and none
   after the move to NFS.

5. The library is empty: nothing is mounted at `/music` until you add one in Lab 11.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Navidrome as its own least-privilege service account inside a shared project.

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
resource_labels              = { environment = "lab", team = "media" } # lowercase keys/values
dedicated_service_account_id = "navidrome-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: navidrome-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~navidrome-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Navidrome still works under the new identity (the NFS share is reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/ping"   # expect 200
```

Then sign in as `admin` again: the user lives in the SQLite database on the NFS share, so a
successful sign-in proves the new identity still reaches it. Verified on
App_CloudRun (Group 2 is Foundation code this module calls unchanged).

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- Read the admin-password secret's IAM policy to see the per-secret grant:
  `gcloud secrets get-iam-policy "$SECRET" --project="$PROJECT"` (`SECRET` from Task 2).
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves Navidrome back to the shared account.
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

> **Objective:** change how the application is named and versioned, trace a version bump through to a new image and revision, and understand what the generated admin password does and does not control.

**You will:** set a display name and description · bump `application_version` and watch a new build and revision roll out · confirm which names must never change · read how `enable_admin_password` behaves after the first boot.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"navidrome"` | **No** | Internal identifier for the Navidrome service. Used as base name for Cloud Run service, Artifact Registry repository, and Secret Manager secrets. Must start with a letter, 1-20 lowercase alphanumeric characters or hyphens. (e.g., 'navidrome', 'navidrome-prod') |
| `application_display_name` | `"Navidrome Music Server"` | Yes | Human-readable name shown in the platform UI and Cloud Run console. (e.g., 'Navidrome Music Server') |
| `description` | see `variables.tf` | Yes | Brief description of the deployment's purpose. (e.g., 'Self-hosted music streaming server') |
| `application_version` | `"latest"` | Yes | Navidrome Docker image version tag. Use 'latest' for the most recent release, or pin to a specific version. (e.g., 'latest', 'v1.9.0') |
| `enable_admin_password` | `true` | **No** | Generate a random admin password, store it in Secret Manager, and inject it as ND_DEVAUTOCREATEADMINPASSWORD so Navidrome auto-creates the `admin` user on first boot. When false, create the first admin through the first-run web wizard. Recommended for any deployment reachable outside the service's VPC. |

#### Step 1 — Configure

```hcl
application_display_name = "Navidrome (lab)"                # free text, safe to change any time
description              = "Lab: family music library"      # becomes the Cloud Run service description
application_version      = "0.54.5"                         # was "latest" — a new tag forces a new build + revision
```

`description` is this module's own variable: the shared configuration passes it to the foundation
as the application description, which is written onto the Cloud Run service. The foundation's
`application_description` (Appendix) is not read by this wrapper. `application_version` reaches
the Dockerfile as the build argument `NAVIDROME_VERSION`; `latest` is translated to the pinned
`0.54.5` for the build, so moving from `latest` to `0.54.5` builds the same release under an
honest tag. Navidrome's image tags have no `v` prefix — the description's example `'v1.9.0'` is
not a Navidrome tag.

`enable_admin_password` is also this module's own variable and is not changed in this lab: read
*Watch out for* first.

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build (~3–5 min) and creates a new revision; the name fields update the service in place. Nothing is destroyed.

#### Step 3 — Verify

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/navidrome:0.54.5 (or its @sha256 digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect 0.54.5

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"

# The password reaches the revision as a Secret Manager reference, not a literal
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -A4 ND_DEVAUTOCREATEADMINPASSWORD
```

You can still sign in with the password you set in Task 2 — the database lives on the NFS share,
not in the revision. The version bump is verified on App_CloudRun (new build and revision).

#### Explore further

- Set `application_version = "latest"` and re-apply: the tag `latest` is reused, so you cannot tell from the tag what is running. Read the image **digest** from the revision instead (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Re-apply with the *same* version: no new build or revision is created — a rebuild needs a version change.
- Navidrome logs its version at start-up; compare it with the tag:
  `gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 | grep -i version`.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the form does not warn. Both are embedded in every resource name; a change creates a brand-new service with a brand-new data directory on the share, so Navidrome starts with an empty database and a new admin password.
- **`enable_admin_password` only matters on the first boot.** Navidrome creates the `admin` user from `ND_DEVAUTOCREATEADMINPASSWORD` only while its database has no users. Turning the variable **off** later destroys the secret but leaves the existing `admin` user and its password untouched — and the plan refuses it while `ingress_settings = "all"` (Lab 5). Turning it **on** after a first boot without it creates a secret Navidrome ignores, because a user already exists. The flag is not update-safe for that reason.
- The password is generated once; nothing rotates it, and changing it in Navidrome's UI does not update the secret. Treat the secret as the *initial* credential only.
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check rejects names that are too long.

#### Revert

Restore `application_display_name = "Navidrome Music Server"` and the default `description`. Leaving `application_version = "0.54.5"` is harmless (it is the same release `latest` builds); setting it back to `latest` triggers another build.

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Navidrome for its library scan, understand why the module keeps exactly
> one instance (and that the plan does not enforce it), and choose deliberately between a warm
> instance and scale-to-zero.

**You will:** raise CPU/memory and the request timeout · read why a second instance is unsafe ·
try scale-to-zero and time the cold start.
**Time:** 25–35 min · **Cost:** the default keeps one instance running; a larger size bills more
while it does · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only (secrets, storage, IAM) without deploying Navidrome. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. (e.g., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Yes | Memory limit allocated to each container instance. Navidrome scans the library and holds its search index in memory; size to the library. (e.g., '512Mi', '1Gi') |
| `min_instance_count` | `1` | Yes | Minimum Cloud Run container instances to keep running. Navidrome is a single-writer server (embedded SQLite); keep at 1. (e.g., 1) |
| `cpu_always_allocated` | `false` | Yes | Keep CPU between requests (instance-based billing). Needed for work the app does without a request: schedulers, queue workers, timed jobs. Default `false`: CPU only while a request is served, which costs less. |
| `max_instance_count` | `1` | Yes | Maximum Cloud Run container instances. Navidrome writes to an embedded SQLite database; keep at 1 for data consistency. (e.g., 1) At most one container runs, also with a higher value. |
| `container_port` | `4533` | Yes | TCP port that the Navidrome container listens on. Cloud Run routes incoming HTTP traffic to this port. Defaults to 4533 (Navidrome web UI / Subsonic API). (e.g., 4533) |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for NFS mounts and GCS Fuse. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds for a single request before returning a 504 timeout. Valid range: 0–3600. (e.g., 300) |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. (e.g., &#123; "run.googleapis.com/ingress" = "internal" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. (e.g., &#123; category = "production", tier = "database" }) |
| `enable_image_mirroring` | `true` | Yes | Mirrors the Navidrome container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for standard HTTP/1.1, or 'h2c' for HTTP/2 cleartext (required for Navidrome gRPC). (e.g., 'http1' or 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Cloud SQL Auth Proxy socket mount path. Not applicable — Navidrome has no Cloud SQL database. |

`cpu_limit` and `memory_limit` are this module's own variables: the shared configuration turns
them into the container's resource limits (the foundation's `container_resources` in the Appendix
is not read by this wrapper). `min_instance_count`, `max_instance_count` and `container_port`
also travel through the shared configuration; the wrapper writes `container_port` over the
configuration's own 4533, while `ND_PORT` stays `4533` — so changing the port alone points Cloud
Run at a port Navidrome is not listening on. Navidrome has no gRPC interface (keep
`container_protocol = "http1"`), and this module does not declare `cpu_always_allocated`, so the
foundation's request-based CPU billing applies.

#### Step 1 — Configure

```hcl
cpu_limit          = "2000m"   # 2 vCPU: faster library scans and transcoding
memory_limit       = "2Gi"     # room for a larger library's index
timeout_seconds    = 900       # long streams and downloads over one request
min_instance_count = 1         # the default: no cold start
max_instance_count = 1         # the default — keep it
service_labels     = { tier = "media" }
service_annotations = { "lab/owner" = "<your-email>" }
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|timeoutSeconds|tier:|lab/owner"
```

Expected: `cpu: 2000m` (or `'2'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`,
`timeoutSeconds: 900`, plus your label and annotation. Sizing and scaling are verified on
App_CloudRun.

#### Explore further

- **No single-writer guard.** Unlike some SQLite modules, this one does not refuse
  `max_instance_count = 2` at plan time — its only check is `min_instance_count <=
  max_instance_count` (try `min_instance_count = 2`, `max_instance_count = 1` to see that error).
  A second instance would open the same `navidrome.db` on the share. Do not apply it.
- **Scale to zero.** Set `min_instance_count = 0`, apply, leave the service idle for 20 minutes,
  then time a request: `time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/ping"`. The
  first request pays a cold start (mounting NFS and opening the database); later ones do not.
  While no instance exists, Navidrome's in-process library scanner does not run either, so new
  music appears only after the next start or a manual scan. Not measured on this module.
- **Traffic splitting** (read, do not run against data you care about). `traffic_split` keeps
  two revisions serving at once, i.e. two instances opening the same SQLite file on the share.

#### Watch out for

- `container_port` must stay 4533 — `ND_PORT` is fixed at 4533 and the probes call that port.
- `execution_environment = "gen1"` is refused at plan time while NFS is on.
- `memory_limit` below 512Mi is rejected by gen2 Cloud Run.
- `min_instance_count = 1` is what makes the uptime check in Lab 14 possible.

#### Revert

```hcl
cpu_limit          = "1000m"
memory_limit       = "1Gi"
min_instance_count = 1
max_instance_count = 1
timeout_seconds    = 300
traffic_split      = []
service_labels     = {}
service_annotations = {}
```

Reverting creates one more revision.

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Navidrome's `run.app` URL, see the plan refuse
> a public URL without the generated admin password, and require a Google sign-in before anyone
> sees Navidrome's login page.

**You will:** restrict ingress and observe the distinct 404 · submit public ingress without the
generated password and read the plan error · choose an egress mode · read (or apply) IAP and see
the plan-time guardrails.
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

In-place update, about 2 minutes. No storage changes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/ping" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/ping` returns 200. Verified on App_CloudRun (ingress, egress and IAP are Foundation code).

#### Explore further

- **The public-URL guard (this module's own check).** With `ingress_settings = "all"`, set
  `enable_admin_password = false` and submit. The plan fails with *Setting ingress_settings =
  'all' (public internet access) without enable_admin_password = true leaves the Navidrome
  first-run wizard open to whoever reaches it first*, and nothing changes. The check reads only
  `ingress_settings`: Cloud Armor or CDN (Lab 10) also publish the service through a public load
  balancer, and the check does not look at them. *Code only* on this module.
- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/ping"`
  now returns **403**, while a browser signed in as an authorised user reaches the Navidrome login.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Navidrome reachable by
  nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Navidrome's outbound calls (for example cover-art
  and artist-info lookups, if you enable them) through the VPC and Cloud NAT. NFS traffic already
  uses the VPC in either mode. Check the service still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; Navidrome's own 404 page =
  wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a sign-in in front of Navidrome; Navidrome still requires its own login behind it.
- IAP applies to **every** request, including the Subsonic API (`/rest/…`). Mobile and desktop
  Subsonic clients cannot complete a Google sign-in, so IAP suits a browser-only team, not a
  library you stream from a phone app.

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
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision. (e.g., &#123; ND_LOGLEVEL = "info" }) |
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
  ND_LOGLEVEL  = "debug"                # plain configuration Navidrome reads (ND_* variables)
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
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A4 -E "ND_LOGLEVEL|LAB_PASSWORD|API_KEY"
# expect ND_LOGLEVEL with a plain value; LAB_PASSWORD and API_KEY with valueFrom.secretKeyRef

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
- `secret_rotation_period` only schedules a notification; nothing rotates a value. Navidrome has no Cloud SQL password, so `enable_auto_password_rotation` (Lab 12) does not apply.
- Navidrome is configured by `ND_*` environment variables, so this group does change the app: `ND_LOGLEVEL = "debug"` should make the service logs noticeably more verbose after the new revision starts (not measured on this module). Your entries are merged **over** the module's own, so an entry named `ND_DATAFOLDER`, `ND_MUSICFOLDER` or `ND_PORT` silently replaces the data path, library path or port the module set — do not override them. Injection itself is verified on App_CloudRun.
- The generated admin password is already a secret-backed variable (`ND_DEVAUTOCREATEADMINPASSWORD`); you do not need to add it here.

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** understand what this group does for an app whose database is an embedded SQLite
> file, learn what a backup import does here, and find what the backup holds.

**You will:** find the backup scheduler and the files backup job · read what a backup import
does on this site · locate Navidrome's database.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated backups in UTC. Leave empty to disable. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time backup import job during deployment. Configure backup_source, backup_file, and backup_format before enabling. |
| `backup_source` | `"gcs"` | **No** | Source system for backup import. Use 'gcs' for Cloud Storage or 'gdrive' for Google Drive. (e.g., 'gcs') |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`: a file name in the backups bucket, or the file ID when `backup_source = "gdrive"`. |
| `backup_format` | `"tar"` | Yes | Format of the backup file. (e.g., 'tar') |

What these do here, read from the code:

- The foundation's `db-export` job backs up a **Cloud SQL database**. It is created only when the
  foundation finds one for this app, and with `database_type = "NONE"` (fixed by the shared
  configuration) it looks for no engine at all. Because this site has a folder on the NFS share, the
  foundation creates the job `$SERVICE-files-export` instead, and the scheduler
  `$SERVICE-backup-schedule` starts it at `backup_schedule`. The job writes
  `backups/backup-<time>.tar.gz` to the `gcs-$SERVICE-backups` bucket: `nfs_files/` holds every file
  under `/data`, read while Navidrome runs (as after a power cut), and `sqlite_copies/` holds a copy
  of every SQLite database file that the job has opened and checked. The files of
  `gcs-$SERVICE-storage` are copied to `files/storage/` of the backups bucket.
  `backup_retention_days` is how long the job keeps its archives: after a new one is complete it
  removes those older than that many days, and always keeps the newest three.
- `enable_backup_import = true` is no longer refused at plan time (it was before the files
  backup existed). The update creates the job `$SERVICE-files-import` and runs it. The job
  restores an archive only into a new site whose folder on the NFS share holds no files.
- **`backup_uri` is inert.** Its description says it is forwarded as `backup_file`, but `main.tf`
  forwards the Appendix variable `backup_file`, not `backup_uri`. Nothing reads `backup_uri`.

#### Step 1 — Configure

Nothing to configure: the files backup job and its schedule exist from the baseline. Do not
submit `enable_backup_import = true` on this running site. Before the files backup existed the
plan refused it with `enable_backup_import = true requires database_type to be set to a valid
database engine (not "NONE")`. Now the update would create `$SERVICE-files-import` and run it;
because `/data` already holds files the job stops with an error and changes nothing, and the
update fails. To restore, deploy a new site and follow the
[App_CloudRun guide](../modules/App_CloudRun.md) (`backup_source = "gcs"`, `backup_file =
"backups/backup-<time>.tar.gz"`). *Read from the foundation's code; not run on Navidrome.*

#### Step 2 — Apply

No update is needed for this lab.

#### Step 3 — Verify

```bash
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --format="value(name)" | grep "$SERVICE" || echo "no scheduler jobs"
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"
# expect the …-backup-schedule scheduler job and the …-files-export job (no …-db-export job)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

What the archive holds is everything under `/data` on the NFS share: `navidrome.db` (with its
`-wal`/`-shm` companions when present), the cache and cover art. The music library is yours and
lives wherever you mounted `/music` from (Lab 11). Lab 13 builds a scheduled job that can read
the data directory. The files backup job is foundation code (`App_CloudRun/files_backup.tf`); its
presence with `database_type = "NONE"` is *code only* on Navidrome — read the two list commands
above rather than trusting this sentence.

#### Watch out for

- A copy of `navidrome.db` taken while Navidrome is writing (for example during a library scan)
  can be inconsistent. Copy it from a quiet instance, together with its `-wal`/`-shm` files.
- Deleting the deployment does **not** obviously take the data with it: the files live on the
  tenant's shared NFS server, which `Services_GCP` owns. Check what is left after a teardown
  (Task 6).

#### Revert

```hcl
enable_backup_import = false
```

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
- Cloud Deploy is a **second code path**: each stage has its own service, i.e. a separate Navidrome. Whether a stage gets the NFS mount and the generated password is *code only* here — read the stage service's volumes and environment before relying on it, and do not assume `dev` and `prod` share a database.
- Verified on App_CloudRun (Binary Authorization read-back and the plan-time Cloud Deploy guards); the GitHub and Cloud Deploy paths need external setup and are *code only* for this module.
- The GitHub token is needed only for the first connection; it is then kept in Secret Manager.

#### Revert

Set `enable_binary_authorization = false` (and `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` if you set them). The service drops its policy reference; the trigger and pipeline are removed. The attestor and the signing key belong to the whole project and are not removed.

---

### Lab 9 — Custom Initialisation & SQL (Group 9)

> **Objective:** see the plan refuse custom SQL on an app with no Cloud SQL database, and control
> which NFS server holds Navidrome's data.

**You will:** submit a custom-SQL configuration and read the plan error · read which NFS server the
service mounts and how `nfs_instance_name` would pin it.
**Time:** 15–20 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Run custom SQL scripts from a GCS bucket. Not applicable to Navidrome (no SQL database). |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing SQL scripts. Not applicable to Navidrome. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix for SQL scripts in GCS. Not applicable to Navidrome. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as root user. Not applicable to Navidrome. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

`nfs_instance_name` and `nfs_instance_base_name` matter on this module, because NFS is on by
default and holds everything Navidrome stores. An empty `nfs_instance_name` auto-discovers the
shared NFS server that `Services_GCP` provides; a name pins a specific NFS VM; and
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
# Which NFS server the revision mounts
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export | grep -A3 "nfs:"
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,zone.basename(),networkInterfaces[0].networkIP,status)"
```

Expected: the `server:` address on the revision equals the internal IP of the `Services_GCP` NFS
VM, which must be `RUNNING`. The custom-SQL guard is foundation code (`App_CloudRun/validation.tf`);
NFS discovery is verified on Odoo_CloudRun.

#### Watch out for

- **Do not point `nfs_instance_name` at a different server on a running deployment.** The data
  directory is on the old server; the new mount is empty, Navidrome initialises a fresh database
  and re-creates `admin` from the generated password.
- If the NFS VM is stopped or stocked out, the revision cannot mount `/data` and never becomes
  ready.

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Navidrome behind a global HTTPS load balancer with a web application firewall,
> optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Navidrome on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked ·
turn on CDN.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor WAF security policy fronted by a Global HTTPS Load Balancer. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted for administrative access. (e.g., ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | List of custom domain names for the Cloud Armor Load Balancer. Only used when enable_cloud_armor is true. (e.g., ['navidrome.example.com']) |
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

# Navidrome through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/ping"                                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/ping?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/ping?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/ping"                            # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**. Verified on App_CloudRun (load balancer, WAF rules, ingress switch and the CDN guard are Foundation code).

#### Explore further

- **Custom domain:** create an `A` record for `music.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["music.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Check CDN hits on a static asset: find one in the web player's page source (`curl -s "https://$LB_HOST/app/" | grep -o 'src="[^"]*"' | head`),
  then repeat `curl -sI "https://$LB_HOST/<that-path>" | grep -i -E "age|cache"` a few times.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- Once Cloud Armor is on, use the load-balancer hostname; the `run.app` URL returns the ingress
  404. Point Subsonic clients at the new hostname as well.
- Turning Cloud Armor on publishes the service through a public load balancer even with
  `ingress_settings = "internal"`; this module's password guard (Lab 5) does not see that, so keep
  `enable_admin_password = true` before you front the service.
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

> **Objective:** give Navidrome a music library at `/music` from a Cloud Storage bucket without
> moving its database, and prove the database on the NFS share survives a new revision.

**You will:** add a bucket and mount it read-only at `/music` · read the mounts back · do a
write-restart-read on the database.
**Time:** 25 min · **Cost:** small (bucket storage for your music) · **Prerequisites / external
setup:** a few audio files you are allowed to copy. The two CMEK options create a KMS key ring
and keys; they were not exercised on this module.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | `[]` | **No** | Additional GCS buckets to provision. The Navidrome storage bucket is automatically created. |
| `enable_nfs` | `true` | **No** | Mounts the shared NFS volume at nfs_mount_path (/data). Must stay TRUE on Cloud Run, which has no block device: Navidrome keeps its SQLite database (navidrome.db, -wal, -shm) under ND_DATAFOLDER=/data, and GCS FUSE cannot host a SQLite database -- no POSIX or shared-memory locking, and streaming writes that need sequential appends while SQLite writes at arbitrary offsets. Confirmed live 2026-09-12: with /data backed by GCS FUSE, gcsfuse logged BufferedWriteHandler.OutOfOrderError against BOTH navidrome.db-shm (expected offset 0, actual 4095) and navidrome.db-journal (expected 512, actual 0) -- failed writes to the two files SQLite uses to make writes atomic -- while the Cloud Run service still reported Ready=True. Identical to the Jellyfin an earlier test failure. NFS is the remedy already proven for this class on Jellyfin, UptimeKuma and Ntfy because it DOES provide POSIX locking, and it is safe here because min_instance_count and max_instance_count are both 1. Turning this off returns /data to GCS FUSE. The GKE variant needs none of this: it gets a real block PVC via stateful_pvc_enabled. |
| `nfs_mount_path` | `"/data"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Must be /data: that is ND_DATAFOLDER, holding Navidrome's SQLite database, cache and cover art. The earlier generic default /mnt/nfs is a path Navidrome never writes to. ND_MUSICFOLDER (/music) is deliberately NOT this path -- the music library is read-only and operator-supplied via gcs_volumes, which is a workload GCS FUSE handles well. |
| `gcs_volumes` | `[]` | **No** | GCS buckets to mount as filesystem volumes via GCS Fuse. The Navidrome storage bucket is automatically added. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and storage encryption key. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption of container images in Artifact Registry. |

How storage works on this module, read from the code:

- **`enable_nfs = true` and `nfs_mount_path = "/data"` are the persistence.** `/data` is
  `ND_DATAFOLDER`, where Navidrome keeps `navidrome.db`, its cache and cover art, and the share is
  mounted exactly there.
- While NFS is on, the shared configuration does **not** mount the `storage` bucket; it is
  created but idle. With `enable_nfs = false` it would be mounted at `/data` with GCS Fuse —
  and the baseline run measured what that does: `OutOfOrderError` on the database's `-shm` and
  `-journal` files while the service still reported ready. Keep NFS on. The `gcs_volumes`
  description's claim that the storage bucket is "automatically added" is not true while NFS is on.
- **`/music` is yours to supply.** `ND_MUSICFOLDER` is `/music`, and nothing is mounted there by
  default. A read-only bucket mount is a good fit: Navidrome only reads the library, and reading
  whole files is what GCS Fuse handles well. Your `gcs_volumes` entries are added to the
  module's own GCS mounts; with NFS on it has none. Your list goes to the foundation
  directly, so its `mount_options` are honoured; an omitted `mount_options` takes the default list
  in the variable's type.

#### Step 1 — Configure

```hcl
storage_buckets = [
  { name_suffix = "music", storage_class = "STANDARD" },   # a new bucket for the library
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "music"
  { name = "music", bucket_name = "", mount_path = "/music", readonly = true },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-music` and rolls a new revision with the extra volume. About 3–5 minutes.
Then copy some music into the bucket:

```bash
gcloud storage cp ./my-album/*.mp3 "gs://gcs-$SERVICE-music/Artist/Album/"
```

#### Step 3 — Verify

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucket:|mountPath|nfs:|readOnly"
# expect the NFS volume at /data and gcs-$SERVICE-music at /music, read-only
```

Start a library scan from Navidrome's web UI (or wait for its next scheduled scan) and the album
appears in the library. Streaming music was **not** part of the baseline run — it had no library
mounted — so this step is untested on this module.

**Write-restart-read.** Change something that lives only in the database — your `admin` password
from Task 2 (if you have not already) and a new playlist — then force a new revision:

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Sign in with the password **you set**, not the generated one, and open the playlist. If the
database had been lost, Navidrome would have re-created `admin` from the secret, so only the
generated password would work — that is the discriminator. The baseline run established the storage side of this: the fixed revision mounted only
NFS at `/data` and logged no `OutOfOrderError`. The extra mount and the bucket-name derivation
are Foundation code verified on Odoo_CloudRun. (The next **Update** removes the
`LAB_RESTART` variable again; that is harmless.)

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-music" --format="value(default_kms_key)"`.
- A library you already keep in another bucket can be mounted instead: set `bucket_name` to that
  bucket's name and grant the service account read access to it.

#### Watch out for

- **Do not turn `enable_nfs` off**, and do not move `nfs_mount_path` away from `/data`. Off, the
  database moves to GCS Fuse; moved, the share mounts somewhere Navidrome never writes and the
  database stays on the container's temporary disk, lost on every new revision.
- Do not add a `gcs_volumes` entry at `/data` or under it.
- Removing an entry from `storage_buckets` deletes that bucket and its contents (`force_destroy`
  defaults to true) — keep your only copy of a music collection somewhere else.

#### Revert

```hcl
storage_buckets = []
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-music` and the music in it.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** confirm from the running service that Navidrome uses its own SQLite database, not
> Cloud SQL, and see the plan refuse password rotation.

**You will:** read the revision's database variables and volumes · submit password rotation and
read the plan error.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Not referenced — Navidrome has no SQL database; the database_type is fixed to NONE by Navidrome_Common. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not referenced — Navidrome has no SQL database. Forwarded to foundation for compatibility. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys automated database password rotation. Not applicable — Navidrome has no SQL database. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a database password rotation before restarting Cloud Run. Not applicable — Navidrome has no SQL database. (e.g., 90) |

None of these is live on this module. The engine is fixed to `NONE` by the shared configuration,
which is what the foundation reads; `database_type` on the form feeds only the foundation's
plan-time guards, and the module also hard-sets `enable_cloudsql_volume = false`. Navidrome's
database is the SQLite file `navidrome.db` under `ND_DATAFOLDER = /data`, on the NFS share.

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
print({e['name']: e.get('value') for e in s['containers'][0]['env'] if e['name'].startswith(('DB_','CLOUDRUN'))}); \
print('volumes:', [v['name'] for v in s.get('volumes', [])])"
```

Expected: no Cloud SQL socket among the volumes, only the NFS volume (and any you added in Lab 11),
and any `DB_*` values empty or absent. The `database_type = "NONE"` path and its guards are
verified on App_CloudRun.

#### Watch out for

- `database_password_length` and the rotation settings have nothing to act on here; changing
  them does no harm and no good. Navidrome's admin password is changed in Navidrome.

#### Revert

```hcl
enable_auto_password_rotation = false
```

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring Cloud Run jobs next to Navidrome, including
> one that reads Navidrome's data directory on the NFS share.

**You will:** add a chained pair of initialization jobs · add a nightly job that reports the size of
Navidrome's data directory on the share · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Cloud Run jobs executed during deployment. Navidrome requires no default init job; only provide jobs for custom data loading or migration tasks. |
| `cron_jobs` | `[]` | Yes | Recurring scheduled tasks deployed as Cloud Run jobs. (e.g., for collection snapshots or maintenance tasks). |

This module supplies **no** initialization jobs of its own, so there is nothing to restate:
whatever you list is the whole set. A job with `mount_nfs = true` mounts the share at the same
`nfs_mount_path` the service uses, `/data`.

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
  name = "data-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /data; ls -la /data"]
  mount_nfs = true, cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Step 2 — Apply

Creates `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-data-size` and the scheduler
trigger, and runs the init chain in order. About 5 minutes.

#### Step 3 — Verify

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-data-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-data-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-data-size\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)"
```

Expected: both init jobs succeeded, `lab-second` completing after `lab-first`; the scheduler is
`ENABLED` with your cron; the manual run shows the size of `/data` and a listing that includes
`navidrome.db`. Job chaining, cron scheduling and NFS mounts in jobs are
verified on Odoo_CloudRun.

#### Explore further

- Turn the cron job into a backup: add a writable GCS mount (`mount_gcs_volumes = ["exports"]`)
  — a bucket of your own from `storage_buckets`, say `exports` — and change the command to
  `tar czf /mnt/exports/navidrome-$(date +%F).tgz -C /data .`. Read the archive back with
  `gcloud storage ls "gs://gcs-$SERVICE-exports/"`.
- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.

#### Watch out for

- Keep jobs **read-only** against `/data`. The running service is the database's only
  writer; a job that writes there competes with it.
- Init jobs run plain containers with your command; they do not run Navidrome.
- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

Your jobs and the trigger are deleted.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** tune Navidrome's probes, get an uptime check that pages you, and add your own
> metric alert.

**You will:** inspect and adjust the live probes · create an uptime check on `/ping` · add a
request-volume alert.
**Time:** 20 min · **Cost:** small (uptime check; an always-on instance is required — see
below) · **Prerequisites:** `min_instance_count >= 1` (the default here) for the uptime check, and
`support_users` (Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. Navidrome exposes the public, unauthenticated GET /ping (returns &#123;"status":"ok"}) once the HTTP server is up. Example: &#123; enabled = true, type = "HTTP", path = "/ping", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. Uses the public, unauthenticated GET /ping endpoint (returns &#123;"status":"ok"}). Example: &#123; enabled = true, type = "HTTP", path = "/ping", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Alternative startup probe configuration. |
| `health_check_config` | see `variables.tf` | Yes | Alternative liveness probe configuration. Uses the public GET /ping endpoint. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check for the Navidrome service. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

#### Step 1 — Configure

```hcl
min_instance_count  = 1      # Group 4 default; a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/ping", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/ping"
  initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

`startup_probe` and `liveness_probe` are this module's own variables and are the live ones: the
shared configuration hands them to the foundation, which builds the revision's probes from them.
`startup_probe_config` and `health_check_config` (also in this group) are **not read** by this
wrapper's foundation path — editing them changes nothing. Keep the probes on `/ping`: it is public
and unauthenticated, whereas Navidrome's web interface at `/` answers with a redirect to the
player rather than a plain 200.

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

Expected: the liveness probe shows `periodSeconds: 60`; an uptime check
`$SERVICE-uptime-check` on `/ping` against the service host (or the load-balancer hostname if Lab 10
is applied); a policy `$SERVICE-request-volume`. In the Console, **Monitoring → Uptime checks**
shows the check passing from several regions within a few minutes. Probe, uptime-check and alert
wiring are verified on App_CloudRun; that `/ping` answers 200 on this image is from the baseline run.

#### Explore further

- Set `min_instance_count = 0` and re-apply: the uptime check is removed. That is deliberate — a
  check against a scale-to-zero service either reports it down while it sleeps or keeps it warm
  and silently bills it as always-on.
- Edit `startup_probe_config` or `health_check_config` and watch nothing change on the revision —
  confirming which fields are live.

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself, so
  an external check would fail forever while the service is healthy.
- The startup probe allows about 115 seconds (15 s delay plus 10 failures at 10 s). An NFS share
  that is slow to mount shows up here first as `STARTUP HTTP probe failed 10 times
  consecutively` — read the revision log before widening it. A database on the wrong filesystem
  does **not**: on GCS Fuse the baseline service kept passing `/ping` while its writes failed, so
  check for `OutOfOrderError` (Task 2) rather than trusting the probe.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/ping" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/ping"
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

- Read the secret Lab 6 created (`gcloud secrets versions access latest --secret=lab-api-key --project="$PROJECT"`) and find the DATA_READ entry for it in Logs Explorer — it only exists with audit logging on.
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

5. **Take a backup before risky changes** by archiving `/data` from the NFS share (Lab 13, *Explore further*). There is no Cloud SQL database for this app; the scheduled backup is the files backup job `$SERVICE-files-export` (Lab 7).

6. **Mind regional quotas.** An always-on service holds Cloud Run CPU quota 24/7. Scale down with `min_instance_count = 0` through **Update** (Lab 4); never use `gcloud run services update --scaling=0`, which pins the service to zero instances permanently while still reporting `Ready`.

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

3. **Storage trail** — `OutOfOrderError` lines mean the database is on GCS Fuse (Task 2, step 4); a sign-in that works only with the generated password means the database was re-created (Lab 11).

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
- **Revision never becomes ready, `STARTUP HTTP probe failed`:** check the NFS volume is mounted at `/data` (Task 2, step 3) and the NFS VM is `RUNNING` (Lab 9).
- **`OutOfOrderError` against `navidrome.db-shm` or `navidrome.db-journal` while the service looks healthy:** the database is on GCS Fuse — `enable_nfs` was turned off, or a `gcs_volumes` entry was placed at `/data` (Lab 11). This is the exact failure the baseline run found and fixed.
- **Your own password stops working and only the generated one signs in; playlists are gone:** the database was re-created on an empty directory — `nfs_mount_path`, `nfs_instance_name` or `application_name` changed. The old data is still on the old path or server.
- **Library is empty:** nothing is mounted at `/music` by default. Add a `gcs_volumes` entry there (Lab 11) and start a scan.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
  Apart from the foundation's `files-export` backup job (Lab 7), the module supplies no jobs of its own, so any other job listed is one you added (Lab 13).
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use `/ping` (Lab 14). No uptime check at all: the service scales to zero.
- **WAF probes still return 200:** Cloud Armor rules take 5–10 minutes to take effect after the apply (Lab 10).
- **Plan fails on IAP, the fence, public ingress without the generated password, custom SQL or password rotation:** read the message — these guards fire before anything is changed (Labs 2, 5, 9, 12).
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
the GCS buckets (including a `music` bucket you added in Lab 11, and the music in it), the
admin-password secret, any Cloud Run Jobs you added, and Artifact Registry images. Resources owned by
**Services_GCP** (the VPC, the shared NFS server, registry) are managed separately and are not
removed here.

Feature labs can leave things behind that the module does not own — remove them yourself:

| Left behind by | What | How to remove |
|---|---|---|
| Lab 6 | Secret `lab-api-key` you created | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 5 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 23 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### Navidrome-specific notes for Tasks 3–6

- **Upgrading Navidrome.** Set `application_version` to an exact release tag such as `0.54.5`
  (no `v` prefix; Lab 3); the image is rebuilt and the new revision opens the same database on
  the share, which Navidrome migrates on start. Archive `/data` first (Lab 13) — a schema
  migration cannot be undone by rolling the revision back.
- **Admin password.** The secret holds the password `admin` was created with on the first boot.
  Change it in Navidrome; the secret is not updated and is not used again while users exist.
- **Before you delete,** archive `/data` if you want to keep the database (Lab 13). Whether the
  data directory on the shared NFS server is removed with the deployment is decided by the
  foundation's teardown, not by this module; check the share afterwards with a one-off job that
  lists the NFS export rather than assuming either way.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. (e.g., "Navidrome Cloud Run: Deploy the Navidrome music server on Google Cloud Run.") |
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
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar. Navidrome does not use Cloud SQL — this should remain false. |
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
| `application_description` | see `variables.tf` | Yes | **Not read by this wrapper.** The service description comes from `description` (Lab 3). |
| `backup_file` | `"backup.sql"` | **No** | A bare **filename** the foundation would import; forwarded by `main.tf`. For this app an import restores an archive of the files backup job into a new site (Lab 7). |
| `container_build_config` | see `variables.tf` | Yes | Dockerfile path/content, context, `build_args`, target repo, `base_image` for the custom build. |
| `container_image` | `""` | Yes | Image URI for `prebuilt` (required then — plan-time check), or the mirroring source. |
| `container_image_source` | `"custom"` | Yes | **Not read by this wrapper.** The shared configuration fixes the image source to `custom`: Cloud Build builds the module's one-line Dockerfile `FROM deluan/navidrome`. |
| `container_resources` | see `variables.tf` | Yes | **Not read by this wrapper.** The container's limits come from `cpu_limit` and `memory_limit` (Lab 4). |
| `db_password_env_var_name` | `""` | Yes | Extra env var holding the password (same secret as `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Yes | Same as above for MySQL plugins. |
| `enable_postgres_extensions` | `false` | Yes | Validation only when deploying `App_CloudRun` directly — extensions are installed only when a wrapper module supplies them. |
| `enable_redis` | `false` | Yes | **Inert here.** `main.tf` passes `enable_redis = false` to the foundation whatever this is set to; Navidrome does not use Redis. |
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
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Navidrome as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size CPU/memory for library scans, see why the module keeps one instance, and choose between a warm instance and scale-to-zero |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL, see the plan refuse a public URL without the generated password, and put Google sign-in in front of Navidrome |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | See what the scheduled backup archives for an app without Cloud SQL, what a backup import does here, and where Navidrome's real data lives |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Watch the plan refuse custom SQL, and pin or discover the NFS server that holds Navidrome's data |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Navidrome with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | Mount a music library at `/music` from a bucket, and prove the database on the NFS share survives a new revision |
| Lab 12 — Database Backend | Confirm Navidrome uses its own SQLite database rather than Cloud SQL, and see the plan refuse password rotation |
| Lab 13 — Jobs & Scheduled Tasks | Add your own initialization jobs and a scheduled job that reports the size of Navidrome's data on the NFS share |
| Lab 14 — Observability & Health | Tune the `/ping` probes, create an uptime check and a custom alert policy |
| Lab 23 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
