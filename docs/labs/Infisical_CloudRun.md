---
title: "Infisical on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Infisical on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Infisical on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Infisical_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 35–50 minutes, most of it waiting for the first
deploy and the image build; each feature lab 15–45 minutes; every lab end to end about 7 hours.

Infisical is an open-source secrets-management platform: teams store application and CI secrets
in projects and environments, and machines fetch them through the CLI, SDKs or API. Every secret
value is encrypted in the database with a server-side root key. The **Infisical on Cloud Run**
module deploys the Infisical server as a Cloud Run v2 service (gen2) on port 8080, backed by
Cloud SQL for PostgreSQL 15 through the Cloud SQL socket, with Redis on the shared NFS server. It
is a thin wrapper: the Infisical-specific pieces come from the shared Infisical application
configuration — a custom image built `FROM infisical/infisical` (`latest` resolves to the pinned
`v0.162.10`) whose start-up script assembles Infisical's single `DB_CONNECTION_URI` from the
platform's database variables, a `db-init` job, a start-up step that creates the first
administrator with the Infisical CLI (an `admin-bootstrap` job can repeat it), and three generated secrets: the **encryption key**
(`ENCRYPTION_KEY`), the session signing secret (`AUTH_SECRET`) and the bootstrap administrator's
password. Everything else — networking, secrets, jobs, backups, security and monitoring — comes
from the App_CloudRun foundation. Infisical keeps no files: all of its state is in PostgreSQL,
and the encryption key is what makes that state readable.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not Infisical's
secret-management features. It is many labs in one: everyone deploys and verifies a baseline,
then you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults, verify it, check
  the first administrator and sign in. Everyone does this.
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
| Task 1 | 1 | Deploy Infisical with defaults, check the first administrator, and find every resource it created | 35–50 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Infisical as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, remove cold starts, pin the Infisical release that is built, and split traffic between revisions | 30–40 min | Yes (always-on instance) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL, and see why Google sign-in in front of a secrets API breaks its machine clients | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, find where the encryption key lives, and watch a credential-named variable get moved into Secret Manager | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reschedule the database backup, take one on demand, and learn why a restore also needs the encryption key | 20–30 min | Low | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Stage ordered SQL scripts in a bucket and have the module run them against the app database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 10](#lab-10--cloud-armor--cdn-group-10) | 10 | Front the service with a Global HTTPS Load Balancer, Cloud Armor WAF and CDN, and watch an XSS probe get blocked | 30–40 min | **Yes** (load balancer, policy) | None (custom domain optional: needs DNS) |
| [Lab 11](#lab-11--storage-filesystem--image-registry-group-11) | 11 | Create a versioned GCS bucket, mount it with GCS Fuse, and prove writes through the mount land in the bucket | 20–30 min | Low (bucket storage) | None (AR CMEK changes project KMS state) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Find the app's database and credentials, add env-var aliases for them, and run an automatic password rotation end to end | 30–40 min | Low | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own job after the built-in `db-init` and `admin-bootstrap` jobs, and schedule a job that checks Infisical's status | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read Infisical's TCP startup probe and disabled liveness probe, create an uptime check and a custom alert policy | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | See which Redis variables reach Infisical, and why `redis_auth` needs `redis_host` on this module | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Infisical from the RAD platform, check its first administrator, sign in, and locate
  every resource it provisions.
- Say where Infisical's encryption key lives, why it survives every redeploy, and what would
  make it change.
- Change runtime, networking, secrets, backup, CI/CD, storage, database, job, observability,
  Redis and security settings through the platform, and verify each change by reading the
  deployed resource back.
- Operate, monitor, troubleshoot and safely tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, Cloud SQL, the NFS server that also hosts Redis, Artifact
  Registry, and shared service accounts this module depends on). You do not need to deploy this
  yourself first — the platform automatically detects whether it already exists in the target
  project and provisions it before this module if not (see Task 1).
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
```

Task 1 adds `SERVICE`, `SERVICE_URL`, `DB_SECRET`, `ENC_SECRET` and `ADMIN_SECRET`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Infisical (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`. Set `admin_email` (Group 3) to an address you own (`<your-admin-email>`) — it becomes the first administrator's login. Keep every other default and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform generates the encryption key, the auth secret and the administrator password
   into Secret Manager, builds the Infisical image with Cloud Build, creates the database and
   its password secret, runs the `db-init` job (it creates the role and database and grants the
   schema), and starts the service. Infisical runs its own schema migrations when the server
   starts. The server also creates the first administrator itself while it starts. The
   `admin-bootstrap` job does the same from outside; it is **created but not run**, because on Cloud
   Run init jobs finish before the service exists. First deploys take roughly **25–40 minutes** (Cloud SQL
   and the image build dominate; both are skipped when `Services_GCP` already provides the
   database and the image is cached).

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~infisical" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   ENC_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~infisical-encryption-key" --format="value(name)" --limit=1)
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~infisical-admin-password" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   echo "Encryption key secret: $ENC_SECRET"; echo "Admin password secret: $ADMIN_SECRET"
   ```

   The three Infisical secrets are named `secret-<tenant prefix>-infisical-…` (tenant prefix plus
   application name), not after `$SERVICE`, which is why they are found by suffix.

The baseline with defaults: 1 vCPU / 2 GiB, **scale to zero** and up to three instances
(`min_instance_count = 0`, `max_instance_count = 3`, `cpu_always_allocated = false`), the
database reached through the Cloud SQL socket (`enable_cloudsql_volume = true`), Redis on the
shared NFS server (`enable_redis = true`, `redis_host = ""`), ingress open to `all`, a TCP startup
probe on port 8080 and no liveness probe, `SITE_URL` set to the service's own `run.app` address,
one bucket `gcs-$SERVICE-data` from `storage_buckets` (Infisical does not write to it), and the
foundation's backups bucket `gcs-$SERVICE-backups`.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. Select an existing project on the RAD platform or enter the ID of an external GCP project. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm the server is up:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/status"
   curl -s "$SERVICE_URL/api/status"; echo
   ```

   `/api/status` is Infisical's unauthenticated status endpoint; expect `200` and a short JSON
   body. The first request after an idle period pays a cold start (the service scales to zero).
   The startup probe does not call this path — it is a TCP check on port 8080 (Lab 14 explains
   why).

2. **Check that the administrator exists.** The server creates the first administrator itself while
   it starts, with `admin_email`, the generated password and the organisation `admin_organization`
   (default `Default Organization`):

   ```bash
   curl -s "$SERVICE_URL/api/v1/admin/config" | grep -o '"initialized":[a-z]*'     # "initialized":true
   gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"admin-bootstrap\"" \
     --project="$PROJECT" --limit=5 --format="value(textPayload)"     # [admin-bootstrap] instance is initialized
   ```

   If it still says `false` some minutes after the first start, run the job that does the same from
   outside. It is safe to repeat (`--ignore-if-bootstrapped`):

   ```bash
   gcloud run jobs execute "$SERVICE-admin-bootstrap" --project="$PROJECT" --region="$REGION" --wait
   ```

3. **Sign in.** Read the generated password and open the URL:

   ```bash
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"; echo
   echo "$SERVICE_URL"
   ```

   Sign in with `admin_email` and that password, and change the password in your user settings.
   The secret is only the *bootstrap* value: changing it later does not change the account.

4. **Check what the start-up wiring gave Infisical:**

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.spec.containers[0].env)" \
     | grep -A3 -E "name: (ENCRYPTION_KEY|AUTH_SECRET|SITE_URL|HOST|DB_HOST|DB_NAME|DB_USER|REDIS_URL|REDIS_HOST)$"
   ```

   Expected: `ENCRYPTION_KEY`, `AUTH_SECRET` and `DB_PASSWORD` are secret references (no value
   in the service description); `SITE_URL` is `https://$SERVICE-<project-number>.<region>.run.app`;
   `HOST` is `0.0.0.0`; `DB_HOST` is the `/cloudsql/<project>:<region>:<instance>` socket
   directory, so the start-up script builds `DB_CONNECTION_URI` with `?host=<socket>&sslmode=disable`;
   `REDIS_URL` is `redis://<NFS server IP>:6379`. `DB_NAME` and `DB_USER` are the service name
   (hyphens as underscores), not `infisical`.

*App health on this module: the 2026-08-15 test record. The creation of the administrator is described from the module's script, not from a recorded
run.*

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Infisical as its own least-privilege service account inside a shared project.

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
resource_labels              = { environment = "lab", team = "security" } # lowercase keys/values
dedicated_service_account_id = "infisical-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: infisical-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~infisical-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Infisical still works under the new identity (its encryption key, auth secret and DB are reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/status"   # expect 200
```

*Verified on `App_CloudRun`, which calls the same Foundation code; not re-run on Infisical.*

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- Read the secret's IAM policy to see the per-secret grant:
  `gcloud secrets get-iam-policy "$ENC_SECRET" --project="$PROJECT"`. That grant is what
  lets the new identity read the encryption key; without it the revision cannot start.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves Infisical back to the shared account.
- The dedicated account and its project roles **are deleted on destroy** (it is app-scoped); the
  tenant-shared account is not.
- `support_users` are real IAM grants on the project, not just email recipients.
- The tenant-shared account can read **this app's encryption key**. For a secrets manager that
  is the strongest reason to run it as a dedicated account, and the fence is what stops the
  shared account reading the key at all.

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
| `application_name` | `"infisical"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and Secret Manager secrets. Must be lowercase and contain no spaces. (e.g., 'infisical', 'infisical-prod') |
| `display_name` | `"Infisical"` | Yes | Human-readable name for the application. Shown in the platform UI, Cloud Run console, and monitoring dashboards. (e.g., 'Infisical CMS', 'Infisical Production') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. Populates the Cloud Run service description field and platform documentation. (e.g., 'Infisical - Open Source Headless CMS and Backend-as-a-Service') |
| `application_version` | `"latest"` | Yes | Version tag applied to the container image and used for deployment tracking. Increment this value to trigger a new image build and revision. (e.g., 'latest', 'latest') |
| `site_url` | `""` | Yes | Public URL of the Infisical instance (e.g. 'https://secrets.example.com'). Used for invite/email links, CORS, and as the target for the admin-bootstrap CLI job. Defaults to this service's own deterministic Cloud Run URL if left empty. |
| `admin_email` | `"<your-admin-email>"` | Yes | Email address for the bootstrapped first super-admin account. |
| `admin_organization` | `"Default Organization"` | Yes | Organization name created for the bootstrapped first super-admin account. |

#### Step 1 — Configure

`application_display_name`/`application_description` in the reference lab are hidden group-0
fields here; this module's visible equivalents are `display_name` and `description`.

```hcl
display_name        = "Infisical (lab)"                  # free text, safe to change any time
description         = "Secrets manager — module lab walkthrough"
application_version = "v0.162.10"   # an exact release tag; this is the one `latest` already builds
admin_organization  = "Lab Organization"
```

`application_version` feeds the build argument `INFISICAL_VERSION` (the `FROM` tag); `latest`
is translated to the pinned `v0.162.10`, so the module never builds an arbitrary latest release.
Changing the value from `latest` to the exact tag builds the same Infisical release under a
tag you can read, and forces a new revision.

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build (~3–5 min) and creates a new revision; the name fields update the service in place. Nothing is destroyed.

#### Step 3 — Verify

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/infisical:v0.162.10 (or its @sha256 digest)
# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
# The build that produced it, and its INFISICAL_VERSION argument
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
# Infisical still answers, with the same data: sign in again as the administrator
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/status"
```

`admin_organization` is read only by the `admin-bootstrap` job. On an instance that is already
bootstrapped the job skips (`--ignore-if-bootstrapped`), so this change alters the job's
environment and nothing in Infisical; rename the organisation in the Infisical UI instead.

*Verified on `App_CloudRun`, which calls the same Foundation code; not re-run on Infisical.*

#### Explore further

- Re-apply with the *same* version: no new build or revision is created — a rebuild needs a version change.
- `site_url` (also Group 3) sets `SITE_URL`, which Infisical uses for links in emails and invites
  and for CORS, and which the bootstrap job calls. Empty means the service's own `run.app` URL,
  computed from the project number and region. Set it only when users reach Infisical somewhere
  else (a load balancer or custom domain, Lab 10).
- `admin_email` behaves like `admin_organization`: it is used once, by the bootstrap.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the form does not warn. Both are embedded in every resource name — including the encryption-key secret. A change creates a brand-new service, database and **a new encryption key**, and orphans or destroys the old ones.
- **Do not move to an older Infisical release** than the one running: Infisical migrates its schema at start-up, and rolling the revision back does not roll the schema back. Take a backup (Lab 7) and keep a copy of the encryption key before an upgrade.
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check rejects names that are too long.

#### Revert

Restore `display_name = "Infisical"` and the default description. Leave `application_version` at the exact tag (it builds the same release as `latest`), or set it back to `latest`, which triggers another build of the same release.

---


---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Infisical correctly, remove cold starts, control which Infisical release is
> built, and roll out safely with traffic splitting.

**You will:** raise CPU/memory · keep a warm instance · read the build configuration · tag and
split traffic between revisions · see which runtime fields are live.
**Time:** 30–40 min · **Cost:** yes — `min_instance_count = 1` with always-allocated CPU bills
an instance around the clock (roughly an extra US$40 a month at 1 vCPU) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only (secrets, storage, IAM) without deploying the Infisical application container. Useful for staged rollouts or infrastructure-first workflows. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Use 'custom' (default) to build a modified Infisical image from source using Cloud Build (including configuration scripts), or 'prebuilt' to deploy the official image directly. (e.g., 'prebuilt' or 'custom') |
| `container_image` | `""` | Yes | Full URI of the container image to deploy to Cloud Run. When container_image_source is 'custom', leave blank to use the built-in Infisical image. Override when deploying a custom or mirrored image. (e.g., 'us-docker.pkg.dev/my-project/my-repo/infisical:latest') |
| `container_build_config` | see `variables.tf` | Yes | Build configuration for Cloud Build when container_image_source is 'custom'. Specifies the Dockerfile location, build context, build arguments, and target Artifact Registry repository. Set enabled = false to skip the build step. Example: &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = "infisical", build_args = &#123;}, artifact_repo_name = "" }. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. Specified in millicores (e.g., '1000m' = 1 vCPU) or whole numbers (e.g., '2'). Infisical requires a minimum of 1 vCPU for reliable operation. (e.g., '2000m') |
| `memory_limit` | `"2Gi"` | Yes | Memory limit allocated to each container instance. Specified in Mi or Gi (e.g., '512Mi', '2Gi'). Infisical (Next.js 16) requires a minimum of 2Gi — 512Mi causes OOM crashes at startup. (e.g., '2Gi') |
| `cpu_always_allocated` | `false` | Yes | When true, CPU is allocated at all times (cpu_idle=false, instance-based billing). Defaulted to false (request-based billing): Infisical serves surveys and its dashboard on request; its response pipeline (notification emails, webhooks, integrations) only runs after a survey response. Set true if you run live surveys that need real-time notifications/webhooks delivered without waiting for the next request to wake the instance. |
| `min_instance_count` | `0` | Yes | Minimum number of Cloud Run container instances to keep running at all times. Set to 0 to enable scale-to-zero (instances shut down when idle, reducing cost). Set to 1 or more to eliminate cold starts. (e.g., 0, 1) |
| `max_instance_count` | `3` | Yes | Maximum number of Cloud Run container instances allowed to run concurrently. Acts as a cost ceiling and prevents runaway scaling. Safe above 1 for Infisical — migrations use a distributed Postgres advisory lock and auth is JWT-based (no sticky in-memory session state). Must be greater than or equal to min_instance_count. (e.g., 8, 20) |
| `container_port` | `8080` | Yes | TCP port that the Infisical application listens on inside the container. Cloud Run routes incoming HTTP traffic to this port. Must match the port Infisical binds to. Defaults to 3000. (e.g., 3000) |
| `execution_environment` | `"gen2"` | Yes | `gen2` is required for NFS and GCS Fuse; `gen1` with either is rejected at plan. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds that Cloud Run allows for a single request to complete before returning a 504 timeout. Increase for long-running Infisical operations such as large asset uploads or batch processing. Valid range: 0–3600. (e.g., 300) |
| `enable_cloudsql_volume` | `true` | Yes | Mounts the Cloud SQL instance on the Cloud Run service as a volume exposing a Unix domain socket (at the cloudsql_volume_mount_path), enabling secure socket connections to Cloud SQL. Required when the application connects to Cloud SQL via a socket path. Defaults to true: with a direct-IP TCP connection the entrypoint uses sslmode=require, and the current Infisical/Prisma(pg) client now VERIFIES the server cert there, which fails against private-IP Cloud SQL's untrusted CA ('unable to verify the first certificate' — every query 500s). The Auth Proxy socket avoids this (proxy does the mTLS; the app uses sslmode=disable). Disable only for a direct-IP TCP connection you know presents a verifiable cert. |
| `service_annotations` | `{}` | Yes | Custom Kubernetes-style annotations applied to the Cloud Run service resource. Use for advanced Cloud Run configuration not exposed as a first-class Terraform attribute. (e.g., &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. These are in addition to resource_labels and can be used for service-level cost attribution or operational grouping. (e.g., &#123; category = "production", tier = "frontend" }) |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. Each entry assigns a percentage of traffic to a specific revision or the latest revision. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. Example: [&#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 90 }, &#123; type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "app-00002", percent = 10 }]. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for standard HTTP/1.1 (default for most applications) or 'h2c' for HTTP/2 cleartext when the application supports it. (e.g., 'http1' or 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. The application's database configuration must reference this path when using socket-based connections. Only used when enable_cloudsql_volume is true. (e.g., '/cloudsql') |
| `enable_image_mirroring` | `true` | Yes | Mirrors the Infisical container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits and improve pull reliability in production environments. Disable only if the image is already available in a private registry. |

#### Step 1 — Configure

```hcl
cpu_limit            = "2000m"   # 2 vCPU
memory_limit         = "4Gi"     # never below 2Gi: Infisical's Next.js build OOMs at 512Mi
min_instance_count   = 1         # no cold starts for CLI/SDK clients fetching secrets
max_instance_count   = 3         # safe above 1: migrations take a Postgres advisory lock, auth is JWT
timeout_seconds      = 300
service_labels       = { tier = "secrets" }
service_annotations  = { "lab/owner" = "<your-email>" }
container_build_config = {
  enabled    = true
  build_args = { INFISICAL_VERSION = "v0.162.10" }   # merged with the module's own build arguments
}
```

`cpu_always_allocated` stays `false`: Infisical answers requests and has no background loop that
this module relies on between requests. (Its description talks about "surveys" and "survey
responses" — text copied from another module; it does not describe Infisical.)

**`container_build_config`** is live on this module. The foundation starts from the Infisical
application's own build settings (Dockerfile `Dockerfile`, context the Infisical scripts folder,
`INFISICAL_VERSION` from `application_version`) and merges what you set on top, then adds
`APP_VERSION`. Setting `enabled = false` skips the build, so the service keeps the last image.

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**; the build argument change
re-runs Cloud Build only if the resolved build inputs changed. About 3–8 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/status"
```

Expected: `cpu: 2000m` (or `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '3'`,
`cpu-throttling: 'true'` (request-based CPU), plus your label and annotation. With an instance
kept warm, a request after 20 idle minutes should not pay a cold start.

*Verified on `App_CloudRun`, which calls the same Foundation code; not re-run on Infisical.*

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
  REVISION entry without `revision`, fail the plan. Split only between revisions of the **same**
  Infisical release — two releases share one database schema.
- Try `min_instance_count = 3` with `max_instance_count = 2` to see the plan-time validation.

#### Watch out for

- `memory_limit` below 2 GiB: the variable's own guidance is that 512Mi crashes Infisical at start-up.
- `container_port` must stay `8080` — Infisical's default listen port. The description says
  "Defaults to 3000"; the default really is 8080, and Cloud Run sets `PORT` from it.
- **`container_image_source = "prebuilt"` breaks the database connection.** It deploys
  `infisical/infisical` without the module's start-up script, so nothing builds
  `DB_CONNECTION_URI` from the platform's discrete `DB_*` variables. Keep `custom`.
- `min_instance_count = 1` is what makes the uptime check in Lab 14 possible; returning to 0
  removes it.

#### Revert

```hcl
cpu_limit              = "1000m"
memory_limit           = "2Gi"
min_instance_count     = 0
max_instance_count     = 3
timeout_seconds        = 300
traffic_split          = []
service_labels         = {}
service_annotations    = {}
container_build_config = { enabled = true }
```

Reverting creates one more revision and stops the always-on instance.

---


---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Infisical's `run.app` URL, and understand what
> Google sign-in (IAP) in front of a secrets API does to its machine clients.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the
Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | `all`, `internal`, `internal-and-cloud-load-balancing`. Forced to the last when Cloud Armor/CDN is on (Lab 10). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | `PRIVATE_RANGES_ONLY` or `ALL_TRAFFIC` through the VPC (and its Cloud NAT). |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access the Infisical application. Uses Cloud Run's native IAP integration — no load balancer required. When enabled, configure iap_authorized_users and iap_authorized_groups to grant access. Recommended for internal or admin-facing deployments. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access to the application through IAP. Only applies when enable_iap is true. Use the format 'user:email@example.com' or 'serviceAccount:sa@project.iam.gserviceaccount.com'. Users must have a Google account. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access to the application through IAP. Only applies when enable_iap is true. Use the format 'group:name@example.com'. Preferred over individual users for team-level access management. At least one of iap_authorized_users or iap_authorized_groups must be specified when IAP is enabled. (e.g., ['group:engineering@example.com']) |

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
curl -s "$SERVICE_URL/api/status" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

While ingress is `internal`, the `admin-bootstrap` job and any CLI or SDK outside the VPC can no
longer reach `SITE_URL` either. Then set `ingress_settings = "all"` again and confirm
`/api/status` returns 200.

*Verified on `App_CloudRun`, which calls the same Foundation code; not re-run on Infisical.*

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/status"`
  now returns **403**, while a browser signed in as an authorised user reaches the Infisical sign-in page.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Infisical reachable by
  nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Infisical's outbound calls (SMTP, secret-sync
  integrations) through Cloud NAT. Check the service still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; Infisical's own 404 =
  wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a sign-in in front of Infisical; Infisical still requires its own login behind it.
- **IAP blocks the clients a secrets manager exists for.** The Infisical CLI, SDKs and Kubernetes
  operator authenticate with Infisical tokens, not Google identities, so behind IAP they receive
  the 403 too — and so does the `admin-bootstrap` job. Use IAP only for a deployment that people
  reach in a browser; restrict machine access with ingress or Cloud Armor (Lab 10) instead.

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

> **Objective:** deliver configuration and credentials to the container the right way, and see the module protect a credential you put in the wrong place.

**You will:** add plain environment variables · reference an existing Secret Manager secret · watch a credential-named plain variable get converted into a secret · add a custom service annotation and service labels.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** create one secret (Step 1).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | see `variables.tf` | Yes | Plain-text environment variables injected into the Cloud Run revision at runtime. Use for non-sensitive Infisical configuration such as SMTP settings, feature flags, or API endpoints. For sensitive values use secret_environment_variables instead. (e.g., &#123; EMAIL_SMTP_HOST = "smtp.example.com", EMAIL_SMTP_PORT = "587" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables into the Cloud Run revision. Map of environment variable name to Secret Manager secret name. The secret value is resolved at runtime; the plaintext is never stored in Terraform state. (e.g., &#123; API_KEY = "my-api-key-secret", DB_PASSWORD = "infisical-db-password" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Configures a Pub/Sub notification to alert when rotation is due. Specified as a duration in seconds with an 's' suffix. Set to null to disable rotation notifications. (e.g., '2592000s' for 30 days, '7776000s' for 90 days) |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created or updated before proceeding with dependent operations. Allows Secret Manager global replication to complete before the application attempts to read the secret value. Increase if deployments fail with secret not found errors. Valid range: 0–300. (e.g., 30) |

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

**Where the encryption key lives.** `ENCRYPTION_KEY` is a 16-byte random value (32 hex
characters) that Terraform generates once and writes to the secret `$ENC_SECRET`; the revision
references it like `API_KEY` above:

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A4 -E "name: (ENCRYPTION_KEY|AUTH_SECRET)$"
gcloud secrets versions list "$ENC_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"
```

Expect both as `secretKeyRef`s and a single version of the key, created at the first deploy.
The value is also held in the Terraform state. It survives every **Update**, new revision,
scale-to-zero and image rebuild, because the generator has no inputs that change; it is replaced
only if the generator itself is replaced — a destroy, or a change of `application_name` or
`tenant_id`. Infisical encrypts every stored secret with this key, so the rows in PostgreSQL
are only readable together with it.

*Verified on `App_CloudRun`, which calls the same Foundation code; not re-run on Infisical.*

#### Explore further

- Reference a secret that does not exist (`{ MISSING = "no-such-secret" }`) and read the failure — referenced secrets must exist before deployment.
- Change `secret_rotation_period` to `"604800s"` (7 days) and check `gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Try `"604800"` without the `s` to see the plan-time format check.
- Name a variable `SMTP_PASSWORD_SECRET_NAME`: names like `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` and `*_PUBLIC_KEY` are deliberately left as plain text.

#### Watch out for

- A `run.googleapis.com/…` key in `service_annotations` fails the apply — those are system annotations.
- Secret values are read at **instance start**; adding a new secret version does not reach running instances until a new instance starts.
- `secret_rotation_period` only schedules a notification. Without `enable_auto_password_rotation` (Lab 12) nothing is rotated. It does not apply to the encryption key, which is created by the Infisical configuration, not by this setting.
- **Never add a new version to `$ENC_SECRET` or override `ENCRYPTION_KEY` with `secret_environment_variables`.** A different key does not re-encrypt anything; Infisical simply cannot decrypt the secrets it already holds. `AUTH_SECRET` is less dangerous — replacing it signs everyone out.
- Out of the box Infisical sends no email. Its mail settings go into `environment_variables`: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME` and `SMTP_FROM_ADDRESS`, with `SMTP_PASSWORD` in `secret_environment_variables` (names from Infisical's own example file, not tested here). The hidden `smtp_*` inputs are not used.

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** schedule database backups, take one on demand, and know how to restore one.

**You will:** change the backup schedule and retention · run an on-demand backup and find the file · see how a restore works, and which key it needs.
**Time:** 20–30 min · **Cost:** low (bucket storage) · **Prerequisites / external setup:** none. A restore (Step 4) needs a second deployment.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression defining when the automated database and NFS backup job runs. Uses standard Unix cron format in UTC. Leave empty to disable scheduled backups. (e.g., '0 2 * * *' for daily at 02:00 UTC, '0 */6 * * *' for every 6 hours) |
| `backup_retention_days` | `7` | Yes | Days the backup job keeps its archives in `gcs-$SERVICE-backups`: after a new backup is complete it removes older ones and keeps the newest three. Not a bucket lifecycle rule. |
| `enable_backup_import` | `false` | **No** | Runs the job `$SERVICE-backup-import` during the apply, restoring `backup_file` into an **empty** database. It refuses a database that already has tables. |
| `backup_source` | `"gcs"` | **No** | Source system from which the backup file is retrieved for import. Use 'gcs' to import from a Cloud Storage path, or 'gdrive' to import from a Google Drive file ID. GCS is recommended for production due to better security and performance. Only used when enable_backup_import is true. |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`: a file name in the backups bucket, or the file ID when `backup_source = "gdrive"`. |
| `backup_format` | `"sql"` | Yes | Format of the backup file to be imported. Use 'auto' to detect the format automatically from the file extension. For GCS sources, all formats are supported. For Google Drive sources, use 'sql', 'tar', or 'zip'. Only used when enable_backup_import is true. (e.g., 'sql', 'gz', 'tar') |

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Step 2 — Apply

**Update**. Updates the Cloud Scheduler job and the backup job's retention setting (~2 min).

#### Step 3 — Verify

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"
```

Expect the new schedule, a single lifecycle rule that only clears `unfinished-backups/` after 2 days
(the 21 days are applied by the backup job: from its next run it removes archives in `backups/`
older than that and keeps the newest three), and a new `backup-<time>.tar.gz`.

*Schedule, retention and export verified on `Odoo_CloudRun`, Group 7; not re-run on Infisical.*

#### Step 4 — A restore, if you need one

A backup made by this module holds the database. The secret values in it are encrypted. A backup can only be restored into an **empty** database; on a site that already has data the import stops and changes nothing. So restore into a new deployment, and keep the old one until you have checked the result.

**The key is not in the backup.** Infisical stores every secret value under the key `ENCRYPTION_KEY`. The new site has to get it at its **first** deployment; on a site that exists the setting changes nothing. With another key the import stops before it changes anything. The output `data_key_secrets` of the old deployment names the secret; read the value with `gcloud secrets versions access latest --secret="<name>" --project="$PROJECT"`.

1. Find the newest backup file: `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Create a second deployment with **another `application_name`**, the `application_version` of the old
   site and `deploy_application = false`. This makes the empty database and the backups bucket, but does
   not start Infisical.
   Give it the old key now:

   ```hcl
   restore_data_keys = { ENCRYPTION_KEY = "<the old key>" }
   ```

3. Copy the file from bucket to bucket (that way it keeps its note about the key). `<NEW_SERVICE>` is the service name of the new
   deployment:
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Update the new deployment. The job `<NEW_SERVICE>-backup-import` restores the backup before Infisical starts:

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Sign in with an account of the **old** site, and **open a secret's value**: reading a value is what proves that the key and the data match. The old site's
   passwords apply, the administrator's too; the password in the new site's secret does not.
6. Set `enable_backup_import = false` and update once more. The restored data stays.

*These steps are read from the code; the restore was not run on Infisical.*

#### Explore further

- Download the export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) and list what is inside (`tar tzf <file>`): `database.sql`.
- Trigger the scheduled path instead of the job: `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Back up the key with the data.** A dump holds encrypted values only. Copy the key somewhere
  you control, outside this project, whenever you take a backup you might restore elsewhere:
  `gcloud secrets versions access latest --secret="$ENC_SECRET" --project="$PROJECT"`. An
  import into another Infisical deployment stops unless that deployment was made with the same key.

#### Watch out for

- An import never replaces the data of a running site: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Set `enable_backup_import = false` and update again.
- **The key goes with the deployment.** Destroying the deployment deletes `$ENC_SECRET`, and a
  fresh deployment of the same name first deletes any leftover secret of that name and then
  generates a **new** key. A dump kept from the old deployment is then unreadable without the
  copy of the key you made above.
- `backup_file` is a filename, not a URI. A wrong name fails the import job, and the apply with it.
- An import that fails with `password authentication failed` usually means the database password and secret have diverged (see Lab 12, `database_password_length`); re-run `$SERVICE-db-create`.
- `backup_uri` does nothing on this module: the import reads only `backup_file`.

#### Revert

```hcl
enable_backup_import  = false
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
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
| `enable_cicd_trigger` | `false` | Yes | Creates a Cloud Build v2 GitHub connection and a push trigger. Needs `github_repository_url` (plan-time check) and a token or an existing stored token. |
| `github_repository_url` | `""` | Yes | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | GitHub Personal Access Token (PAT) used to authenticate Cloud Build to the GitHub repository. Required when enable_cicd_trigger is true. To generate: GitHub Settings → Developer settings → Personal access tokens → Generate new token (classic). Required scopes: repo, admin:repo_hook, workflow, read:user, user:email, read:org. Mutually exclusive with github_app_installation_id. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App, used as an alternative to a Personal Access Token for authenticating to GitHub. To locate: GitHub Settings → Applications → Configure Google Cloud Build → copy the ID from the URL (e.g., .../installations/12345678). Mutually exclusive with github_token. Preferred for organisation-level repositories. |
| `cicd_trigger_config` | see `variables.tf` | Yes | `branch_pattern`, `included_files`, `ignored_files`, `trigger_name`, `description`, `substitutions`. |
| `enable_cloud_deploy` | `false` | **No** | Switches the CI/CD pipeline from direct Cloud Build deployments to a managed Google Cloud Deploy pipeline with defined promotion stages. Enables controlled progressive delivery with optional approvals between stages. When enabled, Cloud Build creates a Cloud Deploy release deploying to dev automatically; promote to staging and prod via the Cloud Console or 'gcloud deploy releases promote'. Requires enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of promotion stages for the Cloud Deploy delivery pipeline. Each stage creates a Cloud Deploy target and associated Cloud Run service. Stage names become Skaffold profile names and must be unique. Set require_approval = true to enforce manual sign-off before promotion. Only used when enable_cloud_deploy is true. Default pipeline: dev → staging → prod (prod requires approval). Example: [&#123; name = "dev", require_approval = false, auto_promote = true }, &#123; name = "prod", require_approval = true }]. Removing a stage from the list deletes the database and the buckets of that stage. |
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

*Verified on `App_CloudRun`, which calls the same Foundation code; not re-run on Infisical.*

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

> **Objective:** run your own ordered SQL scripts against the app database as part of a deployment.

**You will:** stage two interdependent scripts in a bucket · run them through the module's job · prove they ran in lexicographic order with the app user's privileges.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket holding your `.sql` files — this lab uses the bucket from Lab 11 (`gcs-$SERVICE-assets`); create it with Lab 11 Step 1 first if you have not, or use any bucket in the project.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs job `$SERVICE-custom-sql`, executing every `.sql` under the path in lexicographic order. Requires a bucket, a path and a database (plan-time checks). |
| `custom_sql_scripts_bucket` | `""` | Yes | Name of the GCS bucket containing the SQL scripts to execute against the database (without the gs:// prefix). The Cloud Run service account must have read access to this bucket. Required when enable_custom_sql_scripts is true. (e.g., 'my-sql-scripts-bucket') |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket from which SQL scripts are synchronised and executed. All .sql files found under this prefix are run in lexicographic order. Name scripts with numeric prefixes to control execution order (e.g., '001_schema.sql', '002_data.sql'). Required when enable_custom_sql_scripts is true. (e.g., 'scripts/init/', 'migrations/v2/') |
| `custom_sql_scripts_use_root` | `false` | Yes | `true` runs as the instance's root user instead of the app user. |

#### Step 1 — Configure

Stage two scripts where the second depends on the first, so the wrong order would fail loudly:

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-assets/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-assets"   # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sqlscripts"
custom_sql_scripts_use_root = false                    # prove the app user has enough privilege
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

Expect `Found 2 SQL script(s)`, then `01-create.sql` → `CREATE TABLE` before `02-insert.sql` → `INSERT 0 1`, and no `relation does not exist`.

*Verified on `Odoo_CloudRun` and, end to end on the non-staged path, on `Authentik_CloudRun` (2026-08-15 Cloud Run test, module 7); not re-run on Infisical.*

#### Explore further

- Add `03-grant.sql` with `CREATE EXTENSION IF NOT EXISTS pg_trgm;` and re-run with `use_root = false`, then `true`, to see which statements need the root user.
- Set `enable_custom_sql_scripts = true` with an empty path and read the plan-time error (an empty prefix would silently run nothing).

#### Watch out for

- Every `.sql` under the prefix runs, on every apply where the job executes — write idempotent scripts (`IF NOT EXISTS`).
- `use_root = true` runs arbitrary SQL with instance-wide privileges on a **shared** instance.
- Keep your scripts in tables of your own. Infisical's tables hold encrypted values and are
  managed by its migrations; writing to them by SQL bypasses its encryption.

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket/path; apply. Delete the staged files: `gcloud storage rm "gs://gcs-$SERVICE-assets/sqlscripts/**"`. The `lab_order` table stays in the database.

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
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/status"   # expect 200
curl -s -o /dev/null -w "direct run.app: %{http_code}\n" "$SERVICE_URL/"   # expect 404 (ingress)
```

Then test the WAF. Allow **5–10 minutes after the apply** for rules to take effect:

```bash
curl -s -o /dev/null -w "XSS:  %{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E"   # expect 403
curl -s -o /dev/null -w "SQLi: %{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27%3D%271"          # expect 403
curl -s -o /dev/null -w "OK:   %{http_code}\n" "https://$LB_HOST/"                                        # expect 200
```

A 200 from `/api/status` through the LB proves LB → Cloud Armor → serverless NEG → Cloud Run;
signing in at `https://$LB_HOST/` proves the database too. Backend health checks are not supported
for serverless NEGs, so the HTTP response is the only signal.

**Point Infisical at its new address.** `SITE_URL` still names the `run.app` URL, which the load
balancer has just closed. Set `site_url = "https://<LB_HOST>"` (the nip.io host, or your custom
domain) in a second update so that links, CORS and the `admin-bootstrap` job use the address
users actually reach.

*Verified on `App_CloudRun`, which calls the same Foundation code; not re-run on Infisical.*

#### Explore further

- `curl -sI "http://$LB_HOST/"` returns a redirect to `https://$LB_HOST/` — host-preserving. Calling by bare IP gives a certificate mismatch; always use the nip.io host.
- The WAF rules inspect request bodies and query strings. Infisical's API carries arbitrary secret values, so a value that looks like an attack string could be blocked; this was not measured on Infisical — watch Cloud Armor logs for `403`s from real clients.
- Fetch the same static asset twice and look for an `Age` header to see CDN caching. Do not rely on CDN for API responses; responses that carry secrets must not be cached.

#### Watch out for

- Do not leave a request to the direct `run.app` URL as your health signal — it is closed by design once the LB is on.
- A custom domain's certificate stays `PROVISIONING` until its DNS A record points at `$LB_IP`.
- Never put `0.0.0.0/0` in `admin_ip_ranges`; it exempts everyone from the WAF.

#### Revert

```hcl
enable_cdn         = false
enable_cloud_armor = false
admin_ip_ranges    = []
site_url           = ""      # back to the run.app URL
```

The LB, certificate, IP and policy are destroyed and ingress returns to your `ingress_settings` value (`all`), reopening the `run.app` URL. If you used a custom domain, remove its DNS record yourself.

---


---

### Lab 11 — Storage, Filesystem & Image Registry (Group 11)

> **Objective:** provision an application bucket, mount it into the container with GCS Fuse, and prove writes through the mount land in the bucket.

**You will:** create a versioned bucket · mount it at a path · write through the mount from a job and read the object with `gcloud` · see which registry settings apply on a foundation.
**Time:** 20–30 min · **Cost:** low (bucket storage) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Master switch for `storage_buckets`. |
| `storage_buckets` | see `variables.tf` | **No** | List of GCS buckets to provision for the application. Each entry defines a bucket with a name suffix (appended to the project and app name), storage class, versioning, lifecycle rules, and access controls. Only used when create_cloud_storage is true. Example: [&#123; name_suffix = "data", location = "US", storage_class = "STANDARD", force_destroy = true, versioning_enabled = false, public_access_prevention = "enforced" }]. |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes inside the container using GCS Fuse. Each entry specifies the bucket name, container mount path, and optional mount options. Requires gen2 execution environment. Example: [&#123; name = "assets", bucket_name = "my-assets-bucket", mount_path = "/infisical/uploads", readonly = false }]. |
| `manage_storage_kms_iam` | `false` | **No** | Creates the project CMEK key ring/`storage-key` if absent and grants the service account encrypt/decrypt on it. |
| `enable_artifact_registry_cmek` | `false` | **No** | Creates an Artifact Registry KMS key and grants the registry service identity. **[External]** in the sense that it changes project KMS state. |

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix        = "assets"            # bucket gcs-$SERVICE-assets
  versioning_enabled = true
}]
gcs_volumes = [{
  name       = "assets"                    # same as name_suffix, so bucket_name can be left empty
  mount_path = "/mnt/assets"
}]
cron_jobs = [{                             # a paused probe job that writes through the mount
  name              = "gcs-probe"
  schedule          = "0 0 1 1 *"
  paused            = true
  image             = "busybox:1.36"
  command           = ["sh", "-c"]
  args              = ["date > /mnt/assets/written-by-job.txt; ls -l /mnt/assets"]
  mount_gcs_volumes = ["assets"]
}]
```

#### Step 2 — Apply

**Update**. Creates the bucket and its IAM grants, a new revision with the Fuse mount, and the probe job (~3 min).

#### Step 3 — Verify

```bash
# The bucket exists with the derived app-scoped name and versioning on
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" --format=yaml | grep -iE "^name|versioning|public_access|uniform"

# The revision mounts it
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -B2 -A4 "gcs-$SERVICE-assets"

# Write through the mount, then read the object directly from the bucket
gcloud run jobs execute "$SERVICE-gcs-probe" --project="$PROJECT" --region="$REGION" --wait
gcloud storage cat "gs://gcs-$SERVICE-assets/written-by-job.txt"     # expect the job's timestamp
```

*Verified on `App_CloudRun`, which calls the same Foundation code; not re-run on Infisical.*

#### Explore further

- Upload a file with `gcloud storage cp` and re-run the job: it appears in the job's `ls` output — the mount sees objects written by other clients.
- Set `readonly = true` on the volume and re-run the job: the write fails.
- Add `manage_storage_kms_iam = true` and check the key ring: `gcloud kms keys list --keyring="$PROJECT-cmek-keyring" --location="$REGION" --project="$PROJECT"`.

#### Watch out for

- **`storage_buckets` is not update-safe.** Removing or renaming an entry destroys that bucket, and with `force_destroy = true` (the default) its contents go with it. Set `force_destroy = false` for data you must keep.
- A `gcs_volumes` entry whose `name` matches no `name_suffix` and has no `bucket_name` mounts nothing useful. Never hand-build a bucket name from the tenant prefix — buckets are app-scoped (`gcs-$SERVICE-…`).
- GCS Fuse has no POSIX locking and higher latency; it suits assets and logs, not databases.
- Infisical itself writes no files. The default `gcs-$SERVICE-data` bucket and any mount you add
  are for your own use; nothing Infisical stores ends up in them.
- On a `Services_GCP` foundation the image is pushed to the **shared** registry, which this module does not manage, so `max_images_to_retain`, `delete_untagged_images` and `image_retention_days` have no effect there. They apply only to the registry the module creates in standalone mode.

#### Revert

Set `gcs_volumes = []` and `cron_jobs = []` first and apply; then set `storage_buckets = []` and apply — the form warns that this destroys `gcs-$SERVICE-assets` and its contents, which is expected here.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** find and use the application's database identity, expose it under the names an app expects, and rotate its password automatically without breaking the app.

**You will:** confirm which variables really name the database · add env-var aliases and compare them with `DB_HOST` · enable automatic password rotation and run it end to end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `db_name` | `"infisical"` | Yes | Name of the PostgreSQL database to create within the Cloud SQL instance. Injected into the Infisical application as the DB_DATABASE environment variable. — renaming requires manual data migration. (e.g., 'infisical', 'infisical_prod') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"infisical"` | Yes | Username of the database user created for the Infisical application. Injected into the application as the DB_USER environment variable. The password is auto-generated, stored in Secret Manager, and injected as DB_PASSWORD. (e.g., 'infisical', 'infisical_svc') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_type` | `"POSTGRES_15"` | **No** | Database type: MYSQL, POSTGRES, SQLSERVER (or specific versions like MYSQL_8_0, POSTGRES_15). (e.g., 'MYSQL' or 'POSTGRES') |
| `database_password_length` | `32` | **No** | Length of the generated password (16–64). Changing it on a running deployment breaks database login — see *Watch out for*. |
| `sql_instance_name` | `""` | **No** | Target a specific instance instead of discovery. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for an inline instance (standalone only). |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job using Cloud Run and Eventarc. When enabled, the database password is rotated on the schedule defined by secret_rotation_period, and the new value is propagated to the application via Secret Manager. Requires secret_rotation_period to be set. |
| `rotation_propagation_delay_sec` | `90` | Yes | Number of seconds to wait after a database password rotation event before restarting the Cloud Run service to pick up the new secret value. Allows Secret Manager replication to complete before the application reconnects. (e.g., 90) |

#### Step 1 — Configure

These alias fields are in Group 0 on this module, so they are hidden on the form; the module
forwards them to the foundation, and this lab shows what they do. Infisical itself reads only
`DB_CONNECTION_URI`, which its start-up script builds from `DB_HOST`, `DB_PORT`, `DB_USER`,
`DB_NAME` and `DB_PASSWORD`.

```hcl
db_host_env_var_name     = "MYAPP_DB_HOST"
db_user_env_var_name     = "MYAPP_DB_USER"
db_name_env_var_name     = "MYAPP_DB_NAME"
db_port_env_var_name     = "MYAPP_DB_PORT"
db_password_env_var_name = "MYAPP_DB_PASSWORD"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Step 2 — Apply

**Update**. Adds the aliases (new revision) and the rotation job, dispatcher service, Eventarc trigger and a dedicated rotator service account (~4 min).

#### Step 3 — Verify

```bash
# Aliases next to the canonical variables
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|MYAPP_"
```

Expect `DB_HOST = /cloudsql/<project>:<region>:<instance>` but `MYAPP_DB_HOST = <private IP>` (equal to `DB_IP`). **They disagree on purpose**: an app wired to the alias connects over TCP to the private IP; one reading `DB_HOST` uses the socket. `MYAPP_DB_PASSWORD` is a secret reference.

Now rotate the password end to end:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/status"
```

Expect `=== Rotation complete. New=… Old=… ===` and a new `ENABLED` version with the previous one `DISABLED` (kept for rollback). Infisical reads the password once, at start-up (the start-up script bakes it into `DB_CONNECTION_URI`), so a running instance keeps the old password until it is replaced. To prove a fresh instance uses the new one, apply an **Update** with a harmless change (e.g. `environment_variables = { ROTATION_CHECK = "1" }`), wait for the new revision and sign in.

This rotates the **database** password only. The encryption key and auth secret are not touched by it, and must not be.

*Verified on `Odoo_CloudRun`, a PostgreSQL module on the same Foundation; not re-run on Infisical.*

#### Explore further

- Set `db_name = "labdb"` and apply: no `labdb` database appears and `DB_NAME` is unchanged. The foundation names the database and user after the service and never reads these values.
- Rotation also runs on its own schedule: `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** It writes a new password to Secret Manager and destroys the old version while the database still holds the old password. Recover by re-running the idempotent database job: `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Use `enable_auto_password_rotation` to change passwords.
- **Keep `database_type` at `POSTGRES_15`.** Unlike some wrappers, this one passes the field through to the foundation, so it really does choose the engine — and the form offers `MYSQL` and `NONE`. Infisical supports PostgreSQL only and its start-up script builds a `postgresql://` URI, so any other value leaves it without a working database.
- `enable_cloudsql_volume = false` (Lab 4) switches to the private IP with `sslmode=require`; the variable's own description records that Infisical's client then rejects the Cloud SQL certificate. Keep the socket.

#### Revert

Set all five `*_env_var_name` fields back to `""` and `enable_auto_password_rotation = false`, then apply. The rotation job, dispatcher, trigger and rotator account are removed; the database keeps the most recent password, which matches the latest secret version.

---

**`db_name` and `db_user` do not name anything.** Both are passed to the Infisical application
configuration and on to the foundation, but the foundation names the database and user after the
service (`$SERVICE` with hyphens as underscores) and never reads these values. They are inert,
whatever their descriptions say about `DB_DATABASE`.

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring jobs around Infisical without losing the
> module's essential `db-init` and `admin-bootstrap` jobs.

**You will:** chain your own job after the built-in jobs · add a nightly job that
checks Infisical's status endpoint · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during or after deployment to initialise the application. Common uses include database schema migrations, seed data loading, and asset compilation. Each job runs sequentially in the order listed unless depends_on_jobs is specified. Set execute_on_apply = true to run the job on every Terraform apply. Example: [&#123; name = "db-migrate", image = "infisical/infisical:latest", command = ["npx", "infisical", "database", "migrate:latest"], execute_on_apply = true }]. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs triggered by Cloud Scheduler. Each entry defines the job container, schedule in cron format, resource limits, and optional NFS or GCS volume mounts. Set paused = true to disable a job without removing it. Example: [&#123; name = "cache-purge", schedule = "0 */4 * * *", image = "infisical/infisical:latest", command = ["npx", "infisical", "cache", "clear"] }]. |

#### Step 1 — Configure

Your jobs run alongside the module's own two. Paths are
relative to the foundation module. Fill in your service URL and the admin-password secret name
(`echo $SERVICE_URL $ADMIN_SECRET`; use the short secret name, the last path segment).

```hcl
initialization_jobs = [
  { # your job, chained after db-init
    name = "lab-marker", description = "Prove a chained init job runs"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["date -u && echo 'lab init job ran after db-init'"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "status-check", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["wget -q -O - <your SERVICE_URL>/api/status && echo"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Step 2 — Apply

Creates `$SERVICE-lab-marker`, `$SERVICE-status-check` and the scheduler trigger, and runs the
`execute_on_apply` jobs in dependency order (`db-init` → `lab-marker`). About 3–5 minutes.

#### Step 3 — Verify

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-status-check-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-status-check-trigger" --location="$REGION" --project="$PROJECT"
gcloud logging read "resource.labels.job_name=\"$SERVICE-status-check\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # the /api/status body
```

Expected: each listed job has a succeeded execution, `lab-marker` completing after `db-init`;
the scheduler is `ENABLED` with your cron, and the manual run logs the status body.
`admin-bootstrap` shows no new execution — it never runs on apply.

*Verified on `App_CloudRun`, which calls the same Foundation code; not re-run on Infisical.*

#### Explore further

- Execute `admin-bootstrap` by hand: on a bootstrapped instance it reports success
  without changing anything (`--ignore-if-bootstrapped`).
- Set `paused = true` on the cron job and re-apply: the scheduler stays, but does not fire.

#### Watch out for

- Jobs you list in `initialization_jobs` run **alongside** the built-in `db-init` and `admin-bootstrap`. A job with the same name **replaces** the built-in one, so it must do the same work.
- A job's `secret_env_vars` takes Secret Manager secret **names**; the example
  `admin-bootstrap` needs the real name of the administrator-password secret.
- Init jobs bypass Infisical's container entrypoint; they are plain containers with your command.

#### Revert

```hcl
initialization_jobs = []   # back to the module's db-init and admin-bootstrap
cron_jobs           = []
```

The `lab-marker` and `status-check` jobs and the scheduler trigger are deleted.

---


---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** understand Infisical's probe choices, get an uptime check that pages you, and add
> your own metric alert.

**You will:** inspect the live probes · create an uptime check on `/api/status` ·
add a request-volume alert.
**Time:** 20 min · **Cost:** small (uptime check; an always-on instance is required — see
below) · **Prerequisites:** `min_instance_count >= 1` (Lab 4) for the uptime check, and
`support_users` (Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe, which determines when the Infisical container is ready to receive traffic after starting. Cloud Run will not route requests to the instance until this probe succeeds. Uses the '/api/status' endpoint which reflects Infisical application and database readiness. Example: &#123; enabled = true, path = "/api/status", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 20, failure_threshold = 10 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe, which periodically checks whether the running Infisical container is healthy. If the probe fails failure_threshold consecutive times, Cloud Run restarts the container. Uses the '/api/status' endpoint which reflects live application status. Example: &#123; enabled = true, path = "/api/status", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | App_CloudRun-standard startup probe configuration passed directly to the Cloud Run service. Controls the service-level startup probe independently of the Infisical-specific `startup_probe` variable (which is passed to Infisical_Common and configures the application container probe). Tune `startup_probe` for Infisical-specific probe behaviour; use this variable only for low-level Cloud Run service probe overrides. Example: &#123; enabled = true, type = "TCP", path = "/", initial_delay_seconds = 0, timeout_seconds = 240, period_seconds = 240, failure_threshold = 1 }. |
| `health_check_config` | see `variables.tf` | Yes | App_CloudRun-standard liveness probe configuration passed directly to the Cloud Run service. Controls the service-level liveness probe independently of the Infisical-specific `liveness_probe` variable (which is passed to Infisical_Common and configures the application container probe). Tune `liveness_probe` for Infisical-specific probe behaviour; use this variable only for low-level Cloud Run service probe overrides. Example: &#123; enabled = true, type = "HTTP", path = "/api/status", initial_delay_seconds = 0, timeout_seconds = 1, period_seconds = 10, failure_threshold = 3 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check that periodically sends HTTP requests to the Infisical application from multiple global locations. Triggers an alert if the endpoint becomes unreachable. The check_interval and timeout values must be specified in seconds with an 's' suffix. Example: &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

#### Step 1 — Configure

The live probes come from `startup_probe` and `liveness_probe`. The startup probe defaults to
**TCP** on port 8080 even though its `path` reads `/api/status`, and the liveness probe is
**disabled**: the module's comments record that `/api/status` returns non-2xx until Infisical
reports full readiness, so an HTTP startup probe never passed and an HTTP liveness probe would
restart a healthy container. Both descriptions still say they use `/api/status`.
`startup_probe_config` and `health_check_config` are not used.

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/api/status", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "infisical-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Step 2 — Apply

Creates the uptime check, its failure alert (when `support_users` is set) and your alert policy,
and rolls a new revision for the instance change. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|tcpSocket|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: a `startupProbe` with `tcpSocket` and no `livenessProbe`; an uptime check
`$SERVICE-uptime-check` on `/api/status` against the service host (or the load-balancer
hostname if Lab 10 is applied); a policy `$SERVICE-infisical-request-volume`. In the Console,
**Monitoring → Uptime checks** shows the check's results from several regions within a few minutes.

*Verified on `App_CloudRun`, which calls the same Foundation code; not re-run on Infisical.*

#### Explore further

- Set `min_instance_count = 0` and re-apply: the uptime check is removed. That is deliberate — a
  check against a scale-to-zero service either reports it down while it sleeps or keeps it warm
  and silently bills it as always-on.
- Edit `startup_probe_config` and watch nothing change on the revision — confirming which fields
  are live.

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself, so
  an external check would fail forever while the service is healthy.
- Do not switch the startup probe to HTTP `/api/status` or enable the HTTP liveness probe without
  testing it on a lab deployment first: the module's recorded reason for TCP is that the HTTP
  check kept the service from ever becoming ready.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---


---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** see exactly what the module tells the application about Redis, and how setting a password changes it.

**You will:** read the injected Redis variables · change the port · set `redis_auth` and observe what is added and what is removed.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `true` | **No** | Enables Redis as the Infisical cache and rate-limiting backend. When true and no redis_host is provided, the module defaults to using the NFS server IP as the Redis host. Recommended for production deployments to improve API response times and support horizontal scaling. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server used by Infisical for caching and rate limiting. Leave blank to default to the NFS server IP when enable_redis is true. Override with an external Redis host such as a Memorystore instance. (e.g., '10.0.0.5', 'redis.example.internal') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. Must match the port configured on the Redis instance. Infisical uses this to connect for cache and rate-limit operations. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

#### Step 1 — Configure

Infisical reads `REDIS_URL`. In the baseline, with `redis_auth` empty, the foundation injects
`REDIS_URL = redis://<NFS server IP>:6379` (the NFS VM co-hosts Redis). Setting `redis_auth`
changes the source: the foundation stops injecting `REDIS_URL`, and the Infisical configuration
instead stores its own `REDIS_URL` with the password in a Secret Manager secret. That URL is built
at plan time from `redis_host`, which on this module cannot fall back to the NFS server — with
`redis_host` empty it becomes `127.0.0.1`. **So `redis_auth` needs an explicit `redis_host`.**

Use the NFS server IP you read in the baseline (`REDIS_HOST`) or your own Redis:

```hcl
enable_redis = true
redis_host   = "<redis host or NFS server IP>"
redis_port   = "6379"
redis_auth   = "lab-redis-secret"         # only if that Redis really requires this password
```

#### Step 2 — Apply

**Update**. Creates the Redis URL secret and a new revision (~2 min).

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
gcloud secrets list --project="$PROJECT" --filter="name~infisical-redis" --format="value(name)"
```

| `redis_auth` | What reaches Infisical |
|---|---|
| `""` (baseline) | `REDIS_HOST` = NFS VM IP, `REDIS_PORT` = 6379, plain `REDIS_URL` = `redis://<ip>:6379` from the foundation |
| set | `REDIS_HOST`, `REDIS_PORT`, `REDIS_AUTH` as a secret, and `REDIS_URL` as a **secret reference** to the Infisical configuration's `…-infisical-redis` secret |

`REDIS_HOST` equals `NFS_SERVER_IP` when `redis_host` is empty — check both in the same output.
Then confirm Infisical still serves (`curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/status"`)
and read the revision log for Redis connection errors.

*Verified on `App_CloudRun` for the
foundation's injection; the Infisical configuration's own `REDIS_URL` secret was not exercised in
any recorded test.*

#### Explore further

- Compare the secret value with the host you set: `gcloud secrets versions access latest --secret="<the …-infisical-redis secret>" --project="$PROJECT"`.

#### Watch out for

- **`redis_auth` with an empty `redis_host` points Infisical at `127.0.0.1`.** There is no Redis
  inside a Cloud Run instance; the deploy succeeds and Infisical cannot reach Redis.
- The shared NFS server's Redis is not set up with a password by this module. Setting
  `redis_auth` against it yields a URL whose password the server does not expect; use
  `redis_auth` only with a Redis that has one.
- `redis_port` and `redis_auth` describe the server; they do not change it.
- Do not set `enable_redis = false`: Infisical uses Redis, and without it there is no `REDIS_URL`.

#### Revert

```hcl
redis_host = ""
redis_port = "6379"
redis_auth = ""
```

The foundation's plain `REDIS_URL` returns and the Infisical Redis secret is deleted.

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

*Verified on `App_CloudRun`, which calls the same Foundation code; not re-run on Infisical.*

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
- **Sign-in works but secret values will not open:** the database and the encryption key no longer match — a backup restored without the old site's key, or a changed `ENCRYPTION_KEY`. Compare `gcloud secrets versions list "$ENC_SECRET"` with what you expect (Labs 6, 7).
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the
  DB password secret exists and is accessible to the service account, and the init job completed. `password authentication failed` after an apply that touched `database_password_length` means the secret and the database diverged — re-run `$SERVICE-db-create`. A following `pg_hba.conf … no encryption` line is psql's non-SSL retry, not a TLS problem.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  If you supplied `initialization_jobs` without `db-init`, the database setup no longer runs.
- **Redis errors after setting `redis_auth`:** the Infisical configuration's `REDIS_URL` uses `redis_host`, or `127.0.0.1` when it is empty (Lab 21).
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use `/api/status` (Lab 14). No uptime check at all: the service scales to zero.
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
the app's database and user, Secret Manager secrets, GCS buckets, Cloud Run Jobs,
and Artifact Registry images. Resources owned by **Services_GCP** (the VPC, shared
Cloud SQL, registry) are managed separately and are not removed here.

Feature labs can leave things behind that the module does not own — remove them yourself:

| Left behind by | What | How to remove |
|---|---|---|
| Lab 6 | Secret `lab-api-key` you created | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 9 | Local `01-create.sql` / `02-insert.sql` files (the bucket copies go with the bucket) | delete locally |
| Lab 5 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 22 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### Infisical-specific notes for Tasks 3–6

- **Check the administrator on every new deployment.** The server creates it while it starts. See
  that it exists (Task 2, step 2) before you share the URL; the `admin-bootstrap` job repeats the
  step.
- **The encryption key is the deployment.** `ENCRYPTION_KEY` lives in Secret Manager
  (`$ENC_SECRET`) and in the Terraform state, and survives every update, revision and rebuild.
  Never add a version to it or override it. Before anything that destroys the deployment, copy
  it out together with a database export; neither is useful without the other.
- **Upgrading Infisical.** Set `application_version` to an exact release tag (Lab 3). Infisical
  migrates its schema when the server starts. Take a backup and a copy of the key first: a
  migration cannot be undone by rolling the revision back.
- **No email out of the box.** The module forwards no SMTP settings, so invitations and
  password resets are not emailed until you supply Infisical's own SMTP variables (Lab 6).
- **Tear-down.** Destroying the deployment deletes the database and all three Infisical secrets,
  including the encryption key. A later deployment with the same name gets a **new** key, so
  data restored from an old dump cannot be decrypted unless you kept the old key and give it to the new deployment (Lab 7, Step 4).

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

Several of them are declared but **not forwarded** by this module, so setting them has no effect
here: `enable_nfs`, `nfs_mount_path`, `nfs_instance_name`, `nfs_instance_base_name` (Infisical
writes no files; the module pins NFS off), `smtp_host`, `smtp_port`, `smtp_user`,
`smtp_password`, `smtp_secure_enabled`, `mail_from` (no email is configured — see Lab 6),
`cubejs_api_url`, `hub_api_url`, `service_url_env_var_name` (`SITE_URL` is set by `site_url`
instead), `additional_containers`, `additional_services`, `container_resources` (use
`cpu_limit`/`memory_limit`), `enable_postgres_extensions`, `postgres_extensions`,
`enable_mysql_plugins`, `mysql_plugins`, `application_display_name`, `application_description`,
`application_database_name`, `application_database_user`, `binauthz_evaluation_mode`,
`max_revisions_to_retain`, `job_execution_wait_timeout`, `network_name`, `nfs_volume_name` and
`prereq_subnet_cidr_override`.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. (e.g., "Infisical: Deploy Infisical open-source secrets management on Google Cloud Run with managed PostgreSQL, Redis, and automated migrations.") |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. (e.g., 'https://docs.radmodules.dev/docs/modules/Infisical_CloudRun') |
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
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for the Binary Authorization policy. Use 'ALWAYS_ALLOW' (default) for initial setup, 'REQUIRE_ATTESTATION' to enforce signed images, or 'ALWAYS_DENY' for lockdown. Only used when enable_binary_authorization is true and Services_GCP has not pre-configured the policy. Not referenced — setting this variable has no effect on deployment in this application module. |
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the Cloud Run service as a shared persistent volume. Use for Infisical file storage such as uploaded assets and media. When enabled, configure the container mount path using nfs_mount_path. Requires gen2 execution environment. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Infisical will read and write shared files to this path. Only used when enable_nfs is true. (e.g., '/mnt/nfs', '/mnt', '/data') |
| `nfs_instance_name` | `""` | **No** | Target a specific NFS VM instead of auto-discovery. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for an inline NFS VM (standalone mode only). |
| `cubejs_api_url` | `"http://localhost:4000"` | Yes | URL the Infisical app uses to reach the Cube.js API (required from v5+). Defaults to http://localhost:4000. |
| `hub_api_url` | `"http://localhost:8080"` | Yes | URL the Infisical app uses to reach the Infisical Hub API (required from v5+). Defaults to http://localhost:8080. Override when running Hub as a separate Cloud Run service. |
| `db_host_env_var_name` | `""` | Yes | Extra env var for the host — on Cloud Run this is the instance's **private IP**, not the socket path. |
| `db_user_env_var_name` | `""` | Yes | Extra env var for the user. |
| `db_name_env_var_name` | `""` | Yes | Extra env var for the database name. |
| `db_port_env_var_name` | `""` | Yes | Extra env var for the port. |
| `service_url_env_var_name` | `""` | Yes | Extra env var for the service URL (`CLOUDRUN_SERVICE_URL`). |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry for this deployment. Acts as a safety net — images beyond this count are eligible for deletion by other cleanup policies but are not deleted independently. Only applies to the inline-created repository and is scoped to this deployment's images by package name. Set to 0 to disable the retention guard. (e.g., 7) Not referenced — setting this variable has no effect on deployment in this application module. |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images (dangling layers and intermediate build artefacts) from the inline-created Artifact Registry repository. Only affects images scoped to this deployment's application name — other images in the same repository are not touched. (e.g., true) Not referenced — setting this variable has no effect on deployment in this application module.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion from the inline-created Artifact Registry repository. Images within the max_images_to_retain count are always kept regardless of age. Only affects images scoped to this deployment's application name — other images in the same repository are not touched. Set to 0 to disable age-based deletion. (e.g., 30) Not referenced — setting this variable has no effect on deployment in this application module.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `smtp_host` | `"smtp.gmail.com"` | Yes | Hostname of the SMTP server used for outgoing email (e.g. 'smtp.gmail.com', 'smtp.sendgrid.net', 'smtp.mailgun.org'). Enables email notifications, user invitations, and survey response alerts; a non-empty value also provisions the smtp-password secret and injects the SMTP_* env vars. Set to "" to disable email functionality entirely. |
| `smtp_port` | `587` | Yes | TCP port of the SMTP server. Use 587 for STARTTLS (recommended) or 465 for implicit TLS. Only used when smtp_host is set. |
| `smtp_user` | `""` | Yes | SMTP authentication username. Often the same as the sender email address. Only used when smtp_host is set. |
| `smtp_password` | `""` | Yes | SMTP authentication password. If left empty, an auto-generated random value is stored in Secret Manager. Supply an explicit value to use an existing SMTP credential (e.g. an API key or app password). Treated as sensitive. |
| `smtp_secure_enabled` | `false` | Yes | Enable implicit TLS on the SMTP connection. Set to true when smtp_port is 465. Leave false for port 587 (STARTTLS is negotiated automatically). |
| `mail_from` | `""` | Yes | Sender email address shown in all outgoing Infisical emails (e.g. 'noreply@surveys.example.com'). Only used when smtp_host is set. |
| `additional_containers` | `[]` | Yes | In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). Use for sidecars the app must reach over a non-HTTP/loopback protocol that Cloud Run service-to-service cannot carry, e.g. a MongoDB the app connects to at 127.0.0.1:27017. The main (ingress) container starts after every sidecar whose startup_tcp_port is set. mount_nfs mounts the shared Filestore volume (requires enable_nfs=true) at nfs_mount_path, e.g. for a database data dir. Example: [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | Separate Cloud Run services named `$SERVICE-<name>`. Their URL is injected into the main container as `<NAME>_URL` (or `output_env_var_name`). Default ingress is internal-only. |
| `application_database_name` | `"crappdb"` | Yes | **Inert.** The database is always named after `$SERVICE` (hyphens → underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inert.** The user is always named after `$SERVICE`. |
| `application_description` | see `variables.tf` | Yes | Description recorded on the Cloud Run service. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Human-readable name for the platform UI and dashboards. |
| `backup_file` | `"backup.sql"` | **No** | A bare **filename** — the module builds `gs://gcs-$SERVICE-backups/<file>` itself. |
| `container_resources` | see `variables.tf` | Yes | CPU/memory limits (optional `cpu_request`, `mem_request`). |
| `db_password_env_var_name` | `""` | Yes | Extra env var holding the password (same secret as `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Yes | Same as above for MySQL plugins. |
| `enable_postgres_extensions` | `false` | Yes | Validation only when deploying `App_CloudRun` directly — extensions are installed only when a wrapper module supplies them. |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts (discovery scripts, image mirroring, NFS setup, etc.). Required for cross-project deployments where the Terraform runner does not have direct project permissions. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for an initialization or database setup job execution to finish before it aborts. Bounds the provisioners that run jobs via `gcloud run jobs execute --wait`, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own task timeout times (max_retries + 1), plus a margin. |
| `module_writable_secret_ids` | `{}` | Yes | Secret Manager secret IDs where the workload SA needs secretVersionAdder (write) access. Set by app modules whose post-install hooks write values back to SM. Leave empty when deploying standalone. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install in the application database after provisioning. Requires enable_mysql_plugins = true and a MySQL database_type. Common plugins: 'audit_log' (audit logging for compliance), 'validate_password' (password strength enforcement). Verify plugin availability for your specific MySQL version in Cloud SQL before enabling. Not referenced — the plugin list is derived from the application module configuration (local.selected_module.mysql_plugins) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `network_name` | `""` | Yes | VPC to attach to; empty = discover the `Services_GCP` network. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name used on the revision. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database after provisioning via a Cloud Run job. Requires enable_postgres_extensions = true and a PostgreSQL database_type. Common extensions: 'postgis' (geospatial), 'uuid-ossp' (UUID generation), 'pg_trgm' (trigram text search), 'pgcrypto' (cryptographic functions). Not referenced — the extension list is derived from the application module configuration (local.selected_module.postgres_extensions) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `prereq_subnet_cidr_override` | `""` | **No** | Primary subnet CIDR of the **inline** VPC (standalone mode only). Empty = a unique /24 derived per deployment. Ignored on a `Services_GCP` foundation, so this lab does not change it. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Infisical as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size CPU/memory, remove cold starts, pin the Infisical release that is built, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL, and see why Google sign-in in front of a secrets API breaks its machine clients |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, find where the encryption key lives, and watch a credential-named variable get moved into Secret Manager |
| Lab 7 — Backup & Maintenance | Reschedule the database backup, take one on demand, and learn why a restore also needs the encryption key |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against the app database |
| Lab 10 — Cloud Armor & CDN | Front the service with a Global HTTPS Load Balancer, Cloud Armor WAF and CDN, and watch an XSS probe get blocked |
| Lab 11 — Storage, Filesystem & Image Registry | Create a versioned GCS bucket, mount it with GCS Fuse, and prove writes through the mount land in the bucket |
| Lab 12 — Database Backend | Find the app's database and credentials, add env-var aliases for them, and run an automatic password rotation end to end |
| Lab 13 — Jobs & Scheduled Tasks | Add your own job after the built-in `db-init` and `admin-bootstrap` jobs, and schedule a job that checks Infisical's status |
| Lab 14 — Observability & Health | Read Infisical's TCP startup probe and disabled liveness probe, create an uptime check and a custom alert policy |
| Lab 21 — Redis Cache | See which Redis variables reach Infisical, and why `redis_auth` needs `redis_host` on this module |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
