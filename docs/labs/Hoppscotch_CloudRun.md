---
title: "Hoppscotch on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Hoppscotch on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Hoppscotch on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Hoppscotch_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 20–30 minutes, most of it waiting for the first
deploy and its image build; each feature lab 5–40 minutes; every lab end to end about 6–7 hours.

Hoppscotch is an open-source API development tool — a browser-based client for composing and
sending REST, GraphQL and WebSocket requests. The **Hoppscotch on Cloud Run** module deploys
**only the Hoppscotch web front end**: a thin custom image built by Cloud Build from
`Hoppscotch_Common/scripts/Dockerfile`, which is just
`FROM hoppscotch/hoppscotch-frontend:<HOPPSCOTCH_VERSION>` plus `EXPOSE 3000`, run as a Cloud Run
v2 service (gen2) on port 3000. There is **no Hoppscotch backend, no admin dashboard, no
database, no Redis, no secret and no initialization job**. The all-in-one `hoppscotch/hoppscotch`
image is deliberately not used: it bundles the NestJS backend, which needs a database
(`Hoppscotch_Common/scripts/Dockerfile`).

What that means in practice:

- **Composing and sending requests works as deployed** — it all runs in your browser.
  Collections, environments and history are kept in the browser's own storage, so they belong to
  that browser, not to the deployment.
- **Backend features do not work**: sign-in, team workspaces, history sync and shortcodes. With no
  backend the browser console logs a backend connection error; that is expected.
- **The front end is pointed at itself.** The Hoppscotch configuration sets four `VITE_*`
  variables from the service's own URL — `VITE_BASE_URL`, `VITE_BACKEND_API_URL` (`…/v1`),
  `VITE_BACKEND_GQL_URL` (`…/graphql`) and `VITE_BACKEND_WS_URL` (`wss://…/graphql`). Cloud Run
  never expands `$(VAR)` references, so the wrapper computes the URL itself as
  `https://<service>-<project-number>.<region>.run.app`. Without these, the app falls back to
  Hoppscotch's own cloud (`api.hoppscotch.io`) and keeps a reconnecting WebSocket open to it.

It is a thin wrapper: the Hoppscotch-specific pieces (the build, port 3000, the `VITE_*` values,
the probes on `/`) come from the shared Hoppscotch application configuration, and everything else
— networking, storage, jobs, security and monitoring — comes from the App_CloudRun foundation.

> **Hoppscotch has no login in this deployment.** Anyone who can reach the URL can use it. The
> default `ingress_settings = "all"` makes it public. Requests are sent from the visitor's own
> browser, not from Cloud Run, so the service is not an open proxy — but use Google sign-in
> (Lab 5) if only your team should reach it.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not about
API testing. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  that the front end talks to its own origin and not to Hoppscotch's cloud. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. The backup, custom SQL and database groups have
  nothing to act on because there is no database; their labs explain why.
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
| Task 1 | 1 | Deploy Hoppscotch with defaults, open it, prove it talks to its own origin, and find every resource it created | 20–30 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Hoppscotch as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, remove cold starts, run several instances and split traffic between revisions | 30–40 min | Yes (always-on instance) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL and put Google sign-in in front of an app that has no login of its own | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | See why the database backup has nothing to back up here, and what a user's Hoppscotch data really is | 10 min | No | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | See why custom SQL scripts have nothing to run against on Hoppscotch, which has no database | 5–10 min | No | None |
| [Lab 10](#lab-10--cloud-armor--cdn-group-10) | 10 | Front the service with a Global HTTPS Load Balancer, Cloud Armor WAF and CDN, and watch an XSS probe get blocked | 30–40 min | **Yes** (load balancer, policy) | None (custom domain optional: needs DNS) |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Turn on Cloud Storage, add a bucket and a GCS Fuse mount, and see why Hoppscotch itself needs neither | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Understand Hoppscotch's "no database" configuration and the leftover database settings | 10 min | No | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own initialization job and a scheduled job that checks the service | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read Hoppscotch's probes, add an uptime check and a custom alert | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | See exactly which Redis variables the module injects, and how setting `redis_auth` changes them | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Hoppscotch from the RAD platform, open it, and locate every resource it provisions.
- Explain what this front-end-only deployment can and cannot do, and prove it talks to its own
  origin rather than to Hoppscotch's cloud.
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
- A modern browser, to use Hoppscotch and to watch its network traffic (developer tools).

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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Hoppscotch (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the thin Hoppscotch image with Cloud Build (`FROM
   hoppscotch/hoppscotch-frontend:latest`), pushes it to the shared Artifact Registry and starts
   the service. There is no database, no secret and no initialization job, so most of the time
   is the build. *Not timed in the reference run.*

3. When it completes, discover the service with a name-agnostic filter:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~hoppscotch" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   ```

The baseline with defaults: 1 vCPU / 512 MiB, scale to zero (`min_instance_count = 0`), up to
three instances (`max_instance_count = 3` — safe, because the front end holds no shared state),
request-based CPU billing, gen2, a 60-second request timeout, no database
(`database_type = "NONE"`, `enable_cloudsql_volume = false`, both fixed by the Hoppscotch
configuration), no NFS, Redis off, `create_cloud_storage = false`, and HTTP probes on `/`. The only
bucket is `gcs-$SERVICE-backups`, which the foundation always creates; nothing writes to it here.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. Check that the page shell is served:

   ```bash
   curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "$SERVICE_URL/"
   ```

   Expect `200`. *The 2026-09-08 test recorded a 5192-byte shell, identical on both platforms; the size changes with the Hoppscotch version.* A cold
   start after scale-to-zero adds a few seconds.

2. Check that the page carries the service's own URL. The image's web server writes every
   `VITE_*` variable into the HTML it serves:

   ```bash
   curl -s "$SERVICE_URL/" | grep -c "${SERVICE_URL#https://}"     # expect 1 or more
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 VITE_
   ```

   Expect four `VITE_*` variables, all on your service's host, the WebSocket one starting
   `wss://`. If `grep -c` prints `0` while the env is right, see the service-worker note below.

3. Open `$SERVICE_URL` in a browser. **There is no setup wizard and no sign-in.** Send a request
   (the pre-filled one goes to Hoppscotch's public echo service, which is a sample, not a
   dependency), then open developer tools → **Network** and reload. You should see requests to
   your own host only — no `api.hoppscotch.io`. Calls to `/graphql` or `/v1/…` on your own host
   fail or return 405, because there is no backend; the console shows a backend connection error.
   *All recorded in the 2026-09-08 browser test.*

   > **Service-worker caveat.** Hoppscotch is a Progressive Web App. A browser that visited an
   > older deployment at the same URL can keep serving the cached old page until its service
   > worker updates. In the 2026-09-08 test this made a working fix look broken. Unregister the
   > worker (developer tools → **Application → Service workers**) or use a private window.

4. Close the tab and open the URL again: your request history is still there. Open the same URL in
   a different browser: it is not. That is browser storage at work — the deployment keeps none of
   it.

What the baseline provisioned, in one view:

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # none
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"                         # none
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"                             # backups only
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"                  # the image build
```

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Hoppscotch as its own least-privilege service account inside a shared project.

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
resource_labels              = { environment = "lab", team = "platform" } # lowercase keys/values
dedicated_service_account_id = "hoppscotch-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: hoppscotch-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~hoppscotch-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Hoppscotch still serves under the new identity (it reads no secrets, database or share)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
```

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- Hoppscotch has no secrets of its own, so there is no per-secret grant to read here. Lab 6
  creates one; after it, `gcloud secrets get-iam-policy lab-api-key --project="$PROJECT"` shows
  the dedicated account's grant.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves Hoppscotch back to the shared account.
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

*Verified on `Odoo_CloudRun`, Group 2 — dedicated account, labels and alert policies; not re-run on Hoppscotch.* The `cloudsql.client` role in the expected list is granted to every dedicated account whether or not the app has a database.

---

### Lab 3 — Application Identity (Group 3)

> **Objective:** pin the Hoppscotch version, trace the change through a new build and revision,
> and confirm which name must never change.

**You will:** set `application_version` to an exact tag · watch Cloud Build rebuild the thin
image and a new revision roll out · read the image tag and digest back.
**Time:** 15–20 min · **Cost:** none (one build) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"hoppscotch"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and Secret Manager secrets. Must be lowercase and contain no spaces. (e.g., 'hoppscotch') |
| `application_version` | `"latest"` | Yes | Hoppscotch image tag applied to the container and used for deployment tracking. 'latest' resolves to a pinned known-good hoppscotch-web tag at build time. (e.g., 'latest', 'v1.11.86') |

**What the fields here do.** `application_version` becomes the `HOPPSCOTCH_VERSION` build
argument, so it selects the `hoppscotch/hoppscotch-frontend` tag the Dockerfile builds `FROM`, and
it is also the tag of the built image. The module turns `latest` into the fixed version 2026.11.1. An app-specific
build argument is used because the foundation injects its own `APP_VERSION` and would overwrite
one of that name. The display name and description are not on this module's form (group 0).

#### Step 1 — Configure

```hcl
application_version = "<an exact tag>"   # one that exists for hoppscotch/hoppscotch-frontend on Docker Hub
```

Pick a tag from the image's tag list on Docker Hub. `latest` means the fixed version 2026.11.1 here,
so both ways give a deploy that can be repeated.

#### Step 2 — Apply

**Update** with advanced mode. Cloud Build rebuilds the thin image (a short build — it adds no
layers of its own) and a new revision is created. Nothing is destroyed. About 5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"   # …/hoppscotch:<your tag> (or its digest)
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # 200
```

*Version bump, new build and new revision verified on `App_CloudRun`, Group 3; the custom-build path on
`Odoo_CloudRun`; not re-run on Hoppscotch.*

#### Explore further

- Set a tag that does not exist and apply: the build fails, the old revision keeps serving.
  Read the failure under **Cloud Build → History**, then set a real tag.
- With `latest`, re-applying does not rebuild — the version did not change. Read the running
  digest instead (`gcloud run revisions describe <rev> --project="$PROJECT" --region="$REGION" --format="value(status.imageDigest)"`).

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the form does not warn. Both are embedded in every resource name; a change creates a brand-new service at a new URL, and the old one is destroyed.
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check rejects names that are too long.
- After an upgrade, browsers that cached the old app keep it until the service worker updates (Task 2).

#### Revert

```hcl
application_version = "latest"   # or keep the pinned tag (recommended); either triggers a build
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Hoppscotch, remove cold starts, run more than one instance and roll out
> safely with traffic splitting.

**You will:** change CPU/memory · keep a warm instance · tag and split traffic between revisions.
**Time:** 30–40 min · **Cost:** yes — `min_instance_count = 1` keeps an instance alive around the
clock · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only without deploying the Hoppscotch container. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Hoppscotch ships as a thin CUSTOM build (FROM hoppscotch/hoppscotch) that pins the image tag via an app-specific HOPPSCOTCH_VERSION build ARG; keep 'custom'. (e.g., 'prebuilt' or 'custom') |
| `container_image` | `""` | Yes | Full URI of the container image to deploy. Leave blank to use the default Hoppscotch image. Override when deploying a custom or mirrored image. (e.g., 'us-docker.pkg.dev/my-project/my-repo/hoppscotch:latest') |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. Cloud Run Gen2 with always-on CPU requires at least 1 CPU; increase for higher traffic. (e.g., '1000m', '2000m') |
| `memory_limit` | `"512Mi"` | Yes | Memory limit allocated to each container instance. Hoppscotch requires at least 256Mi; 512Mi is recommended. (e.g., '512Mi', '1Gi') |
| `cpu_always_allocated` | `false` | Yes | When true, CPU is allocated at all times (cpu_idle=false, instance-based billing). Defaulted to false (request-based billing): Hoppscotch is a stateless search proxy with no in-process background work, so CPU is only needed while serving a request. |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for faster startup and improved networking. |
| `timeout_seconds` | `60` | Yes | Maximum duration in seconds that Cloud Run allows for a single request to complete before returning a 504 timeout. Valid range: 0–3600. (e.g., 60) |
| `max_instance_count` | `3` | Yes | Maximum number of Cloud Run instances to scale to. Acts as a cost ceiling and limits concurrent search capacity. (e.g., 3, 10) |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Cloud Run service resource. |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for HTTP/1.1 or 'h2c' for HTTP/2 cleartext. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path for the Cloud SQL Auth Proxy Unix socket. Not used by Hoppscotch. |
| `min_instance_count` | `0` | Yes | Instances kept warm. `0` = scale to zero. |

#### Step 1 — Configure

```hcl
cpu_limit           = "1000m"
memory_limit        = "1Gi"
min_instance_count  = 1          # no cold starts
max_instance_count  = 5
timeout_seconds     = 120
service_labels      = { tier = "api-client" }
service_annotations = { "lab/owner" = "<your-email>" }
```

**What the Hoppscotch-specific fields here do.** `cpu_limit`, `memory_limit`,
`min_instance_count` and `max_instance_count` are passed to the Hoppscotch configuration and
become the revision's limits and scaling bounds (`max_instance_count` is also re-applied by the
wrapper). The server only serves static files and the page shell, so the defaults are ample; the
work happens in the browser. Several instances are safe — none holds state. `container_image_source`
must stay `custom`: the Hoppscotch configuration always builds its own image. `container_image`
and `cloudsql_volume_mount_path` have no effect here. `cpu_always_allocated = false` is right —
there is no background work.

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 2–4 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|timeoutSeconds|tier:|lab/owner"
```

Expected: `memory: 1Gi`, `minScale: '1'`, `maxScale: '5'`, `timeoutSeconds: 120`, your label and
annotation. *`min_instance_count = 1` → `minScale = 1` was measured on this module on 2026-09-08; the other runtime fields were verified on `Odoo_CloudRun`, Group 4.*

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

  Verify with `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"`. Each
  tag gets its own URL (`https://canary---...run.app`), but the page served there still points
  its `VITE_*` URLs at the main service URL. Entries that do not sum to 100 fail the plan.
- Try `min_instance_count = 3` with `max_instance_count = 2` to see the plan-time validation.

#### Watch out for

- `container_port` is not on the form and must stay 3000 — the front end's server listens there.
- `min_instance_count = 1` is what makes the uptime check in Lab 14 possible; returning to 0
  removes it.

#### Revert

```hcl
cpu_limit           = "1000m"
memory_limit        = "512Mi"
min_instance_count  = 0
max_instance_count  = 3
timeout_seconds     = 60
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Reverting creates one more revision and stops the always-on billing.

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Hoppscotch's `run.app` URL and require a Google
> sign-in before anyone can use it — the only sign-in it will have.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the
Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Controls which traffic sources can reach the Cloud Run service. Use 'all' for public internet, 'internal' for VPC-only, or 'internal-and-cloud-load-balancing' when fronted by a load balancer. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Controls which outbound traffic is routed through the VPC network. Use 'ALL_TRAFFIC' or 'PRIVATE_RANGES_ONLY'. |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy to require Google identity authentication before accessing Hoppscotch. Recommended for internal or organisation-only deployments. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access through IAP. Only applies when enable_iap is true. (e.g., ['user:alice@example.com']) |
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

Then set `ingress_settings = "all"` again and confirm `/` returns 200.

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  now returns **403**, while a browser signed in as an authorised user reaches Hoppscotch.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Hoppscotch reachable by
  nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` changes almost nothing for Hoppscotch: the server makes no
  outbound calls, and the API requests you compose are sent by your **browser**, not by Cloud
  Run, so they never use the VPC or Cloud NAT. Check the service still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; any other response comes
  from Hoppscotch itself.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP is the **only** sign-in this Hoppscotch gets — it has no login of its own here.
- Because requests are sent by the browser, IAP does not let Hoppscotch reach APIs inside your
  VPC; it only controls who can load the app.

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

*Verified on `Odoo_CloudRun`, Group 5 — internal-ingress 404 and the IAP plan-time guards; not re-run on Hoppscotch.*

---

### Lab 6 — Environment Variables & Secrets (Group 6)

> **Objective:** deliver configuration and credentials to the container the right way, and see the module protect a credential you put in the wrong place.

**You will:** add plain environment variables · reference an existing Secret Manager secret · watch a credential-named plain variable get converted into a secret · add a custom service annotation and service labels.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** create one secret (Step 1).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Additional plain-text environment variables injected into the Cloud Run revision at runtime. Use this to inject any extra Hoppscotch overrides. (e.g., &#123; PORT = "3000" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. (e.g., &#123; EXTRA_SECRET = "my-hoppscotch-secret" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created before proceeding. Allows Secret Manager global replication to complete. Valid range: 0–300. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. (e.g., '2592000s' for 30 days) |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated password rotation job. Not applicable to Hoppscotch — leave false. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a secret rotation event before restarting the service. (e.g., 90) |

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

`LAB_PASSWORD`'s value no longer appears anywhere in the service description — only a secret reference does — yet the container still sees `LAB_PASSWORD=not-a-real-secret`. Hoppscotch ignores these variables; they only demonstrate delivery. **Do not add your own `VITE_*` variables expecting them to stay private**: the image's web server copies every `VITE_*` variable into the page it serves to any visitor. *Verified on `App_CloudRun`, Group 6; not re-run on Hoppscotch.*

#### Explore further

- Reference a secret that does not exist (`{ MISSING = "no-such-secret" }`) and read the failure — referenced secrets must exist before deployment.
- Change `secret_rotation_period` to `"604800s"` (7 days) and check `gcloud secrets describe "${SERVICE}-env-lab-password" --project="$PROJECT" --format="yaml(rotation,topics)"` (use the name the list command above printed). Try `"604800"` without the `s` to see the plan-time format check.
- Name a variable `SMTP_PASSWORD_SECRET_NAME`: names like `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` and `*_PUBLIC_KEY` are deliberately left as plain text.

#### Watch out for

- A `run.googleapis.com/…` key in `service_annotations` fails the apply — those are system annotations.
- Secret values are read at **instance start**; adding a new secret version does not reach running instances until a new instance starts.
- `secret_rotation_period` only schedules a notification. Without `enable_auto_password_rotation` (Lab 12) nothing is rotated.

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

**`enable_auto_password_rotation` and `rotation_propagation_delay_sec` do nothing on Hoppscotch.**
They rotate the app's **database** password, and there is no database. On a module that forwards
its database type, the foundation refuses `enable_auto_password_rotation = true` at plan time.
**This wrapper does not forward `database_type`**, so the foundation's guard sees its own default
(`POSTGRES`) and lets the setting through; the rotation job, dispatcher and trigger are then
skipped because no Cloud SQL instance is discovered for a `NONE` app. The result is a green apply
that creates nothing — leave it `false`. *Code only (`App_CloudRun/validation.tf`,
`App_CloudRun/secrets.tf`).*

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** see why the foundation's database backup has nothing to back up on this module,
> and where a Hoppscotch user's data actually lives.

**You will:** confirm that no export job exists · see that `backup_retention_days` has nothing to
act on · see what an import request does here · export your own collections from the browser.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated backup jobs. Hoppscotch is stateless; this schedule applies only if backups are configured separately. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. |
| `enable_backup_import` | `false` | **No** | Triggers a one-time import job during deployment. Not typically used for Hoppscotch. |
| `backup_source` | `"gcs"` | **No** | Source system for backup import. Use 'gcs' or 'gdrive'. |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`: a file name in the backups bucket, or the file ID when `backup_source = "gdrive"`. |
| `backup_format` | `"sql"` | Yes | Format of the backup file to import. (e.g., 'sql', 'tar', 'gz') |

**What applies here.** The foundation's export job, its schedule and the import work on a Cloud SQL
database or, for a site without one, on its folder on the shared disk and its buckets. Hoppscotch
has none of these: its configuration fixes `database_type = "NONE"`, and there is no NFS mount and
no bucket of its own, so no instance is discovered and no `db-export` or `files-export` job or
scheduler is created; `backup_schedule` changes nothing. The backups bucket `gcs-$SERVICE-backups`
is still created, and `backup_retention_days` has nothing to act on: it is not a bucket lifecycle
rule but the age after which a backup job removes its own archives, and this site has no backup job.
`backup_source`, `backup_file` and `backup_format` are read only by an import.

#### Step 1 — Configure

```hcl
backup_retention_days = 21          # no effect here: this site has no backup job
```

#### Step 2 — Apply

**Update**. This site has no backup job, so the value has nothing to act on; the service is not touched. About 1 minute.

#### Step 3 — Verify

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-db-export"   # none
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep "$SERVICE"                       # none
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle            # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

*The "no database" configuration is proven on `App_CloudRun`; no `db-export` job was observed on the
no-database reference `Homepage_CloudRun`.*

**`enable_backup_import = true` is not refused here.** The foundation's plan-time guard (*"needs
something to restore into: this site has no database …"*) reads the wrapper's `database_type`, which
this module does not forward, so the guard sees the default `POSTGRES` and passes. The import job
is then skipped because there is no instance, so the apply is green and imports nothing. *Code
only.*

**Back up what a user really has.** Each user's collections and environments live in their own
browser. In Hoppscotch, use the export option on the **Collections** and **Environments** panels
to save them as JSON, and import them in another browser. *Hoppscotch product behaviour, not
tested here.*

#### Watch out for

- Clearing site data in the browser, or a different browser or device, means an empty
  workspace. There is no server copy to restore.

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
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger for automated builds and deployments on code push. Requires github_repository_url and authentication. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository. Required when enable_cicd_trigger is true. (e.g., 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Yes | GitHub Personal Access Token used to authenticate Cloud Build. Required when enable_cicd_trigger is true. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. Alternative to github_token for organisation repositories. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced configuration for the Cloud Build trigger. Controls branches, file paths, and substitution variables. |
| `enable_cloud_deploy` | `false` | **No** | Switches CI/CD to a managed Cloud Deploy pipeline with promotion stages. Requires enable_cicd_trigger = true. |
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

Expect a trigger whose name contains your tenant and application name, and a new build (and revision) for each push to the branch. *Verified on `App_CloudRun`, Group 8; not re-run on Hoppscotch.* Hoppscotch's build is a one-line `FROM`, so a trigger is only useful if your repository carries your own Dockerfile for it.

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

> **Objective:** see that custom SQL scripts need a database, and what the module does when you
> enable them anyway.

**You will:** enable the feature against a bucket · read back what was created · see what the two
NFS fields in this group do.
**Time:** 5–10 min · **Cost:** none · **Prerequisites / external setup:** any bucket name you
control (for example the backups bucket).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket. Not applicable to Hoppscotch (no database). |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing SQL scripts. Not applicable to Hoppscotch. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket for SQL scripts. Not applicable to Hoppscotch. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as root user. Not applicable to Hoppscotch. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM created when no existing NFS server is found. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

Custom SQL scripts run against the app's Cloud SQL database. Hoppscotch has none.

`nfs_instance_name` and `nfs_instance_base_name` sit in this group on the form but belong to NFS
(Lab 11): they choose which NFS server to use, or name one the module would create, and are read
only when `enable_nfs = true`. Hoppscotch keeps no files, so leave them alone.

#### Step 1 — Configure

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "gcs-<service>-backups"
custom_sql_scripts_path   = "sql"
```

#### Step 2 — Apply

**Update**. On a module that forwards its database type the plan would fail with *"enable_custom_sql_scripts = true
requires database_type to be set to a valid database engine (not "NONE")."* This wrapper does not
forward `database_type`, so the guard passes. The script-runner job is skipped (no database
instance), but the bucket read grant is not: the apply gives the service account
`roles/storage.objectViewer` on the bucket you named. *Code only (`App_CloudRun/validation.tf`,
`App_CloudRun/iam.tf`, `App_CloudRun/jobs.tf`).*

#### Step 3 — Verify

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE" --format="value(metadata.name)"   # no sql job
gcloud storage buckets get-iam-policy "gs://gcs-$SERVICE-backups" \
  --format="table(bindings.role,bindings.members)" | grep -i objectViewer
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # 200, unchanged
```

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

The revert removes the bucket grant.

---

### Lab 10 — Cloud Armor & CDN (Group 10)

> **Objective:** put a Global HTTPS Load Balancer with a Cloud Armor WAF and CDN in front of the service, and prove the WAF blocks attacks.

**You will:** see the CDN-without-Armor guard fire · provision the LB, policy and a zero-config nip.io certificate · confirm the policy is attached and CDN is on · watch an XSS probe turn into a 403 · see the direct `run.app` URL closed.
**Time:** 30–40 min (certificate issuance takes 10–30 min) · **Cost:** **yes** — forwarding rules, a global IP and the Cloud Armor policy bill while they exist · **Prerequisites / external setup:** none; a custom domain is optional and needs DNS control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor WAF security policy fronted by a Global HTTPS Load Balancer. Recommended to protect Hoppscotch from abuse or DDoS. |
| `admin_ip_ranges` | `[]` | Yes | IP CIDR ranges permitted to bypass network restrictions for administrative access. |
| `application_domains` | `[]` | Yes | Custom domain names for the Cloud Armor Load Balancer. Only used when enable_cloud_armor is true. (e.g., ['search.example.com']) |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer. Only used when enable_cloud_armor is true. |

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
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"        # expect 200 (the Hoppscotch page shell)
curl -s -o /dev/null -w "direct run.app: %{http_code}\n" "$SERVICE_URL/"   # expect 404 (ingress)
```

Then test the WAF. Allow **5–10 minutes after the apply** for rules to take effect:

```bash
curl -s -o /dev/null -w "XSS:  %{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E"   # expect 403
curl -s -o /dev/null -w "SQLi: %{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27%3D%271"          # expect 403
curl -s -o /dev/null -w "OK:   %{http_code}\n" "https://$LB_HOST/"                                        # expect 200
```

A 200 through the LB proves the chain LB → Cloud Armor → serverless NEG → Cloud Run. Backend health checks are not supported for serverless NEGs, so the HTTP response is the only signal.

**The app is still wired to the `run.app` URL, which is now closed.** The `VITE_*` URLs are computed from the `run.app` address, not the load-balancer host, and no module input changes them. Hoppscotch makes no backend calls that work in this deployment, so request sending is unaffected, but the URLs the page reports are now unreachable. *Read from the code (`Hoppscotch_CloudRun/hoppscotch.tf`); not exercised.*

#### Explore further

- `curl -sI "http://$LB_HOST/"` returns a redirect to `https://$LB_HOST/` — host-preserving. Calling by bare IP gives a certificate mismatch; always use the nip.io host.
- Check CDN hits on a static asset: find one with `curl -s "https://$LB_HOST/" | grep -o 'src="/[^"]*\.js"' | head -1`, request it twice with `curl -sI`, and look for an `age` header. Hoppscotch's bundles are static files, which makes them good CDN candidates. *Not measured on this module.*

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

*Verified on `App_CloudRun`, Group 17 of that module — load balancer, nip.io certificate, attached WAF policy, CDN and the 403 on the XSS probe; not re-run on Hoppscotch.*

---

### Lab 11 — Cloud Storage & NFS (Group 11)

> **Objective:** see that Hoppscotch needs no storage of its own, then turn Cloud Storage on and
> add a bucket and a GCS Fuse mount the way you would for an app that does.

**You will:** confirm the baseline has no app bucket · enable Cloud Storage and add a bucket · mount
it into the revision · read the mount back.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised in the group test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `false` | **No** | Controls whether the module provisions GCS buckets. Hoppscotch is stateless and typically requires no persistent storage. |
| `storage_buckets` | `[]` | **No** | List of GCS buckets to provision. Only used when create_cloud_storage is true. |
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the container. Hoppscotch is stateless and does not require NFS. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes using GCS Fuse. Requires gen2 execution environment. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and grants the GCS service account the encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and enables CMEK encryption of container images. |

Hoppscotch's state lives in each user's browser, so the module sets `create_cloud_storage = false`
and its configuration declares no buckets and no mounts. `storage_buckets` is only acted on when
`create_cloud_storage = true`.

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "lab" },
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "lab"
  { name = "lab", bucket_name = "", mount_path = "/mnt/lab", readonly = true },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-lab` and rolls a new revision with the volume. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|readOnly"
# expect gcs-$SERVICE-lab at /mnt/lab
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # 200, unchanged
```

Hoppscotch never reads `/mnt/lab`; the point is the mechanism. *Bucket creation and a GCS Fuse
mount verified on `Odoo_CloudRun`, Group 11;
not re-run on Hoppscotch.*

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-lab" --format="value(default_kms_key)"`.

#### Watch out for

- `enable_nfs` is not needed: turning it on mounts an empty share at `nfs_mount_path` that
  Hoppscotch never uses, and adds an NFS server dependency for nothing.
- Removing an entry from `storage_buckets` deletes that bucket and its contents (`force_destroy`
  defaults to true).

#### Revert

```hcl
create_cloud_storage = false
storage_buckets      = []
gcs_volumes          = []
```

This deletes `gcs-$SERVICE-lab` and removes the mount.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** understand Hoppscotch's "no database" configuration and the one database field
> left on its form.

**You will:** confirm that no database, user, secret or Cloud SQL socket exists · see the leftover
`DB_*` variables.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not used by Hoppscotch. Valid range: 16–64. WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |

Hoppscotch's configuration fixes `database_type = "NONE"` and `enable_cloudsql_volume = false`, so
the foundation creates no database, user, password secret or Cloud SQL socket. The Hoppscotch
backend, which would need PostgreSQL, is not deployed. `database_password_length` is only read
when there is a database — changing it does nothing here.

#### Step 1 — Verify (nothing to configure)

```bash
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # none
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cloudsql|cloud-sql"                                                             # none
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "DB_(HOST|NAME|PORT)"
```

Expect no password secret and no Cloud SQL volume. The foundation still injects `DB_NAME`,
`DB_PORT = 0` and an empty `DB_HOST` even with no database; Hoppscotch ignores them. *Measured on
the no-database reference `Homepage_CloudRun`; "no database" is proven on `App_CloudRun`.*

#### Watch out for

- Running the full Hoppscotch (sign-in, teams, sync) needs its backend and a PostgreSQL database.
  This module does not deploy them, and no setting here adds them.

#### Revert

Nothing to revert.

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring jobs around Hoppscotch.

**You will:** add an initialization job · add a scheduled job that checks the service · run the
scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during deployment. Hoppscotch is stateless and requires no initialisation jobs. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs. (e.g., for periodic cache warming) |

Hoppscotch ships **no** initialization job of its own, so your list is the whole list — there is
nothing to restate.

#### Step 1 — Configure

```hcl
initialization_jobs = [{
  name = "lab-marker", description = "Print a marker"
  image = "alpine:3.19", execute_on_apply = true
  command = ["/bin/sh", "-c"]
  args = ["echo 'lab init job ran' && date -u"]
  cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
}]
cron_jobs = [{
  name = "page-check", schedule = "17 3 * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -sS -o /dev/null -w 'page %{http_code}\\n' \"$SERVICE_URL/\""]
  env_vars = { SERVICE_URL = "<paste $SERVICE_URL>" }
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Step 2 — Apply

Creates `$SERVICE-lab-marker`, `$SERVICE-page-check` and the scheduler trigger, and runs the init
job. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run jobs executions list --job="$SERVICE-lab-marker" --project="$PROJECT" --region="$REGION" \
  --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran"

gcloud scheduler jobs describe "$SERVICE-page-check-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-page-check-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-page-check\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # page 200
```

*Module-supplied and caller-supplied jobs, chains and cron verified on `Odoo_CloudRun`, Group 13; not re-run on Hoppscotch.*

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- Add a second init job with `depends_on_jobs = ["lab-marker"]` to see the chain order.

#### Watch out for

- Init jobs are plain containers running your command; they do not run Hoppscotch's image.
- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.
- A scheduled check against a scale-to-zero service starts an instance each time it runs.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

Your jobs and the trigger are deleted.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** read Hoppscotch's probes, get an uptime check that pages you, and add your own
> metric alert.

**You will:** inspect the live probes · create an uptime check on `/` · add a request-volume
alert.
**Time:** 20 min · **Cost:** small (uptime check; an always-on instance is required — see
below) · **Prerequisites:** `min_instance_count >= 1` (Lab 4) for the uptime check, and
`support_users` (Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration. Hoppscotch starts quickly; a short initial delay is sufficient. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration. Periodically checks whether the running Hoppscotch container is healthy. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Cloud Monitoring uptime check that periodically probes the Hoppscotch service. Example: &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

**Which probe fields are live.** `startup_probe` and `liveness_probe` are passed to the Hoppscotch
configuration, which the foundation uses for the revision's probes: both default to HTTP `/` on
port 3000, which returns the page shell with a literal 200. Hoppscotch has no dedicated health
endpoint. `startup_probe_config` and `health_check_config` are not on this form and are not used.

#### Step 1 — Configure

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "hoppscotch-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

#### Step 2 — Apply

Creates the uptime check, its failure alert (when `support_users` is set) and your alert policy,
and rolls a new revision for the probe change. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: the liveness probe shows `periodSeconds: 60` on `/`; an uptime check
`$SERVICE-uptime-check` on `/` against the service host (or the load-balancer hostname if Lab 10
is applied); a policy for `hoppscotch-request-volume`. *Probes, uptime check and alert policy
verified on `Odoo_CloudRun`, Group 14; not
re-run on Hoppscotch.*

#### Explore further

- Set `min_instance_count = 0` and re-apply: the uptime check is removed. That is deliberate — a
  check against a scale-to-zero service either reports it down while it sleeps or keeps it warm
  and silently bills it as always-on.

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself, so
  an external check would fail forever while the service is healthy.
- `/` proves the page shell is served, not that the app works in a browser. For that, open it
  (Task 2).
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** see exactly what the module tells the application about Redis, and how setting a password changes it.

**You will:** read the injected Redis variables · change the port · set `redis_auth` and observe what is added and what is removed.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Enables Redis for Hoppscotch rate limiting and bot detection. Recommended for public-facing deployments to prevent abuse. When true, configure redis_host or the module defaults to 127.0.0.1. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server. Leave blank to default to the NFS server IP when enable_redis is true. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if Redis does not require authentication. Treated as sensitive. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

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
| `""` (baseline) | `REDIS_HOST` = NFS VM IP, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379` |
| set | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` as a secret reference — **no `REDIS_URL`** |

`REDIS_HOST` equals `NFS_SERVER_IP` when `redis_host` is empty — check both in the same output.

#### Explore further

- Set `enable_redis = true`, `redis_host = ""` and `enable_nfs = false` in a project with no discoverable NFS server: the plan fails, because there is no host to fall back to.

#### Watch out for

- An app that reads only `REDIS_URL` loses its Redis configuration the moment you set `redis_auth`; such an app must build the URL itself from `REDIS_HOST`, `REDIS_PORT` and `REDIS_AUTH`.
- `redis_port` and `redis_auth` describe the server; they do not change it. Setting them wrong yields an app that cannot connect while the deploy succeeds.
- **Hoppscotch's front end does not use Redis.** This lab only shows what the foundation injects; the form text about "rate limiting and bot detection" does not apply to this module. Set `enable_redis = false` when you are done.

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
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. Auto-discovered when empty. |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. Recommended for initial rollout. |
| `organization_id` | `""` | Yes | GCP Organization ID for the VPC-SC Access Context Manager policy. Auto-discovered when empty. |
| `enable_audit_logging` | `false` | **No** | Enables detailed Cloud Audit Logs for all supported GCP services. Increases log volume and storage costs. |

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

Compare with the deployment's outputs on the RAD deployment page: `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. When VPC-SC was skipped, `vpc_sc_enabled = false` and `vpc_sc_perimeter_name` is empty **even though you set `enable_vpc_sc = true`** — the module reports what happened, not what was requested. Trust the output and the perimeter list, not the input. *Verified on `App_CloudRun`; not re-run on Hoppscotch.*

If a dry-run perimeter exists, read its would-be denials:

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Explore further

- Read a secret (for example the `lab-api-key` from Lab 6: `gcloud secrets versions access latest --secret=lab-api-key --project="$PROJECT"`) and find the DATA_READ entry for it in Logs Explorer — it only exists with audit logging on.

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

5. **Re-run a job** you added (Lab 13): `gcloud run jobs execute "$SERVICE-<job>" --project="$PROJECT" --region="$REGION" --wait`. Init jobs with `execute_on_apply = true` also re-run on every **Update**. Hoppscotch has no database jobs.

6. **Nothing server-side to back up.** User data is in each browser; tell users to export their collections and environments (Lab 7).

7. **After an upgrade**, users who see the old app should reload or clear the site's service worker (Task 2).

8. **Mind regional quotas.** An always-on service holds Cloud Run CPU quota 24/7. Scale down with `min_instance_count = 0` through **Update**; never use `gcloud run services update --scaling=0`, which pins the service to zero instances permanently while still reporting `Ready`.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from the CLI or the Logs Explorer:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-page-check\"" \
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
- **404 with no container logs:** read the page title (Lab 5) — Google's 404 (missing `run.invoker` or a front-end-owned path like `/healthz`) or the ingress 404 (`404 Page not found`). Check `gcloud run services get-iam-policy "$SERVICE" …` for `allUsers` before suspecting the app.
- **Browser traffic goes to `api.hoppscotch.io`:** the page was served without the `VITE_*` values, or the browser is running a cached old copy. Check the env (Task 2, step 2) and unregister the service worker.
- **`VITE_*` URLs point at a host that does not answer:** compare the host in the env with `$SERVICE_URL`. The wrapper builds the URL from the `region` input; if the service actually runs in a different region (the foundation uses the region of the Services_GCP subnet it finds), the computed URL is wrong. Request sending still works; the reported URLs do not.
- **Sign-in, teams or sync do not work; console shows a backend error:** expected — this module deploys the front end only (Overview).
- **Collections disappeared:** they are stored per browser. A different browser, device, private window or cleared site data starts empty (Lab 7).
- **Image build failed:** usually an `application_version` tag that does not exist for `hoppscotch/hoppscotch-frontend` (Lab 3). Read Cloud Build → History.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use `/` (Lab 14). No uptime check at all: the service scales to zero.
- **WAF probes still return 200:** Cloud Armor rules take 5–10 minutes to take effect after the apply (Lab 10).
- **Plan fails on IAP, the fence, or a feature combination:** read the message — these guards fire before anything is changed (Labs 2, 5, 10). The database-only guards do **not** fire on this module (Labs 6, 7, 9).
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
the backups bucket (and any bucket you added in Lab 11), any secrets and Cloud Run Jobs you added,
and the built image. Resources owned by **Services_GCP** (the VPC, the shared registry) are
managed separately and are not removed here. Users' collections stay in their browsers.

Feature labs can leave things behind that the module does not own — remove them yourself:

| Left behind by | What | How to remove |
|---|---|---|
| Lab 6 | Secret `lab-api-key` you created | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 5 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 22 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### Hoppscotch-specific notes for Tasks 3–6

- **Front end only.** No backend, admin dashboard, database or Redis is deployed; sign-in, teams,
  sync and shortcodes do not work, by design.
- **No login.** The app is public with the default ingress. Use IAP (Lab 5) if only your team
  should reach it.
- **User data is in the browser.** Nothing server-side to back up or restore; users export their
  own collections (Lab 7).
- **Self-referencing URLs are computed.** The `VITE_*` URLs come from the predicted `run.app`
  address; they do not follow a load-balancer host or custom domain (Lab 10).
- **Upgrades** are a rebuild (Lab 3); browsers pick them up when the service worker updates.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them. Rows describing databases, Redis or Cloud SQL (`application_database_*`, `backup_file`, the `db_*_env_var_name` aliases, `sql_instance_*`, `enable_cloudsql_volume`, `database_type`) have no effect on Hoppscotch, which has no database. Several group-0 variables are declared here but not passed to the foundation at all — among them `database_type`, `enable_cloudsql_volume`, `additional_services`, `container_resources`, `max_revisions_to_retain` and the image-retention settings — so setting them changes nothing.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Used by the platform to enforce deployment ordering. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Used for documentation and platform service visibility. Metadata only. |
| `credit_cost` | `40` | **No** | Number of platform credits consumed when this module is deployed. Used by the platform billing system. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. If true, users must have sufficient credits to deploy this module. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Set to true to make it publicly listed in the catalogue; false restricts it to authorised users only. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources in the destination project. Needs the Editor role and the few admin roles that RAD's set-up script grants in the target project; Owner is not required. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Required for cross-project deployments where the Terraform runner does not have direct project permissions. Leave empty to use the runner's own credentials. |
| `display_name` | `"Hoppscotch"` | Yes | Human-readable name for the application. Shown in the platform UI and monitoring dashboards. (e.g., 'Hoppscotch') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. Populates the Cloud Run service description. (e.g., 'Hoppscotch API development platform') |
| `container_port` | `3000` | Yes | TCP port that the Hoppscotch web app listens on inside the container. Defaults to 3000. |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar. Hoppscotch does not use a database — leave false. |
| `max_revisions_to_retain` | `7` | Yes | Maximum number of Cloud Run revisions to keep after each deployment. Set to 0 to disable pruning. Not referenced — setting this variable has no effect on deployment in this application module. |
| `db_host_env_var_name` | `""` | Yes | Extra env var for the host — on Cloud Run this is the instance's **private IP**, not the socket path. |
| `db_user_env_var_name` | `""` | Yes | Extra env var for the user. |
| `db_name_env_var_name` | `""` | Yes | Extra env var for the database name. |
| `db_port_env_var_name` | `""` | Yes | Extra env var for the port. |
| `service_url_env_var_name` | `""` | Yes | Extra env var for the service URL (`CLOUDRUN_SERVICE_URL`). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for Binary Authorization. Not referenced — setting this variable has no effect on deployment in this application module. |
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Hoppscotch does not use a database — this must remain 'NONE'. |
| `max_images_to_retain` | `7` | Yes | Maximum number of container images to keep in Artifact Registry. Set to 0 to disable. |
| `delete_untagged_images` | `true` | Yes | Automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion from Artifact Registry. Set to 0 to disable.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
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
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe, which periodically checks whether the running container is healthy. If the probe fails failure_threshold consecutive times, Cloud Run restarts the container. Ensure the health check endpoint responds quickly and does not perform heavy operations. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for an initialization or database setup job execution to finish before it aborts. Bounds the provisioners that run jobs via `gcloud run jobs execute --wait`, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own task timeout times (max_retries + 1), plus a margin. |
| `module_writable_secret_ids` | `{}` | Yes | Secret Manager secret IDs where the workload SA needs secretVersionAdder (write) access. Set by app modules whose post-install hooks write values back to SM. Leave empty when deploying standalone. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install in the application database after provisioning. Requires enable_mysql_plugins = true and a MySQL database_type. Common plugins: 'audit_log' (audit logging for compliance), 'validate_password' (password strength enforcement). Verify plugin availability for your specific MySQL version in Cloud SQL before enabling. Not referenced — the plugin list is derived from the application module configuration (local.selected_module.mysql_plugins) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `network_name` | `""` | Yes | VPC to attach to; empty = discover the `Services_GCP` network. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name used on the revision. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database after provisioning via a Cloud Run job. Requires enable_postgres_extensions = true and a PostgreSQL database_type. Common extensions: 'postgis' (geospatial), 'uuid-ossp' (UUID generation), 'pg_trgm' (trigram text search), 'pgcrypto' (cryptographic functions). Not referenced — the extension list is derived from the application module configuration (local.selected_module.postgres_extensions) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `prereq_subnet_cidr_override` | `""` | **No** | Primary subnet CIDR of the **inline** VPC (standalone mode only). Empty = a unique /24 derived per deployment. Ignored on a `Services_GCP` foundation, so this lab does not change it. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for an inline instance (standalone only). |
| `sql_instance_name` | `""` | **No** | Target a specific instance instead of discovery. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe, which determines when the container is ready to receive traffic after starting. Cloud Run will not route requests to the instance until the startup probe succeeds. Use a generous period_seconds and failure_threshold for slow-starting applications. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Hoppscotch as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size CPU/memory, remove cold starts, run several instances and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of an app that has no login of its own |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | See why the database backup has nothing to back up here, and what a user's Hoppscotch data really is |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | See why custom SQL scripts have nothing to run against on Hoppscotch, which has no database |
| Lab 10 — Cloud Armor & CDN | Front the service with a Global HTTPS Load Balancer, Cloud Armor WAF and CDN, and watch an XSS probe get blocked |
| Lab 11 — Cloud Storage & NFS | Turn on Cloud Storage, add a bucket and a GCS Fuse mount, and see why Hoppscotch itself needs neither |
| Lab 12 — Database Backend | Understand Hoppscotch's "no database" configuration and the leftover database settings |
| Lab 13 — Jobs & Scheduled Tasks | Add your own initialization job and a scheduled job that checks the service |
| Lab 14 — Observability & Health | Read Hoppscotch's probes, add an uptime check and a custom alert |
| Lab 21 — Redis Cache | See exactly which Redis variables the module injects, and how setting `redis_auth` changes them |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
