---
title: "Tolgee on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Tolgee on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Tolgee on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Tolgee_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 30–45 minutes, most of it the image build and
Tolgee's first-boot schema migration; each feature lab 5–45 minutes; every lab end to end about
7–8 hours.

Tolgee is an open-source localization (i18n) platform: developers push translation keys from
their code, translators edit them in a web editor, and apps pull the translated strings through
Tolgee's REST API. It is a Spring Boot application that keeps all of its data — projects, keys,
translations, users — in **PostgreSQL**, and writes uploaded files (avatars, screenshots, import
files) to a data directory on disk.

The **Tolgee on Cloud Run** module builds a thin image `FROM tolgee/tolgee:<application_version>`
(default `latest`, meaning `v3.269.4`) with Cloud Build — the only addition is a start-up script — and runs it as
a Cloud Run v2 service on port **8080** (gen2, 2 vCPU / 4 GiB, CPU always allocated, one warm
instance and never more than one by default). On start the script builds Tolgee's JDBC connection from the database
variables the foundation injects. Tolgee's PostgreSQL driver cannot use the Cloud SQL Unix socket,
so it connects over the instance's **private IP** with `sslmode=require` (`enable_cloudsql_volume
= false`). Tolgee then applies its own schema migrations (Liquibase) on every boot; there is no
schema job. The database and its user are created by the foundation's `db-create` job on the
shared Services_GCP Cloud SQL **PostgreSQL 15** instance.

Uploaded files go to the shared **NFS** volume: the module mounts it at `nfs_mount_path`
(`/data`) and points Tolgee at the same path through `TOLGEE_FILE_STORAGE_FS_DATA_PATH`. The
Tolgee configuration also creates two secrets — a generated 24-character password for the initial
administrator, injected as `TOLGEE_AUTHENTICATION_INITIAL_PASSWORD`, and a 64-character JWT
signing secret, injected as `TOLGEE_AUTHENTICATION_JWT_SECRET` — and sets the administrator's
username through `TOLGEE_AUTHENTICATION_INITIAL_USERNAME`. Everything else — networking, jobs,
backups, security and monitoring — comes from the App_CloudRun foundation.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not Tolgee's
translation features. It is many labs in one: everyone deploys and verifies a baseline, then you
pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including the
  first sign-in and an uploaded file that survives a new revision. Everyone does this.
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
| Task 1 | 1 | Deploy Tolgee with defaults, sign in as the initial administrator, and find every resource it created | 30–45 min | Baseline (one always-on instance) | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Tolgee as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, pin `application_version` to an exact Tolgee tag and trace the build and revision it produces | 20 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, decide between an always-on and a cost-first configuration, and split traffic between revisions | 30–40 min | Depends on the choice | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL and put Google sign-in in front of Tolgee | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Pass Tolgee extra settings and a Secret Manager secret, and see credential-named values moved into Secret Manager automatically | 20 min | Negligible | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reschedule the database backup, take one on demand, and see how a restore works | 20 min | Low | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Stage ordered SQL scripts in a bucket and have the module run them against Tolgee's database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Tolgee with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Read back where uploads are stored, add a bucket and a GCS Fuse mount, and prove an upload survives a new revision | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Find Tolgee's database and credentials, learn which database fields do nothing here, and run a password rotation end to end | 30–40 min | Low | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add a chained pair of initialization jobs and a scheduled job that reports the size of the upload directory | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read Tolgee's probes, see which probe fields are live, and add an uptime check and a custom alert | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | See exactly which Redis variables the module injects — on an app that does not use them — and how `redis_auth` changes them | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Tolgee from the RAD platform, sign in as its initial administrator, and locate every
  resource it provisions.
- Explain how Tolgee reaches its database (private IP over TLS, not the Cloud SQL socket) and
  where its uploaded files live.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Recognise the settings this module shows but does not use.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, Cloud SQL PostgreSQL instance, the NFS server VM, Artifact
  Registry, and shared service accounts this module depends on). You do not need to deploy this
  yourself first — the platform automatically detects whether it already exists in the target
  project and provisions it before this module if not (see Task 1).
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

Task 1 adds `SERVICE`, `SERVICE_URL`, `ADMIN_SECRET`, `ADMIN_USER` and `DB_SECRET`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Tolgee (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it. It then creates the
   two Tolgee secrets, runs the foundation's `db-create` job (the PostgreSQL role and database),
   builds the thin Tolgee image with Cloud Build, and starts the service with the NFS share
   mounted at `/data`. On its first boot Tolgee creates its whole schema, which is why the startup
   probe allows about eight minutes. Expect **15–30 minutes** in a project that already has
   Services_GCP.

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~tolgee" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~tolgee-admin-password" --format="value(name.basename())" --limit=1)
   ADMIN_USER=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format=json | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print([x.get('value') for x in e if x['name']=='TOLGEE_AUTHENTICATION_INITIAL_USERNAME'][0])")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" --format="value(name)" --filter="name~$SERVICE$" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "Admin user: $ADMIN_USER"
   ```

   The two Tolgee secrets are named after the tenant and the application
   (`secret-<tenant><hash>-tolgee-admin-password` and `…-tolgee-jwt-secret`), not after the
   service, which is why the filter matches on `tolgee-admin-password`.

The baseline with defaults: 2 vCPU / 4 GiB, **CPU always allocated** and `min_instance_count = 1`
— one instance runs and is billed around the clock — and at most one instance (`max_instance_count = 1`); gen2; public
ingress; PostgreSQL 15 over the private IP with TLS; the NFS share at `/data`; no Redis; no
initialization job of the module's own (only the foundation's `db-create`); three buckets,
`gcs-$SERVICE-data` (the default `storage_buckets` entry), `gcs-$SERVICE-storage` (added by the
Tolgee configuration) and `gcs-$SERVICE-backups` (the foundation's), none of them mounted.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |

## Task 2 — Access & verify the baseline [Manual]

1. Check that Tolgee is up. Spring Boot's health endpoint answers without signing in:

   ```bash
   curl -s "$SERVICE_URL/actuator/health"; echo
   ```

   Expect `{"status":"UP"}` (possibly with more detail). The probes call the same path. *The
   August 2026 Cloud Run test recorded the default
   configuration as PASS.*

2. Check the start-up wiring — how Tolgee was told to reach the database and where it stores
   files:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; c=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]; \
   print([(m['name'], m['mountPath']) for m in c.get('volumeMounts', [])]); \
   print({e['name']: e.get('value', '<secret>') for e in c['env'] if e['name'].startswith(('DB_','TOLGEE_','SERVER_'))})"
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
     | grep "cloud-entrypoint"
   ```

   Expected: one NFS volume at `/data`; `TOLGEE_FILE_STORAGE_FS_DATA_PATH = /data`;
   `SERVER_PORT = 8080`; `DB_HOST` and `DB_IP` both the Cloud SQL private IP (no socket is
   mounted); `DB_PASSWORD`, `TOLGEE_AUTHENTICATION_INITIAL_PASSWORD` and
   `TOLGEE_AUTHENTICATION_JWT_SECRET` as `<secret>`. The start-up log shows
   `SPRING_DATASOURCE_URL: private-IP TCP (sslmode=require)`.

3. Sign in. The initial administrator's username is the value you saved in `ADMIN_USER`; the
   module sets a fixed email address there, written in this guide as `<your-admin-email>`. The
   password is in Secret Manager:

   ```bash
   echo "$ADMIN_USER"
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Open `$SERVICE_URL` in a browser and sign in with those two values. Tolgee creates this account
   **only on its first boot**, when no user exists yet; after that the account lives in the
   database, so a new version of the secret does not change the password. Change it in Tolgee
   (your user's settings) if others can read the secret. *The GKE variant's campaign of 2026-07-27
   signed in this way and reached the Projects dashboard; not repeated on Cloud Run.*

   The username field is not on the deployment form. To use your own address, set
   `TOLGEE_AUTHENTICATION_INITIAL_USERNAME = "<your-admin-email>"` in `environment_variables`
   (Lab 6) **before the first deploy** — afterwards the account already exists. *Code only.*

4. Prove uploads persist — the check the 2026-09-08 record made. In Tolgee, open your
   organization's settings and upload a small image as its avatar, and check it displays. Then
   force a new revision and reload:

   ```bash
   gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --update-env-vars=LAB_RESTART="$(date +%s)"
   ```

   The avatar still displays, because it was written to `/data` on the NFS share rather than to
   the container. Before the 2026-09-08 fix, this exact sequence turned the avatar into a 500
   after the restart while the database still pointed at it. (The next **Update** removes
   `LAB_RESTART`; that is harmless.) *Measured on this module in the 2026-09-08 record: upload 200
   → new revision → fetch 200.*

What the baseline provisioned, in one view:

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # db-create, db-export, …
gcloud secrets list --project="$PROJECT" --filter="name~tolgee OR name~$SERVICE" --format="value(name.basename())"                 # admin, JWT, DB password
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"                                  # data, storage, backups
gcloud sql databases list --instance="$(gcloud sql instances list --project="$PROJECT" --format='value(name)' --filter="databaseVersion~POSTGRES" | head -1)" \
  --project="$PROJECT" --format="value(name)" | grep "${SERVICE//-/_}"                                                           # Tolgee's database
```

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Tolgee as its own least-privilege service account inside a shared project.

**You will:** add support users and labels · switch the runtime identity to a dedicated service
account · read how the optional IAM-deny fence works and why it needs organisation-level access.
**Time:** 20–25 min · **Cost:** none · **Prerequisites / external setup:** the fence needs
`roles/iam.denyAdmin` and `roles/resourcemanager.tagAdmin`, and `iam.denyAdmin` can only be
granted at **organisation** (or folder) scope — a project Owner alone cannot enable it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users granted IAM access and monitoring alerts. (e.g., ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources created by this module. (e.g., &#123; env = "prod", team = "support" }) |
| `dedicated_service_account_id` | `""` | **No** | Run this application as its OWN service account (this account ID, 6-30 characters: lowercase letters, digits and hyphens) instead of the tenant-shared cloudrun-sa-&lt;tenant>. The dedicated account gets only the network, Cloud SQL client and logging roles project-wide, plus access to this application's own secrets, buckets and jobs, so it cannot read other applications' secrets and they cannot read its. Use it for any application that runs instructions influenced by untrusted input, such as an AI agent. Empty keeps the shared account. Switching a running deployment can break an app that relied on the shared account's project-wide grants. |
| `fence_enabled` | `false` | **No** | Fences this application off inside a shared project: its secrets, buckets, service and jobs are tagged, and an IAM deny policy lets only its own service account and fence_administrators reach them, so the tenant-shared account loses its project-wide access to them. Requires dedicated_service_account_id. The deployer needs roles/resourcemanager.tagAdmin and roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Email addresses of people who may still reach this application's fenced resources when fence_enabled is on: whoever deploys it, and break-glass administrators. (e.g., ['admin@example.com']) |

#### Step 1 — Configure

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "i18n" } # lowercase keys/values
dedicated_service_account_id = "tolgee-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: tolgee-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~tolgee-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Tolgee still works under the new identity (secrets, database and NFS reachable)
curl -s "$SERVICE_URL/actuator/health"; echo     # {"status":"UP"}
```

Then sign in again: the new identity can read the admin and JWT secrets and the database
password, or the revision would not have started.

*Dedicated service account verified on `Odoo_CloudRun`; the fence was not exercised there (it needs organisation roles); not re-run on Tolgee.*

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- Read the admin secret's IAM policy to see the per-secret grant:
  `gcloud secrets get-iam-policy "$ADMIN_SECRET" --project="$PROJECT"`.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves Tolgee back to the shared account.
- The dedicated account and its project roles **are deleted on destroy** (it is app-scoped); the
  tenant-shared account is not.
- `support_users` are real IAM grants on the project, not just email recipients. They grant
  nothing inside Tolgee, which has its own users.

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

> **Objective:** change how the application is named and versioned, and trace a version change
> through to a new build and revision.

**You will:** set a display name and description · pin `application_version` to an exact Tolgee
tag and watch a new build and revision roll out · confirm which name must never change.
**Time:** 20 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"tolgee"` | **No** | Internal identifier for the application. Used as a base name for Cloud Run service and Secret Manager secrets. (e.g., 'tolgee') |
| `display_name` | `"Tolgee"` | Yes | Human-readable name for the application. Shown in the platform UI. (e.g., 'Tolgee') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Tolgee localization platform on Cloud Run') |
| `application_version` | `"latest"` | Yes | Tolgee release to run, as an exact tag of its image. 'latest' means the tested release 'v3.269.4', so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. |

#### Step 1 — Configure

```hcl
display_name        = "Tolgee (lab)"                    # free text
description         = "Tolgee localization - lab"       # becomes the Cloud Run service description
application_version = "<an exact tolgee/tolgee tag from Docker Hub>"   # default "latest"
```

**What the Tolgee fields in this group do:**

- `display_name` is the name shown in the platform and on the monitoring dashboard.
- `description` is passed to the Tolgee configuration, and the foundation uses it as the Cloud
  Run service description.
- `application_version` is the tag of the upstream `tolgee/tolgee` image that the module's thin
  Dockerfile builds **from** (`FROM tolgee/tolgee:<tag>`, passed as the build argument
  `TOLGEE_VERSION`). A new value triggers a Cloud Build build and a new revision. Copy the exact
  tag from Docker Hub (the tested release is `v3.269.4`).
- `application_name` (`tolgee`) is the base of every resource name — see *Watch out for*.

#### Step 2 — Apply

**Update** with advanced mode. A version change runs Cloud Build (a few minutes) and creates a
new revision; on start, Tolgee applies any new schema migrations to its database. The description
updates the service in place.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(description,spec.template.spec.containers[0].image)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=300 | grep -i liquibase | tail -5
```

Then sign in: your projects and the avatar from Task 2 are still there. *Version change, build
and new revision verified on `App_CloudRun`;
not re-run on Tolgee.*

#### Explore further

- With the default `latest` the image is tagged with the tested release, `v3.269.4`, and a
  rebuild does not move Tolgee forward. The image digest of the revision confirms it:
  `gcloud run revisions describe <revision> --project="$PROJECT" --region="$REGION" --format="value(status.imageDigest)"`.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the form does not warn. Both are embedded in every resource name; a change creates a brand-new service, database, buckets and secrets and orphans or destroys the old ones.
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check rejects names that are too long.
- **A schema moved forward cannot be moved back.** Going back to an older Tolgee tag after an
  upgrade is not supported by Liquibase migrations; take a backup first (Lab 7).
- A tag that does not exist fails the build; the service keeps its previous revision.

#### Revert

```hcl
display_name = "Tolgee"
description  = "Tolgee - Open-source localization (i18n) platform"
# keep application_version at the tag you upgraded to
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Tolgee's container, understand why it runs always-on by default, and
> decide when a cost-first configuration is safe.

**You will:** resize CPU/memory · read why CPU is always allocated and one instance is warm ·
switch to a cost-first configuration and back · split traffic between revisions · read the
image-source and port settings.
**Time:** 30–40 min · **Cost:** the default already bills one 2 vCPU / 4 GiB instance around the
clock; the cost-first configuration removes that · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision infrastructure only. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Use 'prebuilt' to deploy an existing image directly, or 'custom' to build a modified image from source using Cloud Build. |
| `container_image` | `""` | Yes | Full URI of the container image to deploy. Leave blank to use the default Tolgee image. |
| `cpu_limit` | `"2000m"` | Yes | CPU limit allocated to each container instance. (e.g., '2000m') |
| `memory_limit` | `"4Gi"` | Yes | Memory limit allocated to each container instance. Tolgee requires at least 2Gi for reliable operation. (e.g., '4Gi') |
| `cpu_always_allocated` | `true` | Yes | When true, CPU is allocated at all times (cpu_idle=false, instance-based billing). Defaulted TRUE for Tolgee: batch operations (bulk machine-translation, imports, deletions) run asynchronously in in-process background threads after the triggering request returns, and request-based billing would throttle them to ~0 CPU. Flip to false (+ min_instance_count=0) for a purely interactive, cost-first deployment that does not run large batch jobs. |
| `container_resources` | `null` | Yes | CPU and memory resource limits allocated to each container instance. cpu_limit is specified in millicores (e.g., '2000m'). memory_limit is specified in Mi or Gi (e.g., '4Gi'). When set, overrides cpu_limit and memory_limit. |
| `min_instance_count` | `1` | Yes | Minimum number of Cloud Run container instances to keep running. Tolgee defaults to 1 so asynchronous batch operations (bulk machine-translation, imports) keep processing between requests; scale-to-zero (0) is safe for a purely interactive deployment. |
| `max_instance_count` | `1` | Yes | Maximum number of Cloud Run container instances allowed to run concurrently. Acts as a cost ceiling. Must be >= min_instance_count. Default 1: without a shared Redis each container keeps its own batch-job state, so with more than one a batch job can stall or run twice. Raise it only if you accept that. (e.g., 1) |
| `container_port` | `8080` | Yes | TCP port that Tolgee (Spring Boot) listens on inside the container. Defaults to 8080. |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended). |
| `timeout_seconds` | `300` | Yes | Maximum request duration in seconds before Cloud Run returns a 504. (e.g., 300) |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar for secure PostgreSQL Unix socket connections. Defaulted FALSE for Tolgee: the bundled PostgreSQL JDBC driver cannot use a Unix socket, so on Cloud Run the entrypoint connects over the Cloud SQL private IP (TCP, sslmode=require). Keeping this false avoids the socket path. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Cloud Run service resource. |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Always true for Tolgee (Docker Hub image). |
| `traffic_split` | `[]` | Yes | Traffic allocation across Cloud Run revisions for canary deployments. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. (e.g., 'http1' or 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path for the Cloud SQL Auth Proxy Unix socket. (e.g., '/cloudsql') |

**Why the defaults are what they are.** Tolgee runs its batch operations (bulk machine
translation, imports, deletions) in background threads **after** the request that started them
has returned. With request-based CPU (`cpu_always_allocated = false`) Cloud Run throttles CPU to
almost nothing between requests, and with `min_instance_count = 0` the instance can be removed
altogether, so such operations slow to a crawl or stop. The module therefore defaults to CPU
always allocated and one warm instance. For a purely interactive deployment that never runs
large batch jobs, `cpu_always_allocated = false` with `min_instance_count = 0` is the cost-first
choice. *Neither the throttling nor the cost-first configuration has been measured on Tolgee.*

**More than one instance.** `max_instance_count` defaults to 1, so Cloud Run runs one instance.
Uploaded files are on the shared NFS volume and all data is in PostgreSQL, so instances would
share that state. But this module runs Tolgee without a shared Redis, so each instance keeps its
own batch-job state. With more than one instance a batch job can stall or run twice. You can
raise `max_instance_count` if you accept that; it was not tested.

**The image and port fields.**

- `container_image_source = "custom"` builds the module's thin Dockerfile (Cloud Build). Do not
  set `"prebuilt"`: the stock `tolgee/tolgee` image lacks the start-up script, so Tolgee would
  not be given its database connection. *Untested.*
- `container_image` is left empty; the build uses `tolgee/tolgee:<application_version>` as its base.
- `container_port = 8080` matches `SERVER_PORT = 8080`, which the Tolgee configuration sets. Change
  both together or not at all. Never set `PORT` — Cloud Run reserves it.
- `container_resources`, when set, overrides `cpu_limit`/`memory_limit`. Tolgee needs at least
  2 GiB of memory.
- `enable_cloudsql_volume` stays `false`: Tolgee's JDBC driver cannot use the socket. Setting it
  `true` mounts the socket, and the start-up script falls back to the private IP anyway.
  `cloudsql_volume_mount_path` therefore has nothing to act on.
- `container_protocol = "http1"`; Tolgee serves HTTP/1.1.

#### Step 1 — Configure

```hcl
cpu_limit            = "2000m"
memory_limit         = "4Gi"
cpu_always_allocated = false       # cost-first: CPU only while a request is served
min_instance_count   = 0           # scale to zero after ~15 idle minutes
max_instance_count   = 1           # the default: one instance
timeout_seconds      = 600         # large imports
service_labels       = { tier = "i18n" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Expected: `minScale` absent or `'0'`, `maxScale: '1'`, `cpu-throttling: 'true'`
(request-based), `timeoutSeconds: 600`, plus your label and annotation. Wait 20 minutes without
traffic and time a request: the first one pays a cold start, which for a Spring Boot app is long.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/actuator/health"
```

*Verified on `App_CloudRun`; not re-run on Tolgee.*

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
  REVISION entry without `revision`, fail the plan. Both revisions run against the **same**
  database, so do not split traffic across a version change whose migrations the older revision
  cannot read.
- Try `min_instance_count = 3` with `max_instance_count = 2` to see the plan-time validation.

#### Watch out for

- `memory_limit` below 2 GiB is not recommended for Tolgee.
- `execution_environment = "gen1"` is refused at plan time while NFS is on; keep `gen2`.
- `min_instance_count = 0` removes the uptime check (Lab 14) — a check against a scale-to-zero
  service is not created.
- Under request-based CPU, start a large import or machine-translation job only with the browser
  tab open, and check it finished.

#### Revert

```hcl
cpu_always_allocated = true
min_instance_count   = 1
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Reverting creates one more revision and restores the always-on default.

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Tolgee's `run.app` URL and require a Google
> sign-in before anyone reaches Tolgee's login page.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the
Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Controls which traffic sources can reach the Cloud Run service. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Controls which outbound traffic is routed through the VPC. |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy to require Google identity authentication. |
| `iap_authorized_users` | `[]` | Yes | Users granted access through IAP. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. (e.g., ['group:support@example.com']) |

#### Step 1 — Configure

Start with ingress (no external setup):

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Step 2 — Apply

In-place update, about 2 minutes. No database or storage changes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/actuator/health" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/actuator/health` answers `UP`. *Verified
on `App_CloudRun`; not re-run on Tolgee.*

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/actuator/health"`
  now returns **403**, while a browser signed in as an authorised user reaches Tolgee's login.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Tolgee reachable by
  nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Tolgee's outbound calls (machine-translation
  providers, email) through Cloud NAT. Check the service still answers `UP`.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; Tolgee's own response =
  wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP also covers Tolgee's REST API. The SDKs and CLI that apps use to pull translations with a
  Tolgee API key cannot pass IAP, so IAP fits only a deployment used through the browser.
- IAP adds a Google sign-in in front of Tolgee; Tolgee still asks for its own login behind it.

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

> **Objective:** pass configuration and credentials to Tolgee safely, and see the module keep
> credential-looking values out of plain text.

**You will:** add plain env vars · reference an existing Secret Manager secret · watch a
credential-named variable get converted to a secret automatically.
**Time:** 20 min · **Cost:** negligible (one or two secrets) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision. Use for non-sensitive Tolgee configuration. (e.g., &#123; TOLGEE_FRONT_END_URL = "https://tolgee.example.com" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of env var name to secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values written directly into Secret Manager during deployment. Use when the secret value is known at plan time and must be injected without referencing an existing secret. All values are treated as sensitive. (e.g., &#123; MY_API_KEY = "secret-value" }) |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created before proceeding. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets in Secret Manager. (e.g., '2592000s' for 30 days) |

Tolgee is configured through Spring-style environment variables (`TOLGEE_…`, `SPRING_…`), so
this group is where you set its options — for example the outgoing mail server
(`TOLGEE_SMTP_HOST` and related) or a machine-translation provider key. Your values are merged
**after** the module's own, so they win: do not override `TOLGEE_FILE_STORAGE_FS_DATA_PATH`,
`SERVER_PORT`, `TOLGEE_POSTGRES_AUTOSTART_ENABLED` or the `SPRING_DATASOURCE_*` values unless you
mean to.

#### Step 1 — Configure

Create the secret you will reference (pinned to your region, which RAD-managed projects require):

```bash
printf 'lab-secret-value' | gcloud secrets create tolgee-lab-marker --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  TZ                = "UTC"
  TOLGEE_LAB_MARKER = "group-6"
  SMTP_PASSWORD     = "not-a-real-password"   # credential-named: will be moved to Secret Manager
}
secret_environment_variables            = { TOLGEE_LAB_SECRET = "tolgee-lab-marker" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

#### Step 2 — Apply

Expect one new secret (for `SMTP_PASSWORD`), IAM grants on the secrets, and a new revision.
About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (TZ|TOLGEE_LAB_MARKER|TOLGEE_LAB_SECRET|SMTP_PASSWORD)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-smtp-password"
```

Expected: `TZ` and `TOLGEE_LAB_MARKER` have plain `value:` lines; `TOLGEE_LAB_SECRET` and
`SMTP_PASSWORD` have `secretKeyRef` blocks (no plaintext); a secret named
`secret-$SERVICE-env-smtp-password-...` exists. *Verified on `Odoo_CloudRun`; not re-run on Tolgee.*

#### Explore further

- Set `protect_sensitive_environment_variables = false` and re-apply: `SMTP_PASSWORD` now shows
  as plain text to anyone with read access to the service — the reason the default is `true`.
- Reference a secret that does not exist: the plan prints a warning naming it (it does not fail),
  and the revision then fails to start because the secret cannot be resolved.

#### Watch out for

- Secrets are read when an instance starts. Adding a new version of a referenced secret reaches
  Tolgee only on the next revision or instance restart.
- In a RAD-managed project, secrets must be pinned to the deployment region; a secret with
  automatic (global) replication is refused by the location policy.
- `explicit_secret_values` writes raw values into Secret Manager at deploy time; they also sit in
  the deployment's Terraform state.
- `secret_rotation_period` only schedules a notification; nothing is rotated. The admin password
  and JWT secret are never rotated by the module; rotating the JWT secret by hand would sign every
  user out.

#### Revert

```hcl
environment_variables                   = {}
secret_environment_variables            = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

Then delete the secret you created: `gcloud secrets delete tolgee-lab-marker --project="$PROJECT" --quiet`.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** schedule database backups, take one on demand, and know how to restore one.

**You will:** change the backup schedule and retention · run an on-demand backup and find the file · see how a restore works.
**Time:** 20 min · **Cost:** low (bucket storage) · **Prerequisites / external setup:** none. A restore (Step 4) needs a second deployment.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated database backup. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Runs the job `$SERVICE-backup-import` during the apply, restoring `backup_file` into an **empty** database. It refuses a database that already has tables. |
| `backup_source` | `"gcs"` | **No** | Source for backup import: 'gcs' or 'gdrive'. |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to import. For GCS source, provide the filename within the backups bucket (e.g., 'backup.sql'). For Google Drive source, provide the file ID. Only used when enable_backup_import is true. |
| `backup_format` | `"sql"` | Yes | Format of the backup file. (e.g., 'sql', 'gz') |

The foundation exports Tolgee's PostgreSQL database and the files on the NFS share to
`gs://gcs-$SERVICE-backups/backups/` on `backup_schedule`. Tolgee ships **no sample dump** (there is no
`backup.sql` in its scripts), so a restore needs a backup file you put in the backups bucket yourself.

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Step 2 — Apply

**Update**. Updates the scheduler and the backup job's retention setting (~2 min). No new revision.

#### Step 3 — Verify

```bash
# Schedule and retention
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --format="table(name,schedule)" | grep "$SERVICE"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"
```

Expect your schedule on the backup trigger, a single lifecycle rule that only clears
`unfinished-backups/` after 2 days (the 21 days are applied by the backup job: from its next run it
removes archives in `backups/` older than that and keeps the newest three), and a new dump file in
the bucket. *Schedule and retention verified on `Odoo_CloudRun`; export verified on `App_CloudRun`; not re-run on Tolgee.*

#### Step 4 — A restore, if you need one

A backup made by this module holds the database (projects, keys, translations, users) **and** the uploaded files on the shared disk (avatars, screenshots). A backup can only be restored into an **empty** database; on a site that already has data the import stops and changes nothing. So restore into a new deployment, and keep the old one until you have checked the result.

1. Find the newest backup file: `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Create a second deployment with **another `application_name`**, the `application_version` of the old
   site and `deploy_application = false`. This makes the empty database and the backups bucket, but does
   not start Tolgee. With a newer release Liquibase brings the older schema forward at the start; a backup of a newer version does not fit an older one.
3. Copy the file from bucket to bucket. `<NEW_SERVICE>` is the service name of the new
   deployment:
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Update the new deployment. The job `<NEW_SERVICE>-backup-import` restores the backup before Tolgee starts:

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Sign in with an account of the **old** site, and open a project and a screenshot. The old site's
   passwords apply, the administrator's too; the password in the new site's secret does not.
6. Set `enable_backup_import = false` and update once more. The restored data stays.

*These steps are read from the code; the restore was not run on Tolgee.*

#### Explore further

- Download the export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) and list what is inside (`tar tzf <file>`): `database.sql`, and the uploaded files under `nfs_files/`.

#### Watch out for

- An import never replaces the data of a running site: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Set `enable_backup_import = false` and update again.
- `backup_file` is a filename, not a URI. A wrong name fails the import job, and the apply with it.
- A dump from a newer Tolgee version restored under an older image will not match its schema.

#### Revert

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 8 — CI/CD & GitHub Integration (Group 8)

> **Objective:** switch Binary Authorization on for the service, see what it does and does not do, and understand (or run) the GitHub-driven build and Cloud Deploy promotion pipeline.

**You will:** enable Binary Authorization and read the setting back from the service · see a plan-time guard on the Cloud Deploy toggles · *(external)* connect a GitHub repository and build on push · *(external)* promote a release through dev → staging → prod.
**Time:** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Cost:** none (Cloud Deploy stages add services) · **Prerequisites / external setup:** **[External setup required]** for CI/CD only — a GitHub repository you control and either a Personal Access Token (scopes `repo`, `admin:repo_hook`) or a Cloud Build GitHub App installation ID. Binary Authorization needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger for automatic deployment from GitHub. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository. (e.g., 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Yes | GitHub Personal Access Token for Cloud Build authentication. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced configuration for the Cloud Build trigger. |
| `enable_cloud_deploy` | `false` | **No** | Switches CI/CD from direct Cloud Build deployments to a Cloud Deploy pipeline. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of promotion stages for the Cloud Deploy pipeline. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image and lets Cloud Run check images against the project's Binary Authorization policy. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the policy requires attestations. The policy belongs to the whole project and is set in Services_GCP (binauthz_evaluation_mode). |

#### Step 1 — Configure

Binary Authorization (no external setup):

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` is declared on this module (group 0) but **not forwarded** by
`Tolgee_CloudRun/main.tf`, so the foundation's default (`ALWAYS_ALLOW`) applies whatever you set;
Binary Authorization is recorded on the service but nothing is blocked.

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
# Binary Authorization is set on the service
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

Expect a trigger whose name contains your tenant and application name. *Binary Authorization verified on `App_CloudRun`; the GitHub pipeline is external setup and is not part of that record.*

The trigger builds the Dockerfile in **your** repository. To keep Tolgee working, that Dockerfile
must reproduce the module's thin wrapper — `FROM tolgee/tolgee:<tag>` plus the start-up script
that builds the database connection — or Tolgee will start without a database.

#### Explore further

- **Guard rails.** Submit `cicd_enable_cloud_deploy = true` alone, then `enable_cloud_deploy = true` without `enable_cicd_trigger`: both fail at plan with an explicit message.
- **Cloud Deploy** *(external)*: with the trigger working, set `enable_cloud_deploy = true` and `cicd_enable_cloud_deploy = true`. Inspect `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` and the stage services `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. Promotion into `prod` waits for approval (`require_approval = true`).

#### Watch out for

- Cloud Deploy is a **second code path**: each stage has its own service, database and jobs. Whether each stage gets its own NFS directory on Tolgee has not been tested; check the stage services' volumes before relying on uploads in a stage.
- The GitHub token is needed only for the first connection; it is then kept in Secret Manager.

#### Revert

Set `enable_binary_authorization = false` (and `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` if you set them). The service drops its policy reference; the trigger and pipeline are removed. The attestor and the signing key belong to the whole project and are not removed.

---

### Lab 9 — Custom Initialisation & SQL (Group 9)

> **Objective:** run your own ordered SQL scripts against Tolgee's database as part of a deployment.

**You will:** stage two interdependent scripts in a bucket · run them through the module's job · prove they ran in lexicographic order with the app user's privileges.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket holding your `.sql` files — this lab uses the module's own `gcs-$SERVICE-storage` bucket, which every deployment has.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket after provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing custom SQL scripts. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket for SQL scripts. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as the root database user. |

#### Step 1 — Configure

Stage two scripts where the second depends on the first, so the wrong order would fail loudly.
Use a table name of your own — never touch Tolgee's tables, whose schema Tolgee's migrations own:

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-storage/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-storage"   # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sqlscripts"
custom_sql_scripts_use_root = false                     # prove the app user has enough privilege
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

Expect `Found 2 SQL script(s)`, then `01-create.sql` → `CREATE TABLE` before `02-insert.sql` → `INSERT 0 1`, and no `relation does not exist`. *Ordering verified on `App_CloudRun` and the job on `Odoo_CloudRun`; not re-run on Tolgee.*

#### Explore further

- Add `03-ext.sql` with `CREATE EXTENSION IF NOT EXISTS pg_trgm;` and re-run with `use_root = false`, then `true`, to see which statements need the root user.
- Set `enable_custom_sql_scripts = true` with an empty path and read the plan-time error (an empty prefix would silently run nothing).

#### Watch out for

- Every `.sql` under the prefix runs, on every apply where the job executes — write idempotent scripts (`IF NOT EXISTS`).
- `use_root = true` runs arbitrary SQL with instance-wide privileges on a **shared** instance.
- Do not seed or alter Tolgee's own tables this way; use Tolgee's UI, API or import instead.

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket/path; apply. Delete the staged files: `gcloud storage rm "gs://gcs-$SERVICE-storage/sqlscripts/**"`. The `lab_order` table stays in the database; drop it with a later script if you like.

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Tolgee behind a global HTTPS load balancer with a web application firewall,
> optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Tolgee on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
on CDN.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables Cloud Armor WAF fronted by a Global HTTPS Load Balancer. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted for administrative access. |
| `application_domains` | `[]` | Yes | Custom domain names for the Cloud Armor Load Balancer. |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer. |
| `max_images_to_retain` | `7` | Yes | Maximum number of container images to keep in Artifact Registry. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | Automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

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

# Tolgee through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/actuator/health"              # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/actuator/health"              # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**. *Verified on `Odoo_CloudRun`; not re-run on Tolgee.*

#### Explore further

- **Custom domain:** create an `A` record for `tolgee.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["tolgee.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- Point your browser, SDKs and CLI at the load-balancer hostname once Cloud Armor is on; the
  `run.app` URL is closed.
- The OWASP rules inspect request bodies. Translation text is free-form, so a translation that
  looks like script or SQL can trip a rule and be refused with 403; read the load balancer's
  request log for the rule that fired. *Not tested on Tolgee.*
- The module sets no CDN cache policy of its own, so Cloud CDN's defaults decide what is cached.
  Check the response headers before relying on CDN for an authenticated app.
- The uptime check (Lab 14) moves to the load-balancer hostname when Cloud Armor is on.
- `image_retention_days`, `max_images_to_retain` and `delete_untagged_images` cannot prune the
  shared Artifact Registry that Services_GCP owns (see the table).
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

> **Objective:** read back where Tolgee stores uploaded files, add a bucket and a GCS Fuse
> mount, and prove an upload survives a new revision.

**You will:** read the NFS mount and Tolgee's data path from the revision · add a bucket and a
read-only mount · do a write → new revision → read-back.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised in the group test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | see `variables.tf` | **No** | List of GCS buckets to provision for the application. |
| `enable_nfs` | `true` | **No** | Provisions a shared network folder (NFS) for Tolgee attachment storage. |
| `nfs_mount_path` | `"/data"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Tolgee is pointed at this same path via TOLGEE_FILE_STORAGE_FS_DATA_PATH, so uploaded avatars and screenshots land on the shared volume rather than the container's ephemeral layer. Defaults to /data, the volume the upstream tolgee/tolgee image is built around. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes using GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and enables CMEK encryption on storage buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption on the Artifact Registry repository. |

**How Tolgee uses this group.** Uploaded files go to the NFS share: `enable_nfs = true` mounts the
Services_GCP NFS server at `nfs_mount_path` (`/data`), and the Tolgee configuration sets
`TOLGEE_FILE_STORAGE_FS_DATA_PATH` from the **same** variable, so the two cannot drift apart. If
you change `nfs_mount_path`, both move together. Each deployment gets its own directory on the
share (`/share/<service>`), so tenant-mates cannot see each other's files. The buckets are a separate matter: the default
`data` bucket and the Tolgee configuration's `storage` bucket are created but **not mounted** —
Tolgee writes nothing to them unless you mount one or configure Tolgee's own S3-compatible
storage.

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "lab-files", versioning_enabled = true },   # a new bucket
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "lab-files"
  { name = "lab-files", bucket_name = "", mount_path = "/mnt/lab-files", readonly = true },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-lab-files` and a new revision with the extra volume. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|readOnly|server:|path:"
# expect the NFS volume at /data and gcs-<SERVICE>-lab-files at /mnt/lab-files
```

**Write → new revision → read-back.** Upload a new organization avatar (Task 2, step 4). The
update you just applied made a new revision; reload and the avatar still displays.

*GCS Fuse mounts verified on `Odoo_CloudRun`;
an upload surviving a new revision on Tolgee was measured in the 2026-09-08 record.*

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.
- Lab 13 adds a scheduled job that lists `/data` on the share, which is how you see the files
  without a shell in the container.

#### Watch out for

- **Do not turn `enable_nfs` off.** Tolgee would keep writing to `/data`, which would then be the
  container's own disk: uploads would work until the next restart and then return 500, while
  their database rows survived — the failure the 2026-09-08 record measured before the fix.
- `nfs_mount_path` only chooses where the same share appears inside the container, and Tolgee's
  data path follows it, so moving it should keep existing files visible. *Untested; there is no
  reason to change it.*
- Removing an entry from `storage_buckets` (including the default `data`) deletes that bucket and
  its contents (`force_destroy` defaults to true). The `storage` bucket is added by the module and
  is not affected.
- Do not mount a GCS volume at `/data`; it would collide with the NFS mount.

#### Revert

```hcl
storage_buckets = [{ name_suffix = "data" }]   # DELETES gs://gcs-<SERVICE>-lab-files and its objects
gcs_volumes     = []
```

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** find Tolgee's database and credentials, learn which fields in this group do
> nothing on this module, and rotate the database password end to end.

**You will:** read the database name, user and password · see why `db_name`, `db_user` and
`database_type` do not change anything · enable automatic password rotation and run it.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) ·
**Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine. Tolgee requires PostgreSQL. (e.g., 'POSTGRES_15') |
| `db_name` | `"tolgee"` | Yes | Name of the PostgreSQL database for Tolgee. (e.g., 'tolgee') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"tolgee"` | Yes | Username of the PostgreSQL database user for Tolgee. (e.g., 'tolgee') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database user password. Valid range: 16-64. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after password rotation before restarting the Cloud Run service. (e.g., 90) |

**Which fields are live.**

- **`db_name` and `db_user` are INERT.** Their descriptions name the database `tolgee`, but the
  foundation names the database and its user after the service (`$SERVICE` with `-` replaced by
  `_`) and injects those as `DB_NAME` and `DB_USER`. Changing either field changes nothing.
- **`database_type` is INERT** for the engine: the Tolgee configuration fixes PostgreSQL 15. The
  field is read only by plan-time checks — the module refuses MySQL values — so leave it at
  `POSTGRES_15`.
- `database_password_length`, `enable_auto_password_rotation` and `rotation_propagation_delay_sec`
  are live.

#### Step 1 — Configure

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Step 2 — Apply

**Update**. About 15–20 new resources: the rotator job and its service account, a scale-to-zero
dispatcher service (`$SERVICE-rot-dispatch`), an Eventarc trigger and Pub/Sub wiring. About 5
minutes.

#### Step 3 — Verify

```bash
# The database identity Tolgee uses
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "name: DB_(NAME|USER|HOST|IP|PORT)"

# Rotate now instead of waiting for the schedule
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s "$SERVICE_URL/actuator/health"; echo
```

Expected: `DB_NAME` and `DB_USER` are the service name with underscores, not `tolgee`; `DB_PORT =
5432`; after rotation a new `ENABLED` version with the previous one `DISABLED`; and after the
propagation delay the service restarts and `/actuator/health` is `UP` again (its database check
uses the new password). Sign in once more to be sure. *Real rotation followed by a fresh revision
with zero authentication failures verified on `Odoo_CloudRun`; not re-run on Tolgee.*

#### Explore further

- To see the data, open **Cloud SQL → your instance → Cloud SQL Studio**, sign in to database
  `${SERVICE//-/_}` as the user of the same name with
  `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`, and list
  Tolgee's tables (`\dt` is not available there; query `information_schema.tables`).

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** It writes a new password to Secret Manager and destroys the old version while the database still holds the old password. Recover by re-running the idempotent database job: `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Use `enable_auto_password_rotation` to change passwords.
- Tolgee reads the password once, at start-up; a running instance keeps its open connections
  until the service restarts, which the rotation flow does after `rotation_propagation_delay_sec`.
- When diagnosing a login failure, a `pg_hba.conf … no encryption` line under `password authentication failed` is a client's non-SSL retry, not a TLS fault — fix the credential.

#### Revert

```hcl
enable_auto_password_rotation  = false
rotation_propagation_delay_sec = 90
```

The rotation job, dispatcher, trigger and rotator account are removed; the database keeps the
most recent password, which matches the latest secret version.

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring jobs around Tolgee.

**You will:** add a chained pair of initialization jobs · add a nightly job that reports the size
of the upload directory on the NFS share · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed during deployment to initialise Tolgee. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks for Tolgee maintenance. |

Tolgee has **no default initialization job** of its own — the database is created by the
foundation's `db-create` job, and Tolgee creates its schema itself — so `initialization_jobs` is
entirely yours. (The module's scripts folder still contains a `db-init.sh` that no job uses.)
Fields you leave out of a job get defaults: 1 vCPU / 512 MiB, one retry and
`execute_on_apply = false`.

#### Step 1 — Configure

```hcl
initialization_jobs = [
  { name = "lab-first", description = "First lab job"
    image = "alpine:3.19", execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab first job ran'"]
    cpu_limit = "1000m", memory_limit = "512Mi" },        # Cloud Run Jobs floor: 1 vCPU / 512Mi
  { name = "lab-second", description = "Runs after lab-first"
    image = "alpine:3.19", execute_on_apply = true, depends_on_jobs = ["lab-first"]
    command = ["/bin/sh", "-c"], args = ["echo 'lab second job ran'"]
    cpu_limit = "1000m", memory_limit = "512Mi" },
]
cron_jobs = [{
  name = "uploads-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /data && ls -R /data | head -50"]
  mount_nfs = true, cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Step 2 — Apply

Creates `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-uploads-size` and its scheduler
trigger, and runs the two init jobs in order. About 5 minutes.

#### Step 3 — Verify

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-uploads-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-uploads-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-uploads-size\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)"                       # the size and file list of /data
```

Expected: both init jobs succeeded, `lab-second` after `lab-first`; the scheduler is `ENABLED`
with your cron; the manual run lists the files under `/data`, including the avatar from Task 2.
*Job ordering and the scheduler verified on `Odoo_CloudRun`; not re-run on Tolgee. That the job sees
the share at `/data` comes from the code (jobs mount it at `nfs_mount_path`).*

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- Add `secret_env_vars` to a job to give it a secret.

#### Watch out for

- Init jobs are plain containers with your command; they do not run Tolgee's start-up script.
- Do not write to `/data` from a job while Tolgee is running; add files through Tolgee.
- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

Your jobs and the trigger are deleted.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** read Tolgee's probes, see which probe fields are live, then add an uptime check
> and your own alert.

**You will:** read the live probes · add an uptime check on `/actuator/health` · add a
request-volume alert · see which probe fields are inert.
**Time:** 20 min · **Cost:** small (uptime check) · **Prerequisites:** `min_instance_count >= 1`
(the default) for the uptime check, and `support_users` (Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. Tolgee has a slow startup while Liquibase applies schema migrations on first boot; /actuator/health returns 200 once ready. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. Tolgee serves an unauthenticated 200 at /actuator/health. |
| `startup_probe_config` | see `variables.tf` | Yes | Cloud Run service-level startup probe configuration. Determines when the container is ready to receive traffic after starting. Tolgee has a slow startup while Liquibase applies schema migrations on first boot. |
| `health_check_config` | see `variables.tf` | Yes | Cloud Run service-level liveness probe configuration. Periodically checks whether the running container is healthy. If it fails failure_threshold consecutive times, Cloud Run restarts the container. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

**The live probes come from `startup_probe` and `liveness_probe`**, which the Tolgee
configuration hands to the foundation:

- `startup_probe` — HTTP `GET /actuator/health`, 60 s initial delay, 10 s timeout, every 15 s, up
  to 30 failures: about eight minutes for the first-boot schema migration.
- `liveness_probe` — HTTP `GET /actuator/health`, 60 s initial delay, 5 s timeout, every 30 s, 3
  failures.

`/actuator/health` answers without signing in and reports `UP` only when Tolgee's database
connection works, so it is a sound probe target. **`startup_probe_config` and
`health_check_config` are INERT**: they are forwarded, but the foundation uses the Tolgee
configuration's probes instead, so changing them has no effect on the revision.

#### Step 1 — Configure

```hcl
uptime_check_config = { enabled = true, path = "/actuator/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "tolgee-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Step 2 — Apply

**Update**. Creates the uptime check, its failure alert (when `support_users` is set) and your
alert policy; no new revision. About 2–3 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A8 -E "startupProbe|livenessProbe"        # httpGet path /actuator/health on both
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,httpCheck.path,period)"                                  # /actuator/health 60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~tolgee-request-volume" \
  --format="table(displayName,enabled)"
```

*Verified on `App_CloudRun`; not re-run on Tolgee.*

#### Explore further

- Change `health_check_config.path` to `/nope` and apply: the revision's liveness probe still
  calls `/actuator/health`. That is the inert field, demonstrated.
- Change `liveness_probe.period_seconds` to `60` instead: the revision changes. That is the live
  field.

#### Watch out for

- Do not shorten the startup probe: on a first boot, or after a version change with many
  migrations, Tolgee needs minutes before `/actuator/health` answers.
- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself, so
  an external check would fail forever while the service is healthy.
- Lowering `min_instance_count` to 0 (Lab 4) removes the uptime check on the next apply.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** see exactly what the module tells the application about Redis — on an app that
> does not use it — and how setting a password changes it.

**You will:** read the injected Redis variables · set `redis_auth` and observe what is added and
what is removed.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM
co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Enables Redis. Tolgee stores all state in PostgreSQL and does not require Redis, so leave false. |
| `redis_host` | `""` | Yes | Hostname or IP of the Redis server. Leave blank to use the NFS server IP when enable_redis is true. |
| `redis_port` | `"6379"` | Yes | TCP port for the Redis server. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if not required. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

Tolgee keeps its state in PostgreSQL and is not configured to use Redis: the generic `REDIS_*`
variables the foundation injects are not settings Tolgee reads, so enabling this group changes
nothing in Tolgee's behaviour. The lab shows the foundation mechanism only.

#### Step 1 — Configure

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Step 2 — Apply

**Update**. Creates the Redis auth secret and a new revision (~2 min).

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 -E "REDIS|NFS_SERVER_IP"
```

| `redis_auth` | Injected |
|---|---|
| `""` | `REDIS_HOST` = NFS VM IP, `REDIS_PORT`, `REDIS_URL` = `redis://<ip>:<port>` |
| set | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` as a secret reference — **no `REDIS_URL`** |

`REDIS_HOST` equals `NFS_SERVER_IP` when `redis_host` is empty. *Verified on `App_CloudRun`; not re-run on Tolgee.*

#### Watch out for

- `redis_port` and `redis_auth` describe the server; they do not change it.

#### Revert

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

The auth secret is deleted and the `REDIS_*` variables are removed.

---

### Lab 22 — VPC Service Controls & Audit Logging (Group 22)

> **Objective:** enable detailed audit logging, and request a VPC-SC perimeter while checking honestly whether one was created.

**You will:** turn on DATA_READ/DATA_WRITE/ADMIN_READ audit logs and read the project config back · request a dry-run VPC-SC perimeter · compare what you asked for with the module's outputs.
**Time:** 20–30 min · **Cost:** yes — detailed audit logs increase Cloud Logging volume · **Prerequisites / external setup:** **[External setup required]** for VPC-SC: the project must belong to a GCP **organisation**, the deployer needs org-level Access Context Manager rights, a folder-nested project needs `organization_id`, and `admin_ip_ranges` must be non-empty. Audit logging needs nothing external. In RAD-managed projects the VPC-SC fields are hidden.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Enables VPC Service Controls perimeter enforcement. |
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

*Verified on `App_CloudRun`, audit logging and the VPC-SC skip path; not re-run on Tolgee.*

#### Explore further

- Read the admin secret (`gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"`) and find the DATA_READ entry for it in Logs Explorer — it only exists with audit logging on.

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
   details page — the module owns the service spec, so scaling is a configuration change, not a
   manual `gcloud` edit (a manual edit would be reverted on the next apply). See Lab 4 for the
   always-on versus cost-first choice.

3. **Upgrade Tolgee** by changing `application_version` via **Update**; Cloud Build rebuilds the
   thin image and Tolgee migrates its schema on start. Take a database backup first (Lab 7) and
   set the exact tag of the release you want (Lab 3).

4. **Manage secrets, storage, and jobs:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~tolgee OR name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Re-run the database job** if the database password and secret ever diverge (Lab 12):
   `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`.

6. **Mind regional quotas.** The default always-on instance holds 2 vCPU of Cloud Run CPU quota 24/7. Scale down with `min_instance_count = 0` through **Update**; never use `gcloud run services update --scaling=0`, which pins the service to zero instances permanently while still reporting `Ready`.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from the CLI or the Logs Explorer:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # the database job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-create\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Logs Explorer filters:
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` and
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.
   Tolgee's start-up lines are prefixed `[cloud-entrypoint]`; Liquibase migration lines follow.

2. **Monitoring** — open the Cloud Run dashboard for the service and review request
   count, request latency (P50/P95/P99), instance count (scaling behaviour), and CPU
   / memory utilisation. The module creates CPU and memory alert policies when monitoring is configured (`support_users`, `alert_policies` or an uptime check). An **uptime check** exists only if you enabled it **and** the service keeps at least one instance warm (Lab 14); confirm it is green under Monitoring → Uptime checks, and review Alerting → Policies. **Cloud SQL → your instance → Monitoring** shows Tolgee's connections.

3. **Audit trail** — with `enable_audit_logging = true` (Lab 22), data-access entries for secrets and KMS appear under **Logging → Logs Explorer** with `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit.

- **Revision unhealthy / service won't serve:** inspect the latest revision and its logs. Read the
  `[cloud-entrypoint]` lines first: `SPRING_DATASOURCE_URL=<unset>` means the database variables
  did not arrive, and `DB_HOST is a socket dir and DB_IP is unset` means the connection will
  fail. A first boot that takes longer than the startup probe allows (about eight minutes) is
  killed mid-migration; traffic stays on the previous revision meanwhile.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200
  ```
- **`password authentication failed`:** the database password and its secret have diverged
  (usually after a `database_password_length` change, Lab 12). Re-run `$SERVICE-db-create`, then
  force a new revision.
- **The admin password from Secret Manager does not sign in:** the account is created on the very
  first boot only. If the password was changed in Tolgee, use that one. A new secret version does
  not change it.
- **An uploaded image shows broken after a restart:** the file is not on the NFS share. Check
  that the revision mounts the NFS volume at the path in `TOLGEE_FILE_STORAGE_FS_DATA_PATH` (Task
  2, step 2), and that `enable_nfs` is still `true` (Lab 11).
- **Background jobs (machine translation, imports) stall:** check `cpu_always_allocated` and
  `min_instance_count` (Lab 4).
- **404 with no container logs:** read the page title (Lab 5) — the app's response, Google's 404 (missing `run.invoker` or a front-end-owned path like `/healthz`), or the ingress 404 (`404 Page not found`). Check `gcloud run services get-iam-policy "$SERVICE" …` for `allUsers` before suspecting the app.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
- **Build failed:** the tag in `application_version` does not exist on Docker Hub, or Cloud Build
  could not reach it; open **Cloud Build → History**. The service keeps its previous revision.
- **WAF probes still return 200:** Cloud Armor rules take 5–10 minutes to take effect after the apply (Lab 10).
- **Plan fails on IAP, the fence, or a feature combination:** read the message — these guards fire before anything is changed (Labs 2, 5, 10).
- **403 / permission errors:** verify the runtime service account's IAM roles and
  that all referenced secrets exist in Secret Manager. With a fence on, an identity outside `fence_administrators` is denied by design.
- **`Quota exceeded` / 503 with no logs on cold start:** regional Cloud Run CPU quota is exhausted by always-on services; scale others down with `min_instance_count = 0` and wait a few minutes.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Cloud Run service,
**Tolgee's database and its user** on the shared Cloud SQL instance (every project, key and
translation), **this deployment's directory on the NFS share** (every uploaded file — a
destroy-time `nfs-cleanup` job deletes it), the admin, JWT and database-password secrets, the
`data`, `storage` and backups buckets (`force_destroy`), Cloud Run Jobs, and the built image.
Resources owned by **Services_GCP** (the VPC, the Cloud SQL instance, the NFS server itself, the
shared registry) are managed separately and are not removed here. Export the database first
(Lab 7) and copy the uploaded files off the share if you want to keep them.

Feature labs can leave things behind that the module does not own — remove them yourself:

| Left behind by | What | How to remove |
|---|---|---|
| Lab 6 | Secret `tolgee-lab-marker` you created | `gcloud secrets delete tolgee-lab-marker --project="$PROJECT"` |
| Lab 5 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 22 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them. Some are declared only to mirror the foundation: `Tolgee_CloudRun/main.tf` does not pass them on, so changing them has no effect — those rows say so.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. |
| `credit_cost` | `175` | **No** | Number of platform credits consumed when this module is deployed. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. |
| `require_services_gcp_module` | `true` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Enforcement mode for Binary Authorization. Not referenced in this application module. |
| `max_revisions_to_retain` | `7` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Maximum number of Cloud Run revisions to keep. Not referenced in this application module. |
| `db_host_env_var_name` | `""` | Yes | Extra env var for the host — on Cloud Run this is the instance's **private IP**, not the socket path. |
| `db_user_env_var_name` | `""` | Yes | Extra env var for the user. |
| `db_name_env_var_name` | `""` | Yes | Extra env var for the database name. |
| `db_port_env_var_name` | `""` | Yes | Extra env var for the port. |
| `service_url_env_var_name` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Extra env var for the service URL (`CLOUDRUN_SERVICE_URL`). |
| `elasticsearch_url` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Elasticsearch HTTP endpoint for Tolgee full-text search. Set to the elasticsearch_endpoint output from Elasticsearch_GKE (e.g., 'http://10.0.0.20:9200'). Leave empty to disable Elasticsearch. |
| `elasticsearch_username` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Username for Elasticsearch authentication. Leave empty when xpack.security.enabled is false. |
| `elasticsearch_password_secret` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Secret Manager secret ID holding the Elasticsearch password (output as elasticsearch_password_secret_id by the Elasticsearch module). When set, injected as ELASTICSEARCH_PASSWORD and the foundation grants the workload SA secretAccessor. Leave empty for an unauthenticated cluster. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Human-readable name for the platform UI and dashboards. |
| `application_description` | see `variables.tf` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Description recorded on the Cloud Run service. |
| `container_build_config` | see `variables.tf` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Build configuration for Cloud Build when container_image_source is 'custom'. Specifies the Dockerfile location, build context, build arguments, and target Artifact Registry repository. Set enabled = false to skip the build step. |
| `additional_services` | `[]` | Yes | **Not forwarded by this wrapper — the foundation default applies.** List of supplementary Cloud Run services deployed alongside the main application (sidecar pattern such as a dedicated Redis, worker, or proxy). The URL of each can be injected into the main app via output_env_var_name. |
| `additional_containers` | `[]` | Yes | **Not forwarded by this wrapper — the foundation default applies.** In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). The main (ingress) container starts after every sidecar whose startup_tcp_port is set. |
| `module_writable_secret_ids` | `{}` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Secret Manager secret IDs where the workload SA needs secretVersionAdder (write) access. Set by app modules whose post-install hooks write values back to SM. Leave empty when deploying standalone. |
| `network_name` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** VPC to attach to; empty = discover the `Services_GCP` network. |
| `prereq_subnet_cidr_override` | `""` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Primary subnet CIDR of the **inline** VPC (standalone mode only). Empty = a unique /24 derived per deployment. Ignored on a `Services_GCP` foundation, so this lab does not change it. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Cloud Run volume name used for the NFS mount. Override when a deployment requires a second NFS share with a distinct volume name. (e.g., 'nfs-data-volume', 'nfs-media-volume') |
| `sql_instance_name` | `""` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Target a specific instance instead of discovery. |
| `sql_instance_base_name` | `"app-sql"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Base name for an inline instance (standalone only). |
| `application_database_name` | `"crappdb"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Name of the database to create within the Cloud SQL instance. Injected into the application as the DB_NAME environment variable. Only used when database_type is not 'NONE'. (e.g., 'app_db') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"crappuser"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Username of the database user created for the application. Injected into the application as the DB_USER environment variable. Only used when database_type is not 'NONE'. (e.g., 'app_user') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `db_password_env_var_name` | `""` | Yes | Extra env var holding the password (same secret as `DB_PASSWORD`). |
| `enable_postgres_extensions` | `false` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Enables installation of PostgreSQL extensions listed in postgres_extensions after the database is provisioned. Only applies when database_type is a PostgreSQL variant. The list and enabled flag are normally injected from the application module configuration when called from a wrapper. |
| `postgres_extensions` | `[]` | Yes | **Not forwarded by this wrapper — the foundation default applies.** List of PostgreSQL extensions to install in the application database after provisioning via a Cloud Run job. Requires enable_postgres_extensions = true and a PostgreSQL database_type. Common extensions: 'postgis', 'uuid-ossp', 'pg_trgm', 'pgcrypto'. |
| `enable_mysql_plugins` | `false` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Enables installation of MySQL plugins listed in mysql_plugins after the database is provisioned. Only applies when database_type is a MySQL variant. Used for input validation only. |
| `mysql_plugins` | `[]` | Yes | **Not forwarded by this wrapper — the foundation default applies.** List of MySQL plugins to install in the application database after provisioning. Requires enable_mysql_plugins = true and a MySQL database_type. Common plugins: 'audit_log', 'validate_password'. |
| `job_execution_wait_timeout` | `900` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Maximum seconds a deployment waits for an initialization or database setup job execution to finish before it aborts. Bounds the provisioners that run jobs via `gcloud run jobs execute --wait`. Set it to at least the job's own task timeout times (max_retries + 1), plus a margin. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Tolgee as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, pin `application_version` to an exact Tolgee tag and trace the build and revision it produces |
| Lab 4 — Runtime & Scaling | Size CPU/memory, decide between an always-on and a cost-first configuration, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of Tolgee |
| Lab 6 — Environment Variables & Secrets | Pass Tolgee extra settings and a Secret Manager secret, and see credential-named values moved into Secret Manager automatically |
| Lab 7 — Backup & Maintenance | Reschedule the database backup, take one on demand, and see how a restore works |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against Tolgee's database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Tolgee with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | Read back where uploads are stored, add a bucket and a GCS Fuse mount, and prove an upload survives a new revision |
| Lab 12 — Database Backend | Find Tolgee's database and credentials, learn which database fields do nothing here, and run a password rotation end to end |
| Lab 13 — Jobs & Scheduled Tasks | Add a chained pair of initialization jobs and a scheduled job that reports the size of the upload directory |
| Lab 14 — Observability & Health | Read Tolgee's probes, see which probe fields are live, and add an uptime check and a custom alert |
| Lab 21 — Redis Cache | See exactly which Redis variables the module injects — on an app that does not use them — and how `redis_auth` changes them |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
