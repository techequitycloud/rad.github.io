---
title: "Shlink on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Shlink on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Shlink on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Shlink_CloudRun)**

## Overview


**Estimated time:** core path (Tasks 1–2) about 30–40 minutes, most of it waiting for the first
deploy; each feature lab 10–40 minutes; every lab end to end about 7–8 hours.

Shlink is a self-hosted URL shortener with a REST API and visit analytics: you give it a long URL,
it hands back a short one, and it records each visit. It has no built-in web UI — you drive it
through the REST API with an API key (Shlink's separate web client is not part of this module).
The **Shlink on Cloud Run** module deploys it as a single Cloud Run v2 service (gen2) on port
8080, backed by Cloud SQL for PostgreSQL 15 over the Cloud SQL socket.

What the module adds around the official image, read from `Shlink_Common`:

- **A thin custom build.** Cloud Build builds `FROM shlinkio/shlink:<application_version>` (default
  `stable`) with a small entrypoint wrapper, then hands control to the image's own
  `docker-entrypoint.sh`. That script runs Shlink's   installer — which **creates the database schema and the first API key** — before starting the
  server.
- **Short-URL host and scheme.** Shlink composes every short URL from `DEFAULT_DOMAIN` and
  `IS_HTTPS_ENABLED` rather than from the request. The wrapper derives both at start-up from the
  service URL the platform injects (`CLOUDRUN_SERVICE_URL`), unless you set `DEFAULT_DOMAIN`
  yourself.
- **An API key in Secret Manager.** A generated 32-character key is stored as the secret
  `…-shlink-initial-api-key` and injected as `INITIAL_API_KEY`; Shlink registers it on its first
  start against an empty database.
- **A `db-init` job** that creates the database user and database (idempotently) before the service
  starts.

Shlink keeps everything — short URLs, visits, API keys — in PostgreSQL, so the container is
stateless and scales to zero (`min = 0`, `max = 3`). Everything else — networking, identity,
security and monitoring — comes from the App_CloudRun foundation.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not Shlink's
link-management features. It is many labs in one: everyone deploys and verifies a baseline, then
you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  creating a short URL and following it. Everyone does this.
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
| Task 1 | 1 | Deploy Shlink with defaults, read its API key from Secret Manager, create a short URL and follow it | 30–40 min | Baseline (scales to zero) | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Shlink as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, rebuild the image through `application_version`, and see what that does and does not change | 15–20 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory and the instance range, remove the cold start on the first redirect, and split traffic between revisions | 30–40 min | Yes, if you keep an instance warm | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL, and see why Google sign-in in front of a URL shortener breaks its short links | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Pass Shlink settings through environment variables, pin the short-URL domain, and watch a credential-named variable get moved into Secret Manager | 20 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reschedule the database backup, take one on demand, and see which file a restore reads | 20–30 min | Low | A dump of your own to restore (optional) |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Stage ordered SQL scripts in a bucket and have the module run them against Shlink's database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Shlink with a global HTTPS load balancer, a WAF and CDN, and make its short URLs use the new hostname | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Add a bucket and a GCS Fuse mount to a stateless app, and see why Shlink needs neither | 20 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Find Shlink's database and credentials, see which settings really name them, and run an automatic password rotation end to end | 30–40 min | Low | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Chain your own initialization job after the module's `db-init`, and add a scheduled job that calls Shlink's API | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read Shlink's probes, create an uptime check (and learn why it needs a warm instance), and add a custom alert policy | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | See what `enable_redis` injects, and why Shlink does not read it | 10 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives


By the end of this lab you will be able to:

- Deploy Shlink from the RAD platform, retrieve its API key, and prove the short URLs it returns
  carry a real host and redirect.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Explain where Shlink's short-URL domain comes from, and what changes it.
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
- `curl` and `python3` on your workstation, for calling Shlink's REST API.

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

The module names the service `<application_name><tenant_id><8-character hash>` (for example
`shlinkdemo1a2b3c4d`). Task 1 sets `SERVICE`, `SERVICE_URL`, `DB_SECRET` and `API_KEY`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]


1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Shlink (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the Shlink image with Cloud Build, creates the database user and password
   secret, runs the `db-init` job, generates the API-key secret, and starts the service. On its
   first start Shlink's installer creates the schema and registers the API key. First deploys take
   roughly **15–30 minutes**, mostly Cloud SQL when `Services_GCP` has to provide it.

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~shlink" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   KEY_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~shlink-initial-api-key" --format="value(name.basename())" --limit=1)
   API_KEY=$(gcloud secrets versions access latest --secret="$KEY_SECRET" --project="$PROJECT")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"; echo "Key secret: $KEY_SECRET"
   ```

The baseline with defaults: 1 vCPU / 512 MiB, **scale to zero** (`min = 0`, `max = 3`),
request-based CPU, gen2, public ingress, PostgreSQL 15 over the Cloud SQL socket, no buckets
mounted, no NFS, no Redis, and one init job, `$SERVICE-db-init`.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |

## Task 2 — Access & verify the baseline [Manual]


1. Confirm the service is serving (the first call after idle includes a cold start):

   ```bash
   curl -s "$SERVICE_URL/rest/health"; echo        # {"status":"pass","version":"…"}
   ```

2. **Prove the installer ran.** `/rest/health` returns 200 even against an empty database, so check
   the log for the installer:

   ```bash
   gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" \
     AND (textPayload:\"first API key\" OR textPayload:\"shlink-entrypoint\")" \
     --project="$PROJECT" --limit=10 --format="value(textPayload)"
   ```

   Expect `shlink-entrypoint: DEFAULT_DOMAIN=<service host> IS_HTTPS_ENABLED=true` and, on the very
   first start, `Creating first API key... Success!`.

3. **First run: create a short URL and follow it.** Shlink has no sign-in page; the API key is the
   credential.

   ```bash
   curl -s -X POST "$SERVICE_URL/rest/v3/short-urls" \
     -H "X-Api-Key: $API_KEY" -H "Content-Type: application/json" \
     -d '{"longUrl":"https://example.com/","customSlug":"lab1"}' \
     | python3 -c "import json,sys; print(json.load(sys.stdin)['shortUrl'])"
   curl -s -o /dev/null -w "%{http_code} -> %{redirect_url}\n" "$SERVICE_URL/lab1"
   ```

   Expected: a `shortUrl` of the form `https://<service>-<project-number>.<region>.run.app/lab1` —
   a real host, not `https:/lab1` — and a **302** to `https://example.com/`. The host is the
   service URL the foundation injects; it can differ in form from `$SERVICE_URL` (Cloud Run gives
   a service two equivalent addresses). Both serve the same service.

4. **Read the visit back** — this proves writes reach PostgreSQL:

   ```bash
   curl -s "$SERVICE_URL/rest/v3/short-urls/lab1/visits" -H "X-Api-Key: $API_KEY" \
     | python3 -c "import json,sys; print(json.load(sys.stdin)['visits']['pagination'])"
   ```

   Expect `totalItems` of at least 1. These checks repeat what an earlier test recorded on a fresh
   database (installer line, a hosted `shortUrl`, a 302); the visits read-back was not part of
   that record.

5. **Treat `API_KEY` as a password.** Anyone holding it can create, edit and delete every short URL.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Shlink as its own least-privilege service account inside a shared project.

**You will:** add support users and labels · switch the runtime identity to a dedicated service
account · read how the optional IAM-deny fence works and why it needs organisation-level access.
**Time:** 20–25 min · **Cost:** none · **Prerequisites / external setup:** the fence needs
`roles/iam.denyAdmin` and `roles/resourcemanager.tagAdmin`, and `iam.denyAdmin` can only be
granted at **organisation** (or folder) scope — a project Owner alone cannot enable it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users granted IAM access to the project and added as alert recipients. |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources created by this module. |
| `dedicated_service_account_id` | `""` | **No** | Run this application as its OWN service account (this account ID, 6-30 characters: lowercase letters, digits and hyphens) instead of the tenant-shared cloudrun-sa-&lt;tenant>. The dedicated account gets only the network, Cloud SQL client and logging roles project-wide, plus access to this application's own secrets, buckets and jobs, so it cannot read other applications' secrets and they cannot read its. Use it for any application that runs instructions influenced by untrusted input, such as an AI agent. Empty keeps the shared account. Switching a running deployment can break an app that relied on the shared account's project-wide grants. |
| `fence_enabled` | `false` | **No** | Fences this application off inside a shared project: its secrets, buckets, service and jobs are tagged, and an IAM deny policy lets only its own service account and fence_administrators reach them, so the tenant-shared account loses its project-wide access to them. Requires dedicated_service_account_id. The deployer needs roles/resourcemanager.tagAdmin and roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Email addresses of people who may still reach this application's fenced resources when fence_enabled is on: whoever deploys it, and break-glass administrators. (e.g., ['admin@example.com']) |

#### Step 1 — Configure

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "links" } # lowercase keys/values
dedicated_service_account_id = "shlink-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: shlink-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~shlink-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Shlink still works under the new identity (DB and API-key secrets, Cloud SQL reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/rest/health"   # expect 200
```

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- Read the secret's IAM policy to see the per-secret grant:
  `gcloud secrets get-iam-policy "$KEY_SECRET" --project="$PROJECT"`.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves Shlink back to the shared account.
- Verified on App_CloudRun (dedicated account, labels, alert policies, fence guard); this
  module adds nothing to Group 2.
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

> **Objective:** change how Shlink is named in the platform, rebuild its image through
> `application_version`, and see exactly what that controls.

**You will:** set the display name and description · change `application_version` and watch a new
build and revision roll out · read which Shlink release you are actually running.
**Time:** 15–20 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"shlink"` | **No** | Internal identifier for the application. Used as a base name for Cloud Run service, Artifact Registry repo, and Secret Manager secrets. Must be lowercase with no spaces. (e.g., 'shlink') |
| `display_name` | `"Shlink"` | Yes | Human-readable name for the application shown in the platform UI. (e.g., 'Shlink') |
| `description` | see `variables.tf` | Yes | Brief description of the application. (e.g., 'Shlink self-hosted URL shortener') |
| `application_version` | `"stable"` | Yes | Version tag applied to the container image. Increment to trigger a new image build. (e.g., 'stable', '4.4.0') |
| `admin_username` | `"shlink"` | Yes | Not used by Shlink (Shlink uses API keys, not admin user accounts). Retained for wrapper interface parity. |

What the code does with each:

- `display_name` and `description` reach the foundation through the shared configuration: the
  description is written onto the Cloud Run service and the display name labels the monitoring
  dashboard.
- `application_version` **chooses the Shlink release**. It is the tag of the `shlinkio/shlink`
  image the build starts from, and the tag of the image built; changing it triggers a new Cloud
  Build. A tag that does not exist makes the build fail, and the running site stays as it was.
  Moving to a newer release can upgrade the database, which cannot be undone without a backup. The
  default, `stable`, is a moving tag: a rebuild on it can bring a newer release.
- `admin_username` is passed to the shared configuration and used nowhere; Shlink has no admin
  account. It is inert.

This lab uses `5.2.1`, a fixed tag that was the same image as `stable` when this guide was
written. `stable` moves, so check what you run now (`curl -s "$SERVICE_URL/rest/health"`). If it is
newer than 5.2.1, use that number instead: do not move to an older release. Take a backup first
(Lab 7).

#### Step 1 — Configure

```hcl
display_name        = "Shlink (lab)"
description         = "Shlink URL shortener — lab walkthrough"
application_version = "5.2.1"     # was "stable" — forces a rebuild
```

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build (~3–5 min) and creates a new
revision; the name fields update the service in place. Nothing is destroyed, and your short URLs
are untouched — they live in PostgreSQL.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # …/shlink:5.2.1 (or its digest)
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description
curl -s "$SERVICE_URL/rest/health"; echo        # the Shlink version actually running
```

Expected: the image tag is `5.2.1`, a new revision serves 100 % of traffic, the description is
yours, and `/rest/health` reports version `5.2.1`. Custom builds and version-triggered revisions
are verified on App_CloudRun; not re-run on this module.

#### Explore further

- An earlier test recorded that a rebuild under an **unchanged** tag did not reach the running service on
  its own (Terraform reported success while the old revision kept serving). After a rebuild,
  always confirm a new revision exists, as above.

#### Watch out for

- **A newer release can upgrade your database.** Shlink runs its migrations on start. An upgrade
  cannot be undone without a backup.
- **`stable` moves.** A rebuild on it can bring a newer release. Set a fixed tag to stay on one.
- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded in
  every resource name; a change creates a brand-new service, database and secrets and orphans or
  destroys the old ones. The API-key secret is named after `application_name` too.

#### Revert

Restore `display_name = "Shlink"`, the default description and `application_version = "stable"`
(another build; if `stable` has moved, it brings the newer release).

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Shlink, decide whether its first redirect after idle may be slow, and roll
> out safely with traffic splitting.

**You will:** resize CPU/memory and the instance range · keep one instance warm and see the cost
trade-off · tag and split traffic between revisions.
**Time:** 30–40 min · **Cost:** none at the defaults; an always-warm instance bills around the
clock · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only (secrets, storage, IAM) without deploying the Shlink container. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance in millicores. (e.g., '1000m', '2000m') |
| `memory_limit` | `"512Mi"` | Yes | Memory limit allocated to each container instance. (e.g., '512Mi', '1Gi') |
| `min_instance_count` | `0` | Yes | Minimum number of Cloud Run container instances to keep running at all times. Defaulted to 0 (scale-to-zero): Shlink is stateless request/response (short-URL redirects + REST API), so it costs nothing when idle; the trade-off is a ~5-15s cold start on the first redirect/API call after idling. Set to 1 to eliminate that cold start for latency-sensitive links. (e.g., 0) |
| `cpu_always_allocated` | `false` | Yes | Keep CPU between requests (instance-based billing). Needed for work the app does without a request: schedulers, queue workers, timed jobs. Default `false`: CPU only while a request is served, which costs less. |
| `max_instance_count` | `3` | Yes | Maximum number of Cloud Run container instances. (e.g., 3) |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended). |
| `timeout_seconds` | `300` | Yes | Maximum request duration in seconds before Cloud Run returns 504. Valid range: 0–3600. (e.g., 300) |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar for secure Unix socket connections to Cloud SQL PostgreSQL. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Cloud Run service resource. |
| `container_port` | `8080` | Yes | TCP port the Shlink container listens on. Shlink defaults to 8080. (e.g., 8080) |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by Cloud Run. Use 'http1' or 'h2c'. |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `traffic_split` | `[]` | Yes | Traffic allocation across Cloud Run revisions for canary or blue-green deployments. All entries must sum to 100. Leave empty to send all traffic to the latest revision. |

The module's own reasoning, from the `min_instance_count` description: Shlink only does work
inside requests (redirects and API calls), so it scales to zero and costs nothing while idle; the
price is a cold start of several seconds on the first redirect after a quiet period. This wrapper
does not offer `cpu_always_allocated`, and Shlink has no background loop that would need it.

#### Step 1 — Configure

```hcl
cpu_limit           = "1000m"
memory_limit        = "1Gi"
min_instance_count  = 1        # no cold start on the first redirect
max_instance_count  = 3
service_labels      = { tier = "links" }
service_annotations = { "lab/owner" = "<your-email>" }
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 2–3 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|tier:|lab/owner"
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/lab1"    # 302, no cold start
```

Expected: `memory: 1Gi`, `minScale: '1'`, `maxScale: '3'`, your label and annotation, and a fast
302 even after the service has been idle. Resizing and scaling settings are verified on
Odoo_CloudRun; latency was not measured on Shlink.

#### Explore further

- **Traffic splitting / canary.** List revisions, then send 10 % to the newest and keep 90 % on
  the previous one:

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Verify with `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"`. Both
  revisions share the database, so short URLs created through either are visible to both.
- Try `min_instance_count = 4` with `max_instance_count = 3` to see the plan-time validation.

#### Watch out for

- Shlink's documentation recommends a shared Redis for locks and caching when several instances
  run; this module does not wire one (Lab 21). At `max_instance_count = 3` that has not been
  observed to cause a problem, but it was not load-tested either.
- `min_instance_count = 1` is the precondition for an uptime check (Lab 14) — and it costs an
  always-on instance.

#### Revert

```hcl
cpu_limit           = "1000m"
memory_limit        = "512Mi"
min_instance_count  = 0
max_instance_count  = 3
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Shlink's `run.app` URL, and understand what
> putting Google sign-in in front of a URL shortener does to its links.

**You will:** restrict ingress and observe the distinct 404 · read (or apply) IAP and see the
plan-time guardrails.
**Time:** 15 min (ingress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the
Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Controls which traffic sources can reach the Cloud Run service. Use 'all', 'internal', or 'internal-and-cloud-load-balancing'. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Controls which outbound traffic is routed through the VPC network. Use 'ALL_TRAFFIC' or 'PRIVATE_RANGES_ONLY'. |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy to require Google identity authentication. When enabled configure iap_authorized_users and iap_authorized_groups. |
| `iap_authorized_users` | `[]` | Yes | Users granted access through IAP. Use format 'user:email@example.com'. |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. Use format 'group:name@example.com'. |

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
curl -s "$SERVICE_URL/rest/health" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/rest/health` returns 200. Ingress and IAP
behaviour are verified on Odoo_CloudRun.

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/lab1"` now
  returns **403** instead of a 302. Only signed-in, authorised users can follow a short link — fine
  for an internal link service, useless for links you hand to the public. API clients using
  `X-Api-Key` are blocked too, because IAP sits in front of Shlink's own key check.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; Shlink's own JSON 404 =
  an unknown slug or path.
- With internal ingress, short links stop working for everyone outside the VPC.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.

#### Revert

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

---

### Lab 6 — Environment Variables & Secrets (Group 6)

> **Objective:** configure Shlink through environment variables, pin the domain its short URLs
> use, and see the module keep credential-looking values out of plain text.

**You will:** set Shlink options as env vars · reference an existing Secret Manager secret · watch a
credential-named variable get converted to a secret automatically.
**Time:** 20 min · **Cost:** negligible (one or two secrets) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision. Use for non-sensitive Shlink configuration (e.g. DEFAULT_DOMAIN, GEOLITE_LICENSE_KEY). For sensitive values use secret_environment_variables instead. |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created before proceeding. Allows Secret Manager replication to complete. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Set to null to disable. (e.g., '2592000s' for 30 days) |

`environment_variables` is merged on top of the module's own `DB_DRIVER = postgres` and
`DB_PORT = 5432`. Two Shlink variables matter most here:

- `DEFAULT_DOMAIN` — if you set it, the entrypoint wrapper leaves it alone and every short URL uses
  it. Leave it unset and the wrapper uses the service's `run.app` host.
- `IS_HTTPS_ENABLED` — derived from the service URL's scheme unless you set it; `true` on Cloud Run.

#### Step 1 — Configure

Create the secret you will reference (pinned to your region, which RAD-managed projects require):

```bash
printf 'lab-secret-value' | gcloud secrets create shlink-lab-marker --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  TIMEZONE          = "UTC"
  SMTP_PASSWORD     = "not-a-real-password"   # credential-named: will be moved to Secret Manager
}
secret_environment_variables            = { SHLINK_LAB_SECRET = "shlink-lab-marker" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

#### Step 2 — Apply

Expect one new secret (for `SMTP_PASSWORD`), IAM grants on the secrets, and a new revision.
About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (TIMEZONE|DB_DRIVER|SHLINK_LAB_SECRET|SMTP_PASSWORD|INITIAL_API_KEY)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-smtp-password"
```

Expected: `TIMEZONE` and `DB_DRIVER` have plain `value:` lines; `SHLINK_LAB_SECRET`,
`SMTP_PASSWORD` and `INITIAL_API_KEY` have `secretKeyRef` blocks (no plaintext); a secret for
`SMTP_PASSWORD` exists. Verified on App_CloudRun and Odoo_CloudRun.

#### Explore further

- **Pin the short-URL domain.** If a domain of yours already points at this service (Lab 10), set
  `DEFAULT_DOMAIN = "s.<your-domain>"` here and re-apply; the start-up log line
  `shlink-entrypoint: DEFAULT_DOMAIN=…` shows your value, and new and existing short URLs are
  returned with it (Shlink composes the URL when it is read). Not measured on this module.
- **Visit geolocation.** Shlink resolves visitor locations with a GeoLite database when given a
  `GEOLITE_LICENSE_KEY`; put that key in `secret_environment_variables`, not in plain env. Not
  exercised here.

#### Watch out for

- Secrets are read when an instance starts. A new version of a referenced secret reaches Shlink
  only on the next instance or revision.
- `INITIAL_API_KEY` is only used against an empty database. Rotating its secret later does not
  change the key Shlink already stored; create and revoke keys through Shlink instead.
- In a RAD-managed project, secrets must be pinned to the deployment region; a secret with
  automatic (global) replication is refused by the location policy.

#### Revert

```hcl
environment_variables                   = {}
secret_environment_variables            = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

Then delete the secret you created: `gcloud secrets delete shlink-lab-marker --project="$PROJECT" --quiet`.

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
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated database backup. Leave empty to disable. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Days to retain backup files in the GCS backup bucket. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. Configure backup_source, backup_file, and backup_format before enabling. |
| `backup_source` | `"gcs"` | **No** | Source for backup import. Use 'gcs' or 'gdrive'. |
| `backup_format` | `"sql"` | Yes | Format of the backup file. (e.g., 'sql', 'gz', 'tar') |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

The foundation's import reads `backup_file`, a bare file name inside the module's backups bucket.
Nothing stages a file there for Shlink, so to restore you upload your dump under that name first.
For Shlink the database is everything: short URLs, visits, API keys.

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Step 2 — Apply

**Update**. Updates the Cloud Scheduler job and the backup job's retention setting (~2 min).

#### Step 3 — Verify

```bash
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Expect the new schedule, a single lifecycle rule that only clears `unfinished-backups/`
after 2 days (the 21 days are applied by the backup job: from its next run it removes
archives in `backups/` older than that and keeps the newest three), and a new dump file in
the backups bucket after the export. Verified on
Odoo_CloudRun, which calls the same foundation
code; this step was not re-run on this module.

#### Explore further

- Trigger the scheduled path instead of the job: `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restoring (read from the code, not run on this module).** A backup goes only into an **empty** database; on a site that has data the import stops and changes nothing. So make a second deployment with another `application_name` and `deploy_application = false`, and copy the backup file into its backups bucket. Then update that deployment with `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (the file name only) and `backup_format = "auto"`. Check the result, then set `enable_backup_import = false`. Shlink applies any newer migrations on its next start.

#### Watch out for

- A restored database brings its own API keys with it; the key in this deployment's secret works
  only if it is among them.
- `backup_file` is a filename, not a URI. A wrong name fails the import job, and the apply with it.

#### Revert

```hcl
enable_backup_import  = false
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
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger that auto-builds on GitHub push. Requires github_repository_url and token. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository for CI/CD. (e.g., 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Yes | GitHub Personal Access Token for Cloud Build authentication. Required when enable_cicd_trigger is true. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App, as an alternative to a PAT. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced configuration for the Cloud Build trigger. |
| `enable_cloud_deploy` | `false` | **No** | Switches CI/CD to a managed Cloud Deploy pipeline with promotion stages. Requires enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of promotion stages for the Cloud Deploy pipeline. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image and lets Cloud Run check images against the project's Binary Authorization policy. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the policy requires attestations. The policy belongs to the whole project and is set in Services_GCP (binauthz_evaluation_mode). |

#### Step 1 — Configure

Binary Authorization (no external setup). The enforcement mode is the Foundation's `ALWAYS_ALLOW`:
this wrapper declares `binauthz_evaluation_mode` only as a hidden Appendix variable and does not
forward it.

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

#### Explore further

- **Guard rail.** Submit `enable_cloud_deploy = true` without `enable_cicd_trigger`: the plan fails with an explicit message.
- **Cloud Deploy** *(external)*: with the trigger working, set `enable_cloud_deploy = true`. Inspect `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` and the stage services `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. Promotion into `prod` waits for approval (`require_approval = true`).

#### Watch out for

- **This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations; that is set in `Services_GCP` (`binauthz_evaluation_mode`) and counts for the whole project, rollbacks included.
- Cloud Deploy is a **second code path**: each stage has its own service, database and jobs, so each stage's Shlink has its own short URLs and its own stage URL as `DEFAULT_DOMAIN`.
- Verified on App_CloudRun (Binary Authorization read-back and the plan-time Cloud Deploy guard); the GitHub and Cloud Deploy paths need external setup and are *code only* for this module.
- The GitHub token is needed only for the first connection; it is then kept in Secret Manager.

#### Revert

Set `enable_binary_authorization = false` (and `enable_cicd_trigger = false`, `enable_cloud_deploy = false` if you set them). The service drops its policy reference; the trigger and pipeline are removed. The attestor and the signing key belong to the whole project and are not removed.

---

### Lab 9 — Custom Initialisation & SQL (Group 9)

> **Objective:** run your own ordered SQL scripts against Shlink's database as part of a
> deployment.

**You will:** stage two interdependent scripts in a bucket · run them through the module's job ·
prove they ran in lexicographic order with the app user's privileges.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket for your `.sql`
files; this lab uses the module's backups bucket, `gcs-$SERVICE-backups`.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket against the database after provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing SQL scripts. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket for SQL scripts. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as the root database user. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for an inline NFS GCE VM when no existing server is found. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

`nfs_instance_name` and `nfs_instance_base_name` sit in this group but are not about SQL: they
choose which shared NFS server the module would mount, and matter only with `enable_nfs = true`
(Lab 11). Leave them empty.

#### Step 1 — Configure

Stage two scripts where the second depends on the first, so the wrong order would fail loudly. Use
a table name Shlink does not own:

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-backups/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-backups"   # paste the real bucket name ($SERVICE expanded)
custom_sql_scripts_path     = "sqlscripts"
custom_sql_scripts_use_root = false                     # prove the app user has enough privilege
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

Expect `Found 2 SQL script(s)`, then `01-create.sql` → `CREATE TABLE` before `02-insert.sql` →
`INSERT 0 1`, and no `relation does not exist`. Verified on Odoo_CloudRun (PostgreSQL);
not re-run on this module.

#### Explore further

- Set `enable_custom_sql_scripts = true` with an empty path and read the plan-time error (an empty
  prefix would silently run nothing).

#### Watch out for

- **Do not alter Shlink's own tables** with custom SQL; Shlink migrates its schema on start, and a
  hand-made change can break the next migration.
- Every `.sql` under the prefix runs on every apply where the job executes — write idempotent
  scripts (`IF NOT EXISTS`).
- `use_root = true` runs arbitrary SQL with instance-wide privileges on a **shared** instance.

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket/path; apply. Delete the staged files:
`gcloud storage rm "gs://gcs-$SERVICE-backups/sqlscripts/**"`. Drop `lab_order` in Cloud SQL
Studio if you like.

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Shlink behind a global HTTPS load balancer with a web application firewall,
> optional CDN and a hostname with a managed certificate — and keep its short URLs pointing
> somewhere that works.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Shlink on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · point
Shlink's short-URL domain at the new hostname.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_domains` | `[]` | Yes | Custom domain names for the Cloud Armor Load Balancer. DNS must point to the LB IP before certs can be provisioned. Only used when enable_cloud_armor is true. |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer. Only used when enable_cloud_armor is true. |
| `max_images_to_retain` | `7` | Yes | Maximum container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | Automatically delete untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which container images are eligible for deletion. Set to 0 to disable age-based deletion. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `enable_cloud_armor` | `false` | **No** | Enables Cloud Armor WAF fronted by a Global HTTPS Load Balancer. When enabled configure application_domains. |
| `admin_ip_ranges` | `[]` | Yes | IP CIDR ranges permitted for administrative access. |

The three image-retention settings are described as cleaning up old images; they cannot prune the
**shared** Artifact Registry repository that `Services_GCP` owns.

#### Step 1 — Configure

```hcl
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = false                 # see Watch out for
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

gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Shlink through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/rest/health"                                  # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/lab1"                                         # 302
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/rest/health?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/rest/health"                                     # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, the rules include your admin range,
preconfigured WAF rules and a rate-based ban, and the probe URL returns **403**. The load
balancer, WAF and nip.io certificate are verified on Odoo_CloudRun; nothing here was measured
on Shlink.

**Now look at a short URL.** Create one through the load balancer and read its `shortUrl`:

```bash
curl -s -X POST "https://$LB_HOST/rest/v3/short-urls" -H "X-Api-Key: $API_KEY" \
  -H "Content-Type: application/json" -d '{"longUrl":"https://example.com/","customSlug":"lab2"}' \
  | python3 -c "import json,sys; print(json.load(sys.stdin)['shortUrl'])"
```

From the code, it still carries the **`run.app` host**: the wrapper derives `DEFAULT_DOMAIN` from
`CLOUDRUN_SERVICE_URL`, which is always the `run.app` address — and that address now returns 404.
Fix it by setting the domain yourself (Lab 6), then re-apply:

```hcl
environment_variables = { DEFAULT_DOMAIN = "<LB_HOST value>" }   # or your custom domain
```

New and existing short URLs are then returned on the load-balancer host. Not measured on this
module.

#### Explore further

- **Custom domain:** create an `A` record for `s.<your-domain>` pointing at `LB_IP`, set
  `application_domains = ["s.<your-domain>"]` and `DEFAULT_DOMAIN = "s.<your-domain>"`. Watch the
  certificate until it is `ACTIVE`.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200 until
  then.
- **Do not cache redirects.** With `enable_cdn = true` the edge may cache a 302, so edits to a short
  URL's target and visit counts can stop reflecting reality. Check Shlink's cache headers before
  turning CDN on.
- The WAF inspects request bodies too. Long URLs containing query strings that look like SQL or
  script can be refused with 403 when you create them; read the policy's logs before loosening a
  rule.
- The uptime check (Lab 14) moves to the load-balancer hostname when Cloud Armor is on.

#### Revert

```hcl
enable_cloud_armor    = false
enable_cdn            = false
admin_ip_ranges       = []
application_domains   = []
environment_variables = {}      # drop the pinned DEFAULT_DOMAIN
```

Reverting deletes the load balancer, policy, certificate and IP and sets ingress back to `all`;
short URLs return to the `run.app` host. Remove any DNS record you created.

---

### Lab 11 — Cloud Storage & NFS (Group 11)

> **Objective:** add a bucket and a GCS Fuse mount to a stateless app, and see what a revision
> change keeps and loses.

**You will:** create a bucket and mount it · write a file through the mount and read it from
Cloud Storage · confirm Shlink itself needs neither.
**Time:** 20 min · **Cost:** small · **Prerequisites / external setup:** the CMEK options create a KMS
key ring and keys; they are not exercised here.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | List of GCS buckets to provision. Only used when create_cloud_storage is true. |
| `enable_nfs` | `false` | **No** | Mounts the shared NFS share (served by the `Services_GCP` NFS VM) at `nfs_mount_path`. Shlink does not use it. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. |
| `gcs_volumes` | `[]` | **No** | GCS buckets to mount as filesystem volumes using GCS Fuse. Shlink stores all data in PostgreSQL and needs no persistent filesystem, so this is empty by default. Requires gen2 execution environment. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS key for storage encryption. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption on Artifact Registry. |

Shlink keeps all its data in PostgreSQL. The shared configuration creates no bucket and mounts no
volume, `storage_buckets` is empty and `enable_nfs` is off. Anything you add here is for your own
use; Shlink will not write to it.

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [{ name_suffix = "exports" }]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry with the same name
  { name = "exports", bucket_name = "", mount_path = "/mnt/exports", readonly = false },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-exports` and rolls a new revision with the mount. About 3 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"           # gcs-$SERVICE-exports at /mnt/exports, plus /cloudsql
echo "hello from the lab" > lab.txt && gcloud storage cp lab.txt "gs://gcs-$SERVICE-exports/"
```

Expected: the bucket exists and is mounted at `/mnt/exports`; any instance sees `lab.txt` there.
Cloud Run has no shell into a running instance, so read files through the bucket, not the
container. GCS Fuse mounts are verified on Odoo_CloudRun.

#### Explore further

- `enable_nfs = true` would mount the shared NFS share at `nfs_mount_path` (`/mnt/nfs`). Shlink does
  not use it; it is not update-safe, and the plan refuses `execution_environment = "gen1"` with it.
- `manage_storage_kms_iam = true` encrypts the module's buckets with a customer-managed key; check
  with `gcloud storage buckets describe "gs://gcs-$SERVICE-exports" --format="value(default_kms_key)"`.

#### Watch out for

- Removing an entry from `storage_buckets` deletes that bucket and its contents (`force_destroy`
  defaults to true).

#### Revert

```hcl
storage_buckets = []
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-exports` and its contents.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** find Shlink's database identity and credentials, and rotate the password
> automatically without breaking Shlink.

**You will:** confirm which variables really name the database · read the injected connection ·
enable automatic password rotation and run it end to end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) ·
**Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `db_name` | `"shlink"` | Yes | Name of the database to create within the Cloud SQL PostgreSQL instance. (e.g., 'shlink') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"shlink"` | Yes | Username of the database user created for the Shlink application. (e.g., 'shlink') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine to provision. Shlink supports PostgreSQL. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database user password. Valid range: 16–64. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `db_password_env_var_name` | `"DB_PASSWORD"` | Yes | Environment variable name under which the database password is injected into the container. Shlink reads DB_PASSWORD directly so this is pre-set to that name. Override only if you need to change it. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. Requires secret_rotation_period to be set. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a database password rotation before restarting the Cloud Run service. (e.g., 90) |

What is live here, read from the code:

- `db_name` and `db_user` are passed into the shared configuration but **do not name anything**:
  the foundation always names the database and user after the service and injects them as
  `DB_NAME` and `DB_USER`, which is what Shlink and the `db-init` job use.
- `db_password_env_var_name = "DB_PASSWORD"` names the variable that already carries the password,
  so it adds nothing.
- `database_type` offers `POSTGRES_15` and `NONE`. Shlink needs a database; `NONE` is not a working
  configuration for it.

#### Step 1 — Configure

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Step 2 — Apply

**Update**. Adds the rotation job, dispatcher service, Eventarc trigger and a dedicated rotator
service account (~4 min).

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 -E "name: DB_"

gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/lab1"      # still 302
```

Expect `DB_DRIVER = postgres`, `DB_HOST` the socket directory
`/cloudsql/<project>:<region>:<instance>`, tenant-prefixed `DB_NAME`/`DB_USER` (not `shlink`), and
`DB_PASSWORD` as a secret reference; then `=== Rotation complete. … ===`, a new `ENABLED` version
with the previous one `DISABLED`, and the short link still redirecting. Rotation is verified on
App_CloudRun and Odoo_CloudRun; not re-run on Shlink. The redirect check is a
database read, which `/rest/health` alone would not prove.

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** It writes a new
  password to Secret Manager while the database still holds the old one. Recover by re-running the
  module's idempotent `db-init` job, which resets the user's password from the secret:
  `gcloud run jobs execute "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --wait`.
  Use `enable_auto_password_rotation` to change passwords.

#### Revert

```hcl
enable_auto_password_rotation  = false
rotation_propagation_delay_sec = 90
```

The rotation job, dispatcher, trigger and rotator account are removed; the database keeps the most
recent password, which matches the latest secret version.

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring jobs around Shlink without losing the module's
> `db-init` job.

**You will:** chain your own job after the built-in `db-init` job · add a nightly job that calls
Shlink's API with its key · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Cloud Run jobs executed once during deployment to initialise the application. The default db-init job creates the PostgreSQL database and user; Shlink runs its schema migrations automatically on startup. |
| `cron_jobs` | `[]` | Yes | Recurring scheduled tasks deployed as Cloud Run jobs triggered by Cloud Scheduler. |

The module ships one init job, `db-init` (`postgres:15-alpine` running `Shlink_Common`'s
`db-init.sh`), which creates or updates the database user and database. Your own jobs run
next to it.

#### Step 1 — Configure

```hcl
initialization_jobs = [
  { # your job, chained after db-init
    name = "lab-marker", description = "Runs after db-init"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab init job ran'; date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "link-count", schedule = "17 3 * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -s -H \"X-Api-Key: $LAB_API_KEY\" \"$CLOUDRUN_SERVICE_URL/rest/v3/short-urls?itemsPerPage=1\""]
  secret_env_vars = { LAB_API_KEY = "<the KEY_SECRET name from Task 1>" }
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

Cron jobs receive the foundation's environment, which
includes `CLOUDRUN_SERVICE_URL`.

#### Step 2 — Apply

Creates `$SERVICE-lab-marker`, `$SERVICE-link-count` and the scheduler trigger, and runs the init
chain in order. About 5 minutes.

#### Step 3 — Verify

```bash
for J in db-init lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-link-count-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-link-count-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-link-count\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"          # JSON with pagination.totalItems
```

Expected: both init jobs succeeded, `lab-marker` after `db-init`; the scheduler is `ENABLED` with
your cron; the manual run logs Shlink's JSON reply. Job chaining and cron scheduling are verified
on Odoo_CloudRun; not re-run on Shlink.

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- The `db-init` script registers its Cloud SQL proxy shutdown handler before its first exit, so it
  completes cleanly on every path.

#### Watch out for

- Your own jobs run next to the built-in `db-init`; you need not repeat it. Only a job that is itself
  named `db-init` replaces the built-in one.
- `script_path` is relative to the module directory, as shown.
- Init jobs run plain containers with your command; they do not run Shlink's installer.
- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

The module's `db-init` comes back; your jobs and the trigger are deleted.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** read Shlink's probes, create an uptime check that means something, and add your
> own metric alert.

**You will:** read the live probes · keep an instance warm and add an uptime check · add a
request-volume alert.
**Time:** 20 min · **Cost:** small (uptime check; plus an always-on instance) · **Prerequisites:**
`support_users` (Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration. Shlink exposes /rest/health (unauthenticated, HTTP 200). |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration. Uses /rest/health to verify Shlink is running. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

Both probes target `/rest/health`, Shlink's unauthenticated health endpoint, and are live: they
go through the shared configuration onto the revision. The startup probe allows about five
minutes for a first start, which includes Shlink's installer and migrations.

#### Step 1 — Configure

```hcl
min_instance_count  = 1          # Lab 4; an uptime check is created only with a warm instance
uptime_check_config = { enabled = true, path = "/rest/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "shlink-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 1000
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Step 2 — Apply

Creates the uptime check, its failure alert (when `support_users` is set) and your alert policy.
About 3 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|path:|periodSeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: both probes on `/rest/health`; an uptime check `$SERVICE-uptime-check` on
`/rest/health`; a policy `$SERVICE-shlink-request-volume`. Probes, uptime checks and alert policies
are verified on Odoo_CloudRun.

#### Explore further

- Leave `min_instance_count = 0` and enable the uptime check: no check is created. That is
  deliberate — a check against a scale-to-zero service either reports it down while it sleeps or
  keeps it warm and silently bills it as always-on.
- `/rest/health` returned 200 while Shlink's database was empty. For a check that proves
  more, follow a short URL you created as a canary — `/lab1` returns a 302, and an uptime check
  expects a 2xx by default, so you would need to configure it to accept that.

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself.
- Every request a check makes to a short link is recorded as a visit.

#### Revert

```hcl
min_instance_count  = 0
uptime_check_config = { enabled = false, path = "/rest/health" }
alert_policies      = []
```

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** see what `enable_redis` injects, and why Shlink does not use it as wired.

**You will:** read the Redis settings · (optionally) enable Redis and read the injected variables.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** a Redis endpoint, or the
shared NFS VM (which co-hosts Redis) via `enable_nfs = true`.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Enables Redis. Shlink can optionally use Redis for caching/locking in multi-instance setups; left disabled by default. |
| `redis_auth` | `""` | Yes | Redis authentication password. Leave empty if Redis does not require auth. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |
| `redis_host` | `""` | Yes | Redis server hostname or IP. Required when enable_redis is true. |
| `redis_port` | `"6379"` | Yes | Redis server TCP port. (e.g., '6379') |

The `enable_redis` description says Shlink can use Redis for caching and locking. Shlink reads its
Redis connection from `REDIS_SERVERS`; the foundation injects `REDIS_HOST`, `REDIS_PORT` and
`REDIS_URL`, and the module maps none of them to `REDIS_SERVERS`. So turning `enable_redis` on adds
variables that Shlink ignores.

#### Step 1 — Configure

```hcl
enable_redis = true
redis_host   = "<redis-ip>"      # or leave empty with enable_nfs = true to use the NFS VM's Redis
```

#### Step 2 — Apply

**Update** (not update-safe: the form warns). A new revision, about 2 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 REDIS
```

Expected: `REDIS_HOST`, `REDIS_PORT` and `REDIS_URL`, and no `REDIS_SERVERS`. The foundation's
Redis injection is verified on App_CloudRun.

#### Explore further

- To actually give Shlink Redis, set `REDIS_SERVERS` yourself in `environment_variables` (Lab 6), in
  the form Shlink's documentation gives for it. Not exercised on this module.

#### Watch out for

- With `enable_redis = true` and no `redis_host`, the injected host depends on the NFS VM; this
  wrapper has no plan-time check for that combination.

#### Revert

```hcl
enable_redis = false
redis_host   = ""
```

---

### Lab 22 — VPC Service Controls & Audit Logging (Group 22)

> **Objective:** enable detailed audit logging, and request a VPC-SC perimeter while checking honestly whether one was created.

**You will:** turn on DATA_READ/DATA_WRITE/ADMIN_READ audit logs and read the project config back · request a dry-run VPC-SC perimeter · compare what you asked for with the module's outputs.
**Time:** 20–30 min · **Cost:** yes — detailed audit logs increase Cloud Logging volume · **Prerequisites / external setup:** **[External setup required]** for VPC-SC: the project must belong to a GCP **organisation**, the deployer needs org-level Access Context Manager rights, a folder-nested project needs `organization_id`, and `admin_ip_ranges` must be non-empty. Audit logging needs nothing external. In RAD-managed projects the VPC-SC fields are hidden.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Enables VPC Service Controls perimeter enforcement. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. Auto-discovered when empty. |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. |
| `organization_id` | `""` | Yes | GCP Organization ID for the VPC-SC Access Context Manager policy. Auto-discovered when empty. |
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

#### Explore further

- Read a secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) and find the DATA_READ entry for it in Logs Explorer — it only exists with audit logging on.

#### Watch out for

- `vpc_sc_dry_run = false` on first enable can block Cloud Build, deployments and the running app at once if any identity or IP is missing from the access levels.
- With an empty `admin_ip_ranges`, VPC-SC is skipped to avoid locking administrators out.
- A perimeter governs calls to Google APIs, not the public redirects Shlink serves.
- Audit logging and the VPC-SC skip path are verified on App_CloudRun.

#### Revert

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

## Task 3 — Operate & keep it running (Day-2) [Manual]


1. **Inspect the service and its revisions:**

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Scale** by changing the CPU/memory and instance inputs and clicking **Update** — the module
   owns the service spec (Lab 4).

3. **Update Shlink** by setting a newer release in `application_version` through **Update**; the
   build starts from that `shlinkio/shlink` tag, and Shlink migrates its database on start (Lab 3).
   Take a backup first, and confirm a new revision was created.

4. **Manage API keys.** The key in the `…-shlink-initial-api-key` secret is Shlink's first key. Create
   and revoke further keys with Shlink's own tooling or API; the module does not manage them.

5. **Re-run the database job** when credentials and database drift apart:
   `gcloud run jobs execute "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --wait`.

6. **Take a backup before risky changes:**
   `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait`.

7. **Never use `gcloud run services update --scaling=0`** to save cost: it pins the service to zero
   instances permanently while still reporting `Ready`, and every short link stops working. The
   default `min_instance_count = 0` already scales to zero.

---

## Task 4 — Observe: Logging & Monitoring [Manual]


1. **Logs** — from the CLI or the Logs Explorer:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   ```

   Logs Explorer filter:
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`. The
   `shlink-entrypoint:` line at each start shows the short-URL domain in use.

2. **Monitoring** — open the Cloud Run dashboard for the service and review request count (each
   redirect is one request), latency (cold starts show as spikes after idle), instance count and
   CPU / memory utilisation. The module creates CPU and memory alert policies when monitoring is
   configured (`support_users`, `alert_policies` or an uptime check).

3. **Visit analytics** live in Shlink, not in Cloud Monitoring: read them with
   `GET /rest/v3/short-urls/<slug>/visits` (Task 2).

4. **Audit trail** — with `enable_audit_logging = true` (Lab 22), data-access entries for the API-key
   and database secrets appear under **Logging → Logs Explorer** with
   `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Task 5 — Troubleshoot & debug [Manual]


Durable techniques for the failure modes you are most likely to hit.

- **Revision unhealthy / service won't serve:** inspect the latest revision and its logs.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **`/rest/health` is 200 but API calls fail with `relation "api_keys" does not exist`:** the schema
  was never created — the installer did not run. Look for `Creating first API key` in the logs
  (Task 2); an earlier test hit exactly this when an entrypoint skipped the installer.
- **`shortUrl` has no host (`https:/<slug>`) or the wrong host:** read the `shlink-entrypoint:` log
  line. A wrong host usually means the service is behind a load balancer and `DEFAULT_DOMAIN` was
  not pinned (Lab 10).
- **401 / `Invalid API key`:** re-read the key from Secret Manager (Task 1). A database restored from
  elsewhere carries its own keys (Lab 7).
- **`password authentication failed`:** the password secret and the database diverged — re-run
  `$SERVICE-db-init` (Task 3).
- **404 with no container logs:** read the page title — Google's 404 means the `allUsers` invoker
  binding is missing (`gcloud run services get-iam-policy "$SERVICE" …`); `404 Page not found` is
  the internal-ingress rejection (Lab 5). Shlink's own 404 for an unknown slug is JSON.
- **Build failed:** review Cloud Build history for the failed build's log.
- **`Quota exceeded` / 503 with no logs on cold start:** regional Cloud Run CPU quota is exhausted;
  scale other services down and wait a few minutes.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas.

---

## Task 6 — Tear down [Automated]


On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). Delete removes the Cloud Run service, Shlink's database and user — **every short URL and visit** — the password and API-key secrets, the jobs and the built image. Every short link you handed out stops working. Resources owned by **Services_GCP** (the VPC, shared Cloud SQL instance, registry and NFS VM) are managed separately and are not removed here. Take a backup (Lab 7) first if you want to keep anything.

Feature labs can leave things behind that the module does not own — remove them yourself:

| Left behind by | What | How to remove |
|---|---|---|
| Lab 6 | Secret `shlink-lab-marker` you created | `gcloud secrets delete shlink-lab-marker --project="$PROJECT"` |
| Lab 9 | Local `01-create.sql` / `02-insert.sql` files | delete locally |
| Lab 11 | Local `lab.txt` | delete locally |
| Lab 5 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 22 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Metadata only. |
| `credit_cost` | `75` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources in the destination project. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for Binary Authorization. Not referenced — has no effect in this module. |
| `max_revisions_to_retain` | `7` | Yes | Maximum Cloud Run revisions to keep. Set to 0 to disable pruning. Not referenced — has no effect in this module. |
| `additional_containers` | `[]` | Yes | In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). Use for sidecars the app must reach over a non-HTTP/loopback protocol that Cloud Run service-to-service cannot carry, e.g. a MongoDB the app connects to at 127.0.0.1:27017. The main (ingress) container starts after every sidecar whose startup_tcp_port is set. mount_nfs mounts the shared Filestore volume (requires enable_nfs=true) at nfs_mount_path, e.g. for a database data dir. Example: [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | Separate Cloud Run services named `$SERVICE-<name>`. Their URL is injected into the main container as `<NAME>_URL` (or `output_env_var_name`). Default ingress is internal-only. |
| `application_database_name` | `"crappdb"` | Yes | **Inert.** The database is always named after `$SERVICE` (hyphens → underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inert.** The user is always named after `$SERVICE`. |
| `application_description` | see `variables.tf` | Yes | Description recorded on the Cloud Run service. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Human-readable name for the platform UI and dashboards. |
| `container_build_config` | see `variables.tf` | Yes | Dockerfile path/content, context, `build_args`, target repo, `base_image` for the custom build. |
| `container_image` | `""` | Yes | Image URI for `prebuilt` (required then — plan-time check), or the mirroring source. |
| `container_image_source` | `"custom"` | Yes | `custom` builds the sample app with Cloud Build; `prebuilt` deploys `container_image` as-is. |
| `container_resources` | see `variables.tf` | Yes | CPU/memory limits (optional `cpu_request`, `mem_request`). |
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
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Shlink as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, rebuild the image through `application_version`, and see what that does and does not change |
| Lab 4 — Runtime & Scaling | Size CPU/memory and the instance range, remove the cold start on the first redirect, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL, and see why Google sign-in in front of a URL shortener breaks its short links |
| Lab 6 — Environment Variables & Secrets | Pass Shlink settings through environment variables, pin the short-URL domain, and watch a credential-named variable get moved into Secret Manager |
| Lab 7 — Backup & Maintenance | Reschedule the database backup, take one on demand, and see which file a restore reads |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against Shlink's database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Shlink with a global HTTPS load balancer, a WAF and CDN, and make its short URLs use the new hostname |
| Lab 11 — Cloud Storage & NFS | Add a bucket and a GCS Fuse mount to a stateless app, and see why Shlink needs neither |
| Lab 12 — Database Backend | Find Shlink's database and credentials, see which settings really name them, and run an automatic password rotation end to end |
| Lab 13 — Jobs & Scheduled Tasks | Chain your own initialization job after the module's `db-init`, and add a scheduled job that calls Shlink's API |
| Lab 14 — Observability & Health | Read Shlink's probes, create an uptime check (and learn why it needs a warm instance), and add a custom alert policy |
| Lab 21 — Redis Cache | See what `enable_redis` injects, and why Shlink does not read it |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
