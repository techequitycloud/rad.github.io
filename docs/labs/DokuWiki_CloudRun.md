---
title: "DokuWiki on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy DokuWiki on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# DokuWiki on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/DokuWiki_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 25–35 minutes, most of it waiting for the first
deploy; each feature lab 10–40 minutes; every lab end to end about 6–7 hours.

DokuWiki is an open-source wiki that needs **no database**: every page is a text file, and edit
safety rests on lock files written next to the pages. The **DokuWiki on Cloud Run** module deploys
it as a single Cloud Run v2 service (gen2) running Apache on port 8080. The image keeps the whole
wiki — pages, media, users and configuration — under `/storage`, and the module mounts the Cloud
Storage bucket `gcs-$SERVICE-data` there with GCS Fuse. The service scales to zero when idle
(`min_instance_count` is fixed at 0) and never runs more than one instance
(`max_instance_count = 1`), because the lock files that keep two edits apart do not work across
instances on object storage. It is a thin wrapper: the DokuWiki-specific pieces (a thin image built
`FROM dokuwiki/dokuwiki`, pinned to the release `2024-02-06b` when `application_version` is
`latest`; an entrypoint that makes sure `/storage` exists, creates the administrator of a new wiki and then
hands over to the image's own;
the port, the data mount and the probes) come from the shared DokuWiki application configuration.
It creates one secret (the administrator password), no initialization jobs and no Redis. Everything else — networking, identity,
security and monitoring — comes from the App_CloudRun foundation.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not DokuWiki
itself. It is many labs in one: everyone deploys and verifies a baseline, then you pick the feature
labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  the first sign-in. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. The database and custom-SQL groups have
  nothing to act on because there is no database; their labs explain why and show the guards.
  The backup group copies the wiki's bucket instead of a database.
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
| Task 1 | 1 | Deploy DokuWiki with defaults, sign in as `admin`, and find every resource it created | 25–35 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run DokuWiki as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Bump `application_version` and trace the new image and revision it produces, and see which naming fields do nothing here | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, see why DokuWiki runs one instance that scales to zero, and decide when always-allocated CPU is worth paying for | 20–30 min | Only if you turn on always-allocated CPU | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL and put Google sign-in in front of the wiki | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | See what the scheduled backup copies when there is no database, learn what an import does here, and back up the wiki's bucket yourself | 15–20 min | Low | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Watch the plan refuse custom SQL on a database-less app, and learn what the NFS discovery settings in this group would do | 10–15 min | No | None |
| [Lab 10](#lab-10--cloud-armor--cdn-group-10) | 10 | Front the wiki with a global HTTPS load balancer, a Cloud Armor WAF and CDN, and watch an XSS probe get blocked | 30–40 min | **Yes** (load balancer, policy) | None (custom domain optional: needs DNS) |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Add a bucket and a second GCS Fuse mount without losing the wiki's mount, and prove a page survives a new revision | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Confirm from the running service that DokuWiki has no database, and see which settings in this group do nothing | 10 min | No | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own chained initialization jobs and a scheduled job that reports the wiki's size from its bucket | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Tune DokuWiki's probes, see why an uptime check cannot be created on this module, and add a custom alert policy | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | See exactly which Redis variables the module would inject, and why DokuWiki leaves Redis off | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy DokuWiki on Cloud Run from the RAD platform, sign in as its administrator, and locate every
  resource the module provisions — including the bucket that holds the whole wiki.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket or policy back.
- Explain why this app runs at most one instance, and what scale-to-zero costs it.
- Recognise the settings this module shows but does not use.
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
- `curl` and `python3` on your workstation.

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
```

The module names the service `<application_name><tenant_id><8-character hash>` (for example
`dokuwikidemo1a2b3c4d`), and app-scoped resources after it: the wiki's bucket is
`gcs-$SERVICE-data`. Task 1 sets `SERVICE` and `SERVICE_URL`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **DokuWiki (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the image with Cloud Build (`FROM dokuwiki/dokuwiki:2024-02-06b`), creates
   the `data` bucket, and starts the service with that bucket mounted at `/storage`. There is no
   database and no initialization job, so a first deploy is mostly the image build:
   roughly **10–20 minutes**, longer if `Services_GCP` has to be provisioned first.

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~dokuwiki" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

   Expect two buckets: `gcs-$SERVICE-data` (the wiki) and `gcs-$SERVICE-backups` (created by the
   foundation for every deployment; the nightly files backup copies the wiki's bucket into it).

The baseline with defaults: 1 vCPU / 512 MiB, scale to zero when idle and **never more than one
instance** (`min_instance_count` fixed at 0, `max_instance_count = 1`), request-based CPU billing
(`cpu_always_allocated = false`), gen2, public ingress (`ingress_settings = "all"`), no NFS, no
Redis, no Cloud SQL, and `gcs-$SERVICE-data` mounted at `/storage`.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm the service is serving:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # expect 200
   ```

   `/` is the path both the startup and the liveness probe call. The first request after an idle
   period waits for a cold start. *The service serving a page from the bucket was observed in the 2026-09-10 baseline.*

2. **Sign in as the administrator.** The module created the user `admin` before the wiki was
   reachable, so `/install.php` is not needed. Read the generated password (the secret's name
   is also the deployment output `admin_password_secret`):

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~dokuwiki AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Open `$SERVICE_URL` in a browser, choose **Log In**, sign in as `admin` with this password, and
   change it in the user profile. The account is written to `/storage`; the secret keeps the old
   value. Everybody may read the wiki, signed-in users may write, and visitors cannot register
   themselves.

3. **Find the wiki in the bucket.** Because `/storage` is the mounted bucket, what DokuWiki writes
   is visible from outside the container:

   ```bash
   gcloud storage ls "gs://gcs-$SERVICE-data/"
   gcloud storage ls "gs://gcs-$SERVICE-data/data/pages/"     # the wiki's pages, one .txt per page
   ```

4. Check what the module told the container:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']; c=s['spec']['containers'][0]; \
   print('port', c['ports'][0]['containerPort']); print([m['mountPath'] for m in c.get('volumeMounts',[])]); \
   print({k: v for k, v in s['metadata']['annotations'].items() if 'Scale' in k or 'throttling' in k or 'environment' in k})"
   ```

   Expected: port `8080`; `/storage` among the mounts; `maxScale` `1`, no `minScale` (or `0`),
   `cpu-throttling` `true`, execution environment gen2.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> DokuWiki as its own least-privilege service account inside a shared project.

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
resource_labels              = { environment = "lab", team = "docs" } # lowercase keys/values
dedicated_service_account_id = "dokuwiki-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: dokuwiki-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~dokuwiki-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# DokuWiki still works under the new identity (the wiki's bucket is reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
gcloud storage buckets get-iam-policy "gs://gcs-$SERVICE-data" --format=json | grep -c "dokuwiki-lab-sa@"   # expect 1 or more
```

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module. The app-specific check is the last line: the new identity must be able to read
and write the wiki's bucket, or DokuWiki starts with a fresh, empty wiki.

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- This app's only secret of its own is the administrator password. The other per-app grant to look
  at is the one on the wiki's bucket (the last command above).
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves DokuWiki back to the shared account.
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

> **Objective:** change which DokuWiki release is built, trace a version bump through to a new image and revision, and know which naming fields do nothing.

**You will:** bump `application_version` and watch a new build and revision roll out · confirm which name must never change · see why the display name and description are not on this form.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"dokuwiki"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and Secret Manager secrets. Must be lowercase and contain no spaces. (e.g., 'dokuwiki') |
| `application_version` | `"latest"` | Yes | DokuWiki release tag applied to the container and used for deployment tracking. 'latest' resolves to a pinned known-good dated release tag at build time (via the app-specific DOKUWIKI_VERSION build ARG). (e.g., 'latest', '2024-02-06b') |

`application_version` reaches the Dockerfile as the build argument `DOKUWIKI_VERSION`; `latest` is
translated to the pinned `2024-02-06b` for the build, so a dated upstream tag really selects the
release. The display-name and description fields are group 0 (Appendix) and **do nothing here**:
`main.tf` does not forward them and the DokuWiki configuration sets neither, so the foundation's
fallbacks (`Cloud Run Application`, an empty description) are used whatever they hold.

#### Step 1 — Configure

```hcl
application_version = "2024-02-06b"   # was "latest" — the same release under an honest tag; a new tag forces a build
```

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build (~3–5 min) and creates a new revision. Nothing is destroyed.

#### Step 3 — Verify

```bash
# Image tag follows application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # expect …/dokuwiki:2024-02-06b (or its @sha256 digest)

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# The build that produced it
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

The pages you created are still on `$SERVICE_URL/` — the wiki lives in the bucket, not in the
revision. *Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

#### Explore further

- Set `application_version = "latest"` and re-apply: the tag `latest` is reused, so you cannot tell from the tag what is running. Read the image **digest** from the revision instead (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Re-apply with the *same* version: no new build or revision is created — a rebuild needs a version change.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the form does not warn. Both are embedded in every resource name; a change creates a brand-new service and bucket and destroys the old ones — and the old bucket is your whole wiki.
- Copy the bucket (Lab 7) before moving to a newer DokuWiki release.
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check rejects names that are too long.

#### Revert

Leaving `application_version = "2024-02-06b"` is harmless (it is the release `latest` builds); setting it back to `latest` triggers another build.

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size DokuWiki, understand why it runs at most one instance and scales to zero, and decide when always-allocated CPU is worth paying for.

**You will:** raise CPU/memory · read the scaling and billing settings back · time a cold start · see why a second instance is unsafe.
**Time:** 20–30 min · **Cost:** none, unless you turn on always-allocated CPU · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only without deploying the DokuWiki container. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. DokuWiki ships as a thin CUSTOM build (FROM dokuwiki/dokuwiki) so the release tag can be pinned via the app-specific DOKUWIKI_VERSION build ARG; keep 'custom'. (e.g., 'prebuilt' or 'custom') |
| `container_image` | `""` | Yes | Full URI of the container image to deploy. Leave blank to use the default DokuWiki image. Override when deploying a custom or mirrored image. (e.g., 'us-docker.pkg.dev/my-project/my-repo/dokuwiki:latest') |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. Cloud Run Gen2 with always-on CPU requires at least 1 CPU; increase for higher traffic. (e.g., '1000m', '2000m') |
| `memory_limit` | `"512Mi"` | Yes | Memory limit allocated to each container instance. DokuWiki requires at least 256Mi; 512Mi is recommended. (e.g., '512Mi', '1Gi') |
| `cpu_always_allocated` | `false` | Yes | When true, CPU is allocated at all times (cpu_idle=false, instance-based billing). Defaulted to false (request-based billing): DokuWiki is a request/response flat-file wiki with no in-process background work, so CPU is only needed while serving a request. |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for faster startup and improved networking. |
| `timeout_seconds` | `60` | Yes | Maximum duration in seconds that Cloud Run allows for a single request to complete before returning a 504 timeout. Valid range: 0–3600. (e.g., 60) |
| `max_instance_count` | `1` | Yes | Maximum number of Cloud Run instances. MUST remain 1: DokuWiki is a flat-file wiki whose edit safety depends on .lock files, and every instance mounts the SAME GCS FUSE bucket at /storage. Network storage cannot provide the locking primitive those .lock files assume, so concurrent instances would race page writes. This is not a search-capacity or cost knob -- compare Kavita, which is safe on the same storage only because it pins min = max = 1. Scale vertically (cpu_limit / memory_limit) instead. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Cloud Run service resource. |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for HTTP/1.1 or 'h2c' for HTTP/2 cleartext. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path for the Cloud SQL Auth Proxy Unix socket. Not used by DokuWiki. |

`cpu_limit` and `memory_limit` are this module's own variables: the shared configuration turns
them into the container's resource limits (the foundation's `container_resources` in the Appendix
is not read by this wrapper). `max_instance_count` travels through the shared configuration;
`cpu_always_allocated`, `execution_environment`, `timeout_seconds` and `traffic_split` are
forwarded straight to the foundation. **`min_instance_count` is not on this form** (it is group 0)
and the wrapper fixes it at 0, so the service always scales to zero when idle. Two descriptions above
are inherited text: DokuWiki has no gRPC interface (keep `container_protocol = "http1"`).

**Why one instance.** DokuWiki keeps edit locks as files next to the pages. On GCS Fuse those files
cannot stop two instances from editing the same page, so the module sets `max_instance_count = 1`.
It was 3 until the 2026-09-10 baseline found the risk and fixed it.

#### Step 1 — Configure

```hcl
cpu_limit            = "2000m"   # 2 vCPU: faster search indexing and large page renders
memory_limit         = "1Gi"
cpu_always_allocated = true      # see below — rarely worth it for DokuWiki
timeout_seconds      = 300       # large media uploads
service_labels       = { tier = "docs" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Expected: `cpu: 2000m` (or `'2'`), `memory: 1Gi`, `maxScale: '1'`, no `minScale` (zero),
`cpu-throttling: 'false'` (always-allocated), `timeoutSeconds: 300`, plus your label and
annotation. *Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module. *`maxScale = 1` on this service was observed in the 2026-09-10 baseline.*

Now time a cold start: leave the service alone for about 20 minutes, then

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"
```

The first request after the idle period waits for an instance to start and mount the bucket; the
next one is fast. That wait is the price of scale-to-zero, and this module does not let you remove
it.

#### Explore further

- **Is always-allocated CPU worth it?** DokuWiki does its work while answering requests, plus small
  housekeeping (index updates) that it triggers from page views. It has no background loop of its
  own, so `cpu_always_allocated = true` mostly buys nothing — and because the instance still scales
  to zero, it does not keep the wiki warm either. *Reasoned from the app, not measured.*
- **Traffic splitting** (read, do not run on a wiki you care about). `traffic_split` keeps two
  revisions serving at once, which means two instances writing the same bucket — exactly what
  `max_instance_count = 1` exists to prevent.

#### Watch out for

- **Keep `max_instance_count = 1`.**
- During every rollout Cloud Run briefly runs the old and the new revision side by side. Avoid
  editing pages while an update is applying.
- `container_port` (group 0) must stay 8080 — Apache in the image listens there and the probes call it.
- `memory_limit` below 512Mi is rejected by gen2 Cloud Run, and `cpu_limit` below 1 vCPU requires
  request-based CPU (`cpu_always_allocated = false`).
- With `min_instance_count` fixed at 0, the uptime check in Lab 14 can never be created.

#### Revert

```hcl
cpu_limit            = "1000m"
memory_limit         = "512Mi"
cpu_always_allocated = false
timeout_seconds      = 60
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Reverting creates one more revision and stops the always-allocated billing.

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach DokuWiki's `run.app` URL and require a Google
> sign-in before anyone reaches the wiki.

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
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy to require Google identity authentication before accessing DokuWiki. Recommended for internal or organisation-only deployments. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access through IAP. Only applies when enable_iap is true. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. Only applies when enable_iap is true. (e.g., ['group:engineering@example.com']) |

#### Step 1 — Configure

Start with ingress (no external setup):

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
vpc_egress_setting = "PRIVATE_RANGES_ONLY"
```

#### Step 2 — Apply

In-place update, about 2 minutes. No storage changes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/` returns 200. *Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  now returns **403**, while a browser signed in as an authorised user reaches the wiki.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave the wiki reachable by
  nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends DokuWiki's outbound calls (the extension manager,
  update checks, mail if you configure it) through Cloud NAT. Check the service still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission. DokuWiki answers an unknown
  page with its own "this topic does not exist" view, not a 404 page.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a sign-in in front of DokuWiki; DokuWiki's own accounts and access rules still apply
  behind it. With `ingress_settings = "all"` and no IAP the service grants `allUsers` the invoker
  role, so any page your access policy leaves open is world-reachable (by default, everybody may read).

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
| `environment_variables` | `{}` | Yes | Additional plain-text environment variables injected into the Cloud Run revision at runtime. DokuWiki needs none by default (its settings are in the /storage data dir); use this for any extra dokuwiki/dokuwiki image overrides. (e.g., &#123; PHP_MEMORY_LIMIT = "256M" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. (e.g., &#123; EXTRA_SECRET = "my-dokuwiki-secret" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created before proceeding. Allows Secret Manager global replication to complete. Valid range: 0–300. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. (e.g., '2592000s' for 30 days) |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated password rotation job. Not applicable to DokuWiki — leave false. |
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
- Change `secret_rotation_period` to `"604800s"` (7 days) and check `gcloud secrets describe lab-api-key --project="$PROJECT" --format="yaml(rotation,topics)"` (on a secret the module manages). Try `"604800"` without the `s` to see the plan-time format check.
- Name a variable `SMTP_PASSWORD_SECRET_NAME`: names like `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` and `*_PUBLIC_KEY` are deliberately left as plain text.

#### Watch out for

- A `run.googleapis.com/…` key in `service_annotations` fails the apply — those are system annotations.
- Secret values are read at **instance start**; adding a new secret version does not reach running instances until a new instance starts.
- `secret_rotation_period` only schedules a notification; nothing rotates a value.
- `enable_auto_password_rotation` and `rotation_propagation_delay_sec` (in this group) act on a database password. DokuWiki has none, and `enable_auto_password_rotation = true` is refused at plan time (`requires database_type to be set to a valid database engine`).
- DokuWiki takes its settings from files under `/storage`, edited in its admin pages, not from environment variables; variables you add here reach the container, but DokuWiki does not read them unless a plugin does. Do not set `DOKUWIKI_DATA_DIR`: the wrapper entrypoint reads it only to create the directory, and the bucket is mounted at `/storage`.

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** understand what this group does for an app with no database, learn what a
> backup import does here, and take a dated copy of DokuWiki's wiki yourself.

**You will:** find the files backup job and its scheduler · read what a backup import does on
this site · copy the wiki's bucket to a dated backup.
**Time:** 15–20 min · **Cost:** low (a copy of the bucket) · **Prerequisites / external setup:**
none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated backup jobs. DokuWiki is stateless; this schedule applies only if backups are configured separately. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. |
| `enable_backup_import` | `false` | **No** | Triggers a one-time import job during deployment. Not typically used for DokuWiki. |
| `backup_source` | `"gcs"` | **No** | Source system for backup import. Use 'gcs' or 'gdrive'. |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`: a file name in the backups bucket, or the file ID when `backup_source = "gdrive"`. |
| `backup_format` | `"sql"` | Yes | Format of the backup file to import. (e.g., 'sql', 'tar', 'gz') |

What these do here, read from the code:

- With `database_type = "NONE"` the foundation finds no Cloud SQL database, so it creates no
  `db-export` job. Because this site has a bucket of its own, it creates the job
  `$SERVICE-files-export` instead, and the scheduler `$SERVICE-backup-schedule` starts it at
  `backup_schedule` (nightly at 02:00 UTC by default). The job copies the files of
  `gcs-$SERVICE-data` into `files/data/` of the `gcs-$SERVICE-backups` bucket: one copy that is kept
  up to date. A site without a folder on the shared disk gets no `backups/backup-<time>.tar.gz`
  archive, only this copy. `backup_retention_days` has nothing to remove on this site: the backup
  job removes archives older than that many days, and a site with only buckets has none; the running
  copy in `files/` is never pruned.
- `enable_backup_import = true` is not refused at plan time on this module: `DokuWiki_CloudRun`
  does not pass `database_type` on, so the foundation's plan guards see its default (`POSTGRES`).
  Step 2 says what it does here. `backup_source` and `backup_format` are read only by
  an import. For the same reason the plan does not refuse `backup_source = "gdrive"` on this
  module; no files import job is made then, and what the update does instead was not checked.
- `backup_uri` is not passed on by the wrapper and does nothing.

#### Step 1 — Configure

Nothing to change: the files backup is on with the defaults. Do not submit
`enable_backup_import = true` on this running site. This step used to submit it to show a plan guard;
that guard does not fire on this module (see above).

#### Step 2 — Apply

No update is needed. For reference, what `enable_backup_import = true` does here: the plan
does not refuse it, and the update creates the job `$SERVICE-files-import` and runs it
(with `backup_source = "gcs"`, the default; `backup_file` can stay as it is, because a site with
only buckets has no archive). The job copies the wiki's bucket back from `files/data/` of the
backups bucket, and only when the bucket holds no file. This running site's bucket holds the
wiki, so the job stops with *"ERROR: bucket … already holds files. Files that are there are
never replaced. Nothing has been changed."* (or, while no backup has run yet, with *"… holds no
copy of a bucket of this site, so there is nothing to restore."*) and the update fails.
To restore, deploy a new site with `deploy_application = false`, copy the folder `files/` of the
old site's backups bucket into the new one
(`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), then update with
`deploy_application = true` and `enable_backup_import = true`; see *A site that has only buckets*
in the [App_CloudRun guide](../modules/App_CloudRun.md).

#### Step 3 — Verify

*Read from the foundation's code (`App_CloudRun/files_backup.tf` and its two scripts); the files backup and the import were not run on this module.*

```bash
# The files backup job and its scheduler
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --format="value(name)" | grep "$SERVICE" || echo "no scheduler jobs"
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"
# expect the …-backup-schedule scheduler job and the …-files-export job (and no …-db-export job)
gcloud storage ls "gs://gcs-$SERVICE-backups/files/data/"   # the copy, after the job's first run
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Now take a dated copy of your own of the wiki's bucket:

```bash
STAMP=$(date -u +%Y%m%d-%H%M)
gcloud storage buckets create "gs://$SERVICE-backup-$STAMP" --project="$PROJECT" --location="$REGION"
gcloud storage cp -r "gs://gcs-$SERVICE-data/*" "gs://$SERVICE-backup-$STAMP/"
gcloud storage ls "gs://$SERVICE-backup-$STAMP/"          # data/, conf/ and the rest of /storage
```

The files backup job is foundation code (`App_CloudRun/files_backup.tf`). That it exists with
`database_type = "NONE"` is *code only* on this module — read the two list commands above rather
than trusting this sentence.

#### Explore further

- **Restore one page.** Delete a test page in the wiki, then copy its `.txt` back from your backup
  bucket to `gs://gcs-$SERVICE-data/data/pages/` while nobody is editing. With the stat cache, the
  page reappears within about a minute, or at once on a new instance.

#### Watch out for

- A restore by copying files under a running instance can collide with an edit in progress. Do it
  when nobody is editing.
- Deleting the deployment deletes `gcs-$SERVICE-data` with everything in it (`force_destroy`).
  Your backup bucket is yours and is not deleted with it.

#### Revert

No setting was changed. Delete the backup bucket when you no longer need it:
`gcloud storage rm -r "gs://$SERVICE-backup-$STAMP"`.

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
- Cloud Deploy stages are separate services with their own buckets; each stage would be a separate,
  empty wiki. *Code only on DokuWiki.*

#### Revert

Set `enable_binary_authorization = false` (and `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` if you set them). The service drops its policy reference; the trigger and pipeline are removed. The attestor and the signing key belong to the whole project and are not removed.

---

### Lab 9 — Custom Initialisation & SQL (Group 9)

> **Objective:** see the plan refuse custom SQL on an app with no database, and understand the
> two NFS discovery settings that share this group.

**You will:** submit a custom-SQL configuration and read the plan error · read what the NFS
discovery settings would select if you turned NFS on.
**Time:** 10–15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket. Not applicable to DokuWiki (no database). |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing SQL scripts. Not applicable to DokuWiki. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket for SQL scripts. Not applicable to DokuWiki. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as root user. Not applicable to DokuWiki. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM created when no existing NFS server is found. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

`nfs_instance_name` and `nfs_instance_base_name` are forwarded to the foundation but only matter
when `enable_nfs = true` (Lab 11), which this module leaves off: DokuWiki keeps its wiki in the
`data` bucket, not on NFS. With NFS on, an empty `nfs_instance_name` auto-discovers the shared NFS
server that `Services_GCP` provides; a name pins a specific VM; and `nfs_instance_base_name` names
the VM the foundation creates itself only in a standalone deployment with no `Services_GCP`.

#### Step 1 — Configure

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "gcs-<service>-data"   # any bucket; the plan fails before it is read
custom_sql_scripts_path   = "sqlscripts"
```

#### Step 2 — Apply

**Update**. The update fails at **plan** with `enable_custom_sql_scripts = true requires
database_type to be set to a valid database engine (not "NONE")`. Nothing is changed.

#### Step 3 — Verify

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE-custom-sql" --format="value(metadata.name)"
# expect nothing: no custom-SQL job was created
```

The guard is foundation code (`App_CloudRun/validation.tf`); the custom-SQL job itself is
verified on `Odoo_CloudRun`, which has a database to run it against.

#### Explore further

- See which NFS server an empty `nfs_instance_name` would select:
  `gcloud compute instances list --project="$PROJECT" --filter="name~nfs"`.

#### Watch out for

- Do not turn `enable_nfs` on to "make the wiki persistent": it already is, in the bucket, and an
  NFS share at the default `/mnt/nfs` is a path DokuWiki never writes to.

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor & CDN (Group 10)

> **Objective:** put a Global HTTPS Load Balancer with a Cloud Armor WAF and CDN in front of the service, and prove the WAF blocks attacks.

**You will:** see the CDN-without-Armor guard fire · provision the LB, policy and a zero-config nip.io certificate · confirm the policy is attached and CDN is on · watch an XSS probe turn into a 403 · see the direct `run.app` URL closed.
**Time:** 30–40 min (certificate issuance takes 10–30 min) · **Cost:** **yes** — forwarding rules, a global IP and the Cloud Armor policy bill while they exist · **Prerequisites / external setup:** none; a custom domain is optional and needs DNS control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor WAF security policy fronted by a Global HTTPS Load Balancer. Recommended to protect DokuWiki from abuse or DDoS. |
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
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"         # expect 200 (the wiki start page)
curl -s -o /dev/null -w "direct run.app: %{http_code}\n" "$SERVICE_URL/"   # expect 404 (ingress)
```

Then test the WAF. Allow **5–10 minutes after the apply** for rules to take effect:

```bash
curl -s -o /dev/null -w "XSS:  %{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E"   # expect 403
curl -s -o /dev/null -w "SQLi: %{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27%3D%271"          # expect 403
curl -s -o /dev/null -w "OK:   %{http_code}\n" "https://$LB_HOST/"                                        # expect 200
```

A 200 with the wiki's start page through the LB proves the whole chain — LB → Cloud Armor → serverless NEG → Cloud Run → the bucket. Backend health checks are not supported for serverless NEGs, so the HTTP response is the only signal. *Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

#### Explore further

- `curl -sI "http://$LB_HOST/"` returns a redirect to `https://$LB_HOST/` — host-preserving. Calling by bare IP gives a certificate mismatch; always use the nip.io host.
- DokuWiki builds its links from the host it is called on, so pages served through `$LB_HOST` link to `$LB_HOST`. *DokuWiki behaviour, not tested here.*
- Fetch a static file twice (for example `https://$LB_HOST/lib/tpl/dokuwiki/images/logo.png`) and look for an `Age` header to see CDN caching; wiki pages themselves are dynamic.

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

> **Objective:** add a bucket and a second GCS Fuse mount without losing the wiki's mount, and
> prove a page is durable.

**You will:** add a bucket and a mount while restating the wiki's mount · read the mounts back ·
do a write-restart-read on a page.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised on this module.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. DokuWiki is a flat-file wiki whose entire state (pages, config, media, plugins) lives in the persistent /storage volume, so this MUST be true — the gcs_volume mount references the module's data bucket, and without it gcsfuse fails to mount a non-existent bucket and the container never starts. |
| `storage_buckets` | `[]` | **No** | List of GCS buckets to provision. Only used when create_cloud_storage is true. |
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the container. DokuWiki is stateless and does not require NFS. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes using GCS Fuse. Requires gen2 execution environment. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and grants the GCS service account the encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and enables CMEK encryption of container images. |

How storage works on this module, read from the code:

- The `data` bucket (`gcs-$SERVICE-data`) is always added by the shared configuration, and
  `storage_buckets` entries are **added** to it, matched by `name_suffix`.
- The wiki's mount (`gcs-$SERVICE-data` at `/storage`) stays when you list your own `gcs_volumes`: your
  entries are added to it. Only an entry with `mount_path = "/storage"` takes its place.
- `enable_nfs` stays `false` (its description calls DokuWiki stateless; it is not — the state is
  this bucket). `create_cloud_storage` must stay `true`: it is what creates the `data` bucket.

#### Step 1 — Configure

```hcl
storage_buckets = [
  { name_suffix = "exports", storage_class = "STANDARD" },  # a new bucket for the extra mount
]
gcs_volumes = [
  # added to the module's own /storage mount; bucket_name empty = derived from the storage_buckets entry "exports"
  { name = "exports", bucket_name = "", mount_path = "/mnt/exports", readonly = false },
]
```

Leaving `mount_options` out keeps the defaults (`implicit-dirs`, 60-second stat and type caches).

#### Step 2 — Apply

Creates `gcs-$SERVICE-exports` and rolls a new revision with the extra volume. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucket:|bucketName|mountPath"
# expect gcs-$SERVICE-data at /storage and gcs-$SERVICE-exports at /mnt/exports
```

**Write-restart-read on a page.** Create and save a page called `lab11` in the wiki, then force a
new revision and read it back:

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-data/data/pages/lab11.txt"
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/doku.php?id=lab11"   # 200
```

Open the page in the browser: it shows what you saved. That your own entries are
added to the wiki's mount is read from the code; the bucket-name derivation is Foundation code verified on `Odoo_CloudRun`; not re-run on DokuWiki. (The
next **Update** removes the `LAB_RESTART` variable again; that is harmless.)

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Watch out for

- Do not put a volume of your own at `/storage` unless its bucket holds the wiki: it takes the place of the
  module's mount, and DokuWiki starts a fresh wiki in it.
- `create_cloud_storage = false` removes the `data` bucket, and with it the wiki.
- Removing an entry from `storage_buckets` deletes that bucket and its contents (`force_destroy`
  defaults to true).
- The `data` bucket is created with public access prevention `inherited` rather than `enforced`,
  so a project or organisation policy decides whether it could ever be made public. The module
  grants no public access itself.
- The wiki is on GCS Fuse, an object store without file locking. That is safe here only because
  one instance writes it (Lab 4); keep it that way.

#### Revert

```hcl
storage_buckets = []
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-exports` and returns to the module's own wiki mount.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** confirm from the running service that DokuWiki has no database, and see which settings in this group do nothing.

**You will:** read the revision's database variables and mounts · see the plan refuse password rotation.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not used by DokuWiki. Valid range: 16–64. WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |

`database_type` is `NONE` (a group 0 setting) and `enable_cloudsql_volume` is `false`, so the
foundation creates no database, no user, no password secret and no Cloud SQL socket.
`database_password_length` has nothing to act on, and the `db_*_env_var_name` aliases (Appendix)
have no connection to alias.

#### Step 1 — Configure

```hcl
enable_auto_password_rotation = true     # Group 6 field; will be refused at plan
```

#### Step 2 — Apply

**Update**. The plan fails with `enable_auto_password_rotation = true requires database_type to be
set to a valid database engine (not "NONE")`. Nothing is changed.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']['spec']; \
print({e['name']: e.get('value') for e in s['containers'][0]['env'] if e['name'].startswith(('DB_','CLOUDRUN'))}); \
print('volumes:', [v['name'] for v in s.get('volumes', [])])"
```

Expected: no Cloud SQL socket among the volumes, and any `DB_*` values empty or absent — there is
no instance to point at. The guards are foundation code (`App_CloudRun/validation.tf`); the
"no database" result on this module is *code only*.

#### Watch out for

- **Do not change `database_type`** (Appendix). A Cloud SQL engine would create a database DokuWiki
  never reads, add database jobs, and turn on a nightly export of an empty database.

#### Revert

```hcl
enable_auto_password_rotation = false
```

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring Cloud Run jobs next to DokuWiki, including
> one that reads the wiki from its bucket.

**You will:** add a chained pair of initialization jobs · add a nightly job that reports the
wiki's size through a GCS Fuse mount · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during deployment. DokuWiki is stateless and requires no initialisation jobs. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs. (e.g., for periodic cache warming) |

DokuWiki supplies **no** initialization jobs of its own, so there is nothing to restate: whatever
you list is the whole set. A job can mount the wiki by naming its volume in `mount_gcs_volumes`
(`"dokuwiki-data"`), and it is then mounted at the same `/storage` path the service uses.

#### Step 1 — Configure

```hcl
initialization_jobs = [
  { name = "lab-first", description = "First job in the chain"
    image = "alpine:3.19", execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab-first ran'; date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi" },     # Cloud Run Jobs floor: 1 vCPU / 512Mi
  { name = "lab-second", description = "Runs after lab-first"
    image = "alpine:3.19", execute_on_apply = true, depends_on_jobs = ["lab-first"]
    command = ["/bin/sh", "-c"], args = ["echo 'lab-second ran after lab-first'"]
    cpu_limit = "1000m", memory_limit = "512Mi" },
]
cron_jobs = [{
  name = "wiki-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /storage && ls /storage/data/pages | head -20"]
  mount_gcs_volumes = ["dokuwiki-data"], cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Step 2 — Apply

Creates `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-wiki-size` and the scheduler
trigger, and runs the init chain in order. About 5 minutes.

#### Step 3 — Verify

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-wiki-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-wiki-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-wiki-size\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)"     # the wiki's size and page names
```

Expected: both init jobs succeeded, `lab-second` completing after `lab-first`; the scheduler is
`ENABLED` with your cron; the manual run lists the wiki's pages. Job chaining and cron scheduling
are verified on `Odoo_CloudRun`; mounting the module's own GCS volume into a job is *code only*.

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.

#### Watch out for

- Keep jobs **read-only** against `/storage`. The running app is the wiki's only writer (Lab 4); a
  job that edits pages races it.
- Init jobs run plain containers with your command; they do not run DokuWiki.
- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

Your jobs and the trigger are deleted.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** tune DokuWiki's probes, understand why this module cannot have an uptime check, and
> add your own metric alert.

**You will:** inspect and adjust the live probes · see the uptime check stay absent · add a
request-volume alert.
**Time:** 20 min · **Cost:** small · **Prerequisites:** `support_users` (Lab 2) if you want
notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration. DokuWiki starts quickly; a short initial delay is sufficient. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration. Periodically checks whether the running DokuWiki container is healthy. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Cloud Monitoring uptime check that periodically probes the DokuWiki service. Example: &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

`startup_probe` and `liveness_probe` are this module's own variables and are the live ones: the
shared configuration hands them to the foundation, which builds the revision's probes from them.
Both default to HTTP `/` (startup: 10 s delay, 6 failures 10 s apart; liveness: 15 s delay, every
30 s).

**`uptime_check_config` cannot take effect here.** The foundation creates an uptime check only for
a service that keeps at least one instance running, because a check against a scale-to-zero service
either reports it down while it sleeps or keeps it warm and bills it as always-on. This wrapper fixes
`min_instance_count` at 0, so `enabled = true` is accepted and creates nothing.

#### Step 1 — Configure

```hcl
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }   # accepted; creates nothing
alert_policies = [{
  name               = "request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/doku.php"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

#### Step 2 — Apply

Creates your alert policy (and the CPU and memory alerts, since monitoring is now configured) and
rolls a new revision for the probe change. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path)" | grep "$SERVICE" || echo "no uptime check (scale-to-zero)"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: the liveness probe on `/doku.php` with `periodSeconds: 60`; **no** uptime check; a
policy `$SERVICE-request-volume`. *Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module. The uptime-check gate is read from the code
(`App_CloudRun/monitoring.tf`).

#### Explore further

- The `startup_probe_config` and `health_check_config` variables are declared but not read: the
  wrapper passes `startup_probe` and `liveness_probe` to the foundation under those names. Edit
  them and the revision's probes do not change.

#### Watch out for

- Do not point an external monitor at `/healthz`: Cloud Run's front end answers that path itself,
  so it would fail forever while the service is healthy.
- `/` and `/doku.php` both render the start page, so either proves Apache, PHP and the bucket
  together. An unknown page id still returns DokuWiki's "topic does not exist" view — check the
  status code.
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
```

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** see exactly what the module would tell the application about Redis, and why DokuWiki leaves it off.

**You will:** read the Redis settings and what they would inject · see the plan's rule for a Redis host.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Enables Redis for DokuWiki rate limiting and bot detection. Recommended for public-facing deployments to prevent abuse. When true, configure redis_host or the module defaults to 127.0.0.1. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server. Leave blank to default to the NFS server IP when enable_redis is true. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if Redis does not require authentication. Treated as sensitive. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

DokuWiki does not use Redis; it caches rendered pages as files under `/storage`. `enable_redis`
defaults to `false`, and its description's mention of "rate limiting and bot detection" is copied
from another module — DokuWiki has no such feature. If you turn Redis on, the foundation injects
`REDIS_HOST`, `REDIS_PORT` and either `REDIS_URL` or (with `redis_auth`) a `REDIS_AUTH` secret, and
DokuWiki ignores them.

#### Step 1 — Configure

Nothing to apply for DokuWiki. To see the guard, submit:

```hcl
enable_redis = true
redis_host   = ""          # no host, and enable_nfs = false — nothing to fall back to
```

#### Step 2 — Apply

**Update**. With no `redis_host` the foundation falls back to the NFS server, which also runs
Redis; with NFS off and none discoverable the plan fails. Nothing is changed.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS || echo "no REDIS_* variables"
```

Expected: no `REDIS_*` variables. The injection rules (`REDIS_URL` withdrawn when `redis_auth` is
set, the NFS fallback) are verified on `App_CloudRun`.

#### Revert

```hcl
enable_redis = false
redis_host   = ""
redis_port   = "6379"
redis_auth   = ""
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

- Read a secret (for example Lab 6's: `gcloud secrets versions access latest --secret=lab-api-key --project="$PROJECT"`) and find the DATA_READ entry for it in Logs Explorer — it only exists with audit logging on. DokuWiki's own secret, the administrator password, is read when an instance starts.

#### Watch out for

- `vpc_sc_dry_run = false` on first enable can block Cloud Build, deployments and the running app at once if any identity or IP is missing from the access levels — including the GCS Fuse mount that holds the wiki.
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

2. **Do not scale out.** `max_instance_count` stays 1 and the minimum is fixed at 0 (Lab 4). Scale
   **up** instead, with `cpu_limit` and `memory_limit` through **Update** — the module owns the
   service spec, so a manual `gcloud` edit would be reverted on the next apply.

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; a new image builds and a new revision rolls out. See Lab 3.

4. **Manage storage and jobs:**

   ```bash
   gcloud storage ls "gs://gcs-$SERVICE-data/"                                                     # the wiki
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # $SERVICE-files-export (Lab 7), and any you added (Lab 13)
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Take a backup before risky changes** by copying the wiki's bucket (Lab 7). There is no database; the nightly job `$SERVICE-files-export` copies the same bucket into the backups bucket, as of its last run.

6. **Mind regional quotas.** This service scales to zero by design, so it holds no CPU quota while idle. Never use `gcloud run services update --scaling=0`, which pins the service to zero instances permanently while still reporting `Ready`.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from the CLI or the Logs Explorer:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50   # Apache access and error log
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-<job>\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Logs Explorer filters:
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` and
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Monitoring** — open the Cloud Run dashboard for the service and review request
   count, request latency (P50/P95/P99), instance count (it should never exceed 1), and CPU
   / memory utilisation. The module creates CPU and memory alert policies when monitoring is configured (`support_users` or `alert_policies`). There is **no uptime check** on this module (Lab 14). With `support_users` set, the module's dashboard is titled `Cloud Run Application - Cloud Run Dashboard (…)`, because the DokuWiki configuration sets no display name (Lab 3).

3. **Audit trail** — with `enable_audit_logging = true` (Lab 22), data-access entries for secrets and KMS appear under **Logging → Logs Explorer** with `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with the workload deployed inside
the container.

- **Revision unhealthy / service won't serve:** inspect the latest revision and its
  logs for startup errors. A wrong `container_port` or a startup probe on a path the app does not serve keeps the revision from ever becoming ready, while traffic stays on the previous revision.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 with no container logs:** read the page title (Lab 5) — Google's 404 (missing `run.invoker` or a front-end-owned path like `/healthz`) or the ingress 404 (`404 Page not found`). Check `gcloud run services get-iam-policy "$SERVICE" …` for `allUsers` before suspecting the app.
- **A fresh, empty wiki:** read the revision's mounts (Lab 11). An entry of your own in `gcs_volumes` with `mount_path = "/storage"` takes the place of the wiki's mount, and DokuWiki starts in that bucket. Only the user `admin` with the generated password exists there.
- **Slow first request:** a cold start after the instance scaled to zero (Lab 4). Expected.
- **Pages fail to save:** confirm the bucket is mounted and writable — `gcloud storage ls "gs://gcs-$SERVICE-data/data/pages/"` should show recently changed files — and that the service account can write to it (Lab 2).
- **WAF probes still return 200:** Cloud Armor rules take 5–10 minutes to take effect after the apply (Lab 10).
- **Plan fails on IAP, the fence, custom SQL or password rotation:** read the message — these guards fire before anything is changed (Labs 2, 5, 9, 12).
- **Image build failed:** review Cloud Build history for the failed build's
  log under Cloud Build → History. A non-existent `application_version` tag fails here.
- **403 / permission errors:** verify the runtime service account's IAM roles. With a fence on, an identity outside `fence_administrators` is denied by design.
- **`Quota exceeded` / 503 with no logs on cold start:** regional Cloud Run CPU quota is exhausted by always-on services; scale others down with `min_instance_count = 0` and wait a few minutes.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Cloud Run service,
the GCS buckets (including `gcs-$SERVICE-data`, **your whole wiki**), any Cloud Run Jobs
you added, and Artifact Registry images. Resources owned by **Services_GCP** (the VPC, registry)
are managed separately and are not removed here.

Feature labs can leave things behind that the module does not own — remove them yourself:

| Left behind by | What | How to remove |
|---|---|---|
| Lab 6 | Secret `lab-api-key` you created | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 7 | The dated backup bucket you created | `gcloud storage rm -r "gs://$SERVICE-backup-<stamp>"` |
| Lab 5 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 22 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### DokuWiki-specific notes for Tasks 3–6

- **Upgrading DokuWiki.** Set `application_version` to a dated upstream tag (Lab 3). DokuWiki has no
  migration step; the new release reads the same files from the bucket. Copy the bucket first
  (Lab 7).
- **One secret, no database.** Secret Manager holds only the first password of `admin`; the
  users and their password hashes are files in the bucket, under `/storage`.
- **Before you delete,** copy the wiki out if you want to keep it:
  `gcloud storage cp -r "gs://gcs-$SERVICE-data" ./dokuwiki-storage`.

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
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Required for cross-project deployments where the Terraform runner does not have direct project permissions. Leave empty to use the runner's own credentials. |
| `display_name` | `"DokuWiki"` | Yes | Human-readable name for the application. Shown in the platform UI and monitoring dashboards. (e.g., 'DokuWiki') |
| `description` | `"DokuWiki — flat-file wiki on Cloud Run"` | Yes | Brief description of the application's purpose. Populates the Cloud Run service description. (e.g., 'DokuWiki flat-file wiki') |
| `container_port` | `8080` | Yes | TCP port that DokuWiki (Apache) listens on inside the container. The dokuwiki/dokuwiki image serves on 8080. |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar. DokuWiki does not use a database — leave false. |
| `max_revisions_to_retain` | `7` | Yes | Maximum number of Cloud Run revisions to keep after each deployment. Set to 0 to disable pruning. Not referenced — setting this variable has no effect on deployment in this application module. |
| `db_host_env_var_name` | `""` | Yes | Extra env var for the host — on Cloud Run this is the instance's **private IP**, not the socket path. |
| `db_user_env_var_name` | `""` | Yes | Extra env var for the user. |
| `db_name_env_var_name` | `""` | Yes | Extra env var for the database name. |
| `db_port_env_var_name` | `""` | Yes | Extra env var for the port. |
| `service_url_env_var_name` | `""` | Yes | Extra env var for the service URL (`CLOUDRUN_SERVICE_URL`). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for Binary Authorization. Not referenced — setting this variable has no effect on deployment in this application module. |
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. DokuWiki does not use a database — this must remain 'NONE'. |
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
| `min_instance_count` | `0` | Yes | Instances kept warm. `0` = scale to zero. |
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
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run DokuWiki as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Bump `application_version` and trace the new image and revision it produces, and see which naming fields do nothing here |
| Lab 4 — Runtime & Scaling | Size CPU/memory, see why DokuWiki runs one instance that scales to zero, and decide when always-allocated CPU is worth paying for |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of the wiki |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | See what the scheduled backup copies when there is no database, learn what an import does here, and back up the wiki's bucket yourself |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Watch the plan refuse custom SQL on a database-less app, and learn what the NFS discovery settings in this group would do |
| Lab 10 — Cloud Armor & CDN | Front the wiki with a global HTTPS load balancer, a Cloud Armor WAF and CDN, and watch an XSS probe get blocked |
| Lab 11 — Cloud Storage & NFS | Add a bucket and a second GCS Fuse mount without losing the wiki's mount, and prove a page survives a new revision |
| Lab 12 — Database Backend | Confirm from the running service that DokuWiki has no database, and see which settings in this group do nothing |
| Lab 13 — Jobs & Scheduled Tasks | Add your own chained initialization jobs and a scheduled job that reports the wiki's size from its bucket |
| Lab 14 — Observability & Health | Tune DokuWiki's probes, see why an uptime check cannot be created on this module, and add a custom alert policy |
| Lab 21 — Redis Cache | See exactly which Redis variables the module would inject, and why DokuWiki leaves Redis off |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
