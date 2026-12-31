---
title: "Seerr on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Seerr on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Seerr on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Seerr_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 30–40 minutes, most of it waiting for the first
deploy; each feature lab 10–40 minutes; every lab end to end about 7–8 hours.

Seerr is a media-request front end for Jellyfin, Plex and Emby (the merger of Jellyseerr and
Overseerr): users browse titles and request them, and an administrator approves the requests. The
**Seerr on Cloud Run** module deploys the official prebuilt image `ghcr.io/seerr-team/seerr`
(mirrored into Artifact Registry) as a single Cloud Run v2 service (gen2) on port 5055, backed by
Cloud SQL for PostgreSQL 15 over the Cloud SQL socket.

Seerr keeps its state in two places, and the module provides both:

- **Requests, users and media records** in PostgreSQL. The shared configuration sets
  `DB_TYPE = postgres`; without it Seerr silently falls back to a container-local SQLite file that
  is lost on every restart. The foundation injects the connection, and the module adds the
  password under the name Seerr reads, `DB_PASS`. Seerr creates and migrates its own schema when
  it starts, so the module ships **no initialization job**.
- **App settings** — the connected media server, request rules, notification agents — in a
  `settings.json` file under `/app/config`. The module mounts the Cloud Storage bucket
  `gcs-$SERVICE-storage` there with GCS Fuse, so settings survive restarts.

The module **creates the administrator itself**: before Seerr listens, the container's start
command creates a local administrator (`admin_email`, generated password in Secret Manager) on a
site that has no user, and the public setup wizard is not offered. The service runs **one
instance, always on, with always-allocated CPU** (`min = max = 1`, `cpu_always_allocated = true`,
2 vCPU / 4 GiB): Seerr runs scheduled media-availability syncs inside the process once a media
server is connected, and `settings.json` must have a single writer. Everything else — networking,
identity, security and monitoring — comes from the App_CloudRun foundation.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not Seerr's
request workflow. It is many labs in one: everyone deploys and verifies a baseline, then you pick
the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  proving that Seerr is using PostgreSQL and the settings bucket. Everyone does this.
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
| Task 1 | 1 | Deploy Seerr with defaults, prove it is using PostgreSQL and its settings bucket, and find every resource it created | 30–40 min | Baseline (an always-on instance) | Optional: a Jellyfin, Emby or Plex server to connect |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Seerr as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, pin `application_version` to a Seerr release, and trace the new revision | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, decide whether the always-on instance is worth paying for, and split traffic between revisions | 30–40 min | Lower, if you reduce it | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL, let Seerr reach your media server, and put Google sign-in in front of it | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Pass configuration and credentials to Seerr safely, and watch a credential-named variable get moved into Secret Manager automatically | 20 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reschedule the database backup, take one on demand, and see what a restore does and does not bring back | 20–30 min | Low | A dump of your own to restore (optional) |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Stage ordered SQL scripts in a bucket and have the module run them against Seerr's database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Seerr with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Add a bucket and a GCS Fuse mount without losing the settings mount, and prove Seerr's settings survive a new revision | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Find Seerr's database and credentials, see why `DB_PASS` exists, and run an automatic password rotation end to end | 30–40 min | Low | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own chained initialization jobs and a scheduled job that checks Seerr's status endpoint | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Point Seerr's probes and an uptime check at a path that really returns 200, and add a custom alert policy | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Confirm Seerr needs no Redis, and see what the module would inject if you turned it on | 10 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Seerr from the RAD platform, prove it is writing to PostgreSQL and to its settings
  bucket, and locate every resource the module provisions.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Explain why Seerr runs exactly one always-on instance, and what each of its two stores holds.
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
- **To connect a media server:** a Jellyfin, Emby or Plex server that the Cloud Run service
  can reach. Without one you can still do every Google Cloud task in this lab and sign in to
  Seerr as the administrator.

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

The module names the service `<application_name><tenant_id><8-character hash>` (for example
`seerrdemo1a2b3c4d`), and app-scoped resources after it: the settings bucket is
`gcs-$SERVICE-storage`. Task 1 sets `SERVICE`, `SERVICE_URL` and `DB_SECRET`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Seerr (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform mirrors the Seerr image into Artifact Registry, creates the database and user on
   the shared Cloud SQL instance with its password secret, creates the settings bucket, and starts
   the service. On its first start Seerr creates its schema in PostgreSQL. First deploys take
   roughly **15–30 minutes**, mostly Cloud SQL when `Services_GCP` has to provide it; the
   startup probe allows Seerr up to about eight minutes to come up.

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~seerr" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

The baseline with defaults: 2 vCPU / 4 GiB, **one instance always running and never more than
one**, always-allocated CPU (so the instance bills around the clock), gen2, public ingress,
PostgreSQL 15 over the Cloud SQL socket, the bucket `gcs-$SERVICE-storage` mounted at
`/app/config`, an unused second bucket `gcs-$SERVICE-data` (from the default `storage_buckets`),
and an NFS share mounted at `/opt/seerr/storage` (`enable_nfs = true`), which Seerr never writes
to — see Lab 11.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm the service is serving:

   ```bash
   curl -s "$SERVICE_URL/api/v1/status"; echo                        # JSON with Seerr's version
   curl -s -o /dev/null -w "/ -> %{http_code} %{redirect_url}\n" "$SERVICE_URL/"
   ```

   `/api/v1/status` is Seerr's unauthenticated status endpoint and the one path known to return a
   plain 200. `/` answers with a **307** redirect to the sign-in page — that is normal,
   and it matters for health checks (Lab 14).

2. **Sign in as the administrator.** There is no setup wizard. Before Seerr listened for the
   first time, the container's start command created a local administrator with the e-mail in
   `admin_email` (default `admin@example.com`) and a generated password stored in Secret Manager;
   the output `admin_password_secret` names the secret. It also marked the site as set up and
   switched sign-in through a media server off. A stranger can no longer become administrator by
   signing in first with a Plex, Jellyfin or Emby account or by naming a server of their own. A
   site that already has users and its own setup is never changed.

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~seerr AND name~admin-password" --format="value(name)" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"; echo
   ```

   Open `$SERVICE_URL/login` and sign in with the e-mail and that password (the "Seerr account"
   sign-in).

   **Connect the media server.** These steps were tested with a Jellyfin server; Emby and Plex were not tested:

   1. Under **Settings**, enter your media server. Its kind is the one in `media_server_type`
      (`jellyfin` by default, `emby` or `plex`). For Jellyfin or Emby enter the server's address
      and an API key created in the media server's dashboard; until then the stored key is a
      placeholder text.
   2. If users of the media server shall sign in to Seerr, switch on sign-in through the media
      server under **Settings → Users**.
   3. Connect Sonarr/Radarr if you use them.

   The media server must be reachable from Cloud Run (a public address, or a private one with
   Lab 5's egress setting).
   `media_server_type` can be changed and applied again as long as no server is connected;
   afterwards it is ignored. Connecting a Plex server with this local administrator is not tested.

3. **Prove Seerr is using PostgreSQL and its settings bucket**, not container-local files:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']; c=s['spec']['containers'][0]; \
   print({e['name']: e.get('value', '<secret>') for e in c['env'] if e['name'] in ('DB_TYPE','DB_HOST','DB_PORT','DB_USER','DB_NAME','DB_PASS','DB_PASSWORD')}); \
   print([ (m['name'], m['mountPath']) for m in c.get('volumeMounts', [])]); \
   print({k: v for k, v in s['metadata']['annotations'].items() if 'Scale' in k or 'throttling' in k})"
   gcloud storage ls "gs://gcs-$SERVICE-storage/"     # settings.json (once Seerr has started) and logs/
   ```

   Expected: `DB_TYPE = postgres`; `DB_HOST` the socket directory `/cloudsql/<project>:<region>:<instance>`;
   `DB_USER` and `DB_NAME` the tenant-prefixed names the foundation created (not `seerr`);
   `DB_PASS` and `DB_PASSWORD` both secret references; a volume mounted at `/app/config`; `minScale`
   and `maxScale` both `1`; `cpu-throttling` `false`. Objects in the bucket prove Seerr's settings
   are being written outside the container.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Seerr as its own least-privilege service account inside a shared project.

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
resource_labels              = { environment = "lab", team = "media" } # lowercase keys/values
dedicated_service_account_id = "seerr-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: seerr-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~seerr-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Seerr still works under the new identity (DB secret, Cloud SQL and the settings bucket reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/status"   # expect 200
```

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- Read the secret's IAM policy to see the per-secret grant:
  `gcloud secrets get-iam-policy "$DB_SECRET" --project="$PROJECT"`.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves Seerr back to the shared account.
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

> **Objective:** change how Seerr is named in the platform, pin it to a known release, and trace a
> version change through to a new revision.

**You will:** set the display name and description · pin `application_version` to a Seerr tag and
watch the image re-mirrored and a new revision roll out · confirm which name must never change.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** a Seerr image tag that
exists on `ghcr.io/seerr-team/seerr`.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"seerr"` | **No** | Internal identifier for the application. Used as a base name for Cloud Run service and Secret Manager secrets. (e.g., 'seerr') |
| `display_name` | `"Seerr"` | Yes | Human-readable name for the application. Shown in the platform UI. (e.g., 'Seerr') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Seerr media request UI on Cloud Run') |
| `application_version` | `"latest"` | Yes | Seerr version tag. Increment to trigger a new image build and revision. (e.g., 'latest' or '2.2.15') |
| `admin_email` | `"admin@example.com"` | **No** | Sign-in email of the site's administrator. On a site that has no user the module creates this administrator with a generated password (Secret Manager, output admin_password_secret) before the site can be reached; the setup wizard is not shown. (e.g., 'you@example.com') |
| `media_server_type` | `"jellyfin"` | Yes | Kind of media server you will connect: 'jellyfin', 'emby' or 'plex'. After the installation sign in as the administrator, enter the server under Settings, then switch on sign-in through the media server under Settings, Users. The kind can be changed here and applied again as long as no server is connected. |

`display_name` and `description` reach the foundation through the shared configuration: the
description is written onto the Cloud Run service and the display name labels the monitoring
dashboard. `application_version` is the tag of the prebuilt image the module mirrors; there is no
build.

#### Step 1 — Configure

```hcl
display_name        = "Seerr (lab)"
description         = "Seerr media requests — lab walkthrough"
application_version = "<a-seerr-tag>"   # pin a release instead of latest
```

#### Step 2 — Apply

**Update** with advanced mode. The version change mirrors the new tag into Artifact Registry and
creates a new revision (~3–5 min); Seerr runs any new migrations against its database when that
revision starts. Nothing is destroyed.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # …/seerr:<your tag>
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description
curl -s "$SERVICE_URL/api/v1/status"; echo                           # the version Seerr reports
```

Expected: the image path ends in your tag, a new revision serves 100 % of traffic, the service
description is yours, and `/api/v1/status` reports the matching version. Your requests and
settings are unchanged — they live in PostgreSQL and the settings bucket, not in the image.
Prebuilt-image mirroring is verified on Homepage_CloudRun (2026-11-18 representative run); nothing
here was measured on Seerr.

#### Explore further

- With `application_version = "latest"`, the tag is reused, so you cannot tell from the tag what is
  running. Read the image **digest** from the revision instead
  (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the
  form does not warn. Both are embedded in every resource name; a change creates a brand-new
  service, database, buckets and secrets and orphans or destroys the old ones.
- Moving to an **older** Seerr release than the one that migrated the database is not supported by
  Seerr; take a database backup first (Lab 7).

#### Revert

Restore `display_name = "Seerr"` and the default description; set `application_version` back to
`latest` or keep the pin.

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Seerr, decide whether its always-on instance is worth paying for, and roll
> out safely with traffic splitting.

**You will:** read the scaling the module ships with and why · resize CPU/memory · try request-based
CPU and see what it would cost Seerr · tag and split traffic between revisions.
**Time:** 30–40 min · **Cost:** the baseline already bills one always-on instance at 2 vCPU /
4 GiB; this lab can lower that · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision infrastructure only. |
| `container_image_source` | `"prebuilt"` | **No** | Determines how the container image is sourced. Use 'prebuilt' to deploy the official ghcr.io/seerr-team/seerr image directly, or 'custom' to build the image from source. Defaults to 'prebuilt' — Seerr only supports the official image. |
| `container_image` | `""` | Yes | Full URI of the container image to deploy. Leave blank to use the default Seerr image. |
| `cpu_limit` | `"2000m"` | Yes | CPU limit allocated to each container instance. (e.g., '2000m') |
| `memory_limit` | `"4Gi"` | Yes | Memory limit allocated to each container instance. Seerr requires at least 2Gi for reliable operation. (e.g., '4Gi') |
| `cpu_always_allocated` | `true` | Yes | When true, CPU is allocated at all times (cpu_idle=false, instance-based billing). Defaulted TRUE for Seerr: once a Jellyfin/Plex/Emby server is connected, Seerr runs its own in-process scheduled jobs (media availability sync) that need to keep working between requests. Request-based billing would throttle those jobs to ~0 CPU when idle. Keep true with min_instance_count>=1 for a deployment with a connected media server. |
| `container_resources` | `null` | Yes | CPU and memory resource limits allocated to each container instance. cpu_limit is specified in millicores (e.g., '2000m'). memory_limit is specified in Mi or Gi (e.g., '4Gi'). When set, overrides cpu_limit and memory_limit. |
| `min_instance_count` | `1` | Yes | Minimum number of Cloud Run container instances to keep running. Seerr defaults to 1 so its in-process scheduled jobs (media availability sync, once a media server is connected) keep working between requests. |
| `max_instance_count` | `1` | Yes | Maximum number of Cloud Run container instances allowed to run concurrently. Seerr writes its app settings to a single settings.json file on its persistent volume (not the database) — concurrent instances risk a lost-write race on that file. Keep at 1 (a single writer) unless you have verified Seerr's settings persistence is safe at your scale. Must be >= min_instance_count. (e.g., 1) |
| `container_port` | `5055` | Yes | TCP port that Seerr listens on inside the container. Seerr binds to 0.0.0.0:5055 by default (confirmed via local container testing). |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended). |
| `timeout_seconds` | `300` | Yes | Maximum request duration in seconds before Cloud Run returns a 504. (e.g., 300) |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar for secure PostgreSQL Unix socket connections. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Cloud Run service resource. |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Always true for Seerr (Docker Hub image). |
| `traffic_split` | `[]` | Yes | Traffic allocation across Cloud Run revisions for canary deployments. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. (e.g., 'http1' or 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path for the Cloud SQL Auth Proxy Unix socket. (e.g., '/cloudsql') |

Why the defaults are what they are, from the variable descriptions and the shared configuration:

- `min_instance_count = 1` and `cpu_always_allocated = true`: once a media server is connected,
  Seerr runs its availability syncs on a timer inside the process. With no instance, or with CPU
  throttled between requests, those syncs stop or slow down until someone visits.
- `max_instance_count = 1`: settings are a single `settings.json` file on the bucket; two
  instances could overwrite each other's changes.
- `container_resources`, when set, replaces `cpu_limit` and `memory_limit`; `container_port` must
  stay 5055.

#### Step 1 — Configure

```hcl
cpu_limit            = "1000m"   # 1 vCPU
memory_limit         = "2Gi"     # the module's stated minimum for reliable operation
timeout_seconds      = 300
service_labels       = { tier = "media" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/status"     # 200
```

Expected: `cpu: 1000m` (or `'1'`), `memory: 2Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'false'`, plus your label and annotation. Resizing and labels are verified on
Odoo_CloudRun.

#### Explore further

- **Request-based CPU.** Set `cpu_always_allocated = false` and keep `min_instance_count = 1`: the
  instance stays alive, but CPU is throttled between requests, so the bill drops and Seerr's
  scheduled syncs slow down. With a media server connected, compare **Settings → Jobs & Cache**
  (each job's next/last run) before and after. Not measured on Seerr.
- **Traffic splitting / canary.** List revisions, then send 10 % to the newest and keep 90 % on
  the previous one:

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Verify with `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"`. With
  `max_instance_count = 1` both revisions still share one settings file, so keep a canary short.
- Try `min_instance_count = 2` with `max_instance_count = 1` to see the plan-time validation.

#### Watch out for

- **Do not raise `max_instance_count` above 1** without testing: concurrent instances risk a
  lost write on `settings.json`.
- `min_instance_count = 0` stops the always-on bill but also stops scheduled syncs while idle, and
  removes the uptime check (Lab 14).
- `execution_environment = "gen1"` is refused at plan time while NFS is on.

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

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Seerr's `run.app` URL, make sure Seerr can reach
> your media server, and require a Google sign-in before anyone sees Seerr.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode for a media
server on a private address · read (or apply) IAP and see the plan-time guardrails.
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

In-place update, about 2 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/api/v1/status" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/api/v1/status` returns 200. Ingress and IAP
behaviour are verified on Odoo_CloudRun.

#### Explore further

- **Reaching the media server.** With `PRIVATE_RANGES_ONLY`, calls to private addresses (a
  Jellyfin VM in the VPC, or on-premises over VPN) go through the VPC, and calls to public
  addresses (TMDB metadata, a public Plex server) leave directly. `ALL_TRAFFIC` sends everything
  through the VPC and Cloud NAT.
- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/status"`
  now returns **403**, while a browser signed in as an authorised user reaches Seerr's sign-in page.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Seerr reachable by
  nobody.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; Seerr's own page = wrong
  path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a sign-in in front of Seerr; Seerr still requires its own sign-in behind
  it. Media-server apps that call Seerr's API directly (for example a mobile app) cannot pass IAP.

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

> **Objective:** pass configuration and credentials to Seerr safely, and see the module keep
> credential-looking values out of plain text.

**You will:** add plain env vars · reference an existing Secret Manager secret · watch a
credential-named variable get converted to a secret automatically.
**Time:** 20 min · **Cost:** negligible (one or two secrets) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision. Use for non-sensitive Seerr configuration. (e.g., &#123; POLLING_FREQUENCY = "60" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of env var name to secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values written directly into Secret Manager during deployment. Use when the secret value is known at plan time and must be injected without referencing an existing secret. All values are treated as sensitive. (e.g., &#123; MY_API_KEY = "secret-value" }) |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created before proceeding. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets in Secret Manager. (e.g., '2592000s' for 30 days) |

`environment_variables` is merged **on top of** the module's own `DB_TYPE = postgres`, so adding
variables does not remove it — but never set `DB_TYPE` yourself. `explicit_secret_values` writes
raw values into new Secret Manager secrets during the apply and injects them; prefer referencing a
secret you created (`secret_environment_variables`) so the value never passes through the form.

#### Step 1 — Configure

Create the secret you will reference (pinned to your region, which RAD-managed projects require):

```bash
printf 'lab-secret-value' | gcloud secrets create seerr-lab-marker --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  TZ                = "UTC"            # Seerr's scheduled jobs use the container time zone
  LOG_LEVEL         = "info"
  SMTP_PASSWORD     = "not-a-real-password"   # credential-named: will be moved to Secret Manager
}
secret_environment_variables            = { SEERR_LAB_SECRET = "seerr-lab-marker" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

#### Step 2 — Apply

Expect one new secret (for `SMTP_PASSWORD`), IAM grants on the secrets, and a new revision.
About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (TZ|LOG_LEVEL|DB_TYPE|SEERR_LAB_SECRET|SMTP_PASSWORD)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-smtp-password"
```

Expected: `TZ`, `LOG_LEVEL` and `DB_TYPE` have plain `value:` lines; `SEERR_LAB_SECRET` and
`SMTP_PASSWORD` have `secretKeyRef` blocks (no plaintext); a secret for `SMTP_PASSWORD` exists.
Verified on App_CloudRun and Odoo_CloudRun.

#### Explore further

- Set `protect_sensitive_environment_variables = false` and re-apply: `SMTP_PASSWORD` now shows
  as plain text to anyone with read access to the service — the reason the default is `true`.
- **Email notifications.** Seerr's mail settings are entered in its UI (**Settings →
  Notifications → Email**) and stored in `settings.json` on the settings bucket, not taken from
  the environment; an `SMTP_PASSWORD` variable is only a demonstration here.

#### Watch out for

- Secrets are read when an instance starts. A new version of a referenced secret reaches Seerr
  only on the next revision.
- In a RAD-managed project, secrets must be pinned to the deployment region; a secret with
  automatic (global) replication is refused by the location policy.

#### Revert

```hcl
environment_variables                   = {}
secret_environment_variables            = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

Then delete the secret you created: `gcloud secrets delete seerr-lab-marker --project="$PROJECT" --quiet`.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** schedule database backups, take one on demand, and understand what a restore
> brings back for Seerr.

**You will:** change the backup schedule and retention · run an on-demand backup and find the
file · see which file a restore reads, and what it leaves out.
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

The foundation's import reads `backup_file`, a bare file name inside the module's backups bucket.
Nothing stages a file there for Seerr, so to restore you upload your dump under that name first.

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
- **Restoring (read from the code, not run on this module).** A backup goes only into an **empty** database; on a site that has data the import stops and changes nothing. So make a second deployment with another `application_name` and `deploy_application = false`, and copy the backup file into its backups bucket. Then update that deployment with `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (the file name only) and `backup_format = "auto"`. Check the result, then set `enable_backup_import = false`.
- **Back up the settings too.** The database dump does not contain Seerr's settings. Copy the
  bucket: `gcloud storage cp -r "gs://gcs-$SERVICE-storage/*" "gs://<your-backup-bucket>/seerr-settings/"`.

#### Watch out for

- An import never replaces the data of a running site: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Set `enable_backup_import = false` and update again.
- A database restore without the matching `settings.json` gives you your requests and users but
  not your media-server connection or notification setup.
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
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger for automatic deployment from GitHub. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository. (e.g., 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Yes | GitHub Personal Access Token for Cloud Build authentication. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced configuration for the Cloud Build trigger. |
| `enable_cloud_deploy` | `false` | **No** | Switches CI/CD from direct Cloud Build deployments to a Cloud Deploy pipeline. |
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

**Update**. `enable_binary_authorization` is not update-safe: the service is updated with a Binary Authorization policy reference (~5 min). Seerr's mirrored image carries a full registry path, which Binary Authorization requires. CI/CD adds the connection, repository link and trigger (~3 min).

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
- Cloud Deploy is a **second code path**: each stage has its own service, database and settings bucket, so a media server connected in `dev` is not connected in `prod`. Seerr is prebuilt, and a prebuilt Cloud Deploy deployment mirrors its image like the direct path.
- Verified on App_CloudRun (Binary Authorization read-back and the plan-time Cloud Deploy guard); the GitHub and Cloud Deploy paths need external setup and are *code only* for this module.
- The GitHub token is needed only for the first connection; it is then kept in Secret Manager.

#### Revert

Set `enable_binary_authorization = false` (and `enable_cicd_trigger = false`, `enable_cloud_deploy = false` if you set them). The service drops its policy reference; the trigger and pipeline are removed. The attestor and the signing key belong to the whole project and are not removed.

---

### Lab 9 — Custom Initialisation & SQL (Group 9)

> **Objective:** run your own ordered SQL scripts against Seerr's database as part of a deployment.

**You will:** stage two interdependent scripts in a bucket · run them through the module's job ·
prove they ran in lexicographic order with the app user's privileges.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket for your `.sql`
files — this lab uses the module's own unused `gcs-$SERVICE-data` bucket.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket after provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing custom SQL scripts. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket for SQL scripts. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as the root database user. |

#### Step 1 — Configure

Stage two scripts where the second depends on the first, so the wrong order would fail loudly. Use
a table name Seerr does not own:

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

- **Do not alter Seerr's own tables** with custom SQL. Seerr manages its schema with its own
  migrations on every start; a hand-made change can make the next upgrade fail.
- Every `.sql` under the prefix runs on every apply where the job executes — write idempotent
  scripts (`IF NOT EXISTS`).
- `use_root = true` runs arbitrary SQL with instance-wide privileges on a **shared** instance.

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket/path; apply. Delete the staged files:
`gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. The `lab_order` table stays in the
database; drop it in Cloud SQL Studio if you like.

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Seerr behind a global HTTPS load balancer with a web application firewall,
> optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Seerr on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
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

The three image-retention settings at the end of the group are described as cleaning up old
images; they cannot prune the **shared** Artifact Registry repository that `Services_GCP` owns.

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

gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Seerr through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/v1/status"                                  # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/v1/status?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/v1/status?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/status"                                       # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, preconfigured WAF rules and a rate-based ban, and the two probe URLs
return **403**. The load balancer, WAF and nip.io certificate are verified on
Odoo_CloudRun; nothing here was measured on Seerr.

#### Explore further

- **Custom domain:** create an `A` record for `requests.<your-domain>` pointing at `LB_IP`, then
  set `application_domains = ["requests.<your-domain>"]`. Watch the certificate until it is
  `ACTIVE`.
- Seerr has an **Application URL** setting (**Settings → General**) used in the links its
  notifications contain; set it to the load-balancer hostname once Cloud Armor is on.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then.
- The uptime check (Lab 14) moves to the load-balancer hostname when Cloud Armor is on.
- The WAF inspects every request, including Seerr's own API calls from the browser; if a
  legitimate search or request returns 403, read the policy's logs before loosening a rule.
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

> **Objective:** add a bucket and a GCS Fuse mount without losing Seerr's settings mount, and prove
> the settings survive a new revision.

**You will:** add a bucket and a second mount beside the settings mount · do a
write-restart-read on a Seerr setting · see what the module's NFS share is (and is not) used for.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the CMEK options create a
KMS key ring and keys; they are not exercised here.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | see `variables.tf` | **No** | List of GCS buckets to provision for the application. |
| `enable_nfs` | `true` | **No** | Mounts the shared NFS share at `nfs_mount_path`. Seerr does not write there (see below). |
| `nfs_mount_path` | `"/opt/seerr/storage"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/opt/seerr/storage') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes using GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and enables CMEK encryption on storage buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption on the Artifact Registry repository. |

What the module mounts by default, read from the code: the shared configuration adds a GCS Fuse
volume `storage` at `/app/config` backed by `gcs-$SERVICE-storage` (a bucket the configuration
also creates). The default `storage_buckets` entry adds `gcs-$SERVICE-data`, which nothing mounts.
`enable_nfs = true` mounts the shared NFS share at `nfs_mount_path` (`/opt/seerr/storage`), a path
Seerr does not use, and the module enables no Redis that would need the NFS VM either. Your
`gcs_volumes` entries are meant to be added to the module's own mount; only an entry named
`storage` replaces it, so do not use that name.

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the extra mount
]
gcs_volumes = [
  # A new mount; bucket_name empty = derived from storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-media` and rolls a new revision with the extra volume. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-storage at /app/config, gcs-$SERVICE-media at /mnt/gcs-media,
# the NFS volume at /opt/seerr/storage, and /cloudsql
```

**Write-restart-read on a setting.** In Seerr (signed in as the administrator), change something stored in
`settings.json` — for example **Settings → General → Application Title**. Then force a new
revision and read it back:

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-storage/settings.json" | grep -o '"applicationTitle":"[^"]*"'
```

Reload Seerr: the title is still yours, and the same value is in the bucket's `settings.json`.
(The next **Update** removes the `LAB_RESTART` variable again; that is harmless.) GCS Fuse mounts
are verified on Odoo_CloudRun; the settings round trip was not measured on Seerr.

#### Explore further

- Look at the NFS share's use: it is mounted, but nothing in the module writes to
  `/opt/seerr/storage`. Turning `enable_nfs` off removes the mount and is a candidate saving, but
  the field is not update-safe; try it on a fresh deployment rather than this one.
- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(default_kms_key)"`.

#### Watch out for

- Do not name a `gcs_volumes` entry `storage`: it is the module's `/app/config` mount. With another
  path, Seerr writes a fresh `settings.json` to the container's disk and shows the setup wizard again
  after the next restart, while your requests are still in PostgreSQL.
- Removing an entry from `storage_buckets` deletes that bucket and its contents (`force_destroy`
  defaults to true). `gcs-$SERVICE-storage` comes from the shared configuration, not this list.

#### Revert

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-media` and returns to the module's settings mount.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** find Seerr's database identity and credentials, understand the `DB_PASS` alias,
> and rotate the password automatically without breaking Seerr.

**You will:** confirm which variables really name the database · read the password aliases ·
enable automatic password rotation and run it end to end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) ·
**Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine. Seerr requires PostgreSQL. (e.g., 'POSTGRES_15') |
| `db_name` | `"seerr"` | Yes | Name of the PostgreSQL database for Seerr. (e.g., 'seerr') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"seerr"` | Yes | Username of the PostgreSQL database user for Seerr. (e.g., 'seerr') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database user password. Valid range: 16-64. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after password rotation before restarting the Cloud Run service. (e.g., 90) |
| `db_password_env_var_name` | `"DB_PASS"` | Yes | Additional environment variable name to expose the database password secret alongside the standard DB_PASSWORD. Seerr's TypeORM datasource reads DB_PASS specifically (confirmed via /app/dist/datasource.js), not DB_PASSWORD. (e.g., 'DB_PASS') |

What is live here, read from the code:

- `db_name` and `db_user` are passed into the shared configuration but **do not name anything**:
  the foundation always names the database and user after the service, and injects those as
  `DB_NAME` and `DB_USER`.
- `db_password_env_var_name = "DB_PASS"` adds a second copy of the password secret under the name
  Seerr's database layer reads (`DB_PASS`); the foundation's own `DB_PASSWORD` is still injected.
  Clearing it leaves Seerr without a password.
- `database_type` accepts the PostgreSQL options and `NONE`; Seerr is PostgreSQL-only.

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
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/v1/status"
```

Expect `DB_HOST` the socket directory, `DB_PASS` and `DB_PASSWORD` both secret references to the
same secret; then `=== Rotation complete. … ===`, a new `ENABLED` version with the previous one
`DISABLED`, and Seerr still answering 200. Instances read the password at start-up, so the
rotation restarts the service after `rotation_propagation_delay_sec`. Rotation is verified on
App_CloudRun and Odoo_CloudRun; not re-run on Seerr.

#### Explore further

- Open **Cloud SQL → your instance → Cloud SQL Studio**, sign in to the database named in
  `DB_NAME` as the `DB_USER` user with the password from
  `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`, and list
  Seerr's tables (`\dt` is not available there; query `information_schema.tables`).

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** It writes a new
  password to Secret Manager while the database still holds the old one. Recover by re-running the
  foundation's idempotent database job:
  `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`.
  Use `enable_auto_password_rotation` to change passwords.
- **Do not set `database_type = "NONE"`** on a running Seerr: it would remove the database wiring,
  and the module's `DB_TYPE = postgres` would leave Seerr with nothing to connect to. The plan
  also refuses `NONE` while `enable_cloudsql_volume = true`.

#### Revert

```hcl
enable_auto_password_rotation  = false
rotation_propagation_delay_sec = 90
```

The rotation job, dispatcher, trigger and rotator account are removed; the database keeps the most
recent password, which matches the latest secret version.

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring Cloud Run jobs next to Seerr.

**You will:** add a chained pair of initialization jobs · add a nightly job that checks Seerr's
status endpoint · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed during deployment to initialise Seerr. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks for Seerr maintenance. |

The module ships **no** initialization job of its own: the foundation creates the database and
user, and Seerr migrates its schema when it starts. So there is nothing to restate — whatever you
list is the whole set.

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
  name = "status-check", schedule = "17 3 * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -s \"$CLOUDRUN_SERVICE_URL/api/v1/status\""]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

Cron jobs receive the foundation's environment, which includes `CLOUDRUN_SERVICE_URL` (the
service's `run.app` URL).

#### Step 2 — Apply

Creates `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-status-check` and the scheduler
trigger, and runs the init chain in order. About 5 minutes.

#### Step 3 — Verify

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-status-check-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-status-check-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-status-check\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                # Seerr's status JSON
```

Expected: both init jobs succeeded, `lab-second` after `lab-first`; the scheduler is `ENABLED`
with your cron; the manual run logs Seerr's status JSON. Job chaining and cron scheduling are
verified on Odoo_CloudRun; not re-run on Seerr.

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- Seerr's own recurring work (library scans, availability sync) is configured in its UI under
  **Settings → Jobs & Cache**, not as Cloud Run jobs.

#### Watch out for

- Do not write to `/app/config` from a job: the running instance is the settings file's only
  writer.
- Init jobs run plain containers with your command; they do not run Seerr.
- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

Your jobs and the trigger are deleted.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** point Seerr's probes and an uptime check at a path that really returns 200, and
> add your own metric alert.

**You will:** read the live probes · move them to Seerr's status endpoint · create an uptime check
that can pass · add a request-volume alert.
**Time:** 20 min · **Cost:** small (uptime check) · **Prerequisites:** `support_users` (Lab 2) if
you want notifications. The baseline already keeps one instance warm, which an uptime check needs.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. Seerr has a slow startup due to schema migration. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. |
| `startup_probe_config` | see `variables.tf` | Yes | Cloud Run service-level startup probe configuration. Determines when the container is ready to receive traffic after starting. Seerr has a slow startup due to schema migration on first boot. |
| `health_check_config` | see `variables.tf` | Yes | Cloud Run service-level liveness probe configuration. Periodically checks whether the running container is healthy. If it fails failure_threshold consecutive times, Cloud Run restarts the container. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

Which fields are live, read from the wrapper: `startup_probe` and `liveness_probe` go through the
shared configuration onto the revision. `startup_probe_config` and `health_check_config` are
forwarded to the foundation, which ignores them in favour of the configuration's probes. The
wrapper's probe defaults use `/`, which Seerr answers with a 307 redirect; the shared
configuration's own defaults, which the wrapper overrides, use `/api/v1/status`.

#### Step 1 — Configure

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/api/v1/status"
  initial_delay_seconds = 60, timeout_seconds = 10, period_seconds = 15, failure_threshold = 30
}
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/v1/status"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
uptime_check_config = { enabled = true, path = "/api/v1/status", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "seerr-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Step 2 — Apply

Creates the uptime check, its failure alert (when `support_users` is set) and your alert policy,
and rolls a new revision for the probe change. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: both probes on `/api/v1/status`; an uptime check `$SERVICE-uptime-check` on
`/api/v1/status` against the service host (or the load-balancer hostname if Lab 10 is applied);
a policy `$SERVICE-seerr-request-volume`. In the Console, **Monitoring → Uptime checks** shows
the check passing from several regions within a few minutes. Probes, uptime checks and alert
policies are verified on Odoo_CloudRun; the 307 on `/` was measured on the GKE variant.

#### Explore further

- Enable the uptime check with the module's default path `/` instead: an uptime check expects a
  2xx response by default, so a 307 should report the service down while it is healthy. Not
  measured on this module — try it and read the check's result.
- Set `min_instance_count = 0` (Lab 4) and re-apply: the uptime check is removed. That is
  deliberate — a check against a scale-to-zero service either reports it down while it sleeps or
  keeps it warm and silently bills it as always-on.

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself.
- Keep the startup probe generous: on a first start, or after a version bump, Seerr migrates its
  database before it answers.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

Keep the probe change; `/api/v1/status` is the better path.

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** confirm Seerr needs no Redis, and see exactly what the module would inject if you
> turned it on.

**You will:** read the Redis settings and why they are off · (optionally) enable Redis and read the
injected variables.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Enables Redis. Seerr stores all state in PostgreSQL and does not use Redis, so leave false. |
| `redis_host` | `""` | Yes | Hostname or IP of the Redis server. Leave blank to use the NFS server IP when enable_redis is true. |
| `redis_port` | `"6379"` | Yes | TCP port for the Redis server. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if not required. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

Seerr keeps all its state in PostgreSQL and `settings.json`; it has no Redis setting, and the
module sets none. With `enable_redis = true` the foundation would inject `REDIS_HOST`, `REDIS_PORT`
and `REDIS_URL` (pointing at `redis_host`, or at the shared NFS VM, which co-hosts Redis); Seerr
ignores them. The module's plan-time check requires `redis_host` or `enable_nfs` when Redis is on.

#### Step 1 — Configure

Nothing to configure for Seerr. To see the injection anyway:

```hcl
enable_redis = true
redis_host   = ""        # the shared NFS VM; enable_nfs is already true on this module
```

#### Step 2 — Apply

**Update** (not update-safe: the form warns). A new revision, about 2 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 REDIS
```

Expected: `REDIS_HOST` equal to the NFS VM's address, `REDIS_PORT = 6379`, and a `REDIS_URL`.
Seerr behaves exactly as before. The foundation's Redis injection is verified on
App_CloudRun.

#### Explore further

- None for this app.

#### Watch out for

- Leave `enable_redis = false` for Seerr; turning it on adds variables and nothing else.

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
- A perimeter governs calls to Google APIs, not Seerr's calls to your media server or to the TMDB metadata service.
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
   owns the service spec. Keep `max_instance_count = 1` (Lab 4).

3. **Update Seerr** by changing `application_version` via **Update**; the new tag is mirrored and a
   new revision rolls out, and Seerr migrates its database on start (Lab 3). Take a backup first.

4. **Inspect secrets, buckets and jobs:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   ```

5. **Re-run the database job** when credentials and database drift apart (for example after a
   password-length change): `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`.

6. **Take a backup before risky changes**: the database with
   `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait`,
   and the settings by copying `gs://gcs-$SERVICE-storage` (Lab 7).

7. **Mind regional quotas.** The always-on instance holds 2 vCPU of Cloud Run CPU quota around the
   clock. Scale down with `min_instance_count = 0` through **Update**; never use
   `gcloud run services update --scaling=0`, which pins the service to zero instances permanently
   while still reporting `Ready`.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from the CLI or the Logs Explorer:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   gcloud storage ls "gs://gcs-$SERVICE-storage/logs/"      # Seerr's own log files on the settings bucket
   ```

   Logs Explorer filter:
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Monitoring** — open the Cloud Run dashboard for the service and review request count,
   latency, instance count (one, constantly) and CPU / memory utilisation. The module creates CPU
   and memory alert policies when monitoring is configured (`support_users`, `alert_policies` or an
   uptime check). An uptime check exists only if you enabled it (Lab 14); use `/api/v1/status`.

3. **Audit trail** — with `enable_audit_logging = true` (Lab 22), data-access entries for the
   database password secret appear under **Logging → Logs Explorer** with
   `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit.

- **Revision unhealthy / service won't serve:** inspect the latest revision and its logs. Seerr
  migrates its database on start, so a slow first start is normal; a database error in the log is
  not.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Setup wizard appears again after a restart:** `settings.json` is not on the bucket — check the
  `/app/config` mount (Lab 11). If requests and users vanished too, check `DB_TYPE = postgres`
  (Task 2): without it Seerr uses a container-local SQLite file.
- **`password authentication failed`:** the password secret and the database diverged (for
  example after a `database_password_length` change) — re-run `$SERVICE-db-create` (Task 3).
- **Uptime check failing on a healthy service:** it is probing `/`, which redirects; use
  `/api/v1/status` (Lab 14).
- **Seerr cannot reach the media server:** the server must be reachable from Cloud Run; check the
  egress setting for a private address (Lab 5).
- **404 with no container logs:** read the page title — Google's 404 means the `allUsers` invoker
  binding is missing (`gcloud run services get-iam-policy "$SERVICE" …`); `404 Page not found` is
  the internal-ingress rejection (Lab 5).
- **Image mirror failed:** review Cloud Build history for the failed build's log.
- **`Quota exceeded` / 503 with no logs on cold start:** regional Cloud Run CPU quota is exhausted;
  scale other services down and wait a few minutes.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). Delete removes the Cloud Run service, Seerr's database and user, the password secret, the `storage` and `data` buckets **with Seerr's settings in them** (`force_destroy`), any jobs you added, and the mirrored image. Resources owned by **Services_GCP** (the VPC, shared Cloud SQL instance, registry and NFS VM) are managed separately and are not removed here. Take the backups in Lab 7 first if you want to keep anything.

Feature labs can leave things behind that the module does not own — remove them yourself:

| Left behind by | What | How to remove |
|---|---|---|
| Lab 6 | Secret `seerr-lab-marker` you created | `gcloud secrets delete seerr-lab-marker --project="$PROJECT"` |
| Lab 9 | Local `01-create.sql` / `02-insert.sql` files (the bucket copies go with the bucket) | delete locally |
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
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. |
| `credit_cost` | `110` | **No** | Number of platform credits consumed when this module is deployed. |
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
| `elasticsearch_url` | `""` | Yes | Elasticsearch HTTP endpoint for Seerr full-text search. Set to the elasticsearch_endpoint output from Elasticsearch_GKE (e.g., 'http://10.0.0.20:9200'). Leave empty to disable Elasticsearch. |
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
| `application_database_name` | `"crappdb"` | Yes | **Inert.** The database is always named after `$SERVICE` (hyphens → underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inert.** The user is always named after `$SERVICE`. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions after the database is provisioned. Only applies when database_type is a PostgreSQL variant. The list and enabled flag are normally injected from the application module configuration when called from a wrapper. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database after provisioning via a Cloud Run job. Requires enable_postgres_extensions = true and a PostgreSQL database_type. Common extensions: 'postgis', 'uuid-ossp', 'pg_trgm', 'pgcrypto'. |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins listed in mysql_plugins after the database is provisioned. Only applies when database_type is a MySQL variant. Used for input validation only. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install in the application database after provisioning. Requires enable_mysql_plugins = true and a MySQL database_type. Common plugins: 'audit_log', 'validate_password'. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for an initialization or database setup job execution to finish before it aborts. Bounds the provisioners that run jobs via `gcloud run jobs execute --wait`. Set it to at least the job's own task timeout times (max_retries + 1), plus a margin. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Seerr as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, pin `application_version` to a Seerr release, and trace the new revision |
| Lab 4 — Runtime & Scaling | Size CPU/memory, decide whether the always-on instance is worth paying for, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL, let Seerr reach your media server, and put Google sign-in in front of it |
| Lab 6 — Environment Variables & Secrets | Pass configuration and credentials to Seerr safely, and watch a credential-named variable get moved into Secret Manager automatically |
| Lab 7 — Backup & Maintenance | Reschedule the database backup, take one on demand, and see what a restore does and does not bring back |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against Seerr's database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Seerr with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | Add a bucket and a GCS Fuse mount without losing the settings mount, and prove Seerr's settings survive a new revision |
| Lab 12 — Database Backend | Find Seerr's database and credentials, see why `DB_PASS` exists, and run an automatic password rotation end to end |
| Lab 13 — Jobs & Scheduled Tasks | Add your own chained initialization jobs and a scheduled job that checks Seerr's status endpoint |
| Lab 14 — Observability & Health | Point Seerr's probes and an uptime check at a path that really returns 200, and add a custom alert policy |
| Lab 21 — Redis Cache | Confirm Seerr needs no Redis, and see what the module would inject if you turned it on |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
