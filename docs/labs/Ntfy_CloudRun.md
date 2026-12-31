---
title: "Ntfy on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Ntfy on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Ntfy on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Ntfy_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 25–35 minutes, most of it waiting for the image
build and the first deploy; each feature lab 10–40 minutes; every lab after the baseline is
optional and independent.

[ntfy](https://ntfy.sh) is an open-source publish/subscribe notification server: a script or
service sends a message with a plain HTTP `PUT`/`POST` to a *topic*, and phones, browsers and
other scripts subscribed to that topic receive it. The **Ntfy on Cloud Run** module deploys it as
a single Cloud Run v2 service (gen2) listening on port **80**, from a thin wrapper image built
with Cloud Build (`FROM binwiederhier/ntfy:<version>`, `latest` pinned to `v2.39.0`) whose start
script runs `ntfy serve`. ntfy needs **no database**: it keeps its message cache in a SQLite file,
`/var/cache/ntfy/cache.db`, on the shared disk by default. This lab starts without that disk, so the
cache is in memory until Lab 11. Exactly one instance runs at all times (`min_instance_count =
max_instance_count = 1`) with CPU always allocated (`cpu_always_allocated = true`), because ntfy
holds subscribers' streaming connections open and delivers to them from that one process. The
module creates no secrets, no initialization jobs and no application buckets, and ntfy starts
**open**: anyone who can reach the URL can publish and subscribe until you configure ntfy's own
access control. Everything else — networking, identity, security and monitoring — comes from the
App_CloudRun foundation.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not ntfy's
client apps. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it with a
  publish-and-poll round trip. Everyone does this.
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
| Task 1 | 1 | Deploy ntfy with defaults, publish a message and read it back, and find every resource it created | 25–35 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run ntfy as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, see why ntfy keeps one always-on instance, and what traffic splitting does to its cache | 25–35 min | Yes (CPU allocation is already always-on) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL, put Google sign-in in front of ntfy, and grant the service account extra roles | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Configure ntfy through environment variables and Secret Manager, and watch a credential-named plain value get moved into a secret | 20–30 min | No | None (you create one secret) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | See why the database backup has nothing to back up, watch the plan refuse an import, and copy ntfy's cache instead | 15 min | No | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through the GitHub trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD needs a GitHub repo + token** |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | See the plan refuse custom SQL on an app with no database, and understand the NFS discovery settings in this group | 10–15 min | No | None |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front ntfy with a global HTTPS load balancer, a WAF and a nip.io or custom domain | 30–45 min | Yes (load balancer, IP, policy) | Own domain optional (DNS record) |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Put ntfy's message cache on the shared NFS share, add a bucket and a GCS Fuse mount | 25–30 min | Small (bucket) | None |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Confirm ntfy has no database, see the plan refuse rotation, and inject the service URL under ntfy's own variable name | 15 min | No | None |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Add ordered init jobs, a scheduled job that publishes to a topic, and a sibling service | 25–30 min | Small (one extra service) | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Tune ntfy's live probes, create an uptime check and a custom alert | 20 min | Small (uptime check) | None |
| [Lab 15](#lab-15--access--networking-group-15) | 15 | Pin the VPC network by name, restrict ingress, and tell Cloud Run's three 404s apart | 20–30 min | No | None |
| [Lab 16](#lab-16--redis-cache-group-16) | 16 | Read exactly which Redis variables the module would inject, and why ntfy does not use them | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy ntfy from the RAD platform, publish a message and read it back, and locate every
  resource it provisions.
- Choose where ntfy's message cache lives and prove the choice with a publish–restart–poll.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, Artifact Registry, NFS server and shared service
  accounts this module depends on). You do not need to deploy this yourself
  first — the platform automatically detects whether it already exists in the
  target project and provisions it before this module if not (see Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** authenticated: `gcloud auth login` and `gcloud auth application-default login`.
- **Project Owner** (or equivalent) IAM on the project.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including everything in the feature labs — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` on your workstation.

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
```

The module names the service `<application_name><tenant_id><8-character hash>` (for example
`ntfydemo1a2b3c4d`), and app-scoped resources after it: the backups bucket is
`gcs-$SERVICE-backups`. Task 1 sets `SERVICE` and `SERVICE_URL`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

> **One setting to change for this lab: `enable_nfs = false`.** The module keeps messages on a disk by default.
> The lab starts without it, so that Lab 11 can show the difference. On a site you use, leave it on.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Ntfy (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the wrapper image with Cloud Build and starts the service. There is no
   database, no secret and no initialization job, so a first deploy is mostly the image build:
   roughly **10–20 minutes**, longer if `Services_GCP` has to be provisioned first.

3. When it completes, discover the resources with name-agnostic filters:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~^ntfy" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   # gcs-<SERVICE>-backups only — the module adds no application buckets
   ```

The baseline with defaults: 1 vCPU / 512 MiB, **one instance always running and never more than
one**, CPU always allocated (`cpu-throttling` off), gen2, public ingress (`ingress_settings =
"all"`) with `allUsers` as invoker, no NFS, no Redis, no Cloud SQL, and the message cache on the
instance's own filesystem. `region` is fixed at deploy time: it is **not** update-safe, and
changing it on a running deployment replaces the service in the new region (with a new URL and
an empty cache).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** `/v1/health` is the path both the startup and the liveness probe call:

   ```bash
   curl -s "$SERVICE_URL/v1/health"; echo           # {"healthy":true}
   ```

2. **Publish and read back.** There is no sign-in and no generated credential — the module creates
   **no secret** for ntfy. Publish to a topic of your choice, then poll it:

   ```bash
   export TOPIC="lab-$(date +%s)"                   # topics are public names — pick an unguessable one
   curl -s -d "hello from the lab" "$SERVICE_URL/$TOPIC"; echo   # the message as JSON, with an id
   curl -s "$SERVICE_URL/$TOPIC/json?poll=1"                      # the same message, from the cache
   ```

   Open `$SERVICE_URL` in a browser for ntfy's web app and subscribe to the topic to watch
   messages arrive live.

   *Recorded on this module in the 2026-09-10 baseline.* *That record gives no response bodies, so the
   comments above describe ntfy's documented responses, not captured output.*

3. Check what the module told the container:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.spec.containers[0].env,spec.template.spec.containers[0].ports,spec.template.metadata.annotations)" \
     | grep -E -A1 "NTFY_|CLOUDRUN_SERVICE_URL|containerPort|Scale|cpu-throttling"
   ```

   Expected: `NTFY_LISTEN_HTTP = :80`, `NTFY_CACHE_FILE = /var/cache/ntfy/cache.db`,
   `CLOUDRUN_SERVICE_URL`, port `80`, `minScale` and `maxScale` both `1`, `cpu-throttling`
   `false`. No `NTFY_BASE_URL`: nothing in this configuration needs it (attachments and web push
   are not configured). Read the start log for the cache path:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50 | grep -E "Listen|Cache|WARN"
   # Listen : :80   Cache : /var/cache/ntfy/cache.db   (no WARN line)
   ```

4. **Open access.** Anyone who learns the URL and a topic name can read and write it. Before real
   use, configure ntfy's own users and access control (Task 3) or put IAP in front (Lab 5) —
   which also blocks phone apps and scripts that cannot sign in to Google.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run ntfy as its own least-privilege service account inside a shared project.

**You will:** add support users and labels · switch the runtime identity to a dedicated service account · read how the optional IAM-deny fence works and why it needs organisation-level access.
**Time:** 20–25 min · **Cost:** none · **Prerequisites / external setup:** the fence needs `roles/iam.denyAdmin` and `roles/resourcemanager.tagAdmin`, and `iam.denyAdmin` can only be granted at **organisation** (or folder) scope — a project Owner alone cannot enable it.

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
support_users                = ["<your-email>"]                       # alerts + project access
resource_labels              = { environment = "lab", team = "notify" } # lowercase keys/values
dedicated_service_account_id = "ntfy-lab-sa"      # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false             # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"]  # used only when fence_enabled = true
```

#### Step 2 — Apply

Expect new IAM bindings and the dedicated account, notification channels and alert policies,
label changes on existing resources, and a **new revision** (the service account is part of the
revision template) — which also replaces the instance and empties an ephemeral cache. About 5–8
minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# ntfy-lab-sa@<your-project-id>.iam.gserviceaccount.com
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~ntfy-lab-sa@" --format="value(bindings.role)"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"
curl -s "$SERVICE_URL/v1/health"; echo                 # {"healthy":true} under the new identity
```

*Verified on `App_CloudRun`; not re-run on ntfy.* ntfy needs no Google API access of its own (no secrets, no
buckets), so the narrow identity costs it nothing.

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account can read every app's secrets in the tenant; the dedicated one cannot.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** naming the missing permission, before anything is created.

#### Watch out for

- The dedicated account and its project roles **are deleted on destroy**; the tenant-shared
  account is not.
- `support_users` are real IAM grants on the project, not just email recipients.

#### Revert

```hcl
dedicated_service_account_id = ""
fence_enabled                = false
fence_administrators         = []
```

---

### Lab 3 — Application Identity (Group 3)

> **Objective:** change how the application is named and versioned, and trace a version bump through to a new image and revision.

**You will:** set a display name and description · bump `application_version` and watch a new build and revision roll out · confirm which name must never change.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"ntfy"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and Secret Manager secrets. (e.g., 'ntfy', 'ntfy-analytics') |
| `application_display_name` | `"Ntfy"` | Yes | Human-readable name for the application. Shown in the platform UI and Cloud Run console. (e.g., 'Ntfy', 'Ntfy Analytics') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Ntfy on Cloud Run') |
| `application_version` | `"latest"` | Yes | Version tag applied to the container image. Use a 'v'-prefixed tag (e.g., 'latest', 'v2.39.0'). |

#### Step 1 — Configure

```hcl
application_display_name = "ntfy (lab)"           # free text, safe to change any time
application_description  = "Lab: notification server"
application_version      = "v2.39.0"              # was "latest" — a new tag forces a new build + revision
```

`application_version` reaches the Dockerfile as the build argument `NTFY_VERSION`; `latest` is
translated to the pinned `v2.39.0`, so moving from `latest` to `v2.39.0` builds the same release
under an honest tag. ntfy's tags start with `v`.

#### Step 2 — Apply

**Update**. The version change runs Cloud Build (~3–5 min) and creates a new revision; the name
fields update in place. The new revision starts with an empty cache unless NFS is on (Lab 11).

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # …/ntfy:v2.39.0 (or its digest)
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

*Verified on `App_CloudRun`; not re-run on ntfy.*

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded
  in every resource name; a change creates a brand-new service and destroys the old one.
- Re-applying the *same* version does not rebuild; a rebuild needs a version change.

#### Revert

Restore `application_display_name = "Ntfy"` and the default description. Leaving
`application_version = "v2.39.0"` is harmless; setting it back to `latest` triggers another build.

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size ntfy, understand why it runs one always-on instance with CPU always allocated, and see what traffic splitting and scale-out would do to its cache and subscribers.

**You will:** raise CPU/memory and read the revision back · read the scaling and CPU-allocation annotations · see the module's plan-time checks on scaling and the database proxy.
**Time:** 25–35 min · **Cost:** the default already keeps one instance with a full vCPU allocated 24/7 · **Prerequisites:** Task 2's `TOPIC`.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only without deploying the Ntfy container. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Use 'custom' (default) to build a wrapper image via Cloud Build with automatic DB_* environment mapping, or 'prebuilt' to deploy the official Ntfy image directly (requires manual database configuration). |
| `container_image` | `"ghcr.io/ntfy/server"` | Yes | Full URI of the container image to deploy. Defaults to the official Ntfy image from GitHub Container Registry. Override to use a custom-built image or a mirrored copy. (e.g., 'us-docker.pkg.dev/my-project/my-repo/ntfy:latest') |
| `container_build_config` | see `variables.tf` | Yes | Build configuration for Cloud Build when container_image_source is 'custom'. Example: &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = "" }. |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid GitHub Container Registry rate limits in production. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. (e.g., '1000m', '2000m') |
| `memory_limit` | `"512Mi"` | Yes | Memory limit allocated to each container instance. (e.g., '512Mi', '1Gi', '2Gi') |
| `min_instance_count` | `1` | Yes | Minimum number of Cloud Run container instances. Set to 0 to enable scale-to-zero. Valid range: 0–1000. |
| `max_instance_count` | `1` | Yes | Maximum number of Cloud Run container instances allowed to run concurrently. Valid range: 1–1000. |
| `container_port` | `80` | Yes | TCP port that the application listens on inside the container. Ntfy defaults to 80. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for standard HTTP/1.1 or 'h2c' for HTTP/2 cleartext. |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for faster startup and improved networking. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds that Cloud Run allows for a single request. Valid range: 0–3600. (e.g., 300) |
| `cpu_always_allocated` | `true` | Yes | When true (the module default) the Cloud Run container is allocated CPU at all times. Ntfy keeps long-lived WebSocket streams open to push messages to connected clients in real time and uses an in-process message bus, so CPU must not be throttled between requests. To reduce cost for a low-traffic instance you may flip this to false, accepting that real-time stream delivery pauses while the instance is idle. |
| `enable_cloudsql_volume` | `false` | Yes | Mounts the Cloud SQL instance on the Cloud Run service as a volume exposing a Unix domain socket for socket connections to Cloud SQL. The entrypoint resolves socket paths to TCP localhost automatically. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. (e.g., '/cloudsql') |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. |

How these reach the service, read from the code: `cpu_limit`, `memory_limit`,
`min_instance_count` and `max_instance_count` travel through the ntfy configuration;
`cpu_always_allocated`, `execution_environment`, `timeout_seconds` and `traffic_split` go straight
to the foundation. `container_image` is used only with `container_image_source = "prebuilt"`;
with the default `custom` the wrapper image is built and `container_image` is ignored.
`container_build_config` is merged over the ntfy configuration: non-empty fields you set replace
the module's, and `build_args` are added to its `NTFY_VERSION`.

#### Step 1 — Configure

```hcl
cpu_limit            = "2000m"
memory_limit         = "1Gi"     # the cache lives in the in-memory filesystem; more memory = more room
cpu_always_allocated = true      # the default: subscriber streams are served from one live process
min_instance_count   = 1         # the default
max_instance_count   = 1         # the default: one process, one cache
service_labels       = { tier = "notify" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision** (and a new, empty ephemeral
cache). About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|tier:|lab/owner"
```

Expected: `cpu: 2000m` (or `'2'`), `memory: 1Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'false'`, plus your label and annotation. *Verified on `App_CloudRun`; not re-run on ntfy.*

#### Explore further

- **Why one instance.** ntfy has no shared message bus between processes. With
  `max_instance_count = 2`, Cloud Run may route a publish to one instance and a subscriber's
  stream or poll to the other, so messages appear to go missing. *Code only.*
- **Traffic splitting** (`traffic_split`) keeps two revisions serving at once — two caches and two
  sets of subscribers. Read, do not run on a deployment people rely on.
- **Scale to zero.** `min_instance_count = 0` lets Cloud Run reap the instance about 15 minutes
  after the last request; the ephemeral cache goes with it, and a subscriber's next connection
  starts a fresh instance. `cpu_always_allocated = true` does not keep an instance alive — it
  decides whether a *running* one gets CPU between requests.
- `enable_cloudsql_volume = true` fails the plan: there is no database instance for the proxy.
- `container_image_source = "prebuilt"` deploys `container_image` (default `ghcr.io/ntfy/server`)
  without the wrapper's start script, which is what runs `ntfy serve` on port 80 with the cache
  path. *Not tested; expect to supply the `serve` command yourself.*

#### Watch out for

- `container_port` must stay `80` — `NTFY_LISTEN_HTTP` binds there and the probes call it.
- `memory_limit` below 512Mi is rejected by gen2 Cloud Run. The in-memory filesystem counts
  against it, so a long cache duration (Lab 6) on an ephemeral cache needs headroom.
- `cpu_always_allocated = false` saves money but throttles CPU between requests; the module's
  description warns that stream delivery then pauses. Not measured on ntfy.
- The description of `container_protocol` mentions gRPC; ntfy has none — keep `http1`.

#### Revert

```hcl
cpu_limit            = "1000m"
memory_limit         = "512Mi"
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach ntfy's `run.app` URL, require a Google sign-in before anyone reaches it, and grant the service account an extra role.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or apply) IAP and see the plan-time guardrails · add a role with `additional_cloudrun_sa_roles`.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the Cloud Console — gcloud can no longer create one on new projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Controls which traffic sources are permitted to reach the Cloud Run service. (e.g., 'all', 'internal', 'internal-and-cloud-load-balancing') |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Controls which outbound traffic is routed through the VPC network. |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access Ntfy. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access through IAP. Only applies when enable_iap is true. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. Only applies when enable_iap is true. (e.g., ['group:engineering@example.com']) |
| `additional_cloudrun_sa_roles` | `[]` | Yes | Extra IAM roles to grant the Cloud Run service account in addition to the standard set. |

#### Step 1 — Configure

```hcl
ingress_settings             = "internal"            # only VPC / Google-internal callers
vpc_egress_setting           = "PRIVATE_RANGES_ONLY"
additional_cloudrun_sa_roles = ["roles/monitoring.viewer"]   # extra project role for the runtime SA
```

#### Step 2 — Apply

In-place update and a new revision, about 2 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # internal
curl -s "$SERVICE_URL/v1/health" | grep -o "<title>[^<]*</title>"
# <title>404 Page not found</title>  (the internal-ingress rejection)
SA=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(spec.template.spec.serviceAccountName)")
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~$SA" --format="value(bindings.role)" | grep monitoring.viewer
```

Then set `ingress_settings = "all"` again and confirm `/v1/health` answers. *Verified on `App_CloudRun`; not re-run on ntfy.*

#### Explore further

- **IAP** (needs the consent screen): `enable_iap = true`, `iap_authorized_users = ["user:<your-email>"]`.
  An unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/v1/health"` then
  returns **403**, while a browser signed in as an authorised user reaches the web app. **IAP
  blocks the clients ntfy exists for**: scripts publishing with `curl` and the ntfy phone apps
  cannot complete a Google sign-in. Use it only for a private, browser-only ntfy.
- **Guardrails:** `enable_iap = true` with no users fails the plan before anything changes.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends ntfy's outbound calls (web push, upstream forwarding,
  if you configure them) through the VPC and Cloud NAT.

#### Watch out for

- The three 404s mean different things: `404 Page not found` = internal ingress; Google's
  `Error 404 (Not Found)!!1` page = missing invoker permission; ntfy's own 404 = wrong path.
- IAP and Cloud CDN are mutually exclusive.
- With `ingress_settings = "all"` and no IAP, the service grants `allUsers` the invoker role, so
  every topic is world-readable and world-writable until ntfy's own access control is configured.

#### Revert

```hcl
ingress_settings             = "all"
vpc_egress_setting           = "PRIVATE_RANGES_ONLY"
enable_iap                   = false
iap_authorized_users         = []
iap_authorized_groups        = []
additional_cloudrun_sa_roles = []
```

---

### Lab 6 — Environment Variables & Secrets (Group 6)

> **Objective:** configure ntfy through environment variables, deliver a credential from Secret Manager, and see the module protect a credential you put in the wrong place.

**You will:** add an ntfy setting as a plain variable · reference an existing Secret Manager secret · watch a credential-named plain variable get converted into a secret.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** create one secret (Step 1).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision at runtime. Use for non-sensitive Ntfy configuration (e.g., &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. (e.g., &#123; APP_SECRET = "ntfy-app-secret" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Specified as a duration in seconds with an 's' suffix. Set to null to disable rotation notifications. (e.g., '2592000s' for 30 days) |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created before proceeding. Valid range: 0–300. (e.g., 30) |

ntfy reads its configuration from `NTFY_*` environment variables, so this group is how you
configure the server. The module sets `NTFY_LISTEN_HTTP` and `NTFY_CACHE_FILE`; your
`environment_variables` are merged over them, so do not override those two (the port must stay
80, and the cache path must match the NFS mount in Lab 11).

#### Step 1 — Configure

```bash
printf 'lab-demo-value' | gcloud secrets create lab-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  NTFY_CACHE_DURATION = "24h"                 # an ntfy setting: keep messages a day (default 12h)
  LAB_PASSWORD        = "not-a-real-secret"   # credential-named: will be moved into Secret Manager
}
secret_environment_variables = { LAB_API_KEY = "lab-api-key" }   # existing secret by NAME
secret_propagation_delay     = 45
```

#### Step 2 — Apply

**Update**. Creates one new secret for `LAB_PASSWORD`, IAM grants on both secrets, and a new
revision (~3 min).

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A4 -E "NTFY_CACHE_DURATION|LAB_PASSWORD|LAB_API_KEY"
# NTFY_CACHE_DURATION with a plain value; LAB_PASSWORD and LAB_API_KEY with valueFrom.secretKeyRef
gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())"
gcloud secrets get-iam-policy lab-api-key --project="$PROJECT" --format="table(bindings.role,bindings.members)"
curl -s "$SERVICE_URL/v1/health"; echo        # {"healthy":true} on the new revision
```

*Verified on `App_CloudRun`; not re-run on ntfy.*

#### Explore further

- Reference a secret that does not exist (`{ MISSING = "no-such-secret" }`) and read the
  failure — referenced secrets must exist before deployment.
- Try `secret_rotation_period = "604800"` (no `s`) to see the plan-time format check.

#### Watch out for

- **Rate limiting sees one visitor.** ntfy limits requests per visitor by source address. On Cloud
  Run the address the container sees is the Google front end's, the same for every client, and
  the module does not set `NTFY_BEHIND_PROXY`, so all clients probably share one visitor's limits.
  Setting `NTFY_BEHIND_PROXY = "true"` makes ntfy read `X-Forwarded-For` instead; check which
  entry your ntfy version uses before relying on it, because only the rightmost entry on Cloud
  Run is trustworthy. *Code reading and ntfy documentation; not tested.*
- Secret values are read at **instance start**; a new secret version reaches the app only on a
  new revision.
- `secret_rotation_period` only schedules a notification; nothing rotates a value.

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`,
`secret_propagation_delay = 30`, and apply. Then delete your secret:
`gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD`
secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** understand what this group does for an app with no database, watch the plan refuse a backup import, and know how to keep a copy of ntfy's cache.

**You will:** confirm no backup scheduler or export job exists · submit a backup import and read the plan error · read the backups bucket's lifecycle.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression defining when the automated database backup job runs. Leave empty to disable scheduled backups. (e.g., '0 2 * * *' for daily at 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7, 30) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. Configure backup_source, backup_file, and backup_format before enabling. |
| `backup_source` | `"gcs"` | **No** | Source system from which the backup file is retrieved. Use 'gcs' or 'gdrive'. Only used when enable_backup_import is true. |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to import. Only used when enable_backup_import is true. (e.g., 'backup.sql') |
| `backup_format` | `"sql"` | Yes | Format of the backup file to be imported. (e.g., 'sql', 'gz', 'tar', 'auto') |

What these do here, read from the code:

- The foundation's backup scheduler and export job back up a **Cloud SQL database**, or, for a site
  without one, its folder on the shared disk and its buckets. With `database_type = "NONE"` and, as
  on the baseline, no NFS and no bucket of its own, they are not created, so `backup_schedule`
  changes nothing. `backup_retention_days` has nothing to act on: it is not a bucket lifecycle rule
  but the age after which a backup job removes its own archives, and this site has no backup job.
  The foundation still creates the `gcs-$SERVICE-backups` bucket for every deployment; nothing
  writes to it.
- `enable_backup_import = true` is refused at plan time on the baseline, because there is
  nothing to restore into; `backup_source`, `backup_file` and
  `backup_format` are only read by an import.
- With the cache on NFS (Lab 11) this changes: the foundation then creates the job
  `$SERVICE-files-export` and the scheduler `$SERVICE-backup-schedule`, which write
  `backups/backup-<time>.tar.gz` to the backups bucket, and the plan no longer refuses an
  import. *Code only; not run on ntfy.*

#### Step 1 — Configure

```hcl
enable_backup_import = true
backup_source        = "gcs"
backup_file          = "backup.sql"
```

#### Step 2 — Apply

**Update**. The update fails at **plan** with `enable_backup_import = true needs something to
restore into: this site has no database (database_type = "NONE"), no folder on the shared disk
(enable_nfs) and no bucket of its own.`, and nothing is changed.

#### Step 3 — Verify

```bash
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --format="value(name)" | grep "$SERVICE" || echo "no scheduler jobs"
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"
# no …-db-export job
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

The plan guard is foundation code (`App_CloudRun/validation.tf`); the absence of a backup job
with `database_type = "NONE"` is *code only* — read the list commands rather than trusting this
sentence.

**Protecting ntfy's messages.** The cache is short-lived by design (12 hours by default), and on
the baseline it lives only in the instance's memory — there is nothing to copy from outside. With
the cache on NFS (Lab 11), the files backup job archives `/var/cache/ntfy` with a checked copy of
`cache.db`, and a Cloud Run job with `mount_nfs = true` (Lab 13) can copy
`/var/cache/ntfy/cache.db` to the backups bucket at a moment you choose. *Code only.*

#### Revert

```hcl
enable_backup_import = false
```

---

### Lab 8 — CI/CD & GitHub Integration (Group 8)

> **Objective:** switch Binary Authorization on for the service, see what it does and does not do, and understand (or run) the GitHub-driven build and Cloud Deploy promotion pipeline.

**You will:** enable Binary Authorization and read the setting back · see a plan-time guard on the Cloud Deploy toggles · *(external)* connect a GitHub repository and build on push.
**Time:** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Cost:** none (Cloud Deploy stages add services) · **Prerequisites / external setup:** **[External setup required]** for CI/CD only — a GitHub repository you control and either a Personal Access Token (scopes `repo`, `admin:repo_hook`) or a Cloud Build GitHub App installation ID.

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

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` is declared on this module (hidden, Group 0) but **not passed to the
foundation**, so the foundation's default `ALWAYS_ALLOW` applies.

CI/CD (external — only if you have a repository and credentials):

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"        # or github_app_installation_id = "<installation-id>"
cicd_trigger_config   = { branch_pattern = "^main$" }
```

#### Step 2 — Apply

**Update**. `enable_binary_authorization` is not update-safe: the service gets a Binary
Authorization policy reference (~5 min). CI/CD adds the connection, repository link and trigger.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i "binary-authorization"
# run.googleapis.com/binary-authorization: default
gcloud container binauthz policy export --project="$PROJECT"
gcloud builds triggers list --project="$PROJECT" --region="$REGION" --format="table(name,disabled)"   # if you set up CI/CD
```

*Verified on `App_CloudRun`; not re-run on ntfy.* The GitHub and Cloud Deploy paths need external setup and are
*code only* for this module.

#### Explore further

- **Guard rails.** Submit `cicd_enable_cloud_deploy = true` alone, then `enable_cloud_deploy = true`
  without `enable_cicd_trigger`: both fail at plan with an explicit message.
- Cloud Deploy gives each stage its own service — and, for ntfy, its own separate cache and
  topics.

#### Watch out for

- The Binary Authorization policy is project-wide; the attestor and policy the module creates
  if absent are shared and are not removed on revert.
- The GitHub token is needed only for the first connection; it is then kept in Secret Manager.

#### Revert

Set `enable_binary_authorization = false` (and `enable_cicd_trigger`, `enable_cloud_deploy`,
`cicd_enable_cloud_deploy` to `false` if you set them).

---

### Lab 9 — Custom Initialisation & SQL (Group 9)

> **Objective:** see the plan refuse custom SQL on an app with no database, and understand the NFS discovery settings that share this group.

**You will:** submit a custom-SQL configuration and read the plan error · read which NFS server the discovery settings select.
**Time:** 10–15 min · **Cost:** none · **Prerequisites / external setup:** none.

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

`nfs_instance_name`, `nfs_instance_base_name` and `nfs_volume_name` are forwarded to the
foundation and matter only when `enable_nfs = true` (Lab 11). An empty `nfs_instance_name`
auto-discovers the shared NFS server that `Services_GCP` provides; a name pins a specific VM;
`nfs_instance_base_name` names the VM the foundation creates itself only in a standalone
deployment with no `Services_GCP`; `nfs_volume_name` is the volume's name in the revision.

#### Step 1 — Configure

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "gcs-<service>-backups"   # any bucket; the plan fails before it is read
custom_sql_scripts_path   = "sqlscripts"
```

#### Step 2 — Apply

**Update**. The update fails at **plan** with `enable_custom_sql_scripts = true requires
database_type to be set to a valid database engine (not "NONE")`. Nothing is changed.

#### Step 3 — Verify

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE-custom-sql" --format="value(metadata.name)"
# nothing: no custom-SQL job was created
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
# the NFS server an empty nfs_instance_name would select
```

The guard is foundation code (`App_CloudRun/validation.tf`); the custom-SQL job itself is
verified on `Odoo_CloudRun`, which has a database to run it against.

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put ntfy behind a global HTTPS load balancer with a web application firewall and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach ntfy on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external setup:** none for `nip.io`; a custom domain needs DNS you control.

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
```

#### Step 2 — Apply

Expect the security policy, serverless NEG, backend service, URL map, global IP, certificate,
HTTPS proxy and forwarding rules, and an ingress change on the service. The apply takes 5–10
minutes; the managed certificate then needs to become `ACTIVE` (15–60 minutes).

#### Step 3 — Verify

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" --format="value(securityPolicy)"
curl -s "https://$LB_HOST/v1/health"; echo                                                   # {"healthy":true}
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/v1/health"                     # 404: run.app is closed
```

*Verified on `App_CloudRun`; not re-run on ntfy.* WAF rules take 5–10 minutes to propagate after the apply.

#### Explore further

- **Custom domain:** create an `A` record pointing at `LB_IP`, then set
  `application_domains = ["ntfy.<your-domain>"]`; watch
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- Publish through the new hostname (`curl -d hi "https://$LB_HOST/$TOPIC"`): clients and phone
  apps must now use it, because the `run.app` URL is closed.
- `enable_cdn = true` with Cloud Armor off fails the plan. With Armor on, leave CDN off for ntfy:
  cached poll responses go stale and streaming subscriptions gain nothing.

#### Watch out for

- The image-retention settings (`max_images_to_retain`, `delete_untagged_images`,
  `image_retention_days`) cannot prune the shared registry `Services_GCP` owns.
- The uptime check (Lab 14) moves to the load-balancer hostname when Cloud Armor is on.

#### Revert

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Reverting deletes the load balancer, policy, certificate and IP and restores `ingress_settings`.
Remove any DNS record you created.

---

### Lab 11 — Cloud Storage & NFS (Group 11)

> **Objective:** put ntfy's message cache on the shared NFS share and prove a message survives a new revision; add a bucket and a GCS Fuse mount.

**You will:** turn NFS on at `/var/cache/ntfy` · publish, force a new revision, poll · add a bucket and mount it.
**Time:** 25–30 min · **Cost:** small (bucket) · **Prerequisites / external setup:** Task 2's `TOPIC`.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | List of GCS buckets to provision alongside the Ntfy deployment. Ntfy does not require file storage; leave as default unless you need additional buckets. |
| `enable_nfs` | `true` | **No** | Provisions a shared network folder (NFS) and mounts it into the Cloud Run service. Requires gen2 execution environment. |
| `nfs_mount_path` | `"/var/cache/ntfy"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Defaults to '/var/cache/ntfy', the directory holding NTFY_CACHE_FILE (cache.db) -- NOT a generic '/mnt/nfs'. ntfy keeps its message history in that SQLite file, so mounting the share anywhere else leaves the cache on the container's ephemeral overlay and enable_nfs has no effect at all: verified by following the module's own durability advice with the old default, which mounted an EMPTY share at /mnt/nfs while cache.db stayed on the overlay. NFS (unlike gcsfuse) provides the POSIX locking SQLite needs, and both variants pin min=max=1, so there is a single writer. Only used when enable_nfs is true. (e.g., '/var/cache/ntfy') |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes inside the container using GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and grants the GCS service account the Cloud KMS encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and enables at-rest encryption of container images with a customer-managed key. |

`nfs_mount_path` defaults to `/var/cache/ntfy`, the directory of `NTFY_CACHE_FILE`, so turning NFS
on is the whole change. NFS needs the gen2 execution environment, which is the default. NFS gives
SQLite the file locking it needs; a GCS Fuse bucket does not, so never put the cache on a bucket.
The module has no mounts of its own, so a `gcs_volumes` list does not need to restate anything.

#### Step 1 — Configure

```hcl
enable_nfs      = true
nfs_mount_path  = "/var/cache/ntfy"     # the default — NTFY_CACHE_FILE's directory
storage_buckets = [{ name_suffix = "files" }]          # -> gs://gcs-<SERVICE>-files
gcs_volumes     = [{ name = "files", bucket_name = "", mount_path = "/mnt/files", readonly = false }]
```

#### Step 2 — Apply

**Update** (warning: `enable_nfs` and `storage_buckets` are not update-safe). Creates the bucket
and a new revision with the NFS and Fuse volumes. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "nfs:|server:|path:|bucket:|bucketName|mountPath"
# an nfs volume (server <nfs-ip>, path /share/<SERVICE>) at /var/cache/ntfy; gcs-<SERVICE>-files at /mnt/files

# Persistence across a new revision
curl -s -o /dev/null -d "before-restart" "$SERVICE_URL/$TOPIC"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
curl -s "$SERVICE_URL/$TOPIC/json?poll=1" | grep before-restart          # still there
```

*The same mount-path fix was applied to this variant in the 2026-09-10 test record; the publish–restart–poll that proved it was measured on
Ntfy_GKE. On Cloud Run it is* code only. *The bucket and Fuse mount are verified on
`Odoo_CloudRun`.* (The next **Update**
removes the `LAB_RESTART` variable again; that is harmless.)

#### Explore further

- Without NFS, run the same three commands: the message is gone after the new revision.
- During a rollout Cloud Run briefly runs the old and new revision together, both opening the
  same SQLite file on NFS. SQLite locks per transaction, so this is safe; keep
  `max_instance_count = 1` so it stays brief.

#### Watch out for

- Mount the share where the app **actually writes**: a different `nfs_mount_path` gives a healthy,
  empty share while the cache stays in memory.
- `enable_nfs`'s description says "Cloud Filestore"; the share is on the `Services_GCP` NFS VM.
- Removing an entry from `storage_buckets` deletes that bucket and its contents.

#### Revert

```hcl
enable_nfs      = false
storage_buckets = []
gcs_volumes     = []
```

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** confirm from the running service that ntfy has no database, see the plan refuse password rotation, and inject the service URL under ntfy's own variable name.

**You will:** read the revision's database variables and mounts · submit password rotation and read the plan error · set `service_url_env_var_name = "NTFY_BASE_URL"` and read it back.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Database engine. Ntfy has no external database (message cache is local SQLite), so this defaults to NONE. (e.g., 'NONE') |
| `application_database_name` | `"ntfy"` | Yes | Name of the database to create within the Cloud SQL instance. (e.g., 'ntfy') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"ntfy"` | Yes | Username of the database user created for the Ntfy application. (e.g., 'ntfy') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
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
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins. Not applicable to Ntfy (PostgreSQL only). Not shown in the form: this setting has no effect; the app brings its own list of database plugins. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. Not applicable to Ntfy (PostgreSQL only). Not shown in the form: this setting has no effect; the app brings its own list of database plugins. |

What is live here: only `service_url_env_var_name`. With `database_type = "NONE"` the foundation
creates no instance, database, user or password; `application_database_name`/`user`,
`database_password_length`, `sql_instance_*`, the `db_*_env_var_name` aliases and the
extension/plugin lists have nothing to act on.

#### Step 1 — Configure

```hcl
service_url_env_var_name      = "NTFY_BASE_URL"   # ntfy's public-URL setting
enable_auto_password_rotation = true              # will be refused at plan
```

#### Step 2 — Apply

**Update**. The plan fails with `enable_auto_password_rotation = true requires database_type to
be set to a valid database engine (not "NONE")`. Set `enable_auto_password_rotation = false`, keep
the URL setting, and apply again (~3 min, one new revision).

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env,spec.template.spec.volumes)" \
  | grep -E -A1 "NTFY_BASE_URL|CLOUDRUN_SERVICE_URL|DB_|cloudsql"
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50 | grep BaseURL
```

Expected: `NTFY_BASE_URL` equal to `CLOUDRUN_SERVICE_URL`, no Cloud SQL volume, no `DB_*` values,
and the start script now logging `BaseURL: https://…`. *Verified on `App_CloudRun`; not re-run on ntfy.*

#### Explore further

- ntfy uses its base URL for attachment links and web push. Neither is configured by the module,
  so the baseline works without it (recorded latent in the baseline); set it before you configure
  them.

#### Revert

```hcl
service_url_env_var_name      = ""
enable_auto_password_rotation = false
```

---

### Lab 13 — Cron Jobs, Additional Services & Sidecars (Group 13)

> **Objective:** add your own one-time and recurring Cloud Run jobs next to ntfy — including one that publishes to a topic on a schedule — and a sibling service.

**You will:** add a chained pair of initialization jobs · add a scheduled job that publishes a message and run it on demand · add an `nginx` sibling and read its injected URL.
**Time:** 25–30 min · **Cost:** small (one extra service) · **Prerequisites:** Task 2's `TOPIC`.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during deployment to initialise the application. Ntfy initialises its schema automatically at startup; this list is used for the db-init job that pre-creates the database and user. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs triggered by Cloud Scheduler. |
| `additional_services` | `[]` | Yes | List of additional Cloud Run services deployed alongside the main application. |

ntfy supplies **no** initialization jobs of its own, so whatever you list is the whole set. The
ntfy configuration passes each job's fields through a fixed list (name, image, command, args,
env and secret env, CPU and memory, timeout, retries, `mount_nfs`, `mount_gcs_volumes`,
`depends_on_jobs`, `execute_on_apply`, `script_path`).

#### Step 1 — Configure

```hcl
initialization_jobs = [
  { name = "lab-first", image = "alpine:3.19", execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab-first ran'; date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi" },     # Cloud Run Jobs floor: 1 vCPU / 512Mi
  { name = "lab-second", image = "alpine:3.19", execute_on_apply = true, depends_on_jobs = ["lab-first"]
    command = ["/bin/sh", "-c"], args = ["echo 'lab-second ran after lab-first'"]
    cpu_limit = "1000m", memory_limit = "512Mi" },
]
cron_jobs = [{
  name = "daily-ping", schedule = "0 8 * * *", image = "curlimages/curl:8.11.1"
  command = ["sh", "-c"], args = ["curl -s -d 'scheduled ping' <your-SERVICE_URL>/<your-TOPIC>"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
additional_services = [{
  name = "nginx", image = "nginx:alpine", port = 80       # service $SERVICE-nginx, URL injected as NGINX_URL
}]
```

#### Step 2 — Apply

Creates the two jobs (run in order), the scheduled job and its trigger, the sibling service, and
a new ntfy revision carrying `NGINX_URL`. About 5–8 minutes.

#### Step 3 — Verify

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs run "$SERVICE-daily-ping-trigger" --location="$REGION" --project="$PROJECT"
sleep 60; curl -s "$SERVICE_URL/$TOPIC/json?poll=1" | grep "scheduled ping"
gcloud run services list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-nginx" --format="value(metadata.name)"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 NGINX_URL
```

Job chaining, cron scheduling and sibling services are verified on `Odoo_CloudRun` and `App_CloudRun`; the publishing cron job is *code only*.

#### Watch out for

- Siblings are internal-only, while their injected URL is a public `run.app` address: to call
  one from ntfy's side you would need `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 5). ntfy itself
  never calls it; the sibling only demonstrates the wiring.
- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.
- A job with `mount_nfs = true` sees the NFS share, including ntfy's cache when Lab 11 is on —
  keep such jobs read-only.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** tune ntfy's probes, get an uptime check that pages you, and add your own metric alert.

**You will:** adjust the live liveness probe · create an uptime check on `/v1/health` · add a request-volume alert.
**Time:** 20 min · **Cost:** small (uptime check) · **Prerequisites:** `support_users` (Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. Ntfy exposes /v1/health for health checks. Example: &#123; enabled = true, type = "HTTP", path = "/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. Example: &#123; enabled = true, type = "HTTP", path = "/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check. Example: &#123; enabled = true, path = "/v1/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe passed to Ntfy_Common. Example: &#123; enabled = true, type = "HTTP", path = "/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe passed to Ntfy_Common. Example: &#123; enabled = true, type = "HTTP", path = "/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |

`startup_probe` and `liveness_probe` are this module's own variables and are the live ones: the
ntfy configuration hands them to the foundation, which builds the revision's probes from them.
`startup_probe_config` and `health_check_config` are not read on this path.

#### Step 1 — Configure

```hcl
uptime_check_config = { enabled = true, path = "/v1/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/v1/health"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 60, failure_threshold = 3
}
```

#### Step 2 — Apply

Creates the uptime check (the service keeps one instance, so it is allowed), its failure alert
(when `support_users` is set) and your alert policy, and rolls a new revision for the probe
change. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|path:|periodSeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: the liveness probe shows `periodSeconds: 60`; an uptime check on `/v1/health`; a
policy `$SERVICE-request-volume`. *Verified on `App_CloudRun`; not re-run on ntfy.*

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself.
- `min_instance_count = 0` removes the uptime check: a check against a scale-to-zero service
  either reports it down while it sleeps or keeps it warm.
- Subscribers hold long-lived streams; request-latency alerts on ntfy measure stream durations,
  not slowness.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/v1/health" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/v1/health"
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3
}
```

---

### Lab 15 — Access & Networking (Group 15)

> **Objective:** control who can reach the service and how it reaches out, and read Cloud Run's 404s correctly.

**You will:** pin the network by name · restrict ingress to internal and see the internal-ingress 404 · route all egress through the VPC · learn the three 404 shapes.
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
network_name       = "<services-gcp-network>"    # the network shown above, e.g. vpc-network-<tenant-prefix>
ingress_settings   = "internal"                  # Group 5: no direct internet access
vpc_egress_setting = "ALL_TRAFFIC"               # Group 5: all outbound traffic through the VPC
```

On ntfy's form only `network_name` is in this group; the ingress and egress fields are Group 5
(Lab 5).

#### Step 2 — Apply

**Update**. Updates the service's ingress and creates a new revision for the egress/network change (~2 min).

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "ingress|vpc-access-egress|network-interfaces" -A2
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/v1/health"     # expect 404
curl -s "$SERVICE_URL/v1/health" | grep -o "<title>[^<]*</title>"     # expect <title>404 Page not found</title>
```

Three different 404s present as "404 with no container logs" — the title tells them apart:

| Title | Meaning | Fix |
|---|---|---|
| `404 Not Found` (the app's page) | The path does not exist in the app | Use a real path |
| `Error 404 (Not Found)!!1` (Google's page) | Missing `run.invoker` for the caller, or a path the front end owns (`/healthz`) | Check `gcloud run services get-iam-policy`; avoid `/healthz` externally |
| `404 Page not found` | Ingress rejected the request (internal-only) | Call from inside the VPC or relax `ingress_settings` |

*Verified on `App_CloudRun`; not re-run on ntfy.*

#### Explore further

- With ingress `internal`, a Lab 13 cron job publishing to `$SERVICE_URL/$TOPIC` succeeds only from inside the VPC with `ALL_TRAFFIC` egress; your workstation gets the 404.
- Egress affects only ntfy's outbound calls (web push, upstream forwarding); inbound clients see no difference.

#### Watch out for

- `PRIVATE_RANGES_ONLY` sends calls to *public* addresses — including another service's `run.app` URL — straight to the internet, outside the VPC. Internal-only targets then reject them (Lab 7).
- `ALL_TRAFFIC` changes the app's outbound IP to the VPC's Cloud NAT address.
- Pinning `network_name` to a network that is not `Services_GCP`'s disables discovery of the shared NFS server, which matters once the cache is on NFS (Lab 11).

#### Revert

```hcl
ingress_settings   = "all"
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
network_name       = ""
```

---


---

### Lab 16 — Redis Cache (Group 16)

> **Objective:** read exactly which Redis variables the module would inject, and see that ntfy does not use them.

**You will:** turn Redis on and read the injected variables · turn it off again.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Enables Redis configuration for the application by injecting REDIS_HOST and REDIS_PORT environment variables into the Cloud Run service. Ntfy does not require Redis; leave as false unless integrating an external Redis instance. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server injected as the REDIS_HOST environment variable. Only used when enable_redis is true. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | Injected as `REDIS_PORT`. |

ntfy has no Redis support: its cache is the SQLite file. The module only injects `REDIS_*`
environment variables, which nothing in ntfy reads. `redis_auth` is declared on this module but
hidden (Group 0) and not passed to the foundation, so the password variant cannot be exercised
here.

#### Step 1 — Configure

```hcl
enable_redis = true
redis_port   = "6379"
```

With `redis_host` empty the foundation uses the shared NFS server as the Redis host. In a project
with no discoverable NFS server and `enable_nfs = false`, the plan fails because there is no host
to fall back to.

#### Step 2 — Apply

**Update**. A new revision with the variables (~2 min).

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "REDIS|NFS_SERVER"
# REDIS_HOST (= NFS_SERVER_IP when redis_host is empty), REDIS_PORT 6379, REDIS_URL redis://…:6379
```

*Verified on `App_CloudRun`; not re-run on ntfy.*

#### Watch out for

- Redis on for an app that does not use it costs nothing directly but adds a dependency on the
  NFS server; leave it off on ntfy.

#### Revert

```hcl
enable_redis = false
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

*Verified on `App_CloudRun`; not re-run on ntfy.*

#### Explore further

- Read a secret (for example Lab 6's `gcloud secrets versions access latest --secret=lab-api-key --project="$PROJECT"`) and find the DATA_READ entry for it in Logs Explorer — it only exists with audit logging on.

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

1. **Inspect the service and its revisions** (each deploy creates an immutable revision; traffic
   shifts to the newest healthy one):

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Scale** — for ntfy, don't: keep `min_instance_count = max_instance_count = 1` (Lab 4). The
   module owns the service spec, so any scaling change is made with **Update**, not a manual
   `gcloud` edit.

3. **Update the application version** with **Update** (Lab 3). ntfy tags start with `v`; `latest`
   is pinned to `v2.39.0`. A new revision starts with an empty cache unless NFS is on (Lab 11).

4. **Turn on access control** before real use: ntfy reads its user database from `NTFY_AUTH_FILE`
   and the default permission from `NTFY_AUTH_DEFAULT_ACCESS` (`deny-all` for a private server).
   The auth file must be on durable storage — on Cloud Run that means the NFS share (Lab 11), for
   example `NTFY_AUTH_FILE = "/var/cache/ntfy/user.db"` (Lab 6). Cloud Run has no shell into the
   instance, so create users with a one-off Cloud Run job that runs the ntfy image with
   `mount_nfs = true` and `ntfy user add` (Lab 13). *ntfy product behaviour, not tested here.*

5. **Mind regional quotas.** This service holds one instance and a full vCPU 24/7 by design. Never
   use `gcloud run services update --scaling=0`, which pins the service to zero instances
   permanently while still reporting `Ready`; use `min_instance_count = 0` through **Update** if
   you must park it (Lab 4).

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — the start script prints `Listen`, `Cache` and (when set) `BaseURL`, then ntfy's own
   log:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Logs Explorer filter: `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Monitoring** — open the Cloud Run dashboard for the service and review request count,
   instance count and CPU / memory utilisation. Memory matters on ntfy: the ephemeral cache lives
   in the in-memory filesystem. The module creates CPU and memory alert policies when monitoring
   is configured (`support_users`, `alert_policies` or an uptime check); an uptime check exists
   only if you enabled it (Lab 14).

3. **Audit trail** — with `enable_audit_logging = true` (Lab 22), data-access entries for secrets
   and KMS appear under **Logging → Logs Explorer** with `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Task 5 — Troubleshoot & debug [Manual]

- **Revision unhealthy / service won't serve:** read the latest revision's logs. A wrong
  `container_port`, an overridden `NTFY_LISTEN_HTTP`, or a probe path other than `/v1/health`
  keeps the revision from becoming ready while traffic stays on the previous one.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 with no container logs:** read the page title (Lab 15) — ntfy's 404, Google's 404 (missing
  `run.invoker` or a front-end-owned path like `/healthz`), or the ingress 404 (`404 Page not
  found`). Check `gcloud run services get-iam-policy "$SERVICE" …` for `allUsers` first.
- **Messages disappear after a deploy or an idle period:** the cache is ephemeral (the baseline)
  or the instance was reaped (`min_instance_count = 0`). Put it on NFS (Lab 11).
- **A subscriber misses messages:** more than one instance or revision is serving (Lab 4). Check
  `maxScale` and `traffic_split`.
- **The start log shows `WARN: cache dir … is not writable … falling back to /tmp/ntfy`:** the
  NFS mount is not writable; the cache went to ephemeral `/tmp`. Check the volume and mount path.
- **429 Too Many Requests from ntfy with little traffic:** every client may count as one visitor
  (Lab 6, *Watch out for*).
- **Scripts or phones get 403 / a Google sign-in page:** IAP is on (Lab 5).
- **WAF probes still return 200:** Cloud Armor rules take 5–10 minutes after the apply (Lab 10).
- **Plan fails on IAP, the fence, a backup import, custom SQL, rotation or the Cloud SQL proxy:**
  read the message — these guards fire before anything is changed (Labs 2, 4, 5, 7, 9, 12).
- **Image build failed:** review **Cloud Build → History**; the service keeps its previous image.
- **`Quota exceeded` / 503 with no logs on cold start:** regional Cloud Run CPU quota is exhausted
  by always-on services; scale others down and wait a few minutes.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Cloud Run service,
any secrets the labs created through the module, the GCS buckets, Cloud Run Jobs, the load
balancer from Lab 10, the deployment's directory on the NFS share (with the cache, if Lab 11 is
on) and Artifact Registry images. Resources owned by **Services_GCP** (the VPC, NFS server,
registry) are managed separately and are not removed here.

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

### ntfy-specific notes for Tasks 3–6

- **The cache is the data.** Every message ntfy holds is in `/var/cache/ntfy/cache.db`: in memory
  on the baseline, on the NFS share with Lab 11.
- **ntfy is open by default.** Anyone with the URL and a topic name can publish and subscribe
  until you configure access control (Task 3, step 4).
- **One instance only** (Lab 4).
- **Health path.** `/v1/health` answers `{"healthy":true}` without credentials; use it for probes
  and uptime checks, never `/healthz`.
- **Region is fixed.** `region` is not update-safe; moving it replaces the service.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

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
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `max_revisions_to_retain` | `7` | Yes | Maximum number of Cloud Run revisions to keep after each deployment. Set to 0 to disable pruning. Not referenced — setting this variable has no effect on deployment in this application module. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for the Binary Authorization policy. Not referenced — setting this variable has no effect on deployment in this application module. |
| `additional_containers` | `[]` | Yes | In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). Use for sidecars the app must reach over a non-HTTP/loopback protocol that Cloud Run service-to-service cannot carry, e.g. a MongoDB the app connects to at 127.0.0.1:27017. The main (ingress) container starts after every sidecar whose startup_tcp_port is set. mount_nfs mounts the shared Filestore volume (requires enable_nfs=true) at nfs_mount_path, e.g. for a database data dir. Example: [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `container_resources` | see `variables.tf` | Yes | CPU/memory limits (optional `cpu_request`, `mem_request`). |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for an initialization or database setup job execution to finish before it aborts. Bounds the provisioners that run jobs via `gcloud run jobs execute --wait`, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own task timeout times (max_retries + 1), plus a margin. |
| `module_writable_secret_ids` | `{}` | Yes | Secret Manager secret IDs where the workload SA needs secretVersionAdder (write) access. Set by app modules whose post-install hooks write values back to SM. Leave empty when deploying standalone. |
| `prereq_subnet_cidr_override` | `""` | **No** | Primary subnet CIDR of the **inline** VPC (standalone mode only). Empty = a unique /24 derived per deployment. Ignored on a `Services_GCP` foundation, so this lab does not change it. |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run ntfy as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size CPU/memory, see why ntfy keeps one always-on instance, and what traffic splitting does to its cache |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL, put Google sign-in in front of ntfy, and grant the service account extra roles |
| Lab 6 — Environment Variables & Secrets | Configure ntfy through environment variables and Secret Manager, and watch a credential-named plain value get moved into a secret |
| Lab 7 — Backup & Maintenance | See why the database backup has nothing to back up, watch the plan refuse an import, and copy ntfy's cache instead |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through the GitHub trigger and Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | See the plan refuse custom SQL on an app with no database, and understand the NFS discovery settings in this group |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front ntfy with a global HTTPS load balancer, a WAF and a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | Put ntfy's message cache on the shared NFS share, add a bucket and a GCS Fuse mount |
| Lab 12 — Database Backend | Confirm ntfy has no database, see the plan refuse rotation, and inject the service URL under ntfy's own variable name |
| Lab 13 — Cron Jobs, Additional Services & Sidecars | Add ordered init jobs, a scheduled job that publishes to a topic, and a sibling service |
| Lab 14 — Observability & Health | Tune ntfy's live probes, create an uptime check and a custom alert |
| Lab 15 — Access & Networking | Pin the VPC network by name, restrict ingress, and tell Cloud Run's three 404s apart |
| Lab 16 — Redis Cache | Read exactly which Redis variables the module would inject, and why ntfy does not use them |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
