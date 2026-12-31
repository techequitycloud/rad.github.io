---
title: "Penpot on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Penpot on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Penpot on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Penpot_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 40–50 minutes, most of it waiting for the first
deploy; each feature lab 10–40 minutes; every lab end to end about 7–8 hours.

Penpot is an open-source design and prototyping platform — vector design, interactive prototypes
and shared component libraries, edited in the browser and collaboratively in real time. The
**Penpot on Cloud Run** module deploys it as **one Cloud Run v2 service (gen2) with three
containers**, following Penpot's own Docker layout:

- **`frontend`** — the ingress container, `penpotapp/frontend:<application_version>` on port 8080:
  nginx serving the web app and proxying `/api` and `/ws` to the backend and exporter on
  `localhost`. The module patches nginx's proxy buffers before start (Cloud Run's response
  headers exceed the defaults) and creates an empty optional theme stylesheet.
- **`backend`** — `penpotapp/backend:<application_version>`, the Java API on `localhost:6060`. A
  small start-up wrapper builds `PENPOT_DATABASE_URI` from the injected database variables (the
  instance's private IP), `PENPOT_REDIS_URI` from `REDIS_HOST`, and then runs Penpot's own start
  script. Penpot applies its database migrations itself on start.
- **`exporter`** — `penpotapp/exporter:<application_version>`, headless Chromium on
  `localhost:6061` for PDF/PNG/SVG exports.

All three images are prebuilt (no Cloud Build step). Around them the shared Penpot configuration
adds a **`db-init` job** (database role and database), a **`penpot-first-admin` job** that makes the
first account, a generated **`PENPOT_SECRET_KEY`**, and a private bucket **`gcs-$SERVICE-assets`**,
which Penpot does not use: uploaded images and fonts go to the shared network disk (NFS), where both
the backend and the frontend can read them. Everything else — networking, secrets, jobs, backups,
security and monitoring — comes from the App_CloudRun foundation.

Two wiring choices matter throughout the lab:

- **Redis is mandatory.** Penpot uses it for real-time collaboration (WebSocket pub/sub) and the
  exporter. With `redis_host` empty, Redis is the `Services_GCP` NFS server VM. The same server holds
  the shared disk with Penpot's uploads, so `enable_nfs` defaults to `true`.
- **Penpot's public address is fixed to the predicted `run.app` URL**
  (`https://<service>-<project-number>.<region>.run.app`): the module computes it and passes it
  to all three containers as `PENPOT_PUBLIC_URI`. Open Penpot at that address.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not Penpot's
design features. It is many labs in one: everyone deploys and verifies a baseline, then you pick
the feature labs you care about from the menu below.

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

## Objectives

By the end of this lab you will be able to:

- Deploy Penpot from the RAD platform, sign in with the first account, and locate every resource it
  provisions, including the three containers of its one Cloud Run service.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Recognise the settings this module shows but does not use.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, Cloud SQL networking, the NFS server VM that
  also runs Redis, Artifact Registry, and shared service accounts this module
  depends on). You do not need to deploy this yourself first — the platform
  automatically detects whether it already exists in the target project and
  provisions it before this module if not (see Task 1).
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

Task 1 adds `SERVICE`, `SERVICE_URL`, `DB_SECRET` and `SQL_INSTANCE`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Penpot (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform mirrors the frontend image into Artifact Registry, creates the database password
   and `PENPOT_SECRET_KEY`, the `assets` bucket, runs the `db-init` and `penpot-first-admin` jobs and
   starts the service.
   The backend container starts first and must open port 6060 before the frontend starts; on its
   first start Penpot creates its schema. First deploys take roughly **20–35 minutes** (Cloud SQL
   creation dominates when `Services_GCP` does not already provide it).

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~penpot" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~${SERVICE}$" --format="value(name)" --limit=1)
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   SQL_INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

The baseline with defaults: three containers in one revision — frontend 1 vCPU / 512 MiB,
backend 2 vCPU / 2 GiB (JVM heap 512 MB–1 GB), exporter 1 vCPU / 2 GiB — request-based CPU
(`cpu_always_allocated = false`), scale to zero (`min_instance_count = 0`), one instance at most,
a 3600-second request timeout (WebSockets), a TCP startup probe on the frontend and no liveness
probe; the Cloud SQL socket mounted at `/cloudsql` (Penpot connects over the private IP
instead), the NFS share at `/opt/data` in the frontend and at `/mnt/nfs` in the backend, and two buckets: `gcs-$SERVICE-assets` and the
foundation's `gcs-$SERVICE-backups`.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The Google Cloud project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm the service and its three containers:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="value(status.conditions[0].type,status.conditions[0].status)"            # Ready True
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="value(spec.template.spec.containers[].name)"                                # three names: the frontend, backend, exporter
   curl -s -o /dev/null -w "%{http_code} %{size_download}\n" "$SERVICE_URL/"            # 200 and the web app's size
   ```

   In the 2026-09-08 record the service URL returned the Penpot web app (268666 bytes).

2. Check which address Penpot was given. `PENPOT_PUBLIC_URI` is the predicted
   `https://<service>-<project-number>.<region>.run.app` URL, which can differ in form from
   `$SERVICE_URL`; both reach the same service, but use the one Penpot was given in the browser:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; [print(c.get('name','main'), e['value']) for c in json.load(sys.stdin)['spec']['template']['spec']['containers'] for e in c.get('env',[]) if e['name']=='PENPOT_PUBLIC_URI']"
   ```

3. Check the backend started cleanly and found its database and Redis:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
     | grep -i -E "migrat|redis|exception|error" | tail -20
   ```

4. Open the `PENPOT_PUBLIC_URI` address and sign in with `admin@example.com` (or your
   `admin_email`). Registration is closed, so the job `penpot-first-admin` made this first account before
   the site opened; there is no setup wizard. Its password is in the secret
   `secret-<prefix>-penpot-admin-password`, which the output `admin_password_secret` names:

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~penpot-admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --project="$PROJECT" --secret="$ADMIN_SECRET"
   ```

5. See what else the baseline created:

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~penpot" --format="value(name)"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

   **Never rotate `PENPOT_SECRET_KEY` casually**: it signs Penpot's sessions and tokens, and
   replacing it signs everyone out.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Penpot as its own least-privilege service account inside a shared project.

**You will:** add support users and labels · switch the runtime identity to a dedicated service
account · read how the optional IAM-deny fence works and why it needs organisation-level access.
**Time:** 20–25 min · **Cost:** none · **Prerequisites / external setup:** the fence needs
`roles/iam.denyAdmin` and `roles/resourcemanager.tagAdmin`, and `iam.denyAdmin` can only be
granted at **organisation** (or folder) scope — a project Owner alone cannot enable it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users granted IAM access and monitoring alert notifications. |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources created by this module. |
| `dedicated_service_account_id` | `""` | **No** | Run this application as its OWN service account (this account ID, 6-30 characters: lowercase letters, digits and hyphens) instead of the tenant-shared cloudrun-sa-&lt;tenant>. The dedicated account gets only the network, Cloud SQL client and logging roles project-wide, plus access to this application's own secrets, buckets and jobs, so it cannot read other applications' secrets and they cannot read its. Use it for any application that runs instructions influenced by untrusted input, such as an AI agent. Empty keeps the shared account. Switching a running deployment can break an app that relied on the shared account's project-wide grants. |
| `fence_enabled` | `false` | **No** | Fences this application off inside a shared project: its secrets, buckets, service and jobs are tagged, and an IAM deny policy lets only its own service account and fence_administrators reach them, so the tenant-shared account loses its project-wide access to them. Requires dedicated_service_account_id. The deployer needs roles/resourcemanager.tagAdmin and roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Email addresses of people who may still reach this application's fenced resources when fence_enabled is on: whoever deploys it, and break-glass administrators. (e.g., ['admin@example.com']) |

#### Step 1 — Configure

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "design" } # lowercase keys/values
dedicated_service_account_id = "penpot-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: penpot-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~penpot-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Penpot still works under the new identity (secrets, database, shared disk)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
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
  it in a quiet period. Clearing it moves Penpot back to the shared account.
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

> **Objective:** change how Penpot is named and versioned, and trace a version change through to the three images and a new revision.

**You will:** set a display name and description · pin `application_version` and watch a new
revision roll out · confirm which name must never change.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"penpot"` | **No** | Internal identifier for the application. Must be lowercase with no spaces. (e.g., 'penpot') |
| `display_name` | `"Penpot - Open Source Design Tool"` | Yes | Human-readable name shown in the platform UI. |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. |
| `application_version` | `"latest"` | Yes | Version tag applied to the container images. (e.g., '2.3.0', 'latest') |

**What each setting really does in this module.**

- `application_version` is the tag of **all three** images — `penpotapp/frontend`,
  `penpotapp/backend` and `penpotapp/exporter`. They are prebuilt, so a version change pulls new
  images rather than running a build. Keep the three on one release: the module has no way to
  set them separately.
- `display_name` reaches the foundation as the application's display name (dashboards).
- `description` becomes the Cloud Run service's description.

#### Step 1 — Configure

```hcl
display_name        = "Penpot (lab)"
description         = "Penpot lab deployment"
application_version = "<a Penpot release tag>"   # 2.20.0 or newer; a tag published for penpotapp/frontend, backend and exporter
```

#### Step 2 — Apply

**Update**. The frontend image is mirrored into Artifact Registry, and a new revision starts with
the three new images; on its first start the backend applies any new database migrations. About
5 minutes.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; prebuilt-image handling is *verified on `Homepage`* (2026-11-18 representative run). This step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[].image)"     # three images on your tag (the frontend from Artifact Registry)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(description)"                               # Penpot lab deployment
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"       # 200
```

Your projects and files survive: they live in Cloud SQL and on the shared disk, not in the
revision.

#### Explore further

- `latest` installs **2.20.0**, the release the module was tested with, so the images in the revision
  carry that tag.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded
  in every resource name; a change creates a new service, database, bucket and
  `PENPOT_SECRET_KEY`, and orphans the old ones.
- Penpot's migrations do not run backwards; take a backup (Lab 9) before changing the version.
- `latest` does not follow Penpot's newest release: it stays on the tested one until the module changes it.

#### Revert

```hcl
display_name        = "Penpot - Open Source Design Tool"
description         = "Penpot - Open-source design and prototyping platform"
application_version = "latest"   # 2.20.0. If you installed a newer release, keep that tag instead
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Penpot within the limits of its three-container layout, remove cold starts,
> and roll out safely with traffic splitting.

**You will:** raise the backend's memory · see which CPU setting is fixed · keep a warm instance ·
tag and split traffic between revisions.
**Time:** 30–40 min · **Cost:** yes — `min_instance_count = 1` keeps an instance (4 vCPU across
the three containers) alive around the clock · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run services are deployed. Set to false to provision supporting infrastructure only. |
| `cpu_limit` | `"2000m"` | Yes | CPU limit for the Penpot backend container. (e.g., '2000m') |
| `memory_limit` | `"2Gi"` | Yes | Memory limit for the Penpot backend container. (e.g., '2Gi', '4Gi') |
| `cpu_always_allocated` | `false` | Yes | When true, CPU is allocated at all times (cpu_idle=false, instance-based billing). Defaulted to FALSE for cost-first COLD-START (request-based billing, paired with min_instance_count=0): CPU is billed only while serving a request and the service scales to zero when idle. TRADE-OFF: live multi-user collaboration (WebSocket) breaks; solo editing and the export engine work on-request. Set this true AND min_instance_count>=1 to restore continuous operation. |
| `min_instance_count` | `0` | Yes | Minimum number of backend instances. Set to 1 or more to keep Penpot warm for real-time collaboration. |
| `max_instance_count` | `1` | Yes | Maximum number of instances. NOTE: Penpot runs frontend+backend+exporter as 3 in-pod containers (~6 vCPU total), which Cloud Run caps at 2 max instances; assets-fs is also per-instance, so keep this at 1 (singleton) unless you move assets to shared storage. (e.g., 1) |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended). |
| `timeout_seconds` | `3600` | Yes | Maximum request duration in seconds. Increase for long export operations. Valid range: 0–3600. |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar enabling Unix socket connections to Cloud SQL. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Cloud Run service resource. |
| `enable_image_mirroring` | `true` | Yes | Mirrors container images into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Penpot's bundled frontend nginx serves HTTP/1.1, so use 'http1' (WebSockets work over HTTP/1.1 Upgrade on Cloud Run). 'h2c' sends HTTP/2 to the container, which the HTTP/1.1 nginx rejects ('PRI * HTTP/2.0' -> 400) -> 502 'protocol error'. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Path inside the container for the Cloud SQL Auth Proxy socket. |
| `traffic_split` | `[]` | Yes | Traffic allocation across Cloud Run revisions for canary deployments. All entries must sum to 100. Leave empty for latest revision only. |

**What sizes what on this module.** The three containers have fixed CPU: frontend 1 vCPU, backend
2 vCPU, exporter 1 vCPU — four in total, the most one Cloud Run instance allows here. **`cpu_limit`
is not used**: the module overrides it for every container. `memory_limit` sets the **backend's**
memory (default 2 GiB); the frontend stays at 512 MiB and the exporter at 2 GiB. Raise
`jvm_max_heap` (Lab 5) together with `memory_limit`. `container_port` is not the port Penpot
listens on here: the ingress is the frontend on 8080, fixed by the module.

`cpu_always_allocated` defaults to `false`. The foundation's own description of that variable
lists Penpot among the modules that should set it to `true`; that has not been measured on this
module.

#### Step 1 — Configure

```hcl
memory_limit         = "4Gi"     # backend container
cpu_always_allocated = true      # CPU between requests (WebSocket sessions, background work)
min_instance_count   = 1         # no cold starts: the JVM backend takes a while to start
max_instance_count   = 1
service_labels       = { tier = "design" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: |cpu:|memory:|minScale|maxScale|cpu-throttling|tier:|lab/owner"
```

Expected: three containers with `cpu` 1000m / 2000m / 1000m, the backend at `memory: 4Gi`,
`minScale: '1'`, `maxScale: '1'`, `cpu-throttling: 'false'`, plus your label and annotation.
Then confirm an instance stays warm: wait 20 minutes without traffic and time a request.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
```

#### Explore further

- **Traffic splitting / canary.** List revisions, then send 10 % to the newest and keep 90 % on
  the previous one, with a stable tag for each:

  ```hcl
  max_instance_count = 2   # two revisions serve at once during a split
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Verify with `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"`.
  Penpot's web app talks to its own `PENPOT_PUBLIC_URI`, so a page opened through a tag URL still
  sends its API calls to the main address.
- Set `cpu_limit = "4000m"` and apply: the containers' CPU does not change — confirming it is
  inert here.
- Try `min_instance_count = 3` with `max_instance_count = 2` to see the plan-time validation.

#### Watch out for

- **More than one instance has not been tested.** Real-time collaboration between instances goes
  through Redis pub/sub; keep `max_instance_count = 1` outside a canary.
- `min_instance_count = 1` is what makes the uptime check in Lab 16 possible; returning to 0
  removes it.
- Each instance holds four vCPU, so a warm instance draws noticeably on the regional Cloud Run
  CPU quota.

#### Revert

```hcl
memory_limit         = "2Gi"
cpu_always_allocated = false
min_instance_count   = 0
max_instance_count   = 1
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

---

### Lab 5 — Module settings (Group 5)

Change Penpot's feature flags and the backend's JVM heap, and read both back from the running containers.

**You will:** add a feature flag · resize the JVM heap within the backend's memory · read
`PENPOT_FLAGS` and `JVM_OPTS` back from the revision.
**Time:** 15–20 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `penpot_flags` | see `variables.tf` | Yes | Space-separated Penpot feature flags. Controls registration, login, demo users, and more. (e.g., 'disable-registration enable-login disable-demo-users') |
| `jvm_max_heap` | `"1g"` | Yes | JVM maximum heap size for the Penpot backend. Set relative to memory_limit. (e.g., '1g' for 2Gi container) |
| `jvm_min_heap` | `"512m"` | Yes | JVM initial heap size for the Penpot backend. (e.g., '512m') |

**What each setting really does.**

- `penpot_flags` becomes `PENPOT_FLAGS` on the frontend, the backend and the exporter. It is
  Penpot's own space-separated list of `enable-…`/`disable-…` flags; the default is
  `disable-registration enable-login disable-demo-users`. A
  registration flag here is ignored: `registration_open` decides whether visitors can create an account.
- `jvm_max_heap` and `jvm_min_heap` become `JVM_OPTS = "-Xmx<max> -Xms<min>"` on the backend.
  The heap must fit inside the backend's `memory_limit` (Lab 4) with room for the JVM's own
  overhead; the defaults (1 GB in 2 GiB) follow that rule.

#### Step 1 — Configure

```hcl
registration_open = true   # visitors can create an account
jvm_max_heap = "1536m"
jvm_min_heap = "768m"
```

#### Step 2 — Apply

**Update**. One new revision; the backend restarts with the new heap. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `App_CloudRun`* for how environment values reach a revision; these two Penpot settings were not exercised on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; [print(c.get('name','main'), e['name'], e.get('value')) for c in json.load(sys.stdin)['spec']['template']['spec']['containers'] for e in c.get('env',[]) if e['name'] in ('PENPOT_FLAGS','JVM_OPTS')]"
```

Expect `PENPOT_FLAGS` with your list on the containers that carry it, and
`JVM_OPTS -Xmx1536m -Xms768m` on the backend. Open Penpot in a private window: the
**Create an account** link is there now.

#### Explore further

- Set `jvm_max_heap` larger than `memory_limit` and watch the backend's start-up in the revision
  log; the container is killed for exceeding its memory rather than the JVM reporting an error.

#### Watch out for

- A misspelt flag is ignored by Penpot without an error; read the flag names from Penpot's own
  documentation for your release.
- With registration open, anyone who has the address can make an account. Close it again after the test.

#### Revert

```hcl
registration_open = false
jvm_max_heap = "1g"
jvm_min_heap = "512m"
```

---

### Lab 6 — Environment Variables & Secrets (Group 6)

> **Objective:** deliver configuration and credentials to the container the right way, and see the module protect a credential you put in the wrong place.

**You will:** add plain environment variables · reference an existing Secret Manager secret · watch a credential-named plain variable get converted into a secret · add a custom service annotation and service labels.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** create one secret (Step 1).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision. Use for non-sensitive Penpot configuration. |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of env var name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created before proceeding. Valid range: 0–300. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. (e.g., '2592000s' for 30 days) |

**Where the values land.** `environment_variables` reaches the frontend (the main container) and,
through the Penpot configuration, the backend as well, where a key you set overrides the module's
own value. Keys meant for Penpot's backend use Penpot's `PENPOT_` names.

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

### Lab 7 — Module settings (Group 7)

Give Penpot an SMTP server for invitations, password resets and notifications, and supply the password it needs.

**You will:** turn SMTP on · deliver the SMTP password as a secret · read the mail settings back
from the backend · send a test mail through Penpot.
**Time:** 15–20 min · **Cost:** none · **Prerequisites / external setup:** **an account with a
mail provider** (host, port, user name and password). Not tested on this module.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `smtp_enabled` | `false` | Yes | Enable SMTP email sending for invitations and notifications. |
| `smtp_from` | `""` | Yes | Default sender email address. (e.g., 'noreply@example.com') |
| `smtp_reply_to` | `""` | Yes | Default reply-to email address. |
| `smtp_host` | `""` | Yes | SMTP server hostname. (e.g., 'smtp.sendgrid.net') |
| `smtp_port` | `587` | Yes | SMTP server port. (e.g., 587 for STARTTLS, 465 for SSL) |
| `smtp_username` | `""` | Yes | SMTP authentication username. |
| `smtp_use_tls` | `true` | Yes | Enable STARTTLS for SMTP connections. |
| `smtp_use_ssl` | `false` | Yes | Enable SSL/TLS for SMTP connections. |

**What each setting really does.** With `smtp_enabled = false` (the default) the backend receives
only `PENPOT_SMTP_ENABLED = "false"`. With it `true`, the backend also receives
`PENPOT_SMTP_DEFAULT_FROM`, `PENPOT_SMTP_DEFAULT_REPLY_TO`, `PENPOT_SMTP_HOST`, `PENPOT_SMTP_PORT`,
`PENPOT_SMTP_USERNAME`, `PENPOT_SMTP_USE_TLS` and `PENPOT_SMTP_USE_SSL`. **There is no SMTP
password variable**: supply `PENPOT_SMTP_PASSWORD` yourself through
`secret_environment_variables` (Lab 6), as below.

#### Step 1 — Configure

Store the password in Secret Manager first, pinned to your region:

```bash
printf '%s' '<smtp-password>' | gcloud secrets create penpot-smtp-password --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
smtp_enabled  = true
smtp_host     = "smtp.<your-provider>"
smtp_port     = 587
smtp_username = "<smtp-user>"
smtp_use_tls  = true      # STARTTLS on 587
smtp_use_ssl  = false     # true (with port 465) for implicit TLS
smtp_from     = "penpot@<your-domain>"
smtp_reply_to = "penpot@<your-domain>"
secret_environment_variables = { PENPOT_SMTP_PASSWORD = "penpot-smtp-password" }
```

#### Step 2 — Apply

**Update**. One new revision. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `App_CloudRun`* for how plain and secret values reach a revision; Penpot's mail delivery was not exercised on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; [print(c.get('name','main'), e['name'], e.get('value', '<secret>')) for c in json.load(sys.stdin)['spec']['template']['spec']['containers'] for e in c.get('env',[]) if e['name'].startswith('PENPOT_SMTP')]"
```

Expect the backend to carry the `PENPOT_SMTP_*` values and `PENPOT_SMTP_PASSWORD` as a secret
reference. Then use **Forgot password** on Penpot's sign-in page for your account and check the
mailbox, or invite a colleague to your team.

#### Watch out for

- If the password reaches only the frontend, the backend cannot authenticate to the mail server:
  check which containers list `PENPOT_SMTP_PASSWORD` in the output above.
- Port and TLS mode must match: 587 with `smtp_use_tls = true`, or 465 with `smtp_use_ssl = true`.

#### Revert

```hcl
smtp_enabled                 = false
smtp_host                    = ""
smtp_username                = ""
smtp_from                    = ""
smtp_reply_to                = ""
secret_environment_variables = {}
```

Then delete the secret: `gcloud secrets delete penpot-smtp-password --project="$PROJECT" --quiet`.

---

### Lab 8 — Ingress, VPC & IAP (Group 8)

> **Objective:** control which networks can reach Penpot's `run.app` URL and require a Google
> sign-in before anyone sees Penpot.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the Cloud
Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Controls which traffic sources reach the Cloud Run service. Use 'all' for public access. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Controls outbound traffic routing through the VPC. |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy to require Google identity authentication. |
| `iap_authorized_users` | `[]` | Yes | Users or service accounts granted access through IAP. |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. |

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
curl -s "$SERVICE_URL/api/health" | grep -o "<title>[^<]*</title>"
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

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"`
  now returns **403**, while a browser signed in as an authorised user reaches the Penpot sign-in page.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Penpot reachable by
  nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Penpot's outbound calls (SMTP, font and image fetches)
  through Cloud NAT. Check the service still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; Penpot's own 404 page =
  wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 14's `enable_cdn`.
- IAP adds a sign-in in front of Penpot; Penpot still requires its own login behind it.
- Penpot's real-time collaboration uses a WebSocket on `/ws`; check that two signed-in users
  editing one file still see each other's changes with IAP on (not tested on this module).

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

### Lab 9 — Backup & Maintenance (Group 9)

> **Objective:** schedule database backups, take one on demand, and understand what this module lets you restore.

**You will:** change the backup schedule and retention · run an on-demand backup and find the
file · see which file a restore actually reads.
**Time:** 20–30 min · **Cost:** low (bucket storage) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated database backup. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Days to retain backup files. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import during deployment. |
| `backup_source` | `"gcs"` | **No** | Source for backup import: 'gcs' or 'gdrive'. |
| `backup_format` | `"sql"` | Yes | Format of the backup file. (e.g., 'sql') |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

**`backup_file` is the file a restore reads**, as a bare file name inside the module's backups
bucket. `enable_backup_import = true` restores `gs://gcs-$SERVICE-backups/<backup_file>` (default
`backup.sql`); nothing stages that file for Penpot, so you must upload your dump under that name
first (see *Explore further*). The backup covers the database, the shared disk with Penpot's uploaded
images and fonts, and the module's buckets (`backup_include_buckets`, on by default).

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
- **Restoring through the module (not run on this module).** Upload a PostgreSQL dump as
  `gs://gcs-$SERVICE-backups/backup.sql`, then set `enable_backup_import = true` (with
  `backup_source = "gcs"`, `backup_format = "sql"`) and apply; set it back to `false` afterwards.
  A restore only goes into a database without tables, so use it on a new site. Penpot applies any
  newer migrations on its next start.

#### Watch out for

- An import never replaces the data of a running site: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Set `enable_backup_import = false` and update again.
- A dump of the database alone does not hold the uploaded images; the archive that the backup job writes does.
- Turning `enable_backup_import` on without uploading the file first gives an import job with no
  file to read, and the apply fails with it.
- An import that fails with `password authentication failed` usually means the database password
  and secret have diverged (see Lab 13, `database_password_length`); re-run `$SERVICE-db-create`.

#### Revert

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

---

### Lab 10 — CI/CD & GitHub Integration (Group 10)

> **Objective:** switch Binary Authorization on for the service, see what it does and does not do, and understand (or run) the GitHub-driven build and Cloud Deploy promotion pipeline.

**You will:** enable Binary Authorization and read the setting back from the service and its siblings · see a plan-time guard on the Cloud Deploy toggles · *(external)* connect a GitHub repository and build on push · *(external)* promote a release through dev → staging → prod.
**Time:** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Cost:** none (Cloud Deploy stages add services) · **Prerequisites / external setup:** **[External setup required]** for CI/CD only — a GitHub repository you control and either a Personal Access Token (scopes `repo`, `admin:repo_hook`) or a Cloud Build GitHub App installation ID. Binary Authorization needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger for automated deployments. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository. (e.g., 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Yes | GitHub Personal Access Token for Cloud Build authentication. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced Cloud Build trigger configuration. |
| `enable_cloud_deploy` | `false` | **No** | Switches CI/CD to a managed Google Cloud Deploy pipeline. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of Cloud Deploy pipeline stages. Removing a stage from the list deletes the database and the buckets of that stage. |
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

### Lab 11 — Custom Initialisation & SQL (Group 11)

> **Objective:** run your own ordered SQL scripts against the Penpot database as part of a deployment.

**You will:** stage two interdependent scripts in a bucket · run them through the module's job · prove they ran in lexicographic order with the app user's privileges.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket for the scripts. This lab uses the module's backups bucket, `gcs-$SERVICE-backups` — not `gcs-$SERVICE-assets`, which belongs to Penpot's configuration.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket during provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket name containing SQL scripts. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix in the GCS bucket for SQL scripts. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as root database user. |

#### Step 1 — Configure

Stage two scripts where the second depends on the first, so the wrong order would fail loudly.
They use their own table and do not touch Penpot's tables:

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

- Add `03-grant.sql` with `CREATE EXTENSION IF NOT EXISTS pg_trgm;` and re-run with `use_root = false`, then `true`, to see which statements need the root user.
- Set `enable_custom_sql_scripts = true` with an empty path and read the plan-time error (an empty prefix would silently run nothing).

#### Watch out for

- Every `.sql` under the prefix runs, on every apply where the job executes — write idempotent scripts (`IF NOT EXISTS`).
- Do not edit Penpot's own tables this way: its migrations own that schema.
- `use_root = true` runs arbitrary SQL with instance-wide privileges on a **shared** instance.

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket/path; apply. Delete the staged files: `gcloud storage rm "gs://gcs-$SERVICE-backups/sqlscripts/**"`. The `lab_order` table stays in the database.

---

### Lab 12 — Cloud Storage & NFS (Group 12)

> **Objective:** see where Penpot keeps uploads, add a bucket and a GCS Fuse mount, and understand
> why the NFS share must stay on.

**You will:** read the backend's storage settings · add a bucket and a GCS Fuse mount · see the two
things NFS does here.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised in the reference test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after database password rotation before restarting the service. |
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions the Penpot GCS assets bucket. |
| `storage_buckets` | `[]` | **No** | Additional GCS buckets to provision for the application. |
| `enable_nfs` | `true` | **No** | Provisions a shared network folder (NFS) for shared storage. Required when no external redis_host is provided. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Container path for the NFS mount. (e.g., '/mnt/nfs') |
| `nfs_instance_name` | `""` | **No** | Existing NFS GCE VM name. Leave empty to auto-discover or create one. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the NFS GCE VM when auto-creating. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |
| `gcs_volumes` | `[]` | **No** | GCS Fuse volume mounts inside the container. |
| `manage_storage_kms_iam` | `false` | **No** | Creates a CMEK KMS keyring and enables CMEK encryption on storage buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | Enables CMEK encryption of container images in Artifact Registry. |

**Where Penpot keeps its data.** Projects, files and accounts are in Cloud SQL. Uploaded images and
fonts go to the **shared disk**: the backend writes them to `<nfs_mount_path>/assets`
(`PENPOT_OBJECTS_STORAGE_BACKEND = "fs"`, `PENPOT_OBJECTS_STORAGE_FS_DIRECTORY = /mnt/nfs/assets`),
and the frontend sends them to the browser from the same folder, mounted there at `/opt/data`. The
module also creates the bucket `gcs-$SERVICE-assets`, but Penpot does not write to it. No upload has
been exercised on this module for this lab.

**NFS** therefore does two things: it holds the uploads, and its server VM is the default Redis host.
Turning `enable_nfs` off without a `redis_host` fails the plan; with a `redis_host` the site starts,
but uploads then go to a folder inside the container and are lost at a restart.

**`enable_auto_password_rotation` and `rotation_propagation_delay_sec`** sit in this group on the
form, but they rotate the database password; Lab 13 walks through them.

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the extra mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-media` and rolls a new revision with the extra volume. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# expect gcs-$SERVICE-assets, gcs-$SERVICE-media and gcs-$SERVICE-backups
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|server:"
# expect gcs-$SERVICE-media at /mnt/gcs-media, the shared disk at /opt/data (frontend) and /mnt/nfs (backend), and /cloudsql
```

Then look at where the backend stores uploads:

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; [print(c.get('name','main'), e['name'], e.get('value')) for c in json.load(sys.stdin)['spec']['template']['spec']['containers'] for e in c.get('env',[]) if e['name'].startswith('PENPOT_OBJECTS_STORAGE')]"
# expect on the backend: PENPOT_OBJECTS_STORAGE_BACKEND fs and PENPOT_OBJECTS_STORAGE_FS_DIRECTORY /mnt/nfs/assets
```

In Penpot, create a file and drag an image onto the canvas. Force a new revision and reopen the
file: the image should still load, because it is on the shared disk, not in the revision.

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

(The next **Update** removes the `LAB_RESTART` variable again; that is harmless.) This
upload-and-reload check has not been run on this module.

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-assets" --format="value(default_kms_key)"`.

#### Watch out for

- **Do not restate `assets` in `storage_buckets`.** Your entry would win over the module's and
  could change its settings; the default list is empty for that reason.
- Removing an entry you added deletes that bucket and its contents (`force_destroy` defaults to
  true).
- `gcs_volumes` mounts into the frontend (nginx) container; Penpot's backend does not read it.
- Do not turn `enable_nfs` off: the uploads live there, and so does the default Redis (Lab 17).

#### Revert

```hcl
storage_buckets = []
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-media`.

---

### Lab 13 — Database Backend (Group 13)

> **Objective:** find Penpot's database identity, see which settings really name it, and rotate its password automatically without breaking Penpot.

**You will:** read the database variables the backend builds its connection from · confirm which
variables are inert · enable automatic password rotation (Lab 12's two settings) and run it end to
end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine. Penpot requires PostgreSQL. |
| `db_name` | `"penpot"` | Yes | Name of the PostgreSQL database to create. (e.g., 'penpot') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"penpot"` | Yes | Database user for Penpot. (e.g., 'penpot') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | **No** | Length of the generated database password. Valid range: 16–64. WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |

**`db_name` and `db_user` do not name anything.** The foundation always creates the database and
user under names derived from the service name (`$SERVICE`, hyphens become underscores) and
injects them as `DB_NAME` and `DB_USER`. The backend's start-up wrapper builds
`PENPOT_DATABASE_URI = postgresql://$DB_IP:5432/$DB_NAME` and sets the user name and password from
`DB_USER` and `DB_PASSWORD` — so Penpot connects over TCP to the instance's **private IP**; the
Cloud SQL socket at `/cloudsql` is mounted but unused. Penpot runs on PostgreSQL only: **do not
change `database_type`.**

#### Step 1 — Configure

```hcl
enable_auto_password_rotation  = true     # Group 12 on the form
rotation_propagation_delay_sec = 90
```

#### Step 2 — Apply

**Update**. Adds the rotation job, a dispatcher service, an Eventarc trigger and a dedicated
rotator service account (~4 min).

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# The variables the backend builds its connection from
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|DB_NAME|DB_USER|DB_PASSWORD"
```

Expect `DB_HOST = /cloudsql/<project>:<region>:<instance>`, `DB_IP = <private IP>`, `DB_NAME`
and `DB_USER` equal to the service name with underscores, and `DB_PASSWORD` as a secret
reference. The backend inherits these from the main container.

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
then sign in to Penpot and open your projects list, which reads the database. Check the log for
connection errors:

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
  | grep -i -E "password authentication|PSQLException|connection refused" || echo "no DB auth errors"
```

#### Explore further

- Set `db_name = "labdb"` and apply: no `labdb` database appears
  (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`) and `DB_NAME` is
  unchanged.

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** It writes a
  new password to Secret Manager while the database still holds the old one. Recover by
  re-running the idempotent database job:
  `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`.
  Use `enable_auto_password_rotation` to change passwords.
- **Do not change `database_type`.** Penpot runs on PostgreSQL only.

#### Revert

Set `enable_auto_password_rotation = false` and apply. The rotation job, dispatcher, trigger and
rotator account are removed; the database keeps the most recent password, which matches the
latest secret version.

---

### Lab 14 — Cloud Armor, Domains & Artifact Registry (Group 14)

> **Objective:** build a global HTTPS load balancer with a web application firewall and optional
> CDN in front of the service, and see why Penpot's fixed public address limits it.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach the
service on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · see
what happens to Penpot's own address.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables Cloud Armor WAF fronted by a Global HTTPS Load Balancer. |
| `admin_ip_ranges` | `[]` | Yes | IP CIDR ranges permitted for administrative access. |
| `application_domains` | `[]` | Yes | Custom domain names for the Cloud Armor Load Balancer. |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer. |
| `max_images_to_retain` | `7` | Yes | Maximum container images to keep in Artifact Registry. 0 to disable. |
| `delete_untagged_images` | `true` | Yes | Automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which container images are eligible for deletion. 0 to disable.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

**Read this first.** Penpot's public address (`PENPOT_PUBLIC_URI`) is fixed by the module to the
predicted `run.app` URL, and this lab closes that URL (ingress becomes load-balancer only).
Penpot's web app makes its API calls to that address, so **expect Penpot to stop working through
the load balancer** — the page loads, but sign-in and editing call the closed URL. The module has
no setting to change the address; overriding `PENPOT_PUBLIC_URI` through `environment_variables`
(Lab 6) has not been tested. Use this lab for the load-balancer and WAF mechanics, and revert.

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

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                                # 200: the web app shell
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                                       # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**.

#### Explore further

- **Custom domain:** create an `A` record for `penpot.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["penpot.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Check CDN hits with `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` on repeated
  requests.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- Penpot does not follow the forwarded host: it keeps using the closed `run.app` URL (see the
  note above).
- The uptime check (Lab 16) moves to the load-balancer hostname when Cloud Armor is on.
- Do not combine CDN with IAP (Lab 8).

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

### Lab 15 — Initialization Jobs & Health Checks (Group 15)

> **Objective:** add your own one-time job after Penpot's `db-init`.

**You will:** chain a job after `db-init` · read the order the jobs ran in · see that the module's own
jobs stay in place.
**Time:** 20 min · **Cost:** small · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Cloud Run jobs executed during deployment to initialise the application. Penpot runs its own DB migrations on startup. |

The module always runs two jobs of its own: `db-init` (`postgres:15-alpine`), which creates Penpot's
database role and database, and `penpot-first-admin` (the backend image), which runs after it and makes
the first account on a site that has none. Penpot applies its schema itself when the backend starts.
Jobs you list here are **added** to these; a job with the same name replaces the built-in one.

#### Step 1 — Configure

```hcl
# Added to the module's own jobs
initialization_jobs = [
  { name = "post-init", image = "busybox:1.36", command = ["sh", "-c"],
    args = ["echo post-init ran"], depends_on_jobs = ["db-init"], execute_on_apply = true },
]
```

#### Step 2 — Apply

**Update**. Runs the module's jobs and `post-init`, which waits for `db-init` (~3 min).

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE-(db-init|penpot-first-admin|post-init)$"
for J in db-init penpot-first-admin post-init; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-db-init\"" \
  --project="$PROJECT" --limit=30 --format="value(textPayload)" | grep -E "DB init complete|Proxy shutdown|Sample"
```

Expect `penpot-first-admin` and `post-init` to complete after `db-init`, and the `db-init` log to read `PostgreSQL DB init
complete.` — **not** `Sample DB Init complete.`, which is the foundation's placeholder and would
mean Penpot's script did not run.

#### Explore further

- Set `execute_on_apply = false` on `post-init`: the job is still created, but the apply no longer
  runs it; run it yourself with `gcloud run jobs execute "$SERVICE-post-init" --project="$PROJECT" --region="$REGION" --wait`.

#### Watch out for

- **A job of yours named `db-init` or `penpot-first-admin` replaces the built-in one.** Without
  Penpot's own `db-init` a fresh deployment has no database user and Penpot cannot start.
- A relative `script_path` is resolved from the foundation's directory (`modules/App_CloudRun`).
- Cloud Run Jobs need at least 1 vCPU / 512Mi; init jobs complete before the service is created
  on Cloud Run.

#### Revert

```hcl
initialization_jobs = []
```

`post-init` is deleted; the module's own jobs stay.

---

### Lab 16 — Observability & Health (Group 16)

> **Objective:** understand how Penpot's probes are set up, get an uptime check that pages you,
> and add your own metric alert.

**You will:** read the live probes · see which probe variables are live · create an uptime check
on `/` · add a request-volume alert.
**Time:** 20 min · **Cost:** small (uptime check; an always-on instance is required — see
below) · **Prerequisites:** `min_instance_count >= 1` (Lab 4) for the uptime check, and
`support_users` (Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Startup probe for the Penpot backend. Uses TCP (port 6060) since Penpot 2.x does not expose an unauthenticated HTTP health endpoint. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe for the Penpot backend. Disabled by default — Cloud Run does not support TCP liveness probes and Penpot 2.x has no unauthenticated HTTP health endpoint. |
| `startup_probe_config` | see `variables.tf` | Yes | Alternative startup probe configuration. Takes precedence over startup_probe when both are set. |
| `health_check_config` | see `variables.tf` | Yes | Alternative liveness probe configuration. Takes precedence over liveness_probe when both are set. |
| `uptime_check_config` | see `variables.tf` | **No** | Google Cloud Monitoring uptime check configuration. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

**Which probe settings are live.** `startup_probe` and `liveness_probe` reach the service through
the Penpot configuration; `startup_probe_config` and `health_check_config` are **not used**,
whatever their descriptions say about precedence. The startup probe is **TCP** on the ingress
container — the frontend on port 8080 — every 5 s, up to 40 failures. The frontend only starts
after the backend has opened port 6060 and the exporter port 6061 (each sidecar has its own TCP
start-up check), so a ready revision means all three are listening. The liveness probe is
**off**: Penpot has no unauthenticated health endpoint that the module relies on.

`uptime_check_config`'s default path is `/api/health`; use `/` instead, which the frontend
answers with the web app.

#### Step 1 — Configure

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "penpot-request-volume"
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
  | grep -E "startupProbe|livenessProbe|tcpSocket|port:|periodSeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: a `startupProbe` with `tcpSocket` on the frontend and a TCP start-up check on each
sidecar, no `livenessProbe`, an uptime check `$SERVICE-uptime-check` on `/` against the service
host (or the load-balancer hostname if Lab 14 is applied), and a policy
`$SERVICE-penpot-request-volume`. In the Console, **Monitoring → Uptime checks** shows the check
passing from several regions within a few minutes.

#### Explore further

- Set `min_instance_count = 0` and re-apply: the uptime check is removed. That is deliberate — a
  check against a scale-to-zero service either reports it down while it sleeps or keeps it warm
  and silently bills it as always-on.
- Edit `startup_probe_config` and watch nothing change on the revision — confirming which fields
  are live.

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself.
- Keep the startup budget generous: the backend is a JVM and runs migrations on first start.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/api/health" }
alert_policies      = []
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---

### Lab 17 — Redis Cache (Group 17)

> **Objective:** see the Redis variables Penpot depends on, and how a Redis password reaches the backend.

**You will:** read the injected Redis variables · see how the backend builds its Redis URI ·
read what `redis_auth` changes.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `true` | **No** | Enables Redis as the Penpot WebSocket pub/sub event bus. Mandatory for real-time collaboration when running multiple backend instances. |
| `redis_host` | `""` | Yes | Hostname or IP of the Redis server. Leave blank to use the NFS server IP (default). Use a Memorystore instance for production. |
| `redis_port` | `"6379"` | Yes | TCP port of the Redis server. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty for unauthenticated instances. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**Redis is mandatory for Penpot** — real-time collaboration and the exporter use it. Keep
`enable_redis = true`; it is not update-safe. The backend and the exporter set their own
`PENPOT_REDIS_URI` at start-up:

- With `redis_auth` and `redis_host` empty and a password on the tenant's shared Redis, they take the
  platform's address, which holds that password and reaches the container as a secret.
- With `redis_auth` set, the module delivers `PENPOT_REDIS_URI` with your password as a secret, and the
  start-up wrappers keep it.
- Otherwise they build `redis://$REDIS_HOST:$REDIS_PORT/<database>` without a password (falling back to
  `NFS_SERVER_IP`).

`redis_auth` describes a Redis server of your own: set it together with `redis_host`. With a password
that the server does not know, Penpot cannot connect. This was read from the code, not tested.

#### Step 1 — Configure

```hcl
enable_redis = true
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
# Penpot cannot use Redis while this made-up password is set: read the variables, then revert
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

- Set `enable_redis = true`, `redis_host = ""` and `enable_nfs = false` in a project with no discoverable NFS server: the plan fails, because there is no host to fall back to.

#### Watch out for

- An app that reads only `REDIS_URL` loses its Redis configuration the moment you set `redis_auth`; such an app must build the URL itself from `REDIS_HOST`, `REDIS_PORT` and `REDIS_AUTH`.
- `redis_port` and `redis_auth` describe the server; they do not change it. Setting them wrong yields an app that cannot connect while the deploy succeeds.
- Do not set `enable_redis = false`: Penpot needs Redis.

#### Revert

```hcl
redis_port = "6379"
redis_auth = ""
```

`REDIS_URL` returns and the auth secret is deleted.

---

### Lab 18 — VPC Service Controls & Audit Logging (Group 18)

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
| `enable_audit_logging` | `false` | **No** | Enables detailed Cloud Audit Logs for all GCP services in the project. |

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

6. **Take a backup before risky changes**: `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 9).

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
   / memory utilisation. The module creates CPU and memory alert policies when monitoring is configured (`support_users`, `alert_policies` or an uptime check). An **uptime check** exists only if you enabled it **and** the service keeps at least one instance warm (Lab 16); confirm it is green under Monitoring → Uptime checks, and review Alerting → Policies.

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
- **404 with no container logs:** read the page title (Lab 8) — the app's 404, Google's 404 (missing `run.invoker` or a front-end-owned path like `/healthz`), or the ingress 404 (`404 Page not found`). Check `gcloud run services get-iam-policy "$SERVICE" …` for `allUsers` before suspecting the app.
- **The page loads but sign-in or editing fails:** the frontend serves `/` on its own; read the backend's log lines in `gcloud run services logs read` for database or Redis errors.
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the
  DB password secret exists and is accessible to the service account, and the init job completed. `password authentication failed` after an apply that touched `database_password_length` means the secret and the database diverged — re-run `$SERVICE-db-create`. A following `pg_hba.conf … no encryption` line is psql's non-SSL retry, not a TLS problem.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  If you supplied `initialization_jobs` without `db-init`, the database setup no longer runs.
- **Real-time collaboration or exports fail:** Redis is unreachable, or `redis_auth` does not match the server's password (Lab 17).
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use `/` (Lab 16). No uptime check at all: the service scales to zero.
- **Data missing after a restart:** prove where the app writes with a write-restart-read (Lab 12) — a mount on the wrong path looks healthy and stays empty.
- **WAF probes still return 200:** Cloud Armor rules take 5–10 minutes to take effect after the apply (Lab 14).
- **Plan fails on IAP, the fence, or a feature combination:** read the message — these guards fire before anything is changed (Labs 8, 2, 14).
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
| Lab 6 | Secret `lab-api-key` you created | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 7 | Secret `penpot-smtp-password` you created | `gcloud secrets delete penpot-smtp-password --project="$PROJECT"` |
| Lab 8 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 10 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 11 | Local `01-create.sql` / `02-insert.sql` files (the bucket copies go with the bucket) | delete locally |
| Lab 14 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 18 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### Penpot-specific notes for Tasks 3–6

- **Upgrading Penpot.** Pin `application_version` to a release tag (Lab 3); all three images move
  together, and the backend applies its migrations when the new revision starts. Take a backup
  first (Lab 9): a migration cannot be undone by rolling the revision back.
- **Revision never becomes ready.** The frontend waits for the backend (port 6060) and the
  exporter (6061). Read the revision log for the backend's start-up: a database error means the
  private-IP connection or `db-init`; a Redis error means the NFS/Redis VM is not running or
  `redis_host` is wrong (Lab 17); a container killed for memory means `jvm_max_heap` does not fit
  `memory_limit` (Lab 5).
- **Blank page or "Failed to fetch".** The web app calls `PENPOT_PUBLIC_URI`; if that address is
  closed (Lab 8 ingress, Lab 14 load balancer) or differs from the one in the browser, API calls
  fail.
- **`db-init` log reads `Sample DB Init complete.`** The site was last updated before the module ran
  Penpot's own script: apply an **Update** (Lab 15).
- **Tear-down.** Deleting the deployment drops the Penpot database, its folder on the shared disk with
  every uploaded image and font, and its buckets, the backups included. Take a backup (Lab 9) and copy
  it out of the project first if you may need it.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Metadata only. |
| `credit_cost` | `110` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `container_port` | `6060` | Yes | TCP port that the Penpot backend listens on inside the container. Defaults to 6060. |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `cron_jobs` | `[]` | Yes | Recurring scheduled tasks deployed as Cloud Run jobs. |
| `additional_containers` | `[]` | Yes | In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). Use for sidecars the app must reach over a non-HTTP/loopback protocol that Cloud Run service-to-service cannot carry, e.g. a MongoDB the app connects to at 127.0.0.1:27017. The main (ingress) container starts after every sidecar whose startup_tcp_port is set. mount_nfs mounts the shared Filestore volume (requires enable_nfs=true) at nfs_mount_path, e.g. for a database data dir. Example: [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | Separate Cloud Run services named `$SERVICE-<name>`. Their URL is injected into the main container as `<NAME>_URL` (or `output_env_var_name`). Default ingress is internal-only. |
| `application_database_name` | `"crappdb"` | Yes | **Inert.** The database is always named after `$SERVICE` (hyphens → underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inert.** The user is always named after `$SERVICE`. |
| `application_description` | see `variables.tf` | Yes | Description recorded on the Cloud Run service. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Human-readable name for the platform UI and dashboards. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY` (only when `Services_GCP` has not configured the policy). |
| `container_build_config` | see `variables.tf` | Yes | Dockerfile path/content, context, `build_args`, target repo, `base_image` for the custom build. |
| `container_image` | `""` | Yes | Image URI for `prebuilt` (required then — plan-time check), or the mirroring source. |
| `container_image_source` | `"custom"` | Yes | `custom` builds the sample app with Cloud Build; `prebuilt` deploys `container_image` as-is. |
| `container_resources` | see `variables.tf` | Yes | CPU/memory limits (optional `cpu_request`, `mem_request`). |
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
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Penpot as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename what operators see, pin the Penpot release, and trace the three images and the revision it produces |
| Lab 4 — Runtime & Scaling | Size the backend's memory, see which runtime settings are fixed by the three-container layout, remove cold starts, and split traffic between revisions |
| Lab 5 — Module settings | Change Penpot's feature flags and the backend's JVM heap, and read both back from the running containers |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Module settings | Give Penpot an SMTP server for invitations and password resets, and supply the password it needs |
| Lab 8 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of Penpot |
| Lab 9 — Backup & Maintenance | Reschedule the database backup, take one on demand, and see which file a restore actually reads |
| Lab 10 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 11 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against the Penpot database |
| Lab 12 — Cloud Storage & NFS | See where Penpot keeps uploads, add a bucket and a GCS Fuse mount, and see why NFS must stay on |
| Lab 13 — Database Backend | Find Penpot's database and credentials, see which settings really name them, and run an automatic password rotation end to end |
| Lab 14 — Cloud Armor, Domains & Artifact Registry | Build the global HTTPS load balancer, WAF and CDN in front of the service, and see why Penpot's fixed public address limits it |
| Lab 15 — Initialization Jobs & Health Checks | Chain your own job after Penpot's `db-init` and see that the module's jobs stay |
| Lab 16 — Observability & Health | Read Penpot's probes, create an uptime check on `/`, and add a custom alert policy |
| Lab 17 — Redis Cache | See the Redis variables Penpot's real-time collaboration depends on, and how a Redis password reaches the backend |
| Lab 18 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
