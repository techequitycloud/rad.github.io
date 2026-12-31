---
title: "Coder on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Coder on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Coder on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Coder_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 30–45 minutes, most of it waiting for the image
build, the database job and the first deploy; each feature lab 10–45 minutes; every lab end to end
about 7 hours.

Coder is a self-hosted platform for remote development environments: its control plane (web UI
and API) stores users, templates and workspaces in PostgreSQL, and its built-in provisioner runs
Terraform *templates* that create the actual workspaces (VMs, containers) somewhere you choose.
The **Coder on Cloud Run** module runs the **control plane only**. It builds a thin wrapper image
with Cloud Build (`FROM ghcr.io/coder/coder:<tag>`; `application_version = "latest"` is mapped to
the pinned `v2.24.1`) whose entrypoint builds Coder's `CODER_PG_CONNECTION_URL` and
`CODER_ACCESS_URL` from the values the foundation injects, then starts `coder server` on port
**3000**. It runs as exactly one always-allocated instance (`min = max = 1`,
`cpu_always_allocated = true`, 2 vCPU / 4 GiB) against a **PostgreSQL 15** database on the shared
Cloud SQL instance, created by a `db-init` job; Coder applies its own schema migrations at
start-up. The Coder-specific pieces (the wrapper Dockerfile and entrypoint, the port, the
`/healthz` probes, the `db-init` script and a `gcs-<service>-storage` bucket) come from the shared
Coder application configuration (`Coder_Common`); everything else — networking, database, jobs,
security and monitoring — comes from the App_CloudRun foundation.

**The module adds no workspace backend.** A fresh Coder has no templates; you add one that targets
infrastructure you choose, with its own credentials. Cloud Run cannot run Docker or privileged
containers, so templates that build workspaces inside the Coder container cannot work here.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not about
authoring Coder templates. It is many labs in one: everyone deploys and verifies a baseline, then
you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  signing in as Coder's owner. Everyone does this.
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
| Task 1 | 1 | Deploy Coder with defaults, sign in as the owner, and find every resource it created | 30–45 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Coder as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Set the display name and service description, pin `application_version` and trace the new image and revision it produces | 15–20 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size Coder's control plane, keep its provisioner and agent connections alive, and see why it stays at one instance | 30–40 min | Yes (always-on instance) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL and put Google sign-in in front of Coder | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager, and learn which `CODER_*` variables the wrapper sets | 20 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reschedule the database backup, take one on demand, and see which file a restore reads | 20–30 min | Low | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Stage ordered SQL scripts in the module's spare bucket and have the module run them against Coder's database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Coder with a global HTTPS load balancer and a WAF on a nip.io or custom domain, and point `CODER_ACCESS_URL` at it | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Add a bucket and a GCS Fuse mount, and prove Coder's state survives a restart because it lives in PostgreSQL | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Find Coder's database and credentials, see how the wrapper connects, and run an automatic password rotation end to end | 30–40 min | Low | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own job after the built-in `db-init` job, and add a scheduled health check | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Tune Coder's probes, create an uptime check on `/healthz/` and a custom alert policy | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | See exactly which Redis variables the module injects, and how setting `redis_auth` changes them | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Coder's control plane from the RAD platform, sign in as its owner, and locate every
  resource it provisions.
- Explain how the wrapper connects Coder to Cloud SQL and which URL Coder advertises, and which
  settings can silently break either.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, Cloud SQL, Artifact Registry, and shared service
  accounts this module depends on). You do not need to deploy this yourself
  first — the platform automatically detects whether it already exists in the
  target project and provisions it before this module if not (see Task 1).
- A Google Cloud project with **billing enabled**, and enough regional Cloud Run CPU quota for
  one always-on 2 vCPU instance.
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Coder (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the wrapper image with Cloud Build (`FROM ghcr.io/coder/coder:v2.24.1`),
   creates the database password secret, runs the `db-init` job (it creates the role and the
   empty database), and starts the service; Coder migrates its schema on first start. First
   deploys take roughly **20–35 minutes** (Cloud SQL and the image build dominate; both are
   skipped when `Services_GCP` already provides the instance and the image is cached).

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~coder" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

The baseline with defaults: 2 vCPU / 4 GiB, CPU always allocated, exactly one instance
(`min = max = 1`), gen2, ingress `all` (public), a 300-second request timeout, PostgreSQL 15 with
the Cloud SQL socket mounted at `/cloudsql`, no NFS, no Redis, and three buckets:
`gcs-$SERVICE-data` (from the default `storage_buckets`), `gcs-$SERVICE-storage` (added by the
Coder configuration) and `gcs-$SERVICE-backups` (the foundation's). **Nothing mounts any of
them**; Coder keeps its state in PostgreSQL.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm Coder is up. Use `/healthz/` **with the trailing slash**:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthz/"   # 200
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthz"    # 404 — not a fault
   ```

   Both results are from the 2026-08-15 record. The
   startup and liveness probes call `/healthz` on the container directly and pass; a request for
   `/healthz` through the public URL does not reach Coder's health handler. Never point an uptime
   check at `/healthz` (Lab 14).

2. Check what the entrypoint built. It logs its decisions (never the password):

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
     | grep -A5 "cloud-entrypoint"
   ```

   Expected: `PG host: <private IP> (sslmode=require)`, the tenant-prefixed `PG database` and
   `PG user` (named after `$SERVICE`, not `coder`), and a `CODER_ACCESS_URL` of
   `https://<service>-<project-number>.<region>.run.app`. Although the Cloud SQL socket is mounted,
   Coder connects over the instance's **private IP with TLS**: its driver cannot take a socket
   path inside a URL, so the entrypoint prefers `DB_IP`. The access URL is the address Coder gives
   browsers, CLI clients and workspace agents; it can differ in form from `$SERVICE_URL`, and both
   reach the same service.

3. The module created the **owner** account before the service was reachable, so nobody else can
   claim it. The email is the input `admin_email` (default `admin@example.com`); the password is in
   Secret Manager, and the deployment output `admin_password_secret` names the secret:

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~coder AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Use both wherever this lab says `<owner-email>` and `<owner-password>`. Open `$SERVICE_URL` in a
   browser and sign in, then confirm the account works through the API:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" -X POST "$SERVICE_URL/api/v2/users/login" \
     -H 'Content-Type: application/json' -d '{"email":"<owner-email>","password":"<owner-password>"}'   # 201
   ```

   *A login returning 201 after a pod replacement is from the 2026-09-12 baseline.*

4. See what else the baseline created:

   ```bash
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # …-db-init, …-db-export
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"                              # the DB password
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"                               # data, storage, backups
   ```

   An empty template list in the Coder UI is expected: templates are yours to add.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Coder as its own least-privilege service account inside a shared project.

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
support_users                = ["<your-email>"]                       # alerts + project access
resource_labels              = { environment = "lab", team = "devex" } # lowercase keys/values
dedicated_service_account_id = "coder-lab-sa"    # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Step 2 — Apply

Expect new IAM bindings and the dedicated account (created on first use), notification channels
and alert policies, label changes on existing resources, and a **new revision** (the service
account is part of the revision template). About 5–8 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: coder-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~coder-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Coder still works under the new identity (DB password secret + database reachable)
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$SERVICE_URL/api/v2/users/login" \
  -H 'Content-Type: application/json' -d '{"email":"<owner-email>","password":"<owner-password>"}'   # 201
```

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has access to every app's secrets in the tenant; the dedicated one is limited to
  this app's secrets, so it cannot read another app's credentials.
- Read the secret's IAM policy to see the per-secret grant:
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- The runtime account is also the identity Coder's in-process provisioner runs templates as,
  unless a template supplies its own credentials. A narrow account is the safe default; grant a
  template's cloud permissions deliberately rather than widening the shared account.
- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves Coder back to the shared account.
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

> **Objective:** change how Coder is named and described, and trace a version change through to a
> new image and revision.

**You will:** set the display name and service description · pin `application_version` and watch
a new build and revision roll out · confirm which name must never change.
**Time:** 15–20 min · **Cost:** none · **Prerequisites / external setup:** pick a Coder release tag
(`v` prefix, e.g. the shape of the default `v2.24.1`) from the `ghcr.io/coder/coder` tag list.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"coder"` | **No** | Internal identifier for the application. Used as a base name for Cloud Run service and Secret Manager secrets. (e.g., 'coder') |
| `display_name` | `"Coder"` | Yes | Human-readable name for the application. Shown in the platform UI. (e.g., 'Coder') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Coder control plane on Cloud Run') |
| `application_version` | `"latest"` | Yes | Coder release tag to deploy (maps 'latest' to a pinned tag in the Common module). Increment to trigger a new image build and revision. (e.g., 'v2.24.1') |

**What applies here.** On this module the display name is `display_name` (the Group 0
`application_display_name` is not passed on), and `description` is written into the Cloud Run
service's description field (the Group 0 `application_description` is not passed on either).
`application_version` is the upstream tag the wrapper is built `FROM`, passed as the build
argument `CODER_VERSION`; the default `latest` is mapped to `v2.24.1`, so a rebuild with the
default never pulls a newer Coder.

#### Step 1 — Configure

```hcl
display_name        = "Coder (lab)"                                  # free text, safe to change any time
description         = "Coder control plane for the lab"              # written to the service description
application_version = "<a-coder-release-tag>"                        # was "latest" (= v2.24.1) — new build + revision
```

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build (~3–5 min) and creates a new
revision; Coder migrates its schema on start if the release needs it. The name fields update the
service in place.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Image tag follows application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # …/coder:<your tag> (or its digest)

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it, and the new revision serving
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" --limit=2
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$SERVICE_URL/api/v2/users/login" \
  -H 'Content-Type: application/json' -d '{"email":"<owner-email>","password":"<owner-password>"}'   # 201
```

The owner account from Task 2 still logs in: the state is in PostgreSQL, not in the revision.

#### Explore further

- Re-apply with the *same* version: no new build or revision is created.
- Read the running version from Coder itself: the version is shown in the web UI's footer and in
  the `coder version` output of a CLI logged in to `$SERVICE_URL`.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy** — even though the
  form marks `application_name` update-safe. Both are embedded in every resource name; a change
  creates a brand-new service and **database**, and orphans or destroys the old ones with every
  user, template and workspace record.
- Do not move to an **older** Coder release than the one that migrated the database; Coder's
  migrations run forwards. Take a backup first (Lab 7).

#### Revert

Restore `display_name = "Coder"` and the default `description`. Keep the pinned
`application_version`, or set it back to `latest` (which rebuilds `v2.24.1`).

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Coder's control plane, keep its provisioner and agent connections alive, and
> understand why it runs as exactly one instance.

**You will:** raise CPU/memory and the request timeout · see the always-on CPU the provisioner
needs · read which runtime fields are live and which would break the wrapper · split traffic
briefly.
**Time:** 30–40 min · **Cost:** yes — the default already bills one 2 vCPU instance around the
clock · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision infrastructure only. |
| `container_image_source` | `"custom"` | Yes | Determines how the container image is sourced. Use 'prebuilt' to deploy an existing image directly, or 'custom' to build a modified image from source using Cloud Build. |
| `container_image` | `""` | Yes | Full URI of the container image to deploy. Leave blank to use the default Coder image. |
| `cpu_limit` | `"2000m"` | Yes | CPU limit allocated to each container instance. (e.g., '2000m') |
| `memory_limit` | `"4Gi"` | Yes | Memory limit allocated to each container instance. Coder requires at least 2Gi for reliable operation. (e.g., '4Gi') |
| `cpu_always_allocated` | `true` | Yes | When true, CPU is allocated at all times (cpu_idle=false, instance-based billing). Defaulted to TRUE for Coder: `coder server` runs built-in provisioner daemons IN-PROCESS that continuously poll the database for pending workspace builds, plus it terminates workspace agent connections — this background work stalls under request-based throttling. Keep true (paired with min_instance_count>=1). Set false only for a UI-only evaluation deployment where no workspaces are provisioned. |
| `container_resources` | `null` | Yes | CPU and memory resource limits allocated to each container instance. cpu_limit is specified in millicores (e.g., '2000m'). memory_limit is specified in Mi or Gi (e.g., '4Gi'). When set, overrides cpu_limit and memory_limit. |
| `min_instance_count` | `1` | Yes | Minimum number of Cloud Run container instances to keep running. Defaulted to 1 for Coder: the control plane's in-process provisioner daemons must stay warm to pick up workspace builds and hold agent connections. Set to 0 only for a UI-only evaluation deployment. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Maximum number of instances. Must stay 1: Coder's multi-replica mode is HIGH AVAILABILITY, which is a PREMIUM-LICENCE feature, and this deployment has no licence. Measured live 2026-09-12 against the running server: /api/v2/entitlements reports high_availability entitlement=not_entitled enabled=false, and after scaling the GKE Deployment to 2 (inside the module's own former maximum of 5) BOTH pods came up 2/2 with no restarts and no error in either log -- yet /api/v2/replicas still listed only ONE replica, so the second pod never joined Coder's replica mesh, and relay_address stayed empty. Extra instances therefore serve the Postgres-backed API and UI while sitting outside the DERP relay mesh that workspace agent connections are routed over, so terminal and SSH sessions depend on which instance the load balancer happens to pick. Nothing fails at deploy time, which is exactly why a higher ceiling looks safe. Raise this only alongside a Coder Premium licence. |
| `container_port` | `3000` | Yes | TCP port that Coder listens on inside the container. Defaults to 3000 (CODER_HTTP_ADDRESS). |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended). |
| `timeout_seconds` | `300` | Yes | Maximum request duration in seconds before Cloud Run returns a 504. (e.g., 300) |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar for secure PostgreSQL Unix socket connections. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Cloud Run service resource. |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Always true for Coder (Docker Hub image). |
| `traffic_split` | `[]` | Yes | Traffic allocation across Cloud Run revisions for canary deployments. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. (e.g., 'http1' or 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path for the Cloud SQL Auth Proxy Unix socket. (e.g., '/cloudsql') |

**What applies here.** `cpu_limit` and `memory_limit` set the size unless you fill
`container_resources`, which then **overrides both**. `cpu_always_allocated = true`,
`min_instance_count = 1` and `max_instance_count = 1` are deliberate: Coder's provisioner daemons
run inside the server process and poll the database for builds, and a second instance would need
Coder's licensed high-availability mode (Overview). `container_port` must stay `3000`, the address
the wrapper tells Coder to listen on. `enable_cloudsql_volume = true` mounts the socket, which the
`db-init` job uses; Coder itself connects over the private IP either way. **Leave
`container_image_source = "custom"` and `container_image` empty**: `prebuilt` deploys
`ghcr.io/coder/coder` without the wrapper's entrypoint, so nothing builds Coder's database URL or
access URL.

#### Step 1 — Configure

```hcl
cpu_limit            = "4000m"   # more provisioner and API headroom
memory_limit         = "8Gi"
cpu_always_allocated = true      # keep — background provisioner work happens between requests
min_instance_count   = 1         # keep — the control plane must stay up for agents
max_instance_count   = 1         # keep — HA is a licensed feature
timeout_seconds      = 3600      # Cloud Run's maximum; long-lived terminal/agent connections end at this limit
service_labels       = { tier = "devex" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthz/"   # 200
```

Expected: `cpu: 4000m` (or `'4'`), `memory: 8Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'false'`, `timeoutSeconds: 3600`, plus your label and annotation.

#### Explore further

- **Traffic splitting / canary.** List revisions, then send 10 % to the newest and keep 90 % on
  the previous one:

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Verify with `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"`. Two
  serving revisions means two Coder servers at once — exactly the unlicensed multi-replica state
  the baseline measured — so keep a split short and revert it.
- Fill `container_resources = { cpu_limit = "1000m", memory_limit = "2Gi" }` and apply: the
  revision takes these values and ignores `cpu_limit`/`memory_limit`. Clear it again.

#### Watch out for

- `memory_limit` below 2 GiB is below what the module's own description calls reliable for Coder.
- `min_instance_count = 0` stops the provisioner and drops agent connections whenever the instance
  is reaped; use it only for a UI-only evaluation.
- `container_image_source = "prebuilt"` is offered on the form and marked update-safe, but it
  bypasses the entrypoint described above; Coder then starts without its database connection URL.
  The `latest` → `v2.24.1` mapping also applies only to the custom build.

#### Revert

```hcl
cpu_limit            = "2000m"
memory_limit         = "4Gi"
timeout_seconds      = 300
container_resources  = null
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Reverting creates one more revision.

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Coder's `run.app` URL and require a Google
> sign-in before anyone sees the Coder login page.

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

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/healthz/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/healthz/` returns 200.

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthz/"`
  now returns **403**, while a browser signed in as an authorised user reaches the Coder login.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Coder reachable by
  nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Coder's outbound calls (for example to the cloud
  APIs a template provisions against) through Cloud NAT. Check the service still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission or a front-end-owned path
  such as `/healthz`; Coder's own 404 = wrong path.
- **Workspace agents and the `coder` CLI call `CODER_ACCESS_URL`.** Internal ingress or IAP closes
  that URL to anything outside the VPC or without an IAP identity, so agents on outside machines
  cannot connect. That consequence follows from the design and was not tested (no workspace was
  built in the baseline).
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a sign-in in front of Coder; Coder still requires its own login behind it.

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

> **Objective:** pass configuration and credentials to Coder safely, and see the module keep
> credential-looking values out of plain text.

**You will:** add plain env vars · reference an existing Secret Manager secret · watch a
credential-named variable get converted to a secret automatically · learn which `CODER_*`
variables the wrapper sets itself.
**Time:** 20 min · **Cost:** negligible (one or two secrets) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision. Use for non-sensitive Coder configuration. (e.g., &#123; CODER_TELEMETRY_ENABLE = "false" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of env var name to secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values written directly into Secret Manager during deployment. Use when the secret value is known at plan time and must be injected without referencing an existing secret. All values are treated as sensitive. (e.g., &#123; MY_API_KEY = "secret-value" }) |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created before proceeding. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets in Secret Manager. (e.g., '2592000s' for 30 days) |

Coder is configured entirely through `CODER_*` environment variables. The Coder configuration
sets `CODER_HTTP_ADDRESS = 0.0.0.0:3000` and `CODER_TELEMETRY_ENABLE = false`; the entrypoint sets
`CODER_PG_CONNECTION_URL` and `CODER_ACCESS_URL` at start-up **only if they are not already
set**, so a value you supply here wins. That is how you point Coder at a different public URL
(Lab 10). Do not set `CODER_PG_CONNECTION_URL` yourself unless you mean to replace the database
wiring.

#### Step 1 — Configure

Create the secret you will reference (pinned to your region, which RAD-managed projects require):

```bash
printf 'lab-secret-value' | gcloud secrets create coder-lab-marker --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  TZ               = "UTC"
  CODER_LAB_MARKER = "group-6"               # plain; Coder ignores unknown CODER_* names
  SMTP_PASSWORD    = "not-a-real-password"   # credential-named: will be moved to Secret Manager
}
secret_environment_variables            = { CODER_LAB_SECRET = "coder-lab-marker" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

#### Step 2 — Apply

Expect one new secret (for `SMTP_PASSWORD`), IAM grants on the secrets, and a new revision.
About 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (TZ|CODER_LAB_MARKER|CODER_LAB_SECRET|SMTP_PASSWORD)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-smtp-password"
```

Expected: `TZ` and `CODER_LAB_MARKER` have plain `value:` lines; `CODER_LAB_SECRET` and
`SMTP_PASSWORD` have `secretKeyRef` blocks (no plaintext); a secret named
`secret-$SERVICE-env-smtp-password-...` exists.

#### Explore further

- Set `protect_sensitive_environment_variables = false` and re-apply: `SMTP_PASSWORD` now shows
  as plain text to anyone with read access to the service — the reason the default is `true`.
- `explicit_secret_values = { MY_TOKEN = "<value>" }` writes a value straight into Secret Manager
  and injects it as a secret reference, for credentials you know at deploy time.
- Reference a secret that does not exist: the plan prints a warning naming it (it does not fail),
  and the revision then fails to start because the secret cannot be resolved.

#### Watch out for

- Secrets are read when an instance starts. Adding a new version of a referenced secret reaches
  Coder only on the next revision or instance restart.
- In a RAD-managed project, secrets must be pinned to the deployment region; a secret with
  automatic (global) replication is refused by the location policy.

#### Revert

```hcl
environment_variables                   = {}
secret_environment_variables            = {}
explicit_secret_values                  = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

Then delete the secret you created: `gcloud secrets delete coder-lab-marker --project="$PROJECT" --quiet`.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** schedule database backups, take one on demand, and understand what this module
> lets you restore.

**You will:** change the backup schedule and retention · run an on-demand backup and find the
file · see which file a restore actually reads.
**Time:** 20–30 min · **Cost:** low (bucket storage) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated database backup. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. |
| `backup_source` | `"gcs"` | **No** | Source for backup import: 'gcs' or 'gdrive'. |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to import. For GCS source, provide the filename within the backups bucket (e.g., 'backup.sql'). For Google Drive source, provide the file ID. Only used when enable_backup_import is true. |
| `backup_format` | `"sql"` | Yes | Format of the backup file. (e.g., 'sql', 'gz') |

Everything Coder knows — users, templates, workspace records, its signing keys — is in the
PostgreSQL database, so the database export **is** the Coder backup. The foundation's import reads
`backup_file`, a bare file name inside `gcs-$SERVICE-backups` (default `backup.sql`). Nothing
stages that file for Coder: to restore, you upload a dump under that name first.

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
- **Restoring (read from the code, not run on this module).** A backup goes only into an **empty** database; on a site that has data the import stops and changes nothing. So make a second deployment with another `application_name` and `deploy_application = false`, and copy the backup file into its backups bucket. Then update that deployment with `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (the file name only) and `backup_format = "auto"`. Check the result, then set `enable_backup_import = false`. Coder applies any newer migrations on its next start.

#### Watch out for

- Turning `enable_backup_import` on without uploading `backup.sql` first gives an import job with
  no file to read, and the apply fails with it.
- A restore brings back users and templates, not workspaces themselves: workspace machines live
  wherever your templates created them.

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
# binauthz_evaluation_mode is not passed on by this module: the foundation default ALWAYS_ALLOW applies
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

> **Objective:** run your own ordered SQL scripts against Coder's database as part of a deployment.

**You will:** stage two interdependent scripts in a bucket · run them through the module's job ·
prove they ran in lexicographic order with the app user's privileges.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket holding your
`.sql` files — this lab uses the module's own `gcs-$SERVICE-storage` bucket, which Coder does
not use.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket after provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing custom SQL scripts. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket for SQL scripts. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as the root database user. |

#### Step 1 — Configure

Stage two scripts where the second depends on the first, so the wrong order would fail loudly:

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-storage/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-storage"  # paste the real bucket name ($SERVICE expanded)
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

Expect `Found 2 SQL script(s)`, then `01-create.sql` → `CREATE TABLE` before `02-insert.sql` →
`INSERT 0 1`, and no `relation does not exist`.

#### Explore further

- Set `enable_custom_sql_scripts = true` with an empty path and read the plan-time error (an empty
  prefix would silently run nothing).

#### Watch out for

- **Never modify Coder's own tables** with these scripts: Coder owns its schema and migrates it on
  every start; write only to tables you create.
- Every `.sql` under the prefix runs, on every apply where the job executes — write idempotent
  scripts (`IF NOT EXISTS`).
- `use_root = true` runs arbitrary SQL with instance-wide privileges on a **shared** instance.

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket/path; apply. Delete the staged files:
`gcloud storage rm "gs://gcs-$SERVICE-storage/sqlscripts/**"`. The `lab_order` table stays in the
database; Coder ignores it.

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Coder behind a global HTTPS load balancer with a web application firewall
> on a nip.io or custom hostname, and tell Coder its new address.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Coder on an automatic `nip.io` hostname · point `CODER_ACCESS_URL` at it · prove XSS and
SQL-injection probes are blocked.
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

**Read this first.** With Cloud Armor on, the `run.app` URL is closed (ingress becomes load
balancer only), but the entrypoint still sets `CODER_ACCESS_URL` from the foundation's
`run.app` service URL. Coder would then advertise an address nobody can reach — to the CLI, to
workspace agents and in OAuth callbacks. Set `CODER_ACCESS_URL` yourself (Lab 6) once the load
balancer's hostname is known.

#### Step 1 — Configure

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = false                 # Coder's UI and API are dynamic
```

After the first apply, read the hostname (Step 3) and apply once more with:

```hcl
environment_variables = { CODER_ACCESS_URL = "https://<a-b-c-d>.nip.io" }   # Group 6
```

#### Step 2 — Apply

Expect about 15–17 new resources (security policy, NEG, backend service, URL map, global IP,
certificate, HTTPS proxy, forwarding rules) and an ingress change on the service. The apply takes
5–10 minutes; the managed certificate then needs to become `ACTIVE`, which can take another
15–60 minutes. The second apply only adds the variable (a new revision).

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module. The `CODER_ACCESS_URL` override is *code only*.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Coder through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/healthz/"                                     # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/healthz/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/healthz/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthz/"                                         # 404

# After the second apply: the URL Coder advertises
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 | grep "CODER_ACCESS_URL"
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, the rules include your admin range,
the preconfigured SQLi/XSS/LFI/RCE rules and a rate-based ban, the two probe URLs return **403**,
and the entrypoint logs your `nip.io` address as `CODER_ACCESS_URL`.

#### Explore further

- **Custom domain:** create an `A` record for `coder.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["coder.<your-domain>"]` and `CODER_ACCESS_URL` to match. Watch the
  certificate with `gcloud certificate-manager certificates list --project="$PROJECT"` until it
  is `ACTIVE`.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.
- The Artifact Registry fields in this group (`max_images_to_retain`, `delete_untagged_images`,
  `image_retention_days`) cannot prune the shared registry that Services_GCP owns.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then.
- The preconfigured WAF rules can misread legitimate traffic, such as template uploads or long
  terminal payloads. If real use gets 403, read the policy's logs before loosening a rule.
- The uptime check (Lab 14) moves to the load-balancer hostname when Cloud Armor is on.

#### Revert

```hcl
enable_cloud_armor    = false
enable_cdn            = false
admin_ip_ranges       = []
application_domains   = []
environment_variables = {}    # drop the CODER_ACCESS_URL override with the load balancer
```

Reverting deletes the load balancer, policy, certificate and IP and sets ingress back to your
`ingress_settings` value (`all`). Remove any DNS record you created.

---

### Lab 11 — Cloud Storage & NFS (Group 11)

> **Objective:** add buckets and GCS Fuse mounts to Coder, and prove its state survives a restart
> without any of them.

**You will:** add a bucket and a GCS Fuse mount · optionally mount the shared NFS share · do a
write-restart-read on Coder's own state.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised in the group test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | see `variables.tf` | **No** | List of GCS buckets to provision for the application. |
| `enable_nfs` | `false` | **No** | Provisions/attaches a shared NFS volume. NOT required by Coder — the control plane is stateless and persists ALL state in PostgreSQL, so it needs no shared filesystem. Off by default; enabling it mounts NFS at nfs_mount_path (which must be a real directory, NOT a subpath of the /opt/coder binary). |
| `nfs_mount_path` | `"/home/coder/data"` | **No** | Filesystem path inside the container where the NFS volume is mounted (only when enable_nfs=true). MUST be a real directory — do NOT nest it under /opt/coder, which is the coder BINARY (a file), so a mount at /opt/coder/storage fails to start the container. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes using GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and enables CMEK encryption on storage buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption on the Artifact Registry repository. |

**What applies here.** Coder's control plane keeps everything in PostgreSQL, so none of the
three buckets is mounted by default and `enable_nfs` is off. This group is for data **you** want
the container to see — for example template files or a shared cache. `storage_buckets` is merged
with the Coder configuration's `storage` bucket by `name_suffix`; passing the list replaces the
default `data` entry, so restate it if you want to keep it.

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "templates", versioning_enabled = true },   # a new bucket for the mount
]
gcs_volumes = [
  # bucket_name empty = the storage_buckets entry with the same name
  { name = "templates", bucket_name = "", mount_path = "/home/coder/templates", readonly = true },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-templates` with versioning, and rolls a new revision with the volume. About
3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|readOnly"
# expect gcs-$SERVICE-templates at /home/coder/templates (read-only) and /cloudsql
```

**Write-restart-read on Coder's state.** In the Coder UI, create something durable — for example
a second user under **Users**, or a template from one of the starter examples (creating a
template does not build a workspace). Then force a new revision and read it back:

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$SERVICE_URL/api/v2/users/login" \
  -H 'Content-Type: application/json' -d '{"email":"<owner-email>","password":"<owner-password>"}'   # 201
```

Reload the UI: the user or template is still there, because it lives in PostgreSQL. *The baseline
recorded the same outcome as a 201 login after a pod replacement (2026-09-12).* (The next
**Update** removes `LAB_RESTART` again; that is harmless.)

#### Explore further

- **NFS.** `enable_nfs = true` mounts the shared NFS share at `nfs_mount_path`
  (`/home/coder/data`). It must be a real directory: `/opt/coder` is the Coder binary itself, so a
  mount under it stops the container from starting. Coder does not write there unless you make it.
- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-templates" --format="value(default_kms_key)"`.

#### Watch out for

- Removing an entry from `storage_buckets` (including the default `data`) deletes that bucket and
  its contents (`force_destroy` defaults to true).
- A mount is not a backup of Coder: users, templates and workspace records are only in the
  database (Lab 7).

#### Revert

```hcl
storage_buckets = [{ name_suffix = "data" }]   # the default
gcs_volumes     = []
enable_nfs      = false
```

This deletes `gcs-$SERVICE-templates` and removes the mount.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** find Coder's database and credentials, understand how the wrapper connects to
> them, and rotate the password automatically.

**You will:** confirm which variables really name the database · read how the entrypoint chose its
connection · enable automatic password rotation and run it end to end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) ·
**Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine. Coder requires PostgreSQL. (e.g., 'POSTGRES_15') |
| `db_name` | `"coder"` | Yes | Name of the PostgreSQL database for Coder. (e.g., 'coder') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"coder"` | Yes | Username of the PostgreSQL database user for Coder. (e.g., 'coder') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database user password. Valid range: 16-64. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after password rotation before restarting the Cloud Run service. (e.g., 90) |

**What applies here.** The foundation names the database and its user after `$SERVICE`
(hyphens become underscores) and injects them as `DB_NAME` and `DB_USER`. **`db_name` and
`db_user` (default `coder`) do not rename anything**; the entrypoint falls back to `coder` only if
those variables are missing, which they never are. `database_type` must stay a PostgreSQL value:
the form also offers `NONE` and marks the field update-safe, but Coder cannot run without
PostgreSQL. `database_password_length` is not update-safe (see *Watch out for*).

#### Step 1 — Configure

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Step 2 — Apply

**Update**. Adds the rotation job, dispatcher service, Eventarc trigger and a dedicated rotator
service account (~4 min).

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# The names Coder was given, and how it connected
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|DB_NAME|DB_USER"
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 | grep "PG host"
```

Expect `DB_HOST = /cloudsql/<project>:<region>:<instance>` (the socket), `DB_IP = <private IP>`,
and the entrypoint's `PG host: <private IP> (sslmode=require)` — the socket is mounted, but Coder
uses the IP with TLS.

Now rotate the password end to end:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Expect `=== Rotation complete. New=… Old=… ===` and a new `ENABLED` version with the previous one
`DISABLED`. The running Coder read its password at start-up; force a fresh instance with a
harmless **Update** (e.g. `environment_variables = { ROTATION_CHECK = "1" }`), then:

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$SERVICE_URL/api/v2/users/login" \
  -H 'Content-Type: application/json' -d '{"email":"<owner-email>","password":"<owner-password>"}'   # 201
```

#### Explore further

- Set `db_name = "labdb"` and apply: no `labdb` database appears
  (`gcloud sql databases list --instance=<instance> --project="$PROJECT"`) and `DB_NAME` is
  unchanged.

#### Watch out for

- **Force a new revision soon after a rotation.** Until it starts, the running instance still
  holds the old password, and any new database connection it opens will be refused. *Inferred
  from how the password reaches Coder; not measured.*
- **`database_password_length` breaks login if changed on a running deployment.** It writes a new
  password to Secret Manager while the database still holds the old one. Recover by re-running the
  idempotent `db-init` job, which resets the role's password from the secret:
  `gcloud run jobs execute "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --wait`.
- **Do not change `database_type`** on a running deployment, whatever the form allows.

#### Revert

Set `enable_auto_password_rotation = false` and apply. The rotation job, dispatcher, trigger and
rotator account are removed; the database keeps the most recent password, which matches the
latest secret version.

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring jobs around Coder without losing the module's
> essential `db-init` job.

**You will:** chain your own job after the built-in `db-init` job · add a scheduled job that
checks Coder's health · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed during deployment to initialise Coder. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks for Coder maintenance. |

The Coder configuration supplies one init job, `db-init`. Your own jobs run next to it. In this module a job's `execute_on_apply` defaults to
`false`, so set it explicitly.

#### Step 1 — Configure

```hcl
initialization_jobs = [
  { # your job, chained after db-init
    name = "lab-marker", description = "Runs after db-init"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab init job ran' && date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "health-check", schedule = "*/30 * * * *", image = "curlimages/curl:8.10.1"
  # a literal URL: Cloud Run does not expand $(VAR); -f fails the job on an HTTP error
  args = ["-fsS", "<your-service-url>/healthz/"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Step 2 — Apply

Creates `$SERVICE-lab-marker`, `$SERVICE-health-check` and the scheduler trigger, and runs the
init chain in order. About 5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-db-init\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)" | grep "\[db-init\]"    # … initialized successfully.
gcloud scheduler jobs describe "$SERVICE-health-check-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-health-check-trigger" --location="$REGION" --project="$PROJECT"
gcloud run jobs executions list --job="$SERVICE-health-check" --project="$PROJECT" --region="$REGION" \
  --limit=1 --format="value(name,status.succeededCount,status.failedCount)"
```

Expected: each init job succeeded in chain order (`lab-marker` completes after `db-init`), the
`db-init` log ends with `[db-init] Coder database initialized successfully.`, the scheduler is
`ENABLED` with your cron, and the manual run succeeded.

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- Point the cron job at `/healthz` (no trailing slash) and run it: it fails on the front end's
  404, which is why the slash matters.

#### Watch out for

- Jobs you list in `initialization_jobs` run **alongside** the built-in `db-init`. A job with the same name **replaces** the built-in one, so it must do the same work.
- `script_path` is resolved relative to the foundation's directory, hence the `../Coder_Common/…`
  form above.
- `db-init` waits for the database in an unbounded loop; only the job's `timeout_seconds` (600)
  stops it if the instance is unreachable.
- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

The module's default `db-init` comes back; your jobs and the trigger are deleted.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** understand Coder's probes, get an uptime check that pages you on a path the front
> end really passes to Coder, and add your own metric alert.

**You will:** inspect and adjust the live probes · create an uptime check on `/healthz/` · add a
request-volume alert.
**Time:** 20 min · **Cost:** small (uptime check) · **Prerequisites:** `support_users` (Lab 2) if
you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. Coder has a slow startup due to schema migration. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. |
| `startup_probe_config` | see `variables.tf` | Yes | Cloud Run service-level startup probe configuration. Determines when the container is ready to receive traffic after starting. Coder has a slow startup due to schema migration on first boot. |
| `health_check_config` | see `variables.tf` | Yes | Cloud Run service-level liveness probe configuration. Periodically checks whether the running container is healthy. If it fails failure_threshold consecutive times, Cloud Run restarts the container. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

**The live probes come from `startup_probe` and `liveness_probe`**, both HTTP on `/healthz`:
startup after 60 s, every 15 s, up to 30 failures (about eight minutes, room for first-start
migrations); liveness after 60 s, every 30 s, 3 failures. Probes reach the container directly, so
`/healthz` works for them. `startup_probe_config` and `health_check_config` are forwarded but the
foundation uses the application configuration's probes instead, and the Coder configuration's
`readiness_probe` is read by nothing on Cloud Run.

#### Step 1 — Configure

```hcl
uptime_check_config = { enabled = true, path = "/healthz/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "coder-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthz"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

`min_instance_count` is 1 and ingress is `all`, so the uptime check is created.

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

Expected: the liveness probe shows `periodSeconds: 60`; an uptime check `$SERVICE-uptime-check` on
`/healthz/` against the service host (or the load-balancer hostname if Lab 10 is applied); a policy
`$SERVICE-coder-request-volume`. In the Console, **Monitoring → Uptime checks** shows the check
passing within a few minutes.

#### Explore further

- Set `min_instance_count = 0` and re-apply: the uptime check is removed. That is deliberate — a
  check against a scale-to-zero service either reports it down while it sleeps or keeps it warm
  and silently bills it as always-on.
- Edit `startup_probe_config` and watch nothing change on the revision.

#### Watch out for

- **Do not point an uptime check at `/healthz`** (no slash): through the public URL it returns 404
  forever while the service is healthy (2026-08-15 record).
- Do not shorten the startup probe's failure budget much: a release with migrations can take
  minutes before `/healthz` answers.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert. Long-lived
  agent and terminal connections inflate latency figures.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthz"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** see exactly what the module tells the application about Redis, and how setting a password changes it.

**You will:** read the injected Redis variables · change the port · set `redis_auth` and observe what is added and what is removed.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Enables Redis. NOT required by Coder — the control plane is stateless and stores all state (including sessions and the build queue) in PostgreSQL. Left off by default. |
| `redis_host` | `""` | Yes | Hostname or IP of the Redis server. Leave blank to use the NFS server IP when enable_redis is true. |
| `redis_port` | `"6379"` | Yes | TCP port for the Redis server. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if not required. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

#### Step 1 — Configure

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Step 2 — Apply

**Update**. Creates the Redis auth secret and a new revision (~2 min).

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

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
- Set `enable_redis = false` for apps that do not use Redis. **Coder is one of them**: it keeps sessions and its build queue in PostgreSQL, so this lab only demonstrates what the foundation injects; revert straight after.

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

2. **Scale up, not out**, by changing CPU and memory through **Update** on the deployment details
   page — the module owns the service spec, so a manual `gcloud` edit would be reverted on the
   next apply. Keep exactly one instance (Lab 4).

3. **Update the application version** by changing the version input via **Update** on the deployment details page; a new image builds and a new revision rolls out, migrating the database on start. Back up first. See Lab 3.

4. **Manage secrets, storage, and jobs:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Re-run the database job** when credentials and database drift apart (for example after a password-length change): `gcloud run jobs execute "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --wait`. It is idempotent and resets the role's password.

6. **Take a backup before risky changes**: `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Open a database session** for inspection. The shared instance is usually private-IP only, so use **Cloud SQL Studio** in the console (database and user named after `$SERVICE` with underscores, password from `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). Read only: Coder owns its schema.

8. **Mind regional quotas.** An always-on service holds Cloud Run CPU quota 24/7. Scale down with `min_instance_count = 0` through **Update** if you must; never use `gcloud run services update --scaling=0`, which pins the service to zero instances permanently while still reporting `Ready`.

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
   / memory utilisation. The module creates CPU and memory alert policies when monitoring is configured (`support_users`, `alert_policies` or an uptime check). An **uptime check** exists only if you enabled it **and** the service keeps at least one instance warm and is publicly reachable (Lab 14); confirm it is green under Monitoring → Uptime checks, and review Alerting → Policies.

3. **Audit trail** — with `enable_audit_logging = true` (Lab 22), data-access entries for secrets and KMS appear under **Logging → Logs Explorer** with `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with the workload deployed inside
the container.

- **Revision unhealthy / service won't serve:** inspect the latest revision and its
  logs for startup errors, and confirm env vars and secrets resolved. A changed `container_port`, or `container_image_source = "prebuilt"`, keeps the revision from serving Coder correctly while traffic stays on the previous revision.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Start-up stalls on the database:** read the `[cloud-entrypoint]` lines first — they show the host and `sslmode` Coder was given. `password authentication failed` after an apply that touched `database_password_length` or a rotation means the secret and the database diverged — re-run `$SERVICE-db-init` and start a new revision.
- **404 at `/healthz`:** expected through the public URL; use `/healthz/` (Task 2). Other 404s: read the page title — `404 Page not found` is internal ingress, Google's `Error 404 (Not Found)!!1` page a missing `run.invoker` binding.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  gcloud logging read "resource.labels.job_name=\"$SERVICE-db-init\"" --project="$PROJECT" --limit=50 --format="value(textPayload)"
  ```
  If you supplied `initialization_jobs` without `db-init`, the database setup no longer runs (Lab 13).
- **CLI or agents cannot connect, UI works:** check the `CODER_ACCESS_URL` the entrypoint logged. Behind Cloud Armor it must be the load-balancer hostname (Lab 10); with internal ingress or IAP, outside agents cannot reach it at all (Lab 5).
- **Terminal sessions drop after five minutes:** Cloud Run ends requests, including long-lived connections, at `timeout_seconds` (300 by default). You can raise it (Lab 4), but after an update your open workspaces are then out of reach for up to that time.
- **A workspace never connects:** look at its log for `failed to download coder agent`. On Cloud Run the workspace image needs `curl` (see the module guide).
- **A workspace says "connected" after an update, but its terminal stays empty:** wait up to `timeout_seconds`.
- **A second instance appeared:** `max_instance_count` was raised or traffic is split; Coder's multi-replica mode needs a licence (Lab 4).
- **WAF probes still return 200:** Cloud Armor rules take 5–10 minutes to take effect after the apply (Lab 10).
- **Plan fails on IAP, the fence, or a feature combination:** read the message — these guards fire before anything is changed (Labs 2, 5, 10).
- **Image build or mirror failed:** review Cloud Build history for the failed build's
  log under Cloud Build → History. A tag without the `v` prefix does not exist upstream (Lab 3).
- **403 / permission errors:** verify the runtime service account's IAM roles and
  that all referenced secrets exist in Secret Manager. With a fence on, an identity outside `fence_administrators` is denied by design.
- **`Quota exceeded` / 503 with no logs on cold start:** regional Cloud Run CPU quota is exhausted by always-on services; scale others down with `min_instance_count = 0` and wait a few minutes.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Cloud Run service,
Coder's database and user (every user, template and workspace record), Secret Manager secrets,
GCS buckets, Cloud Run Jobs, and Artifact Registry images. Resources owned by **Services_GCP**
(the VPC, shared Cloud SQL, registry) are managed separately and are not removed here.
**Workspaces your templates created** (VMs, disks) are not module resources: delete them from
Coder before you delete the deployment, or remove them by hand afterwards.

Feature labs can leave things behind that the module does not own — remove them yourself:

| Left behind by | What | How to remove |
|---|---|---|
| Lab 6 | Secret `coder-lab-marker` you created | `gcloud secrets delete coder-lab-marker --project="$PROJECT"` |
| Lab 9 | Local `01-create.sql` / `02-insert.sql` files (the bucket copies go with the bucket) | delete locally |
| Lab 5 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 22 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### Coder-specific notes for Tasks 3–6

- **State is in PostgreSQL.** Users, templates, workspace records and Coder's own signing keys are
  in the database; the container holds nothing durable. The database export (Lab 7) is the
  backup.
- **One instance.** Keep `min = max = 1` and avoid long traffic splits: more than one Coder server
  is the licensed high-availability mode (measured 2026-09-12).
- **The advertised URL.** `CODER_ACCESS_URL` follows the `run.app` URL unless you set it. Change it
  whenever users or agents reach Coder by another address (Lab 10).
- **Workspaces are yours.** The module provisions no workspace infrastructure and grants the
  runtime account no extra roles for it; templates bring their own target and credentials.
  Nothing about building a workspace was tested.
- **Upgrades.** Pin `application_version` (a `v`-prefixed tag) and move forwards only; back up
  first. `latest` always rebuilds `v2.24.1`.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

**On Coder, many of these are declared but never passed to the foundation, so they do nothing:**
`binauthz_evaluation_mode`, `max_revisions_to_retain`, `service_url_env_var_name`, the three
`elasticsearch_*` fields (Coder has no Elasticsearch integration), `application_display_name`
and `application_description` (use `display_name` and `description`, Lab 3),
`container_build_config`, `additional_services`, `additional_containers`,
`module_writable_secret_ids`, `network_name`, `prereq_subnet_cidr_override`, `nfs_volume_name`,
`sql_instance_name`, `sql_instance_base_name`, `application_database_name`,
`application_database_user`, `enable_postgres_extensions`, `postgres_extensions`,
`enable_mysql_plugins`, `mysql_plugins` and `job_execution_wait_timeout`. The
`db_*_env_var_name` fields are forwarded and add aliases next to `DB_HOST`/`DB_USER`/`DB_NAME`/`DB_PORT`;
Coder does not need them, because its entrypoint reads the canonical names.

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
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for Binary Authorization. Not referenced in this application module. |
| `max_revisions_to_retain` | `7` | Yes | Maximum number of Cloud Run revisions to keep. Not referenced in this application module. |
| `db_host_env_var_name` | `""` | Yes | Extra env var for the host — on Cloud Run this is the instance's **private IP**, not the socket path. |
| `db_user_env_var_name` | `""` | Yes | Extra env var for the user. |
| `db_name_env_var_name` | `""` | Yes | Extra env var for the database name. |
| `db_port_env_var_name` | `""` | Yes | Extra env var for the port. |
| `service_url_env_var_name` | `""` | Yes | Extra env var for the service URL (`CLOUDRUN_SERVICE_URL`). |
| `elasticsearch_url` | `""` | Yes | Elasticsearch HTTP endpoint for Coder full-text search. Set to the elasticsearch_endpoint output from Elasticsearch_GKE (e.g., 'http://10.0.0.20:9200'). Leave empty to disable Elasticsearch. |
| `elasticsearch_username` | `""` | Yes | Username for Elasticsearch authentication. Leave empty when xpack.security.enabled is false. |
| `elasticsearch_password_secret` | `""` | Yes | Secret Manager secret ID holding the Elasticsearch password (output as elasticsearch_password_secret_id by the Elasticsearch module). When set, injected as ELASTICSEARCH_PASSWORD and the foundation grants the workload SA secretAccessor. Leave empty for an unauthenticated cluster. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Human-readable name for the platform UI and dashboards. |
| `application_description` | see `variables.tf` | Yes | Description recorded on the Cloud Run service. |
| `container_build_config` | see `variables.tf` | Yes | Build configuration for Cloud Build when container_image_source is 'custom'. Specifies the Dockerfile location, build context, build arguments, and target Artifact Registry repository. Set enabled = false to skip the build step. |
| `additional_services` | `[]` | Yes | List of supplementary Cloud Run services deployed alongside the main application (sidecar pattern such as a dedicated Redis, worker, or proxy). The URL of each can be injected into the main app via output_env_var_name. |
| `additional_containers` | `[]` | Yes | In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). The main (ingress) container starts after every sidecar whose startup_tcp_port is set. |
| `module_writable_secret_ids` | `{}` | Yes | Secret Manager secret IDs where the workload SA needs secretVersionAdder (write) access. Set by app modules whose post-install hooks write values back to SM. Leave empty when deploying standalone. |
| `network_name` | `""` | Yes | VPC to attach to; empty = discover the `Services_GCP` network. |
| `prereq_subnet_cidr_override` | `""` | **No** | Primary subnet CIDR of the **inline** VPC (standalone mode only). Empty = a unique /24 derived per deployment. Ignored on a `Services_GCP` foundation, so this lab does not change it. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Cloud Run volume name used for the NFS mount. Override when a deployment requires a second NFS share with a distinct volume name. (e.g., 'nfs-data-volume', 'nfs-media-volume') |
| `sql_instance_name` | `""` | **No** | Target a specific instance instead of discovery. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for an inline instance (standalone only). |
| `application_database_name` | `"crappdb"` | Yes | Name of the database to create within the Cloud SQL instance. Injected into the application as the DB_NAME environment variable. Only used when database_type is not 'NONE'. (e.g., 'app_db') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"crappuser"` | Yes | Username of the database user created for the application. Injected into the application as the DB_USER environment variable. Only used when database_type is not 'NONE'. (e.g., 'app_user') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `db_password_env_var_name` | `""` | Yes | Extra env var holding the password (same secret as `DB_PASSWORD`). |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions after the database is provisioned. Only applies when database_type is a PostgreSQL variant. The list and enabled flag are normally injected from the application module configuration when called from a wrapper. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database after provisioning via a Cloud Run job. Requires enable_postgres_extensions = true and a PostgreSQL database_type. Common extensions: 'postgis', 'uuid-ossp', 'pg_trgm', 'pgcrypto'. |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins listed in mysql_plugins after the database is provisioned. Only applies when database_type is a MySQL variant. Used for input validation only. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install in the application database after provisioning. Requires enable_mysql_plugins = true and a MySQL database_type. Common plugins: 'audit_log', 'validate_password'. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for an initialization or database setup job execution to finish before it aborts. Bounds the provisioners that run jobs via `gcloud run jobs execute --wait`. Set it to at least the job's own task timeout times (max_retries + 1), plus a margin. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Coder as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Set the display name and service description, pin `application_version` and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size Coder's control plane, keep its provisioner and agent connections alive, and see why it stays at one instance |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of Coder |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager, and learn which `CODER_*` variables the wrapper sets |
| Lab 7 — Backup & Maintenance | Reschedule the database backup, take one on demand, and see which file a restore reads |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Stage ordered SQL scripts in the module's spare bucket and have the module run them against Coder's database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Coder with a global HTTPS load balancer and a WAF on a nip.io or custom domain, and point `CODER_ACCESS_URL` at it |
| Lab 11 — Cloud Storage & NFS | Add a bucket and a GCS Fuse mount, and prove Coder's state survives a restart because it lives in PostgreSQL |
| Lab 12 — Database Backend | Find Coder's database and credentials, see how the wrapper connects, and run an automatic password rotation end to end |
| Lab 13 — Jobs & Scheduled Tasks | Add your own job after the built-in `db-init` job, and add a scheduled health check |
| Lab 14 — Observability & Health | Tune Coder's probes, create an uptime check on `/healthz/` and a custom alert policy |
| Lab 21 — Redis Cache | See exactly which Redis variables the module injects, and how setting `redis_auth` changes them |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
