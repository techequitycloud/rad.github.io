---
title: "Windmill on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Windmill on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Windmill on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Windmill_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 40–50 minutes, most of it waiting for the first
deploy; each feature lab 10–40 minutes; every lab end to end about 7–8 hours.

Windmill is an open-source developer platform for scripts, flows, schedules and internal apps:
you write a script in Python, TypeScript, Go, Bash or SQL, and Windmill turns it into an API, a
form and a scheduled job, executed by a pool of workers that take jobs from a queue in
PostgreSQL. The **Windmill on Cloud Run** module deploys it as a Cloud Run v2 service (gen2)
listening on port 8000, backed by Cloud SQL for PostgreSQL 16. It is a thin wrapper: the
Windmill-specific pieces come from the shared Windmill application configuration — a custom image
built from `ghcr.io/windmill-labs/windmill:<application_version>` whose entrypoint assembles
Windmill's `DATABASE_URL` from the platform's `DB_*` variables, replaces the first administrator's
default password and then runs `windmill`; the
environment `MODE=server,worker`, `NUM_WORKERS=3`, `WORKER_GROUP=default`, `DISABLE_NSJAIL=true`,
`JSON_FMT=true` and `BASE_URL`/`BASE_INTERNAL_URL` set to the service's own `run.app` URL; a
`db-init` job that creates the database user and database **and grants it membership of the
`windmill_admin` and `windmill_user` roles**; a `data` bucket; and two generated secrets
(the administrator's password, and `WINDMILL_SMTP_PASS`, a random placeholder). Everything else — networking, secrets, jobs,
backups, security and monitoring — comes from the App_CloudRun foundation.

The server and the workers run **in the same container**. That is why this module's scaling
defaults are not the catalogue's usual ones: `min_instance_count = 1` and
`cpu_always_allocated = true`. At `min_instance_count = 0` Cloud Run removes the last instance
about 15 minutes after the last request, and with it every worker, so schedules stop firing;
with request-based CPU an instance that is alive still has its CPU throttled between requests,
so jobs run several times slower. Together the defaults hold 2 vCPU and 2 GiB around the clock —
the deliberate cost of a scheduler that runs on schedule (Lab 4).

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not Windmill's
scripting features. It is many labs in one: everyone deploys and verifies a baseline, then you
pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  the first sign-in and a check that Windmill can actually author objects. Everyone does this.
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
| Task 1 | 1 | Deploy Windmill with defaults, sign in, prove it can author scripts, and find every resource it created | 35–45 min | Baseline (one always-on 2 vCPU instance) | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Windmill as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, pin `application_version` to a Windmill release and trace the new image and revision it produces | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size the combined server-and-worker container, understand why one instance and its CPU stay on around the clock, and split traffic between revisions | 30–40 min | Yes (more instances) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL and put Google sign-in in front of Windmill | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reschedule the database backup, take one on demand, and see which file a restore actually reads | 20–30 min | Low | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Stage ordered SQL scripts in a bucket and have the module run them against the app database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Windmill with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Add a bucket and a GCS Fuse mount, and prove a file written there survives a new revision | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Find the app's database and credentials, add env-var aliases for them, and run an automatic password rotation end to end | 30–40 min | Low | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own job chained after `db-init` and a scheduled job that checks Windmill answers | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Tune Windmill's `/api/version` probes, create an uptime check and a custom alert policy | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | See exactly which Redis variables the module injects, and how setting `redis_auth` changes them | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Windmill from the RAD platform, sign in, prove it can author objects, and locate every
  resource it provisions.
- Explain why this module keeps one instance and its CPU allocated around the clock.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Recognise the settings this module shows but does not use.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, Cloud SQL, Artifact Registry, and shared
  service accounts this module depends on). You do not need to deploy this
  yourself first — the platform automatically detects whether it already exists
  in the target project and provisions it before this module if not (see Task
  1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** authenticated: `gcloud auth login` and `gcloud auth application-default login`.
- **Project Owner** (or equivalent) IAM on the project.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including everything in the feature labs — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` and `python3` on your workstation.

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-project-id>"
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

The baseline is the module's defaults. Group 1 (`project_id`, `tenant_id`, `region`) is the only
group you must set, so it is covered here rather than in its own lab.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Windmill (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   Windmill image in Cloud Build (`FROM ghcr.io/windmill-labs/windmill:1.921.2` plus the
   entrypoint wrapper), creates the database password, administrator password and `WINDMILL_SMTP_PASS` secrets, runs
   the `db-init` job (role, database and the two role memberships), and starts the service. On
   first start Windmill applies its own database migrations and gets its administrator password before it answers. First deploys
   take roughly **20–35 minutes** (Cloud SQL and the image build dominate; both are skipped when
   `Services_GCP` already provides the database and the image is cached).

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~windmill" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

The baseline with defaults: 2 vCPU / 2 GiB, **one instance always running**
(`min_instance_count = 1`), at most three (`max_instance_count = 3`), **CPU allocated at all
times** (`cpu_always_allocated = true`), gen2, an HTTP startup and liveness probe on
`/api/version`, the Cloud SQL socket mounted at `/cloudsql` (Windmill itself connects over TCP to
the instance's private IP — see Task 2), no NFS (`enable_nfs = false`), no Redis, the `data`
bucket `gcs-$SERVICE-data` and the foundation's backups bucket, and a nightly database export.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** `/api/version` is the path of the startup and liveness probes and answers
   without signing in:

   ```bash
   curl -s -w "\n%{http_code}\n" "$SERVICE_URL/api/version"     # a version string, then 200
   ```

   *In the 2026-09-11 baseline, with an older release, it answered 200 with
   `CE v1.809.0`; expect the release you run.* A 200 here proves only that the server is up; step 3 proves the database
   authorization path.

2. **Check what Windmill was told** (secret values are not shown):

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('MODE','NUM_WORKERS','WORKER_GROUP','DISABLE_NSJAIL','BASE_URL','BASE_INTERNAL_URL','DB_HOST','DB_IP','DB_NAME','DB_USER','DB_PASSWORD','WINDMILL_SMTP_PASS')})"
   ```

   Expected: `MODE=server,worker`, `NUM_WORKERS=3`, `BASE_URL` and `BASE_INTERNAL_URL` equal to
   `https://<service>-<project-number>.<region>.run.app` (the wrapper computes that URL; it
   reaches the same service as `$SERVICE_URL`), `DB_HOST` the socket directory
   `/cloudsql/<project>:<region>:<instance>`, `DB_IP` the instance's private IP, and `DB_NAME`
   and `DB_USER` the tenant-prefixed names the foundation created (not `windmill`).
   `DATABASE_URL` is not in the revision: the entrypoint builds it at start-up and, because
   `DB_IP` is set, uses `postgres://…@<private-ip>:5432/<db>?sslmode=require` rather than the
   socket.

3. **Sign in and prove Windmill can author.** The super-administrator is `admin@windmill.dev`. Before
   the server takes its first request, the start script replaces Windmill's own default password with
   the generated one in the secret `secret-<tenant><hash>-windmill-admin-password` (output
   `admin_password_secret`); without that change the site does not start. Read it:

   ```bash
   ADMIN_PW=$(gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~windmill.*-admin-password" --format="value(name.basename())" --limit=1)")
   echo "$ADMIN_PW"
   ```

   Sign in at `$SERVICE_URL`. If you change the password in Windmill, a restart does not reset it, and the
   secret does not follow the change.

   Then exercise the path the product exists for. Creating a workspace is **not** enough — it
   succeeded even while the role grants were missing. Open **Workspaces**, create one, then in it
   create and run a small script and a schedule. Or from your shell:

   ```bash
   TOKEN=$(curl -s "$SERVICE_URL/api/auth/login" -H 'Content-Type: application/json' \
     -d "$(ADMIN_PW="$ADMIN_PW" python3 -c 'import json,os; print(json.dumps({"email":"admin@windmill.dev","password":os.environ["ADMIN_PW"]}))')")
   curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $TOKEN" "$SERVICE_URL/api/workspaces/list"   # 200
   ```

   The login returns the token as plain text, not JSON. A `400` with
   `permission denied to set role "windmill_admin"` on `workspaces/list` means the `db-init` role
   grants did not run — see Task 5.

4. **Confirm the role grants at the database.** Open **Cloud SQL → your instance → Cloud SQL
   Studio**, sign in to database `DB_NAME` as user `DB_USER` (step 2) with the password from
   `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`, and run:

   ```sql
   SET ROLE windmill_admin;   -- expect: SET
   RESET ROLE;
   ```

   *`SET ROLE windmill_admin` returning `SET` after the fix was observed in the 2026-09-11
   baseline.*

5. **See what else the baseline created:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE OR name~windmill" --format="value(name)"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
     | grep -E "minScale|maxScale|cpu-throttling"      # minScale '1', maxScale '3', cpu-throttling 'false'
   ```

   Expect the database-password secret and `secret-<tenant><hash>-windmill-smtp-password` and `…-windmill-admin-password`, the
   `db-init` job and the foundation's database and export jobs, and the buckets
   `gcs-$SERVICE-data` and `gcs-$SERVICE-backups`. Nothing mounts the `data` bucket; Windmill
   does not use it.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Windmill as its own least-privilege service account inside a shared project.

**You will:** add support users and labels · switch the runtime identity to a dedicated service
account · read how the optional IAM-deny fence works and why it needs organisation-level access.
**Time:** 20–25 min · **Cost:** none · **Prerequisites / external setup:** the fence needs
`roles/iam.denyAdmin` and `roles/resourcemanager.tagAdmin`, and `iam.denyAdmin` can only be
granted at **organisation** (or folder) scope — a project Owner alone cannot enable it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users granted IAM access to the project and monitoring alerts. (e.g., ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources created by this module. (e.g., &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **No** | Run this application as its OWN service account (this account ID, 6-30 characters: lowercase letters, digits and hyphens) instead of the tenant-shared cloudrun-sa-&lt;tenant>. The dedicated account gets only the network, Cloud SQL client and logging roles project-wide, plus access to this application's own secrets, buckets and jobs, so it cannot read other applications' secrets and they cannot read its. Use it for any application that runs instructions influenced by untrusted input, such as an AI agent. Empty keeps the shared account. Switching a running deployment can break an app that relied on the shared account's project-wide grants. |
| `fence_enabled` | `false` | **No** | Fences this application off inside a shared project: its secrets, buckets, service and jobs are tagged, and an IAM deny policy lets only its own service account and fence_administrators reach them, so the tenant-shared account loses its project-wide access to them. Requires dedicated_service_account_id. The deployer needs roles/resourcemanager.tagAdmin and roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Email addresses of people who may still reach this application's fenced resources when fence_enabled is on: whoever deploys it, and break-glass administrators. (e.g., ['admin@example.com']) |

#### Step 1 — Configure

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "automation" } # lowercase keys/values
dedicated_service_account_id = "windmill-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: windmill-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~windmill-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Windmill still works under the new identity (secrets + DB reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/version"   # expect 200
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
  it in a quiet period. Clearing it moves Windmill back to the shared account.
- Windmill runs code your users write. That is exactly the case the description names for a
  dedicated account: a script that reads the instance metadata server gets the runtime
  service account's token, so keep that account narrow.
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

> **Objective:** change how the application is named and versioned, and trace a version bump through to a new image and revision.

**You will:** set a display name and description · bump `application_version` and watch a new build and revision roll out · confirm which name must never change.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"windmill"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and Secret Manager secrets. (e.g., 'windmill', 'windmill-prod') |
| `display_name` | `"Windmill"` | Yes | Human-readable name for the application shown in the platform UI and Cloud Run console. (e.g., 'Windmill', 'Windmill Production') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Windmill — open-source developer platform for scripts, flows, and apps') |
| `application_version` | `"latest"` | Yes | Windmill release to run, as an exact tag of its image. 'latest' means the tested release '1.921.2', so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. |

#### Step 1 — Configure

```hcl
display_name        = "Windmill (lab)"                       # free text, safe to change any time
description         = "Windmill lab walkthrough"
application_version = "<a Windmill release tag>"             # an exact tag newer than the one /api/version reports; forces a new build + revision
```

This wrapper names the two text fields `display_name` and `description` (not the Foundation's
`application_display_name` / `application_description`, which it declares but never reads).
`display_name` reaches the Foundation's display name; `description` is recorded on the service.
`application_version` is the tag of the upstream image the Dockerfile builds `FROM`
(`ghcr.io/windmill-labs/windmill:<application_version>`), so it must be a tag that exists there;
the default `latest` means the tested release `1.921.2`.

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build (~3–5 min) and creates a new revision; the name fields update the service in place. Nothing is destroyed.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Image tag and APP_VERSION follow application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/windmill:<tag> (or an @sha256 digest of it)
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 APP_VERSION   # expect <tag>

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

`curl -s "$SERVICE_URL/api/version"` now reports the pinned release, and your workspaces and scripts are still there — they live in PostgreSQL, not in the revision.

#### Explore further

- With `application_version = "latest"` the release is `1.921.2`, and the built image is tagged `1.921.2`. To tell two builds of one release apart, read the image **digest** from the revision (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Re-apply with the *same* version: no new build or revision is created — a rebuild needs a version change.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the form does not warn. Both are embedded in every resource name; a change creates a brand-new service, database, buckets and secrets and orphans or destroys the old ones.
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check rejects names that are too long.

#### Revert

Restore `display_name = "Windmill"` and the default description. Keep the pinned `application_version`. `latest` means `1.921.2`, so do not set it back after a move to a newer release. Do not move to an **older** release than the one that has already migrated your database: Windmill's migrations run forward only.

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Windmill's combined server-and-worker container, understand why its
> scaling defaults keep an instance and its CPU around the clock, and roll out safely with
> traffic splitting.

**You will:** raise memory and the backend timeout · read the always-on settings back · see what
`min_instance_count = 0` and request-based CPU would cost you · tag and split traffic between
revisions.
**Time:** 30–40 min · **Cost:** the **baseline already** bills one 2 vCPU / 2 GiB instance around
the clock; raising `max_instance_count` or memory adds to it · **Prerequisites:** none.

**The scaling defaults, stated plainly.** `min_instance_count = 1`, `max_instance_count = 3`,
`cpu_always_allocated = true`. Each instance runs `MODE=server,worker` with `NUM_WORKERS=3`, so the
instances **are** the worker pool. Lowering `min_instance_count` to 0 lets Cloud Run remove the
last instance about 15 minutes after the last request, and every schedule stops until a request
wakes it. Setting `cpu_always_allocated = false` keeps the instance but throttles its CPU between
requests, which made the same job about 4× slower in the 2026-09-11 baseline. The two settings
fix different problems; changing either brings the problem back.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only (secrets, storage, IAM). |
| `container_image_source` | `"custom"` | Yes | Determines how the container image is sourced. Use 'custom' (default) to build with the bundled Dockerfile and startup shim, or '' to deploy the official Windmill image directly. (e.g., '' or 'custom') |
| `container_image` | `""` | Yes | Full URI of a pre-built container image to deploy. Leave blank to use the default Windmill image. (e.g., 'us-docker.pkg.dev/my-project/my-repo/windmill:latest') |
| `cpu_limit` | `"2000m"` | Yes | CPU limit allocated to each container instance. Windmill runs workers inside the same process in combined mode; 2 vCPUs is recommended for production. (e.g., '2000m') |
| `memory_limit` | `"2Gi"` | Yes | Memory limit allocated to each container instance. Windmill workers execute user scripts; 2Gi is the minimum for reliable operation, 4Gi recommended for production. (e.g., '2Gi') |
| `cpu_always_allocated` | `true` | Yes | When true (default) the container is allocated CPU at all times, not only while serving a request. Required here, not merely preferable: Windmill executes jobs on a background worker, and under request-based billing that work is throttled to near zero between requests. Measured with the same job on the same image: 1233ms on GKE versus a median of 4770ms and a max of 5799ms on Cloud Run with this set to false, and the distribution was bimodal -- one run completed in 1081ms because it happened to overlap an inbound request. Note this is a SEPARATE problem from scale-to-zero: it starves jobs on an instance that is alive, so min_instance_count alone does not fix it. Together they hold 2 vCPU and 2Gi continuously, which is the deliberate cost of a scheduler that actually runs on schedule. |
| `min_instance_count` | `1` | Yes | Minimum number of Cloud Run container instances. Defaults to 1, NOT 0: this module runs MODE="server,worker" with NUM_WORKERS=3, so the container IS the worker pool that polls the Postgres queue and executes scheduled jobs. At 0 the instance is reaped ~15 minutes after the last HTTP request and every schedule silently stops firing. Measured on a default deploy: instance_count went to 0 at 00:39 with the last request at 00:22, and the app's own job history showed 18 completed runs where 27 were expected, an 11m25s gap that ended only when a request revived the service. request_count over that window was 0, confirming Windmill does not keep itself warm. Valid range: 0-1000. |
| `max_instance_count` | `3` | Yes | Maximum number of Cloud Run container instances allowed to run concurrently. (e.g., 3) |
| `container_port` | `8000` | Yes | TCP port that Windmill listens on inside the container. Defaults to 8000. (e.g., 8000) |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for full Linux compatibility including NFS mounts. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds that Cloud Run allows for a single request to complete. Increase for long-running Windmill jobs. Valid range: 0–3600. (e.g., 300) |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar container enabling secure Unix socket connections to Cloud SQL PostgreSQL. Required when Windmill connects via a socket path. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. (e.g., &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. (e.g., &#123; category = "production", tier = "backend" }) |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended for production to avoid ghcr.io rate limits. |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. Leave empty to send all traffic to the latest revision. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' (default) or 'h2c' for HTTP/2 cleartext. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. Only used when enable_cloudsql_volume is true. (e.g., '/cloudsql') |

#### Step 1 — Configure

```hcl
cpu_limit            = "2000m"   # 2 vCPU: three workers plus the server share it
memory_limit         = "4Gi"     # the module's own guidance for production; scripts run in-process
cpu_always_allocated = true      # keep (default): workers need CPU with no inbound request
min_instance_count   = 1         # keep (default): the instance IS the worker pool
max_instance_count   = 2         # a second instance during bursts or rollouts
timeout_seconds      = 600       # long synchronous script runs over HTTP
service_labels       = { tier = "automation" }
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

Expected: `cpu: 2000m` (or `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '2'`,
`cpu-throttling: 'false'` (always-allocated), `timeoutSeconds: 600`, plus your label and
annotation. `minScale: '1'` and `cpu-throttling: 'false'` are the baseline values too; this step
proves they are still in place. Then confirm an instance stays warm: wait 20 minutes without
traffic and time a request — it should answer in well under a second instead of paying a cold
start.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/version"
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
- **Request-based CPU with a warm instance (measured, not re-run here).** With
  `cpu_always_allocated = false` and `min_instance_count = 1` the instance stays alive but its
  CPU is throttled between requests. In the 2026-09-11 baseline a job's median duration rose
  from about 1.1 s to 4.8 s, with a bimodal spread (a run that overlapped an inbound request was
  fast). If you try it, create a once-a-minute schedule in Windmill first and compare the run
  durations under **Runs** before and after; then set it back.
- **Scale to zero (measured, not re-run here).** With `min_instance_count = 0` the test
  record saw the instance count fall to 0 about 17 minutes after the last request and a
  once-a-minute schedule miss 9 of 27 runs. Do not leave a Windmill deployment in this state.
- Try `min_instance_count = 3` with `max_instance_count = 2` to see the plan-time validation.

#### Watch out for

- `memory_limit` below 2 GiB is below the module's own stated minimum: user scripts execute
  inside the same container as the server, so an out-of-memory kill takes the API down with it.
- `container_port` must stay 8000 — the Windmill server listens there.
- `container_image_source` and `container_image` are update-safe on the form, but pointing the
  service at the upstream image skips the entrypoint wrapper that builds `DATABASE_URL`; the
  revision then has no database connection string.
- `min_instance_count = 1` is also what makes the uptime check in Lab 14 possible.
- Several instances are safe: every worker takes jobs from the same PostgreSQL queue. Each
  instance adds three workers and its own database connections.

#### Revert

```hcl
cpu_limit            = "2000m"
memory_limit         = "2Gi"
cpu_always_allocated = true
min_instance_count   = 1
max_instance_count   = 3
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Reverting creates one more revision. The always-on billing of one instance is the module
default and stays.

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Windmill's `run.app` URL and require a Google
> sign-in before anyone sees the Windmill sign-in page.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the
Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Controls which traffic sources are permitted to reach the Cloud Run service. Use 'all' for public internet access, 'internal' to restrict to VPC only, or 'internal-and-cloud-load-balancing' when fronted by a GCLB. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Controls which outbound traffic from Cloud Run is routed through the VPC. Use 'ALL_TRAFFIC' for strict egress controls, or 'PRIVATE_RANGES_ONLY' to route only private IP traffic through VPC. |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy to require Google identity authentication before users can access Windmill. Recommended for internal deployments. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access through IAP. Use format 'user:email@example.com'. Only applies when enable_iap is true. |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. Use format 'group:name@example.com'. Only applies when enable_iap is true. |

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
curl -s "$SERVICE_URL/api/version" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/api/version` returns 200.

**Windmill calls itself on its public URL.** `BASE_INTERNAL_URL` is the `run.app` URL, so with
`ingress_settings = "internal"` any Windmill feature that calls back into the server over HTTP
from a worker would also be refused, unless that traffic leaves through the VPC. This was not
measured; keep internal ingress to short experiments.

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/version"`
  now returns **403**, while a browser signed in as an authorised user reaches the Windmill
  sign-in page.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Windmill reachable by
  nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Windmill's outbound calls — package downloads for
  scripts (`pip`, `npm`) and any API your scripts call — through Cloud NAT. Check the service
  still serves 200, then run a script that installs a dependency.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; Windmill's own 404 =
  wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a sign-in in front of Windmill; Windmill still requires its own sign-in behind it.
- IAP also sits in front of Windmill's **webhook and API endpoints**. External systems that
  trigger scripts by webhook cannot pass a Google sign-in, so IAP suits an internal-only
  deployment.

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
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision. Use for non-sensitive Windmill configuration such as NUM_WORKERS or MODE overrides. (e.g., &#123; NUM_WORKERS = "5", MODE = "server,worker" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. (e.g., &#123; OAUTH_SECRET = "windmill-oauth-secret" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created before proceeding with dependent operations. Valid range: 0–300. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Specified as a duration with an 's' suffix. Set to null to disable. (e.g., '2592000s') |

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

> **Objective:** schedule database backups, take one on demand, and know exactly which file a restore reads.

**You will:** change the backup schedule and retention · run an on-demand backup and find the file · *(optional)* restore that export into the database.
**Time:** 20–30 min · **Cost:** low (bucket storage) · **Prerequisites / external setup:** none. Unlike the reference module, Windmill ships **no** sample `backup.sql` (the Windmill scripts directory holds only `db-init.sh`, `entrypoint.sh` and the `Dockerfile`), so a restore needs a dump you upload yourself.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression defining when the automated database backup job runs (UTC). Leave empty to disable. (e.g., '0 2 * * *' for daily at 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. Configure backup_source, backup_file, and backup_format before enabling. |
| `backup_source` | `"gcs"` | **No** | Source system from which the backup file is retrieved. Use 'gcs' for Cloud Storage or 'gdrive' for Google Drive. |
| `backup_format` | `"sql"` | Yes | Format of the backup file to be imported. (e.g., 'sql', 'gz', 'tar') |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

Leave `enable_backup_import = false` for now. With the default `backup_file = "backup.sql"` and no
such file in the bucket, an import would fail the apply.

#### Step 2 — Apply

**Update**. Updates the scheduler and the backup job's retention setting (~2 min).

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
older than that and keeps the newest three), and a new dump file in the bucket. It holds Windmill's
entire state — workspaces, scripts, flows, schedules, run history and the job queue all live in this
one PostgreSQL database.

#### Explore further

- Trigger the scheduled path instead of the job: `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restore that export into a new deployment.** A backup goes only into an **empty** database; on a site that has data the import stops and changes nothing. So make a second deployment with another `application_name` and `deploy_application = false`, and copy the backup file into its backups bucket. Then update that deployment with `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (the file name only) and `backup_format = "auto"`. Read the import job's log:
  `gcloud logging read "resource.labels.job_name=\"$SERVICE-backup-import\"" --project="$PROJECT" --limit=30 --format="value(textPayload)"`.
  Then sign in to Windmill and check your workspaces are intact. Restoring an export taken from a
  **newer** Windmill release into an older one is not supported by Windmill's forward-only
  migrations.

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

Remove any `lab-restore.sql` you uploaded.

---

### Lab 8 — CI/CD & GitHub Integration (Group 8)

> **Objective:** switch Binary Authorization on for the service, see what it does and does not do, and understand (or run) the GitHub-driven build and Cloud Deploy promotion pipeline.

**You will:** enable Binary Authorization and read the setting back from the service and its siblings · see a plan-time guard on the Cloud Deploy toggles · *(external)* connect a GitHub repository and build on push · *(external)* promote a release through dev → staging → prod.
**Time:** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Cost:** none (Cloud Deploy stages add services) · **Prerequisites / external setup:** **[External setup required]** for CI/CD only — a GitHub repository you control and either a Personal Access Token (scopes `repo`, `admin:repo_hook`) or a Cloud Build GitHub App installation ID. Binary Authorization needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger that automatically builds and deploys on code push. Requires github_repository_url and either github_token or github_app_installation_id. |
| `github_repository_url` | `""` | Yes | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | GitHub Personal Access Token used to authenticate Cloud Build to the GitHub repository. Required when enable_cicd_trigger is true. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. Alternative to github_token for organisation-level repositories. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced configuration for the Cloud Build trigger. Example: &#123; branch_pattern = "^main$", trigger_name = "deploy-main" }. |
| `enable_cloud_deploy` | `false` | **No** | Switches the CI/CD pipeline to a managed Cloud Deploy pipeline with defined promotion stages. Requires enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of promotion stages for the Cloud Deploy delivery pipeline. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image and lets Cloud Run check images against the project's Binary Authorization policy. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the policy requires attestations. The policy belongs to the whole project and is set in Services_GCP (binauthz_evaluation_mode). |

#### Step 1 — Configure

Binary Authorization (no external setup):

```hcl
enable_binary_authorization = true
```

This wrapper declares `binauthz_evaluation_mode` but hides it (group 0) and does not pass it to
the Foundation, so the Foundation's default, `ALWAYS_ALLOW`, applies whenever the module creates
the project policy itself. The image is built from `ghcr.io/windmill-labs/windmill`, so the
policy applies to a custom image in your own Artifact Registry.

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

- **Guard rail.** Submit `enable_cloud_deploy = true` without `enable_cicd_trigger`: it fails at plan with an explicit message.
- **Cloud Deploy** *(external)*: with the trigger working, set `enable_cloud_deploy = true`. Inspect `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` and the stage services `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. Promotion into `prod` waits for approval (`require_approval = true`).

#### Watch out for

- **This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations; that is set in `Services_GCP` (`binauthz_evaluation_mode`) and counts for the whole project, rollbacks included.
- Cloud Deploy is a **second code path**: each stage has its own service, database and jobs. A Cloud Deploy prebuilt deployment mirrors its image like the direct path.
- The GitHub token is needed only for the first connection; it is then kept in Secret Manager.

#### Revert

Set `enable_binary_authorization = false` (and `enable_cicd_trigger = false`, `enable_cloud_deploy = false` if you set them). The service drops its policy reference; the trigger and pipeline are removed. The attestor and the signing key belong to the whole project and are not removed.

---

### Lab 9 — Custom Initialisation & SQL (Group 9)

> **Objective:** run your own ordered SQL scripts against the app database as part of a deployment.

**You will:** stage two interdependent scripts in a bucket · run them through the module's job · prove they ran in lexicographic order with the app user's privileges.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket holding your `.sql` files — this lab uses the module's own `data` bucket (`gcs-$SERVICE-data`), which nothing else writes to; any bucket in the project works.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket against the application database after provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | Name of the GCS bucket containing the SQL scripts (without gs:// prefix). Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket from which SQL scripts are executed. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Executes the custom SQL scripts as the root database user. Enable only when scripts require elevated privileges. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover a Services_GCP-managed instance. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM created when no existing NFS server is found. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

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
- `use_root = true` runs arbitrary SQL with instance-wide privileges on a **shared** instance.
- Keep your tables out of Windmill's own: Windmill migrates its schema in `public` on every new
  release, so prefix lab tables (`lab_…`) or use a separate schema.
- **The two NFS fields in this group's table do nothing here.** `nfs_instance_name` and
  `nfs_instance_base_name` are forwarded to the Foundation, but they only choose or name an NFS
  server when `enable_nfs = true` (Lab 11), and Windmill defaults to `false` because it keeps no
  files that must outlive an instance.

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket/path; apply. Delete the staged files: `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. The `lab_order` table stays in the database.

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Windmill behind a global HTTPS load balancer with a web application firewall,
> optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Windmill on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
on CDN.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor WAF security policy fronted by a Global HTTPS Load Balancer. Provides OWASP Top 10 protection and DDoS mitigation. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted to bypass certain network restrictions for administrative access. (e.g., ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | List of custom domain names to associate with the Cloud Armor Load Balancer. DNS must point to the load balancer IP. Only used when enable_cloud_armor is true. (e.g., ['windmill.example.com']) |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer. Only used when enable_cloud_armor is true. |
| `max_images_to_retain` | `7` | Yes | Maximum number of recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion from Artifact Registry. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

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

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Windmill through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/version"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/version?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/version?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/version"                            # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**.

#### Explore further

- **Custom domain:** create an `A` record for `windmill.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["windmill.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/api/version" | grep -i location`.
- Check CDN behaviour with `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` on repeated
  requests; Windmill's API responses are dynamic and should not be served from cache.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- **Windmill's own address follows the load balancer.** With it on, the platform sets `BASE_URL` and
  `BASE_INTERNAL_URL` to the load balancer's host name (your first `application_domains` entry, or the
  `nip.io` host), because the `run.app` URL is closed. Webhook URLs and links created earlier still name
  the old host. This combination was not measured.
- The policy's rate-based ban counts requests per client IP, so a burst of webhook calls from one
  system can trip it.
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
`ingress_settings` value (`all`). Remove any DNS record you created.

---

### Lab 11 — Cloud Storage & NFS (Group 11)

> **Objective:** add a bucket and a GCS Fuse mount, and prove that a file written there outlives
> the revision that wrote it.

**You will:** add a bucket and mount it · write a file from a Windmill script · roll a new revision
and read the file back.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised in the group test.

**What Windmill stores where.** By default this module mounts nothing: `gcs_volumes = []`,
`enable_nfs = false`. Windmill keeps its durable state in PostgreSQL and writes only a dependency
cache (`/tmp/windmill`) and working files under `/usr/src/app` to the container's own disk; the
2026-09-11 test record retracted an earlier suspicion that this needed a persistent share. The
module's `data` bucket is created but not mounted. A mount is useful only for files your
**scripts** want to keep.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. Set to false to skip bucket creation when buckets are managed externally. |
| `storage_buckets` | `[]` | **No** | List of additional GCS buckets to provision for the application. |
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the Cloud Run service. Useful for shared persistent storage. Requires gen2 execution environment. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. (e.g., '/mnt/nfs') |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes inside the container using GCS Fuse. Requires gen2 execution environment. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and grants the GCS service account the Cloud KMS encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and enables at-rest encryption of container images with a customer-managed key. |

#### Step 1 — Configure

```hcl
storage_buckets = [
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

The module's own `data` bucket is not listed and is kept: the platform merges your
`storage_buckets` with the module's by `name_suffix`.

#### Step 2 — Apply

Creates `gcs-$SERVICE-media` and rolls a new revision with the volume. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /mnt/gcs-media, and /cloudsql
```

**Write-restart-read.** Windmill runs scripts inside the same container
(`DISABLE_NSJAIL=true`), so a script sees the mount. In Windmill, create a **Bash** script:

```bash
date -u > /mnt/gcs-media/lab-marker.txt && cat /mnt/gcs-media/lab-marker.txt
```

Run it, then force a new revision and read the file from outside:

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-media/lab-marker.txt"
```

The timestamp is still there: it lives in the bucket, not in the revision. A file written to
`/tmp` in the same script would not be. (The next **Update** removes the `LAB_RESTART` variable
again; that is harmless.) This app-level step was not run on this module.

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.
- `enable_nfs = true` (with `nfs_mount_path`) mounts the shared NFS server instead. Windmill does
  not need it; it is for scripts that share a POSIX directory across instances.

#### Watch out for

- GCS Fuse is object storage. Do not point a database, a SQLite file or Windmill's
  `/tmp/windmill` cache at it: it has no file locking and every small write is an object upload.
- Removing an entry from `storage_buckets` deletes that bucket and its contents
  (`force_destroy` defaults to true).

#### Revert

```hcl
storage_buckets = []
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-media` and the file in it; the `data` bucket stays.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** find and use the application's database identity, expose it under the names an app expects, and rotate its password automatically without breaking the app.

**You will:** confirm which variables really name the database · add env-var aliases and compare them with `DB_HOST` · enable automatic password rotation and run it end to end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_16"` | **No** | Cloud SQL database engine to provision. Windmill requires PostgreSQL 16 or later. (e.g., 'POSTGRES_16') |
| `db_name` | `"windmill"` | Yes | Name of the database to create within the Cloud SQL PostgreSQL instance. (e.g., 'windmill') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"windmill"` | Yes | Username of the database user created for the Windmill application. (e.g., 'windmill') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | **No** | Length in characters of the randomly generated database user password. Valid range: 16–64. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job using Cloud Run and Eventarc. |
| `rotation_propagation_delay_sec` | `90` | Yes | Number of seconds to wait after a database password rotation event before restarting the Cloud Run service. (e.g., 90) |

#### Step 1 — Configure

The five `*_env_var_name` fields are hidden on the form (group 0); set them through the
platform's advanced configuration. Windmill does not read the aliases — its entrypoint uses the
canonical `DB_*` variables — so they are purely observable here.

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

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Aliases next to the canonical variables
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|MYAPP_"
```

Expect `DB_HOST = /cloudsql/<project>:<region>:<instance>` but `MYAPP_DB_HOST = <private IP>` (equal to `DB_IP`). **They disagree on purpose**: an app wired to the alias connects over TCP to the private IP and needs `sslmode=require`; one reading `DB_HOST` uses the socket. `MYAPP_DB_PASSWORD` is a secret reference. Windmill itself already takes the TCP route: its entrypoint sees a socket `DB_HOST` with `DB_IP` set and builds `postgres://…@<DB_IP>:5432/<DB_NAME>?sslmode=require`.

**`db_name` and `db_user` (this group's table) do not name anything.** They are passed into the
Windmill configuration, but the Foundation always names the database and user after the service
(`DB_NAME` and `DB_USER` in Task 2). Changing them changes nothing.

Now rotate the password end to end:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $TOKEN" "$SERVICE_URL/api/workspaces/list"   # 200
```

Expect `=== Rotation complete. New=… Old=… ===`, a new `ENABLED` version with the previous one `DISABLED` (kept for rollback), and `workspaces/list` still 200 (`TOKEN` from Task 2, step 3). Windmill's entrypoint builds `DATABASE_URL` from `DB_PASSWORD` **once, at container start**, so an instance started before the rotation keeps its old connection string; the rotator starts a new revision on the new password itself (`Step 4b` in its log). To prove a *fresh* instance uses the new password, force one: apply an **Update** with a harmless change (e.g. `environment_variables = { ROTATION_CHECK = "1" }`) and call `workspaces/list` again. Run any Windmill script too: a script run reads and writes the job queue in the database.

Rotation also runs on its own schedule: `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Explore further

- Set `db_name = "labdb"` and apply: no `labdb` database appears (`gcloud sql databases list --instance="$SQL_INSTANCE" --project="$PROJECT"`) and `DB_NAME` is unchanged.
- In Cloud SQL Studio, run `SELECT r.rolname FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.roleid JOIN pg_roles u ON u.oid = m.member WHERE u.rolname = '<DB_USER>';` — expect `windmill_admin` and `windmill_user`. That membership is what `SET ROLE` needs; a password rotation does not touch it.

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** It writes a new password to Secret Manager and destroys the old version while the database still holds the old password. Recover by re-running the idempotent database job: `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Use `enable_auto_password_rotation` to change passwords.
- **Do not change `database_type`.** The form permits it, but Windmill supports PostgreSQL only: `db-init.sh` is a `psql` script and the entrypoint builds a `postgres://` URL. `NONE` leaves Windmill with no database at all.
- When diagnosing a login failure, a `pg_hba.conf … no encryption` line under `password authentication failed` is psql's non-SSL retry, not a TLS fault — fix the credential.

#### Revert

Set the five `*_env_var_name` fields back to `""`, `db_name = "windmill"` if you changed it, and `enable_auto_password_rotation = false`, then apply. The rotation job, dispatcher, trigger and rotator account are removed; the database keeps the most recent password, which matches the latest secret version.

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring jobs around Windmill; the
> module's own `db-init` job and its role grants stay.

**You will:** chain a job after the module's own init job · add a scheduled job that
checks Windmill answers · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during deployment to initialise the application (e.g., database setup). Set execute_on_apply = true to run on every apply. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs triggered by Cloud Scheduler. |

#### Step 1 — Configure

```hcl
initialization_jobs = [
  { # your job, chained after db-init
    name = "lab-marker", description = "Log a marker after db-init"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["echo 'lab init job ran'; date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "version-check", schedule = "17 3 * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -sf https://<service>-<project-number>.<region>.run.app/api/version"]   # paste your BASE_URL (Task 2)
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

The module's own `db-init` (role, user, database and the two role memberships) always runs; your list
is added to it.

#### Step 2 — Apply

Creates `$SERVICE-lab-marker`, `$SERVICE-version-check` and the scheduler trigger, and runs the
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
gcloud logging read "resource.labels.job_name=\"$SERVICE-db-init\"" --project="$PROJECT" \
  --limit=40 --format="value(textPayload)" | grep -i -E "grant|role"

gcloud scheduler jobs describe "$SERVICE-version-check-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-version-check-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-version-check\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # the version string
```

Expected: each init job succeeded in chain order (`lab-marker` completes after `db-init`), the
scheduler is `ENABLED` with your cron, and the manual run logs Windmill's version.

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- For recurring **application** work, prefer Windmill's own schedules over `cron_jobs`: they run
  on Windmill's workers with run history in the UI. `cron_jobs` suits platform tasks outside the
  app, like this check.

#### Watch out for

- A job of yours named `db-init` **replaces** the module's. A fresh deployment then has no role
  memberships, and Windmill comes up healthy but cannot list workspaces or create scripts
  (`permission denied to set role "windmill_admin"`). Use other names.
- Init jobs bypass the Windmill image's entrypoint; they are plain containers with your command.
- `db-init.sh` registers its Cloud SQL proxy shutdown trap before its first possible exit, so it
  does not leave a job hanging on an early failure.
- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

Your jobs and the trigger are deleted; the module's own `db-init` stays.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** tune Windmill's probes to its boot time, get an uptime check that pages you, and
> add your own metric alert.

**You will:** inspect and adjust the live probes · create an uptime check on `/api/version` ·
add a request-volume alert.
**Time:** 20 min · **Cost:** small (uptime check) · **Prerequisites:** `min_instance_count >= 1`
for the uptime check — the module default already is 1 (Lab 4) — and `support_users` (Lab 2) if
you want notifications.

The two probe variables in this group, `startup_probe` and `liveness_probe`, are the **live**
ones: the Windmill configuration hands them to the Foundation, which builds the revision's probes
from them. Both default to HTTP `GET /api/version` (startup: 60 s initial delay, every 10 s, up to
10 failures; liveness: 60 s delay, every 30 s, 3 failures). The hidden `startup_probe_config` and
`health_check_config` are not used.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. Windmill exposes /api/version as a lightweight health endpoint. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. Cloud Run restarts the container if the probe fails failure_threshold consecutive times. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Cloud Monitoring uptime check that periodically probes the Windmill application. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

#### Step 1 — Configure

```hcl
min_instance_count  = 1      # Group 4 default; a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/api/version", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "windmill-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/version"
  initial_delay_seconds = 60, timeout_seconds = 10, period_seconds = 60, failure_threshold = 3
}
```

`liveness_probe` is a strict object: all seven fields are required.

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
`$SERVICE-uptime-check` on `/api/version` against the service host (or the load-balancer
hostname if Lab 10 is applied); a policy `$SERVICE-windmill-request-volume`. In the Console,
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
- Do not shorten the startup probe's budget much: on a fresh database Windmill applies all of its
  migrations before `/api/version` answers (the test record counted 646), and the default
  allows 60 s plus 10 × 10 s.
- `/api/version` proves the server is up, not that the database authorization path works — it
  stayed 200 throughout the `SET ROLE` defect described in the Overview.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/version"
  initial_delay_seconds = 60, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3
}
```

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** see exactly what the module tells the application about Redis, and how setting a password changes it.

**You will:** read the injected Redis variables · change the port · set `redis_auth` and observe what is added and what is removed.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

**Windmill does not need Redis.** Its job queue is a table in PostgreSQL, and the Windmill
configuration in this module sets no `REDIS_*` variable and reads none. The `enable_redis`
description says Redis "can be used to back Windmill's queue and caching layers"; nothing in the
module wires that up, and this guide did not verify whether Windmill reads `REDIS_URL` at all.
Treat this lab as an inspection of what the Foundation injects.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Enables Redis integration. When true and no redis_host is provided, defaults to the NFS server IP. Redis can be used to back Windmill's queue and caching layers. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server. Leave blank to default to the NFS server IP when enable_redis is true. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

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
| `""` (baseline) | `REDIS_HOST` = NFS VM IP, `REDIS_PORT` = 6379, `REDIS_URL` (that address with this site's database number; a secret reference when the tenant's Redis has a password) |
| set | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` as a secret reference — **no `REDIS_URL`** |

`REDIS_HOST` equals `NFS_SERVER_IP` when `redis_host` is empty — check both in the same output.

#### Explore further

- Set `enable_redis = true`, `redis_host = ""` and `enable_nfs = false` in a project with no discoverable NFS server: the plan fails, because there is no host to fall back to.

#### Watch out for

- An app that reads only `REDIS_URL` loses its Redis configuration the moment you set `redis_auth`; such an app must build the URL itself from `REDIS_HOST`, `REDIS_PORT` and `REDIS_AUTH`.
- `redis_port` and `redis_auth` describe the server; they do not change it. Setting them wrong yields an app that cannot connect while the deploy succeeds.
- Keep `enable_redis = false` (the default) for Windmill.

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
| `enable_vpc_sc` | `false` | Yes | Enables VPC Service Controls perimeter enforcement for this deployment. Requires an existing VPC-SC perimeter in the project. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. Falls back to 10.0.0.0/8 if discovery finds nothing. (e.g., ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. Set to false to actively enforce the perimeter. |
| `organization_id` | `""` | Yes | GCP Organization ID for the VPC-SC Access Context Manager policy. Must be set explicitly when the project is nested under a folder. |
| `enable_audit_logging` | `false` | **No** | Enables detailed Cloud Audit Logs for all supported GCP services. Recommended for compliance-sensitive environments. |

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
   manual `gcloud` edit (a manual edit would be reverted on the next apply). See Lab 4. Each
   instance adds three workers (`NUM_WORKERS=3`); to change the count per instance, set
   `NUM_WORKERS` in `environment_variables` (Lab 6).

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; a new image builds from that upstream tag and a new revision rolls out, migrating the database on start. Set the exact tag of the release, and take a backup first (step 6): Windmill's migrations do not roll back. See Lab 3.

4. **Manage secrets, storage, and jobs:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Re-run a database job** when credentials and database drift apart (for example after a password-length change): `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. To restore the Windmill role memberships, run `gcloud run jobs execute "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --wait` (idempotent). Init jobs with `execute_on_apply = true` — `db-init` is one — also re-run on every **Update**.

6. **Take a backup before risky changes**: `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Open a database session** for inspection or maintenance. The shared instance is usually private-IP only, so use **Cloud SQL Studio** in the console (database `DB_NAME` and user `DB_USER` from Task 2 — the service name with underscores — and the password from `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). If the instance has a public IP, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="<DB_USER>" --database="<DB_NAME>"` also works.

8. **Mind regional quotas.** This module is always-on by default: it holds 2 vCPU of Cloud Run CPU quota 24/7. Scaling it to `min_instance_count = 0` frees that, but stops Windmill's schedules and workers whenever it scales in (Lab 4) — for a project you are finished with, delete the deployment instead (Task 6). Never use `gcloud run services update --scaling=0`, which pins the service to zero instances permanently while still reporting `Ready`.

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

3. **Windmill's own view** — **Runs** in the Windmill UI lists every script and flow run with its
   logs, and the **Workers** page shows the three workers of each instance and when each last
   checked in. A worker missing there while the service is healthy usually means an instance was
   scaled in.

4. **Audit trail** — with `enable_audit_logging = true` (Lab 22), data-access entries for secrets and KMS appear under **Logging → Logs Explorer** with `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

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
- **`/api/version` is 200 but Windmill cannot author anything:** `workspaces/list`, script or schedule creation fail with `permission denied to set role "windmill_admin"`. The database user is not a member of Windmill's roles — for example because a job of your own named `db-init` replaced the module's (Lab 13). Confirm in Cloud SQL Studio with `SET ROLE windmill_admin;`, then re-run `$SERVICE-db-init`. Creating a workspace succeeds even in this state, so do not take it as proof.
- **Schedules run late or not at all:** check `min_instance_count` is still 1 and `cpu_always_allocated` still `true` (Lab 4). At 0 instances nothing polls the queue; with request-based CPU each job is several times slower.
- **Windmill fails to start with a database error:** the entrypoint builds `DATABASE_URL` from `DB_HOST`, `DB_IP`, `DB_NAME`, `DB_USER` and `DB_PASSWORD`. If `container_image_source`/`container_image` point at the upstream image, that wrapper is skipped and there is no `DATABASE_URL` — return to the custom build.
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the
  DB password secret exists and is accessible to the service account, and the init job completed. `password authentication failed` after an apply that touched `database_password_length` means the secret and the database diverged — re-run `$SERVICE-db-create`. A following `pg_hba.conf … no encryption` line is psql's non-SSL retry, not a TLS problem.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  If you supplied `initialization_jobs` without `db-init`, the database setup no longer runs.
- **A script cannot install packages or call an API:** with `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 5) outbound traffic goes through Cloud NAT; check the NAT exists. With network restrictions, `pip`/`npm` downloads fail inside the script run, not at deploy time.
- **The container stops with `not starting` in its log:** the start script could not set or check the administrator's password. Read the lines above it; the database or the `…-windmill-admin-password` secret is usually the cause.
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use `/api/version` (Lab 14). No uptime check at all: the service scales to zero.
- **Files a script wrote are gone:** anything outside a mounted bucket (Lab 11) is on the instance's own disk and disappears with it.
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
| Lab 5 | Secret `lab-api-key` you created | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 9 | Local `01-create.sql` / `02-insert.sql` files (the bucket copies go with the bucket) | delete locally |
| Lab 5 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 2 | An extra role granted to the **shared** `cloudrun-sa-…` account | `gcloud projects remove-iam-policy-binding` (shown in Lab 2) |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 22 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

**Windmill-specific:** deleting the deployment deletes the database, and with it every workspace,
script, flow, schedule, resource, variable and run Windmill holds. Export what you want to keep
first — a `$SERVICE-db-export` dump (Task 3, step 6), or Windmill's own workspace export — and copy
it out of `gcs-$SERVICE-backups`, which is deleted too. The always-on instance stops billing only
when the deployment is deleted.

---

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Metadata only. |
| `credit_cost` | `75` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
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
| `application_display_name` | `"App_CloudRun Application"` | Yes | Human-readable name for the platform UI and dashboards. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY` (only when `Services_GCP` has not configured the policy). |
| `container_build_config` | see `variables.tf` | Yes | Dockerfile path/content, context, `build_args`, target repo, `base_image` for the custom build. |
| `container_resources` | see `variables.tf` | Yes | CPU/memory limits (optional `cpu_request`, `mem_request`). |
| `db_password_env_var_name` | `""` | Yes | Extra env var holding the password (same secret as `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Yes | Same as above for MySQL plugins. |
| `enable_postgres_extensions` | `false` | Yes | Validation only when deploying `App_CloudRun` directly — extensions are installed only when a wrapper module supplies them. |
| `health_check_config` | see `variables.tf` | Yes | Liveness probe; restarts the container after `failure_threshold` (3) failures every `period_seconds` (30). |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for an initialization or database setup job execution to finish before it aborts. Bounds the provisioners that run jobs via `gcloud run jobs execute --wait`, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own task timeout times (max_retries + 1), plus a margin. |
| `module_writable_secret_ids` | `{}` | Yes | Secret Manager secret IDs where the workload SA needs secretVersionAdder (write) access. Set by app modules whose post-install hooks write values back to SM. Leave empty when deploying standalone. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install in the application database after provisioning. Requires enable_mysql_plugins = true and a MySQL database_type. Common plugins: 'audit_log' (audit logging for compliance), 'validate_password' (password strength enforcement). Verify plugin availability for your specific MySQL version in Cloud SQL before enabling. Not referenced — the plugin list is derived from the application module configuration (local.selected_module.mysql_plugins) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `network_name` | `""` | Yes | VPC to attach to; empty = discover the `Services_GCP` network. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name used on the revision. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database after provisioning via a Cloud Run job. Requires enable_postgres_extensions = true and a PostgreSQL database_type. Common extensions: 'postgis' (geospatial), 'uuid-ossp' (UUID generation), 'pg_trgm' (trigram text search), 'pgcrypto' (cryptographic functions). Not referenced — the extension list is derived from the application module configuration (local.selected_module.postgres_extensions) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `prereq_subnet_cidr_override` | `""` | **No** | Primary subnet CIDR of the **inline** VPC (standalone mode only). Empty = a unique /24 derived per deployment. Ignored on a `Services_GCP` foundation, so this lab does not change it. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for an inline instance (standalone only). |
| `sql_instance_name` | `""` | **No** | Target a specific instance instead of discovery. |
| `startup_probe_config` | see `variables.tf` | Yes | Gate before an instance gets traffic. Fields: `type` (HTTP/TCP), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (10). |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Windmill as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, pin `application_version` to a Windmill release and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size the combined server-and-worker container, understand why one instance and its CPU stay on around the clock, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of Windmill |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | Reschedule the database backup, take one on demand, and see which file a restore actually reads |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against the app database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Windmill with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | Add a bucket and a GCS Fuse mount, and prove a file written there survives a new revision |
| Lab 12 — Database Backend | Find the app's database and credentials, add env-var aliases for them, and run an automatic password rotation end to end |
| Lab 13 — Jobs & Scheduled Tasks | Add your own job chained after `db-init` and a scheduled job that checks Windmill answers |
| Lab 14 — Observability & Health | Tune Windmill's `/api/version` probes, create an uptime check and a custom alert policy |
| Lab 21 — Redis Cache | See exactly which Redis variables the module injects, and how setting `redis_auth` changes them |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
