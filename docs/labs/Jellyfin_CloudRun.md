---
title: "Jellyfin on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Jellyfin on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Jellyfin on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Jellyfin_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 40–60 minutes, including the first deploy and
setting up a way into the VPC; each feature lab 10–45 minutes; every lab end to end about 6 hours.

Jellyfin is an open-source media server: it scans libraries of films, series, music and books,
fetches their metadata and artwork, and streams them to web, mobile and TV clients, transcoding
when a client needs it. The **Jellyfin on Cloud Run** module deploys the Jellyfin server as a
Cloud Run v2 service (gen2) on port 8096 with **no database** — Jellyfin keeps its state in
SQLite files under `/config` — and mounts the shared NFS share at `/config`, because Cloud Run has
no block device and GCS Fuse cannot host SQLite. It is a thin wrapper: the Jellyfin-specific
pieces come from the shared Jellyfin application configuration — a one-line image built
`FROM jellyfin/jellyfin` (`latest` resolves to the pinned `10.10.7`), `JELLYFIN_CONFIG_DIR=/config`,
HTTP probes on `/health`, and a storage bucket. Everything else — networking, secrets, jobs,
security and monitoring — comes from the App_CloudRun foundation.

**The service is private by default.** `ingress_settings` defaults to `internal`, so the `run.app`
URL answers only callers inside the project's VPC; from the internet it returns a 404. Task 2 shows how to reach the server from inside the VPC.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not Jellyfin's
media features. It is many labs in one: everyone deploys and verifies a baseline, then you pick
the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults, reach it from inside the
  VPC, and sign in as the administrator. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Labs 9 and 12 are short: they show what the
  database features do on a module with no database. Lab 7 shows the files backup that takes the
  place of the database backup.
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
| Task 1 | 1 | Deploy Jellyfin with defaults, reach it from inside the VPC, sign in and find every resource it created | 40–60 min | Baseline | A VM in the VPC (shown) |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Jellyfin as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory for scans and transcoding, and see why Jellyfin must stay at one instance | 20–30 min | Yes (larger instance) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | See why Jellyfin is internal-only by default, reach it from the VPC, and read the guard that governs opening it | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | See what the scheduled backup holds when there is no database, and copy Jellyfin's `/config` from the NFS share yourself | 15–25 min | Low | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | See the plan refuse custom SQL on a module with no database, and learn what the NFS fields in this group do | 5–10 min | No | None |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Jellyfin with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Mount a media bucket for a library, keep `/config` on NFS, and prove Jellyfin's state survives a new revision | 25–35 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Confirm there is no Cloud SQL database, and see the plan refuse password rotation | 10 min | No | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own chained initialization jobs and a scheduled job that reads `/config` on the NFS share | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read Jellyfin's `/health` probes, see why an uptime check needs a public endpoint, and add an alert policy | 20 min | Small | None |
| [Lab 23](#lab-23--vpc-service-controls--audit-logging-group-23) | 23 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Jellyfin from the RAD platform, reach its internal-only URL from inside the VPC,
  sign in, and locate every resource it provisions.
- Say where Jellyfin keeps its state on Cloud Run (`/config` on the NFS share) and why it must
  not move to GCS Fuse.
- Change runtime, networking, secrets, storage, job, observability and security settings through
  the platform, and verify each change by reading the deployed resource back.
- Operate, monitor, troubleshoot and safely tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, the NFS server, Artifact Registry, and shared service
  accounts this module depends on). You do not need to deploy this yourself first — the platform
  automatically detects whether it already exists in the target project and provisions it before
  this module if not (see Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** authenticated: `gcloud auth login` and `gcloud auth application-default login`.
- **Project Owner** (or equivalent) IAM on the project.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including everything in the feature labs — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
export ZONE="${REGION}-a"            # for the in-VPC lab VM (Task 2)
```

Task 1 adds `SERVICE` and `SERVICE_URL`; Task 2 adds a lab VM and two helpers, `jcurl` and `jget`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Jellyfin (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the Jellyfin image with Cloud Build (a thin `FROM jellyfin/jellyfin`
   wrapper), runs the foundation's `nfs-setup` job to create this app's directory on the shared
   NFS server, and starts the service with that directory mounted at `/config`. There is no
   database and no init job of the module's own. First deploys take roughly **15–30 minutes**
   (the image build dominates).

3. When it completes, discover the service with a name-agnostic filter:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~jellyfin" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   ```

The baseline with defaults: 1 vCPU / 1 GiB, **exactly one instance** (`min_instance_count = 1`,
`max_instance_count = 1`) with request-based CPU (the foundation's default), ingress
**`internal`**, HTTP startup and liveness probes on `/health`, the NFS share mounted at `/config`
(`enable_nfs = true`), no GCS Fuse mount, no Redis, no database, no API key, a secret with the
administrator's generated password, and two buckets:
`gcs-$SERVICE-storage` from the Jellyfin configuration (created, but not mounted while NFS is
on) and the foundation's backups bucket `gcs-$SERVICE-backups`.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The Google Cloud project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region. |

## Task 2 — Access & verify the baseline [Manual]

1. **From outside, the URL is closed.** This is the internal-ingress rejection, not a fault:

   ```bash
   curl -s "$SERVICE_URL/health" | grep -o "<title>[^<]*</title>"   # 404 Page not found
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # internal
   ```

2. **Make a way in from the VPC.** Requests from a VM in the service's VPC count as internal.
   Read the network and subnet the service uses, then create a small VM there:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="value(spec.template.metadata.annotations['run.googleapis.com/network-interfaces'])"
   gcloud compute instances create jellyfin-lab-vm --project="$PROJECT" --zone="$ZONE" \
     --machine-type=e2-small --network="<network>" --subnet="<subnetwork>" --no-address
   ```

   The VM has no external IP, so it needs **Private Google Access** on that subnet to reach
   `run.app`, and you reach the VM by SSH through IAP, which needs a firewall rule allowing
   `35.235.240.0/20` on TCP 22 into the VPC. This module creates neither; check them with
   `gcloud compute networks subnets describe "<subnetwork>" --region="$REGION" --format="value(privateIpGoogleAccess)"`
   and `gcloud compute firewall-rules list --filter="network~<network>"`. In a project that
   allows external IPs you can drop `--no-address` instead of enabling Private Google Access.

   Two helpers run `curl` on the VM, so the rest of this guide can check the service:

   ```bash
   jcurl() { gcloud compute ssh jellyfin-lab-vm --project="$PROJECT" --zone="$ZONE" --tunnel-through-iap \
     --command="curl -s -o /dev/null -w '%{http_code}\n' '$1'"; }
   jget()  { gcloud compute ssh jellyfin-lab-vm --project="$PROJECT" --zone="$ZONE" --tunnel-through-iap \
     --command="curl -s '$1'"; echo; }
   jcurl "$SERVICE_URL/health"                 # 200
   jget  "$SERVICE_URL/System/Info/Public"     # JSON: ServerName, Version, Id, StartupWizardCompleted
   ```

3. **Sign in with a browser, through the VM.** The module already created the administrator
   `admin`, so nobody else can claim the server. Read its password (the secret's name is also the
   deployment output `admin_password_secret`):

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~jellyfin AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Open a SOCKS tunnel and point your browser's SOCKS5 proxy at `localhost:1080` (with DNS
   resolved through the proxy):

   ```bash
   gcloud compute ssh jellyfin-lab-vm --project="$PROJECT" --zone="$ZONE" --tunnel-through-iap -- -N -D 1080
   ```

   Open `$SERVICE_URL` in that browser, sign in, and change the password in your user profile.
   There is no library yet (Lab 11 adds one).
   `jget "$SERVICE_URL/System/Info/Public"` reports `"StartupWizardCompleted":true`.
   *The test record reached `/System/Info/Public` from inside the VPC; the SOCKS route and
   the sign-in in a browser were not recorded.*

4. **Check what the wiring gave Jellyfin:**

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
     | grep -E "JELLYFIN_CONFIG_DIR|mountPath|nfs:|server:|path: /share|bucketName|containerPort"
   ```

   Expected: `JELLYFIN_CONFIG_DIR` = `/config`; one volume, the NFS share (server = the NFS VM's
   IP, path `/share/$SERVICE`) mounted at `/config`; **no** `bucketName` (no GCS Fuse mount);
   `containerPort: 8096`. Everything Jellyfin knows — users, libraries, watch history, plugins —
   lives in that directory.

*App health on this module: an earlier test (2026-09-12): one NFS volume
at `/config`, `/System/Info/Public` 200 from inside the VPC.*

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Jellyfin as its own least-privilege service account inside a shared project.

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
dedicated_service_account_id = "jellyfin-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: jellyfin-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~jellyfin-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Jellyfin still works under the new identity (NFS reachable) — from the lab VM
jcurl "$SERVICE_URL/health"   # expect 200
```

*Verified on `App_CloudRun`, which calls the same Foundation code; not re-run on Jellyfin.*

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- The module's own secret holds the administrator's password (Task 2).
  `gcloud secrets get-iam-policy "$ADMIN_SECRET" --project="$PROJECT"` shows the per-secret
  grant to the dedicated account.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves Jellyfin back to the shared account.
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
| `application_name` | `"jellyfin"` | **No** | Internal identifier for the Jellyfin service. Used as base name for Cloud Run service, Artifact Registry repository, and Secret Manager secrets. Must start with a letter, 1-20 lowercase alphanumeric characters or hyphens. (e.g., 'jellyfin', 'jellyfin-prod') |
| `application_display_name` | `"Jellyfin Media Server"` | Yes | Human-readable name shown in the platform UI and Cloud Run console. (e.g., 'Jellyfin Media Server') |
| `description` | see `variables.tf` | Yes | Brief description of the deployment's purpose. (e.g., 'Jellyfin self-hosted media server for movies, TV, and music') |
| `application_version` | `"latest"` | Yes | Jellyfin Docker image version tag. Use 'latest' for the most recent release, or pin to a specific version. (e.g., 'latest', 'v1.9.0') |
| `enable_api_key` | `false` | **No** | Generate a random API key and store it in Secret Manager for programmatic access to the Jellyfin REST API. Recommended for any deployment accessible outside the service's VPC. Primary authentication remains the administrator account; API keys can also be created and revoked in-app under Dashboard → API Keys. |

#### Step 1 — Configure

`application_display_name` and `description` are this module's name fields.

```hcl
application_display_name = "Jellyfin (lab)"            # free text, safe to change any time
description              = "Media server — module lab walkthrough"
application_version      = "10.10.7"   # an exact release tag; this is the one `latest` already builds
```

`application_version` feeds the build argument `JELLYFIN_VERSION` (the `FROM` tag); `latest` is
translated to the pinned `10.10.7`. Changing the value from `latest` to the exact tag builds the
same release under a tag you can read, and forces a new revision.

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build (~3–5 min) and creates a new revision; the name fields update the service in place. Nothing is destroyed.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # …/jellyfin:10.10.7 (or its digest)
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
jget "$SERVICE_URL/System/Info/Public"     # Version 10.10.7; same Id, wizard still complete
```

The new revision mounts the same NFS directory, so the server `Id` and
`StartupWizardCompleted` are unchanged — Jellyfin's state is not in the image.

*Verified on `App_CloudRun`, which calls the same Foundation code; not re-run on Jellyfin.*

#### Explore further

- Re-apply with the *same* version: no new build or revision is created — a rebuild needs a version change.
- **`enable_api_key`** (Group 3) generates a 32-character value into a Secret Manager secret and
  injects it into the container — but under the variable name `QDRANT__SERVICE__API_KEY`, a
  setting of a different product. Jellyfin does not read it, so it authenticates nothing.
  Jellyfin's own API keys are created in the dashboard (**Dashboard → API Keys**). The flag
  matters only because of the ingress guard in Lab 5.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the form does not warn. Both are embedded in every resource name, including the NFS directory `/share/$SERVICE`; a change starts a new, empty Jellyfin.
- **Do not move to an older Jellyfin release** than the one running: Jellyfin migrates its SQLite databases at start-up. Copy `/config` first (Lab 7).
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check rejects names that are too long.

#### Revert

Restore `application_display_name = "Jellyfin"` and the default description. Leave `application_version` at the exact tag, or set it back to `latest`, which triggers another build of the same release.

---


---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Jellyfin for library scans and transcoding, and understand why it runs as a
> single instance.

**You will:** raise CPU/memory and the request timeout · read the scaling fields back · see why
`max_instance_count` must stay 1 and why traffic splitting is off the table.
**Time:** 20–30 min · **Cost:** yes — a larger always-present instance · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only (secrets, storage, IAM) without deploying Jellyfin. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. (e.g., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Yes | Memory limit allocated to each container instance. Jellyfin caches metadata, artwork, and the transcode buffer in memory; size this based on your library and concurrent streams. (e.g., '1Gi', '4Gi') |
| `min_instance_count` | `1` | Yes | Minimum Cloud Run container instances to keep running. Set to 1 or more to avoid cold starts and library reload delays mid-stream. (e.g., 1) |
| `cpu_always_allocated` | `false` | Yes | Keep CPU between requests (instance-based billing). Needed for work the app does without a request: schedulers, queue workers, timed jobs. Default `false`: CPU only while a request is served, which costs less. |
| `max_instance_count` | `1` | Yes | Maximum Cloud Run container instances. For a single Jellyfin instance, keep at 1 for data consistency. (e.g., 1) At most one container runs, also with a higher value. |
| `container_port` | `8096` | Yes | TCP port that the Jellyfin container listens on. Cloud Run routes incoming HTTP traffic to this port. Defaults to 8096 (Jellyfin's web/API port). (e.g., 8096) |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for NFS mounts and GCS Fuse. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds for a single request before returning a 504 timeout. Valid range: 0–3600. (e.g., 300) |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. (e.g., &#123; "run.googleapis.com/ingress" = "internal" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. (e.g., &#123; category = "production", tier = "database" }) |
| `enable_image_mirroring` | `true` | Yes | Mirrors the Jellyfin container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for standard HTTP/1.1 (Jellyfin's default), or 'h2c' for HTTP/2 cleartext. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Cloud SQL Auth Proxy socket mount path. Not applicable — Jellyfin has no Cloud SQL database. |

#### Step 1 — Configure

```hcl
cpu_limit          = "2000m"   # transcoding and library scans are CPU-bound
memory_limit       = "4Gi"     # metadata, artwork and transcode buffers live in memory
min_instance_count = 1         # keep the server warm (the default)
max_instance_count = 1         # ONE instance: SQLite on a shared NFS directory
timeout_seconds    = 3600      # long-lived streaming requests (the Cloud Run maximum)
service_labels     = { tier = "media" }
```

This module does not offer `cpu_always_allocated`, so the service runs on the foundation's
default, request-based CPU: between requests the instance's CPU is throttled. Library scans and
scheduled tasks that run with no client connected therefore run slowly or wait until the next
request. *Not measured on Jellyfin.*

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:"
jcurl "$SERVICE_URL/health"   # 200
```

Expected: `cpu: 2000m` (or `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '1'`,
`timeoutSeconds: 3600`, and your label.

*Verified on `App_CloudRun`, which calls the same Foundation code; not re-run on Jellyfin.*

#### Explore further

- Try `min_instance_count = 2` with `max_instance_count = 1` to see the module's plan-time
  validation.
- `container_resources` is a hidden group-0 field that this wrapper never passes on; size the
  instance with `cpu_limit` and `memory_limit`.

#### Watch out for

- **Keep `max_instance_count = 1` and leave `traffic_split` empty.** A second instance, or two
  revisions sharing traffic, would run two Jellyfin processes on the same SQLite files. Nothing
  in the module enforces it — the validation only checks `min ≤ max`. Even a normal rollout
  briefly overlaps the old and new revision; the 2026-09-12 test saw the outgoing revision keep
  writing for 57 seconds after the new one was created (on GCS Fuse, before the NFS fix).
- `container_port` must stay `8096`, Jellyfin's HTTP port.
- `execution_environment = "gen1"` is refused at plan time while NFS is on.

#### Revert

```hcl
cpu_limit          = "1000m"
memory_limit       = "1Gi"
min_instance_count = 1
max_instance_count = 1
timeout_seconds    = 300
service_labels     = {}
```

---


---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** understand why Jellyfin is internal-only by default, reach it from the VPC, and
> know exactly what it takes — and what it does not buy — to open it.

**You will:** read the ingress setting back · compare the answer from outside and inside the VPC
· submit `ingress_settings = "all"` and read the guard · read (or apply) IAP.
**Time:** 15 min; +15 min for IAP · **Cost:** none · **Prerequisites / external setup:** the lab
VM from Task 2. IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in
the Cloud Console (APIs & Services → OAuth consent screen). A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"internal"` | Yes | Controls which traffic sources are permitted to reach the Cloud Run service. Use 'internal' for VPC-only access (recommended for a private media server), 'all' for public internet access, or 'internal-and-cloud-load-balancing' when fronted by a Load Balancer. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Controls which outbound traffic is routed through the VPC. Use 'PRIVATE_RANGES_ONLY' for RFC 1918 traffic, or 'ALL_TRAFFIC' for full VPC routing. |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy (IAP) to require Google identity authentication. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access through IAP. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. (e.g., ['group:engineering@example.com']) |

#### Step 1 — Configure

The default is already the private setting; this lab starts by reading it, then tries to open it:

```hcl
ingress_settings   = "all"                 # submit WITHOUT enable_api_key first
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Step 2 — Apply

**Update**. The plan fails: *"Setting ingress_settings = 'all' (public internet access) without
enable_api_key = true exposes the Jellyfin REST API and dashboard without authentication. Either
restrict ingress to 'internal' or enable API key protection."* Nothing is changed.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"     # still internal
curl -s "$SERVICE_URL/health" | grep -o "<title>[^<]*</title>"             # from your machine: 404 Page not found
jcurl "$SERVICE_URL/health"                                                 # from the lab VM: 200
```

The two answers to the same URL are the whole point of `internal`: the internet gets the
ingress 404, the VPC gets Jellyfin.

*Verified on `App_CloudRun`, which calls the same Foundation code; not re-run on Jellyfin.*

#### Explore further

- **What the guard really checks.** It is satisfied by `enable_api_key = true`, but that key is
  injected under a Qdrant variable name that Jellyfin never reads (Lab 3). Opening ingress with
  it gives a public Jellyfin protected only by its own user accounts. If you
  must make Jellyfin public, change the generated password first and prefer the load balancer route in Lab 10, which adds a WAF and source-IP rules.
- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` then
  shows the IAP service agent as invoker. IAP sits in front of the public endpoint, so it is
  useful only together with an ingress setting that admits the internet. Jellyfin's TV and
  mobile apps cannot complete a Google sign-in, so IAP suits browser-only use. *Not measured on
  Jellyfin.*
- **Guardrails, without a brand:** set `enable_iap = true` with no users. The plan fails before
  anything changes.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Jellyfin's outbound calls (metadata providers,
  plugin repository) through Cloud NAT.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; Jellyfin's own 404 =
  wrong path.
- Cloud Shell is not inside your VPC; a `curl` from there gets the ingress 404 like any other
  internet client.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.

#### Revert

```hcl
ingress_settings      = "internal"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

---


---

### Lab 6 — Environment Variables & Secrets (Group 6)

> **Objective:** deliver configuration and credentials to the container the right way, and see the module protect a credential you put in the wrong place.

**You will:** add plain environment variables · reference an existing Secret Manager secret · watch a credential-named plain variable get converted into a secret · add a custom service annotation and service labels.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** create one secret (Step 1).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision. (e.g., &#123; JELLYFIN_PublishedServerUrl = "https://jellyfin.example.com" }) |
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

*Verified on `App_CloudRun`, which calls the same Foundation code; not re-run on Jellyfin.*

#### Explore further

- Reference a secret that does not exist (`{ MISSING = "no-such-secret" }`) and read the failure — referenced secrets must exist before deployment.
- Change `secret_rotation_period` to `"604800s"` (7 days) and check `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Try `"604800"` without the `s` to see the plan-time format check.
- Name a variable `SMTP_PASSWORD_SECRET_NAME`: names like `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` and `*_PUBLIC_KEY` are deliberately left as plain text.

#### Watch out for

- A `run.googleapis.com/…` key in `service_annotations` fails the apply — those are system annotations.
- Secret values are read at **instance start**; adding a new secret version does not reach running instances until a new instance starts.
- Most Jellyfin settings live in its own XML files under `/config` and are changed in the dashboard, not through environment variables. Environment variables suit start-up options such as `JELLYFIN_PublishedServerUrl`. Do not override `JELLYFIN_CONFIG_DIR` — it points Jellyfin at the NFS share.
- `secret_rotation_period` only schedules a notification. Without `enable_auto_password_rotation` (Lab 12) nothing is rotated.

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** see what the foundation's scheduled backup holds on a module without a
> database, and how to take a copy of Jellyfin's state yourself.

**You will:** find the files backup job and its schedule · see what `backup_retention_days`
does here · learn what an import does here · copy `/config` from the NFS share with a job.
**Time:** 15–25 min · **Cost:** low (bucket storage) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated backups in UTC. Leave empty to disable. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time backup import job during deployment. Configure backup_source, backup_file, and backup_format before enabling. |
| `backup_source` | `"gcs"` | **No** | Source system for backup import. Use 'gcs' for Cloud Storage or 'gdrive' for Google Drive. (e.g., 'gcs') |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`: a file name in the backups bucket, or the file ID when `backup_source = "gdrive"`. |
| `backup_format` | `"tar"` | Yes | Format of the backup file. (e.g., 'tar') |

**What applies here.** Jellyfin's configuration fixes `database_type = "NONE"`, so the foundation
creates no `db-export` job. Because this site has a folder on the shared NFS disk, it creates the
job `$SERVICE-files-export` instead, and the scheduler `$SERVICE-backup-schedule` starts it at
`backup_schedule`. The job writes `backups/backup-<time>.tar.gz` to the backups bucket
`gcs-$SERVICE-backups`: `nfs_files/` holds every file of `/config`, read while Jellyfin runs (as
after a power cut), and `sqlite_copies/` holds a checked copy of every SQLite database file. It also
copies `gcs-$SERVICE-storage` into `files/storage/` of the backups bucket. `backup_retention_days`
is how long the job keeps its archives: after a new one is complete it removes those older than that
many days, and always keeps the newest three. `enable_backup_import = true` is no longer refused at
plan time; the end of Step 3 says what it does here. `backup_source` and `backup_format` are read
only by an import, and `backup_uri` is not used by the foundation (it reads `backup_file`).

#### Step 1 — Configure

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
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

Do not submit `enable_backup_import = true` on this running site. Before the files backup
existed the plan refused it with an error that names `database_type` and `NONE`; now the update
creates the job `$SERVICE-files-import` and runs it. The job restores only into a site whose
folder holds no files, so on this running site it stops with an error and changes nothing, and
the update fails. Restore into a new site as described in the
[App_CloudRun guide](https://docs.radmodules.dev/docs/modules/App_CloudRun). *Read from the foundation's code (`App_CloudRun/files_backup.tf` and its two scripts); the files backup and the import were not run on Jellyfin. The "no database" configuration is proven on `App_CloudRun`.*

**Protecting Jellyfin's state.** Everything Jellyfin stores — its SQLite databases, users,
libraries, watch history, plugins and metadata — is in `/config`, which is the directory
`/share/$SERVICE` on the shared NFS server. The nightly archive holds it; for a copy of your
own at a time you choose, it is not in a bucket, so copy it with a job that
mounts the share (`mount_nfs = true` mounts it at the same `/config` path). Add this to
`cron_jobs` (Lab 13 explains the field), using your real bucket name:

```hcl
cron_jobs = [{
  name = "config-backup", schedule = "0 4 * * *", paused = true
  image = "gcr.io/google.com/cloudsdktool/google-cloud-cli:slim"
  command = ["/bin/sh", "-c"]
  args = ["tar czf /tmp/config.tgz -C /config . && gcloud storage cp /tmp/config.tgz gs://gcs-<service>-backups/config-$(date +%Y%m%d).tgz"]
  mount_nfs = true, cpu_limit = "1000m", memory_limit = "1Gi"
}]
```

Run it once with `gcloud run jobs execute "$SERVICE-config-backup" --project="$PROJECT" --region="$REGION" --wait`
and list `gs://gcs-$SERVICE-backups/`. *Code only: this job was not run on Jellyfin.* The
`$(date …)` is expanded by the job's shell, not by Cloud Run.

#### Watch out for

- A copy taken while Jellyfin is writing can capture a SQLite file mid-update. Take it while
  nobody is streaming or scanning, or restore with that risk in mind.
- `backup_retention_days` applies only to the backup job's own archives in `backups/`: a copy you put into the backups bucket yourself is never removed by it. Copy elsewhere for long-term retention.
- Jellyfin also has its own backup feature in recent releases; it writes under `/config`, so on
  this deployment it lands on the same NFS share. *Product behaviour, not tested here.*

#### Revert

```hcl
backup_retention_days = 7
enable_backup_import  = false
cron_jobs             = []
```

---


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

*Verified on `App_CloudRun`, which calls the same Foundation code; not re-run on Jellyfin.*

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

> **Objective:** see that custom SQL scripts need a database, and that the module refuses them
> rather than silently doing nothing.

**You will:** submit the feature and read the plan-time refusal · learn what the two NFS fields
filed in this group do.
**Time:** 5–10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Run custom SQL scripts from a GCS bucket. Not applicable to Jellyfin (no SQL database). |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing SQL scripts. Not applicable to Jellyfin. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix for SQL scripts in GCS. Not applicable to Jellyfin. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as root user. Not applicable to Jellyfin. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

Custom SQL scripts run against the app's Cloud SQL database. Jellyfin has none — its data is in
SQLite files under `/config` on the NFS share.

#### Step 1 — Configure

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Step 2 — Apply

**Update**. The plan fails with an error naming `database_type` and `NONE`. Nothing is changed.
`custom_sql_scripts_use_root` is read only by that job.

#### Step 3 — Verify

The deployment's last operation shows the plan failure, and the service still serves its current
revision (`jcurl "$SERVICE_URL/health"` → 200). *The guard is in the foundation's validation; the "no database" configuration is proven on `App_CloudRun`; not re-run on Jellyfin.*

**The two NFS fields in this group are live here**, because Jellyfin runs with `enable_nfs = true`:
`nfs_instance_name` targets a specific NFS server VM instead of auto-discovering the
`Services_GCP` one, and `nfs_instance_base_name` names the inline NFS VM a standalone deployment
creates. Leave both empty/default on a `Services_GCP` foundation: pointing `nfs_instance_name` at
a different server mounts a different, empty `/config`, and Jellyfin starts again as a new,
empty server.

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---


---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Jellyfin behind a global HTTPS load balancer with a web application
> firewall, optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Jellyfin on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
on CDN.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** change the generated administrator password first (Task 2) — this lab makes Jellyfin reachable from the
internet. None for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor WAF security policy fronted by a Global HTTPS Load Balancer. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted for administrative access. (e.g., ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | List of custom domain names for the Cloud Armor Load Balancer. Only used when enable_cloud_armor is true. (e.g., ['jellyfin.example.com']) |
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

# Jellyfin through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL stays closed to the internet (ingress becomes internal-and-cloud-load-balancing)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"                            # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**.

*Verified on `App_CloudRun`, which calls the same Foundation code; not re-run on Jellyfin.*

#### Explore further

- **Custom domain:** create an `A` record for `media.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["media.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/health" | grep -i location`.
- Check CDN hits with `curl -sI "https://$LB_HOST/web/favicon.ico" | grep -i -E "age|cache"` on
  repeated requests. Video streams are range requests to authenticated endpoints; do not expect
  CDN to cache them.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- **The load balancer makes Jellyfin public.** `admin_ip_ranges` adds an allow rule for your
  range, but the policy's default rule still allows everyone else, subject only to the WAF
  rules. Jellyfin's own accounts are the access control. The module's `ingress_settings = "all"`
  guard (Lab 5) is not involved, because Cloud Armor sets ingress itself.
- Jellyfin's apps and the web client stream over long-lived HTTP requests; the WAF's
  preconfigured rules were not tuned for media traffic. Watch Cloud Armor logs for `403`s from
  real clients. *Not measured on Jellyfin.*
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
`ingress_settings` value (`internal`). Remove any DNS record you created.

---


---

### Lab 11 — Cloud Storage & NFS (Group 11)

> **Objective:** give Jellyfin a media library from a bucket, keep its state on NFS, and prove
> that state survives a new revision.

**You will:** add a bucket and mount it read-only at `/media` · add a library from it · do a
write-restart-read on Jellyfin's `/config`.
**Time:** 25–35 min · **Cost:** small (bucket storage) · **Prerequisites / external setup:** the
first sign-in done (Task 2); a few media files of your own to upload. The two CMEK options
create a KMS key ring and keys; they were not exercised on this module.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | `[]` | **No** | Additional GCS buckets to provision. The Jellyfin storage bucket is automatically created. |
| `enable_nfs` | `true` | **No** | Mounts the shared NFS volume at nfs_mount_path (/config). Must stay TRUE on Cloud Run, which has no block device at all: Jellyfin keeps its SQLite databases under /config and GCS FUSE cannot host one -- no POSIX/shared-memory locking, and streaming writes that require sequential appends while SQLite writes at arbitrary offsets. Confirmed live 2026-09-12: gcsfuse logged WriteFile: stale file handle for data/jellyfin.db-shm (clobbered due to generation/metageneration mismatch) and BufferedWriteHandler.OutOfOrderError for both data/jellyfin.db-shm and data/jellyfin.db-journal, while Jellyfin's own EF Core layer warned that the database may not be in an expected state -- and the deployment still reported healthy. On GKE the same mount left library.db at 4096 bytes behind a 434KB un-checkpointed library.db-wal, because checkpointing needs the -shm locking gcsfuse cannot provide. NFS is the remedy already proven for this class on UptimeKuma and Ntfy because it does provide POSIX locking, and it is safe here because both min_instance_count and max_instance_count are 1, so there is a single writer. Turning this off returns /config to GCS FUSE. |
| `nfs_mount_path` | `"/config"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Must be /config: that is JELLYFIN_CONFIG_DIR, holding Jellyfin's SQLite databases, metadata, plugins and transcode cache. The earlier generic default /mnt/nfs mounted a share the application never wrote to while the databases stayed on GCS FUSE, so enabling NFS changed nothing. Only used when enable_nfs is true. |
| `gcs_volumes` | `[]` | **No** | GCS buckets to mount as filesystem volumes via GCS Fuse. The Jellyfin storage bucket is automatically added. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and storage encryption key. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption of container images in Artifact Registry. |

#### Step 1 — Configure

```hcl
storage_buckets = [
  { name_suffix = "media" },                        # gcs-$SERVICE-media, for your library
]
gcs_volumes = [
  { name = "media", mount_path = "/media", readonly = true },   # bucket_name empty = derived from "media"
]
# leave enable_nfs = true and nfs_mount_path = "/config" exactly as they are
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-media` and rolls a new revision with the extra volume. About 3–5 minutes.
Then upload media and add a library:

```bash
gcloud storage cp ./my-media/* "gs://gcs-$SERVICE-media/movies/"
```

In the dashboard (through the SOCKS tunnel from Task 2): **Dashboard → Libraries → Add Media
Library**, content type *Movies*, folder `/media/movies`, then **Scan All Libraries**.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|readOnly|path: /share"
# expect gcs-$SERVICE-media at /media (read-only) and the NFS share at /config — and nothing else at /config
```

**Write-restart-read on `/config`.** Record the server identity, force a new revision, and read
it again:

```bash
jget "$SERVICE_URL/System/Info/Public"      # note "Id" and "StartupWizardCompleted":true
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
jget "$SERVICE_URL/System/Info/Public"      # same Id, wizard still complete
```

The same `Id` from a new revision, and your library and account still present after signing in,
prove the state is on the share: a fresh `/config` would mint a new `Id` and hold no library.
(The next **Update** removes `LAB_RESTART`; that is harmless.) *This exact check was the
persistence proof on the GKE variant in an earlier test; on Cloud Run persistence across a revision was
not separately exercised.* Mounts: *Verified on `App_CloudRun`, which calls the same Foundation code; not re-run on Jellyfin.*

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-media" --format="value(default_kms_key)"`.
- Look at the unused `gcs-$SERVICE-storage` bucket: `gcloud storage ls "gs://gcs-$SERVICE-storage"`.
  The Jellyfin configuration always creates it; it is mounted at `/config` only if NFS is off.

#### Watch out for

- **Do not turn `enable_nfs` off.** The module would then mount `gcs-$SERVICE-storage` at
  `/config` with GCS Fuse — the configuration an earlier test found writing SQLite lock files out of
  order — and Jellyfin would start from an empty bucket, as a new server.
- **Do not move `nfs_mount_path`** away from `/config`: the share would mount where Jellyfin never
  writes, and its databases would stay on the instance's disk and vanish with it.
- Keep the media mount **read-only** unless you need Jellyfin to write beside your media
  (artwork or `.nfo` files). GCS Fuse suits large media files; it must never hold Jellyfin's
  databases.
- `gcs_volumes`' description says the Jellyfin storage bucket "is automatically added". With NFS
  on (the default) it is not.
- Removing an entry from `storage_buckets` deletes that bucket and its contents
  (`force_destroy` defaults to true) — including your media.

#### Revert

```hcl
storage_buckets = []
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-media` **and the media in it**. Remove the library in Jellyfin first.

---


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
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Not referenced — Jellyfin has no SQL database; the database_type is fixed to NONE by Jellyfin_Common. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not referenced — Jellyfin has no SQL database. Forwarded to foundation for compatibility. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys automated database password rotation. Not applicable — Jellyfin has no SQL database. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a database password rotation before restarting Cloud Run. Not applicable — Jellyfin has no SQL database. (e.g., 90) |

**What applies here.** The Jellyfin configuration fixes `database_type = "NONE"`; with no
database, the foundation creates no database, user, password secret or database jobs.
`database_password_length` therefore changes nothing, `rotation_propagation_delay_sec` is read
only by rotation, and the `db_*_env_var_name` aliases (group 0) name values Jellyfin never reads.
The Cloud SQL proxy is switched off in the wrapper itself (`enable_cloudsql_volume = false` in
`Jellyfin_CloudRun/main.tf`).

#### Step 1 — Configure

Submit this and read the plan error:

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

#### Step 2 — Apply

**Update**. It fails at plan with an error naming `database_type` and `NONE`; nothing changes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -c -E "cloudsql|DB_PASSWORD"                                         # 0
gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-$SERVICE$" --format="value(name)"   # none
```

*The guard is in the foundation's validation; the "no database" configuration is proven on `App_CloudRun`; not re-run on Jellyfin.*

#### Watch out for

- Leave `database_type` at `NONE`. The guards read the form's value; setting an engine would let
  rotation past its plan-time check for a database Jellyfin does not use.

#### Revert

```hcl
enable_auto_password_rotation = false
```

---


---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring jobs next to Jellyfin.

**You will:** add a chained pair of initialization jobs · add a nightly job that mounts the NFS
share and reports the size of `/config` · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Cloud Run jobs executed during deployment. Jellyfin requires no default init job; only provide jobs for custom data loading or migration tasks. |
| `cron_jobs` | `[]` | Yes | Recurring scheduled tasks deployed as Cloud Run jobs. (e.g., for collection snapshots or maintenance tasks). |

Jellyfin has **no default initialization job** — the server creates its databases on first
start — so nothing needs restating. (The foundation's own `nfs-setup` job is separate and is not
affected by this list.) Jobs run as separate Cloud Run Jobs; with `mount_nfs = true` they see the
share at the same `/config` path.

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
  name = "config-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /config && ls -l /config/data"]
  mount_nfs = true                                        # the share, at /config
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Step 2 — Apply

Creates `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-config-size` and the scheduler
trigger, and runs the two init jobs in order. The service itself is not changed. About 5 minutes.

#### Step 3 — Verify

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-config-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-config-size-trigger" --location="$REGION" --project="$PROJECT"
gcloud logging read "resource.labels.job_name=\"$SERVICE-config-size\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # the size of /config and the database files
```

Expected: both init jobs succeeded, `lab-second` after `lab-first`; the scheduler is `ENABLED`
with your cron; the manual run lists Jellyfin's database files (an earlier test found `jellyfin.db`
and `library.db` with their `-wal`/`-shm` siblings in the data directory).

*Verified on `App_CloudRun`, which calls the same Foundation code; not re-run on Jellyfin.*

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- Lab 7's `config-backup` job is the same pattern with a copy to the backups bucket.

#### Watch out for

- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.
- **Only read `/config` from a job while Jellyfin is running.** A job that writes there competes
  with the server for the same SQLite files.
- Init jobs bypass Jellyfin's container entrypoint; they are plain containers with your command.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

Your jobs and the trigger are deleted.

---


---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** read Jellyfin's probes, understand why an uptime check needs a public endpoint,
> and add your own metric alert.

**You will:** inspect the live probes · see why the uptime check is not created on an internal
service · add a request-volume alert.
**Time:** 20 min · **Cost:** small · **Prerequisites:** `support_users` (Lab 2) if you want
notifications; Lab 10's load balancer if you want an uptime check.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. Jellyfin exposes /health once fully ready. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. Uses /health (Jellyfin's dedicated liveness endpoint). Do not change to /health — Jellyfin marks itself not-ready while loading large collections, causing spurious container restarts. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Alternative startup probe configuration. |
| `health_check_config` | see `variables.tf` | Yes | Alternative liveness probe configuration. Uses /health (Jellyfin's dedicated liveness endpoint). |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check for the Jellyfin service. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

#### Step 1 — Configure

Both probes are HTTP on `/health`, Jellyfin's unauthenticated health endpoint: the startup probe
waits 15 s and allows 10 failures 10 s apart; the liveness probe checks every 30 s and restarts
after 3 failures. (The liveness probe's description says "Do not change to /health" while its
default *is* `/health` — the sentence contradicts itself; the default is what runs.)
`startup_probe_config` and `health_check_config` are not used.

```hcl
uptime_check_config = { enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "jellyfin-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Step 2 — Apply

Creates your alert policy. The uptime check is created **only when the endpoint is publicly
reachable** — on the default `internal` ingress it is not, so no check appears; with Lab 10's load
balancer in place it targets the load-balancer hostname. About 2–4 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: two `httpGet` probes on `/health`; no uptime check on internal ingress (one on the
load-balancer host with Lab 10); a policy `$SERVICE-jellyfin-request-volume`.

*Verified on `App_CloudRun`, which calls the same Foundation code; not re-run on Jellyfin.*

#### Explore further

- With Lab 10 applied, re-apply and confirm the uptime check now appears against the
  load-balancer hostname.
- Edit `startup_probe_config` and watch nothing change on the revision — confirming which fields
  are live.

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself.
- A first start on a large existing library takes longer; raise the startup probe's
  `failure_threshold` rather than switching it off.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/health" }
alert_policies      = []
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

*Verified on `App_CloudRun`, which calls the same Foundation code; not re-run on Jellyfin.*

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
   gcloud secrets list --project="$PROJECT" --filter="name~jellyfin" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Copy `/config` before risky changes** (a version change, a storage change, a teardown) — Lab 7 shows a job that does it. There are no database jobs to re-run.

6. **Keep one instance.** `max_instance_count` stays 1 and `traffic_split` empty (Lab 4).

7. **Reach the service from the VPC** for any check: the lab VM and the `jcurl`/`jget` helpers from Task 2.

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
   / memory utilisation. The module creates CPU and memory alert policies when monitoring is configured (`support_users`, `alert_policies` or an uptime check). An **uptime check** exists only if you enabled it **and** the endpoint is public — on this module, behind Lab 10's load balancer (Lab 14); confirm it is green under Monitoring → Uptime checks, and review Alerting → Policies.

3. **Audit trail** — with `enable_audit_logging = true` (Lab 23), data-access entries for secrets and KMS appear under **Logging → Logs Explorer** with `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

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
- **`404 Page not found` from your machine:** that is the default `internal` ingress, not a fault. Check from the lab VM (Task 2).
- **The libraries are gone and only the user `admin` exists:** `/config` is not on the NFS share. Check the revision's volumes (Task 2, step 4): `enable_nfs`, `nfs_mount_path` and `nfs_instance_name` (Labs 9, 11).
- **`database is locked` or `malformed` in the logs:** two Jellyfin processes on the same SQLite files — check `max_instance_count = 1` and that no `traffic_split` is set (Lab 4).
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the
  DB password secret exists and is accessible to the service account, and the init job completed. `password authentication failed` after an apply that touched `database_password_length` means the secret and the database diverged — re-run `$SERVICE-db-create`. A following `pg_hba.conf … no encryption` line is psql's non-SSL retry, not a TLS problem.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  If you supplied `initialization_jobs` without `db-init`, the database setup no longer runs.
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use `/health` (Lab 14). No uptime check at all: the service is internal-only.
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
the storage and backups buckets, any media bucket you added in Lab 11 **with its media**,
Cloud Run Jobs, and Artifact Registry images; the foundation's NFS cleanup removes this app's
directory on the share, **which is Jellyfin's whole state**. Resources owned by **Services_GCP** (the VPC, shared
Cloud SQL, registry) are managed separately and are not removed here.

Feature labs can leave things behind that the module does not own — remove them yourself:

| Left behind by | What | How to remove |
|---|---|---|
| Lab 6 | Secret `lab-api-key` you created | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 5 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Task 2 | The lab VM `jellyfin-lab-vm` (and any firewall rule or Private Google Access you enabled) | `gcloud compute instances delete jellyfin-lab-vm --zone="$ZONE" --project="$PROJECT"` |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 23 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### Jellyfin-specific notes for Tasks 3–6

- **Your server state is `/config` on the NFS share** (`/share/$SERVICE` on the shared NFS
  server): the SQLite databases (users, libraries, watch history), plugins, metadata and
  settings. It survives revisions and restarts; it does not survive a teardown. Copy it first
  (Lab 7).
- **Media is separate.** Libraries point at whatever you mounted (Lab 11); the module provides
  no media storage of its own.
- **One instance.** Keep `max_instance_count = 1` and no `traffic_split` (Lab 4).
- **Private by default.** The URL answers only inside the VPC. Use the lab VM (Task 2) or the
  load balancer (Lab 10); `enable_api_key` does not protect a public Jellyfin (Lab 3).
- **The administrator is created for you.** Change the generated password of `admin` before
  opening ingress or adding a load balancer (Task 2).
- **Upgrades.** Change `application_version` (Lab 3); the wrapper is rebuilt by Cloud Build and
  Jellyfin migrates its databases at start-up. Copy `/config` first.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

Several of them are declared but **not forwarded** by this module, so setting them has no effect
here: `enable_redis`, `redis_host`, `redis_port`, `redis_auth` (the wrapper pins Redis off; Jellyfin
uses none), `enable_cloudsql_volume` (pinned off), `sql_instance_name`, `sql_instance_base_name`,
`container_image`, `container_image_source`, `container_build_config`, `container_resources` (use
`cpu_limit`/`memory_limit`), `additional_containers`, `additional_services`,
`service_url_env_var_name`, `enable_postgres_extensions`, `postgres_extensions`,
`enable_mysql_plugins`, `mysql_plugins`, `application_database_name`, `application_database_user`,
`application_description`, `binauthz_evaluation_mode`, `max_revisions_to_retain`,
`job_execution_wait_timeout`, `network_name`, `nfs_volume_name` and `prereq_subnet_cidr_override`.
The `db_*_env_var_name` aliases are forwarded but name database values Jellyfin never reads.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. (e.g., "Jellyfin Cloud Run: Deploy Jellyfin self-hosted media server on Google Cloud Run.") |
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
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar. Jellyfin does not use Cloud SQL — this should remain false. |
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
| `application_description` | see `variables.tf` | Yes | Description recorded on the Cloud Run service. |
| `backup_file` | `"backup.sql"` | **No** | A bare **filename** — the module builds `gs://gcs-$SERVICE-backups/<file>` itself. |
| `container_build_config` | see `variables.tf` | Yes | Dockerfile path/content, context, `build_args`, target repo, `base_image` for the custom build. |
| `container_image` | `""` | Yes | Image URI for `prebuilt` (required then — plan-time check), or the mirroring source. |
| `container_image_source` | `"custom"` | Yes | Not forwarded by this wrapper: the Jellyfin configuration fixes `custom`, which builds the thin `FROM jellyfin/jellyfin` image with Cloud Build. Changing it has no effect. |
| `container_resources` | see `variables.tf` | Yes | CPU/memory limits (optional `cpu_request`, `mem_request`). |
| `db_password_env_var_name` | `""` | Yes | Extra env var holding the password (same secret as `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Yes | Same as above for MySQL plugins. |
| `enable_postgres_extensions` | `false` | Yes | Validation only when deploying `App_CloudRun` directly — extensions are installed only when a wrapper module supplies them. |
| `enable_redis` | `false` | Yes | Injects `REDIS_HOST`, `REDIS_PORT` and (without auth) `REDIS_URL`. With no `redis_host`, the host is the NFS VM (which runs Redis). |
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
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Jellyfin as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size CPU/memory for scans and transcoding, and see why Jellyfin must stay at one instance |
| Lab 5 — Ingress, VPC & IAP | See why Jellyfin is internal-only by default, reach it from the VPC, and read the guard that governs opening it |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | See what the scheduled backup holds when there is no database, and copy Jellyfin's `/config` from the NFS share yourself |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | See the plan refuse custom SQL on a module with no database, and learn what the NFS fields in this group do |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Jellyfin with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | Mount a media bucket for a library, keep `/config` on NFS, and prove Jellyfin's state survives a new revision |
| Lab 12 — Database Backend | Confirm there is no Cloud SQL database, and see the plan refuse password rotation |
| Lab 13 — Jobs & Scheduled Tasks | Add your own chained initialization jobs and a scheduled job that reads `/config` on the NFS share |
| Lab 14 — Observability & Health | Read Jellyfin's `/health` probes, see why an uptime check needs a public endpoint, and add an alert policy |
| Lab 23 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
