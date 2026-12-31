---
title: "Evolution API on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Evolution API on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# EvolutionAPI on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/EvolutionAPI_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 40–50 minutes, most of it waiting for the first
deploy; each feature lab 10–40 minutes; every lab end to end about 7–8 hours.

Evolution API is an open-source WhatsApp gateway: a Node.js server that exposes a REST API for
creating WhatsApp "instances" (each one a linked phone session), sending and receiving messages,
and forwarding events to webhooks. The **Evolution API on Cloud Run** module runs it as a Cloud Run
v2 service (gen2) on port **8080**, backed by Cloud SQL for **PostgreSQL 15** and a Redis cache. It
is a thin wrapper: the Evolution-API-specific pieces come from the shared Evolution API application
configuration —

- a thin image built with Cloud Build `FROM evoapicloud/evolution-api:<tag>` (the default
  `application_version = "v2.1.1"`; `latest` is also mapped to `v2.1.1`), whose entrypoint
  (`cloud-entrypoint.sh`) assembles `DATABASE_CONNECTION_URI` and `CACHE_REDIS_URI` from the
  platform's `DB_*` and `REDIS_*` variables, waits for the Cloud SQL socket, then runs the image's
  own Prisma migrations and starts the server;
- a generated global API key, stored in Secret Manager and injected as `AUTHENTICATION_API_KEY`
  (every admin and instance call needs it);
- a `db-init` job that creates the database role and database and hands the `public` schema to the
  app user, and a `storage` bucket.

Everything else — networking, secrets, jobs, backups, security and monitoring — comes from the
App_CloudRun foundation.

The defaults are **always on**: one instance kept warm (`min_instance_count = 1`), at most one
(`max_instance_count = 1`), and CPU allocated around the clock (`cpu_always_allocated = true`) at
2 vCPU / 4 GiB. That is deliberate — a WhatsApp session is a long-lived socket held in the
instance's memory — and it bills an instance 24/7 (Lab 4).

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not WhatsApp
messaging itself. It is many labs in one: everyone deploys and verifies a baseline, then you pick
the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including an
  authenticated API call and creating a first instance. Everyone does this.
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
| Task 1 | 1 | Deploy Evolution API with defaults, make an authenticated API call, and find every resource it created | 30–40 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Evolution API as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, see why Evolution API stays always on at exactly one instance, and split traffic between revisions | 30–40 min | Yes (always-on instance) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL and put Google sign-in in front of Evolution API | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager-backed environment variables and see credential-named values moved into Secret Manager automatically | 20 min | Negligible | None |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reschedule the database backup, take one on demand, and see which file a restore actually reads | 20–30 min | Low | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Stage ordered SQL scripts in a bucket and have the module run them against the app database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Evolution API with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Add buckets and a GCS Fuse mount, and see what the NFS share is really for (Redis, not files) | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | See which database settings are live, read how the entrypoint connects, and run an automatic password rotation end to end | 30–40 min | Low | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own job after the built-in `db-init` job, and add a scheduled job that calls the API | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Tune Evolution API's probes, create an uptime check and a custom alert policy | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | See which Redis variables reach Evolution API, how its entrypoint turns them into `CACHE_REDIS_URI`, and why Redis cannot be turned off | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Evolution API from the RAD platform, call its API with the generated key, and locate
  every resource it provisions.
- Explain how the module connects Evolution API to PostgreSQL and Redis, and why it runs as a
  single always-on instance.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Recognise the settings this module shows but does not use.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, Cloud SQL, Artifact Registry, the NFS server that also
  runs Redis, and shared service accounts this module depends on). You do not need to deploy this
  yourself first — the platform automatically detects whether it already exists in the target
  project and provisions it before this module if not (see Task 1).
- A Google Cloud project with **billing enabled**, and regional Cloud Run CPU quota for one
  always-on 2 vCPU instance.
- **gcloud CLI** authenticated: `gcloud auth login` and `gcloud auth application-default login`.
- **Project Owner** (or equivalent) IAM on the project.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including everything in the feature labs — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` and `python3` on your workstation.

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

Task 1 adds `SERVICE`, `SERVICE_URL`, `DB_SECRET` and `API_KEY`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **EvolutionAPI (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the wrapper image in Cloud Build (`FROM evoapicloud/evolution-api:v2.1.1`),
   generates the database password and the global API key, runs the `db-init` job (it waits for
   PostgreSQL, creates or updates the role and database, and makes the app user owner of the
   `public` schema), and starts the service. On first start the entrypoint waits up to about two
   minutes for the Cloud SQL socket, then Prisma creates the schema before the server listens, which
   is why the startup probe allows up to about eight and a half minutes. First deploys take roughly
   **20–35 minutes** (Cloud SQL and the image build dominate).

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~evolutionapi" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   API_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~evolutionapi-api-key" --format="value(name)" --limit=1)
   API_KEY=$(gcloud secrets versions access latest --secret="$API_SECRET" --project="$PROJECT")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"; echo "API key secret: $API_SECRET"
   ```

   The API key secret is named `secret-<tenant><hash>-evolutionapi-api-key` — after the tenant
   prefix, not the full service name — so if you run two Evolution API deployments in one project,
   pick the one whose prefix matches your `$SERVICE`.

The baseline with defaults: 2 vCPU / 4 GiB, always-allocated CPU, exactly one instance (min 1,
max 1), HTTP startup and liveness probes on `/`, the Cloud SQL socket mounted at `/cloudsql`
(`enable_cloudsql_volume = true`), the NFS share at `/opt/evolutionapi/storage`, Redis on and
served from the NFS server, and three buckets — `gcs-$SERVICE-storage` from the Evolution API
configuration, `gcs-$SERVICE-data` from the default `storage_buckets` list, and the foundation's
`gcs-$SERVICE-backups`.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm Evolution API is up. `/` is the path both probes use, and it needs no key:

   ```bash
   curl -s "$SERVICE_URL/"
   ```

   The 2026-09-11 record shows a 200 whose body begins
   `{"status":200,"message":"Welcome to the Evolution API, it is working!","version":"2.1.1"}`
   (plus a few more fields). A Google-styled 404 page on every path
   with no request logs would instead mean the public invoker permission is missing (Task 5).

2. Make an authenticated call. Every admin and instance endpoint checks the `apikey` header
   against `AUTHENTICATION_API_KEY`:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/instance/fetchInstances"                     # no key: rejected
   curl -s -H "apikey: $API_KEY" "$SERVICE_URL/instance/fetchInstances"                                 # []  on a fresh deploy
   ```

3. **Create a first instance** (a WhatsApp session that is not yet paired):

   ```bash
   curl -s -X POST "$SERVICE_URL/instance/create" -H "apikey: $API_KEY" -H "Content-Type: application/json" \
     -d '{"instanceName":"lab","integration":"WHATSAPP-BAILEYS","qrcode":true}' | head -c 400; echo
   curl -s -H "apikey: $API_KEY" "$SERVICE_URL/instance/fetchInstances" | head -c 400; echo
   ```

   On the GKE variant the 2026-09-11 record shows this create returning **201** and the instance
   surviving a pod replacement, because instance state is stored in PostgreSQL; it was not
   repeated on Cloud Run. Pairing a phone means scanning the returned QR code with WhatsApp — not
   exercised for this guide.

   **The API key is the only credential.** There is no user account or sign-in page in front of
   the API: anyone holding the key can create instances and send messages, and the service is
   public by default. Keep the key in Secret Manager, and treat it as permanent — instances and
   integrations that use it break if it changes.

4. See how the entrypoint connected:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=300 \
     | grep "cloud-entrypoint"
   ```

   Expect `Cloud Run: Postgres over Cloud SQL socket /cloudsql/…`,
   `Built CACHE_REDIS_URI from REDIS_HOST (<nfs-ip>:6379)`, a `SERVER_URL:` line with the `run.app` address (Evolution API
   puts it in QR-code and webhook callback URLs), `Cloud SQL socket ready after ~Ns.`, and the
   hand-off to Prisma and the server.

5. See what else the baseline created:

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~evolutionapi" --format="value(name)"
   # the DB password plus secret-<tenant><hash>-evolutionapi-api-key
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   ```

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Evolution API as its own least-privilege service account inside a shared project.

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
resource_labels              = { environment = "lab", team = "messaging" } # lowercase keys/values
dedicated_service_account_id = "evolutionapi-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Step 2 — Apply

Expect new IAM bindings and the dedicated account (created on first use), notification channels
and three alert policies, label changes on existing resources, and a **new revision** (the
service account is part of the revision template). About 5–8 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: evolutionapi-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~evolutionapi-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Evolution API still works under the new identity (API key secret, database and Redis reachable)
curl -s -o /dev/null -w "%{http_code}\n" -H "apikey: $API_KEY" "$SERVICE_URL/instance/fetchInstances"   # expect 200
```

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- Read the secret's IAM policy to see the per-secret grant:
  `gcloud secrets get-iam-policy "$API_SECRET" --project="$PROJECT"`.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period — the new revision drops every live WhatsApp socket and the sessions
  reconnect. Clearing it moves Evolution API back to the shared account.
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
| `application_name` | `"evolutionapi"` | **No** | Internal identifier for the application. Used as a base name for Cloud Run service and Secret Manager secrets. (e.g., 'evolutionapi') |
| `display_name` | `"Evolution API"` | Yes | Human-readable name for the application. Shown in the platform UI. (e.g., 'Evolution API') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Evolution API WhatsApp gateway on Cloud Run') |
| `application_version` | `"v2.1.1"` | Yes | Evolution API image tag. Increment to trigger a new image build and revision. (e.g., 'v2.1.1', 'latest'). |

#### Step 1 — Configure

```hcl
display_name        = "Evolution API (lab)"               # free text, safe to change any time
description         = "Evolution API module lab walkthrough"
application_version = "<evolution-api-release>"           # a tag published for evoapicloud/evolution-api; was v2.1.1
```

**What these do in this module.** `application_version` is passed to the image build as the
`EVOLUTIONAPI_VERSION` argument (`latest` is mapped to `v2.1.1`), so it selects the Evolution API
release, and it also tags the image in Artifact Registry; pick a tag that exists for
`evoapicloud/evolution-api` on Docker Hub. `description` becomes the Cloud Run service's
description. `display_name` names the Cloud Monitoring dashboard
(`<display_name> - Cloud Run Dashboard (…)`), which exists only once monitoring is configured
(alert recipients, alert policies or an uptime check — Labs 2 and 14).

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build (~3–5 min) and creates a new revision; the name fields update the service in place. Nothing is destroyed. **Do not move to an older release** than the one already running: Prisma migrations run forward only.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/evolutionapi:<evolution-api-release> (or its digest)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect <evolution-api-release>

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

`curl -s "$SERVICE_URL/"` now reports the new `version`, and `fetchInstances` still lists the `lab` instance from Task 2 — it lives in PostgreSQL, not in the revision. The new revision does drop live WhatsApp sockets; paired sessions reconnect from the stored state.

#### Explore further

- Set `application_version = "latest"` and re-apply: the tag `latest` is reused, so you cannot tell from the tag what is running. Read the image **digest** from the revision instead (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Re-apply with the *same* version: no new build or revision is created — a rebuild needs a version change.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the form does not warn. Both are embedded in every resource name; a change creates a brand-new service, database, buckets and secrets and orphans or destroys the old ones.
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check rejects names that are too long.

#### Revert

Restore `display_name = "Evolution API"` and `description = "Evolution API - WhatsApp Business API gateway"`. Leave `application_version` at the release you chose; going back to `v2.1.1` is safe only if it is not older than the one now running.

---


---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Evolution API correctly, understand why it is always on at exactly one
> instance, and roll out safely with traffic splitting.

**You will:** change CPU/memory · read the always-on settings back · tag and split traffic
between revisions · see which runtime fields are live.
**Time:** 30–40 min · **Cost:** the **defaults** already bill an always-on 2 vCPU / 4 GiB instance
around the clock; this lab's sizing reduces that · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision infrastructure only. |
| `container_image_source` | `"custom"` | Yes | Determines how the container image is sourced. Use 'prebuilt' to deploy an existing image directly, or 'custom' to build a modified image from source using Cloud Build. |
| `container_image` | `""` | Yes | Full URI of the container image to deploy. Leave blank to use the default EvolutionAPI image. |
| `cpu_limit` | `"2000m"` | Yes | CPU limit allocated to each container instance. (e.g., '2000m') |
| `memory_limit` | `"4Gi"` | Yes | Memory limit allocated to each container instance. EvolutionAPI requires at least 2Gi for reliable operation. (e.g., '4Gi') |
| `cpu_always_allocated` | `true` | Yes | When true, CPU is allocated at all times (cpu_idle=false, instance-based billing). Defaulted to TRUE: Evolution API maintains persistent WhatsApp (Baileys) socket connections and processes inbound webhooks/messages with no inbound HTTP request, so request-based throttling would drop live connections. Do NOT set false unless you only use it interactively and can tolerate reconnects. |
| `container_resources` | `null` | Yes | CPU and memory resource limits allocated to each container instance. cpu_limit is specified in millicores (e.g., '2000m'). memory_limit is specified in Mi or Gi (e.g., '4Gi'). When set, overrides cpu_limit and memory_limit. |
| `min_instance_count` | `1` | Yes | Minimum number of Cloud Run container instances to keep running. Defaulted to 1: Evolution API holds WhatsApp socket connections in memory, so one instance must stay warm. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Maximum number of Cloud Run container instances allowed to run concurrently. Pinned to 1: WhatsApp socket sessions are held per-instance and are not shared across replicas, so scaling out fragments live connections. (e.g., 1) |
| `container_port` | `8080` | Yes | TCP port that Evolution API listens on inside the container. Defaults to 8080 (SERVER_PORT). |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended). |
| `timeout_seconds` | `300` | Yes | Maximum request duration in seconds before Cloud Run returns a 504. (e.g., 300) |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar for secure PostgreSQL Unix socket connections. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Cloud Run service resource. |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Always true for EvolutionAPI (Docker Hub image). |
| `traffic_split` | `[]` | Yes | Traffic allocation across Cloud Run revisions for canary deployments. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. (e.g., 'http1' or 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path for the Cloud SQL Auth Proxy Unix socket. (e.g., '/cloudsql') |

#### Step 1 — Configure

```hcl
cpu_limit            = "1000m"   # 1 vCPU
memory_limit         = "2Gi"     # the floor the module's own description gives for Evolution API
cpu_always_allocated = true      # keep: WhatsApp sockets and inbound events need CPU with no request
min_instance_count   = 1         # keep: an absent instance holds no session at all
max_instance_count   = 1         # keep: sessions are per instance and not shared
timeout_seconds      = 600
service_labels       = { tier = "messaging" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Expected: `cpu: 1000m` (or `'1'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'false'` (always-allocated), `timeoutSeconds: 600`, plus your label and
annotation. Then confirm the instance stays warm: wait 20 minutes without traffic and time a
request — it should answer well under a second instead of paying a cold start. Whether 1 vCPU /
2 GiB is enough for your message volume was never measured.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
```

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
  REVISION entry without `revision`, fail the plan.
- **Why always on.** The module's own descriptions give the reasons: a WhatsApp session is a
  socket held in the instance's memory, and inbound messages and webhook deliveries arrive with no
  HTTP request to wake the instance. `min_instance_count = 0` would let Cloud Run reap the instance
  about 15 minutes after the last request, taking every session with it; `cpu_always_allocated =
  false` keeps the instance but throttles its CPU between requests. Neither was measured on this
  module; the descriptions advise against both.
- `container_resources`, when set, **replaces** `cpu_limit` and `memory_limit`: the wrapper merges
  it over the Evolution API configuration's own sizing. Leave it `null` and use the two simple
  fields.
- `container_image_source = "prebuilt"` skips the thin build. The entrypoint that assembles
  `DATABASE_CONNECTION_URI` and `CACHE_REDIS_URI` lives only in the custom build, so a stock image
  starts without a database URL; and with `container_image` left blank the module falls back to
  `atendai/evolution-api`, a namespace the module's own Dockerfile notes is now gated for anonymous
  pulls. Keep `custom`.
- Try `min_instance_count = 3` with `max_instance_count = 2` to see the plan-time validation.

#### Watch out for

- `memory_limit` below 2Gi is below the module's own guidance for Evolution API.
- `container_port` must stay 8080 — the Evolution API configuration sets `SERVER_PORT = "8080"`.
- Do not raise `max_instance_count` above 1. Sessions are per instance, so a second instance
  fragments them; and a traffic split that sends requests to two revisions at once does the same
  for as long as it lasts.
- `execution_environment = "gen1"` is refused at plan time while NFS is on.
- `min_instance_count = 1` is what makes the uptime check in Lab 14 possible; returning to 0
  removes the uptime check.

#### Revert

```hcl
cpu_limit            = "2000m"
memory_limit         = "4Gi"
cpu_always_allocated = true
min_instance_count   = 1
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Reverting creates one more revision and returns to the 2 vCPU / 4 GiB always-on default.

---


---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Evolution API's `run.app` URL and require a
> Google sign-in before any request reaches the API.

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

In-place update, about 2 minutes. No new database or storage changes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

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
  now returns **403**, while a browser signed in as an authorised user reaches the `/` welcome
  JSON.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Evolution API
  reachable by nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Evolution API's outbound traffic — the WhatsApp
  connections and webhook deliveries — through Cloud NAT. Check the service still serves 200. This
  was not measured with a paired session.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; a JSON 404 from Evolution
  API itself = wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP is designed for browsers. Clients and webhooks that call the API with only an `apikey`
  header cannot pass an IAP sign-in, so IAP suits an admin-only deployment, not one that receives
  calls from other systems. The API key is still required behind IAP.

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


---

### Lab 6 — Environment Variables & Secrets (Group 6)

> **Objective:** pass configuration and credentials to Evolution API safely, and see the module
> keep credential-looking values out of plain text.

**You will:** add plain env vars · reference an existing Secret Manager secret · watch a
credential-named variable get converted to a secret automatically.
**Time:** 20 min · **Cost:** negligible (one or two secrets) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision. Use for non-sensitive Evolution API configuration. (e.g., &#123; CONFIG_SESSION_PHONE_CLIENT = "Evolution" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of env var name to secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values written directly into Secret Manager during deployment. Use when the secret value is known at plan time and must be injected without referencing an existing secret. All values are treated as sensitive. (e.g., &#123; MY_API_KEY = "secret-value" }) |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created before proceeding. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets in Secret Manager. (e.g., '2592000s' for 30 days) |

#### Step 1 — Configure

Create the secret you will reference (pinned to your region, which RAD-managed projects require):

```bash
printf 'lab-secret-value' | gcloud secrets create evolutionapi-lab-marker --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  LOG_LEVEL          = "ERROR,WARN,INFO"       # overrides the module's own LOG_LEVEL = "ERROR"
  EVO_LAB_MARKER     = "group-6"
  LAB_WEBHOOK_TOKEN  = "not-a-real-token"      # credential-named: will be moved to Secret Manager
}
secret_environment_variables            = { EVO_LAB_SECRET = "evolutionapi-lab-marker" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

#### Step 2 — Apply

Expect one new secret (for `LAB_WEBHOOK_TOKEN`), IAM grants on the secrets, and a new revision.
About 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (LOG_LEVEL|EVO_LAB_MARKER|EVO_LAB_SECRET|LAB_WEBHOOK_TOKEN|AUTHENTICATION_API_KEY)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-lab-webhook-token"
```

Expected: `LOG_LEVEL` and `EVO_LAB_MARKER` have plain `value:` lines; `EVO_LAB_SECRET`,
`LAB_WEBHOOK_TOKEN` and the module's own `AUTHENTICATION_API_KEY` have `secretKeyRef` blocks (no
plaintext); a secret named `secret-$SERVICE-env-lab-webhook-token-...` exists. Your
`environment_variables` are merged **over** the module's own (`LOG_LEVEL`, `DATABASE_*`,
`CACHE_REDIS_*`, `SERVER_*`), so the same name replaces the module's value.

#### Explore further

- Set `protect_sensitive_environment_variables = false` and re-apply: `LAB_WEBHOOK_TOKEN` now shows
  as plain text to anyone with read access to the service — the reason the default is `true`.
- Reference a secret that does not exist: the plan prints a warning naming it (it does not fail),
  and the revision then fails to start because the secret cannot be resolved.
- **Global webhook.** Evolution API reads its settings from environment variables; its global
  webhook, for example, is configured with variables such as `WEBHOOK_GLOBAL_ENABLED` and
  `WEBHOOK_GLOBAL_URL` (names from Evolution API's documentation, not from this module). Webhook
  delivery was not exercised for this guide.

#### Watch out for

- Secrets are read when an instance starts. Adding a new version of a referenced secret reaches
  Evolution API only on the next revision or instance restart.
- Do not override `DATABASE_ENABLED`, `DATABASE_PROVIDER`, `CACHE_REDIS_ENABLED` or
  `AUTHENTICATION_TYPE`: the entrypoint and the database wiring assume the module's values.
- In a RAD-managed project, secrets must be pinned to the deployment region; a secret with
  automatic (global) replication is refused by the location policy.

#### Revert

```hcl
environment_variables                   = {}
secret_environment_variables            = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

Then delete the secret you created: `gcloud secrets delete evolutionapi-lab-marker --project="$PROJECT" --quiet`.

---


---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** schedule database backups, take one on demand, and restore a dump into the database.

**You will:** change the backup schedule and retention · run an on-demand backup and find the file · learn which file a restore actually reads.
**Time:** 20–30 min · **Cost:** low (bucket storage) · **Prerequisites / external setup:** none. A restore needs a dump of your own staged in `gs://gcs-$SERVICE-backups/`; the Evolution API configuration ships no sample dump.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated database backup. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. |
| `backup_source` | `"gcs"` | **No** | Source for backup import: 'gcs' or 'gdrive'. |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to import. For GCS source, provide the filename within the backups bucket (e.g., 'backup.sql'). For Google Drive source, provide the file ID. Only used when enable_backup_import is true. |
| `backup_format` | `"sql"` | Yes | Format of the backup file. (e.g., 'sql', 'gz') |

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

**Restoring (read from the code, not run on this module).** A backup goes only into an **empty** database; on a site that has data the import stops and changes nothing. So make a second deployment with another `application_name` and `deploy_application = false`, and copy the backup file into its backups bucket. Then update that deployment with `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (the file name only) and `backup_format = "auto"`. Check the result, then set `enable_backup_import = false`.

#### Step 2 — Apply

**Update**. Updates the Cloud Scheduler job and the backup job's retention setting (~2 min). A later restore update runs the import job; the apply fails loudly if the import exits non-zero.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)


# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Expect the new schedule, a single lifecycle rule that only clears `unfinished-backups/` after 2 days
(the 21 days are applied by the backup job: from its next run it removes archives in `backups/`
older than that and keeps the newest three) and a new dump file in the backups bucket. The dump
holds Evolution API's tables — instances, their WhatsApp session state, contacts, chats and stored
messages (the module turns all of those `DATABASE_SAVE_*` switches on). That is everything needed to
bring sessions back; nothing the app needs lives on the NFS share.

#### Explore further

- Trigger the scheduled path instead of the job: `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- Restore one of your own exports: copy it into the backups bucket and set `backup_file` to its bare filename. On a restored database a paired session may or may not reconnect — not tested.

#### Watch out for

- An import never replaces the data of a running site: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Set `enable_backup_import = false` and update again.
- `backup_file` is a filename, not a URI. A wrong name fails the import job, and the apply with it.
- An import that fails with `password authentication failed` usually means the database password and secret have diverged (see Lab 12, `database_password_length`); re-run `$SERVICE-db-create`.

#### Revert

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
```

If you ran a restore, set `enable_backup_import = false` in the same revert.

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
```

The policy's evaluation mode stays at the foundation default, `ALWAYS_ALLOW` (observe, block
nothing): `binauthz_evaluation_mode` is a hidden Group 0 field on this module and the wrapper does
not forward it, so it cannot be changed from the form.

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

- A stricter policy (`REQUIRE_ATTESTATION`) is set in `Services_GCP`, not here. It counts for the whole project and refuses every image that has not been signed by each attestor in the policy, rollbacks included.
- Cloud Deploy is a **second code path**: each stage has its own service, database and jobs. A Cloud Deploy prebuilt deployment mirrors its image like the direct path.
- The GitHub token is needed only for the first connection; it is then kept in Secret Manager.

#### Revert

Set `enable_binary_authorization = false` (and `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` if you set them). The service drops its policy reference; the trigger and pipeline are removed. The attestor and the signing key belong to the whole project and are not removed.

---

### Lab 9 — Custom Initialisation & SQL (Group 9)

> **Objective:** run your own ordered SQL scripts against the app database as part of a deployment.

**You will:** stage two interdependent scripts in a bucket · run them through the module's job · prove they ran in lexicographic order with the app user's privileges.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket holding your `.sql` files — this lab uses the module's own `gcs-$SERVICE-data` bucket.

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
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-data/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-data"     # paste the real bucket name ($SERVICE expanded)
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

Expect `Found 2 SQL script(s)`, then `01-create.sql` → `CREATE TABLE` before `02-insert.sql` → `INSERT 0 1`, and no `relation does not exist`.

#### Explore further

- Add `03-grant.sql` with `CREATE EXTENSION IF NOT EXISTS pg_trgm;` and re-run with `use_root = false`, then `true`, to see which statements need the root user.
- Set `enable_custom_sql_scripts = true` with an empty path and read the plan-time error (an empty prefix would silently run nothing).

#### Watch out for

- Every `.sql` under the prefix runs, on every apply where the job executes — write idempotent scripts (`IF NOT EXISTS`).
- Do not write into Evolution API's own tables: Prisma owns that schema, and a later migration may conflict with your change.
- `use_root = true` runs arbitrary SQL with instance-wide privileges on a **shared** instance.

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket/path; apply. Delete the staged files: `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. The `lab_order` table stays in the database; Evolution API ignores it, and Prisma migrations do not touch tables they do not own.

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Evolution API behind a global HTTPS load balancer with a web application
> firewall, optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Evolution API on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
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
enable_cdn          = true                  # see Watch out for: an API gains little from CDN
```

#### Step 2 — Apply

Expect about 15–17 new resources (security policy, NEG, backend service, URL map, global IP,
certificate, HTTPS proxy, forwarding rules) and an ingress change on the service. The apply takes
5–10 minutes; the managed certificate then needs to become `ACTIVE`, which can take another
15–60 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Evolution API through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**.

#### Explore further

- **Custom domain:** create an `A` record for `whatsapp.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["whatsapp.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Check for CDN hits with `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` on repeated
  requests. Evolution API's responses are dynamic JSON, so expect few or none.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- **`SERVER_URL` still points at the `run.app` address**, which is now closed. The entrypoint
  sets it from `CLOUDRUN_SERVICE_URL` unless you set it yourself, and Evolution API puts it in
  QR-code and webhook callback URLs. Set
  `environment_variables = { SERVER_URL = "https://<lb-host>" }` (Lab 6) when you front the service with the load balancer.
- The WAF's preconfigured SQLi/XSS rules inspect request bodies too; a message text that looks
  like an injection can be blocked with a 403. Not measured on this module — test with your own
  traffic before relying on it.
- The uptime check (Lab 14) moves to the load-balancer hostname when Cloud Armor is on.
- Do not combine CDN with IAP (Lab 5). An API that answers per-key JSON gains little from a CDN;
  `enable_cdn = false` is the sensible setting here.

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


---

### Lab 11 — Cloud Storage & NFS (Group 11)

> **Objective:** add buckets and a GCS Fuse mount, and find out what the NFS share is really for
> on this module.

**You will:** add a bucket and a GCS Fuse mount · prove a file on the mount survives a new
revision · see that the NFS share holds no files and is kept for Redis.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised in the group test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | see `variables.tf` | **No** | List of GCS buckets to provision for the application. |
| `enable_nfs` | `true` | **No** | Provisions a shared network folder (NFS) for EvolutionAPI attachment storage. |
| `nfs_mount_path` | `"/opt/evolutionapi/storage"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/opt/evolutionapi/storage') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes using GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and enables CMEK encryption on storage buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption on the Artifact Registry repository. |

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-media` and rolls a new revision with the volume. The module's own
`gcs-$SERVICE-storage` bucket comes from the Evolution API configuration, not from this list, so
it stays. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /mnt/gcs-media, the NFS volume at /opt/evolutionapi/storage, and /cloudsql
```

**Write-restart-read on the mount.** Cloud Run has no shell to exec into, so write through the
bucket and read it back after a new revision:

```bash
echo "lab $(date -u)" | gcloud storage cp - "gs://gcs-$SERVICE-media/lab-marker.txt"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-media/lab-marker.txt"
```

The object is in the bucket, so it outlives every revision. Evolution API itself never reads
`/mnt/gcs-media` — the mount is yours. (The next **Update** removes the `LAB_RESTART` variable
again; that is harmless. The `update` also drops live WhatsApp sockets for a moment.)

**What the NFS share is for.** `enable_nfs = true` mounts the share at
`/opt/evolutionapi/storage`, and the variable's description says it is for attachment storage.
The 2026-09-11 record found that path mounted and **empty**: Evolution API keeps instances,
sessions and messages in PostgreSQL, and nothing in this module points it at that path. The share
is still load-bearing, because the NFS server also runs Redis and `REDIS_HOST` defaults to its
address:

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "name: (REDIS_HOST|NFS_SERVER_IP)"
```

Equal values mean turning NFS off would take Redis with it.

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Watch out for

- Removing an entry from `storage_buckets` (including the default `data`) deletes that bucket and
  its contents (`force_destroy` defaults to true).
- Do not turn `enable_nfs` off unless you also set `redis_host` to another Redis server: with
  neither, the plan fails (`either redis_host must be set or enable_nfs must be true`), because
  Redis is mandatory for this module (Lab 21). Moving `nfs_mount_path` changes nothing the app
  uses.

#### Revert

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-media` (with your marker) and removes the mount.

---


---

### Lab 12 — Database Backend (Group 12)

> **Objective:** see which database settings are live, and rotate the database password automatically without breaking the app.

**You will:** confirm which variables really name the database · read how the entrypoint connects · enable automatic password rotation and run it end to end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine. Evolution API requires PostgreSQL. (e.g., 'POSTGRES_15') |
| `db_name` | `"evolution"` | Yes | Name of the PostgreSQL database for Evolution API. (e.g., 'evolution') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"evolution"` | Yes | Username of the PostgreSQL database user for Evolution API. (e.g., 'evolution') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database user password. Valid range: 16-64. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after password rotation before restarting the Cloud Run service. (e.g., 90) |

**What each setting really does in this module.**

- `db_name` and `db_user` do not name anything: the database and user are named after the service
  (`$SERVICE`, hyphens as underscores), and the foundation injects those names as `DB_NAME` and
  `DB_USER`. The two variables reach the Evolution API configuration and stop there. (The
  entrypoint's own fallback is `evolution`, used only if `DB_NAME`/`DB_USER` were missing.)
- The entrypoint builds `DATABASE_CONNECTION_URI` from the canonical `DB_*` names. With the
  default `enable_cloudsql_volume = true`, `DB_HOST` is the socket directory and the URI uses
  Prisma's no-authority form `postgresql://<user>:<password>@localhost/<db>?host=/cloudsql/…&sslmode=disable`
  (the password is percent-encoded). The `db_*_env_var_name` aliases are group 0 (not on this
  form); the wrapper forwards them, but Evolution API does not read them.

#### Step 1 — Configure

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Step 2 — Apply

**Update**. Adds the rotation job, dispatcher service, Eventarc trigger and a dedicated rotator service account (~4 min).

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|DB_NAME|DB_USER"
```

Expect `DB_HOST = /cloudsql/<project>:<region>:<instance>` (the socket directory), `DB_IP` = the
private IP, and `DB_NAME` and `DB_USER` equal to the service name, not `evolution`.

Now rotate the password end to end:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -o /dev/null -w "%{http_code}\n" -H "apikey: $API_KEY" "$SERVICE_URL/instance/fetchInstances"
```

Expect `=== Rotation complete. New=… Old=… ===` and a new `ENABLED` version with the previous one
`DISABLED` (kept for rollback). Instances read the password at start-up, so to prove a *fresh*
instance uses the new password, force one (apply an **Update** with a harmless change, e.g.
`environment_variables = { ROTATION_CHECK = "1" }`) and call `fetchInstances` again — that reads
the database. `/` alone is not proof the database is reachable. A fresh instance that cannot
authenticate never starts at all: Prisma migrates and connects before the server listens, so the
revision fails its startup probe and traffic stays on the old one.

Rotation also runs on its own schedule: `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Explore further

- Set `db_name = "labdb"` and apply: no `labdb` database appears (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`) and `DB_NAME` is unchanged.
- Submit `database_type = "MYSQL_8_0"` and read the plan error: the module accepts only PostgreSQL 13–15 or `NONE`. Submit `database_type = "NONE"` with `enable_cloudsql_volume` still `true` to see the second guard. Do not apply `NONE` — see below.

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** It writes a new password to Secret Manager and destroys the old version while the database still holds the old password. Recover by re-running the idempotent database job: `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Use `enable_auto_password_rotation` to change passwords.
- **Do not change `database_type`.** MySQL is rejected at plan time; `NONE` passes the guard (with `enable_cloudsql_volume = false`) but leaves Evolution API with no database, and the server will not start without one (`DATABASE_ENABLED = "true"` and Prisma connect at boot).
- When diagnosing a login failure, a `pg_hba.conf … no encryption` line under `password authentication failed` is psql's non-SSL retry, not a TLS fault — fix the credential.

#### Revert

Set `enable_auto_password_rotation = false` and `db_name = "evolution"`, then apply. The rotation job, dispatcher, trigger and rotator account are removed; the database keeps the most recent password, which matches the latest secret version.

---


---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring jobs around Evolution API without losing
> the module's essential `db-init` job.

**You will:** chain your own job after the built-in `db-init` job · add a scheduled job that
calls the API · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed during deployment to initialise EvolutionAPI. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks for EvolutionAPI maintenance. |

#### Step 1 — Configure

```hcl
initialization_jobs = [
  { # your job, chained after db-init
    name = "lab-marker", description = "Log a marker after db-init"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["echo 'lab init job ran' && date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "instance-count", schedule = "17 3 * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -s -H \"apikey: $AUTHENTICATION_API_KEY\" \"$SERVICE_URL/instance/fetchInstances\" | head -c 2000"]
  env_vars        = { SERVICE_URL = "<paste $SERVICE_URL>" }
  secret_env_vars = { AUTHENTICATION_API_KEY = "<paste $API_SECRET>" }   # env name -> secret name
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Step 2 — Apply

Creates `$SERVICE-lab-marker`, `$SERVICE-instance-count` and the scheduler trigger, and runs the
init chain in order. About 5 minutes. The cron job reaches the service's public URL, so it works
only while `ingress_settings = "all"`.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.labels.job_name=\"$SERVICE-lab-marker\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # "lab init job ran" + a timestamp

gcloud scheduler jobs describe "$SERVICE-instance-count-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-instance-count-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-instance-count\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # the instances JSON
```

Expected: each init job succeeded in chain order (`lab-marker` completes after `db-init`), the
scheduler is `ENABLED` with your cron, and the manual run logs the instances list (the `lab`
instance from Task 2). An empty body or a 401 means the key or URL you pasted is wrong.

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- The job reads the API key the same way the service does: `secret_env_vars` maps an env name to a Secret Manager secret name.

#### Watch out for

- Jobs you list in `initialization_jobs` run **alongside** the built-in `db-init`. A job with the same name **replaces** the built-in one, so it must do the same work.
- `script_path` is relative to the module directory, as shown.
- Init jobs bypass Evolution API's entrypoint, so a job run on the Evolution API image has no
  `DATABASE_CONNECTION_URI`; it sees only the platform's `DB_*` variables. Prisma migrations are
  not a job here — they run in the service container at every start.
- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

The module's default `db-init` comes back; your jobs and the trigger are deleted.

---


---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** tune Evolution API's probes to its boot time, get an uptime check that pages
> you, and add your own metric alert.

**You will:** inspect and adjust the live probes · create an uptime check on `/` · add a
request-volume alert.
**Time:** 20 min · **Cost:** small (uptime check; an always-on instance is required — see
below) · **Prerequisites:** `min_instance_count >= 1` (Lab 4) for the uptime check, and
`support_users` (Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. EvolutionAPI has a slow startup due to schema migration. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. |
| `startup_probe_config` | see `variables.tf` | Yes | Cloud Run service-level startup probe configuration. Determines when the container is ready to receive traffic after starting. EvolutionAPI has a slow startup due to schema migration on first boot. |
| `health_check_config` | see `variables.tf` | Yes | Cloud Run service-level liveness probe configuration. Periodically checks whether the running container is healthy. If it fails failure_threshold consecutive times, Cloud Run restarts the container. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

**Which probe fields are live.** `startup_probe` and `liveness_probe` are passed to the Evolution
API configuration and become the revision's probes: both are HTTP on `/`, the startup probe
waiting 60 s then allowing 30 failures at 15 s (about eight and a half minutes for the socket wait
and Prisma's first migration), the liveness probe every 30 s after 60 s. `startup_probe_config`
and `health_check_config` are forwarded to the foundation, which ignores them in favour of the
configuration's values. `/` needs no API key and answers once the server listens — which, in this
image, is only after the database connected.

#### Step 1 — Configure

```hcl
min_instance_count  = 1      # Group 4 default: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "evolutionapi-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

#### Step 2 — Apply

Creates the uptime check, its failure alert (when `support_users` is set) and your alert policy,
and rolls a new revision for the probe change. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: the liveness probe shows `periodSeconds: 60`; an uptime check
`$SERVICE-uptime-check` on `/` against the service host (or the load-balancer
hostname if Lab 10 is applied); a policy `$SERVICE-evolutionapi-request-volume`. In the Console,
**Monitoring → Uptime checks** shows the check passing from several regions within a few minutes.

#### Explore further

- Set `min_instance_count = 0` and re-apply: the uptime check is removed. That is deliberate — a
  check against a scale-to-zero service either reports it down while it sleeps or keeps it warm
  and silently bills it as always-on.
- Edit `startup_probe_config` and watch nothing change on the revision — confirming which fields
  are live.

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself, so
  an external check would fail forever while the service is healthy.
- Do not shorten the startup probe's budget: on a first boot the entrypoint may wait up to about
  two minutes for the Cloud SQL socket and Prisma then creates the whole schema before the port
  opens. Too short a budget fails the revision while the app is merely starting.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

---


---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** see which Redis variables reach Evolution API, how its entrypoint turns them into `CACHE_REDIS_URI`, and why Redis cannot be turned off here.

**You will:** read the injected Redis variables · point `redis_host` at the server explicitly and watch the wrapper inject `CACHE_REDIS_URI` itself · see what `redis_auth` would change.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `true` | **No** | Enables Redis for Evolution API's cache backend (CACHE_REDIS_URI). Required — Evolution API uses Redis for instance/message caching. |
| `redis_host` | `""` | Yes | Hostname or IP of the Redis server. Leave blank to use the NFS server IP when enable_redis is true. |
| `redis_port` | `"6379"` | Yes | TCP port for the Redis server. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if not required. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**Evolution API and Redis.** Redis is **mandatory** on this module: the configuration turns on
`CACHE_REDIS_ENABLED` with prefix `evolution` and switches the local cache off, and a plan-time
check fails `enable_redis = false` (*"Evolution API requires Redis (CACHE_REDIS_URI) for its cache
backend"*). Evolution API reads one variable, `CACHE_REDIS_URI`, and it reaches the container in
one of two ways:

- **`redis_host` empty (default):** the foundation injects `REDIS_HOST` = the NFS server's address
  and `REDIS_PORT`, and the entrypoint builds `CACHE_REDIS_URI = redis://<host>:<port>/6` at start
  (with `REDIS_AUTH` embedded when it is set).
- **`redis_host` set and `redis_auth` empty:** the wrapper itself injects
  `CACHE_REDIS_URI = redis://<redis_host>:<redis_port>/6` as a plain variable, and the entrypoint
  leaves it alone. With `redis_auth` set, the wrapper stops (so the password is never a plain
  value) and the entrypoint builds the URI from the secret `REDIS_AUTH`.

Database 6 is hard-coded in both places.

#### Step 1 — Configure

Read the baseline first (Step 3's command), note the `REDIS_HOST` value, then pin it explicitly:

```hcl
enable_redis = true
redis_host   = "<the REDIS_HOST value you read>"   # the same server, now named explicitly
redis_port   = "6379"
```

#### Step 2 — Apply

**Update**. A new revision with one more variable (~2 min).

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

Read the variables before and after:

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

| Settings | Injected |
|---|---|
| baseline (`redis_host = ""`) | `REDIS_HOST` = NFS VM IP, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379`; no `CACHE_REDIS_URI` (the entrypoint builds it) |
| `redis_host` set, no auth | the same, plus `CACHE_REDIS_URI` = `redis://<host>:6379/6` as a plain value |
| `redis_auth` set | `REDIS_HOST`, `REDIS_PORT`, `REDIS_AUTH` as a secret reference — **no `REDIS_URL` and no `CACHE_REDIS_URI`** |

`REDIS_HOST` equals `NFS_SERVER_IP` when `redis_host` is empty — check both in the same output.
The entrypoint logs `Built CACHE_REDIS_URI from REDIS_HOST (…)` only on the baseline path.

#### Explore further

- Submit `enable_redis = false`: the plan fails with the module's own message.
- Submit `redis_host = ""` with `enable_nfs = false`: the plan fails (*"either redis_host must be set or enable_nfs must be true"*).
- `redis_auth` is a password for a server that requires one; the shared NFS server's Redis is
  configured by Services_GCP, not by this field. Setting a password the server does not expect
  (or the wrong `redis_port`) leaves Evolution API unable to reach its cache while the deploy
  succeeds — do it only against a Redis you control. *Code only on this module.*

#### Watch out for

- Evolution API does not read `REDIS_URL`; its entrypoint builds `CACHE_REDIS_URI` from `REDIS_HOST`, `REDIS_PORT` and `REDIS_AUTH`, which is why setting `redis_auth` does not cut it off.
- `redis_port` and `redis_auth` describe the server; they do not change it. Setting them wrong yields an app that cannot connect while the deploy succeeds.
- With `redis_host` pinned, the share's address is now a fixed value: if Services_GCP's NFS server ever moves, the cache breaks. The empty default follows the server.

#### Revert

```hcl
redis_host = ""
redis_port = "6379"
redis_auth = ""
```

The wrapper's `CACHE_REDIS_URI` is removed and the entrypoint builds it again from `REDIS_HOST`.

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

- Read a secret (`gcloud secrets versions access latest --secret="$API_SECRET" --project="$PROJECT"`) and find the DATA_READ entry for it in Logs Explorer — it only exists with audit logging on.
- With a perimeter enforced, Evolution API's outbound WhatsApp and webhook traffic is not affected (VPC-SC guards Google APIs, not the internet); its Secret Manager and Cloud SQL access are. Not measured on this module.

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

8. **Mind regional quotas.** An always-on service holds Cloud Run CPU quota 24/7 — this module's defaults hold 2 vCPU. Scale down with `min_instance_count = 0` through **Update** (it disconnects every WhatsApp session; Lab 4); never use `gcloud run services update --scaling=0`, which pins the service to zero instances permanently while still reporting `Ready`.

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
- **200 but the API is broken:** `/` needs no key, so it proves only that the server is listening. Call an endpoint that needs the key and reads the database (`/instance/fetchInstances` with the `apikey` header); a 401 there means a wrong key, a 500 points at the database or Redis.
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the
  DB password secret exists and is accessible to the service account, and the init job completed. `password authentication failed` after an apply that touched `database_password_length` means the secret and the database diverged — re-run `$SERVICE-db-create`. A following `pg_hba.conf … no encryption` line is psql's non-SSL retry, not a TLS problem.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  If you supplied `initialization_jobs` without `db-init`, the database setup no longer runs.
- **Cache errors after a Redis change:** check what reached the container (Lab 21) — a pinned `redis_host`, a wrong `redis_port` or a `redis_auth` the server does not expect all deploy green and break the cache.
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use `/` (Lab 14). No uptime check at all: the service scales to zero.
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
| Lab 6 | Secret `evolutionapi-lab-marker` you created | `gcloud secrets delete evolutionapi-lab-marker --project="$PROJECT"` |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 9 | Local `01-create.sql` / `02-insert.sql` files (the bucket copies go with the bucket) | delete locally |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 22 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### Evolution API-specific notes for Tasks 3–6

- **Cost.** The defaults keep a 2 vCPU / 4 GiB instance allocated around the clock, by design
  (Lab 4). There is no supported way to scale it to zero without dropping every WhatsApp session.
- **Upgrades.** Set `application_version` to a newer `evoapicloud/evolution-api` tag (Lab 3).
  Export the database first (Lab 7) — Prisma migrations run forward only, and they run in the
  service container at start-up.
- **Revision never becomes ready.** Read the `cloud-entrypoint` lines in the log. A revision that
  logs `waiting for Cloud SQL socket` and then `not present after ~120s; proceeding anyway` has a
  Cloud SQL connection problem; one that logs `deploy_database.sh (Prisma migrate) failed;
  starting server anyway` and then dies has a database problem (credentials, or `public` schema
  permissions — re-run `$SERVICE-db-init`). The server will not listen without the database.
- **`Ready=Unknown` for many minutes with zero log lines.** This is the "wedged provisioning"
  signature recorded on 2026-07-15 during a heavily loaded scaling sweep; it did not reproduce in
  the later baseline. It means Cloud Run never started a container, not that the app failed. Check
  the current revision's `creationTimestamp`
  (`gcloud run revisions describe <rev> --project="$PROJECT" --region="$REGION" --format="value(metadata.creationTimestamp)"`):
  if it predates your last change, you are looking at an old revision that will never recover —
  force a new revision with an **Update** (any harmless change) rather than waiting or toggling
  scaling. If it recurs, check regional Cloud Run quota before suspecting the module.
- **Every call returns 401.** The `apikey` header does not match the current version of the API
  key secret. The key is generated once and kept; it changes only if the secret is recreated
  (for example after a destroy and redeploy), which also breaks every integration using the old
  key.
- **Tear-down.** Deleting the deployment drops the Evolution API database — every instance,
  session, contact and stored message — and the API key secret. Export the database first if you
  need any of it (Lab 7). Paired phones show the linked device as disconnected afterwards.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. |
| `credit_cost` | `300` | **No** | Number of platform credits consumed when this module is deployed. |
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
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Evolution API as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size CPU/memory, see why Evolution API stays always on at exactly one instance, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of Evolution API |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager-backed environment variables and see credential-named values moved into Secret Manager automatically |
| Lab 7 — Backup & Maintenance | Reschedule the database backup, take one on demand, and see which file a restore actually reads |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against the app database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Evolution API with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | Add buckets and a GCS Fuse mount, and see what the NFS share is really for (Redis, not files) |
| Lab 12 — Database Backend | See which database settings are live, read how the entrypoint connects, and run an automatic password rotation end to end |
| Lab 13 — Jobs & Scheduled Tasks | Add your own job after the built-in `db-init` job, and add a scheduled job that calls the API |
| Lab 14 — Observability & Health | Tune Evolution API's probes, create an uptime check and a custom alert policy |
| Lab 21 — Redis Cache | See which Redis variables reach Evolution API, how its entrypoint turns them into `CACHE_REDIS_URI`, and why Redis cannot be turned off |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
