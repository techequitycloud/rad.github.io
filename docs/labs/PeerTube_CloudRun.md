---
title: "PeerTube on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy PeerTube on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# PeerTube on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/PeerTube_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 40–50 minutes, most of it waiting for the first
deploy; each feature lab 10–40 minutes; every lab end to end about 7–8 hours.

PeerTube is an open-source video hosting platform that federates over ActivityPub: channels,
videos and comments on one instance can be followed and watched from other PeerTube instances.
The **PeerTube on Cloud Run** module deploys it as a Cloud Run v2 service (gen2) listening on port
9000, backed by Cloud SQL for PostgreSQL 15. It is a thin wrapper: the PeerTube-specific pieces
come from the shared PeerTube application configuration —

- a **custom image** built from `chocobozzz/peertube` (tag `v9.0.1` when `application_version`
  is `latest`). Its entrypoint copies the platform's `REDIS_HOST`/`REDIS_PORT`/`REDIS_AUTH` into
  PeerTube's own `PEERTUBE_REDIS_*` names, derives PeerTube's public hostname from the service URL
  when `host` is empty, waits for PostgreSQL, and then hands over to the image's own entrypoint,
  which starts PeerTube as the `peertube` user (uid 999). PeerTube creates its schema and the
  `root` administrator itself on first boot;
- the **`db-init` job**, which creates the database role and database and the two extensions
  PeerTube needs, `pg_trgm` and `unaccent`;
- **four generated secrets** — `PEERTUBE_SECRET`, the `root` password `PT_INITIAL_ROOT_PASSWORD`,
  and an HMAC access key and secret for a dedicated storage service account (`pt-store-…`);
- **two buckets**: `gcs-$SERVICE-videos`, which PeerTube writes through its S3-compatible
  object-storage client (web videos, streaming playlists, originals, captions and user exports
  under separate prefixes) and which is **public** so browsers fetch video files straight from it;
  and `gcs-$SERVICE-data`, mounted with GCS Fuse at `/data` for PeerTube's local state (plugins, logs).

Everything else — networking, secrets, jobs, backups, security and monitoring — comes from the
App_CloudRun foundation. Two wiring choices matter throughout the lab:

- **Redis is mandatory.** PeerTube's job queue (transcoding, federation delivery, notifications)
  runs on Redis and has no in-memory fallback. With `redis_host` empty the foundation points
  `REDIS_HOST` at the `Services_GCP` NFS server VM, which also runs Redis. This wrapper never
  mounts NFS itself (`enable_nfs` is fixed to `false` in its `main.tf`), so a deploy needs a
  `Services_GCP` NFS server in the project or an explicit `redis_host`.
- **The database is reached over TCP, not the socket.** The wrapper hands PeerTube the instance's
  private IP as `PEERTUBE_DB_HOSTNAME` and turns on TLS without certificate verification
  (`PEERTUBE_DB_SSL = "true"`, `PEERTUBE_DATABASE_SSL_SETTINGS_REJECT_UNAUTHORIZED = "false"`);
  the Cloud SQL socket is still mounted at `/cloudsql` but PeerTube does not use it.

`cpu_always_allocated` defaults to `true`, because the job queue works between requests. Live
streaming cannot work on Cloud Run at all: RTMP ingest is raw TCP on ports 1935/1936, and a
Cloud Run service routes one HTTP port. (`PeerTube_GKE` has the ports in the pod but does not
expose them either.)

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not
PeerTube's video features. It is many labs in one: everyone deploys and verifies a baseline, then
you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  the first sign-in. Everyone does this.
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
| Task 1 | 1 | Deploy PeerTube with defaults, sign in as the `root` administrator, and find every resource it created | 30–40 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run PeerTube as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Pin the PeerTube image tag and trace the new build and revision, and decide `host` and the `root` email before real content exists | 15–20 min | No | Custom `host` only: a domain you control |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory for transcoding, remove cold starts, see why the job queue needs always-allocated CPU, and split traffic between revisions | 30–40 min | Yes (always-on instance) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL, put Google sign-in in front of PeerTube, and give PeerTube an SMTP server | 15–30 min | No | IAP: an OAuth consent screen; SMTP: a mail provider |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reschedule the database backup, take one on demand, and see which file a restore actually reads | 20–30 min | Low | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Stage ordered SQL scripts in a bucket and have the module run them against the PeerTube database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 10](#lab-10--cloud-armor--cdn-group-10) | 10 | Front the service with a Global HTTPS Load Balancer, Cloud Armor WAF and CDN, and watch an XSS probe get blocked | 30–40 min | **Yes** (load balancer, policy) | None (custom domain optional: needs DNS) |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Add a bucket and a GCS Fuse mount without losing PeerTube's `/data` mount, and see where videos really go | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Find PeerTube's database and credentials, see which settings really name them, and run an automatic password rotation end to end | 30–40 min | Low | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own chained initialization job and a scheduled job that checks PeerTube answers | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read PeerTube's probes, create an uptime check on `/api/v1/config`, and add a custom alert policy | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | See the Redis variables PeerTube's job queue depends on, and how setting `redis_auth` changes them | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy PeerTube from the RAD platform, sign in as its `root` administrator, and locate every
  resource it provisions.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Recognise the settings this module shows but does not use.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, Cloud SQL networking, Artifact Registry,
  and shared service accounts this module depends on). You do not need to deploy
  this yourself first — the platform automatically detects whether it already
  exists in the target project and provisions it before this module if not (see
  Task 1). This module also needs its **NFS server VM**, because that VM runs the
  Redis that PeerTube's job queue uses (see the Overview).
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **PeerTube (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

   If you already own the domain PeerTube will live on, read Lab 3 before deploying: `host` is
   written into every federated object the first time real content exists.

2. The platform builds the PeerTube image in Cloud Build, creates the database password and the
   PeerTube secrets, the storage service account and its HMAC key, the `videos` and `data`
   buckets, runs the `db-init` job (role, database, `pg_trgm`, `unaccent`) and starts the
   service. On first start PeerTube creates its schema and the `root` account before it serves.
   First deploys take roughly **20–35 minutes** (Cloud SQL and the image build dominate; both are
   skipped when `Services_GCP` already provides the database and the image is cached). In a
   project RAD created for you, the apply also lifts the folder's public-access-prevention policy
   for this project and waits 90 seconds before making the `videos` bucket public.

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~peertube" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~${SERVICE}$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

The baseline with defaults: 2 vCPU / 2 GiB, CPU always allocated, scale to zero
(`min_instance_count = 0`), one instance at most, a TCP startup probe on port 9000 (allowing up
to about five minutes for first boot) and an HTTP liveness probe on `/api/v1/config`, the Cloud
SQL socket mounted at `/cloudsql` (unused by PeerTube), `gcs-$SERVICE-data` mounted at `/data`,
and three buckets: `gcs-$SERVICE-data`, `gcs-$SERVICE-videos` and the foundation's
`gcs-$SERVICE-backups`. No NFS volume is mounted.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. Select an existing project on the RAD platform or enter the ID of an external GCP project. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm PeerTube is up. `/api/v1/config` is public, unauthenticated, and is the path both
   probes use:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/config"   # expect 200
   curl -s "$SERVICE_URL/api/v1/config" | head -c 400; echo               # PeerTube's instance config as JSON
   ```

   In the 2026-08-12 record (GKE variant, same image) this path answered **200** from the
   Service and through the Gateway.

2. Find the hostname PeerTube believes it lives at. With `host` empty the entrypoint derives it
   from the foundation's `CLOUDRUN_SERVICE_URL` and logs the result:

   ```bash
   gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"derived from platform service URL\"" \
     --project="$PROJECT" --limit=1 --format="value(textPayload)"
   ```

   Expected: `PEERTUBE_WEBSERVER_HOSTNAME not set — derived from platform service URL: <service>-<project-number>.<region>.run.app`.
   That form of the URL can differ from
   `$SERVICE_URL`; both reach the same service, but PeerTube builds every link and federation
   address from the derived one, so use it in the browser.

3. Read the `root` password and sign in:

   ```bash
   ROOT_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~peertube-root-password" \
     --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ROOT_SECRET" --project="$PROJECT"
   ```

   Open `https://<derived hostname>/login` and sign in as **`root`** with that password. PeerTube
   reads `PT_INITIAL_ROOT_PASSWORD` only on the first boot, when no user exists yet; after that
   the password lives in PeerTube's database, so change it in PeerTube, not in Secret Manager.
   The account's email is `admin_email` (default `admin@example.com`; Lab 3).

4. See what else the baseline created:

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~peertube" --format="value(name)"
   # …-peertube-app-secret, …-root-password, …-s3-access-key, …-s3-secret-key, plus the DB password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   gcloud storage managed-folders get-iam-policy "gs://gcs-$SERVICE-videos/web-videos/" --format=json | grep -A4 allUsers
   # roles/storage.legacyObjectReader for allUsers: anyone who has a file's address can read it, nobody can list
   curl -s -o /dev/null -w "%{http_code}\n" "https://storage.googleapis.com/gcs-$SERVICE-videos"   # expect 403
   ```

   **Some folders of the `videos` bucket are public by design** (videos, playlists,
   captions, pictures, torrents): PeerTube's player fetches these files straight from it.
   Whoever learns a file's address can read it, also of a video marked private in PeerTube. Original
   uploads, data exports and unfinished uploads are private. **Never rotate `PEERTUBE_SECRET` casually**: it signs
   PeerTube's tokens, and replacing it signs everyone out.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> PeerTube as its own least-privilege service account inside a shared project.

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
resource_labels              = { environment = "lab", team = "video" } # lowercase keys/values
dedicated_service_account_id = "peertube-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: peertube-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~peertube-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# PeerTube still works under the new identity (secrets, database, /data mount)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/config"   # expect 200
```

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- Read the secret's IAM policy to see the per-secret grant:
  `gcloud secrets get-iam-policy "$MASTER_SECRET" --project="$PROJECT"`.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves PeerTube back to the shared account.
- The dedicated account and its project roles **are deleted on destroy** (it is app-scoped); the
  tenant-shared account is not.
- `support_users` are real IAM grants on the project, not just email recipients.
- PeerTube's object storage does not use the runtime account at all: it signs requests with
  the HMAC key of its own storage account (`pt-store-…`), which this lab does not change.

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

> **Objective:** version PeerTube deliberately, trace a version change through to a new image and
> revision, and settle PeerTube's public identity before real content exists.

**You will:** pin `application_version` and watch a new build and revision roll out · see which
naming fields this module actually uses · read how `host`, `admin_email`, registration and live
streaming reach PeerTube.
**Time:** 15–20 min · **Cost:** none · **Prerequisites / external setup:** a custom `host` needs a
domain you control and a route to the service (Lab 10).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"peertube"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and Secret Manager secrets. Must be lowercase and contain no spaces. (e.g., 'peertube', 'peertube-prod') |
| `display_name` | `"PeerTube"` | Yes | Human-readable name for the application. Shown in the platform UI, Cloud Run console, and monitoring dashboards. (e.g., 'PeerTube', 'PeerTube Production') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. Populates the Cloud Run service description field and platform documentation. (e.g., 'PeerTube - Federated Video Hosting Platform') |
| `application_version` | `"latest"` | Yes | PeerTube release to run, as an exact tag of its image. 'latest' means the tested release 'v9.0.1', so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. A moving tag such as 'production' follows every new release without a test and is not recommended. |
| `host` | `""` | Yes | Public domain PeerTube will be reachable on (bare hostname, no scheme — e.g. 'videos.example.com'). Baked into every local ActivityPub actor/object URI the first time the server boots with real data, and IMMUTABLE after: PeerTube detects a domain mismatch at boot and won't federate correctly until the operator runs its `update-host` maintenance script. Leave empty to let the entrypoint derive it from Cloud Run's own predicted service URL at container start — works out of the box on a fresh deploy. Override with a real custom domain before production use. |
| `admin_email` | `"admin@example.com"` | Yes | Email address assigned to the auto-created 'root' administrator account on first boot. |
| `enable_open_registration` | `false` | Yes | Allow new users to sign themselves up. Defaults to false — enable deliberately for a public instance. |
| `enable_live_streaming` | `false` | Yes | Enable PeerTube's RTMP/RTMPS live-streaming ingest. RTMP is a raw TCP protocol on ports 1935/1936, not HTTP — Cloud Run Services route only a single HTTP(S) container port and can NEVER expose it, so this has NO effect on this (CloudRun) variant regardless of value; use PeerTube_GKE for live streaming. Forwarded here only for schema symmetry. |

**What each setting really does in this module.**

- `application_version` is the `chocobozzz/peertube` tag the image is built from (the
  `PEERTUBE_VERSION` build argument). `latest` resolves to the exact release `v9.0.1`; any other
  value is used as written (for example `v7.2.1`).
- `display_name` and `description` are **not used**. The wrapper passes them on, but the
  foundation takes the display name from the PeerTube configuration, which sets it to
  `application_name` (`peertube`), and the PeerTube configuration declares `description` without
  using it, so the service description stays empty. The instance name visitors see is set in
  PeerTube's own administration pages.
- `host` becomes `PEERTUBE_WEBSERVER_HOSTNAME`. Empty means the entrypoint derives it from the
  service URL at every start (Task 2). PeerTube writes this hostname into every local
  ActivityPub actor and object, so **decide it before real content exists**: changing it later
  needs PeerTube's own `update-host` maintenance script. The wrapper always sets
  `PEERTUBE_WEBSERVER_HTTPS = "true"` and port 443.
- `admin_email` becomes `PEERTUBE_ADMIN_EMAIL`, the `root` account's address. PeerTube applies it
  when it creates `root` on first boot.
- `enable_open_registration` becomes `PEERTUBE_SIGNUP_ENABLED`.
- `enable_live_streaming` becomes `PEERTUBE_LIVE_ENABLED`, but it **cannot work on Cloud Run**:
  RTMP ingest needs TCP ports 1935/1936, and a Cloud Run service exposes one HTTP port.

#### Step 1 — Configure

```hcl
application_version      = "<a PeerTube release tag>"   # e.g. a tag published for chocobozzz/peertube; was "latest"
enable_open_registration = true                          # lets visitors create accounts
# host                   = "videos.<your-domain>"        # only before real content, and once that host reaches this service
```

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build and creates a new revision;
on its first start PeerTube applies its own database migrations. Nothing is destroyed. A change
to `enable_open_registration` alone creates a new revision without a build.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# The image the revision runs, and the build that produced it
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# What PeerTube was told
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" \
  | grep -A1 -E "PEERTUBE_WEBSERVER_HOSTNAME|PEERTUBE_SIGNUP_ENABLED|PEERTUBE_ADMIN_EMAIL|PEERTUBE_LIVE_ENABLED"
```

Expect a new image reference (or digest), a new revision at 100%, `PEERTUBE_SIGNUP_ENABLED`
`"true"`, and an empty `PEERTUBE_WEBSERVER_HOSTNAME` unless you set `host`. Open the PeerTube login
page: a **Create an account** link now appears. Your videos and channels are still there: they
live in Cloud SQL and the buckets, not in the revision.

#### Explore further

- Re-apply with the *same* version: no new build or revision is created — a rebuild needs a
  version change.
- With `latest` the image is tagged `v9.0.1`. The image **digest** of the revision confirms it
  (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Set `enable_live_streaming = true`: the variable reaches the revision, and PeerTube shows live
  options, but no stream can arrive — there is no RTMP port.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded
  in every resource name; a change creates a new service, database, buckets and secrets —
  including a new `root` password and HMAC key — and orphans the old ones.
- **Set `host` only to a name that already reaches this service, and before real content
  exists.** After that, a change leaves every existing federated object pointing at the old name.
- Changing `admin_email` after the first boot changes the variable, not the `root` account: the
  account already exists. Change the address in PeerTube.
- A downgrade is not supported by PeerTube's migrations; take a backup (Lab 7) before moving
  `application_version` in either direction.

#### Revert

```hcl
application_version      = "latest"
enable_open_registration = false
```

Moving back to `latest` triggers another build.

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size PeerTube for the work it does, remove cold starts, see why its job queue
> needs CPU between requests, and roll out safely with traffic splitting.

**You will:** raise CPU/memory · keep a warm instance · tag and split traffic between revisions ·
see which runtime fields are live.
**Time:** 30–40 min · **Cost:** yes — `min_instance_count = 1` with always-allocated CPU bills
an instance around the clock (2 vCPU by default) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only (secrets, storage, IAM) without deploying the PeerTube application container. Useful for staged rollouts or infrastructure-first workflows. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Use 'custom' (default) to build a modified PeerTube image from source using Cloud Build (including configuration scripts), or 'prebuilt' to deploy the official image directly. (e.g., 'prebuilt' or 'custom') |
| `container_image` | `""` | Yes | Full URI of the container image to deploy to Cloud Run. When container_image_source is 'custom', leave blank to use the built-in PeerTube image. Override when deploying a custom or mirrored image. (e.g., 'us-docker.pkg.dev/my-project/my-repo/peertube:latest') |
| `container_build_config` | see `variables.tf` | Yes | Build configuration for Cloud Build when container_image_source is 'custom'. Specifies the Dockerfile location, build context, build arguments, and target Artifact Registry repository. Set enabled = false to skip the build step. Example: &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = "peertube", build_args = &#123;}, artifact_repo_name = "" }. |
| `cpu_limit` | `"2000m"` | Yes | CPU limit allocated to each container instance. Specified in millicores (e.g., '1000m' = 1 vCPU) or whole numbers (e.g., '2'). PeerTube's own FAQ recommends up to 8 vCPU when transcoding runs co-located with the server; this default is deliberately conservative for demo/light (VOD-focused) use — raise substantially for real transcoding load, or prefer PeerTube_GKE. (e.g., '4000m') |
| `memory_limit` | `"2Gi"` | Yes | Memory limit allocated to each container instance. Specified in Mi or Gi (e.g., '512Mi', '2Gi'). PeerTube's own FAQ recommends up to 8Gi when transcoding runs co-located with the server; raise for real load. (e.g., '4Gi') |
| `cpu_always_allocated` | `true` | Yes | When true, CPU is allocated at all times (cpu_idle=false, instance-based billing). Defaulted to TRUE for PeerTube: transcoding, federation delivery, and notifications all run through an in-process BullMQ/Redis job queue that is NOT tied to any single inbound HTTP request — under request-based billing, CPU throttles to near-zero between requests and a transcode job can stall or never finish (same background-worker rationale as n8n/Kestra). Set false only if you disable local transcoding entirely (e.g. offload to PeerTube remote runners) and serve view/browse traffic only. |
| `min_instance_count` | `0` | Yes | Minimum number of Cloud Run container instances to keep running at all times. Set to 0 to enable scale-to-zero (instances shut down when idle, reducing cost). Set to 1 or more to eliminate cold starts. (e.g., 0, 1) |
| `max_instance_count` | `1` | Yes | Maximum number of Cloud Run container instances allowed to run concurrently. Acts as a cost ceiling and prevents runaway scaling. Must be greater than or equal to min_instance_count. (e.g., 8, 20) |
| `container_port` | `9000` | Yes | TCP port that the PeerTube application listens on inside the container. Cloud Run routes incoming HTTP traffic to this port. Must match the port PeerTube binds to (PEERTUBE_LISTEN_PORT). Defaults to 9000. (e.g., 9000) |
| `execution_environment` | `"gen2"` | Yes | `gen2` is required for NFS and GCS Fuse; `gen1` with either is rejected at plan. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds that Cloud Run allows for a single request to complete before returning a 504 timeout. Increase for long-running PeerTube operations such as large asset uploads or batch processing. Valid range: 0–3600. (e.g., 300) |
| `enable_cloudsql_volume` | `true` | Yes | Mounts the Cloud SQL instance on the Cloud Run service as a volume exposing a Unix domain socket (at the cloudsql_volume_mount_path), enabling secure socket connections to Cloud SQL. Required when the application connects to Cloud SQL via a socket path. Defaults to true: with a direct-IP TCP connection the entrypoint uses sslmode=require, and the current PeerTube/Prisma(pg) client now VERIFIES the server cert there, which fails against private-IP Cloud SQL's untrusted CA ('unable to verify the first certificate' — every query 500s). The Auth Proxy socket avoids this (proxy does the mTLS; the app uses sslmode=disable). Disable only for a direct-IP TCP connection you know presents a verifiable cert. |
| `service_annotations` | `{}` | Yes | Custom Kubernetes-style annotations applied to the Cloud Run service resource. Use for advanced Cloud Run configuration not exposed as a first-class Terraform attribute. (e.g., &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. These are in addition to resource_labels and can be used for service-level cost attribution or operational grouping. (e.g., &#123; category = "production", tier = "frontend" }) |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. Each entry assigns a percentage of traffic to a specific revision or the latest revision. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. Example: [&#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 90 }, &#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "app-00002", percent = 10 }]. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for standard HTTP/1.1 (default for most applications) or 'h2c' for HTTP/2 cleartext when the application supports it. (e.g., 'http1' or 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. The application's database configuration must reference this path when using socket-based connections. Only used when enable_cloudsql_volume is true. (e.g., '/cloudsql') |
| `enable_image_mirroring` | `true` | Yes | Mirrors the PeerTube container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits and improve pull reliability in production environments. Disable only if the image is already available in a private registry. |

**Module-specific notes.** `container_build_config` overrides the PeerTube configuration's own
build settings only for keys you set to a non-empty value; the default (`enabled = true`, context
`peertube`) keeps the module's Dockerfile, which adds the entrypoint described in the Overview.
`container_image_source = "prebuilt"` would deploy the upstream image without that entrypoint, so
PeerTube would get no Redis host and no derived public hostname — keep `custom`. `container_port`
must stay `9000`: the PeerTube configuration also sets `PEERTUBE_LISTEN_PORT` from it.

#### Step 1 — Configure

```hcl
cpu_limit            = "4000m"   # transcoding runs inside this container
memory_limit         = "4Gi"
cpu_always_allocated = true      # the job queue (transcoding, federation) runs between requests
min_instance_count   = 1         # no cold starts; queued jobs keep running while nobody browses
max_instance_count   = 1
timeout_seconds      = 900       # long uploads
service_labels       = { tier = "video" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Expected: `cpu: 4000m` (or `'4'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'false'` (always-allocated), `timeoutSeconds: 900`, plus your label and
annotation. Then confirm an instance stays warm: wait 20 minutes without traffic and time a
request — it should answer quickly instead of paying PeerTube's start-up.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/config"
```

#### Explore further

- **Traffic splitting / canary.** List revisions, then send 10 % to the newest and keep 90 % on
  the previous one, with a stable tag for each:

  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" --limit=2
  ```

  ```hcl
  max_instance_count = 2   # two revisions serve at once during a split
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Verify with `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"`;
  each tag gets its own URL. Entries that do not sum to 100, or a REVISION entry without
  `revision`, fail the plan. PeerTube builds its links from its own hostname, so pages opened
  through a tag URL link back to the main one.
- **Request-based CPU.** Set `cpu_always_allocated = false`: CPU is throttled between requests,
  so a transcode or a federation delivery queued after an upload can slow down or stall. This has
  not been measured on this module; the module's own description recommends `false` only when
  transcoding is offloaded to PeerTube remote runners.
- Try `min_instance_count = 3` with `max_instance_count = 2` to see the plan-time validation.

#### Watch out for

- **More than one instance has not been tested.** Each instance runs its own job-queue workers
  against the shared Redis and mounts the same `/data` bucket through GCS Fuse; keep
  `max_instance_count = 1` outside a canary.
- `container_port` must stay 9000.
- `min_instance_count = 1` is what makes the uptime check in Lab 14 possible; returning to 0
  removes it.
- With `min_instance_count = 0` the instance is reaped about 15 minutes after the last request,
  and from then on nothing processes the job queue until someone visits again.

#### Revert

```hcl
cpu_limit            = "2000m"
memory_limit         = "2Gi"
cpu_always_allocated = true
min_instance_count   = 0
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Reverting creates one more revision and stops the always-on billing.

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach PeerTube's `run.app` URL, require a Google
> sign-in before anyone sees PeerTube, and give PeerTube a mail server.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails · read how the SMTP settings reach PeerTube.
**Time:** 15 min (ingress/egress); +15 min for IAP or SMTP · **Cost:** none · **Prerequisites /
external setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in
the Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on
new projects. A brand cannot be deleted once created. SMTP needs an account with a mail
provider.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | `all`, `internal`, `internal-and-cloud-load-balancing`. Forced to the last when Cloud Armor/CDN is on (Lab 17). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | `PRIVATE_RANGES_ONLY` or `ALL_TRAFFIC` through the VPC (and its Cloud NAT). |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access the PeerTube application. Uses Cloud Run's native IAP integration — no load balancer required. When enabled, configure iap_authorized_users and iap_authorized_groups to grant access. Recommended for internal or admin-facing deployments. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access to the application through IAP. Only applies when enable_iap is true. Use the format 'user:email@example.com' or 'serviceAccount:sa@project.iam.gserviceaccount.com'. Users must have a Google account. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access to the application through IAP. Only applies when enable_iap is true. Use the format 'group:name@example.com'. Preferred over individual users for team-level access management. At least one of iap_authorized_users or iap_authorized_groups must be specified when IAP is enabled. (e.g., ['group:engineering@example.com']) |
| `smtp_host` | `""` | Yes | Hostname of the SMTP server used for outgoing email (e.g. 'smtp.gmail.com', 'smtp.sendgrid.net', 'smtp.mailgun.org'). Enables email verification, password-reset, and notification email; a non-empty value also provisions the smtp-password secret and injects the PEERTUBE_SMTP_* env vars. Defaults to "" (disabled) — set deliberately along with smtp_user, since PeerTube's own SMTP transport requires a real, working credential once enabled. |
| `smtp_port` | `587` | Yes | TCP port of the SMTP server. Use 587 for STARTTLS (recommended) or 465 for implicit TLS. Only used when smtp_host is set. |
| `smtp_user` | `""` | Yes | SMTP authentication username. Often the same as the sender email address. Only used when smtp_host is set. |
| `smtp_password` | `""` | Yes | SMTP authentication password. If left empty, an auto-generated random value is stored in Secret Manager. Supply an explicit value to use an existing SMTP credential (e.g. an API key or app password). Treated as sensitive. |
| `smtp_secure_enabled` | `false` | Yes | Enable implicit TLS on the SMTP connection. Set to true when smtp_port is 465. Leave false for port 587 (STARTTLS is negotiated automatically). |
| `mail_from` | `""` | Yes | Sender email address shown in all outgoing PeerTube emails (e.g. 'noreply@videos.example.com'). Only used when smtp_host is set; defaults to noreply@&lt;host> when left empty. |

**The SMTP settings are PeerTube's, and they are all-or-nothing on `smtp_host`.** With `smtp_host`
empty (the default) the module sets no mail variables at all. With it set, PeerTube receives
`PEERTUBE_SMTP_HOSTNAME`, `_PORT`, `_USERNAME`, `_TLS` (from `smtp_secure_enabled`) and `_FROM`
(`mail_from`, or `noreply@<host>` when empty — `noreply@example.com` while `host` is empty), and
`PEERTUBE_SMTP_PASSWORD` as a secret reference. `smtp_password` empty does **not** mean "no
password": the module then generates a random one, which your provider will reject.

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
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/api/v1/config` returns 200.

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/config"`
  now returns **403**, while a browser signed in as an authorised user reaches PeerTube.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave PeerTube reachable by
  nobody.
- **SMTP** (needs a mail provider; not tested on this module):

  ```hcl
  smtp_host           = "smtp.<your-provider>"
  smtp_port           = 587
  smtp_user           = "<smtp-user>"
  smtp_password       = "<smtp-password>"   # stored in Secret Manager, injected as PEERTUBE_SMTP_PASSWORD
  smtp_secure_enabled = false               # true for implicit TLS on port 465
  mail_from           = "noreply@<your-domain>"
  ```

  Read back `gcloud run services describe … --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 PEERTUBE_SMTP`:
  the five plain variables and `PEERTUBE_SMTP_PASSWORD` as a secret reference. Then use
  PeerTube's password-reset form for `root` and check the mailbox.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends PeerTube's outbound calls (federation, SMTP) through
  Cloud NAT. Check the service still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; PeerTube's own 404 page =
  wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- **IAP closes PeerTube to the Fediverse.** Other instances fetch actors and videos from this
  service without a Google identity, so federation stops while IAP is on. Video files in the
  public `videos` bucket stay readable either way: IAP does not cover the bucket.

#### Revert

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
smtp_host             = ""
```

Disabling IAP restores the public invoker binding. Clearing `smtp_host` removes the mail
variables and the SMTP password secret.

---

### Lab 6 — Environment Variables & Secrets (Group 6)

> **Objective:** deliver configuration and credentials to the container the right way, and see the module protect a credential you put in the wrong place.

**You will:** add plain environment variables · reference an existing Secret Manager secret · watch a credential-named plain variable get converted into a secret · add a custom service annotation and service labels.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** create one secret (Step 1).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | see `variables.tf` | Yes | Plain-text environment variables injected into the Cloud Run revision at runtime. Use for non-sensitive PeerTube configuration such as SMTP settings, feature flags, or API endpoints. For sensitive values use secret_environment_variables instead. (e.g., &#123; EMAIL_SMTP_HOST = "smtp.example.com", EMAIL_SMTP_PORT = "587" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables into the Cloud Run revision. Map of environment variable name to Secret Manager secret name. The secret value is resolved at runtime; the plaintext is never stored in Terraform state. (e.g., &#123; API_KEY = "my-api-key-secret", DB_PASSWORD = "peertube-db-password" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Configures a Pub/Sub notification to alert when rotation is due. Specified as a duration in seconds with an 's' suffix. Set to null to disable rotation notifications. (e.g., '2592000s' for 30 days, '7776000s' for 90 days) |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created or updated before proceeding with dependent operations. Allows Secret Manager global replication to complete before the application attempts to read the secret value. Increase if deployments fail with secret not found errors. Valid range: 0–300. (e.g., 30) |

Keys you add to `environment_variables` are merged over the PeerTube configuration's own variables, so a key
such as `PEERTUBE_SIGNUP_ENABLED` here overrides what the module computed.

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
**Time:** 20–30 min · **Cost:** low (bucket storage) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression defining when the automated database and NFS backup job runs. Uses standard Unix cron format in UTC. Leave empty to disable scheduled backups. (e.g., '0 2 * * *' for daily at 02:00 UTC, '0 */6 * * *' for every 6 hours) |
| `backup_retention_days` | `7` | Yes | Days the backup job keeps its archives in `gcs-$SERVICE-backups`: after a new backup is complete it removes older ones and keeps the newest three. Not a bucket lifecycle rule. |
| `enable_backup_import` | `false` | **No** | Runs `$SERVICE-backup-import` during the apply to restore `backup_file`. With `database_type = "NONE"` it runs `$SERVICE-files-import` instead, which restores the files of a site that has a folder on the shared disk or a bucket of its own, and is rejected at plan when the site has neither. |
| `backup_source` | `"gcs"` | **No** | Source system from which the backup file is retrieved for import. Use 'gcs' to import from a Cloud Storage path, or 'gdrive' to import from a Google Drive file ID. GCS is recommended for production due to better security and performance. Only used when enable_backup_import is true. |
| `backup_format` | `"sql"` | Yes | Format of the backup file to be imported. Use 'auto' to detect the format automatically from the file extension. For GCS sources, all formats are supported. For Google Drive sources, use 'sql', 'tar', or 'zip'. Only used when enable_backup_import is true. (e.g., 'sql', 'gz', 'tar') |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

**`backup_file` is the file a restore reads**, as a bare file name inside the module's backups
bucket. `enable_backup_import = true` restores `gs://gcs-$SERVICE-backups/<backup_file>` (default
`backup.sql`); nothing stages that file for PeerTube, so you must upload your dump under that name
first (see *Explore further*). The backup covers the **database only**: video files in
`gcs-$SERVICE-videos` and PeerTube's local state in `gcs-$SERVICE-data` are not in it.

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
- **Restoring (read from the code, not run on this module).** A backup goes only into an **empty** database; on a site that has data the import stops and changes nothing. So make a second deployment with another `application_name` and `deploy_application = false`, and copy the backup file into its backups bucket. Then update that deployment with `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (the file name only) and `backup_format = "auto"`. Check the result, then set `enable_backup_import = false`. PeerTube applies any newer migrations on its next start.
- To keep the videos too, copy the bucket: `gcloud storage cp -r "gs://gcs-$SERVICE-videos/*" gs://<your-archive-bucket>/`.

#### Watch out for

- A database restored without the matching `videos` and `data` bucket contents gives a PeerTube
  that lists videos whose files are missing.
- Turning `enable_backup_import` on without uploading the file first gives an import job with no
  file to read, and the apply fails with it.

#### Revert

```hcl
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
| `enable_cloud_deploy` | `false` | Yes | Switches the CI/CD pipeline from direct Cloud Build deployments to a managed Google Cloud Deploy pipeline with defined promotion stages. Enables controlled progressive delivery with optional approvals between stages. When enabled, Cloud Build creates a Cloud Deploy release deploying to dev automatically; promote to staging and prod via the Cloud Console or 'gcloud deploy releases promote'. Requires enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | Yes | Ordered list of promotion stages for the Cloud Deploy delivery pipeline. Each stage creates a Cloud Deploy target and associated Cloud Run service. Stage names become Skaffold profile names and must be unique. Set require_approval = true to enforce manual sign-off before promotion. Only used when enable_cloud_deploy is true. Default pipeline: dev → staging → prod (prod requires approval). Example: [&#123; name = "dev", require_approval = false, auto_promote = true }, &#123; name = "prod", require_approval = true }]. |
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

> **Objective:** run your own ordered SQL scripts against the PeerTube database as part of a deployment.

**You will:** stage two interdependent scripts in a bucket · run them through the module's job · prove they ran in lexicographic order with the app user's privileges.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket for the scripts. This lab uses the module's backups bucket, `gcs-$SERVICE-backups`, which always exists.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs job `$SERVICE-custom-sql`, executing every `.sql` under the path in lexicographic order. Requires a bucket, a path and a database (plan-time checks). |
| `custom_sql_scripts_bucket` | `""` | Yes | Name of the GCS bucket containing the SQL scripts to execute against the database (without the gs:// prefix). The Cloud Run service account must have read access to this bucket. Required when enable_custom_sql_scripts is true. (e.g., 'my-sql-scripts-bucket') |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket from which SQL scripts are synchronised and executed. All .sql files found under this prefix are run in lexicographic order. Name scripts with numeric prefixes to control execution order (e.g., '001_schema.sql', '002_data.sql'). Required when enable_custom_sql_scripts is true. (e.g., 'scripts/init/', 'migrations/v2/') |
| `custom_sql_scripts_use_root` | `false` | Yes | `true` runs as the instance's root user instead of the app user. |
| `nfs_instance_name` | `""` | Yes | Target a specific NFS VM instead of auto-discovery. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for an inline NFS VM (standalone mode only). Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**`nfs_instance_name` and `nfs_instance_base_name`** are also in this group. This wrapper never
mounts NFS, but the foundation still discovers the `Services_GCP` NFS server VM by these names,
and that VM's IP is what `REDIS_HOST` falls back to (Lab 21). Leave both at their defaults on a
`Services_GCP` foundation; naming a VM that does not exist leaves PeerTube without Redis.

#### Step 1 — Configure

Stage two scripts where the second depends on the first, so the wrong order would fail loudly.
They use their own table and do not touch PeerTube's tables:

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

- `pg_trgm` and `unaccent` already exist in this database (Lab 12); add `03-ext.sql` with `CREATE EXTENSION IF NOT EXISTS pg_trgm;` and it is a no-op either way.
- Set `enable_custom_sql_scripts = true` with an empty path and read the plan-time error (an empty prefix would silently run nothing).

#### Watch out for

- Every `.sql` under the prefix runs, on every apply where the job executes — write idempotent scripts (`IF NOT EXISTS`).
- Do not edit PeerTube's own tables this way: its migrations own that schema.
- `use_root = true` runs arbitrary SQL with instance-wide privileges on a **shared** instance.

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket/path; apply. Delete the staged files: `gcloud storage rm "gs://gcs-$SERVICE-backups/sqlscripts/**"`. The `lab_order` table stays in the database.

---

### Lab 10 — Cloud Armor & CDN (Group 10)

> **Objective:** put a Global HTTPS Load Balancer with a Cloud Armor WAF and CDN in front of the service, and prove the WAF blocks attacks.

**You will:** see the CDN-without-Armor guard fire · provision the LB, policy and a zero-config nip.io certificate · confirm the policy is attached and CDN is on · watch an XSS probe turn into a 403 · see the direct `run.app` URL closed.
**Time:** 30–40 min (certificate issuance takes 10–30 min) · **Cost:** **yes** — forwarding rules, a global IP and the Cloud Armor policy bill while they exist · **Prerequisites / external setup:** none; a custom domain is optional and needs DNS control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor Web Application Firewall (WAF) security policy on the application load balancer. Provides protection against common web attacks including OWASP Top 10 threats, DDoS mitigation, and IP allowlist/denylist controls. Requires a load balancer to be configured. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted to bypass certain network restrictions for administrative access. Use to allowlist office or VPN IP ranges for direct access to the Cloud Run service or Cloud SQL. (e.g., ['203.0.113.0/24', '198.51.100.0/24']) |
| `application_domains` | `[]` | Yes | List of custom domain names to associate with the Cloud Armor Load Balancer. The module provisions Google-managed SSL certificates for each domain. DNS must be configured to point to the load balancer IP before certificates can be provisioned. Only used when enable_cloud_armor is true. (e.g., ['app.example.com', 'www.example.com']) |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer to cache static assets and API responses at Google's edge locations. Reduces latency for end users and offloads traffic from the Cloud Run service. Only used when enable_cloud_armor is true. |

#### Step 1 — Configure

1. *(Guard check.)* Submit `enable_cdn = true` alone: the plan fails — there is no load balancer to attach CDN to.
2. Set:

```hcl
enable_cloud_armor = true
enable_cdn         = true
admin_ip_ranges    = ["203.0.113.0/24"]   # a SPECIFIC trusted range (documentation range here) — never 0.0.0.0/0
# application_domains = ["app.<your-domain>"]   # optional: then add a DNS A record to the LB IP
```

#### Step 2 — Apply

**Update**. Creates about 17 resources (~5–8 min). The service's ingress changes, so the `run.app` URL closes.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
export LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
export LB_HOST="${LB_IP//./-}.nip.io"
echo "https://$LB_HOST"

# 1. Policy exists and 2. is ATTACHED to the backend; 3. CDN is on
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="yaml(securityPolicy,enableCDN)"                         # expect …/$SERVICE-waf-policy, enableCDN: true
# 4. Rules: admin allow at 100, WAF 1000–1003, rate-based ban at 2000, default allow last
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules.priority,rules.action,rules.match.config.srcIpRanges)"

# Certificate status (PROVISIONING until it is ACTIVE)
gcloud compute ssl-certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.status)"

# Through the LB (once the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/v1/config"   # expect 200
curl -s -o /dev/null -w "direct run.app: %{http_code}\n" "$SERVICE_URL/"   # expect 404 (ingress)
```

Then test the WAF. Allow **5–10 minutes after the apply** for rules to take effect:

```bash
curl -s -o /dev/null -w "XSS:  %{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E"   # expect 403
curl -s -o /dev/null -w "SQLi: %{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27%3D%271"          # expect 403
curl -s -o /dev/null -w "OK:   %{http_code}\n" "https://$LB_HOST/api/v1/config"                         # expect 200
```

A 200 from PeerTube through the LB proves the chain — LB → Cloud Armor → serverless NEG → Cloud Run. Backend health checks are not supported for serverless NEGs, so the HTTP response is the only signal.

#### Explore further

- `curl -sI "http://$LB_HOST/"` returns a redirect to `https://$LB_HOST/` — host-preserving. Calling by bare IP gives a certificate mismatch; always use the nip.io host.
- **PeerTube still believes it lives at the `run.app` URL**, which the LB has just closed:
  with `host` empty, its hostname comes from the service URL (Task 2). Pages through the LB
  therefore link to an address that now returns 404, and federation breaks. Serving PeerTube
  through the LB means setting `host` (Lab 3) to the LB host or your domain — before real
  content exists, because `host` is written into every federated object.
- Behind the LB, `X-Forwarded-For` carries your IP followed by the LB's addition; only the
  **rightmost** entry is trustworthy. PeerTube is configured to trust proxy headers only from
  loopback, link-local and private ranges.
- Video files are served from the public `videos` bucket, not through this LB, so CDN and the
  WAF do not cover them.

#### Watch out for

- Do not leave a request to the direct `run.app` URL as your health signal — it is closed by design once the LB is on.
- A custom domain's certificate stays `PROVISIONING` until its DNS A record points at `$LB_IP`.
- Never put `0.0.0.0/0` in `admin_ip_ranges`; it exempts everyone from the WAF.

#### Revert

```hcl
enable_cdn         = false
enable_cloud_armor = false
admin_ip_ranges    = []
```

The LB, certificate, IP and policy are destroyed and ingress returns to your `ingress_settings` value (`all`), reopening the `run.app` URL. If you used a custom domain, remove its DNS record yourself.

---

### Lab 11 — Cloud Storage & NFS (Group 11)

> **Objective:** add a bucket and a GCS Fuse mount without losing PeerTube's own `/data` mount,
> and see where PeerTube keeps videos and its local state.

**You will:** add a bucket · add a second GCS Fuse mount beside the module's `data`
mount · read both PeerTube buckets back.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised in the reference test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Master switch for `storage_buckets`. |
| `storage_buckets` | see `variables.tf` | **No** | List of GCS buckets to provision for the application. Each entry defines a bucket with a name suffix (appended to the project and app name), storage class, versioning, lifecycle rules, and access controls. Only used when create_cloud_storage is true. Example: [&#123; name_suffix = "data", location = "US", storage_class = "STANDARD", force_destroy = true, versioning_enabled = false, public_access_prevention = "enforced" }]. |
| `nfs_mount_path` | `"/mnt/nfs"` | Yes | Filesystem path inside the container where the NFS volume is mounted. PeerTube will read and write shared files to this path. Only used when enable_nfs is true. (e.g., '/mnt/nfs', '/mnt', '/data') |
| `gcs_volumes` | `[]` | Yes | List of GCS buckets to mount as filesystem volumes inside the container using GCS Fuse. Each entry specifies the bucket name, container mount path, and optional mount options. Requires gen2 execution environment. Example: [&#123; name = "assets", bucket_name = "my-assets-bucket", mount_path = "/peertube/uploads", readonly = false }]. |
| `manage_storage_kms_iam` | `false` | **No** | Creates the project CMEK key ring/`storage-key` if absent and grants the service account encrypt/decrypt on it. |
| `enable_artifact_registry_cmek` | `false` | **No** | Creates an Artifact Registry KMS key and grants the registry service identity. **[External]** in the sense that it changes project KMS state. |
| `enable_gcs_storage_volume` | `true` | Yes | Mount the 'data' GCS bucket via FUSE at /data. PeerTube's local (non-object-storage) state — plugins, logs, tmp/cache — always lives under /data regardless of whether object storage is enabled for video content, so this should normally stay true. |

**Where PeerTube keeps its data.** Three places, none of them NFS:

- **Cloud SQL** — users, channels, video metadata, comments, federation state.
- **`gcs-$SERVICE-videos`** — videos, pictures and the other files, written by PeerTube's
  S3-compatible client through GCS's XML API with the storage account's HMAC key, each kind in a
  folder of its own. The folders that players fetch from are public, and the bucket has a CORS
  rule for them.
- **`gcs-$SERVICE-data`**, mounted with GCS Fuse at `/data` while `enable_gcs_storage_volume =
  true` (the default) — plugins and logs.
  The mount sets `uid=999,gid=999`, PeerTube's user. With `enable_gcs_storage_volume = false`
  that state lands on the container's own disk and is lost on every new revision.

`enable_nfs` is not on the form here and the wrapper fixes it to `false`, so **`nfs_mount_path`
does nothing on this module** (its description says PeerTube reads and writes shared files there;
nothing is mounted).

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the extra mount
]
gcs_volumes = [
  # A new mount; bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-media` and rolls a new revision with the extra volume. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# expect gcs-$SERVICE-data, gcs-$SERVICE-videos, gcs-$SERVICE-media and gcs-$SERVICE-backups
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-data at /data, gcs-$SERVICE-media at /mnt/gcs-media, and /cloudsql
```

Then read PeerTube's two buckets:

```bash
gcloud storage ls "gs://gcs-$SERVICE-data/"      # PeerTube's local-state directories (for example logs/)
gcloud storage ls "gs://gcs-$SERVICE-videos/"    # empty until a video is uploaded
```

Upload a short video in PeerTube (signed in as `root`), wait for it to finish processing, and
list `gcs-$SERVICE-videos` again: objects appear under the prefixes above. Then force a new
revision and play the video again:

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

The video and its thumbnail still load, because neither lives in the revision. (The next
**Update** removes the `LAB_RESTART` variable again; that is harmless.) This upload-and-replay
check has not been run on this module; the layout above is read from the module's code.

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Watch out for

- **Do not name a `gcs_volumes` entry `data`.** Your entries are added to the module's own `/data`
  mount, and only an entry with that name replaces it. With another path, or without the `uid`/`gid`
  options, PeerTube cannot keep its local state there.
- **Do not restate `videos` in `storage_buckets`.** Your entry wins over the module's, and the
  variable's default `public_access_prevention = "enforced"` would then block the public grant
  PeerTube's player depends on.
- Removing an entry you added to `storage_buckets` deletes that bucket and its contents
  (`force_destroy` defaults to true). `data` and `videos` also come from the PeerTube
  configuration, so leaving them out of your list does not remove them.
- PeerTube's local state on GCS Fuse is fine for one instance; more than one instance writing
  the same `/data` has not been tested (Lab 4).

#### Revert

```hcl
storage_buckets = [{ name_suffix = "data", location = "" }]
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-media` and returns `/data` to the module's own mount.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** find PeerTube's database identity, see which settings really name it, and rotate its password automatically without breaking PeerTube.

**You will:** read the database name, user and host PeerTube receives · confirm which variables
are inert · read back the two extensions · enable automatic password rotation and run it end to
end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `db_name` | `"peertube"` | Yes | Name of the PostgreSQL database to create within the Cloud SQL instance. Injected into the PeerTube application as PEERTUBE_DB_NAME. — renaming requires manual data migration. (e.g., 'peertube', 'peertube_prod') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"peertube"` | Yes | Username of the database user created for the PeerTube application. Injected into the application as PEERTUBE_DB_USERNAME. The password is auto-generated, stored in Secret Manager, and injected as PEERTUBE_DB_PASSWORD. (e.g., 'peertube', 'peertube_svc') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_type` | `"POSTGRES_15"` | Yes | Database type: MYSQL, POSTGRES, SQLSERVER (or specific versions like MYSQL_8_0, POSTGRES_15). (e.g., 'MYSQL' or 'POSTGRES') |
| `database_password_length` | `32` | **No** | Length of the generated password (16–64). Changing it on a running deployment breaks database login — see *Watch out for*. |
| `sql_instance_name` | `""` | Yes | Target a specific instance instead of discovery. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for an inline instance (standalone only). |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job using Cloud Run and Eventarc. When enabled, the database password is rotated on the schedule defined by secret_rotation_period, and the new value is propagated to the application via Secret Manager. Requires secret_rotation_period to be set. |
| `rotation_propagation_delay_sec` | `90` | Yes | Number of seconds to wait after a database password rotation event before restarting the Cloud Run service to pick up the new secret value. Allows Secret Manager replication to complete before the application reconnects. (e.g., 90) |
| `enable_postgres_extensions` | `true` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions after the database is provisioned. PeerTube's production install guide requires pg_trgm and unaccent to exist before first boot (PeerTube does not create them itself) — defaults to true, forwarded to PeerTube_Common. |
| `postgres_extensions` | `["pg_trgm", "unaccent"]` | Yes | List of PostgreSQL extensions to install in the application database after provisioning. Requires enable_postgres_extensions = true. PeerTube requires pg_trgm (trigram text search) and unaccent (accent-insensitive search) — forwarded to PeerTube_Common, which pre-creates them as the postgres superuser via db-init.sh. |

**`db_name` and `db_user` do not name anything.** Their descriptions say they are injected as
`PEERTUBE_DB_NAME` and `PEERTUBE_DB_USERNAME`. The foundation always creates the database and
user under names derived from the service name (`$SERVICE`, hyphens become underscores) and
injects those. The wrapper hands them to PeerTube under PeerTube's own names: `PEERTUBE_DB_HOSTNAME`
(the instance's **private IP**), `PEERTUBE_DB_PORT`, `PEERTUBE_DB_USERNAME`, `PEERTUBE_DB_NAME`
and `PEERTUBE_DB_PASSWORD`. Those names are fixed in `main.tf`; the `db_*_env_var_name`
variables in the Appendix do not change them.

**`enable_postgres_extensions` and `postgres_extensions`** (default `pg_trgm`, `unaccent`) drive
the foundation's `$SERVICE-db-extensions` job. PeerTube's own `db-init` script creates the same
two extensions as well, so they exist even if you switch the foundation job off. Keep
`database_type` on PostgreSQL: PeerTube supports nothing else.

#### Step 1 — Configure

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Step 2 — Apply

**Update**. Adds the rotation job, a dispatcher service, an Eventarc trigger and a dedicated
rotator service account (~4 min).

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; the `db-extensions` job is *verified on `Wikijs_CloudRun`* (2026-11-18 representative run). This step was not re-run on this module.

```bash
# The database identity the revision uses
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" \
  | grep -A2 -E "DB_HOST|PEERTUBE_DB_|PEERTUBE_DATABASE_SSL"
```

Expect `DB_HOST = /cloudsql/<project>:<region>:<instance>` but `PEERTUBE_DB_HOSTNAME = <private IP>`. **They disagree on purpose**: PeerTube connects over TCP to the private IP, so the wrapper
sets `PEERTUBE_DB_SSL = "true"` and `PEERTUBE_DATABASE_SSL_SETTINGS_REJECT_UNAUTHORIZED =
"false"` (Cloud SQL's certificate carries no IP name to verify). `PEERTUBE_DB_NAME` and
`PEERTUBE_DB_USERNAME` equal the service name with underscores; `PEERTUBE_DB_PASSWORD` is a
secret reference. The extensions job ran too:

```bash
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-extensions\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -i -E "extension|pg_trgm|unaccent"
```

Now rotate the password end to end:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Expect a rotation-complete line, a new `ENABLED` version and the previous one `DISABLED` (kept
for rollback). Instances read the password at start-up, so force a fresh instance (apply an
**Update** with a harmless change such as `environment_variables = { ROTATION_CHECK = "1" }`),
then sign in to PeerTube and open **My library**: that page reads the database. Check the
revision log for connection errors:

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 | grep -i -E "password authentication|ECONNREFUSED|sequelize"
```

Rotation also runs on its own schedule: `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Explore further

- Set `db_name = "labdb"` and apply: no `labdb` database appears
  (`gcloud sql databases list --instance=<instance> --project="$PROJECT"`) and `PEERTUBE_DB_NAME`
  is unchanged.
- Read the extensions in **Cloud SQL Studio** (database `$SERVICE` with underscores, user the
  same, password from `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`):
  `SELECT extname FROM pg_extension;` lists `pg_trgm` and `unaccent`.

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** It writes a
  new password to Secret Manager while the database still holds the old one. Recover by
  re-running the idempotent database job:
  `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`.
  Use `enable_auto_password_rotation` to change passwords.
- **Do not change `database_type`.** PeerTube runs on PostgreSQL only.
- `enable_cloudsql_volume` (Lab 4) does not change how PeerTube connects: it always uses the
  private IP. Its description, which mentions a Prisma client and `sslmode`, does not describe
  this module.

#### Revert

Set `enable_auto_password_rotation = false` and apply. The rotation job, dispatcher, trigger and
rotator account are removed; the database keeps the most recent password, which matches the
latest secret version.

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring jobs around PeerTube without losing the
> module's essential `db-init` job.

**You will:** chain your own job after the built-in `db-init` job · add a scheduled job that
checks PeerTube answers · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during or after deployment to initialise the application. Common uses include database schema migrations, seed data loading, and asset compilation. Each job runs sequentially in the order listed unless depends_on_jobs is specified. Set execute_on_apply = true to run the job on every Terraform apply. Example: [&#123; name = "db-migrate", image = "peertube/peertube:latest", command = ["npx", "peertube", "database", "migrate:latest"], execute_on_apply = true }]. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs triggered by Cloud Scheduler. Each entry defines the job container, schedule in cron format, resource limits, and optional NFS or GCS volume mounts. Set paused = true to disable a job without removing it. Example: [&#123; name = "cache-purge", schedule = "0 */4 * * *", image = "peertube/peertube:latest", command = ["npx", "peertube", "cache", "clear"] }]. |

The module's only default job is `db-init`; your own jobs run next to it. PeerTube runs its own schema
migrations inside the service at start-up, so there is no separate migrate job.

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
cron_jobs = [{
  name = "peertube-ping", schedule = "17 * * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -fsS -o /dev/null <service-url>/api/v1/config && echo peertube-ok"]   # paste $SERVICE_URL
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Step 2 — Apply

Creates `$SERVICE-lab-marker`, `$SERVICE-peertube-ping` and its scheduler trigger, and runs the
init chain in order. About 5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-peertube-ping-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-peertube-ping-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-peertube-ping\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # peertube-ok
```

Expected: each init job succeeded in chain order (`lab-marker` completes after `db-init`), the
scheduler is `ENABLED` with your cron, and the manual run logs `peertube-ok`. The `db-init` log
ends with `DB Init complete.`.

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- A request from the hourly ping also wakes a scale-to-zero instance, which then works through
  any queued jobs. That is a side effect, not a substitute for `min_instance_count = 1` (Lab 4).

#### Watch out for

- Jobs you list in `initialization_jobs` run **alongside** the built-in `db-init`. A job with the same name **replaces** the built-in one, so it must do the same work.
- A relative `script_path` is resolved from the foundation's directory (`modules/App_CloudRun`),
  which is why the `db-init` in the example points at `../PeerTube_Common/…`.
- Init jobs bypass PeerTube's container entrypoint; they are plain containers with your command.
- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

The module's default `db-init` comes back; your jobs and the trigger are deleted.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** understand how PeerTube's probes are set up, get an uptime check that pages you,
> and add your own metric alert.

**You will:** read the live probes · see which probe variables are live · create an uptime check
on `/api/v1/config` · add a request-volume alert.
**Time:** 20 min · **Cost:** small (uptime check; an always-on instance is required — see
below) · **Prerequisites:** `min_instance_count >= 1` (Lab 4) for the uptime check, and
`support_users` (Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe, which determines when the PeerTube container is ready to receive traffic after starting. Cloud Run will not route requests to the instance until this probe succeeds. Example: &#123; enabled = true, path = "/api/v1/config", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 15, failure_threshold = 20 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe, which periodically checks whether the running PeerTube container is healthy. If the probe fails failure_threshold consecutive times, Cloud Run restarts the container. Uses PeerTube's public, unauthenticated '/api/v1/config' endpoint. Example: &#123; enabled = true, path = "/api/v1/config", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | App_CloudRun-standard startup probe configuration passed directly to the Cloud Run service. Controls the service-level startup probe independently of the PeerTube-specific `startup_probe` variable (which is passed to PeerTube_Common and configures the application container probe). Tune `startup_probe` for PeerTube-specific probe behaviour; use this variable only for low-level Cloud Run service probe overrides. Example: &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 0, timeout_seconds = 240, period_seconds = 240, failure_threshold = 1 }. |
| `health_check_config` | see `variables.tf` | Yes | App_CloudRun-standard liveness probe configuration passed directly to the Cloud Run service. Controls the service-level liveness probe independently of the PeerTube-specific `liveness_probe` variable (which is passed to PeerTube_Common and configures the application container probe). Tune `liveness_probe` for PeerTube-specific probe behaviour; use this variable only for low-level Cloud Run service probe overrides. Example: &#123; enabled = true, type = "HTTP", path = "/api/v2/health", initial_delay_seconds = 0, timeout_seconds = 1, period_seconds = 10, failure_threshold = 3 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check that periodically sends HTTP requests to the PeerTube application from multiple global locations. Triggers an alert if the endpoint becomes unreachable. The check_interval and timeout values must be specified in seconds with an 's' suffix. Example: &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

**Which probe settings are live.** `startup_probe` and `liveness_probe` reach the service.
`startup_probe_config` and `health_check_config` are **not used**: the foundation takes its probes
from the PeerTube configuration, which carries `startup_probe` and `liveness_probe`. The startup
probe is **TCP** on port 9000 (30 s delay, every 15 s, up to 20 failures — about five and a half
minutes), because PeerTube migrates its schema and creates `root` before it serves HTTP cleanly.
The liveness probe is **HTTP** on `/api/v1/config`, PeerTube's public configuration endpoint,
every 30 s after a 60 s delay.

#### Step 1 — Configure

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/api/v1/config", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "peertube-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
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
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: a `startupProbe` with `tcpSocket` and a `livenessProbe` with `httpGet` on
`/api/v1/config`; an uptime check `$SERVICE-uptime-check` on `/api/v1/config` against the service
host (or the load-balancer hostname if Lab 10 is applied); a policy
`$SERVICE-peertube-request-volume`. In the Console, **Monitoring → Uptime checks** shows the
check passing from several regions within a few minutes.

#### Explore further

- Set `min_instance_count = 0` and re-apply: the uptime check is removed. That is deliberate — a
  check against a scale-to-zero service either reports it down while it sleeps or keeps it warm
  and silently bills it as always-on.
- Edit `startup_probe_config` and watch nothing change on the revision — confirming which fields
  are live.

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself.
- Do not switch the startup probe to HTTP with a short delay: on first boot PeerTube is
  migrating its schema and creating `root`.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** see the Redis variables PeerTube's job queue depends on, and how setting a password changes them.

**You will:** read the injected Redis variables · see how the entrypoint hands them to PeerTube ·
set `redis_auth` and observe what is added and what is removed.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `true` | **No** | Enables Redis as PeerTube's BullMQ job-queue backend. Redis is MANDATORY for PeerTube (transcoding, federation delivery, notifications all run through BullMQ) — PeerTube has no in-memory fallback. When true and no redis_host is provided, the module defaults to using the NFS server IP as the Redis host. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server used by PeerTube's BullMQ job queue. Leave blank to default to the NFS server IP when enable_redis is true. Override with an external Redis host such as a Memorystore instance. (e.g., '10.0.0.5', 'redis.example.internal') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. Must match the port configured on the Redis instance. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**Redis is mandatory for PeerTube** — transcoding, federation delivery and notifications all run
through its Redis-backed queue, with no in-memory fallback. Keep `enable_redis = true`; it is not
update-safe. With `redis_host` empty, `REDIS_HOST` is the `Services_GCP` NFS server VM's IP (this
wrapper mounts no NFS, but the VM still runs Redis). PeerTube does not read `REDIS_URL`: the
entrypoint copies `REDIS_HOST`, `REDIS_PORT` and `REDIS_AUTH` into `PEERTUBE_REDIS_HOSTNAME`,
`PEERTUBE_REDIS_PORT` and `PEERTUBE_REDIS_AUTH` at start-up, so `redis_auth` withdrawing
`REDIS_URL` does not affect it.

#### Step 1 — Configure

```hcl
enable_redis = true
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
# the shared Redis has no password, so PeerTube now fails to authenticate: revert straight away
```

#### Step 2 — Apply

**Update**. Creates the Redis auth secret and a new revision (~2 min).

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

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

#### Explore further

- In a project with no discoverable NFS server and `redis_host` empty, the plan fails, because
  there is no host to fall back to. This wrapper always passes `enable_nfs = false`, so on this
  module that is the only way the guard can be met.
- Watch the revision log after the apply: PeerTube cannot use a password the server does not
  expect, so its queue errors until you revert.

#### Watch out for

- An app that reads only `REDIS_URL` loses its Redis configuration the moment you set `redis_auth`; such an app must build the URL itself from `REDIS_HOST`, `REDIS_PORT` and `REDIS_AUTH`.
- `redis_port` and `redis_auth` describe the server; they do not change it. Setting them wrong yields an app that cannot connect while the deploy succeeds.
- Set `enable_redis = false` for apps that do not use Redis.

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
admin_ip_ranges      = ["<your-admin-cidr>"]   # Group 17 variable; VPC-SC skips when empty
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
- **Job queue errors / Redis connection refused:** `REDIS_HOST` must reach the shared NFS VM's Redis; check `redis_host` and `redis_auth` (Lab 21).
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use `/api/v1/config` (Lab 14). No uptime check at all: the service scales to zero.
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
| Lab 6 | Secret `lab-api-key` you created | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 9 | Local `01-create.sql` / `02-insert.sql` files (the bucket copies go with the bucket) | delete locally |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 22 | A VPC-SC access policy reused from the organisation | org-owned; not removed |
| Task 1 | In a project RAD created for you, the project-level override of `storage.publicAccessPrevention` | removed by the destroy itself |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### PeerTube-specific notes for Tasks 3–6

- **Upgrading PeerTube.** Pin `application_version` to a release tag (Lab 3). The image is
  rebuilt from that tag and PeerTube applies its migrations on the first start of the new
  revision. Take a backup first (Lab 7): a migration cannot be undone by rolling the revision
  back.
- **Revision never becomes ready.** Read the revision log first. `Waiting for database...` that
  ends in `Database connection timeout` means PostgreSQL is unreachable on the private IP. An
  error naming Redis means the NFS/Redis VM is not running or `redis_host` is wrong (Lab 21).
- **Links or federation point at the wrong host.** PeerTube's hostname comes from `host`, or from
  the service URL when `host` is empty (Task 2). After Lab 10 closes the `run.app` URL, set
  `host` deliberately; after real content exists, a change needs PeerTube's `update-host`
  maintenance script.
- **Video upload or playback fails with an access error.** The storage account needs
  `roles/storage.objectAdmin` on `gcs-$SERVICE-videos` (writes) and `allUsers` needs
  `roles/storage.legacyObjectReader` on its folders (playback):
  `gcloud storage managed-folders get-iam-policy "gs://gcs-$SERVICE-videos/web-videos/"`. Also check
  `gcloud storage buckets describe "gs://gcs-$SERVICE-videos" --format="value(iamConfiguration.publicAccessPrevention)"`
  is `inherited`, not `enforced`.
- **Live streaming does nothing.** Expected on Cloud Run (Lab 3); use `PeerTube_GKE`.
- **Tear-down.** Deleting the deployment drops the PeerTube database and **both buckets with
  every video** (`force_destroy` is on). Export the database (Lab 7) and copy
  `gcs-$SERVICE-videos` and `gcs-$SERVICE-data` first if you may need them. Running both
  `PeerTube_CloudRun` and `PeerTube_GKE` in one RAD-created project shares one project-level
  policy override: destroying either removes it for both.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them. Two notes specific to this module:
the `db_*_env_var_name` and `service_url_env_var_name` rows are **not used** — `main.tf` fixes the
database aliases to PeerTube's `PEERTUBE_DB_*` names and sets no service-URL alias; and
`enable_nfs` is **not used** either — `main.tf` passes `false` to the foundation whatever its
value.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. (e.g., "PeerTube: Deploy PeerTube federated video hosting on Google Cloud Run with managed PostgreSQL, Redis, and S3-compatible Cloud Storage.") |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. (e.g., 'https://docs.radmodules.dev/docs/modules/PeerTube_CloudRun') |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Used by the platform to enforce deployment ordering. Metadata only. (e.g., ['Services_GCP']) |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Used for documentation and platform service visibility. Metadata only. (e.g., ["Cloud Run", "Cloud SQL (PostgreSQL 15)", "Artifact Registry"]) |
| `credit_cost` | `110` | **No** | Number of platform credits consumed when this module is deployed. Used by the platform billing system. Metadata only. (e.g., 100) |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. If true, users must have sufficient credits to deploy this module. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Set to true to make it publicly listed in the catalogue; false restricts it to authorised users only. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources in the destination project. Needs the Editor role and the few admin roles that RAD's set-up script grants in the target project; Owner is not required. Override this with a project-specific service account for production deployments. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `max_revisions_to_retain` | `7` | Yes | Maximum number of Cloud Run revisions to keep after each deployment. Older revisions beyond this limit are automatically deleted. Revisions actively serving traffic are never deleted. Set to 0 to disable pruning. (e.g., 7) Not referenced — setting this variable has no effect on deployment in this application module. |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for the Binary Authorization policy. Use 'ALWAYS_ALLOW' (default) for initial setup, 'REQUIRE_ATTESTATION' to enforce signed images, or 'ALWAYS_DENY' for lockdown. Only used when enable_binary_authorization is true and Services_GCP has not pre-configured the policy. Not referenced — setting this variable has no effect on deployment in this application module. |
| `enable_nfs` | `false` | Yes | Provisions a shared network folder (NFS) and mounts it into the Cloud Run service as a shared persistent volume. Use for PeerTube file storage such as uploaded assets and media. When enabled, configure the container mount path using nfs_mount_path. Requires gen2 execution environment. |
| `db_host_env_var_name` | `""` | Yes | Extra env var for the host — on Cloud Run this is the instance's **private IP**, not the socket path. |
| `db_user_env_var_name` | `""` | Yes | Extra env var for the user. |
| `db_name_env_var_name` | `""` | Yes | Extra env var for the database name. |
| `db_port_env_var_name` | `""` | Yes | Extra env var for the port. |
| `service_url_env_var_name` | `""` | Yes | Extra env var for the service URL (`CLOUDRUN_SERVICE_URL`). |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry for this deployment. Acts as a safety net — images beyond this count are eligible for deletion by other cleanup policies but are not deleted independently. Only applies to the inline-created repository and is scoped to this deployment's images by package name. Set to 0 to disable the retention guard. (e.g., 7) Not referenced — setting this variable has no effect on deployment in this application module. |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images (dangling layers and intermediate build artefacts) from the inline-created Artifact Registry repository. Only affects images scoped to this deployment's application name — other images in the same repository are not touched. (e.g., true) Not referenced — setting this variable has no effect on deployment in this application module.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion from the inline-created Artifact Registry repository. Images within the max_images_to_retain count are always kept regardless of age. Only affects images scoped to this deployment's application name — other images in the same repository are not touched. Set to 0 to disable age-based deletion. (e.g., 30) Not referenced — setting this variable has no effect on deployment in this application module.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `additional_containers` | `[]` | Yes | In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). Use for sidecars the app must reach over a non-HTTP/loopback protocol that Cloud Run service-to-service cannot carry, e.g. a MongoDB the app connects to at 127.0.0.1:27017. The main (ingress) container starts after every sidecar whose startup_tcp_port is set. mount_nfs mounts the shared Filestore volume (requires enable_nfs=true) at nfs_mount_path, e.g. for a database data dir. Example: [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | Separate Cloud Run services named `$SERVICE-<name>`. Their URL is injected into the main container as `<NAME>_URL` (or `output_env_var_name`). Default ingress is internal-only. |
| `application_database_name` | `"crappdb"` | Yes | **Inert.** The database is always named after `$SERVICE` (hyphens → underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inert.** The user is always named after `$SERVICE`. |
| `application_description` | see `variables.tf` | Yes | Description recorded on the Cloud Run service. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Human-readable name for the platform UI and dashboards. |
| `container_resources` | see `variables.tf` | Yes | CPU/memory limits (optional `cpu_request`, `mem_request`). |
| `db_password_env_var_name` | `""` | Yes | Extra env var holding the password (same secret as `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Yes | Same as above for MySQL plugins. |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts (discovery scripts, image mirroring, NFS setup, etc.). Required for cross-project deployments where the Terraform runner does not have direct project permissions. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for an initialization or database setup job execution to finish before it aborts. Bounds the provisioners that run jobs via `gcloud run jobs execute --wait`, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own task timeout times (max_retries + 1), plus a margin. |
| `guardrails_admin_identity_email` | `""` | **No** | Service account to impersonate for the project-level storage.publicAccessPrevention override only (see provider-auth.tf). Leave blank to skip that override entirely. The caller must already hold roles/iam.serviceAccountTokenCreator on this identity. (e.g., 'rad-guardrails-admin@host-project.iam.gserviceaccount.com') |
| `is_self_serve_project` | `false` | **No** | Whether this deployment's project is a RAD-managed self-serve GCP project. Server-injected; never set this manually. |
| `module_writable_secret_ids` | `{}` | Yes | Secret Manager secret IDs where the workload SA needs secretVersionAdder (write) access. Set by app modules whose post-install hooks write values back to SM. Leave empty when deploying standalone. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install in the application database after provisioning. Requires enable_mysql_plugins = true and a MySQL database_type. Common plugins: 'audit_log' (audit logging for compliance), 'validate_password' (password strength enforcement). Verify plugin availability for your specific MySQL version in Cloud SQL before enabling. Not referenced — the plugin list is derived from the application module configuration (local.selected_module.mysql_plugins) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `network_name` | `""` | Yes | VPC to attach to; empty = discover the `Services_GCP` network. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name used on the revision. |
| `prereq_subnet_cidr_override` | `""` | **No** | Primary subnet CIDR of the **inline** VPC (standalone mode only). Empty = a unique /24 derived per deployment. Ignored on a `Services_GCP` foundation, so this lab does not change it. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run PeerTube as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Pin the PeerTube image tag and trace the new build and revision, and decide `host` and the `root` email before real content exists |
| Lab 4 — Runtime & Scaling | Size CPU/memory for transcoding, remove cold starts, see why the job queue needs always-allocated CPU, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL, put Google sign-in in front of PeerTube, and give PeerTube an SMTP server |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | Reschedule the database backup, take one on demand, and see which file a restore actually reads |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against the PeerTube database |
| Lab 10 — Cloud Armor & CDN | Front the service with a Global HTTPS Load Balancer, Cloud Armor WAF and CDN, and watch an XSS probe get blocked |
| Lab 11 — Cloud Storage & NFS | Add a bucket and a GCS Fuse mount without losing PeerTube's `/data` mount, and see where videos really go |
| Lab 12 — Database Backend | Find PeerTube's database and credentials, see which settings really name them, and run an automatic password rotation end to end |
| Lab 13 — Jobs & Scheduled Tasks | Add your own chained initialization job and a scheduled job that checks PeerTube answers |
| Lab 14 — Observability & Health | Read PeerTube's probes, create an uptime check on `/api/v1/config`, and add a custom alert policy |
| Lab 21 — Redis Cache | See the Redis variables PeerTube's job queue depends on, and how setting `redis_auth` changes them |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
