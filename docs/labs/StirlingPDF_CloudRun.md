---
title: "Stirling-PDF on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Stirling-PDF on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# StirlingPDF on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/StirlingPDF_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 20–30 minutes, most of it waiting for the first
deploy; each feature lab 5–40 minutes; every lab end to end about 5–6 hours.

Stirling-PDF is a self-hosted web toolkit for PDF work — merge, split, convert, OCR, compress,
watermark, sign, redact and dozens of other operations — processed on your own infrastructure,
so documents never go to a third-party service. The **Stirling-PDF on Cloud Run** module deploys
the official prebuilt image `stirlingtools/stirling-pdf` (tag = `application_version`, default
`latest`), mirrored into Artifact Registry, as a Cloud Run v2 service (gen2) listening on port
**8080**. It is **stateless**: there is no Cloud SQL database (`database_type = "NONE"`), no Cloud
SQL proxy, no secret, no application bucket, no NFS share, no Redis and no initialization job.
Each request is processed in the container and the result returned. The Stirling-PDF-specific
pieces come from the shared Stirling-PDF application configuration (`StirlingPDF_Common`): the
image, the port, the `/api/v1/info/status` probes, and two environment variables the wrapper adds
— `SECURITY_ENABLELOGIN` (from `enable_login`, default `false`, so **anyone who can reach the URL
can use the toolkit**) and `SYSTEM_DEFAULTLOCALE` (from `default_locale`). Everything else —
networking, jobs, security and monitoring — comes from the App_CloudRun foundation.

**The instance count floor is fixed at zero.** The wrapper hard-codes `min_instance_count = 0`
(`stirlingpdf.tf`), and the `min_instance_count` variable is a hidden Group 0 field that is never
read. The service always scales to zero when idle, pays a JVM cold start on the first request
after that, and — because the foundation only creates an uptime check for a service with a warm
instance — can never get an uptime check (Lab 14).

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not
Stirling-PDF's PDF features. It is many labs in one: everyone deploys and verifies a baseline,
then you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including one
  real PDF operation through the API. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Three groups (backup, custom SQL, database) have
  nothing to act on because there is no database; their labs explain why — and that, on this
  module, the foundation's usual plan-time refusals do **not** fire.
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
| Task 1 | 1 | Deploy Stirling-PDF with defaults, run one PDF operation through its API, and find every resource it created | 20–30 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Stirling-PDF as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Pin `application_version`, trace the mirrored image and new revision it produces, and switch the UI locale and built-in login | 15–20 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory and the request timeout for large documents, see why cold starts cannot be removed here, and split traffic between revisions | 25–35 min | Small (larger instances while busy) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the open `run.app` URL and put Google sign-in in front of Stirling-PDF | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | See why the database backup has nothing to back up here, see that the retention setting has nothing to act on, and see that an import request is silently ignored | 10 min | No | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | See that custom SQL scripts need a database and, on this module, are silently skipped rather than refused | 5 min | No | None |
| [Lab 10](#lab-10--cloud-armor--cdn-group-10) | 10 | Front the service with a Global HTTPS Load Balancer, Cloud Armor WAF and CDN, and watch an XSS probe get blocked | 30–40 min | **Yes** (load balancer, policy) | None (custom domain optional: needs DNS) |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Add a bucket and a GCS Fuse mount for input/output files, and see why Stirling-PDF itself needs no storage | 20–25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Understand Stirling-PDF's "no database" configuration and which database fields do nothing here | 10 min | No | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own initialization job and a scheduled job that calls Stirling-PDF's status endpoint | 20–25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Tune Stirling-PDF's probes, add a custom alert policy, and see why no uptime check is created | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | See exactly which Redis variables the module injects, and why Stirling-PDF ignores them | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Stirling-PDF from the RAD platform, prove it processes a PDF, and locate every resource
  it provisions.
- Decide how to gate an instance that is open to anyone by default (IAP, ingress, Cloud Armor,
  built-in login).
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, Artifact Registry, and shared
  service accounts this module depends on). You do not need to deploy this yourself
  first — the platform automatically detects whether it already exists in the
  target project and provisions it before this module if not (see Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** authenticated: `gcloud auth login` and `gcloud auth application-default login`.
- **Project Owner** (or equivalent) IAM on the project.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including everything in the feature labs — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` on your workstation, and any small PDF file (Task 2 uses one called `sample.pdf`).

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
```

The service is named after the deployment: `service_name = application_name + tenant_id + an
8-character hash` (for example `stirlingpdfdemo1a2b3c4d`). Task 1 discovers it as `$SERVICE`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Stirling-PDF (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform copies the `stirlingtools/stirling-pdf:<application_version>` image into the
   shared Artifact Registry repository (`enable_image_mirroring = true`), then creates the Cloud
   Run service. There is no database, application bucket or secret to provision, so a deploy into
   a project where `Services_GCP` already exists is mostly the image copy and the first revision.
   The deploy time was not recorded by either baseline run; allow 10–20 minutes, more if
   `Services_GCP` has to be provisioned first.

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~stirlingpdf" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   ```

The baseline with defaults: 1 vCPU / 2 GiB (`cpu_limit`, `memory_limit` — the 2 GiB floor is for
the JVM plus LibreOffice), scale to zero (fixed by the module), up to three instances
(`max_instance_count = 3`), request-based CPU billing (`cpu_always_allocated = false`), a 60-second
request timeout, public ingress (`ingress_settings = "all"`) with the `allUsers` invoker binding,
login off, and no Redis, NFS or Cloud SQL. The foundation still creates a backups bucket,
`gcs-$SERVICE-backups`, which nothing writes to on this module (Lab 7).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm the service answers on the path its probes use:

   ```bash
   curl -s -w "\nHTTP %{http_code}\n" "$SERVICE_URL/api/v1/info/status"   # expect HTTP 200
   ```

   The first request after an idle period starts a new instance, so it can take noticeably longer
   than the rest (the JVM has to start). The startup probe allows `10 + 6 × 10` seconds — roughly
   70 seconds — for that.

2. Prove the toolkit works, not just the web server. Rotate a PDF through the API (the same
   operation the 2026-09-10 round used as its control):

   ```bash
   curl -s -o rotated.pdf -w "HTTP %{http_code}\n" \
     -F "fileInput=@sample.pdf" -F "angle=90" "$SERVICE_URL/api/v1/general/rotate-pdf"
   head -c 5 rotated.pdf; echo          # expect %PDF-
   ```

   A `%PDF-` header proves the request reached Stirling-PDF and a real PDF came back. The form
   field names (`fileInput`, `angle`) are Stirling-PDF's API, not the module's; the record names
   the endpoints it called but not the exact fields, so if your release rejects them, open
   `$SERVICE_URL/swagger-ui/index.html` (Stirling-PDF's API documentation, if your release serves
   it) and read the operation's parameters.

3. Open `$SERVICE_URL` in a browser. With `enable_login = false` there is no sign-in: the tool
   list appears immediately. Pick **Merge**, upload two PDFs and download the result. **Anyone
   who has the URL can do the same** — decide how to gate it (Lab 5 for IAP and ingress, Lab 10
   for Cloud Armor, Lab 3 for the built-in login) before using it with real documents.

4. Check what the module told Stirling-PDF:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.spec.containers[0].env)" \
     | grep -A1 -E "SECURITY_ENABLELOGIN|SYSTEM_DEFAULTLOCALE|APP_VERSION"
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="value(spec.template.spec.containers[0].image)"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

   Expected: `SECURITY_ENABLELOGIN = false`, `SYSTEM_DEFAULTLOCALE = en-US`, `APP_VERSION =
   latest`; an image in the project's Artifact Registry ending in `/stirlingpdf:latest` (or its
   digest), not Docker Hub; and only `gcs-$SERVICE-backups`. The foundation also injects
   `DB_NAME`, `DB_USER`, `DB_HOST` and similar placeholders — Stirling-PDF reads none of them.

*The default deployment serving traffic is the 2026-08-18 baseline; the revision at 1 vCPU / 2 GiB and the PDFBox and LibreOffice operations are from the
2026-09-10 round. The mirrored-image path was verified on
Homepage_CloudRun (2026-11-18 representative run). The `curl -F` command above is how to repeat
that check; its output here is the expected result, not a recorded one.*

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Stirling-PDF as its own least-privilege service account inside a shared project.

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
support_users                = ["<your-email>"]                       # alerts + project access
resource_labels              = { environment = "lab", team = "docs" } # lowercase keys/values
dedicated_service_account_id = "stirlingpdf-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

A dedicated account suits Stirling-PDF well: it processes files uploaded by whoever reaches it,
and needs no project-wide access at all — no database, no secrets, no buckets of its own.

#### Step 2 — Apply

Expect new IAM bindings and the dedicated account (created on first use), notification channels
and alert policies, label changes on existing resources, and a **new revision** (the service
account is part of the revision template). About 5–8 minutes.

#### Step 3 — Verify

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: stirlingpdf-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~stirlingpdf-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed (the backups bucket is the one bucket this module has)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Stirling-PDF still serves under the new identity
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/info/status"   # expect 200
```

*Verified on `Odoo_CloudRun`, Group 2; not
re-run on Stirling-PDF.*

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's own resources. Stirling-PDF has no secrets, so the gain here is that a
  compromised Stirling-PDF process cannot read anyone else's.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points the service and any jobs; do
  it in a quiet period. Clearing it moves Stirling-PDF back to the shared account.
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

> **Objective:** pin the Stirling-PDF release, trace a version change through to a mirrored image
> and a new revision, and change the two Stirling-PDF settings the module exposes.

**You will:** pin `application_version` and watch the image copy and revision roll out · switch
the default UI language · turn Stirling-PDF's built-in login on and understand what it does not
persist · confirm which name must never change.
**Time:** 15–20 min · **Cost:** none · **Prerequisites / external setup:** a Stirling-PDF release
tag from the `stirlingtools/stirling-pdf` repository on Docker Hub.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"stirlingpdf"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and Secret Manager secrets. Must be lowercase and contain no spaces. (e.g., 'stirlingpdf') |
| `application_version` | `"latest"` | Yes | Stirling-PDF image tag applied to the container and used for deployment tracking. (e.g., 'latest', '0.30.0') |
| `enable_login` | `false` | Yes | Enables Stirling-PDF's built-in authentication (SECURITY_ENABLELOGIN). Defaults to false for an open instance; enable and place behind IAP/Cloud Armor for a private deployment. |
| `default_locale` | `"en-US"` | Yes | Default UI locale for Stirling-PDF (SYSTEM_DEFAULTLOCALE). (e.g., 'en-US', 'de-DE') |

`application_name` names the service, image and every app-scoped resource. `application_version`
is the image tag the foundation copies from Docker Hub and also becomes `APP_VERSION` in the
container. `enable_login` becomes `SECURITY_ENABLELOGIN` and `default_locale` becomes
`SYSTEM_DEFAULTLOCALE` (`stirlingpdf.tf`); both are plain environment variables that Stirling-PDF
reads at start-up. There are no display-name or description fields on this form: the hidden
`display_name`, `description`, `application_display_name` and `application_description`
variables are not passed to the foundation, so the service carries no description.

#### Step 1 — Configure

```hcl
application_version = "<a-release-tag>"   # e.g. a tag listed for stirlingtools/stirling-pdf; replaces "latest"
default_locale      = "de-DE"             # the module's own example
enable_login        = true                # Stirling-PDF's built-in sign-in
```

#### Step 2 — Apply

**Update** with advanced mode. The version change copies the new tag into Artifact Registry and
creates a new revision; the two environment variables are part of the same revision. Nothing is
destroyed. About 3–6 minutes.

#### Step 3 — Verify

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"      # expect …/stirlingpdf:<a-release-tag> (or its digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" \
  | grep -A1 -E "APP_VERSION|SECURITY_ENABLELOGIN|SYSTEM_DEFAULTLOCALE"
# expect <a-release-tag>, "true", de-DE

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
```

Open `$SERVICE_URL` in a private browser window: instead of the tool list you should now get
Stirling-PDF's sign-in page, in German. The module sets no initial username or password — the first
sign-in uses Stirling-PDF's own initial account, which its documentation describes (and which it
asks you to change). *The image copy and revision roll-out on a version change were verified on
Homepage_CloudRun (2026-11-18 representative run); `enable_login = true` and `default_locale` have
not been run on Stirling-PDF — what the sign-in page shows is Stirling-PDF's behaviour, not
something this guide has observed.*

#### Explore further

- Set `application_version = "latest"` again and re-apply: the tag `latest` is reused, so you
  cannot tell from the tag what is running. Read the image **digest** from the revision instead
  (`gcloud run revisions describe <rev> --region="$REGION" --format="value(status.imageDigest)"`).
- Re-apply with the *same* version: no new copy or revision is made.

#### Watch out for

- **The built-in login does not survive the container.** The module gives Stirling-PDF no
  persistent storage (no bucket, no NFS, no database), and the service scales to zero, so
  anything Stirling-PDF writes inside the container — including, per its documentation, the
  user accounts and settings behind its login — is gone when the instance is replaced. Expect
  password changes and added users to disappear after an idle period or an **Update**. *Not
  measured on this module.* For a private deployment that does not depend on in-container state,
  use IAP (Lab 5).
- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the
  form does not warn. Both are embedded in every resource name; a change creates a brand-new
  service beside the old one.
- `latest` can move to a new major release on any image copy; pin a tag you have tested.

#### Revert

```hcl
application_version = "latest"   # or keep your pinned tag
default_locale      = "en-US"
enable_login        = false
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Stirling-PDF for heavy conversions and large files, understand why its cold
> starts cannot be removed on this module, and roll out safely with traffic splitting.

**You will:** raise CPU/memory and the request timeout · raise the instance ceiling · tag and
split traffic between revisions · see which runtime fields are live and which are fixed.
**Time:** 25–35 min · **Cost:** small — larger instances bill only while they serve requests
(request-based CPU), because the module keeps no warm instance · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only without deploying the StirlingPDF container. |
| `container_image_source` | `"prebuilt"` | **No** | Determines how the container image is sourced. Use 'prebuilt' to deploy the official StirlingPDF image directly, or 'custom' to build a modified image from source. (e.g., 'prebuilt' or 'custom') |
| `container_image` | `""` | Yes | Full URI of the container image to deploy. Leave blank to use the default StirlingPDF image. Override when deploying a custom or mirrored image. (e.g., 'us-docker.pkg.dev/my-project/my-repo/stirlingpdf:latest') |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. Cloud Run Gen2 with always-on CPU requires at least 1 CPU; increase for higher traffic. (e.g., '1000m', '2000m') |
| `memory_limit` | `"2Gi"` | Yes | Memory limit allocated to each container instance. Stirling-PDF runs a JVM plus LibreOffice for conversions and needs a 2Gi floor; raise for heavy OCR/conversion workloads. (e.g., '2Gi', '4Gi') |
| `cpu_always_allocated` | `false` | Yes | When true, CPU is allocated at all times (cpu_idle=false, instance-based billing). Defaulted to false (request-based billing): StirlingPDF is a stateless search proxy with no in-process background work, so CPU is only needed while serving a request. |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for faster startup and improved networking. |
| `timeout_seconds` | `60` | Yes | Maximum duration in seconds that Cloud Run allows for a single request to complete before returning a 504 timeout. Valid range: 0–3600. (e.g., 60) |
| `max_instance_count` | `3` | Yes | Maximum number of Cloud Run instances to scale to. Acts as a cost ceiling and limits concurrent search capacity. (e.g., 3, 10) |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Cloud Run service resource. |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for HTTP/1.1 or 'h2c' for HTTP/2 cleartext. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path for the Cloud SQL Auth Proxy Unix socket. Not used by StirlingPDF. |

`min_instance_count` is not in this group: the wrapper fixes it at `0` (`stirlingpdf.tf`), and the
hidden variable of that name is never read. `container_image` is live — a non-empty value replaces
`stirlingtools/stirling-pdf` (the foundation still appends `application_version` as the tag if
you give none). Keep `container_image_source = "prebuilt"`: there is no Dockerfile in the shared
Stirling-PDF configuration, so `custom` has nothing to build and the foundation's check fails the
plan. `cloudsql_volume_mount_path` is forwarded but unused, since there is no database.

#### Step 1 — Configure

```hcl
cpu_limit          = "2000m"   # 2 vCPU: OCR and conversions are CPU-bound
memory_limit       = "4Gi"     # above the 2 GiB floor for the JVM + LibreOffice
timeout_seconds    = 600       # long OCR / conversions of large files instead of a 504 at 60 s
max_instance_count = 5         # more concurrent users; each instance is independent
service_labels      = { tier = "docs" }
service_annotations = { "lab/owner" = "<your-email>" }
```

Leave `cpu_always_allocated = false`. Stirling-PDF does its work inside a request and has no
background loop (the module's own description of this field calls it a "search proxy" — that
wording is copied from another module, but the conclusion holds).

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Expected: `cpu: 2000m` (or `'2'`), `memory: 4Gi`, `maxScale: '5'`, `timeoutSeconds: 600`, your
label and annotation, and **no `minScale` above 0** — whatever you do, the floor stays at zero. A
large conversion that used to fail with a 504 after 60 seconds should now complete (try OCR on a
long scanned PDF). *Resource, timeout and scaling changes verified on `Odoo_CloudRun`, Group 4; not re-run on Stirling-PDF. The
fixed floor is read from the code — code only.*

Time the first request after an idle period to see the cold start the module cannot remove:

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/info/status"
```

The cold-start time of Stirling-PDF on Cloud Run has not been measured.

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
  REVISION entry without `revision`, fail the plan. This is a safe way to try a new
  `application_version` (Lab 3): a release that breaks a tool only affects 10 % of requests.
- **Scale-out is safe here.** Stirling-PDF keeps nothing between requests (no sessions on disk
  that matter with login off, no cache), so any instance can serve any request.

#### Watch out for

- `memory_limit` below 2 GiB: LibreOffice-based conversions can be killed mid-request. The
  2026-09-10 round proved the conversion works at 2 GiB, not below.
- `container_port` (Group 0) is not read: the port is fixed at 8080 by the shared configuration.
- `timeout_seconds` is a per-request limit; a multi-hundred-page OCR job can still exceed it.
- Raising `max_instance_count` raises the cost ceiling an anonymous visitor can drive while the
  service is open (Lab 5).

#### Revert

```hcl
cpu_limit           = "1000m"
memory_limit        = "2Gi"
timeout_seconds     = 60
max_instance_count  = 3
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Reverting creates one more revision.

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Stirling-PDF's `run.app` URL and require a
> Google sign-in before anyone can upload a document.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · apply IAP
and see the plan-time guardrails.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the
Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

Of all the labs, this one matters most for Stirling-PDF: with `enable_login = false` and
`ingress_settings = "all"`, the default deployment is a public, unauthenticated document
processor.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Controls which traffic sources can reach the Cloud Run service. Use 'all' for public internet, 'internal' for VPC-only, or 'internal-and-cloud-load-balancing' when fronted by a load balancer. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Controls which outbound traffic is routed through the VPC network. Use 'ALL_TRAFFIC' or 'PRIVATE_RANGES_ONLY'. |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy to require Google identity authentication before accessing StirlingPDF. Recommended for internal or organisation-only deployments. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access through IAP. Only applies when enable_iap is true. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. Only applies when enable_iap is true. (e.g., ['group:engineering@example.com']) |

#### Step 1 — Configure

Start with ingress (no external setup):

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Step 2 — Apply

In-place update, about 2 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/api/v1/info/status" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/api/v1/info/status` returns 200.
*Verified on `Odoo_CloudRun`, Group 5;
not re-run on Stirling-PDF.*

#### Explore further

- **IAP** (needs the consent screen) — the recommended way to make this instance private:

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/info/status"`
  now returns **403**, while a browser signed in as an authorised user reaches the Stirling-PDF
  tool list. `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"`
  shows the IAP service agent as invoker and no `allUsers`. Scripts that called the API with
  plain `curl` (Task 2) now need an identity token. *The IAP guardrails and 403 were verified on
  `Odoo_CloudRun` (Group 5); not re-run on Stirling-PDF.*
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Stirling-PDF reachable
  by nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` routes all of Stirling-PDF's outbound traffic through the
  VPC. With its default configuration Stirling-PDF has no outbound dependency that this lab knows
  of, so the service should keep answering 200; read the logs if a tool that fetches a URL
  (for example HTML-to-PDF from a web address) stops working.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; Stirling-PDF's own error
  page = wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP gates **who** reaches the service; it does not limit how much work they can submit.
  `max_instance_count` (Lab 4) is the cost ceiling.

#### Revert

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

Disabling IAP restores the public invoker binding — and the open instance.

---

### Lab 6 — Environment Variables & Secrets (Group 6)

> **Objective:** deliver configuration and credentials to the container the right way, and see the module protect a credential you put in the wrong place.

**You will:** add a plain Stirling-PDF setting · reference an existing Secret Manager secret · watch a credential-named plain variable get converted into a secret · add a custom service annotation and service labels · see why the rotation fields do nothing here.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** create one secret (Step 1).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Additional plain-text environment variables injected into the Cloud Run revision at runtime. Login (SECURITY_ENABLELOGIN) and locale (SYSTEM_DEFAULTLOCALE) are set via enable_login / default_locale; use this for any extra Stirling-PDF overrides. (e.g., &#123; SYSTEM_MAXFILESIZE = "100" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. (e.g., &#123; EXTRA_SECRET = "my-stirlingpdf-secret" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created before proceeding. Allows Secret Manager global replication to complete. Valid range: 0–300. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. (e.g., '2592000s' for 30 days) |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated password rotation job. Not applicable to StirlingPDF — leave false. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a secret rotation event before restarting the service. (e.g., 90) |

`enable_auto_password_rotation` and `rotation_propagation_delay_sec` rotate the **database**
password; Stirling-PDF has none. The foundation creates the rotation job only when it finds the
app's Cloud SQL instance, and with `database_type = "NONE"` it finds none, so turning rotation on
creates nothing. Normally the foundation would refuse `enable_auto_password_rotation = true` at
plan time when there is no database, but this wrapper does not pass `database_type` to the
foundation, so the check sees the foundation's own default (`POSTGRES`) and lets it through: the
apply succeeds and nothing changes (Lab 12). *Code only.*

#### Step 1 — Configure

Create the secret the service will reference (a user-managed replica in your region, which satisfies location-restricting org policies):

```bash
printf 'lab-demo-value' | gcloud secrets create lab-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Then set:

```hcl
environment_variables = {
  SYSTEM_MAXFILESIZE = "100"               # the module's own example of a Stirling-PDF override
  LAB_PASSWORD       = "not-a-real-secret" # credential-named: will be moved into Secret Manager
}
secret_environment_variables = { API_KEY = "lab-api-key" }               # existing secret by NAME
service_annotations          = { "lab.example.com/owner" = "platform-team" }  # NOT run.googleapis.com/*
service_labels               = { tier = "frontend" }
secret_propagation_delay     = 45
```

Do not set `SECURITY_ENABLELOGIN` or `SYSTEM_DEFAULTLOCALE` here — they come from `enable_login`
and `default_locale` (Lab 3).

#### Step 2 — Apply

**Update**. Creates one new secret for `LAB_PASSWORD`, IAM grants on both secrets, and a new revision (~3 min).

#### Step 3 — Verify

```bash
# Plain vs secret-backed variables on the live revision
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A4 -E "SYSTEM_MAXFILESIZE|LAB_PASSWORD|API_KEY"
# expect SYSTEM_MAXFILESIZE with a plain value; LAB_PASSWORD and API_KEY with valueFrom.secretKeyRef

# The secret the module created for LAB_PASSWORD
gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())"

# The service account was granted access to your secret
gcloud secrets get-iam-policy lab-api-key --project="$PROJECT" --format="table(bindings.role,bindings.members)"

# Annotation and labels
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(metadata.annotations,metadata.labels)" | grep -E "lab.example.com|tier"
```

`LAB_PASSWORD`'s value no longer appears anywhere in the service description — only a secret reference does — yet the container still sees `LAB_PASSWORD=not-a-real-secret`. Stirling-PDF ignores `LAB_PASSWORD` and `API_KEY`; they only demonstrate delivery. Whether this Stirling-PDF release honours `SYSTEM_MAXFILESIZE` is Stirling-PDF's behaviour and has not been checked. *Verified on `App_CloudRun`, Group 5; not re-run on Stirling-PDF.*

#### Explore further

- Reference a secret that does not exist (`{ MISSING = "no-such-secret" }`) and read the failure — referenced secrets must exist before deployment.
- Change `secret_rotation_period` to `"604800s"` (7 days) and check `gcloud secrets describe "${SERVICE}-env-lab-password" --project="$PROJECT" --format="yaml(rotation,topics)"` (use the name the list command printed). Try `"604800"` without the `s` to see the plan-time format check.
- Name a variable `SMTP_PASSWORD_SECRET_NAME`: names like `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` and `*_PUBLIC_KEY` are deliberately left as plain text.

#### Watch out for

- A `run.googleapis.com/…` key in `service_annotations` fails the apply — those are system annotations.
- Secret values are read at **instance start**; adding a new secret version does not reach running instances until a new instance starts (on this scale-to-zero service, usually the next cold start).
- `secret_rotation_period` only schedules a notification. With no database, nothing is rotated.

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** see why the foundation's database backup has nothing to back up on this module,
> and that an import request is silently ignored rather than refused.

**You will:** confirm that no export job or schedule exists · see that `backup_retention_days` has
nothing to act on · request an import and see that nothing happens. **Time:** 10 min · **Cost:**
none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated backup jobs. StirlingPDF is stateless; this schedule applies only if backups are configured separately. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. |
| `enable_backup_import` | `false` | **No** | Triggers a one-time import job during deployment. Not typically used for StirlingPDF. |
| `backup_source` | `"gcs"` | **No** | Source system for backup import. Use 'gcs' or 'gdrive'. |
| `backup_format` | `"sql"` | Yes | Format of the backup file to import. (e.g., 'sql', 'tar', 'gz') |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

**What applies here.** The foundation's export job, its schedule and the import all work on a Cloud
SQL database. With `database_type = "NONE"` the foundation finds no instance, so it creates no
`db-export` job and no scheduler, and `backup_schedule` changes nothing — even though the form shows
a nightly `0 2 * * *` default. The backups bucket `gcs-$SERVICE-backups` is still created, and
`backup_retention_days` has nothing to act on: it is not a bucket lifecycle rule but the age after
which a backup job removes its own archives, and this site has no backup job. No sample `backup.sql`
is uploaded: the shared Stirling-PDF configuration ships none. Stirling-PDF has no data to protect —
the documents it processes are returned to the caller and not kept.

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

Now submit `enable_backup_import = true` (with `backup_file = "backup.sql"`). On modules that pass
`database_type = "NONE"` to the foundation and have neither a folder on the shared disk nor a
bucket of their own, the plan refuses this with *"enable_backup_import = true needs something to
restore into: this site has no database (database_type = "NONE"), no folder on the shared disk
(enable_nfs) and no bucket of its own."* **On Stirling-PDF it
does not**: this wrapper does not forward `database_type`, so the check reads the foundation's
default (`POSTGRES`) and passes. The import jobs are gated on a discovered database, or on a
shared-disk folder or bucket to restore into, and this site has none, so the apply
succeeds and creates nothing. *Code only — the "no database" configuration is proven on `App_CloudRun`, but the silent
pass-through is specific to this wrapper and has not been run.*

#### Watch out for

- A nightly `backup_schedule` on the form is not a backup. Nothing here is backed up, and nothing
  needs to be.

#### Revert

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 8 — CI/CD & GitHub Integration (Group 8)

> **Objective:** switch Binary Authorization on for the service, see what it does and does not do, and understand (or run) the GitHub-driven build and Cloud Deploy promotion pipeline.

**You will:** enable Binary Authorization and read the setting back from the service · see a plan-time guard on the Cloud Deploy toggles · *(external)* connect a GitHub repository and build on push · *(external)* promote a release through dev → staging → prod.
**Time:** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Cost:** none (Cloud Deploy stages add services) · **Prerequisites / external setup:** **[External setup required]** for CI/CD only — a GitHub repository you control and either a Personal Access Token (scopes `repo`, `admin:repo_hook`) or a Cloud Build GitHub App installation ID. Binary Authorization needs nothing external.

Stirling-PDF is deployed from a prebuilt upstream image, so there is no source in this module for
a pipeline to build. CI/CD is useful here only if you maintain your own Stirling-PDF image in a
GitHub repository; for the stock image, a version change through **Update** (Lab 3) is the whole
release process.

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

The Binary Authorization evaluation mode is not on this form: the hidden
`binauthz_evaluation_mode` variable is not passed to the foundation, so the foundation's own
default applies.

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

**Update**. `enable_binary_authorization` is not update-safe: the service is updated with a Binary Authorization policy reference (~5 min). CI/CD adds the connection, repository link and trigger (~3 min).

#### Step 3 — Verify

```bash
# Binary Authorization is set on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i "binary-authorization"
# expect run.googleapis.com/binary-authorization: default

# The project policy and its evaluation mode
gcloud container binauthz policy export --project="$PROJECT"
gcloud container binauthz attestors list --project="$PROJECT"
```

The mirrored image must be referenced with a registry domain for Binary Authorization to accept
it; the foundation qualifies Docker Hub images after resolving their digest. *Verified on
`App_CloudRun`, Group 8; the Binary
Authorization digest path for a prebuilt image is **not tested**. Not re-run on Stirling-PDF.*

If you configured CI/CD:

```bash
gcloud builds triggers list --project="$PROJECT" --region="$REGION" --format="table(name,disabled)"
# push a commit to the matching branch, then:
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=5 --format="table(id,status,createTime)"
```

Expect a trigger whose name contains your tenant and application name, and a new build (and revision) for each push to the branch.

#### Explore further

- **Guard rail.** Submit `enable_cloud_deploy = true` without `enable_cicd_trigger`: the plan fails with an explicit message.
- **Cloud Deploy** *(external)*: with the trigger working, set `enable_cloud_deploy = true`. Inspect `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` and the stage services `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. Promotion into `prod` waits for approval (`require_approval = true`).

#### Watch out for

- A stricter policy (`REQUIRE_ATTESTATION`) is set in `Services_GCP`, not here. It counts for the whole project and refuses every image that has not been signed by each attestor in the policy, rollbacks included.
- Cloud Deploy is a **second code path**: each stage has its own service and jobs (there is no database here). A Cloud Deploy prebuilt deployment mirrors its image like the direct path.
- The GitHub token is needed only for the first connection; it is then kept in Secret Manager.

#### Revert

Set `enable_binary_authorization = false` (and `enable_cicd_trigger = false`, `enable_cloud_deploy = false` if you set them). The service drops its policy reference; the trigger and pipeline are removed. The attestor and the signing key belong to the whole project and are not removed.

---

### Lab 9 — Custom Initialisation & SQL (Group 9)

> **Objective:** see that custom SQL scripts need a database, and that on this module the request
> is silently skipped rather than refused.

**You will:** submit the feature and read the plan · learn what the NFS server fields in this
group select.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket. Not applicable to StirlingPDF (no database). |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing SQL scripts. Not applicable to StirlingPDF. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket for SQL scripts. Not applicable to StirlingPDF. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as root user. Not applicable to StirlingPDF. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM created when no existing NFS server is found. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

Custom SQL scripts run against the app's Cloud SQL database. Stirling-PDF has none.

`nfs_instance_name` and `nfs_instance_base_name` are in this group on the form but belong to the
NFS share of Lab 11: the first targets an existing NFS VM instead of auto-discovering the
Services_GCP one, the second names an inline VM in a project without Services_GCP. Both are read
only when `enable_nfs = true`; with the default `false` they change nothing.

#### Step 1 — Configure

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "gcs-<service>-backups"   # any existing bucket
custom_sql_scripts_path   = "sql"
```

#### Step 2 — Apply

**Update**. On a module that forwards `database_type`, the plan fails with *"enable_custom_sql_scripts
= true requires database_type to be set to a valid database engine (not "NONE")."* This wrapper does
not forward it, so the check passes; the `custom-sql` job is created only when a database is
discovered, so the apply succeeds and nothing runs. `custom_sql_scripts_use_root` is read only by
that job.

#### Step 3 — Verify

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-custom-sql"   # none
```

*Code only — not run on any module. The guard and its bypass are read from `App_CloudRun/validation.tf`
and `StirlingPDF_CloudRun/main.tf`.*

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor & CDN (Group 10)

> **Objective:** put a Global HTTPS Load Balancer with a Cloud Armor WAF and CDN in front of Stirling-PDF, and prove the WAF blocks attacks.

**You will:** see the CDN-without-Armor guard fire · provision the LB, policy and a zero-config nip.io certificate · confirm the policy is attached and CDN is on · watch an XSS probe turn into a 403 · see the direct `run.app` URL closed.
**Time:** 30–40 min (certificate issuance takes 10–30 min) · **Cost:** **yes** — forwarding rules, a global IP and the Cloud Armor policy bill while they exist · **Prerequisites / external setup:** none; a custom domain is optional and needs DNS control.

For an open Stirling-PDF instance the WAF's rate-based ban is the part that matters: it throttles a
single client that floods the service with conversion requests. The module's descriptions of
`enable_redis` mention rate limiting; that is copied from another module — Stirling-PDF does no
rate limiting of its own here (Lab 21).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor WAF security policy fronted by a Global HTTPS Load Balancer. Recommended to protect StirlingPDF from abuse or DDoS. |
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
# application_domains = ["pdf.<your-domain>"]   # optional: then add a DNS A record to the LB IP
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
curl -s -o /dev/null -w "via LB: %{http_code}\n" "https://$LB_HOST/api/v1/info/status"    # expect 200
curl -s -o /dev/null -w "direct run.app: %{http_code}\n" "$SERVICE_URL/api/v1/info/status"   # expect 404 (ingress)
```

Then test the WAF. Allow **5–10 minutes after the apply** for rules to take effect:

```bash
curl -s -o /dev/null -w "XSS:  %{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E"   # expect 403
curl -s -o /dev/null -w "SQLi: %{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27%3D%271"          # expect 403
curl -s -o /dev/null -w "OK:   %{http_code}\n" "https://$LB_HOST/"                                        # expect 200
```

A real PDF operation through the LB (repeat Task 2 step 2 against `https://$LB_HOST`) proves the
whole chain — LB → Cloud Armor → serverless NEG → Cloud Run. Backend health checks are not
supported for serverless NEGs, so the HTTP response is the only signal. *Verified on
`Odoo_CloudRun`, Group 10 — XSS/SQLi 403;
not re-run on Stirling-PDF.*

#### Explore further

- `curl -sI "http://$LB_HOST/"` returns a redirect to `https://$LB_HOST/` — host-preserving. Calling by bare IP gives a certificate mismatch; always use the nip.io host.
- Upload a large PDF through the LB: the WAF's preconfigured rules inspect request bodies, and a
  binary upload can occasionally trip one. Whether any Stirling-PDF operation is blocked has not
  been tested — if a tool returns 403 only through the LB, read the policy's logs.
- CDN only caches responses that say they are cacheable; Stirling-PDF's processed documents are
  POST responses and are not cached.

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

> **Objective:** add a bucket and a GCS Fuse mount to a service that has no storage of its own,
> and understand why Stirling-PDF needs none.

**You will:** turn on bucket creation and add a bucket · mount it into the revision · read the
mount back · see what NFS would add.
**Time:** 20–25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised in the group test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `false` | **No** | Controls whether the module provisions GCS buckets. StirlingPDF is stateless and typically requires no persistent storage. |
| `storage_buckets` | `[]` | **No** | List of GCS buckets to provision. Only used when create_cloud_storage is true. |
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the container. StirlingPDF is stateless and does not require NFS. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes using GCS Fuse. Requires gen2 execution environment. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and grants the GCS service account the encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and enables CMEK encryption of container images. |

**Why the defaults are empty.** Stirling-PDF processes each uploaded document inside the request
and returns the result; nothing it needs survives the request. The shared configuration therefore
asks for no bucket, no GCS Fuse volume and no NFS share, and the 2026-09-10 round confirmed nothing
important is written to an ephemeral path. A bucket is useful only if *you* want somewhere to keep
inputs or outputs next to the service — for example for a job of your own (Lab 13).

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "files", storage_class = "STANDARD", versioning_enabled = true },
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "files"
  { name = "files", bucket_name = "", mount_path = "/mnt/files", readonly = false },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-files` and rolls a new revision with the GCS Fuse volume. About 3–5 minutes.
`create_cloud_storage` is not update-safe, so the form warns; nothing existing is replaced.

#### Step 3 — Verify

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-files at /mnt/files
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/info/status"   # still 200
```

Stirling-PDF does not read or write `/mnt/files` on its own; the mount is there for your own use.
*Bucket creation and GCS Fuse mounts on Cloud Run verified on `Odoo_CloudRun`, Group 11; not re-run on Stirling-PDF.*

#### Explore further

- `enable_nfs = true` mounts the Services_GCP NFS share at `nfs_mount_path` (`/mnt/nfs`). It
  gives Stirling-PDF nothing it uses, and it is what makes the default Redis host available
  (Lab 21) — leave it off unless you need a shared filesystem for your own jobs.
- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-files" --format="value(default_kms_key)"`.

#### Watch out for

- Removing an entry from `storage_buckets` deletes that bucket and its contents (`force_destroy`
  defaults to true).
- Do not mount a bucket over a path Stirling-PDF uses for its own files: a mount hides whatever
  the image keeps at that path.

#### Revert

```hcl
gcs_volumes          = []
storage_buckets      = []
create_cloud_storage = false
```

This deletes `gcs-$SERVICE-files` and removes the mount from the next revision.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** understand Stirling-PDF's "no database" configuration, and which database fields
> do nothing here.

**You will:** confirm there is no Cloud SQL database, proxy or password secret · see which fields
in this group (and its hidden neighbours) are inert on Stirling-PDF.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not used by StirlingPDF. Valid range: 16–64. WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |

**What applies here.** The shared Stirling-PDF configuration fixes `database_type = "NONE"` and
`enable_cloudsql_volume = false`, and that is what the foundation uses. With it, the foundation
creates no database, no user, no password secret and no database jobs, so
`database_password_length` changes nothing. The hidden `database_type` and
`enable_cloudsql_volume` variables (Group 0) are **not** passed to the foundation at all — the
plan-time guards that would normally refuse rotation, custom SQL or an import without a database
therefore do not fire on this module (Labs 6, 7, 9); those features are silently skipped instead.
The foundation still writes `DB_NAME`, `DB_USER`, `DB_PORT`, `DB_HOST` and `DB_IP` into the
environment (placeholders here), and the `db_*_env_var_name` aliases (Group 0) would copy them
under other names; Stirling-PDF reads none of them.

#### Step 1 — Configure

Nothing to change. Read the deployed state instead.

#### Step 2 — Apply

None.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -c -E "cloudsql|DB_PASSWORD"                   # 0
gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-$SERVICE$" --format="value(name)"   # none
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"                 # none
```

*`database_type = "NONE"` with `enable_cloudsql_volume = false` is proven on `App_CloudRun`; the absence of a
database, bucket and volume on Stirling-PDF was confirmed in the 2026-09-10 round.*

#### Watch out for

- **There is no database to add.** Neither `database_type` nor `enable_cloudsql_volume` reaches
  the foundation from this wrapper, so changing them on a deployment does nothing.

#### Revert

Nothing to revert.

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring jobs around Stirling-PDF.

**You will:** add an initialization job that runs on apply · add a scheduled job that calls
Stirling-PDF's status endpoint · run the scheduled job on demand.
**Time:** 20–25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during deployment. StirlingPDF is stateless and requires no initialisation jobs. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs. (e.g., for periodic cache warming) |

Stirling-PDF has no default jobs — there is no database to create and no files to prepare — so
only the jobs you list run.

#### Step 1 — Configure

```hcl
initialization_jobs = [{
  name = "lab-marker", description = "Prove an init job runs on apply"
  image = "alpine:3.19", execute_on_apply = true
  command = ["/bin/sh", "-c"]
  args = ["date -u && echo 'lab init job ran'"]
  cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
}]
cron_jobs = [{
  name = "status-ping", schedule = "17 3 * * *", image = "curlimages/curl:8.8.0"
  command = ["/bin/sh", "-c"]
  args = ["curl -fsS -o /dev/null \"$CLOUDRUN_SERVICE_URL/api/v1/info/status\" && echo 'status ok'"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

The scheduled job reads `CLOUDRUN_SERVICE_URL`, the service's predicted URL, which the foundation
injects into the service and into every cron job alongside the other platform variables.

#### Step 2 — Apply

Creates `$SERVICE-lab-marker`, `$SERVICE-status-ping` and the scheduler trigger, and runs the init
job. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run jobs executions list --job="$SERVICE-lab-marker" --project="$PROJECT" --region="$REGION" \
  --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-status-ping-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-status-ping-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-status-ping\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # status ok
```

Expected: the init job succeeded, the scheduler is `ENABLED` with your cron, and the manual run
logs `status ok`. *Init and cron jobs verified on `Odoo_CloudRun`, Group 13; not re-run on Stirling-PDF.*

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- Each run of the ping job wakes a scale-to-zero instance; it is a test, not a keep-warm
  mechanism.

#### Watch out for

- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.
- If you closed public ingress (Lab 5) or enabled IAP, the ping job's request is refused: a job
  calling the `run.app` URL needs `ALL_TRAFFIC` egress for internal ingress, or an identity token
  for IAP.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

Your jobs and the trigger are deleted.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** tune Stirling-PDF's probes to its start-up time, add your own metric alert, and
> understand why this module never gets an uptime check.

**You will:** inspect and adjust the live probes · add a request-volume alert · request an uptime
check and confirm none is created.
**Time:** 20 min · **Cost:** small (the alert policy) · **Prerequisites:** `support_users`
(Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration. StirlingPDF starts quickly; a short initial delay is sufficient. Example: &#123; enabled = true, type = "HTTP", path = "/api/v1/info/status", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration. Periodically checks whether the running StirlingPDF container is healthy. Example: &#123; enabled = true, type = "HTTP", path = "/api/v1/info/status", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Cloud Monitoring uptime check that periodically probes the StirlingPDF service. Example: &#123; enabled = true, path = "/api/v1/info/status", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

`startup_probe` and `liveness_probe` are live: the shared configuration passes them to the
foundation as the revision's startup and liveness probes, both `HTTP` on `/api/v1/info/status`.
The startup probe allows roughly 70 seconds (`10 + 6 × 10`) for the JVM to come up. The
`readiness_probe` in the shared configuration has no effect on Cloud Run. The hidden
`health_check_config` and `startup_probe_config` variables are not read.

**No uptime check, whatever you set.** The foundation creates an uptime check only for a service
that keeps at least one instance warm, because a check against a scale-to-zero service either
reports it down while it sleeps or keeps it warm and silently bills it as always-on. This
wrapper fixes `min_instance_count = 0` (Lab 4), so `uptime_check_config` can never take effect
here.

#### Step 1 — Configure

```hcl
uptime_check_config = { enabled = true, path = "/api/v1/info/status", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "stirlingpdf-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
startup_probe = {
  enabled = true, type = "HTTP", path = "/api/v1/info/status"
  initial_delay_seconds = 20, timeout_seconds = 5, period_seconds = 10, failure_threshold = 9
}
```

The longer start-up window (20 + 9 × 10 = 110 s) is useful if you raised `memory_limit` and the
JVM takes longer to start, or on a heavily loaded region.

#### Step 2 — Apply

Creates your alert policy (and the CPU/memory policies, now that monitoring is configured) and rolls
a new revision for the probe change. **No uptime check is created.** About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path)" | grep "$SERVICE"                  # nothing
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: the startup probe shows `initialDelaySeconds: 20` and `failureThreshold: 9` on
`/api/v1/info/status`; no uptime check for `$SERVICE`; a policy `$SERVICE-stirlingpdf-request-volume`.
*Probe changes and alert policies verified on `Odoo_CloudRun`, Group 14; the uptime-check gate is read
from `App_CloudRun/monitoring.tf` and the fixed floor from `stirlingpdf.tf` — code only. Not re-run
on Stirling-PDF.*

#### Explore further

- To watch availability without an uptime check, alert on what failure looks like: a policy on
  `run.googleapis.com/request_count` filtered to 5xx responses, or a log-based alert on startup
  probe failures.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert — large
  conversions make latency spiky by nature.

#### Watch out for

- Do not point any external monitor at `/healthz`: Cloud Run's front end answers that path itself,
  so the check would fail forever while the service is healthy.
- `/api/v1/info/status` is unauthenticated with login off. If you turn `enable_login` on (Lab 3)
  and a probe starts failing, check whether this release still serves the path without a session;
  this has not been tested.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/api/v1/info/status" }
alert_policies      = []
startup_probe = {
  enabled = true, type = "HTTP", path = "/api/v1/info/status"
  initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6
}
```

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** see exactly what the module tells the application about Redis, and how setting a password changes it.

**You will:** read the injected Redis variables · change the port · set `redis_auth` and observe what is added and what is removed.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

**Stirling-PDF does not use Redis.** Leave `enable_redis = false`. Turning it on only makes the
foundation inject `REDIS_*` variables that Stirling-PDF never reads. The module's description of
this field ("rate limiting and bot detection … recommended for public-facing deployments") was
copied from another module and describes nothing Stirling-PDF does; use Cloud Armor (Lab 10) or IAP
(Lab 5) to protect a public instance. This lab is therefore only a demonstration of what the
foundation injects. With `redis_host` empty, `enable_redis = true` also needs `enable_nfs = true`
or a discoverable NFS server, or the plan fails.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Enables Redis for StirlingPDF rate limiting and bot detection. Recommended for public-facing deployments to prevent abuse. When true, configure redis_host or the module defaults to 127.0.0.1. |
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

`REDIS_HOST` equals `NFS_SERVER_IP` when `redis_host` is empty — check both in the same output. *Verified on `App_CloudRun`, Group 11; not re-run on Stirling-PDF.*

#### Explore further

- Set `enable_redis = true`, `redis_host = ""` and `enable_nfs = false` in a project with no discoverable NFS server: the plan fails, because there is no host to fall back to.

#### Watch out for

- An app that reads only `REDIS_URL` loses its Redis configuration the moment you set `redis_auth`; such an app must build the URL itself from `REDIS_HOST`, `REDIS_PORT` and `REDIS_AUTH`.
- `redis_port` and `redis_auth` describe the server; they do not change it. Setting them wrong yields an app that cannot connect while the deploy succeeds.
- Set `enable_redis = false` for apps that do not use Redis — Stirling-PDF is one.

#### Revert

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

The `REDIS_*` variables and the auth secret are removed.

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

Compare with the deployment's outputs on the RAD deployment page: `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. When VPC-SC was skipped, `vpc_sc_enabled = false` and `vpc_sc_perimeter_name` is empty **even though you set `enable_vpc_sc = true`** — the module reports what happened, not what was requested. Trust the output and the perimeter list, not the input. *Verified on `App_CloudRun`, Group 18 — audit config read back and VPC-SC skipped without an organisation; not re-run on Stirling-PDF.*

If a dry-run perimeter exists, read its would-be denials:

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Explore further

- Read a secret (for example `lab-api-key` from Lab 6: `gcloud secrets versions access latest --secret=lab-api-key --project="$PROJECT"`) and find the DATA_READ entry for it in Logs Explorer — it only exists with audit logging on. Stirling-PDF itself has no secrets.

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

2. **Scale** by changing `cpu_limit`, `memory_limit`, `timeout_seconds` and `max_instance_count`
   and clicking **Update** on the deployment details page — the module owns the service spec, so a
   manual `gcloud` edit would be reverted on the next apply. The floor stays at zero instances
   (Lab 4).

3. **Update the application version** by changing `application_version` via **Update**; the new
   tag is copied into Artifact Registry and a new revision rolls out — no migration step, because
   there is no schema. Pin a tested tag rather than `latest`, and use a traffic split for a
   cautious roll-out (Labs 3 and 4).

4. **Keep it gated.** Re-check after every change that the instance is not open to more people
   than you intend: `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"`
   shows `allUsers` only when it is public (Lab 5).

5. **Jobs and buckets you added:**

   ```bash
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # only yours (Lab 13)
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"  # backups (+ yours, Lab 11)
   ```

6. **Mind regional quotas.** A cold start needs Cloud Run CPU quota; in a project where other
   services hold it 24/7, Stirling-PDF's first request after idle can fail with `Quota exceeded`.
   Never use `gcloud run services update --scaling=0` on any service, which pins it to zero
   instances permanently while still reporting `Ready`.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from the CLI or the Logs Explorer:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs (Lab 13)
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-<job>\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Logs Explorer filters:
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` and
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Monitoring** — open the Cloud Run dashboard for the service and review request
   count, request latency (P50/P95/P99), instance count (scaling behaviour), and CPU
   / memory utilisation. Watch memory during OCR and conversions: sustained use near the limit is
   the signal to raise `memory_limit`. The module creates CPU and memory alert policies when
   monitoring is configured (`support_users` or `alert_policies`). There is **no uptime check** on
   this module, because it always scales to zero (Lab 14).

3. **Audit trail** — with `enable_audit_logging = true` (Lab 22), data-access entries appear under
   **Logging → Logs Explorer** with `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with Stirling-PDF releases.

- **Revision unhealthy / service won't serve:** inspect the latest revision and its
  logs for startup errors. The startup probe calls `/api/v1/info/status` and allows about 70
  seconds for the JVM to start; a slower start (a larger image, a busy region) needs a longer
  `startup_probe` (Lab 14), not a different path. Traffic stays on the previous revision while
  the new one fails.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Slow first request:** expected — the service scales to zero and the module offers no way to
  keep an instance warm (Lab 4).
- **Container killed during a conversion:** raise `memory_limit` (2 GiB floor; heavy OCR or
  conversion may need 4 GiB or more).
- **504 on a large file:** the request exceeded `timeout_seconds` (default 60); raise it (Lab 4).
- **404 with no container logs:** read the page title — Stirling-PDF's own error page, Google's
  `Error 404 (Not Found)!!1` (missing `run.invoker` or a front-end-owned path like `/healthz`), or
  the ingress `404 Page not found` (Lab 5). Check `gcloud run services get-iam-policy "$SERVICE" …`
  for `allUsers` before suspecting the app.
- **403 from every request:** IAP is on (Lab 5) or the WAF blocked it (Lab 10) — the IAP page and
  a Cloud Armor 403 look different; read the body.
- **Signed-in users or settings vanished:** with `enable_login = true`, Stirling-PDF's own state
  lives inside the container, which is replaced on scale-to-zero and on every **Update** (Lab 3).
- **Image mirror failed:** review Cloud Build history; the copy pulls from Docker Hub, so a tag
  that does not exist upstream fails here. Check the tag you set in `application_version`.
- **An "enabled" database feature did nothing:** rotation, custom SQL and backup import have no
  database to act on, and on this module the plan does not refuse them (Labs 7, 9, 12).
- **WAF probes still return 200:** Cloud Armor rules take 5–10 minutes to take effect after the
  apply (Lab 10).
- **`Quota exceeded` / 503 with no logs on cold start:** regional Cloud Run CPU quota is exhausted
  by always-on services elsewhere in the project; scale those down and wait a few minutes.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Cloud Run service, the backups bucket, any buckets, jobs and secrets you added in the feature labs, and the mirrored image. Stirling-PDF keeps no data, so there is nothing to export first. Resources owned by **Services_GCP** (the VPC, shared registry) are managed separately and are not removed here.

Feature labs can leave things behind that the module does not own — remove them yourself:

| Left behind by | What | How to remove |
|---|---|---|
| Task 2 | Local `sample.pdf` / `rotated.pdf` | delete locally |
| Lab 5 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 6 | Secret `lab-api-key` you created | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 22 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### Stirling-PDF-specific notes for Tasks 3–6

- **Stateless by design.** Nothing Stirling-PDF needs survives a request, so replacing an instance,
  scaling out, or rolling back a revision loses nothing — except, with `enable_login = true`, the
  in-container user state (Lab 3).
- **Open by default.** The first thing to do on any deployment that will see real documents is to
  gate it (Lab 5).
- **Always cold after idle.** The module fixes the instance floor at zero; there is no warm
  instance and no uptime check.
- **Upgrades.** Pin `application_version`; `latest` can jump to a new major release on any image
  copy.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

**On Stirling-PDF, many of these are declared but never passed to the foundation, so they do
nothing:** `min_instance_count` (fixed at `0` by the wrapper), `container_port` (fixed at 8080 by
the shared configuration), `container_resources` (size comes from `cpu_limit`/`memory_limit`,
Lab 4), `database_type` and `enable_cloudsql_volume` (fixed by the shared configuration; see
Lab 12 for the consequence), `display_name`, `description`, `application_display_name`,
`application_description`, `binauthz_evaluation_mode`, `max_revisions_to_retain`,
`max_images_to_retain`, `delete_untagged_images`, `image_retention_days`, `additional_services`,
`additional_containers`, `container_build_config`, `health_check_config`,
`startup_probe_config`, `service_url_env_var_name`, `network_name`, `nfs_volume_name`,
`sql_instance_name`, `sql_instance_base_name`, `application_database_name`,
`application_database_user`, `enable_postgres_extensions`, `postgres_extensions`,
`enable_mysql_plugins`, `mysql_plugins`, `job_execution_wait_timeout`,
`module_writable_secret_ids`, `prereq_subnet_cidr_override` and `backup_uri`. The
`db_*_env_var_name` fields are forwarded but only copy the foundation's placeholder `DB_*` values.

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
| `display_name` | `"Stirling-PDF"` | Yes | Human-readable name for the application. Shown in the platform UI and monitoring dashboards. (e.g., 'Stirling-PDF') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. Populates the Cloud Run service description. (e.g., 'Stirling-PDF toolkit') |
| `container_port` | `8080` | Yes | TCP port that StirlingPDF listens on inside the container. Defaults to 8080. |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar. StirlingPDF does not use a database — leave false. |
| `max_revisions_to_retain` | `7` | Yes | Maximum number of Cloud Run revisions to keep after each deployment. Set to 0 to disable pruning. Not referenced — setting this variable has no effect on deployment in this application module. |
| `db_host_env_var_name` | `""` | Yes | Extra env var for the host — on Cloud Run this is the instance's **private IP**, not the socket path. |
| `db_user_env_var_name` | `""` | Yes | Extra env var for the user. |
| `db_name_env_var_name` | `""` | Yes | Extra env var for the database name. |
| `db_port_env_var_name` | `""` | Yes | Extra env var for the port. |
| `service_url_env_var_name` | `""` | Yes | Extra env var for the service URL (`CLOUDRUN_SERVICE_URL`). |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for Binary Authorization. Not referenced — setting this variable has no effect on deployment in this application module. |
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. StirlingPDF does not use a database — this must remain 'NONE'. |
| `max_images_to_retain` | `7` | Yes | Maximum number of container images to keep in Artifact Registry. Set to 0 to disable. |
| `delete_untagged_images` | `true` | Yes | Automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion from Artifact Registry. Set to 0 to disable.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `additional_containers` | `[]` | Yes | In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). Use for sidecars the app must reach over a non-HTTP/loopback protocol that Cloud Run service-to-service cannot carry, e.g. a MongoDB the app connects to at 127.0.0.1:27017. The main (ingress) container starts after every sidecar whose startup_tcp_port is set. mount_nfs mounts the shared Filestore volume (requires enable_nfs=true) at nfs_mount_path, e.g. for a database data dir. Example: [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | Separate Cloud Run services named `$SERVICE-<name>`. Their URL is injected into the main container as `<NAME>_URL` (or `output_env_var_name`). Default ingress is internal-only. |
| `application_database_name` | `"crappdb"` | Yes | **Inert.** The database is always named after `$SERVICE` (hyphens → underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inert.** The user is always named after `$SERVICE`. |
| `application_description` | see `variables.tf` | Yes | Description recorded on the Cloud Run service. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Human-readable name for the platform UI and dashboards. |
| `container_build_config` | see `variables.tf` | Yes | Dockerfile path/content, context, `build_args`, target repo, `base_image` for the custom build. |
| `container_resources` | see `variables.tf` | Yes | CPU/memory limits (optional `cpu_request`, `mem_request`). |
| `db_password_env_var_name` | `""` | Yes | Extra env var holding the password (same secret as `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Yes | Same as above for MySQL plugins. |
| `enable_postgres_extensions` | `false` | Yes | Validation only when deploying `App_CloudRun` directly — extensions are installed only when a wrapper module supplies them. |
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe, which periodically checks whether the running container is healthy. If the probe fails failure_threshold consecutive times, Cloud Run restarts the container. Ensure the health check endpoint responds quickly and does not perform heavy operations. Example: &#123; enabled = true, type = "HTTP", path = "/api/v1/info/status", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for an initialization or database setup job execution to finish before it aborts. Bounds the provisioners that run jobs via `gcloud run jobs execute --wait`, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own task timeout times (max_retries + 1), plus a margin. |
| `min_instance_count` | `0` | Yes | Instances kept warm. `0` = scale to zero. |
| `module_writable_secret_ids` | `{}` | Yes | Secret Manager secret IDs where the workload SA needs secretVersionAdder (write) access. Set by app modules whose post-install hooks write values back to SM. Leave empty when deploying standalone. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install in the application database after provisioning. Requires enable_mysql_plugins = true and a MySQL database_type. Common plugins: 'audit_log' (audit logging for compliance), 'validate_password' (password strength enforcement). Verify plugin availability for your specific MySQL version in Cloud SQL before enabling. Not referenced — the plugin list is derived from the application module configuration (local.selected_module.mysql_plugins) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `network_name` | `""` | Yes | VPC to attach to; empty = discover the `Services_GCP` network. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name used on the revision. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database after provisioning via a Cloud Run job. Requires enable_postgres_extensions = true and a PostgreSQL database_type. Common extensions: 'postgis' (geospatial), 'uuid-ossp' (UUID generation), 'pg_trgm' (trigram text search), 'pgcrypto' (cryptographic functions). Not referenced — the extension list is derived from the application module configuration (local.selected_module.postgres_extensions) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `prereq_subnet_cidr_override` | `""` | **No** | Primary subnet CIDR of the **inline** VPC (standalone mode only). Empty = a unique /24 derived per deployment. Ignored on a `Services_GCP` foundation, so this lab does not change it. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for an inline instance (standalone only). |
| `sql_instance_name` | `""` | **No** | Target a specific instance instead of discovery. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe, which determines when the container is ready to receive traffic after starting. Cloud Run will not route requests to the instance until the startup probe succeeds. Use a generous period_seconds and failure_threshold for slow-starting applications. Example: &#123; enabled = true, type = "HTTP", path = "/api/v1/info/status", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Stirling-PDF as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Pin `application_version`, trace the mirrored image and new revision it produces, and switch the UI locale and built-in login |
| Lab 4 — Runtime & Scaling | Size CPU/memory and the request timeout for large documents, see why cold starts cannot be removed here, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the open `run.app` URL and put Google sign-in in front of Stirling-PDF |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | See why the database backup has nothing to back up here, see that the retention setting has nothing to act on, and see that an import request is silently ignored |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | See that custom SQL scripts need a database and, on this module, are silently skipped rather than refused |
| Lab 10 — Cloud Armor & CDN | Front the service with a Global HTTPS Load Balancer, Cloud Armor WAF and CDN, and watch an XSS probe get blocked |
| Lab 11 — Cloud Storage & NFS | Add a bucket and a GCS Fuse mount for input/output files, and see why Stirling-PDF itself needs no storage |
| Lab 12 — Database Backend | Understand Stirling-PDF's "no database" configuration and which database fields do nothing here |
| Lab 13 — Jobs & Scheduled Tasks | Add your own initialization job and a scheduled job that calls Stirling-PDF's status endpoint |
| Lab 14 — Observability & Health | Tune Stirling-PDF's probes, add a custom alert policy, and see why no uptime check is created |
| Lab 21 — Redis Cache | See exactly which Redis variables the module injects, and why Stirling-PDF ignores them |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
