---
title: "Kavita on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Kavita on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Kavita on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Kavita_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 25–35 minutes, most of it waiting for the image
build and the first deploy; each feature lab 5–30 minutes; every lab end to end about 5–6 hours.

Kavita is an open-source, self-hosted reading server for comics, manga and ebooks, with a web
reader, collections and reading progress per user. The **Kavita on Cloud Run** module builds a
one-line wrapper image with Cloud Build (`FROM jvmilazz0/kavita:<tag>`, the tag taken from
`application_version`; the default `latest` resolves to the pinned `0.9.2`) and runs it as a
Cloud Run v2 service (gen2, 1 vCPU / 1 GiB, request-based CPU) listening on port **5000**, with
exactly one instance (`min_instance_count = max_instance_count = 1`). There is **no Cloud SQL
database** (`database_type = "NONE"`): Kavita keeps its users, libraries, reading progress and
`appsettings.json` (including the auto-generated JWT signing key) in a SQLite database under
`/kavita/config`, a path fixed by the image. The module mounts the bucket `gcs-$SERVICE-storage`
at exactly that path with **GCS Fuse**, so no environment variable is needed to redirect it. It
is a thin wrapper: the Kavita-specific pieces (the wrapper Dockerfile, the storage bucket and its
mount, and `DOTNET_gcServer=0`) come from the shared Kavita application configuration
(`Kavita_Common`), and everything else — networking, secrets, jobs, security and monitoring —
comes from the App_CloudRun foundation. The module creates one secret of its own: the
generated password of the first administrator, `admin`.

> **SQLite on GCS Fuse.** Network storage cannot provide the file locking SQLite relies on, and
> `Kavita_Common` itself says the GKE variant uses a block disk *because* GCS Fuse corrupts
> SQLite. This module's protection is that it runs exactly one instance
> (`min_instance_count = max_instance_count = 1`), so there is never a second writer on
> `kavita.db` and its `-wal`/`-shm` files. A register → new revision → sign-in test passed on
> this layout (see *What was tested*), but large library scans and long reading sessions have
> never been exercised. Treat the Cloud Run variant as suitable for light use; the GKE variant
> puts `/kavita/config` on a persistent disk.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not
Kavita's library features. It is many labs in one: everyone deploys and verifies a
baseline, then you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  signing in as the administrator. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Two groups (custom SQL, database) have
  nothing to act on because there is no database; their labs explain why and show the guards.
  The backup group backs up Kavita's bucket instead of a database.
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
| Task 1 | 1 | Deploy Kavita with defaults, sign in as the administrator, and find every resource it created | 25–35 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Kavita as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, pin `application_version` and trace the new image and revision it produces | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, understand why Kavita runs exactly one instance, and label the service | 20–30 min | Small (the instance is already always-on) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL and put Google sign-in in front of Kavita | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | See what the scheduled backup copies when there is no database, and how to copy Kavita's data out of its bucket | 10 min | No | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | See why custom SQL scripts are refused on Kavita, which has no SQL database | 5 min | No | None |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Kavita with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Read the `/kavita/config` mount back, add a media bucket mounted beside it as a library folder, and prove the data survives a new revision | 30 min | Small (media storage) | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Understand Kavita's "no database" configuration and the plan-time guards that keep it consistent | 10 min | No | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own chained initialization jobs and a scheduled job that reports the size of the data mount | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read Kavita's `/api/health` probes, see which probe fields are live, and add an uptime check and a custom alert | 20 min | Small | None |
| [Lab 23](#lab-23--vpc-service-controls--audit-logging-group-23) | 23 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Kavita from the RAD platform, sign in as its administrator, and locate every resource it
  provisions.
- Explain where Kavita keeps its data on Cloud Run, where your comics and books can live, and
  what the single-instance setting protects.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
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

Task 1 adds `SERVICE` and `SERVICE_URL`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Kavita (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform creates the storage bucket, builds the wrapper image with Cloud Build
   (`FROM jvmilazz0/kavita:0.9.2` for the default `latest`), and starts the service with the
   bucket mounted at `/kavita/config`. There is no database and no
   initialization job; the only secret is the administrator's password. First deploys take roughly **10–20 minutes**, most of it the image build.

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~kavita" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   ```

The baseline with defaults: 1 vCPU / 1 GiB, request-based CPU, exactly one instance, gen2,
public ingress, no database (`database_type = "NONE"`, `enable_cloudsql_volume = false`), no NFS,
no Redis, and two buckets: `gcs-$SERVICE-storage` (added by the Kavita configuration and
mounted at `/kavita/config`) and `gcs-$SERVICE-backups` (always created by the foundation).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The Google Cloud project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region. |

## Task 2 — Access & verify the baseline [Manual]

1. Check that Kavita answers. The startup and liveness probes both call `/api/health`:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"
   ```

   Expect `200`. *The 2026-08-15 baseline passed with the
   default configuration.*

2. Check what the start-up wiring gave Kavita:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; c=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]; \
   print({x['name']: x.get('value', '<secret>') for x in c['env'] if x['name'] in ('DOTNET_gcServer','PORT','DB_HOST')}); \
   print([(m['name'], m['mountPath']) for m in c.get('volumeMounts', [])])"
   ```

   Expected: `DOTNET_gcServer = 0` (the .NET workstation garbage collector, which keeps memory
   use down in a single container), an empty `DB_HOST` (there is no Cloud SQL database), no
   `PORT` (Cloud Run sets it itself from `container_port`), and a volume named `storage` mounted
   at `/kavita/config`.

3. Open `$SERVICE_URL` in a browser. The module already created the administrator `admin`, so
   nobody else can claim the server. Read its password (the secret's name is also the deployment
   output `admin_password_secret`), sign in, and change it in Kavita:

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~kavita AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Lab 5 restricts who can reach the URL.

4. Look at the data in the bucket — this is the server's state:

   ```bash
   gcloud storage ls -r "gs://gcs-$SERVICE-storage/" | head -20
   ```

   Expect `kavita.db` with its `kavita.db-wal` and `kavita.db-shm` companions and
   `appsettings.json`, plus the directories Kavita creates beside them. *An earlier test found `kavita.db`, `-shm` and `-wal` on the bucket on 2026-09-10; the other names are
   Kavita's standard config layout and were not listed in that record.*

What the baseline provisioned, in one view:

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # …-files-export
gcloud secrets list --project="$PROJECT" --filter="name~kavita" --format="value(name.basename())"   # …-admin-password
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
```

Expect one job (the files backup job, Lab 7), one secret (the administrator's password), and the two buckets listed above. Kavita has no books yet: Lab 11
adds a bucket to hold them and mounts it as a library folder.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Kavita as its own least-privilege service account inside a shared project.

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
dedicated_service_account_id = "kavita-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: kavita-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~kavita-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Kavita still works under the new identity (data bucket reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"   # expect 200
```

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- Read the storage bucket's IAM policy to see the per-bucket grant:
  `gcloud storage buckets get-iam-policy "gs://gcs-$SERVICE-storage"`. (Kavita's only
  secret of its own is the administrator's password.)
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves Kavita back to the shared account. The new
  identity also needs to reach `gcs-$SERVICE-storage` for `/kavita/config`; the foundation grants it access
  to the app's own buckets.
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

*Dedicated service account verified on `Odoo_CloudRun`; the fence was not exercised there either (it needs organisation roles); not re-run on Kavita.*

---

### Lab 3 — Application Identity (Group 3)

> **Objective:** change how the application is named and versioned, and trace a version bump through to a new image and revision.

**You will:** set a display name and description · bump `application_version` and watch a new build and revision roll out · confirm which name must never change.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"kavita"` | **No** | Internal identifier for the Kavita service. Used as base name for Cloud Run service, Artifact Registry repository, and Secret Manager secrets. Must start with a letter, 1-20 lowercase alphanumeric characters or hyphens. (e.g., 'kavita', 'kavita-prod') |
| `application_display_name` | `"Kavita"` | Yes | Human-readable name shown in the platform UI and Cloud Run console. (e.g., 'Kavita') |
| `description` | see `variables.tf` | Yes | Brief description of the deployment's purpose. (e.g., 'Kavita comics/manga/ebook server') |
| `application_version` | `"latest"` | Yes | Kavita Docker image version tag. Use 'latest' for the most recent release, or pin to a specific version. (e.g., 'latest', 'v1.9.0') |

#### Step 1 — Configure

```hcl
application_display_name = "Kavita (lab)"              # free text
description              = "Kavita lab deployment"     # becomes the Cloud Run service description
application_version      = "<an exact jvmilazz0/kavita tag>"   # default "latest" builds 0.9.2
```

**What the Kavita fields in this group do:**

- `application_display_name` is the name shown in the platform and on the monitoring dashboard.
- `description` is passed to the Kavita application configuration, and the foundation uses
  it as the Cloud Run service description.
- `application_version` is the `jvmilazz0/kavita` (Docker Hub) tag the wrapper image is built
  `FROM`. It is passed as the build argument `KAVITA_VERSION` (not `APP_VERSION`, which the
  foundation sets itself). The value `latest` is translated to the pinned `0.9.2`, so the default
  build is reproducible; any other value is used as the tag verbatim. Kavita's tags are plain
  versions such as `0.9.2` — the form's `v1.9.0` example is copied from another module and is
  not a Kavita tag.

#### Step 2 — Apply

**Update** with advanced mode. A version change runs a **Cloud Build** build of the wrapper image
(a few minutes) and creates a new revision; the description updates the service in place. The
SQLite database and `appsettings.json` are in the `/kavita/config` bucket, not in the container,
so a new revision keeps them.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(description,spec.template.spec.containers[0].image)"
# Kavita lab deployment   …/kavita:<your tag> (or its digest)
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
```

Then open the URL and sign in as the admin from Task 2: it still works on the new revision,
because `kavita.db` is in the bucket. *Version bump, build and new revision verified on
`App_CloudRun`; the admin account surviving a
forced new revision was observed on Kavita in an earlier test (2026-09-10).*

#### Explore further

- Compare the image digest before and after: the wrapper adds nothing to the upstream image, so
  the build is a re-tag into Artifact Registry plus a new revision.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the form does not warn. Both are embedded in every resource name; a change creates a brand-new service, buckets and secrets and orphans or destroys the old ones — including `gcs-$SERVICE-storage`, which holds the server's database.
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check rejects names that are too long.
- A tag that does not exist fails the Cloud Build step; the service keeps its previous revision.
- Kavita upgrades its database schema when a newer version starts. Going back to an older
  `application_version` after an upgrade is untested; copy the bucket before changing versions
  (Lab 7).

#### Revert

```hcl
application_display_name = "Kavita"
description              = "Kavita — self-hosted comics, manga and ebook server (.NET, SQLite)"
application_version      = "latest"
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Kavita's container, understand why it runs exactly one warm
> instance, and see which runtime changes would put two writers on its SQLite files.

**You will:** raise CPU/memory and the request timeout · label and annotate the service · read why
`max_instance_count`, `traffic_split` and scale-to-zero are left alone on this module.
**Time:** 20–30 min · **Cost:** small — the baseline already keeps one instance warm
(`min_instance_count = 1`); more CPU/memory raises its price · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only (secrets, storage, IAM) without deploying Kavita. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. (e.g., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Yes | Memory limit allocated to each container instance. Kavita is a lightweight .NET server; 1Gi is comfortable for large libraries. (e.g., '512Mi', '1Gi') |
| `min_instance_count` | `1` | Yes | Minimum Cloud Run container instances to keep running. Set to 1 or more to avoid cold starts during Kavita index loading. (e.g., 1) |
| `cpu_always_allocated` | `false` | Yes | Keep CPU between requests (instance-based billing). Needed for work the app does without a request: schedulers, queue workers, timed jobs. Default `false`: CPU only while a request is served, which costs less. |
| `max_instance_count` | `1` | Yes | Maximum Cloud Run container instances. For a single Kavita instance, keep at 1 for data consistency. (e.g., 1) At most one container runs, also with a higher value. |
| `container_port` | `5000` | Yes | TCP port that the Kavita container listens on. Cloud Run routes incoming HTTP traffic to this port. Defaults to 5000 (Kavita HTTP). (e.g., 5000) |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for NFS mounts and GCS Fuse. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds for a single request before returning a 504 timeout. Valid range: 0–3600. (e.g., 300) |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. (e.g., &#123; "run.googleapis.com/ingress" = "internal" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. (e.g., &#123; category = "production", tier = "database" }) |
| `enable_image_mirroring` | `true` | Yes | Mirrors the Kavita container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for standard HTTP/1.1, or 'h2c' for HTTP/2 cleartext (required for Kavita gRPC). (e.g., 'http1' or 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Cloud SQL Auth Proxy socket mount path. Not applicable — Kavita has no Cloud SQL database. |

**Why the defaults are what they are.** Kavita is a single .NET process; 1 vCPU / 1 GiB is the
module default, and `DOTNET_gcServer=0` keeps the .NET runtime on its smaller workstation garbage
collector. `min_instance_count = 1` keeps one instance alive, so there is no cold start and the
instance that holds `kavita.db` open is long-lived (the field's "index loading" wording is
copied from another module). `max_instance_count = 1` is the important one: the database is a
SQLite file on the GCS Fuse mount at `/kavita/config`, and GCS Fuse cannot provide SQLite's
locks, so a second instance would be a second, uncoordinated writer on the same file. The module
does not expose `cpu_always_allocated`, so the foundation default applies: CPU is allocated only
while a request is being served. Kavita also runs background work (scheduled library scans,
cover generation); under request-based CPU that work is slowed between requests. How much that
matters was not measured.

#### Step 1 — Configure

Change only settings that do not add a writer:

```hcl
cpu_limit           = "2000m"
memory_limit        = "2Gi"
timeout_seconds     = 900                    # long requests (large downloads)
service_labels      = { tier = "media" }
service_annotations = { "lab/owner" = "<your-name>" }
```

#### Step 2 — Apply

**Update**. A new revision is created (resources, labels and annotations are part of the
template). The data in the bucket is untouched. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier|lab/owner|execution-environment"
```

Expected: `cpu: 2000m` (or `'2'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'true'` (request-based CPU), `execution-environment: gen2`,
`timeoutSeconds: 900`, plus your label and annotation. *Verified on `App_CloudRun`; not re-run on Kavita.*

#### Explore further

- **Read, don't change, the writer-count settings.** `traffic_split` would serve part of the
  traffic from an older revision — a second running instance on the same `/kavita/config` files.
  `max_instance_count = 2` lets Cloud Run add one under load. Both break the single-writer
  assumption the module relies on; neither has been tested here.
- `min_instance_count = 0` scales to zero after about 15 idle minutes. The data stays in the
  bucket, so nothing is lost, but the next visit pays a cold start, and Lab 14's uptime check is
  then not created. *Code only.*
- Try `min_instance_count = 2` with `max_instance_count = 1` to see the plan-time validation.

#### Watch out for

- `container_port` must stay `5000`: Kavita listens on 5000 by its own configuration, the module
  sets nothing that would move it, and both probes call that port — a different value routes
  traffic and probes to a port Kavita is not listening on. Do not add a `PORT` environment variable
  (Lab 6).
- `execution_environment = "gen1"` is not supported for GCS Fuse volumes; keep `gen2`.
- `cloudsql_volume_mount_path` and `container_protocol` have nothing to act on here (no database;
  Kavita speaks HTTP/1.1 — the "Kavita gRPC" in the protocol field's text is copied from another
  module).
- Cloud Run overlaps revisions during a rollout: for a short time the old and the new revision can
  both be running against `/kavita/config`. That window is inherent to every update and was part
  of the round-55 test that passed; avoid library scans while an update is rolling out.

#### Revert

```hcl
cpu_limit           = "1000m"
memory_limit        = "1Gi"
timeout_seconds     = 300
service_labels      = {}
service_annotations = {}
```

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Kavita's `run.app` URL, and require a
> Google sign-in before anyone reaches Kavita.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails.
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
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/api/health` returns 200. *Verified on `App_CloudRun`; not re-run on Kavita.*

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"`
  now returns **403**, while a browser signed in as an authorised user reaches Kavita's login.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Kavita
  reachable by nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Kavita's outbound calls (update checks and any
  metadata lookups) through Cloud NAT. Check the service still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; Kavita's own response =
  wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a sign-in in front of Kavita; Kavita still asks for its own login behind it. Clients
  that are not a browser — OPDS readers, for example — cannot complete an IAP sign-in, so they
  stop working while IAP is on. *Not tested here.*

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

`LAB_PASSWORD`'s value no longer appears anywhere in the service description — only a secret reference does — yet the container still sees `LAB_PASSWORD=not-a-real-secret`. *Verified on `App_CloudRun`; not re-run on Kavita.*

#### Explore further

- Reference a secret that does not exist (`{ MISSING = "no-such-secret" }`) and read the failure — referenced secrets must exist before deployment.
- Change `secret_rotation_period` to `"604800s"` (7 days) and check the secret the module created for `LAB_PASSWORD`: `gcloud secrets describe "$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())" --limit=1)" --project="$PROJECT" --format="yaml(rotation,topics)"`. Try `"604800"` without the `s` to see the plan-time format check.
- Name a variable `SMTP_PASSWORD_SECRET_NAME`: names like `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` and `*_PUBLIC_KEY` are deliberately left as plain text.

#### Watch out for

- A `run.googleapis.com/…` key in `service_annotations` fails the apply — those are system annotations.
- Secret values are read at **instance start**; adding a new secret version does not reach running instances until a new instance starts.
- `secret_rotation_period` only schedules a notification; nothing is rotated (Kavita has no database password to rotate — Lab 12).
- The module sets one variable of its own, `DOTNET_gcServer = "0"`. It is merged after your `environment_variables`, so an entry with that name is overridden by the module's value. Kavita's data path is fixed by the image (`/kavita/config`), not by an environment variable, so nothing here can move it off the bucket.
- **Never set `PORT`.** Cloud Run sets it from `container_port` and rejects a revision that defines it.

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** see what the foundation's scheduled backup copies on a module without a
> database, and how to take a copy of Kavita's data yourself.

**You will:** find the files backup job and its schedule · see what `backup_retention_days`
does here · learn what an import does here · copy the `/kavita/config` bucket.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated backups in UTC. Leave empty to disable. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time backup import job during deployment. Configure backup_source, backup_file, and backup_format before enabling. |
| `backup_source` | `"gcs"` | **No** | Source system for backup import. Use 'gcs' for Cloud Storage or 'gdrive' for Google Drive. (e.g., 'gcs') |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`: a file name in the backups bucket, or the file ID when `backup_source = "gdrive"`. |
| `backup_format` | `"tar"` | Yes | Format of the backup file. (e.g., 'tar') |

**What applies here.** With `database_type = "NONE"` the foundation finds no Cloud SQL instance, so
it creates no `db-export` job. Because this site has a bucket of its own, it creates the job
`$SERVICE-files-export` instead, and the scheduler `$SERVICE-backup-schedule` starts it at
`backup_schedule`. The job copies the files of `gcs-$SERVICE-storage` into `files/storage/` of the
backups bucket `gcs-$SERVICE-backups`, as they are (a SQLite file is not checked); a site without a
folder on the shared disk gets no `backups/backup-<time>.tar.gz` archive, only this copy.
`backup_retention_days` has nothing to remove on this site: the backup job removes archives older
than that many days, and a site with only buckets has none; the running copy in `files/` is never
pruned. `enable_backup_import = true` is no longer refused at plan time; the end of Step 3 says what
it does here. `backup_source` and `backup_format` are only read by an import, and `backup_uri` is
not passed to the foundation at all by `Kavita_CloudRun/main.tf` (the foundation reads
`backup_file`).

#### Step 1 — Configure

```hcl
backup_retention_days = 21          # how long the backup job keeps archives (this site has none)
```

#### Step 2 — Apply

**Update**. Only the backup job's retention setting changes; the
service is not touched. About 1 minute.

#### Step 3 — Verify

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-files-export"   # one job
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep "$SERVICE"                       # $SERVICE-backup-schedule
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle            # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Do not submit `enable_backup_import = true` on this running site. Before the files backup existed
the plan refused it (*"enable_backup_import = true requires database_type to be set to a valid
database engine (not "NONE")."*); now the update creates the job `$SERVICE-files-import` and runs
it. A site without a folder on the shared disk has no archive, so `backup_file` can stay as it is:
the job copies each bucket back from `files/<bucket>/` of the site's backups bucket, and only when
none of the site's buckets holds a file. On this running site, whose bucket holds files, it stops
with *"ERROR: bucket … already holds files. Files that are there are never replaced. Nothing has
been changed."* (or, while no backup has run yet, with *"… holds no copy of a bucket of this site,
so there is nothing to restore."*) and the update fails. To restore, deploy a new site with
`deploy_application = false`, copy the folder `files/` of the old site's backups bucket into the new
one (`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), then update with
`deploy_application = true` and `enable_backup_import = true`; see *A site that has only buckets* in
the [App_CloudRun guide](../modules/App_CloudRun.md). *Read from the foundation's code
(`App_CloudRun/files_backup.tf` and its two scripts); not run on Kavita. The "no database"
configuration is proven on `App_CloudRun`.*

**Protecting your library data.** Everything Kavita stores — `kavita.db` with its `-wal` and
`-shm` files, `appsettings.json` (including the JWT signing key) and the covers and caches it
generates — is under `/kavita/config`, which is `gcs-$SERVICE-storage`, so a copy of that bucket is
a complete backup of the server's state. (Your books themselves live wherever you mounted them;
see Lab 11.) Take one while nobody is reading or scanning:

```bash
gcloud storage cp -r "gs://gcs-$SERVICE-storage/*" "gs://gcs-$SERVICE-backups/manual-$(date +%Y%m%d)/"
gcloud storage ls "gs://gcs-$SERVICE-backups/"
```

Kavita also has its own database backup task in its server settings, which writes into its
config directory — on this deployment, into the same bucket. *Product behaviour, not tested
here.* Lab 13 shows a scheduled job that reads the mount.

#### Watch out for

- `backup_retention_days` applies only to the backup job's own archives in `backups/`: a copy you put into the backups bucket yourself is never removed by it. Copy elsewhere for long-term retention.
- The backups bucket and the storage bucket are both deleted with the deployment
  (`force_destroy`). Download a copy before you tear down.
- A copy taken while Kavita is writing can capture `kavita.db` and its `-wal` file out of step;
  take it while the app is idle, and always copy the three files together.

#### Revert

```hcl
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

`binauthz_evaluation_mode` is declared on this module (group 0) but **not forwarded** by
`Kavita_CloudRun/main.tf`, so the foundation's default (`ALWAYS_ALLOW`) applies whatever you
set; Binary Authorization is recorded on the service but nothing is blocked.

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

Kavita is already built from a Dockerfile (the one-line wrapper in the Kavita
configuration), so a repository holding that Dockerfile is enough for the trigger to build it.

#### Explore further

- **Guard rail.** Submit `enable_cloud_deploy = true` without `enable_cicd_trigger`: it fails at plan with an explicit message.
- **Cloud Deploy** *(external)*: with the trigger working, set `enable_cloud_deploy = true`. Inspect `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` and the stage services `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. Promotion into `prod` waits for approval (`require_approval = true`).

#### Watch out for

- A stricter policy (`REQUIRE_ATTESTATION`) is set in `Services_GCP`, not here. It counts for the whole project and refuses every image that has not been signed by each attestor in the policy, rollbacks included.
- Cloud Deploy is a **second code path**: each stage has its own service and jobs. Whether each stage gets its own `/kavita/config` bucket mount on Kavita has not been tested; check the stage services' volumes before entering real data in a stage.
- The GitHub token is needed only for the first connection; it is then kept in Secret Manager.

#### Revert

Set `enable_binary_authorization = false` (and `enable_cicd_trigger = false`, `enable_cloud_deploy = false` if you set them). The service drops its policy reference; the trigger and pipeline are removed. The attestor and the signing key belong to the whole project and are not removed.

---

### Lab 9 — Custom Initialisation & SQL (Group 9)

> **Objective:** see that custom SQL scripts need a database, and that the module refuses them
> rather than silently doing nothing.

**You will:** submit the feature and read the plan-time refusal · learn what the two NFS fields
filed in this group do.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Run custom SQL scripts from a GCS bucket. Not applicable to Kavita (no SQL database). |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing SQL scripts. Not applicable to Kavita. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix for SQL scripts in GCS. Not applicable to Kavita. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as root user. Not applicable to Kavita. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

Custom SQL scripts run against the app's Cloud SQL database. Kavita has none — its data is
in a SQLite file on the `/kavita/config` mount.

The two NFS fields in this group belong with Lab 11: `nfs_instance_name` targets a specific
NFS server VM instead of auto-discovering the Services_GCP one, and `nfs_instance_base_name`
names an inline NFS VM in a standalone deployment. Both are forwarded to the foundation but are
read only when `enable_nfs = true`, which Kavita leaves off.

#### Step 1 — Configure

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Step 2 — Apply

**Update**. The plan fails: *"enable_custom_sql_scripts = true requires database_type to be set to
a valid database engine (not "NONE")."* Nothing is changed. `custom_sql_scripts_use_root` is read
only by that job.

#### Step 3 — Verify

The deployment's last operation shows the plan failure and the service still serves its current
revision (`curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` → 200). *The guard is in the
foundation's validation; "no database" is proven on `App_CloudRun`.*

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Kavita behind a global HTTPS load balancer with a web application
> firewall, optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Kavita on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
on CDN.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor WAF security policy fronted by a Global HTTPS Load Balancer. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted for administrative access. (e.g., ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | List of custom domain names for the Cloud Armor Load Balancer. Only used when enable_cloud_armor is true. (e.g., ['kavita.example.com']) |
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

# Kavita through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/health"            # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**. *Verified on `Odoo_CloudRun`; not re-run on Kavita.*

#### Explore further

- **Custom domain:** create an `A` record for `books.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["books.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Check CDN hits with `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` on repeated requests.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- Point your browser and any OPDS reader at the load-balancer hostname once Cloud Armor is on;
  the `run.app` URL is closed.
- The OWASP rules and the rate-based ban inspect every request; reading a comic loads one page
  image per request, so a fast reader makes many requests. If pages or API calls start returning
  403, read the load balancer's request log for the rule that fired. *Not tested on Kavita.*
- The module sets no CDN cache policy of its own, so Cloud CDN's defaults decide what is cached.
  Check the headers above before relying on CDN for Kavita.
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

> **Objective:** read back the GCS Fuse mount that holds Kavita's database, add a media
> bucket as a library folder without losing it, and prove the data survives a new revision.

**You will:** read the `/kavita/config` mount from the revision · add a media bucket and mount it
beside `/kavita/config` · do a write → new revision → read-back.
**Time:** 30 min · **Cost:** small (media storage) · **Prerequisites / external setup:** the two
CMEK options create a KMS key ring and keys; they were not exercised in the group test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | `[]` | **No** | Additional GCS buckets to provision. The Kavita storage bucket is automatically created. |
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) mounted into the Cloud Run service. Requires gen2 execution environment. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/mnt/nfs') |
| `gcs_volumes` | `[]` | **No** | GCS buckets to mount as filesystem volumes via GCS Fuse. The Kavita storage bucket is automatically added. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and storage encryption key. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption of container images in Artifact Registry. |

**How Kavita uses this group.** The Kavita configuration adds the bucket
`gcs-$SERVICE-storage` (through the module's own bucket list, so it exists whatever you put in
`storage_buckets`) and a GCS Fuse volume named `storage` mounted at **`/kavita/config`**, the
directory where the image keeps `kavita.db`, `appsettings.json` and generated covers. The module
mounts **no media folder**: your comics, manga and ebooks need a place to live, and this lab adds
one.

**Your `gcs_volumes` entries are added to the `/kavita/config` mount.** The foundation joins your
list and the module's own by `name`. Only an entry named `storage` replaces the module's mount, so
do not use that name: with another path, Kavita would start on the container's empty disk with a
new database and a new JWT key. *Read from the code.*

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "media", versioning_enabled = false },      # a bucket for your books
]
gcs_volumes = [
  # The media bucket; bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/books", readonly = false },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-media` and a new revision with both volumes. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|mountOptions"
# expect gcs-$SERVICE-storage at /kavita/config and gcs-$SERVICE-media at /books
```

Upload a book folder (for example a public-domain EPUB in a folder named after its series) to
the media bucket:

```bash
gcloud storage cp -r "<local-book-folder>" "gs://gcs-$SERVICE-media/"
```

In Kavita, create a library (type *Book*) with the folder `/books` and scan it; the book appears.

**Write → new revision → read-back.** Force a new revision:

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Sign in again: the admin account, the library and the scanned book must still be there. (The
next **Update** removes the `LAB_RESTART` variable again; that is harmless.) *GCS Fuse mounts
verified on `Odoo_CloudRun`; on Kavita,
an earlier test (2026-09-10) proved the admin account survives a forced new revision — a media library
was not part of that test.*

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(default_kms_key)"`.
- Set the media mount to `readonly = true` if Kavita should never change your files. Kavita
  reads library folders and keeps its own state under `/kavita/config`; whether any Kavita
  feature writes into a library folder was not checked.
- `enable_nfs = true` would mount the shared NFS share at `nfs_mount_path` (`/mnt/nfs`), which
  Kavita does not use unless you point a library at it. *Untested.*

#### Watch out for

- **Do not name a `gcs_volumes` entry `storage`** (above). If you did, the data is safe in the
  bucket; removing the entry brings the `/kavita/config` mount back on the next revision.
- Removing an entry from `storage_buckets` deletes that bucket and its contents (`force_destroy`
  defaults to true) — including your uploaded books. The `storage` bucket is added by the
  module itself and is not affected.
- Scanning a large library over GCS Fuse is slow, and every scan and every page of reading
  progress is written to SQLite on the same kind of mount. Large scans and long reading sessions
  have not been tested on this layout.

#### Revert

```hcl
storage_buckets = []     # DELETES gs://gcs-<SERVICE>-media and the books in it
gcs_volumes     = []     # the module's own /kavita/config mount stays
```

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** understand the module's "no database" configuration and the guards that keep it
> consistent.

**You will:** confirm there is no Cloud SQL database or proxy · see the plan refuse rotation ·
learn which fields in this group do nothing on this module.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Not referenced — Kavita has no SQL database; the database_type is fixed to NONE by Kavita_Common. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not referenced — Kavita has no SQL database. Forwarded to foundation for compatibility. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys automated database password rotation. Not applicable — Kavita has no SQL database. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a database password rotation before restarting Cloud Run. Not applicable — Kavita has no SQL database. (e.g., 90) |

**What applies here.** The Kavita configuration fixes `database_type = "NONE"`, and the
foundation takes the database type from the application configuration, not from the form: the
`database_type` field is forwarded but discarded, so changing it provisions nothing (the same
behaviour was recorded on AdGuardHome_CloudRun in an earlier test). With no database,
the foundation creates no database, user, password secret or database jobs.
`database_password_length` therefore changes nothing (its warning describes a database this
module does not have), and `rotation_propagation_delay_sec` is read only by rotation. The Cloud
SQL proxy is switched off in the wrapper itself (`enable_cloudsql_volume = false` in
`Kavita_CloudRun/main.tf`).

#### Step 1 — Configure

Submit this and read the plan error:

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

#### Step 2 — Apply

**Update**. It fails at plan with *"enable_auto_password_rotation = true requires database_type
to be set to a valid database engine (not "NONE")."*; nothing changes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -c -E "cloudsql|DB_PASSWORD"                                         # 0
gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-$SERVICE$" --format="value(name)"   # none
```

The service does carry `DB_NAME` and `DB_USER` (both the service name), `DB_PORT = "0"` and an
empty `DB_HOST`: the foundation injects them whatever the database type (measured on
AdGuardHome_CloudRun in an earlier test). Kavita does not read them. *`database_type = "NONE"` with
`enable_cloudsql_volume = false` is proven on `App_CloudRun`; not re-run on Kavita.*

#### Watch out for

- The guard reads the form's `database_type`. Setting it to an engine would let rotation
  past its plan-time check while the foundation still provisions no database; leave
  it at `NONE`.

#### Revert

```hcl
enable_auto_password_rotation = false
```

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring jobs next to Kavita.

**You will:** add a chained pair of initialization jobs · add a nightly job that mounts the
`/kavita/config` bucket and reports its size · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Cloud Run jobs executed during deployment. Kavita requires no default init job; only provide jobs for custom data loading or migration tasks. |
| `cron_jobs` | `[]` | Yes | Recurring scheduled tasks deployed as Cloud Run jobs. (e.g., for collection snapshots or maintenance tasks). |

Kavita has **no default initialization job** — the server creates its database on first
start — so nothing needs restating. Jobs run as separate Cloud Run Jobs; they can mount the same
`storage` volume (`mount_gcs_volumes = ["storage"]`) but should only read it while the service is
running, since SQLite on GCS Fuse has no locking between the two.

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
  name = "data-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /kavita/config && ls -l /kavita/config"]
  mount_gcs_volumes = ["storage"]                         # the module's /kavita/config volume, by name
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Step 2 — Apply

Creates `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-data-size` and the scheduler
trigger, and runs the two init jobs in order. The service itself is not changed. About 5 minutes.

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
  --limit=10 --format="value(textPayload)"                       # sizes and the database file
```

Expected: both init jobs succeeded, `lab-second` after `lab-first`; the scheduler is `ENABLED`
with your cron; the manual run logs the size of the config directory and lists `kavita.db`. *Verified on
`Odoo_CloudRun`, Lab 13 job ordering and
scheduler; not re-run on Kavita.*

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- Turn the cron job into a nightly copy of the data bucket (Lab 7) with
  `image = "gcr.io/google.com/cloudsdktool/google-cloud-cli:slim"` and
  `args = ["gcloud storage cp -r gs://<storage-bucket>/* gs://<backups-bucket>/nightly/"]`
  (literal bucket names — Cloud Run does not expand `$(VAR)`). *Code only.*

#### Watch out for

- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.
- `mount_gcs_volumes` names a volume from the service's GCS volume list. The module's `storage`
  volume stays in that list when you add your own in Lab 11.
- Do not write to `/kavita/config` from a job while the service is running.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

Your jobs and the trigger are deleted.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** read Kavita's `/api/health` probes, see which probe fields are live, then add an uptime
> check and your own alert.

**You will:** read the live probes · add an uptime check on `/api/health` · add a request-volume alert ·
see which probe fields are inert.
**Time:** 20 min · **Cost:** small (uptime check) · **Prerequisites:** `support_users` (Lab 2) if
you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. Kavita exposes /api/health once fully ready. Example: &#123; enabled = true, type = "HTTP", path = "/api/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. Uses /api/health (Kavita's dedicated liveness endpoint). Do not change to /api/health — Kavita marks itself not-ready while loading large collections, causing spurious container restarts. Example: &#123; enabled = true, type = "HTTP", path = "/api/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Alternative startup probe configuration. |
| `health_check_config` | see `variables.tf` | Yes | Alternative liveness probe configuration. Uses /api/health (Kavita's dedicated liveness endpoint). |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check for the Kavita service. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

**The live probes come from `startup_probe` and `liveness_probe`**, which the Kavita
configuration hands to the foundation:

- `startup_probe` — **HTTP** `GET /api/health`, 15 s initial delay, 5 s timeout, every 10 s, up
  to 10 failures.
- `liveness_probe` — **HTTP** `GET /api/health`, 30 s initial delay, 5 s timeout, every 30 s, 3
  failures.

`startup_probe_config` and `health_check_config` are declared and forwarded but the foundation
uses the application configuration's probes instead, so changing them has no effect on the
revision. Ignore the sentence in `liveness_probe`'s description that says *"Do not change to
/api/health"* — the probe already uses `/api/health`; the sentence was copied from another
module and the path in it was replaced.

#### Step 1 — Configure

```hcl
uptime_check_config = { enabled = true, path = "/api/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "kavita-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

`min_instance_count` is already 1, so the uptime check is created (the foundation skips it on a
scale-to-zero service).

#### Step 2 — Apply

**Update**. Creates the uptime check, its failure alert (when `support_users` is set) and your
alert policy; the revision is unchanged. About 2 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A8 -E "startupProbe|livenessProbe"        # httpGet path /api/health on both
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,httpCheck.path,period)"                                  # /api/health 60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~kavita-request-volume" \
  --format="table(displayName,enabled)"
```

*Verified on `App_CloudRun`; not re-run on Kavita.*

#### Explore further

- Change `health_check_config.path` to `/nope` and apply: the revision's liveness probe still
  calls `/api/health`. That is the inert field, demonstrated.

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself, so
  an external check would fail forever while the service is healthy.
- Setting `min_instance_count = 0` (Lab 4) removes the uptime check on the next apply — a check
  against a scale-to-zero service either reports it down while it sleeps or keeps it warm.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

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

#### Explore further

- Read the administrator's password (Task 2) or a secret you created (Lab 6) and find the entry for it in Logs Explorer — data-access entries only exist with audit logging on.

#### Watch out for

- `vpc_sc_dry_run = false` on first enable can block Cloud Build, deployments and the running app at once if any identity or IP is missing from the access levels.
- With an empty `admin_ip_ranges`, VPC-SC is skipped to avoid locking administrators out.

*Verified on `App_CloudRun`, audit logging and the VPC-SC skip path; not re-run on Kavita.*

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
   manual `gcloud` edit (a manual edit would be reverted on the next apply). Keep
   `max_instance_count = 1` (Lab 4).

3. **Update the application version** by changing the version input via **Update** on the deployment details page; the wrapper image is rebuilt by Cloud Build and a new revision rolls out. See Lab 3.

4. **Manage secrets, storage, and jobs:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~kavita" --format="value(name.basename())"   # the administrator's password, plus any you added
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # …-files-export and your jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   gcloud storage du -s "gs://gcs-$SERVICE-storage"                                                   # the database and config
   ```

5. **Copy the data bucket before risky changes** (a version change, a storage change, a
   teardown) — Lab 7 shows the command. There are no database jobs to re-run.

6. **Mind regional quotas.** An always-on service holds Cloud Run CPU quota 24/7. Scale down with `min_instance_count = 0` through **Update**; never use `gcloud run services update --scaling=0`, which pins the service to zero instances permanently while still reporting `Ready`.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from the CLI or the Logs Explorer:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-data-size\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Logs Explorer filters:
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` and
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.
   Search the service's logs for `SQLITE`, `database is locked` or `malformed` — the messages a
   SQLite problem on the GCS Fuse mount would produce.

2. **Monitoring** — open the Cloud Run dashboard for the service and review request
   count, request latency (P50/P95/P99), instance count (scaling behaviour), and CPU
   / memory utilisation. The module creates CPU and memory alert policies when monitoring is configured (`support_users`, `alert_policies` or an uptime check). An **uptime check** exists only if you enabled it **and** the service keeps at least one instance warm (Lab 14); confirm it is green under Monitoring → Uptime checks, and review Alerting → Policies.

3. **Audit trail** — with `enable_audit_logging = true` (Lab 23), data-access entries for secrets and KMS appear under **Logging → Logs Explorer** with `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with the workload deployed inside
the container.

- **Revision unhealthy / service won't serve:** inspect the latest revision and its
  logs for startup errors, and confirm env vars and secrets resolved. A wrong `container_port` (it must be 5000) or a startup probe on a path the app does not serve keeps the revision from ever becoming ready, while traffic stays on the previous revision.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 with no container logs:** read the page title (Lab 5) — the app's response, Google's 404 (missing `run.invoker` or a front-end-owned path like `/healthz`), or the ingress 404 (`404 Page not found`). Check `gcloud run services get-iam-policy "$SERVICE" …` for `allUsers` before suspecting the app.
- **Your accounts and libraries are gone and only `admin` with the generated password can sign in:** `/kavita/config` is not mounted. Check the revision's volume mounts (Task 2, step 2); the usual cause is a `gcs_volumes` entry of your own named `storage` with another path (Lab 11). The data is still in `gcs-$SERVICE-storage`.
- **Revision rejected mentioning `PORT`:** an environment variable named `PORT` was added (Lab 6). Cloud Run sets it itself; remove it.
- **`database is locked` or `malformed` in the logs:** two writers on the SQLite file — check `max_instance_count = 1` and that no `traffic_split` is set (Lab 4). A large `kavita.db-wal` on its own is normal (an earlier test measured the same size on a real disk).
- **Everyone is signed out after a change:** the JWT signing key lives in `appsettings.json` under `/kavita/config`; if the mount was missing for a revision, that revision generated a new key. Restore the mount (Lab 11) and sign in again.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use `/api/health` (Lab 14). No uptime check at all: `min_instance_count` was lowered to 0 (Lab 4).
- **WAF probes still return 200:** Cloud Armor rules take 5–10 minutes to take effect after the apply (Lab 10).
- **Plan fails on IAP, the fence, or a feature combination:** read the message — these guards fire before anything is changed (Labs 2, 5, 10).
- **Image build or mirror failed:** review Cloud Build history for the failed build's
  log under Cloud Build → History. A non-existent `application_version` tag fails here.
- **403 / permission errors:** verify the runtime service account's IAM roles and
  that all referenced secrets exist in Secret Manager. With a fence on, an identity outside `fence_administrators` is denied by design.
- **`Quota exceeded` / 503 with no logs on cold start:** regional Cloud Run CPU quota is exhausted by always-on services; scale others down with `min_instance_count = 0` and wait a few minutes.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Cloud Run service,
the storage bucket **and the database in it** (`force_destroy`), any media bucket you added in
Lab 11 **with your books**, the backups bucket, Cloud Run Jobs, and Artifact Registry
images. Resources owned by **Services_GCP** (the
VPC, shared registry) are managed separately and are not removed here. Download a copy of
`gcs-$SERVICE-storage` (and your media bucket) first if you want to keep them.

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

### Kavita-specific notes for Tasks 3–6

- **Your server state is the bucket.** `gcs-$SERVICE-storage` is `/kavita/config`: `kavita.db`
  (users, libraries, reading progress) with its `-wal`/`-shm` files, `appsettings.json` (the JWT
  signing key) and the covers Kavita generates. A copy of it is a complete backup of the server,
  and deleting the deployment deletes it. Book files live wherever you mounted them (Lab 11).
- **One writer.** Keep `max_instance_count = 1` and avoid `traffic_split`; both would add a
  second instance writing the same SQLite file over GCS Fuse.
- **First access.** Sign in as `admin` with the generated password from Secret Manager (output
  `admin_password_secret`) and change it in Kavita.
- **Port 5000.** Kavita listens on 5000 (`container_port = 5000`); an explicit `PORT` variable
  is rejected by Cloud Run.
- **Upgrades.** Change `application_version` (Lab 3); the wrapper is rebuilt by Cloud Build.
  Copy the bucket first.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them. Many are declared only to mirror the foundation: `Kavita_CloudRun/main.tf` does not pass them on, so changing them has no effect — those rows say so. The `db_*_env_var_name` aliases are forwarded, but with no database they would only repeat the placeholder `DB_*` values described in Lab 12.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. (e.g., "Kavita Cloud Run: Deploy the Kavita comics/manga/ebook server on Google Cloud Run.") |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. (e.g., ['Services_GCP']) |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Metadata only. |
| `credit_cost` | `40` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. (e.g., 50) |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources in the destination project. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `enable_cloudsql_volume` | `false` | Yes | **Not forwarded — `Kavita_CloudRun/main.tf` passes `enable_cloudsql_volume = false` to the foundation whatever this is set to.** Injects a Cloud SQL Auth Proxy sidecar. Kavita does not use Cloud SQL. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Binary Authorization enforcement mode. Not referenced — setting this variable has no effect on deployment in this application module. |
| `max_revisions_to_retain` | `7` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Maximum number of Cloud Run revisions to keep. Not referenced — setting this variable has no effect on deployment in this application module. |
| `db_host_env_var_name` | `""` | Yes | Extra env var for the host — on Cloud Run this is the instance's **private IP**, not the socket path. |
| `db_user_env_var_name` | `""` | Yes | Extra env var for the user. |
| `db_name_env_var_name` | `""` | Yes | Extra env var for the database name. |
| `db_port_env_var_name` | `""` | Yes | Extra env var for the port. |
| `service_url_env_var_name` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Additional environment variable name to expose the Cloud Run service URL alongside the standard CLOUDRUN_SERVICE_URL. Leave empty to inject only CLOUDRUN_SERVICE_URL. (e.g., 'NC_PUBLIC_URL') |
| `additional_containers` | `[]` | Yes | **Not forwarded by this wrapper — the foundation default applies.** In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). Use for sidecars the app must reach over a non-HTTP/loopback protocol that Cloud Run service-to-service cannot carry, e.g. a MongoDB the app connects to at 127.0.0.1:27017. The main (ingress) container starts after every sidecar whose startup_tcp_port is set. mount_nfs mounts the shared Filestore volume (requires enable_nfs=true) at nfs_mount_path, e.g. for a database data dir. Example: [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | **Not forwarded by this wrapper — the foundation default applies.** List of supplementary Cloud Run services deployed alongside the main application. Use for sidecar patterns such as a dedicated Redis, worker, or proxy service that the main application depends on. The URL of each additional service can be injected into the main app as an environment variable using output_env_var_name. Example: [&#123; name = "worker", image = "my-worker:latest", port = 8080, output_env_var_name = "WORKER_URL" }]. |
| `application_database_name` | `"crappdb"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Name of the database to create within the Cloud SQL instance. Injected into the application as the DB_NAME environment variable. Only used when database_type is not 'NONE'. (e.g., 'app_db', 'crm_production') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"crappuser"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Username of the database user created for the application. Injected into the application as the DB_USER environment variable. Only used when database_type is not 'NONE'. (e.g., 'app_user', 'crm_svc') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `application_description` | see `variables.tf` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Brief description of the application's purpose. Populates the Cloud Run service description field and platform documentation. (e.g., 'Backend API for the mobile application') |
| `backup_file` | `"backup.sql"` | **No** | A bare **filename** — the module builds `gs://gcs-$SERVICE-backups/<file>` itself. |
| `container_build_config` | see `variables.tf` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Build configuration for Cloud Build when container_image_source is 'custom'. Specifies the Dockerfile location, build context, build arguments, and target Artifact Registry repository. Set enabled = false to skip the build step. Example: &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = "" }. |
| `container_image` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Full URI of the container image to deploy to Cloud Run. Used directly when container_image_source is 'prebuilt', or as the base image reference when mirroring. (e.g., 'us-docker.pkg.dev/cloudrun/container/hello', 'nginx:latest') |
| `container_image_source` | `"custom"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Determines how the container image is sourced. Use 'prebuilt' to deploy an existing image URI directly, or 'custom' to build the image from source using Cloud Build. (e.g., 'prebuilt' or 'custom') |
| `container_resources` | see `variables.tf` | Yes | **Not forwarded by this wrapper — the foundation default applies.** CPU and memory resource limits for the container. cpu_limit accepts millicores (e.g., '1000m' = 1 vCPU). memory_limit accepts Mi or Gi (e.g., '512Mi', '2Gi'). Requests are optional and default to the limit values. Example: &#123; cpu_limit = "1000m", memory_limit = "512Mi" }. |
| `db_password_env_var_name` | `""` | Yes | Extra env var holding the password (same secret as `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Enables installation of MySQL plugins listed in mysql_plugins after the database is provisioned. Only applies when database_type is a MySQL variant (e.g., 'MYSQL', 'MYSQL_8_4'). Not referenced in deployment resources — used for input validation only (validates that database_type is a MySQL variant when true). Plugin installation is injected from the application module configuration when this foundation module is called from a wrapper; setting this variable when deploying App_CloudRun standalone has no effect. |
| `enable_postgres_extensions` | `false` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Enables installation of PostgreSQL extensions listed in postgres_extensions after the database is provisioned. Only applies when database_type is a PostgreSQL variant (e.g., 'POSTGRES', 'POSTGRES_17'). Not referenced in deployment resources — used for input validation only (validates that database_type is a PostgreSQL variant when true). The extension list and enabled flag are injected from the application module configuration when this foundation module is called from a wrapper such as Django_CloudRun; setting this variable when deploying App_CloudRun standalone has no effect. |
| `enable_redis` | `false` | Yes | **Not forwarded — `Kavita_CloudRun/main.tf` passes `enable_redis = false` to the foundation whatever this is set to.** Kavita does not use Redis. |
| `job_execution_wait_timeout` | `900` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Maximum seconds a deployment waits for an initialization or database setup job execution to finish before it aborts. Bounds the provisioners that run jobs via `gcloud run jobs execute --wait`, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own task timeout times (max_retries + 1), plus a margin. |
| `module_writable_secret_ids` | `{}` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Secret Manager secret IDs where the workload SA needs secretVersionAdder (write) access. Set by app modules whose post-install hooks write values back to SM. Leave empty when deploying standalone. |
| `mysql_plugins` | `[]` | Yes | **Not forwarded by this wrapper — the foundation default applies.** List of MySQL plugins to install in the application database after provisioning. Requires enable_mysql_plugins = true and a MySQL database_type. Common plugins: 'audit_log' (audit logging for compliance), 'validate_password' (password strength enforcement). Verify plugin availability for your specific MySQL version in Cloud SQL before enabling. Not referenced — the plugin list is derived from the application module configuration (local.selected_module.mysql_plugins) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `network_name` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Name of the VPC network to use for this deployment. Leave empty to auto-discover a single Services_GCP-managed network. Required when more than one Services_GCP-managed network exists in the project. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Kubernetes/Cloud Run volume name used for the NFS mount. Override when a deployment requires a second NFS share with a distinct volume name. (e.g., 'nfs-data-volume', 'nfs-media-volume') |
| `postgres_extensions` | `[]` | Yes | **Not forwarded by this wrapper — the foundation default applies.** List of PostgreSQL extensions to install in the application database after provisioning via a Cloud Run job. Requires enable_postgres_extensions = true and a PostgreSQL database_type. Common extensions: 'postgis' (geospatial), 'uuid-ossp' (UUID generation), 'pg_trgm' (trigram text search), 'pgcrypto' (cryptographic functions). Not referenced — the extension list is derived from the application module configuration (local.selected_module.postgres_extensions) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `prereq_subnet_cidr_override` | `""` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Override for the inline VPC primary subnet CIDR. When empty (default), the foundation derives a unique /24 per deployment from the random deployment ID. Set to the previously-applied value (e.g., '10.200.0.0/24') on existing deployments to avoid resource replacement. |
| `redis_auth` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |
| `redis_host` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Hostname or IP address of the Redis server injected as the REDIS_HOST environment variable. Only used when enable_redis is true. Leave blank to default to the NFS server IP address. (e.g., '10.0.0.5', 'redis.internal.example.com') |
| `redis_port` | `"6379"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** TCP port of the Redis server injected as the REDIS_PORT environment variable. Only used when enable_redis is true. (e.g., '6379') |
| `sql_instance_base_name` | `"app-sql"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Base name for the inline Cloud SQL instance created when no existing instance is found. The deployment ID is appended to ensure uniqueness across deployments. (e.g., 'app-sql') |
| `sql_instance_name` | `""` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Name of an existing Cloud SQL instance to use. When set, the deployment targets this instance directly instead of auto-discovering one. Leave empty to auto-discover a Services_GCP-managed instance or use the inline instance created by this deployment. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Kavita as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, pin `application_version` and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size CPU/memory, understand why Kavita runs exactly one instance, and label the service |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of Kavita |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | See what the scheduled backup copies when there is no database, and how to copy Kavita's data out of its bucket |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | See why custom SQL scripts are refused on Kavita, which has no SQL database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Kavita with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | Read the `/kavita/config` mount back, add a media bucket mounted beside it as a library folder, and prove the data survives a new revision |
| Lab 12 — Database Backend | Understand Kavita's "no database" configuration and the plan-time guards that keep it consistent |
| Lab 13 — Jobs & Scheduled Tasks | Add your own chained initialization jobs and a scheduled job that reports the size of the data mount |
| Lab 14 — Observability & Health | Read Kavita's `/api/health` probes, see which probe fields are live, and add an uptime check and a custom alert |
| Lab 23 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
