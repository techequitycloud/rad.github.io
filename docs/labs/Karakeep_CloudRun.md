---
title: "Karakeep on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Karakeep on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Karakeep on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Karakeep_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 25–35 minutes, most of it waiting for the first
deploy; each feature lab 5–40 minutes; every lab end to end about 6–7 hours.

Karakeep (formerly Hoarder) is an open-source, self-hosted bookmark manager: you save links,
notes and images, and it fetches the page, stores a copy and makes everything searchable. The
**Karakeep on Cloud Run** module deploys the upstream prebuilt image
(`ghcr.io/karakeep-app/karakeep`, mirrored into the project's Artifact Registry; the default
`application_version = "latest"` maps to the tested Karakeep release `0.36.0`) as a Cloud Run v2
service (gen2, 1 vCPU / 512 MiB, **CPU always allocated**) listening on port **3000**, scaling
between zero and one instance. There is **no Cloud SQL database** (`database_type = "NONE"`):
Karakeep keeps its state in **SQLite** files (`db.db`, `queue.db`) and its stored assets under a
data directory, and the module mounts the shared **NFS** share at `/data` and sets
`DATA_DIR = /data` so that state outlives the instance.

Beside it, the module deploys a second Cloud Run service, **`$SERVICE-meilisearch`**
(`getmeili/meilisearch:v1.41.0`, internal ingress only), which provides full-text search. Its
address reaches Karakeep as `MEILI_ADDR`, and both services read one generated key,
`MEILI_MASTER_KEY`. The module also generates `NEXTAUTH_SECRET` (session signing) and injects the
service's own URL as `NEXTAUTH_URL`. The two secrets are created in Secret Manager by the shared
Karakeep application configuration; everything else — networking, NFS, jobs, security and
monitoring — comes from the App_CloudRun foundation.

> **Two things to know before you start.**
> - **Search may not work on the defaults.** Meilisearch only accepts internal traffic, while
>   Karakeep's outbound traffic to a `run.app` address leaves through the internet by default
>   (`vpc_egress_setting = "PRIVATE_RANGES_ONLY"`). Lab 5 shows the fix
>   (`vpc_egress_setting = "ALL_TRAFFIC"`).
> - **The search index is not persistent.** Meilisearch has no volume and scales to zero, so its
>   index is rebuilt from nothing whenever its instance is replaced. Your bookmarks are safe on
>   NFS; only search results are affected.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not
Karakeep's bookmarking features. It is many labs in one: everyone deploys and verifies a
baseline, then you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  signing in. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Two groups (custom SQL, database) have
  nothing to act on because there is no Cloud SQL database; their labs explain why and show the
  guards. The backup group backs up Karakeep's files on the NFS share instead of a database.
- **Part 3 — Operate, observe, troubleshoot, tear down (Tasks 3–6).**

### What was tested, and how

This lab was put together from tests of the shared Foundation code and earlier deployments of this
catalogue. Not every step was run again on this module. Each *Verify* step says what it rests on:

- *Verified on* another module: the step was run there, and this module uses the same Foundation
  code.
- *Code only*: the step describes what the code does and has not been run.

---

### Lab menu

| Lab | Group | Objective (what you will be able to do) | Time | Adds cost? | External setup |
|---|---|---|---|---|---|
| Task 1 | 1 | Deploy Karakeep with defaults, sign in, and find every resource it created | 25–35 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Karakeep as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, pin `application_version` to an exact Karakeep release and trace the new image and revision | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, see why Karakeep needs a warm instance for its background work, and why one instance is the ceiling | 25–35 min | Small (only while an instance is kept warm) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Make search reachable with `ALL_TRAFFIC` egress, control who can reach the `run.app` URL, and put Google sign-in in front of Karakeep | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Pass Karakeep its own settings (such as its log level), inject a Secret Manager variable, and watch a credential-named variable get moved into Secret Manager | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | See what the scheduled backup archives when there is no database, and how to copy Karakeep's NFS data yourself | 15 min | No | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back on both services; walk through the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | See why custom SQL scripts are refused on Karakeep, and what the NFS naming fields do | 5 min | No | None |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Karakeep with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Prove Karakeep's SQLite files live on the NFS share and survive a new revision, and add a GCS bucket mount | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Understand Karakeep's "no database" configuration, read back the one live field (`NEXTAUTH_URL`), and the plan-time guards | 10 min | No | None |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Add chained initialization jobs, a scheduled job that reads the NFS share, and a sibling service next to the built-in Meilisearch | 30–40 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read Karakeep's probes, find which probe variables are live, and add an uptime check and a custom alert | 20 min | Small (needs a warm instance) | None |
| [Lab 15](#lab-15--access--networking-group-15) | 15 | Pin the VPC network by name instead of relying on discovery | 10 min | No | None |
| [Lab 16](#lab-16--redis-cache-group-16) | 16 | See what the module injects when Redis is enabled — on an app that does not use it | 10 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |
| [Lab 99](#lab-99--module-settings-group-99) | 99 | Grant the runtime service account an extra project role, and see that it applies to the whole account | 10 min | No | None |

---

## Objectives

By the end of this lab you will be able to:

- Deploy Karakeep from the RAD platform, sign in, and locate every resource it
  provisions — including the Meilisearch service and the two generated secrets.
- Explain where Karakeep keeps its state on Cloud Run (SQLite on the NFS share), why it must run
  as a single instance, and what happens to its search index.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Operate, observe, troubleshoot and tear down the deployment.

---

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

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

Task 1 adds `SERVICE`, `SERVICE_URL` and `PREFIX`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Karakeep (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform mirrors the Karakeep image into the project's registry (there is no build),
   creates the two secrets, attaches the service to the shared NFS share, and starts two Cloud
   Run services: Karakeep and `…-meilisearch`. There is no database and no initialization job.
   First deploys take roughly **10–20 minutes**. The NFS server must be running for the mount to
   succeed; in a project without Services_GCP the foundation creates its own NFS VM first.

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~^karakeep AND NOT metadata.name~meilisearch" \
     --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   export PREFIX="${SERVICE#karakeep}"      # tenant prefix, used in the secret names
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "Search: $SERVICE-meilisearch"
   ```

The baseline with defaults: 1 vCPU / 512 MiB, **CPU always allocated**, `min_instance_count = 1`
(one container always on) and `max_instance_count = 1`, gen2, public ingress, no Cloud SQL
(`database_type = "NONE"`), the NFS share mounted at `/data`, no Redis, the Meilisearch sibling
(internal ingress, 1 vCPU / 512 MiB, scale 0–1), two Secret Manager secrets
(`secret-$PREFIX-karakeep-nextauth-secret`, `secret-$PREFIX-karakeep-meili-master-key`), and one
bucket, `gcs-$SERVICE-backups`, which the foundation always creates.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |

---

## Task 2 — Access & verify the baseline [Manual]

1. Check that Karakeep answers. It has a public health endpoint, and the root path redirects to
   the sign-in page:

   ```bash
   curl -s -w "\n%{http_code}\n" "$SERVICE_URL/api/health"                       # {"status":"ok",...} then 200
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$SERVICE_URL/"      # 307 …/signin
   ```

   *These two responses were measured on the same image on the GKE variant (an earlier test,
   2026-09-12); the 2026-08-15 Cloud Run test records
   the service as healthy on its default probes.* The service scales to zero, so the first
   request after an idle period waits for a cold start.

2. Check the wiring Karakeep needs — data directory, public URL, search address and the two
   secrets — and the NFS mount:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.spec.containers[0].env)" \
     | grep -A3 -E "name: (DATA_DIR|NEXTAUTH_URL|MEILI_ADDR|MEILI_MASTER_KEY|NEXTAUTH_SECRET)$"
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']['spec']; \
   print([(m['name'], m['mountPath']) for m in s['containers'][0].get('volumeMounts', [])]); \
   print([v['name'] for v in s.get('volumes', []) if 'nfs' in v])"
   ```

   Expected: `DATA_DIR = /data`; `NEXTAUTH_URL` = the service's own `https://…run.app` URL;
   `MEILI_ADDR` = the Meilisearch service's `https://…run.app` URL; `MEILI_MASTER_KEY` and
   `NEXTAUTH_SECRET` as `secretKeyRef`s (no value in the description — that is correct, not
   missing); and an NFS volume mounted at `/data`. *Code-derived; not part of the test
   record.*

3. Check the search service:

   ```bash
   gcloud run services describe "$SERVICE-meilisearch" --project="$PROJECT" --region="$REGION" \
     --format="value(metadata.annotations['run.googleapis.com/ingress'],status.url)"   # internal  https://…
   ```

   From your laptop its URL answers with the internal-ingress `404 Page not found`, which is
   correct. Whether Karakeep itself can reach it depends on the egress setting (Lab 5).

4. Open `$SERVICE_URL` in a browser and **sign in** with the address `admin@example.com` (the input
   `admin_email`) and the generated password, then change it:

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~karakeep.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Strangers cannot create an account. The administrator adds people in the admin page. Save one
   bookmark and wait a minute for Karakeep to fetch it.

5. Confirm the state is on the share, not in the container: the files are written under `/data`
   on NFS, so they survive the instance. Cloud Run has no shell into the container; Lab 11 reads
   the share from a job and proves the data survives a new revision. *Persistence on Cloud Run
   was not part of the test record; on the GKE variant `db.db` and `queue.db` on the NFS share
   survived a pod replacement at identical sizes.*

What the baseline provisioned, in one view:

```bash
gcloud run services list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # karakeep… and …-meilisearch
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"       # …-files-export
gcloud secrets list --project="$PROJECT" --filter="name~${PREFIX}-karakeep" --format="value(name.basename())"                          # the two secrets
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"                                      # gcs-…-backups
```

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Karakeep as its own least-privilege service account inside a shared project.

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
resource_labels              = { environment = "lab", team = "bookmarks" } # lowercase keys/values
dedicated_service_account_id = "karakeep-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: karakeep-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~karakeep-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Karakeep still starts under the new identity and can read its two secrets
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"   # 200
gcloud secrets get-iam-policy "secret-$PREFIX-karakeep-nextauth-secret" --project="$PROJECT" \
  --format="value(bindings.members)" | tr ';' '\n' | grep karakeep-lab-sa
```

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- Read the backups bucket's IAM policy to see the per-bucket grant:
  `gcloud storage buckets get-iam-policy "gs://gcs-$SERVICE-backups"`.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves Karakeep back to the shared account. The new
  identity must be able to read `NEXTAUTH_SECRET` and `MEILI_MASTER_KEY`; if it cannot, the
  revision fails to start and traffic stays on the previous one. The NFS share is mounted by
  the platform, not by the identity, so it is not affected.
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

*Dedicated service account verified on `Odoo_CloudRun`; the fence was not exercised there either (it needs organisation roles); not re-run on Karakeep.*

---

### Lab 3 — Application Identity (Group 3)

> **Objective:** change how the application is named, and set it to an exact Karakeep release of your choice.

**You will:** set a display name and description · pin `application_version` and trace the new image and revision · confirm which name must never change.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"karakeep"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and Secret Manager secrets. (e.g., 'karakeep', 'status') |
| `application_display_name` | `"Karakeep"` | Yes | Human-readable name for the application. Shown in the platform UI and Cloud Run console. (e.g., 'Karakeep') |
| `application_description` | `"Karakeep bookmark manager on Cloud Run"` | Yes | Brief description of the application's purpose. (e.g., 'Karakeep on Cloud Run') |
| `application_version` | `"latest"` | Yes | Karakeep release to run, as an exact tag of its image. 'latest' means the tested release '0.36.0', so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. A moving tag such as 'release' follows every new release without a test and is not recommended. |

#### Step 1 — Configure

```hcl
application_display_name = "Karakeep (lab)"                # free text
application_description  = "Karakeep bookmarks - lab"      # becomes the Cloud Run service description
application_version      = "<an exact Karakeep release tag, e.g. 0.36.0>"
```

**What the Karakeep fields in this group do:**

- `application_display_name` is the name shown in the platform and on the monitoring dashboard.
- `application_description` is passed to the Karakeep application configuration, and the
  foundation uses that value as the Cloud Run service description.
- `application_version` is the tag of `ghcr.io/karakeep-app/karakeep` to deploy. The value
  `latest` is translated to the tested release `0.36.0`; any other value is used verbatim
  (Karakeep's tags have **no** `v` prefix). There is no build: the image is mirrored into the
  project's registry under that tag. The Meilisearch image is pinned separately in the module
  (`v1.41.0`) and does not follow this field.
- `application_name` (`karakeep`) is the base of every resource name — see *Watch out for*.

#### Step 2 — Apply

**Update** with advanced mode. A version change mirrors the new image and creates a new revision;
the description updates the service in place. Karakeep's data is on the NFS share, not in the
container, so a new revision keeps it — and Karakeep migrates its SQLite schema on start.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(description,spec.template.spec.containers[0].image)"
# Karakeep bookmarks - lab   …/karakeep:<your tag> (or its digest)
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
```

Then sign in again: your account and bookmarks are still there. *Version change and new revision
verified on `App_CloudRun`; group 3 was also
applied on Karakeep in the 2026-08-15 test record and passed; not re-run for this guide.*

#### Explore further

- Karakeep's admin settings show the running server version; compare it with the tag you set.

#### Watch out for

- **`latest` means the tested release `0.36.0`.** A later re-mirror (any update that re-resolves
  the image) does not bring a newer Karakeep. To move to a newer release, copy the data first
  (Lab 7) and set the exact tag of that release.
- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the form does not warn. Both are embedded in every resource name; a change creates a brand-new service, secrets and NFS directory and orphans or destroys the old ones — your bookmarks stay behind in the old directory.
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check rejects names that are too long.
- A tag that does not exist fails the image mirror; the service keeps its previous revision.
- Going back to an older `application_version` after an upgrade is untested: the SQLite schema
  may already have been migrated forward. Copy the data first (Lab 7).

#### Revert

```hcl
application_display_name = "Karakeep"
application_description  = "Karakeep bookmark manager on Cloud Run"
application_version      = "latest"
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Karakeep's container, understand why its background work needs a warm
> instance, and why one instance is the ceiling.

**You will:** raise CPU/memory and keep an instance warm · label and annotate the service · read
the image-source switch · see why scaling out is unsafe.
**Time:** 25–35 min · **Cost:** small (only while an instance is kept warm) · **Prerequisites /
external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only without deploying the Karakeep container. |
| `container_image_source` | `"custom"` | **No** | `custom` adds the start script that creates the first account of a new site. `prebuilt` runs the official image without it: anybody can then register. |
| `container_image` | `""` | Yes | Full URI of the container image to deploy. Leave empty to use the module default (ghcr.io/karakeep-app/karakeep). Override to use a custom-built image or a mirrored copy. (e.g., 'us-docker.pkg.dev/my-project/my-repo/karakeep:latest') |
| `container_build_config` | see `variables.tf` | Yes | Build configuration for Cloud Build when container_image_source is 'custom'. Example: &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = "" }. |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid GitHub Container Registry rate limits in production. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. (e.g., '1000m', '2000m') |
| `memory_limit` | `"512Mi"` | Yes | Memory limit allocated to each container instance. (e.g., '512Mi', '1Gi', '2Gi') |
| `min_instance_count` | `1` | Yes | Minimum number of Cloud Run container instances. The default 1 keeps one container on, so the site answers at once and the background work (fetching links, tagging) goes on. Set to 0 to enable scale-to-zero: cheaper, but the first visit after a pause waits for the start. Valid range: 0–1000. |
| `max_instance_count` | `1` | Yes | Maximum number of Cloud Run container instances allowed to run concurrently. Valid range: 1–1000. At most one container runs, also with a higher value. |
| `container_port` | `3000` | Yes | TCP port that the application listens on inside the container. Karakeep defaults to 3000. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for standard HTTP/1.1 or 'h2c' for HTTP/2 cleartext. |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for faster startup and improved networking. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds that Cloud Run allows for a single request. Valid range: 0–3600. (e.g., 300) |
| `cpu_always_allocated` | `true` | Yes | When true (default) the Cloud Run container is allocated CPU at all times, not only during request processing. Set to false for low-traffic workloads where CPU throttling between requests is acceptable. |
| `enable_cloudsql_volume` | `false` | Yes | Mounts the Cloud SQL instance on the Cloud Run service as a volume exposing a Unix domain socket. Karakeep uses embedded SQLite and needs no Cloud SQL; leave disabled. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. (e.g., '/cloudsql') |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. |

**Why the defaults are what they are, and where they disagree.** `max_instance_count = 1` is
pinned on purpose (`Karakeep_CloudRun/variables.tf:312`): Karakeep's SQLite files sit on the NFS
share, and two instances writing one SQLite file over NFS can corrupt it.
`cpu_always_allocated = true` (`variables.tf:373`) keeps CPU allocated between requests, because
Karakeep does more than answer requests: it fetches the pages you bookmark, downloads assets and
polls RSS feeds from **background workers inside the same container**, driven by the queue in
`queue.db`. For the same reason `min_instance_count` defaults to 1 (`variables.tf:301`): one
instance is always on and is billed continuously. With `min_instance_count = 0` Cloud Run removes
the instance about 15 minutes after the last request — and an instance that does not exist runs no
workers, however its CPU is billed. A bookmark saved just before you close the tab may then not be
fetched until your next visit, feeds are not polled while nobody is using Karakeep, and the first
visit after a pause waits for the start (see the known limit in the App_CloudRun guide).
*This follows from the platform's scaling behaviour; it was not measured on Karakeep.* A site that
was installed with the earlier default 0 and never set the value gets one instance at its next update.

**The image fields in this group.**

- `container_image_source = "custom"` — a small Dockerfile adds the start script to the official image. With `prebuilt` the script is missing and anybody can register.
  project's registry (`enable_image_mirroring`). `"custom"` would build from a Dockerfile — the
  module ships none, so the plan fails unless you supply one through `container_build_config`.
- `container_image` overrides the image; leave it empty to use `ghcr.io/karakeep-app/karakeep`.
- `container_build_config` is read only by a custom build.
- `deploy_application = false` provisions everything except the Cloud Run services.

#### Step 1 — Configure

```hcl
cpu_limit           = "1000m"
memory_limit        = "1Gi"                     # headroom for fetching large pages
min_instance_count  = 1                         # background work keeps running; bills one instance continuously
timeout_seconds     = 600
service_labels      = { tier = "bookmarks" }
service_annotations = { "lab/owner" = "<your-name>" }
```

#### Step 2 — Apply

**Update**. A new revision is created (resources, scaling, labels and annotations are part of the
template). The NFS data is untouched; the old revision stops after the new one is ready. About
3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier|lab/owner|execution-environment"
```

Expected: `memory: 1Gi`, `minScale: '1'`, `maxScale: '1'`, `cpu-throttling: 'false'` (CPU always
allocated), `execution-environment: gen2`, `timeoutSeconds: 600`, plus your label and annotation.
*Verified on `App_CloudRun`; not re-run on
Karakeep.*

#### Explore further

- Watch the instance count with Monitoring → Metrics Explorer,
  `run.googleapis.com/container/instance_count` for the service: with `min_instance_count = 0` it
  drops to 0 about 15 minutes after your last visit; with 1 it stays at 1.
- Try `min_instance_count = 2` with `max_instance_count = 1` to see the plan-time validation.

#### Watch out for

- **Do not raise `max_instance_count` or use `traffic_split`** — both put two Karakeep processes
  on the same SQLite files. Even at 1, Cloud Run starts a new revision **before** the old one
  stops, so during every rollout two instances briefly share the files. Karakeep uses SQLite's
  default rollback journal (not WAL), which relies on file locking over NFS; keep updates
  infrequent and do them when nobody is saving bookmarks. *Not measured on this module.*
- `container_port` must stay `3000`; Karakeep listens there and both probes follow it.
- `execution_environment = "gen1"` does not support NFS volumes; keep `gen2`.
- `enable_cloudsql_volume = true` is refused at plan time (it needs a database), and
  `cloudsql_volume_mount_path` and `container_protocol` have nothing to act on here.
- `cpu_always_allocated` is inherited by the Meilisearch sibling (and any service you add in
  Lab 13), which has no billing mode of its own.

#### Revert

```hcl
cpu_limit            = "1000m"
memory_limit         = "512Mi"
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

> **Objective:** let Karakeep reach its search service, control which networks can reach the
> `run.app` URL, and require a Google sign-in before anyone reaches Karakeep.

**You will:** switch egress to `ALL_TRAFFIC` so search works · restrict ingress and observe the
distinct 404 · read (or apply) IAP and see the plan-time guardrails.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the
Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Controls which traffic sources are permitted to reach the Cloud Run service. (e.g., 'all', 'internal', 'internal-and-cloud-load-balancing') |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Controls which outbound traffic is routed through the VPC network. |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access Karakeep. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access through IAP. Only applies when enable_iap is true. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. Only applies when enable_iap is true. (e.g., ['group:engineering@example.com']) |

#### Step 1 — Configure

**First, make search reachable.** `MEILI_ADDR` is the Meilisearch service's public `run.app`
hostname, and that service accepts only internal traffic. With the default
`vpc_egress_setting = "PRIVATE_RANGES_ONLY"`, a call to a `run.app` address does not enter the
VPC, so it arrives as external traffic and is rejected. Route all of Karakeep's outbound traffic
through the VPC instead:

```hcl
vpc_egress_setting = "ALL_TRAFFIC"
```

**Update** (a new revision, about 2 minutes), then add a bookmark and search for a word from its
page: results appear once Karakeep has indexed it. Karakeep's outbound fetches of the pages you
bookmark now leave through Cloud NAT. *The rejection and the fix were measured on `App_CloudRun`
(an earlier test: a sibling call returned 404 under `PRIVATE_RANGES_ONLY` and 200 under `ALL_TRAFFIC`);
not measured on Karakeep, whose 2026-08-15 baseline did not test search.* **Keep this setting for
the rest of the labs** if you want search; do not instead open Meilisearch to the internet.

Then try ingress (no external setup):

```hcl
ingress_settings   = "internal"           # only VPC / Google-internal callers
```

#### Step 2 — Apply

In-place update, about 2 minutes. No storage changes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.metadata.annotations['run.googleapis.com/vpc-access-egress'])"   # all-traffic
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/api/health` answers `200` again. *Verified on `App_CloudRun`; not re-run on Karakeep.*

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  now returns **403**, while a browser signed in as an authorised user reaches Karakeep's own
  sign-in page (IAP is in front of Karakeep's login; it does not replace it).
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave the app
  reachable by nobody.
- Karakeep's browser extension and mobile apps call the same URL with an API key; behind IAP
  they receive a Google sign-in redirect instead. *Not tested.*

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; Karakeep's own response =
  wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- `ALL_TRAFFIC` changes the outbound address of Karakeep's page fetches to the project's Cloud
  NAT address; a site that blocks unknown cloud addresses may refuse them either way.
- IAP adds a Google sign-in in front of Karakeep; Karakeep still asks for its own login behind it.
  It suits a private, team-only Karakeep; it does not suit one used from the mobile apps.

#### Revert

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"   # or keep ALL_TRAFFIC if you want search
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
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision at runtime. Use for non-sensitive Karakeep configuration. |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. (e.g., &#123; APP_SECRET = "karakeep-app-secret" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Specified as a duration in seconds with an 's' suffix. Set to null to disable rotation notifications. (e.g., '2592000s' for 30 days) |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created before proceeding. Valid range: 0–300. (e.g., 30) |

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

**Update**. Creates one new secret for `LAB_PASSWORD`, IAM grants on both secrets, and a new revision (~3 min). The module's own variables (`DATA_DIR`, `NEXTAUTH_URL`, `MEILI_ADDR` and the two secrets) are kept alongside yours.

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

`LAB_PASSWORD`'s value no longer appears anywhere in the service description — only a secret reference does — yet the container still sees `LAB_PASSWORD=not-a-real-secret`. *Verified on `App_CloudRun`; not re-run on Karakeep.*

#### Explore further

- Reference a secret that does not exist (`{ MISSING = "no-such-secret" }`) and read the failure — referenced secrets must exist before deployment.
- Change `secret_rotation_period` to `"604800s"` (7 days) and check the secret the module created for `LAB_PASSWORD`: `gcloud secrets describe "$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())" --limit=1)" --project="$PROJECT" --format="yaml(rotation,topics)"`. Try `"604800"` without the `s` to see the plan-time format check.
- Name a variable `SMTP_PASSWORD_SECRET_NAME`: names like `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` and `*_PUBLIC_KEY` are deliberately left as plain text.
- **The first account is created before the site is public.** On a site without any account, the
  start script creates the administrator (`admin_email`, default `admin@example.com`) with the
  generated password from the Secret Manager secret ending in `-admin-password`. Accounts that exist
  are never changed; if they cannot be read, the web server does not start. Registration is closed
  on a new site; an existing site keeps its setting. The input `registration` decides: `auto`,
  `open` or `closed`. The administrator adds people in the admin page.

#### Watch out for

- A `run.googleapis.com/…` key in `service_annotations` fails the apply — those are system annotations.
- Secret values are read at **instance start**; adding a new secret version does not reach running instances until a new instance starts.
- `secret_rotation_period` only schedules a notification; nothing is rotated. Do not add a new
  version of `NEXTAUTH_SECRET` by hand: every signed-in user would be signed out, and a new
  `MEILI_MASTER_KEY` version would reach Karakeep and Meilisearch only when each restarts.
- Do not set `DATA_DIR`, `NEXTAUTH_URL`, `MEILI_ADDR` or `NEXTAUTH_SECRET` here; the module sets
  them (Labs 11–13).
- **Never set `PORT`.** Cloud Run sets it from `container_port` and rejects a revision that defines it.

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** see what the foundation's scheduled backup archives on a module without a
> database, and how to take a copy of Karakeep's data yourself.

**You will:** find the files backup job and its schedule · see what `backup_retention_days`
does here · learn what an import does here · copy the NFS data directory into the backups bucket with
a job.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression defining when the automated database backup job runs. Leave empty to disable scheduled backups. (e.g., '0 2 * * *' for daily at 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7, 30) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. Configure backup_source, backup_file, and backup_format before enabling. |
| `backup_source` | `"gcs"` | **No** | Source system from which the backup file is retrieved. Use 'gcs' or 'gdrive'. Only used when enable_backup_import is true. |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to import. Only used when enable_backup_import is true. (e.g., 'backup.sql') |
| `backup_format` | `"sql"` | Yes | Format of the backup file to be imported. (e.g., 'sql', 'gz', 'tar', 'auto') |

**What applies here.** With `database_type = "NONE"` the foundation finds no Cloud SQL instance, so
it creates no `db-export` job. Because this site has a folder on the NFS share, it creates the job
`$SERVICE-files-export` instead, and the scheduler `$SERVICE-backup-schedule` starts it at
`backup_schedule` (default `"0 2 * * *"`). The job writes `backups/backup-<time>.tar.gz` to the
backups bucket `gcs-$SERVICE-backups`. The archive holds `nfs_files/` (every file of the data
directory, read while Karakeep runs: as after a power cut) and `sqlite_copies/` (a copy of every
SQLite file that the job has opened and checked). `backup_retention_days` is how long the job keeps
its archives: after a new one is complete it removes those older than that many days, and always
keeps the newest three. `enable_backup_import = true` is no longer refused at plan time; the end of
Step 3 says what it does here. `backup_source` and `backup_format` are only read by an import, and
so is `backup_file`.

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
existed the plan refused it (*"enable_backup_import = true requires database_type to be set to a
valid database engine (not "NONE")."*); now the update creates the job `$SERVICE-files-import`
and runs it. The job restores an archive only into a new site whose folder on the NFS share
holds no files, so on this running site it stops with an error and changes nothing, and the
update fails. To restore, deploy a new site and follow the
[App_CloudRun guide](../modules/App_CloudRun.md).
*Read from the foundation's code (`App_CloudRun/files_backup.tf` and its two scripts); not run on
Karakeep. The "no database" configuration is proven on `App_CloudRun`.*

**Protecting your data.** Everything Karakeep keeps is in its data directory on the NFS share:
`db.db` (accounts, bookmarks, lists, tags), `queue.db` (pending background work) and the stored
assets. The scheduled job archives it every night. For a copy at a moment you choose: Cloud Run
has no shell into the service, so copy it with a one-off job that mounts the
share (`mount_nfs`, Lab 13) and writes to the backups bucket:

```hcl
initialization_jobs = [{
  name = "data-copy", description = "Copy Karakeep's data directory to the backups bucket"
  image = "gcr.io/google.com/cloudsdktool/google-cloud-cli:slim", execute_on_apply = true
  command = ["/bin/sh", "-c"]
  args = ["tar -czf /tmp/karakeep-data.tgz -C /data . && gcloud storage cp /tmp/karakeep-data.tgz gs://gcs-<SERVICE>-backups/manual-$(date +%Y%m%d)/"]
  mount_nfs = true                                     # the share at nfs_mount_path (/data)
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

Run it while nobody is using Karakeep (the instance is usually scaled to zero then), so the
SQLite files are not mid-write. Remove the entry again afterwards. To restore, the reverse job
extracts the archive into `/data` while the service is scaled to zero. *Code only; not tested
here. The job runs as the service's account, which the foundation grants access to the app's own
buckets.*

#### Watch out for

- `backup_retention_days` applies only to the backup job's own archives in `backups/`: a copy you put into the backups bucket yourself is never removed by it. Copy elsewhere for long-term retention.
- The backups bucket is deleted with the deployment (`force_destroy`). Download a copy before you
  tear down.
- The archive contains every user's bookmarks and the password hashes; treat it as sensitive.
- The Meilisearch index is not in the archive and does not need to be: Karakeep can rebuild it
  from `db.db`.

#### Revert

```hcl
backup_retention_days = 7
enable_backup_import  = false
initialization_jobs   = []      # if you added the copy job
```

---

### Lab 8 — CI/CD & GitHub Integration (Group 8)

> **Objective:** switch Binary Authorization on for the service, see what it does and does not do, and understand (or run) the GitHub-driven build and Cloud Deploy promotion pipeline.

**You will:** enable Binary Authorization and read the setting back from the service and its siblings · see a plan-time guard on the Cloud Deploy toggles · *(external)* connect a GitHub repository and build on push · *(external)* promote a release through dev → staging → prod.
**Time:** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Cost:** none (Cloud Deploy stages add services) · **Prerequisites / external setup:** **[External setup required]** for CI/CD only — a GitHub repository you control and either a Personal Access Token (scopes `repo`, `admin:repo_hook`) or a Cloud Build GitHub App installation ID. Binary Authorization needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger that automatically builds and deploys the application when code is pushed to the configured GitHub repository. |
| `github_repository_url` | `""` | Yes | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | GitHub Personal Access Token (PAT) used to authenticate Cloud Build to the GitHub repository. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. Preferred for organisation-level repositories. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced configuration for the Cloud Build trigger. Only used when enable_cicd_trigger is true. |
| `enable_cloud_deploy` | `false` | **No** | Switches the CI/CD pipeline to a managed Google Cloud Deploy pipeline. Requires enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of promotion stages for the Cloud Deploy delivery pipeline. Only used when enable_cloud_deploy is true. Removing a stage from the list deletes the database and the buckets of that stage. |
| `cicd_enable_cloud_deploy` | `false` | Yes | Controls whether the CI/CD Cloud Build trigger creates Google Cloud Deploy releases (true) or updates the Cloud Run service directly (false). |
| `enable_binary_authorization` | `false` | **No** | Signs the container image and lets Cloud Run check images against the project's Binary Authorization policy. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the policy requires attestations. The policy belongs to the whole project and is set in Services_GCP (binauthz_evaluation_mode). |

#### Step 1 — Configure

Binary Authorization (no external setup):

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` is declared on this module (group 0) but **not forwarded** by
`Karakeep_CloudRun/main.tf`, so the foundation's default (`ALWAYS_ALLOW`) applies whatever you
set; Binary Authorization is recorded on the service but nothing is blocked.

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

Expect a trigger whose name contains your tenant and application name, and a new build (and revision) for each push to the branch. *Binary Authorization verified on `App_CloudRun`; the GitHub pipeline is external setup and is not part of that record.*

The CI/CD trigger builds an image from **your** repository's Dockerfile. Karakeep is deployed
from a prebuilt upstream image and this module ships no Dockerfile, so the pipeline only makes
sense if you maintain your own Karakeep image.

Binary Authorization also applies to the Meilisearch service: the foundation sets the policy on
every `additional_services` sibling, not just the main service. Check with
`gcloud run services describe "$SERVICE-meilisearch" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i binary-authorization`.

#### Explore further

- **Guard rails.** Submit `cicd_enable_cloud_deploy = true` alone, then `enable_cloud_deploy = true` without `enable_cicd_trigger`: both fail at plan with an explicit message.
- **Cloud Deploy** *(external)*: with the trigger working, set `enable_cloud_deploy = true` and `cicd_enable_cloud_deploy = true`. Inspect `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` and the stage services `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. Promotion into `prod` waits for approval (`require_approval = true`).

#### Watch out for

- A stricter policy (`REQUIRE_ATTESTATION`) is set in `Services_GCP`, not here. It counts for the whole project and refuses every image that has not been signed by each attestor in the policy, rollbacks included.
- Cloud Deploy is a **second code path**: each stage has its own service and jobs. Whether each stage gets its own Meilisearch sibling and its own NFS directory on Karakeep has not been tested; two stages on one SQLite directory would be two writers. Check the stage services' volumes and `DATA_DIR` before configuring a stage.
- The GitHub token is needed only for the first connection; it is then kept in Secret Manager.

#### Revert

Set `enable_binary_authorization = false` (and `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` if you set them). The service drops its policy reference; the trigger and pipeline are removed. The attestor and the signing key belong to the whole project and are not removed.

---

### Lab 9 — Custom Initialisation & SQL (Group 9)

> **Objective:** see that custom SQL scripts need a database, and that the module refuses them
> rather than silently doing nothing.

**You will:** submit the feature and read the plan-time refusal · learn what the two NFS fields
filed in this group do.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket against the application database after provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | Name of the GCS bucket containing the SQL scripts to execute. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket from which SQL scripts are synchronised and executed. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Executes the custom SQL scripts as the root database user. Only used when enable_custom_sql_scripts is true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Cloud Run volume name used for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover or create one. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. The deployment ID is appended to ensure uniqueness. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

Custom SQL scripts run against the app's Cloud SQL database. Karakeep has none — its data is in
SQLite files on the NFS share.

The three NFS fields in this group belong with Lab 11, and **they are live here**, because
Karakeep runs with `enable_nfs = true`: `nfs_instance_name` targets a specific NFS server VM
instead of auto-discovering the Services_GCP one, `nfs_instance_base_name` names an inline NFS VM
in a standalone deployment, and `nfs_volume_name` is the name of the volume in the revision. All
three are forwarded to the foundation (`Karakeep_CloudRun/main.tf:104-106`). Pointing
`nfs_instance_name` at a different server moves Karakeep onto an empty share — its data stays on
the old one. Leave them at their defaults.

#### Step 1 — Configure

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Step 2 — Apply

**Update**. The plan fails: *"enable_custom_sql_scripts = true requires database_type to be set to
a valid database engine (not "NONE")."* Nothing is changed. `custom_sql_scripts_use_root` is read
only by that job.

#### Step 3 — Verify

The deployment's last operation shows the plan failure and the service still serves its current
revision (`curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"` → `200`). *The guard is in the
foundation's validation; "no database" is proven on `App_CloudRun`.*

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Karakeep behind a global HTTPS load balancer with a web application
> firewall, optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Karakeep on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
on CDN.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor WAF security policy fronted by a Global HTTPS Load Balancer. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted for administrative access. (e.g., ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | List of custom domain names to associate with the Cloud Armor Load Balancer. Only used when enable_cloud_armor is true. (e.g., ['analytics.example.com']) |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer. Only used when enable_cloud_armor is true. |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion from Artifact Registry. Set to 0 to disable age-based deletion. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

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

# Karakeep through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/health"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/health?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/api/health?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**. *Verified on `Odoo_CloudRun`; not re-run on Karakeep.*

#### Explore further

- **Custom domain:** create an `A` record for `bookmarks.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["bookmarks.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Check CDN hits with `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` on repeated requests.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- Point your browser at the load-balancer hostname once Cloud Armor is on; the `run.app` URL is
  closed. `NEXTAUTH_URL` still names the `run.app` URL, so sign-in redirects may land on the
  closed address — see Lab 12 for the override. *Not tested.*
- The OWASP rules inspect request bodies. Saving a bookmark or note whose URL or text looks like
  script or SQL can trip them and return 403; read the load balancer's request log for the rule
  that fired. *Not tested on Karakeep.*
- The module sets no CDN cache policy of its own, so Cloud CDN's defaults decide what is cached.
  Karakeep serves signed-in, per-user pages, so CDN gains little here; check the headers above before relying on it.
- The uptime check (Lab 14) moves to the load-balancer hostname when Cloud Armor is on.
- `image_retention_days`, `max_images_to_retain` and `delete_untagged_images` cannot prune the
  shared Artifact Registry that Services_GCP owns (see the table).
- Do not combine CDN with IAP (Lab 5).
- The Meilisearch service is not behind the load balancer; it stays internal.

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

> **Objective:** prove that Karakeep's state lives on the NFS share and survives a new revision,
> and add a GCS bucket mount without disturbing it.

**You will:** read the NFS mount and `DATA_DIR` from the revision · read the share from a job ·
do a change → new revision → read-back · add a bucket and a GCS Fuse mount.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised in the group test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | List of GCS buckets to provision alongside the Karakeep deployment. Karakeep does not require extra buckets; leave as default. |
| `enable_nfs` | `true` | **No** | Provisions a shared network folder (NFS) and mounts it into the Cloud Run service for persistent state. Required for Karakeep so the embedded SQLite database and uploaded assets under /data survive restarts and scaling. Requires gen2 execution environment. |
| `nfs_mount_path` | `"/data"` | **No** | Filesystem path inside the container where the NFS volume is mounted. For Karakeep this must be /data (the DATA_DIR default) — the writable data directory holding the SQLite database and uploaded assets. |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes inside the container using GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and grants the GCS service account the Cloud KMS encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and enables at-rest encryption of container images with a customer-managed key. |

**How Karakeep uses this group.** `enable_nfs = true` mounts the shared NFS share (the
Services_GCP NFS server, or one the foundation creates) at `nfs_mount_path`, `/data`. The module
also sets `DATA_DIR` to the **same variable** (`karakeep.tf`, `module_env_vars`), so Karakeep
writes its SQLite files and assets onto the share wherever you move the mount. Karakeep adds no
buckets of its own (`storage_buckets` stays empty), so `gcs_volumes` only ever adds mounts here.

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "lab-files", versioning_enabled = true },   # a new bucket
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "lab-files"
  { name = "lab-files", bucket_name = "", mount_path = "/mnt/lab-files", readonly = true },
]
cron_jobs = [{
  name = "data-check", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["ls -la /data && df -h /data"]
  mount_nfs = true
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

The cron job (a Group 13 field) is the read-back tool: Cloud Run has no shell into the service,
but a job that mounts the same share can list it.

#### Step 2 — Apply

Creates `gcs-$SERVICE-lab-files`, the job and its scheduler trigger, and a new revision with the
extra mount. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E -A3 "nfs:|bucketName|mountPath"
# expect the NFS volume at /data and the lab-files bucket at /mnt/lab-files
gcloud scheduler jobs run "$SERVICE-data-check-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-data-check\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)"
```

Expected: the listing shows `db.db`, `queue.db` and an `assets` directory, and `df` shows an NFS
filesystem. *The NFS mount and `mount_nfs` jobs verified on `App_CloudRun`; the 2026-08-15 test record applied
group 11 on Karakeep and passed, but did not list the share.*

**Change → new revision → read-back.** Save a bookmark in Karakeep. Then force a new revision:

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Sign in again: your account and the bookmark are still there, and the next `data-check` run shows
`db.db` with a later modification time. (The next **Update** removes the `LAB_RESTART` variable
again; that is harmless.) *Not run on Cloud Run for this guide; the equivalent pod-replacement
test passed on the GKE variant in an earlier test.*

#### Explore further

- `manage_storage_kms_iam = true` encrypts the module's buckets with a customer-managed key;
  check with `gcloud storage buckets describe "gs://gcs-$SERVICE-lab-files" --format="value(default_kms_key)"`.
  It does not encrypt the NFS share.

#### Watch out for

- **`enable_nfs = false` loses data silently.** `DATA_DIR` is still set to `nfs_mount_path`, but
  nothing is mounted there, so Karakeep writes its database to the instance's in-memory disk and
  starts empty on every new instance. The apply succeeds and the service is healthy. Your old
  data is still on the share; turning NFS back on brings it back.
- **SQLite on NFS needs a single writer.** That is why `max_instance_count` is pinned to 1
  (Lab 4). Keep it there, and avoid rapid back-to-back updates, because each rollout briefly
  overlaps two revisions.
- **Do not use a GCS Fuse mount for `/data`.** Object storage provides no file locking, and SQLite
  depends on it.
- Removing an entry from `storage_buckets` deletes that bucket and its contents (`force_destroy`
  defaults to true).
- Changing `nfs_mount_path` moves the mount **and** `DATA_DIR` together, so Karakeep follows it —
  but the directory on the share is the same, so nothing is lost.

#### Revert

```hcl
storage_buckets = []     # DELETES gs://gcs-<SERVICE>-lab-files and its objects
gcs_volumes     = []
cron_jobs       = []
```

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** understand the module's "no database" configuration, read back the one live
> field, and see the guards that keep the rest consistent.

**You will:** confirm there is no Cloud SQL database or proxy · read `NEXTAUTH_URL` · see the
plan refuse rotation and extensions · learn which fields in this group do nothing on this module.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine to provision. Karakeep uses an embedded SQLite database and requires no Cloud SQL — leave as NONE. |
| `application_database_name` | `"karakeep"` | Yes | Name of the database to create within the Cloud SQL instance. Unused — Karakeep uses embedded SQLite. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"karakeep"` | Yes | Username of the database user created for the application. Unused — Karakeep uses embedded SQLite. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length in characters of the randomly generated database user password. Valid range: 16–64 characters. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. Requires secret_rotation_period to be set. |
| `rotation_propagation_delay_sec` | `90` | Yes | Number of seconds to wait after a database password rotation event before restarting the Cloud Run service. (e.g., 90) |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance to use. Leave empty to auto-discover a Services_GCP-managed instance. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance created when no existing instance is found. The deployment ID is appended to ensure uniqueness. (e.g., 'app-sql') |
| `db_password_env_var_name` | `""` | Yes | Additional environment variable name to expose the database password secret alongside the standard DB_PASSWORD. Leave empty to use DB_PASSWORD only. |
| `db_host_env_var_name` | `""` | Yes | Additional environment variable name to expose the database host alongside the standard DB_HOST. Leave empty to use DB_HOST only. |
| `db_user_env_var_name` | `""` | Yes | Additional environment variable name to expose the database user alongside the standard DB_USER. Leave empty to use DB_USER only. |
| `db_name_env_var_name` | `""` | Yes | Additional environment variable name to expose the database name alongside the standard DB_NAME. Leave empty to use DB_NAME only. |
| `db_port_env_var_name` | `""` | Yes | Additional environment variable name to expose the database port alongside the standard DB_PORT. Leave empty to use DB_PORT only. |
| `service_url_env_var_name` | `"NEXTAUTH_URL"` | Yes | Additional environment variable name to expose the Cloud Run service URL alongside the standard CLOUDRUN_SERVICE_URL. Karakeep reads its own public URL from NEXTAUTH_URL (used for auth redirects; the app still functions without it). |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions after the database is provisioned. Not shown in the form: this setting has no effect; the app brings its own list of database extensions. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database after provisioning. Requires enable_postgres_extensions = true. Not shown in the form: this setting has no effect; the app brings its own list of database extensions. |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins. Not applicable to Karakeep (no external database). Not shown in the form: this setting has no effect; the app brings its own list of database plugins. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. Not applicable to Karakeep (no external database). Not shown in the form: this setting has no effect; the app brings its own list of database plugins. |

**What applies here.** The Karakeep configuration fixes `database_type = "NONE"`, and the
foundation takes the database type from the application configuration, not from the form, so
changing the form's `database_type` provisions nothing. With no database, the foundation creates
no database, user, password secret or database jobs, so in this group:

- `application_database_name` and `application_database_user` are passed to the application
  configuration, which ignores them — they change nothing.
- `database_password_length`, `enable_auto_password_rotation` and
  `rotation_propagation_delay_sec` act on a password that does not exist.
- `sql_instance_name` and `sql_instance_base_name` name a Cloud SQL instance to use or create;
  none is used.
- The `db_*_env_var_name` fields add aliases that would only repeat placeholder `DB_*` values.
- `enable_postgres_extensions` and `enable_mysql_plugins` are refused at plan time here.
- **`service_url_env_var_name` is live, and Karakeep reads it.** Its default, `NEXTAUTH_URL`,
  injects the service's own `https://…run.app` URL under the name Karakeep uses for sign-in
  redirects. Leave it as it is.

#### Step 1 — Configure

Nothing to change for the live field — read it back in Step 3. Then, separately, submit each of
these and read the plan error (nothing is changed):

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
enable_postgres_extensions    = true     # refused: needs a PostgreSQL engine
```

#### Step 2 — Apply

**Update**. Both fail at plan with *"enable_auto_password_rotation = true requires database_type
to be set to a valid database engine (not "NONE")."* and *"enable_postgres_extensions = true
requires database_type to be a PostgreSQL variant …"*.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "NEXTAUTH_URL|CLOUDRUN_SERVICE_URL"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -c -E "cloudsql|DB_PASSWORD"                                                            # 0
```

Expected: `NEXTAUTH_URL` and `CLOUDRUN_SERVICE_URL` both set to the service's `https://…run.app`
URL, and no Cloud SQL volume or password. *`database_type = "NONE"` with
`enable_cloudsql_volume = false` is proven on `App_CloudRun`; group 12 was also applied on Karakeep in
the 2026-08-15 test record and passed.*

#### Watch out for

- **`NEXTAUTH_URL` is always the `run.app` address.** With Cloud Armor on (Lab 10) the `run.app`
  URL is closed and users arrive through the load balancer's hostname, but `NEXTAUTH_URL` does not
  follow. If sign-in redirects then land on the closed address, set
  `service_url_env_var_name = ""` and pass `NEXTAUTH_URL = "https://<lb-host>"` through
  `environment_variables` (Lab 6). *Code-derived; not tested.*
- The plan-time guards read the form's `database_type`. Setting it to an engine would let these
  features past their checks while the foundation still provisions no database; leave it at
  `NONE`.

#### Revert

```hcl
enable_auto_password_rotation = false
enable_postgres_extensions    = false
```

---

### Lab 13 — Cron Jobs, Additional Services & Sidecars (Group 13)

> **Objective:** run your own work beside Karakeep — one-time jobs, a scheduled job and an
> extra sibling service — and see how a sibling's URL reaches the main container, using the
> built-in Meilisearch as the worked example.

**You will:** read how the module adds Meilisearch · add a chained pair of initialization jobs ·
add a nightly job that reads the NFS share · add your own sibling and see its URL injected.
**Time:** 30–40 min · **Cost:** small (one extra service, scale-to-zero) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during deployment to initialise the application. Karakeep creates its embedded SQLite schema automatically on first boot; no initialisation jobs are required. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs triggered by Cloud Scheduler. |
| `additional_services` | `[]` | Yes | List of additional Cloud Run services deployed alongside the main application. |

**Meilisearch is an `additional_services` entry the module adds for you.** `karakeep.tf` builds
it (`getmeili/meilisearch:v1.41.0`, port 7700, internal ingress, scale 0–1, `MEILI_MASTER_KEY`
from the module's secret, `output_env_var_name = "MEILI_ADDR"`) and **prepends** it to whatever
you put in `additional_services` — so your entries are added, never a replacement. It has no
volume and no probes of its own beyond the default.

Karakeep has **no default initialization job** — it creates its SQLite schema on first start — so
`initialization_jobs` is entirely yours. The Karakeep configuration copies each entry through,
filling defaults for anything you leave out (1 vCPU / 512 MiB, 1200 s timeout, one retry,
`execute_on_apply = false`). Jobs can mount the NFS share with `mount_nfs = true`, but should only
read it while the service is running.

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
  name = "data-check", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["ls -la /data"]
  mount_nfs = true                                        # the share, at nfs_mount_path
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
additional_services = [{
  name = "hello", image = "us-docker.pkg.dev/cloudrun/container/hello", port = 8080
  output_env_var_name = "LAB_HELLO_URL"                   # injected into Karakeep's container
}]
```

`execute_on_apply = true` is set explicitly because the Karakeep configuration defaults it to
`false` for your jobs.

#### Step 2 — Apply

Creates `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-data-check` with its scheduler
trigger, and `$SERVICE-hello`, then runs the two init jobs in order. Meilisearch is untouched. The
main service gets a new revision carrying `LAB_HELLO_URL`. About 5–8 minutes.

#### Step 3 — Verify

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs run "$SERVICE-data-check-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-data-check\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                     # db.db, queue.db, assets
gcloud run services list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE" \
  --format="table(metadata.name,status.url)"                   # karakeep…, …-meilisearch, …-hello
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "MEILI_ADDR|LAB_HELLO_URL"
```

Expected: both init jobs succeeded, `lab-second` after `lab-first`; the manual cron run lists
Karakeep's files; three services; and both `MEILI_ADDR` and `LAB_HELLO_URL` holding their
sibling's URL. *Job ordering and the scheduler verified on `Odoo_CloudRun`; caller-supplied `additional_services`
verified on `App_CloudRun`; a module-supplied
sibling exercised on N8N_AI; not re-run on Karakeep.*

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- Both siblings default to internal ingress, so `curl` from your laptop gets the internal
  ingress 404. Whether Karakeep can reach them depends on its egress (Lab 5).

#### Watch out for

- **The Meilisearch index is lost whenever its instance goes away.** It has no volume and
  `min_instance_count = 0`, so after an idle period it scales to zero and the next search starts
  from an empty index. Bookmarks are unaffected; Karakeep's admin settings can re-index them.
  *Code-derived; not measured.*
- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.
- Do not write to `/data` from a job while the service is running — the SQLite files have a
  single writer by design.
- An `additional_services` entry inherits `cpu_always_allocated` from the main service and is
  probed over HTTP on `/` by default; choose an image that answers there.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []     # Meilisearch stays: the module adds it regardless
```

Your jobs, the trigger and `$SERVICE-hello` are deleted; the main service gets a revision
without `LAB_HELLO_URL`.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** read Karakeep's probes, find which probe variables are live, then add an uptime
> check and your own alert.

**You will:** read the live probes · keep an instance warm and add an uptime check on
`/api/health` · add a request-volume alert · see which probe fields are inert.
**Time:** 20 min · **Cost:** small (a warm instance and the uptime check) · **Prerequisites:**
`support_users` (Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. Karakeep serves / on port 3000 for health checks. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check. Example: &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe passed to Karakeep_Common. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe passed to Karakeep_Common. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |

**On Cloud Run the live probes come from `startup_probe` and `liveness_probe`**, which
`karakeep.tf` hands to the Karakeep configuration and the foundation then uses:

- `startup_probe` — **HTTP** `GET /`, 30 s initial delay, 10 s timeout, every 10 s, up to 30 failures.
- `liveness_probe` — **HTTP** `GET /`, 30 s initial delay, 10 s timeout, every 30 s, 3 failures.

`/` answers with a `307` redirect to the sign-in page, which Cloud Run's probes accept — the
2026-08-15 baseline came up healthy on exactly this. `startup_probe_config` and
`health_check_config` are declared and forwarded, but the foundation uses the application
configuration's probes instead, so **changing them has no effect on the revision; edit
`startup_probe` and `liveness_probe`**. (The GKE variant is wired the other way round:
there, `health_check_config` is the live one.)

#### Step 1 — Configure

```hcl
liveness_probe = {                                   # the live liveness probe
  enabled = true, type = "HTTP", path = "/api/health",
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3
}
min_instance_count  = 1
uptime_check_config = { enabled = true, path = "/api/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "karakeep-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

**Why `/api/health`, not `/`.** The uptime check the module creates sets no accepted status
codes, so it counts only a 2xx as up, and `/` answers with a redirect. `/api/health` is public and
returns `200` (measured on the GKE variant), so it suits both the probe and the check.

**Keep `min_instance_count = 1` (Lab 4).** It is Karakeep's default; the foundation
creates no uptime check on a scale-to-zero service. With 1, an instance is billed continuously.

#### Step 2 — Apply

**Update**. A new revision (the liveness probe is part of the template), the uptime check, its
failure alert (when `support_users` is set) and your alert policy. About 3 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A8 -E "startupProbe|livenessProbe"        # startup on /, liveness on /api/health
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,httpCheck.path,period)"                                  # /api/health 60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~karakeep-request-volume" \
  --format="table(displayName,enabled)"
```

*Verified on `App_CloudRun`; not re-run on Karakeep.*

#### Explore further

- Change `health_check_config.path` to `/nope` and apply: the revision's liveness probe still
  uses the `liveness_probe` path. That is the inert field, demonstrated.

#### Watch out for

- An uptime check on `/` reports the service down forever, because it receives a redirect.
- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself, so
  an external check would fail forever while the service is healthy.
- Returning `min_instance_count` to 0 removes the uptime check on the next apply — a check
  against a scale-to-zero service either reports it down while it sleeps or keeps it warm.
- The probes and the check cover Karakeep only. Meilisearch has no probe of its own beyond the
  default, and its health does not show on Karakeep's panels.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
liveness_probe = {
  enabled = true, type = "HTTP", path = "/",
  initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3
}
min_instance_count  = 1
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 15 — Access & Networking (Group 15)

> **Objective:** pin the VPC network the service attaches to, instead of relying on discovery.

**You will:** find the network the revision uses today · pin it by name · see what an unknown
name does.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_name` | `""` | Yes | VPC to attach to; empty = discover the `Services_GCP` network. |

`network_name` is the only field in this group. Left empty, the foundation discovers the single
Services_GCP-managed network in the project and attaches the revision to it for outbound traffic
(Direct VPC egress). Pin it when the project holds more than one such network; ingress and egress
modes are in Lab 5.

#### Step 1 — Configure

Find the network the service uses today:

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A3 network-interfaces
```

```hcl
network_name = "<the network shown above>"
```

#### Step 2 — Apply

**Update**. Pinning the same network the service already uses changes nothing on the revision.
About 1–2 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A3 network-interfaces           # the same network, now by name
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/health"     # 200
```

*Verified on `App_CloudRun`; not re-run on
Karakeep.*

#### Explore further

- Submit a network name that does not exist and read the plan error; nothing changes.

#### Watch out for

- Pinning a network that is not Services_GCP's turns off discovery of the shared NFS server and
  other shared resources. **Karakeep depends on that NFS server for all of its data**: on another
  network it would get a different (or new) NFS server and start empty.

#### Revert

```hcl
network_name = ""
```

---

### Lab 16 — Redis Cache (Group 16)

> **Objective:** see exactly what the module tells the application about Redis — on an app that
> does not use it.

**You will:** enable Redis and read the injected variables · see the plan-time guard when there
is no Redis host · turn it back off.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM
co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Enables Redis configuration for the application by injecting REDIS_HOST and REDIS_PORT environment variables into the Cloud Run service. Karakeep does not require Redis; leave as false. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server injected as the REDIS_HOST environment variable. Only used when enable_redis is true. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | Injected as `REDIS_PORT`. |

Karakeep does not use Redis, and its form text says to leave `enable_redis = false`. The
three fields are forwarded to the foundation, so enabling them does inject the variables; the
container simply ignores them. `redis_auth` is not on this form: the wrapper does not forward it,
so no password is ever injected.

#### Step 1 — Configure

```hcl
enable_redis = true
redis_host   = ""          # empty: the foundation falls back to the shared NFS VM's IP
redis_port   = "6379"
```

#### Step 2 — Apply

**Update**. `enable_redis` is not update-safe: expect a new revision with the extra variables
(about 2 minutes).

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "REDIS|NFS_SERVER_IP"
```

Expected: `REDIS_HOST` equal to `NFS_SERVER_IP` (the NFS VM's IP — Karakeep already mounts that
server, so the fallback always finds it), `REDIS_PORT = 6379` and `REDIS_URL = redis://<ip>:6379`.
Karakeep's behaviour is unchanged. *Verified on `App_CloudRun`; not re-run on Karakeep.*

#### Explore further

- Karakeep keeps its job queue in SQLite (`queue.db`), not Redis, so there is nothing to switch
  over.
- In a project with no discoverable NFS server and `enable_nfs = false`, `enable_redis = true` with an empty `redis_host`
  fails at plan: *"enable_redis = true with an empty redis_host requires either an explicit
  redis_host, enable_nfs = true, or a discoverable NFS server …"*.

#### Watch out for

- `redis_host` and `redis_port` describe a server; they do not create or reconfigure one.

#### Revert

```hcl
enable_redis = false
redis_host   = ""
redis_port   = "6379"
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
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. Auto-discovered when empty. (e.g., ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked — recommended for initial rollout. |
| `organization_id` | `""` | Yes | GCP Organization ID for the VPC-SC Access Context Manager policy. Auto-discovered from the project when empty. |
| `enable_audit_logging` | `false` | **No** | Enables detailed Cloud Audit Logs for all supported GCP services in the project. |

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

Compare with the deployment's outputs on the RAD deployment page: `vpc_sc_enabled`, `vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. When VPC-SC was skipped, `vpc_sc_enabled = false` and `vpc_sc_perimeter_name` is empty **even though you set `enable_vpc_sc = true`** — the module reports what happened, not what was requested. Trust the output and the perimeter list, not the input.

If a dry-run perimeter exists, read its would-be denials:

```bash
gcloud logging read 'protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"' \
  --project="$PROJECT" --limit=20 --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

#### Explore further

- Karakeep's two secrets are read at every instance start. With audit logging on, find the `AccessSecretVersion` entries for `secret-$PREFIX-karakeep-nextauth-secret` in Logs Explorer after a cold start — data-access entries only exist with audit logging on.

#### Watch out for

- `vpc_sc_dry_run = false` on first enable can block Cloud Build, deployments and the running app at once if any identity or IP is missing from the access levels.
- With an empty `admin_ip_ranges`, VPC-SC is skipped to avoid locking administrators out.

*Verified on `App_CloudRun`, audit logging and the VPC-SC skip path; not re-run on Karakeep.*

#### Revert

```hcl
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

### Lab 99 — Module settings (Group 99)

> **Objective:** grant the runtime service account an extra project-level IAM role, and see that
> the grant applies to the whole account.

**You will:** add a role · read it back on the account · remove it.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `additional_cloudrun_sa_roles` | `[]` | **No** | Extra IAM roles to grant the Cloud Run service account in addition to the standard set. |

**`additional_cloudrun_sa_roles`** adds project-level IAM roles to the service account the
revision runs as (the tenant-shared one, or the dedicated one from Lab 2). Karakeep calls no
Google API, so it needs none; the field exists for apps that do. It is forwarded to the
foundation (`Karakeep_CloudRun/main.tf:150`).

#### Step 1 — Configure

```hcl
additional_cloudrun_sa_roles = ["roles/monitoring.viewer"]
```

#### Step 2 — Apply

**Update** (the form warns: not update-safe). One IAM binding is added; the service is not
changed. About 1–2 minutes.

#### Step 3 — Verify

```bash
SA=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)")
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~$SA" --format="value(bindings.role)" | grep monitoring.viewer
```

*Code only; not exercised in a recorded test.*

#### Watch out for

- The role is granted to the whole account. With the tenant-shared account every app in the
  tenant gains it — prefer the dedicated account (Lab 2) first.

#### Revert

```hcl
additional_cloudrun_sa_roles = []
```

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the services and their revisions** (each deploy creates an immutable revision;
   traffic shifts to the newest healthy one):

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run services describe "$SERVICE-meilisearch" --project="$PROJECT" --region="$REGION" \
     --format="value(status.conditions[0].status,metadata.annotations['run.googleapis.com/ingress'])"
   ```

2. **Scale** by changing the min/max instance inputs and clicking **Update** on the deployment
   details page — the module owns the service spec, so scaling is a configuration change, not a
   manual `gcloud` edit (a manual edit would be reverted on the next apply). Keep
   `max_instance_count = 1` (Lab 4); `min_instance_count = 1` keeps background fetching and feed
   polling running at the cost of an always-running instance.

3. **Update the application version** by changing `application_version` via **Update** on the
   deployment details page; the new image is mirrored and a new revision rolls out. Prefer an
   exact release tag (Lab 3), and copy the data first (Lab 7).

4. **Manage secrets, storage, and jobs:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~${PREFIX}-karakeep" --format="value(name.basename())"   # nextauth-secret, meili-master-key
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"                   # …-files-export and your jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Copy the data directory before risky changes** (a version change, a storage change, a
   teardown) — Lab 7 shows a job that does it. There are no database jobs to re-run.

6. **Mind regional quotas.** An always-on service holds Cloud Run CPU quota 24/7. Scale down with `min_instance_count = 0` through **Update**; never use `gcloud run services update --scaling=0`, which pins the service to zero instances permanently while still reporting `Ready`.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — Karakeep and Meilisearch log as separate services:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   gcloud run services logs read "$SERVICE-meilisearch" --project="$PROJECT" --region="$REGION" --limit=20
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-data-check\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Logs Explorer filters:
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` and
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.
   Karakeep logs its background workers (crawling, feeds, search indexing) in the same stream as
   web requests; search-indexing errors are the place to look when search returns nothing.

2. **Monitoring** — open the Cloud Run dashboard for the service and review request
   count, request latency (P50/P95/P99), instance count (scaling behaviour), and CPU
   / memory utilisation. The module creates CPU and memory alert policies when monitoring is configured (`support_users`, `alert_policies` or an uptime check). An **uptime check** exists only if you enabled it **and** the service keeps at least one instance warm (Lab 14); confirm it is green under Monitoring → Uptime checks, and review Alerting → Policies. Check the `…-meilisearch` service's panels as well: its health does not show on Karakeep's.

3. **Audit trail** — with `enable_audit_logging = true` (Lab 22), data-access entries for secrets and KMS appear under **Logging → Logs Explorer** with `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit.

- **Revision unhealthy / service won't serve:** inspect the latest revision and its logs for
  startup errors, and confirm env vars and secrets resolved. A wrong `container_port` (it must be
  3000) or a startup probe on a path the app does not serve keeps the revision from ever becoming
  ready, while traffic stays on the previous revision.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **A revision fails to start because the NFS volume could not be mounted:** the NFS server is
  not running yet, or is stopped. Check it under **Compute Engine → VM instances** and retry the
  **Update** once it is `RUNNING`.
- **Your account and bookmarks vanished after an update, and only the first administrator with the
  generated password can sign in:** check that the
  revision still mounts NFS at the path `DATA_DIR` names (Task 2, step 2). The usual cause is
  `enable_nfs = false` (Lab 11); the data is still on the share.
- **Search returns nothing:** check, in order — (1) egress: with
  `vpc_egress_setting = "PRIVATE_RANGES_ONLY"` Karakeep cannot reach the internal-only
  Meilisearch service (Lab 5); (2) the index: Meilisearch scaled to zero or restarted and its
  index is empty (Lab 13) — re-index from Karakeep's admin settings; (3) Karakeep's logs for
  search-indexing errors. *Code-derived; not observed on this module.*
- **SQLite errors (`database is locked`, `malformed`) in the logs:** confirm
  `max_instance_count = 1` and no `traffic_split`; avoid back-to-back updates (Lab 4).
- **404 with no container logs:** read the page title (Lab 5) — the app's response, Google's 404 (missing `run.invoker` or a front-end-owned path like `/healthz`), or the ingress 404 (`404 Page not found`). Check `gcloud run services get-iam-policy "$SERVICE" …` for `allUsers` before suspecting the app.
- **Bookmarks stay "pending" and feeds are not refreshed:** the instance was scaled to zero, so
  the background workers were not running (Lab 4). The queue is kept in `queue.db` and resumes
  when an instance starts; keep the default `min_instance_count = 1` if this matters.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
- **Uptime check failing on a healthy service:** it is probing `/healthz` (answered by the front end) or `/` (a redirect); use `/api/health` (Lab 14). No uptime check at all: `min_instance_count` was lowered to 0 (Lab 4).
- **WAF probes still return 200:** Cloud Armor rules take 5–10 minutes to take effect after the apply (Lab 10).
- **Plan fails on IAP, the fence, or a feature combination:** read the message — these guards fire before anything is changed (Labs 2, 5, 10).
- **Image mirror failed:** review **Cloud Build → History**. A non-existent `application_version` tag fails here; the service keeps its previous revision.
- **403 / permission errors:** verify the runtime service account's IAM roles and
  that all referenced secrets exist in Secret Manager. With a fence on, an identity outside `fence_administrators` is denied by design.
- **`Quota exceeded` / 503 with no logs on cold start:** regional Cloud Run CPU quota is exhausted by always-on services; scale others down with `min_instance_count = 0` and wait a few minutes.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Karakeep
and Meilisearch services, the two Secret Manager secrets, the backups bucket (`force_destroy`),
Cloud Run Jobs, any sibling service from Lab 13, and Artifact Registry images. Resources owned by
**Services_GCP** (the VPC, the NFS server, the shared registry) are managed separately and are
not removed here. Copy Karakeep's data directory first (Lab 7) if you want to keep your
bookmarks, and download the copy out of the backups bucket before you delete.

Feature labs can leave things behind that the module does not own — remove them yourself:

| Left behind by | What | How to remove |
|---|---|---|
| Lab 6 | Secret `lab-api-key` you created | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 5 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 22 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

### Karakeep-specific notes for Tasks 3–6

- **Your data is a directory on the NFS share.** `db.db`, `queue.db` and the assets under
  `/data` hold everything; the search index is disposable.
- **One instance, always.** Keep `max_instance_count = 1`; scale up, not out.
- **Upgrades.** Change `application_version` (Lab 3); the new image is mirrored, not built.

---

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them. Some are declared only to mirror the foundation: `Karakeep_CloudRun/main.tf` does not pass them on, so changing them has no effect — those rows say so.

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
| `require_services_gcp_module` | `true` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources in the destination project. Needs the Editor role and the few admin roles that RAD's set-up script grants in the target project; Owner is not required. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `max_revisions_to_retain` | `7` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Maximum number of Cloud Run revisions to keep after each deployment. Set to 0 to disable pruning. Not referenced — setting this variable has no effect on deployment in this application module. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Enforcement mode for the Binary Authorization policy. Not referenced — setting this variable has no effect on deployment in this application module. |
| `additional_containers` | `[]` | Yes | **Not forwarded by this wrapper — the foundation default applies.** In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). Use for sidecars the app must reach over a non-HTTP/loopback protocol that Cloud Run service-to-service cannot carry, e.g. a MongoDB the app connects to at 127.0.0.1:27017. The main (ingress) container starts after every sidecar whose startup_tcp_port is set. mount_nfs mounts the shared Filestore volume (requires enable_nfs=true) at nfs_mount_path, e.g. for a database data dir. Example: [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `container_resources` | see `variables.tf` | Yes | **Not forwarded by this wrapper — the foundation default applies.** CPU and memory resource limits for the container. cpu_limit accepts millicores (e.g., '1000m' = 1 vCPU). memory_limit accepts Mi or Gi (e.g., '512Mi', '2Gi'). Requests are optional and default to the limit values. Example: &#123; cpu_limit = "1000m", memory_limit = "512Mi" }. |
| `job_execution_wait_timeout` | `900` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Maximum seconds a deployment waits for an initialization or database setup job execution to finish before it aborts. Bounds the provisioners that run jobs via `gcloud run jobs execute --wait`, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own task timeout times (max_retries + 1), plus a margin. |
| `module_writable_secret_ids` | `{}` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Secret Manager secret IDs where the workload SA needs secretVersionAdder (write) access. Set by app modules whose post-install hooks write values back to SM. Leave empty when deploying standalone. |
| `prereq_subnet_cidr_override` | `""` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Override for the inline VPC primary subnet CIDR. When empty (default), the foundation derives a unique /24 per deployment from the random deployment ID. Set to the previously-applied value (e.g., '10.200.0.0/24') on existing deployments to avoid resource replacement. |
| `redis_auth` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Karakeep as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, pin `application_version` to an exact Karakeep release and trace the new image and revision |
| Lab 4 — Runtime & Scaling | Size CPU/memory, see why Karakeep needs a warm instance for its background work, and why one instance is the ceiling |
| Lab 5 — Ingress, VPC & IAP | Make search reachable with `ALL_TRAFFIC` egress, control who can reach the `run.app` URL, and put Google sign-in in front of Karakeep |
| Lab 6 — Environment Variables & Secrets | Pass Karakeep its own settings (such as its log level), inject a Secret Manager variable, and watch a credential-named variable get moved into Secret Manager |
| Lab 7 — Backup & Maintenance | See what the scheduled backup archives when there is no database, and how to copy Karakeep's NFS data yourself |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back on both services; walk through the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | See why custom SQL scripts are refused on Karakeep, and what the NFS naming fields do |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Karakeep with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | Prove Karakeep's SQLite files live on the NFS share and survive a new revision, and add a GCS bucket mount |
| Lab 12 — Database Backend | Understand Karakeep's "no database" configuration, read back the one live field (`NEXTAUTH_URL`), and the plan-time guards |
| Lab 13 — Cron Jobs, Additional Services & Sidecars | Add chained initialization jobs, a scheduled job that reads the NFS share, and a sibling service next to the built-in Meilisearch |
| Lab 14 — Observability & Health | Read Karakeep's probes, find which probe variables are live, and add an uptime check and a custom alert |
| Lab 15 — Access & Networking | Pin the VPC network by name instead of relying on discovery |
| Lab 16 — Redis Cache | See what the module injects when Redis is enabled — on an app that does not use it |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
| Lab 99 — Module settings | Grant the runtime service account an extra project role, and see that it applies to the whole account |
