---
title: "Qdrant on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Qdrant on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Qdrant on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Qdrant_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 30–45 minutes, most of it waiting for the image
build and the first deploy; each feature lab 5–45 minutes; every lab end to end about 6 hours.

Qdrant is an open-source vector database and similarity-search engine: applications store
embeddings with JSON payloads in named *collections* and query them by vector similarity over a
REST API, which makes it a common back end for retrieval-augmented generation (RAG) and semantic
search. It also serves a small web dashboard at `/dashboard`. The **Qdrant on Cloud Run** module
builds a thin wrapper image with Cloud Build (`FROM qdrant/qdrant:<application_version>`, default
`latest`, which means the pinned release `v1.21.0`; no other changes) and runs it as a Cloud Run service listening on port **6333**, with
exactly one instance kept warm (`min_instance_count = 1`, `max_instance_count = 1`). gRPC (6334)
is deliberately not enabled, because Cloud Run exposes only one port. Qdrant keeps every
collection under **`/qdrant/storage`**, which the module mounts from a Cloud Storage bucket,
`gcs-<service>-storage`, with GCS Fuse. There is **no Cloud SQL database**
(`database_type = "NONE"`), no proxy, no init job, no Redis and, by default, no secret. The
Qdrant-specific pieces (the wrapper Dockerfile, the port, `QDRANT__STORAGE__STORAGE_PATH` and
`QDRANT__SERVICE__HTTP_PORT`, the `/readyz` and `/livez` probes, the `storage` bucket mount and the
optional API key) come from the shared Qdrant application configuration (`Qdrant_Common`);
everything else — networking, jobs, security and monitoring — comes from the App_CloudRun
foundation.

**Qdrant itself objects to that storage.** On every start Qdrant checks the filesystem under its
storage path and logs, at ERROR, *"Filesystem check failed for storage path /qdrant/storage.
Details: FUSE filesystems may cause data corruption due to caching issues"* — and then starts
anyway. It names NFS the same way (*"NFS may cause data corruption due to inconsistent file
locking"*). Cloud Run has no block device, so **on Cloud Run there is no vendor-approved
persistent storage for Qdrant**: the module deliberately keeps GCS FUSE as the default, data did
survive a restart in an earlier test, and the durable answer for data you cannot rebuild is
the GKE variant (`Qdrant_GKE`), which uses a block disk. Treat collections on this variant as
rebuildable from their source documents, and keep snapshots (Lab 7).

**The service is internal by default** (`ingress_settings = "internal"`): only callers inside the
project's VPC can reach it, and a request from your workstation gets Google's 404. Qdrant has no
authentication unless `enable_api_key = true`, so this guide checks health by reading the
revision's readiness (its startup probe calls `/readyz`) and, where a lab needs to call the API,
from a small VM inside the VPC (Task 2, optional).

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not Qdrant's
search features. It is many labs in one: everyone deploys and verifies a baseline, then you pick
the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it. Everyone does
  this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Two groups (custom SQL, database) have
  nothing to act on because there is no database; their labs explain why. The backup group
  copies Qdrant's bucket instead of a database.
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
| Task 1 | 1 | Deploy Qdrant with defaults, confirm its revision is Ready, and find every resource it created | 30–45 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Qdrant as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Set the display name and description, turn on Qdrant's API key, and change `application_version` to trace the new image and revision | 20–30 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, and see why Qdrant stays at one instance and one revision | 25–35 min | Yes (always-on instance) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | See why Qdrant is internal-only, watch the module refuse public ingress without an API key, and choose the egress mode | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | See what the scheduled backup copies when there is no database, see what the retention setting does, and protect collections with Qdrant snapshots | 15 min | Low | A bucket of your own |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | See the plan refuse custom SQL scripts on a module with no database, and what the NFS server fields in this group select | 5 min | No | None |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Qdrant with a global HTTPS load balancer and a WAF — with the API key on, which the module requires | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Add buckets and a GCS Fuse mount beside `/qdrant/storage`, prove collections survive a restart, and see what `enable_nfs` changes | 25–35 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Understand Qdrant's "no database" configuration and see the plan refuse rotation and the Cloud SQL proxy | 10 min | No | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own chained initialization jobs and a scheduled job that reports the size of Qdrant's storage bucket | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Tune Qdrant's `/readyz` and `/livez` probes, see why the uptime check needs a public endpoint, and add a custom alert policy | 20 min | Small | None |
| [Lab 23](#lab-23--vpc-service-controls--audit-logging-group-23) | 23 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Qdrant from the RAD platform, confirm it is healthy without exposing it, and locate every
  resource it provisions.
- Explain where Qdrant's data lives (the `storage` bucket at `/qdrant/storage`), why Qdrant warns
  about it, and which settings can silently move it.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, Artifact Registry, and shared service
  accounts this module depends on). You do not need to deploy this yourself
  first — the platform automatically detects whether it already exists in the
  target project and provisions it before this module if not (see Task 1).
- A Google Cloud project with **billing enabled**, and enough regional Cloud Run CPU quota for
  one always-on 1 vCPU instance.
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

Task 1 adds `SERVICE` and `SERVICE_URL`; Task 2 optionally adds `ZONE` and a `vpccurl` helper.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Qdrant (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the wrapper image with Cloud Build (`FROM qdrant/qdrant:v1.21.0` with the
   default `application_version`), creates the storage bucket and starts the service. There is no
   database, no initialization job and no secret. First deploys take roughly **15–30 minutes**,
   most of it the image build.

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~qdrant" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   ```

The baseline with defaults: 1 vCPU / 1 GiB (from `cpu_limit` / `memory_limit`), request-based CPU
(the foundation's `cpu_always_allocated = false`, which this module does not expose), exactly one
instance (`min = max = 1`), gen2, ingress `internal`, egress `PRIVATE_RANGES_ONLY`, no database
(`database_type = "NONE"`), no NFS, Redis forced off, API key off, and two buckets:
`gcs-$SERVICE-storage` (added by the Qdrant configuration and mounted at `/qdrant/storage`) and
`gcs-$SERVICE-backups` (always created by the foundation; the files backup job copies the
storage bucket into it, Lab 7).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The Google Cloud project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm the revision is Ready. Its startup probe is an HTTP `GET /readyz` on port 6333, so a
   Ready revision means Qdrant itself answered:

   ```bash
   ready() {
     gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
       --format="value(status.latestCreatedRevisionName,status.latestReadyRevisionName,status.conditions[0].type,status.conditions[0].status)"
   }
   ready     # expect the same revision name twice, then: Ready  True
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
     | grep -E "ingress:|path: /readyz|path: /livez|containerPort"
   ```

   Expect `run.googleapis.com/ingress: internal`, the startup probe on `/readyz`, liveness on
   `/livez` and `containerPort: 6333`. *This is how the baseline was checked: Ready behind internal
   ingress.*

2. See the internal ingress refuse you — this is correct:

   ```bash
   curl -s "$SERVICE_URL/readyz" | grep -o "<title>[^<]*</title>"
   ```

   The request never reaches Qdrant; Google's front end answers with a 404 page. Do **not** "fix"
   this by setting `ingress_settings = "all"` — that publishes an unauthenticated vector store, and
   the module refuses it at plan time unless the API key is on (Lab 5).

3. Check what the start-up wiring gave Qdrant:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']['spec']; c=s['containers'][0]; \
   print({x['name']: x.get('value', '<secret>') for x in c['env'] if x['name'].startswith('QDRANT')}); \
   print([(m['name'], m['mountPath']) for m in c.get('volumeMounts', [])]); \
   print([(v['name'], v.get('csi', {}).get('volumeAttributes', {}).get('bucketName')) for v in s.get('volumes', [])])"
   ```

   Expected: `QDRANT__STORAGE__STORAGE_PATH = /qdrant/storage`, `QDRANT__SERVICE__HTTP_PORT = 6333`
   (no `QDRANT__SERVICE__API_KEY` — the key is off), and a volume mounted at `/qdrant/storage`
   whose bucket is `gcs-$SERVICE-storage`. The foundation also injects `DB_*` placeholders and
   `CLOUDRUN_SERVICE_URL` into every service; Qdrant does not read them.

4. **Read Qdrant's verdict on its storage** — the one check in this guide you can run without
   reaching the API:

   ```bash
   gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"Filesystem check\"" \
     --project="$PROJECT" --limit=5 --freshness=1d --format="value(timestamp,textPayload)"
   ```

   Expect the FUSE warning once per instance start. It is not a deployment failure; it is Qdrant
   saying that its data is on storage it does not trust. *Observed on Qdrant on 2026-09-10.*

5. See where Qdrant writes. The bucket *is* the `/qdrant/storage` directory:

   ```bash
   gcloud storage ls -r "gs://gcs-$SERVICE-storage/" | head -20
   ```

   After the first start you should see Qdrant's storage layout, and once a collection exists, a
   directory for it under `collections/`.

6. **Optional — call the API from inside the VPC.** Every later step that needs the API uses this
   helper. It needs Private Google Access on the subnet (so a VM with no external address can
   reach `run.app`) and a firewall rule that admits IAP's TCP forwarding range
   (`35.235.240.0/20`, port 22). *Not part of the earlier tests; the commands follow from the
   module's networking and have not been run on Qdrant.*

   ```bash
   gcloud compute networks subnets list --project="$PROJECT" --filter="region:$REGION" \
     --format="table(name,network.basename(),ipCidrRange,privateIpGoogleAccess)"
   export ZONE="$REGION-b"; SUBNET="<subnet-name-from-the-list>"
   gcloud compute instances create qdrant-lab-client --project="$PROJECT" --zone="$ZONE" \
     --subnet="$SUBNET" --no-address --machine-type=e2-micro \
     --image-family=debian-12 --image-project=debian-cloud
   vpccurl() { gcloud compute ssh qdrant-lab-client --project="$PROJECT" --zone="$ZONE" \
     --tunnel-through-iap --command="curl -s $*"; }
   vpccurl "$SERVICE_URL/readyz"
   vpccurl "$SERVICE_URL/"            # Qdrant's title and version as JSON
   ```

   Delete the VM when you are done with the labs (Task 6).

There is nothing to sign in to: Qdrant has no accounts, only the optional API key (Lab 3).
Clients — your application, or Qdrant's Python and JavaScript client libraries — connect to
`$SERVICE_URL` over HTTPS from inside the VPC.

What the baseline provisioned, in one view:

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # $SERVICE-files-export (the backup job, Lab 7)
gcloud secrets list --project="$PROJECT" --filter="name~qdrant-api-key" --format="value(name.basename())"                     # none
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"                               # storage, backups
```

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Qdrant as its own least-privilege service account inside a shared project.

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
support_users                = ["<your-email>"]                       # alerts + project access
resource_labels              = { environment = "lab", team = "search" } # lowercase keys/values
dedicated_service_account_id = "qdrant-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: qdrant-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~qdrant-lab-sa@" --format="value(bindings.role)"

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Qdrant still starts under the new identity: the new revision is Ready, so it could mount /qdrant/storage
ready
```

The new account must be able to read and write the storage bucket; a Ready revision is the
first sign it can, and a new collection appearing under `gs://gcs-$SERVICE-storage/collections/`
(Task 2 VM) proves it.

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account serves every app in the tenant; the dedicated one is limited to this app.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points the service and any jobs; do
  it in a quiet period. Clearing it moves Qdrant back to the shared account.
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

> **Objective:** change how Qdrant is named and described, turn on its API key, and trace a
> version change through to a new image and revision.

**You will:** set a display name and the description · enable `enable_api_key` and read back the
secret it adds · change `application_version` and watch a new build and revision roll out · confirm
which name must never change.
**Time:** 20–30 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** pick
a Qdrant release tag from the `qdrant/qdrant` image's tag list.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"qdrant"` | **No** | Internal identifier for the Qdrant service. Used as base name for Cloud Run service, Artifact Registry repository, and Secret Manager secrets. Must start with a letter, 1-20 lowercase alphanumeric characters or hyphens. (e.g., 'qdrant', 'qdrant-prod') |
| `application_display_name` | `"Qdrant Vector Database"` | Yes | Human-readable name shown in the platform UI and Cloud Run console. (e.g., 'Qdrant Vector Database') |
| `description` | see `variables.tf` | Yes | Brief description of the deployment's purpose. (e.g., 'Qdrant Vector Database for AI applications') |
| `application_version` | `"latest"` | Yes | Qdrant Docker image version tag. Use 'latest' for the most recent release, or pin to a specific version. (e.g., 'latest', 'v1.9.0') |
| `enable_api_key` | `false` | **No** | Generate a random API key and store it in Secret Manager. When true, Qdrant is started with QDRANT__SERVICE__API_KEY so that all REST and gRPC calls require the key. Recommended for any deployment accessible outside the service's VPC. |

**What applies here.** `application_display_name` and `description` reach the service through the
Qdrant configuration, which passes them to the foundation. `application_version` is the tag of
the upstream image the wrapper is built `FROM`; the default `latest` means the pinned release
`v1.21.0`, so a rebuild does not change the version. **`enable_api_key`** (not update-safe) is the module-specific field:
it generates a random 32-character key into Secret Manager as
`secret-<service-prefix>-qdrant-api-key` and injects it into the service as
`QDRANT__SERVICE__API_KEY`, a Secret Manager reference. Qdrant then requires the key, in an
`api-key` header, on every REST call. Without it the module refuses every setting that makes Qdrant
reachable from the internet (Lab 5).

#### Step 1 — Configure

```hcl
application_display_name = "Qdrant (lab)"                          # free text, safe to change any time
description              = "Vector store for the lab's RAG pipeline" # passed to the foundation
enable_api_key           = true                                    # not update-safe
application_version      = "<a-newer-qdrant-release-tag>"          # newer than v1.21.0 — forces a new build + revision
```

#### Step 2 — Apply

**Update** with advanced mode. The key secret and its version are created, the version change runs
Cloud Build (~3–5 min) and creates a new revision; the name fields update the service in place.
The storage bucket is not touched.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module. The API key is *code only*.

```bash
# Image tag follows application_version
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # …/qdrant:<your tag> (or its digest)

# The key secret and the variable it adds
gcloud secrets list --project="$PROJECT" --filter="name~qdrant-api-key" --format="value(name.basename())"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 QDRANT__SERVICE__API_KEY   # a secretKeyRef

# The build that produced it, and the new revision
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
ready
```

If you created the Task 2 VM, check the key is enforced (*not measured on Qdrant*):

```bash
QKEY=$(gcloud secrets versions access latest --project="$PROJECT" \
  --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~qdrant-api-key" --format="value(name.basename())" --limit=1)")
vpccurl -o /dev/null -w "%{http_code}" "$SERVICE_URL/collections"                  # expect 401
vpccurl -H "'api-key: $QKEY'" "$SERVICE_URL/collections"                           # expect the collection list
```

The revision staying Ready shows that the probe paths are still answered without the key. The new
revision is on the existing bucket, so collections written by the previous version are still
there.

#### Explore further

- Read the image **digest** from the revision to know exactly what is running
  (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- Re-apply with the *same* version: no new build or revision is created.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded
  in every resource name, including the storage bucket; a change creates a brand-new service with
  an **empty** bucket and destroys the old bucket with its collections.
- Do not move to an **older** Qdrant release than the one that wrote the storage: Qdrant upgrades
  its on-disk format forwards and cannot roll it back. Snapshot first (Lab 7).
- Turning `enable_api_key` off deletes the secret; turning it on again generates a **new** key
  that every client must be given.

#### Revert

Restore `application_display_name = "Qdrant Vector Database"` and the default `description`. Keep
`enable_api_key = true` if you will do Labs 5 or 10. Keep the newer `application_version`: going
back to `latest` (`v1.21.0`) would be a move to an older release, which Qdrant's storage format does
not support.

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Qdrant, understand why it runs as exactly one instance, and roll out safely
> with traffic splitting.

**You will:** raise CPU/memory · see why traffic is not split here · see which runtime
fields are live and which must not change.
**Time:** 25–35 min · **Cost:** yes — the default already keeps one instance alive
(`min_instance_count = 1`) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only (secrets, storage, IAM) without deploying Qdrant. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. (e.g., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Yes | Memory limit allocated to each container instance. Qdrant loads vector indexes into memory; size this based on your collections. (e.g., '1Gi', '4Gi') |
| `min_instance_count` | `1` | Yes | Minimum Cloud Run container instances to keep running. Set to 1 or more to avoid cold starts during Qdrant index loading. (e.g., 1) |
| `cpu_always_allocated` | `false` | Yes | Keep CPU between requests (instance-based billing). Needed for work the app does without a request: schedulers, queue workers, timed jobs. Default `false`: CPU only while a request is served, which costs less. |
| `max_instance_count` | `1` | Yes | Maximum Cloud Run container instances. For a single Qdrant instance, keep at 1 for data consistency. (e.g., 1) |
| `container_port` | `6333` | Yes | TCP port that the Qdrant container listens on. Cloud Run routes incoming HTTP traffic to this port. Defaults to 6333 (Qdrant REST API). (e.g., 6333) |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for NFS mounts and GCS Fuse. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds for a single request before returning a 504 timeout. Valid range: 0–3600. (e.g., 300) |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. (e.g., &#123; "run.googleapis.com/ingress" = "internal" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. (e.g., &#123; category = "production", tier = "database" }) |
| `enable_image_mirroring` | `true` | Yes | Mirrors the Qdrant container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for standard HTTP/1.1, or 'h2c' for HTTP/2 cleartext (required for Qdrant gRPC). (e.g., 'http1' or 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Cloud SQL Auth Proxy socket mount path. Not applicable — Qdrant has no Cloud SQL database. |

**What applies here.** `cpu_limit` and `memory_limit` are the live size fields: the Qdrant
configuration builds the container's resources from them (the hidden Group 0
`container_resources` is not passed on by this wrapper). Qdrant holds its indexes in memory, so
`memory_limit` is the one to size against your collections; gen2 also imposes a 512Mi floor.
`container_port` must stay `6333`, the port Qdrant is told to listen on
(`QDRANT__SERVICE__HTTP_PORT`). `min_instance_count = 1` keeps an instance warm so queries do not
wait for collections to load from the bucket on a cold start. `cpu_always_allocated` is not on
this module's form; the foundation's request-based default applies. `cloudsql_volume_mount_path`
concerns a database Qdrant does not have. `enable_image_mirroring` has nothing to mirror: the image
is always built from the Qdrant configuration's Dockerfile.

#### Step 1 — Configure

```hcl
cpu_limit           = "2000m"   # 2 vCPU: faster indexing and queries
memory_limit        = "4Gi"     # Qdrant keeps its indexes in memory
min_instance_count  = 1
max_instance_count  = 1         # one writer on the storage bucket
timeout_seconds     = 600       # large batch upserts
service_labels      = { tier = "vector-db" }
service_annotations = { "lab/owner" = "<your-email>" }
```

#### Step 2 — Apply

An in-place update of the service and **one new revision**. About 3–5 minutes. A small extra
container, `rad-one-owner`, lets only one container at a time use the data, so the new Qdrant starts
when the old one has ended and the service does not answer for a short time (about 30 to 90 seconds).

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|timeoutSeconds|tier:|lab/owner"
ready
```

Expected: `cpu: 2000m` (or `'2'`), `memory: 4Gi`, `minScale: '1'`, `maxScale: '1'`,
`timeoutSeconds: 600`, your label and annotation, and a Ready revision.

#### Explore further

- **Do not split traffic.** `traffic_split` is on the form, but only one container at a time may use
  the storage bucket, so two serving revisions do not work on this module. To see its plan-time check
  without changing anything, submit entries that do not add up to 100: the plan fails.
- Try `min_instance_count = 2` with `max_instance_count = 1`: the plan fails on the module's own
  check (*min must not exceed max*).

#### Watch out for

- **Keep `max_instance_count = 1`.** This module does not configure Qdrant's distributed mode, and GCS
  FUSE has no shared locking. The `rad-one-owner` lock keeps the service at one container even with a
  higher number, so raising it gains nothing.
- `container_port` must stay 6333; changing it keeps the new revision from ever becoming Ready.
- `memory_limit` must hold every loaded collection's index; an out-of-memory restart drops
  in-flight requests and reloads everything from the bucket.

#### Revert

```hcl
cpu_limit           = "1000m"
memory_limit        = "1Gi"
min_instance_count  = 1
max_instance_count  = 1
timeout_seconds     = 300
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Reverting creates one more revision.

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** understand why Qdrant ships internal-only, see the module refuse to publish it
> without an API key, and choose how its outbound traffic leaves the VPC.

**You will:** read the ingress and its distinct 404 · submit public ingress without a key and read
the refusal · change the egress mode · read (or apply) IAP.
**Time:** 15 min; +15 min for IAP · **Cost:** none · **Prerequisites / external setup:** IAP
needs an **OAuth consent screen (OAuth brand)** in the project, created in the Cloud Console
(APIs & Services → OAuth consent screen) — gcloud can no longer create one on new projects. A
brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"internal"` | Yes | Controls which traffic sources are permitted to reach the Cloud Run service. Use 'internal' for cluster-only access (recommended for database workloads), 'all' for public internet access, or 'internal-and-cloud-load-balancing' when fronted by a Load Balancer. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Controls which outbound traffic is routed through the VPC. Use 'PRIVATE_RANGES_ONLY' for RFC 1918 traffic, or 'ALL_TRAFFIC' for full VPC routing. |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy (IAP) to require Google identity authentication. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access through IAP. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. (e.g., ['group:engineering@example.com']) |

**What applies here.** The default is already the restrictive one: `ingress_settings =
"internal"`. The Qdrant module adds a plan-time check of its own on top of the foundation's
(`Qdrant_CloudRun/validation.tf`): without `enable_api_key = true` (Lab 3) it refuses every setting
that publishes Qdrant — any `ingress_settings` other than `internal`, and also Cloud Armor or CDN,
which put the service behind a public load balancer (Lab 10). *(Code only.)*

#### Step 1 — Configure

First, submit the unsafe combination and read the refusal:

```hcl
ingress_settings = "all"
enable_api_key   = false       # Group 3
```

Then apply the real change:

```hcl
ingress_settings   = "internal"
vpc_egress_setting = "ALL_TRAFFIC"     # every outbound call goes through the VPC and Cloud NAT
```

#### Step 2 — Apply

The first submission fails at plan with *"The Qdrant REST API and dashboard would be reachable from
the internet without authentication: …"*, which names the settings that cause it, and nothing
changes. The second is an in-place update with a new revision, about 2 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module. The Qdrant ingress check is *code only*.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "run.googleapis.com/ingress:|vpc-access-egress|network-interfaces"
curl -s "$SERVICE_URL/readyz" | grep -o "<title>[^<]*</title>"     # the ingress 404, from your workstation
ready
```

Expected: ingress `internal`, egress `all-traffic`, the VPC network interface, a 404 page from
the front end, and a Ready revision. From the Task 2 VM, `vpccurl "$SERVICE_URL/readyz"` still
answers.

#### Explore further

- **Public with a key.** With `enable_api_key = true` (Lab 3), `ingress_settings = "all"` is
  accepted. From your workstation, `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/collections"`
  should then return `401` and, with `-H "api-key: $QKEY"`, `200`. *Code only.*
- **IAP** (needs the consent screen). IAP protects the `run.app` URL, which internal ingress
  already closes to the internet, so it only adds something together with public ingress — and on
  this module public ingress also requires the key:

  ```hcl
  ingress_settings      = "all"
  enable_api_key        = true
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/readyz"`
  returns **403**, and `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"`
  shows the IAP service agent as invoker and no `allUsers`. Programmatic clients then need an IAP
  identity token as well as the Qdrant key.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; a JSON error from Qdrant =
  wrong API path.
- An application calling Qdrant from **Cloud Run** counts as internal only if its own egress
  sends `run.app` traffic through the VPC (`ALL_TRAFFIC`). With `PRIVATE_RANGES_ONLY` on the
  caller, its requests leave by the public path and get the same 404 as your workstation.
- `ingress_settings` is flagged update-safe, so the form lets you open the service on a running
  deployment without a destroy warning — the plan check is the only guard.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.

#### Revert

```hcl
ingress_settings      = "internal"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

Disabling IAP restores the default invoker binding.

---

### Lab 6 — Environment Variables & Secrets (Group 6)

> **Objective:** deliver configuration and credentials to the container the right way, and see the module protect a credential you put in the wrong place.

**You will:** add plain environment variables · reference an existing Secret Manager secret · watch a credential-named plain variable get converted into a secret · add a custom service annotation and service labels.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** create one secret (Step 1).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision. (e.g., &#123; QDRANT__LOG_LEVEL = "INFO" }) |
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
- Change `secret_rotation_period` to `"604800s"` (7 days) and check the module-created `LAB_PASSWORD` secret with `gcloud secrets describe <that-secret> --project="$PROJECT" --format="yaml(rotation,topics)"`. Try `"604800"` without the `s` to see the plan-time format check.
- Name a variable `SMTP_PASSWORD_SECRET_NAME`: names like `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` and `*_PUBLIC_KEY` are deliberately left as plain text.

#### Watch out for

- A `run.googleapis.com/…` key in `service_annotations` fails the apply — those are system annotations.
- Secret values are read at **instance start**; adding a new secret version does not reach running instances until a new instance starts.
- `secret_rotation_period` only schedules a notification. Qdrant has no database, so `enable_auto_password_rotation` is refused (Lab 12) and nothing is rotated.
- Qdrant reads settings named `QDRANT__SECTION__KEY`; set them here as plain values (for example `QDRANT__LOG_LEVEL = "DEBUG"`). Do **not** override `QDRANT__STORAGE__STORAGE_PATH` or `QDRANT__SERVICE__HTTP_PORT`, which the module sets to match the mount and the probes. *Code only.*

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---


### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** see what the foundation's scheduled backup copies on a module without a
> database, and what does protect Qdrant's collections.

**You will:** find the files backup job and its schedule · see what `backup_retention_days`
does here · learn what an import does here · take a Qdrant snapshot and copy the storage bucket yourself.
**Time:** 15 min · **Cost:** low (a bucket copy) · **Prerequisites / external setup:** a bucket
of your own to copy into (or create one, shown); the Task 2 VM for the snapshot API.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated backups in UTC. Leave empty to disable. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time backup import job during deployment. Configure backup_source, backup_file, and backup_format before enabling. |
| `backup_source` | `"gcs"` | **No** | Source system for backup import. Use 'gcs' for Cloud Storage or 'gdrive' for Google Drive. (e.g., 'gcs') |
| `backup_format` | `"tar"` | Yes | Format of the backup file. (e.g., 'tar') |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

**What applies here.** With `database_type = "NONE"` the foundation finds no Cloud SQL instance, so
it creates no `db-export` job. Because this site has a bucket of its own, it creates the job
`$SERVICE-files-export` instead, and the scheduler `$SERVICE-backup-schedule` starts it at
`backup_schedule`. The job copies the files of `gcs-$SERVICE-storage` into `files/storage/` of the
backups bucket `gcs-$SERVICE-backups`, as they are while Qdrant runs; a site without a folder on the
shared disk gets no `backups/backup-<time>.tar.gz` archive, only this copy. `backup_retention_days`
has nothing to remove on this site: the backup job removes archives older than that many days, and a
site with only buckets has none; the running copy in `files/` is never pruned. `enable_backup_import
= true` is for a new site only; the end of Step 3 says what it does here. The remaining
import fields (`backup_source`, `backup_file`, `backup_format`) are only read by an import.

#### Step 1 — Configure

```hcl
backup_retention_days = 21          # how long the backup job keeps archives (this site has none)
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

Do not submit `enable_backup_import = true` on this running site: the update creates the job
`$SERVICE-files-import` and runs
it. A site without a folder on the shared disk has no archive, so `backup_file` can stay as it is:
the job copies each bucket back from `files/<bucket>/` of the site's backups bucket, and only when
none of the site's buckets holds a file. On this running site, whose bucket holds files, it stops
with *"ERROR: bucket … already holds files. Files that are there are never replaced. Nothing has
been changed."* (or, while no backup has run yet, with *"… holds no copy of a bucket of this site,
so there is nothing to restore."*) and the update fails. To restore, deploy a new site with
`deploy_application = false`, copy the folder `files/` of the old site's backups bucket into the new
one (`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), then update with
`deploy_application = true` and `enable_backup_import = true`; see *A site that has only buckets* in
the [App_CloudRun guide](../modules/App_CloudRun.md). *Read from the foundation's code
(`App_CloudRun/files_backup.tf` and its two scripts); not run on Qdrant. The "no database"
configuration is proven on `App_CloudRun`.*

**Protecting Qdrant's collections.** The nightly copy is taken while Qdrant may be writing, so
it can capture segments and the write-ahead log at different moments. Two ways of your own, both
*code only* on this module:

- **Qdrant snapshots** (consistent, per collection). From the Task 2 VM (add
  `-H "'api-key: $QKEY'"` if the key is on):

  ```bash
  vpccurl -X POST "$SERVICE_URL/collections/lab/snapshots"    # returns the snapshot name
  vpccurl "$SERVICE_URL/collections/lab/snapshots"            # lists it
  ```

  Qdrant writes snapshots to its snapshots directory, which by default (`/qdrant/snapshots`) is
  **not** on the bucket — it lives in the instance's in-memory filesystem and disappears with the
  instance. Download the snapshot (`GET /collections/lab/snapshots/<name>`) to keep it.
- **A bucket copy.** Everything Qdrant stores is in `gs://gcs-$SERVICE-storage`:

  ```bash
  gcloud storage buckets create "gs://<your-backup-bucket>" --project="$PROJECT" --location="$REGION"   # once
  gcloud storage cp -r "gs://gcs-$SERVICE-storage/*" "gs://<your-backup-bucket>/qdrant-$(date +%F)/"
  ```

  Copy while nothing is writing to Qdrant; a copy taken during an upsert can capture segments
  and the write-ahead log at different moments.

#### Watch out for

- The storage bucket — not the backups bucket — is what holds your collections, and it is
  deleted with the deployment (`force_destroy`). Keep your copy in a bucket the module does not
  own.
- Given Qdrant's own FUSE warning, keep the source data your collections were built from; a
  re-index is the most reliable restore on this variant.

#### Revert

```hcl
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

(The hidden `binauthz_evaluation_mode` field is not forwarded by this wrapper, so the foundation's
own default evaluation mode applies; read it back in Step 3.)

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

**`additional_cloudrun_sa_roles` on Qdrant.** Extra project roles for the runtime service
account, granted on top of the standard set (`App_CloudRun/prerequisites.tf` and
`dedicated_sa.tf`). Qdrant's server does not call Google APIs itself — embeddings are computed by
the client before they are sent — so the form's Vertex AI example applies only if you run
something in the container that does. Grants to the **shared** `cloudrun-sa-…` account (no
dedicated account, Lab 2) apply to every app in the tenant, and the destroy does not revoke them.

---

### Lab 9 — Custom Initialisation & SQL (Group 9)

> **Objective:** see that custom SQL scripts need a database, and that the module refuses them
> rather than silently doing nothing.

**You will:** submit the feature and read the plan-time refusal · learn what the NFS server fields
in this group select.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Run custom SQL scripts from a GCS bucket. Not applicable to Qdrant (no SQL database). |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing SQL scripts. Not applicable to Qdrant. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix for SQL scripts in GCS. Not applicable to Qdrant. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as root user. Not applicable to Qdrant. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

Custom SQL scripts run against the app's Cloud SQL database. Qdrant has none — it is a vector
store with a REST API, not a SQL database.

`nfs_instance_name` and `nfs_instance_base_name` are in this group on the form but belong to the NFS share of
Lab 11: the first targets an existing NFS VM instead of auto-discovering the
Services_GCP one, the second names an inline VM in a project without Services_GCP. Both are read
only when `enable_nfs = true`; with the default `false` they change nothing.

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

The deployment's last operation shows the plan failure, and `ready` still reports the current
revision. *The guard is in the foundation's validation; "no database" is proven on `App_CloudRun`.*

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Qdrant behind a global HTTPS load balancer with a web application firewall
> on a nip.io or custom hostname — and understand that this makes the API reachable from the
> internet.

**You will:** turn the API key on first · enable Cloud Armor (which builds the load balancer and
switches ingress) · reach Qdrant on an automatic `nip.io` hostname · prove XSS and SQL-injection
probes are blocked and unauthenticated calls refused.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor WAF security policy fronted by a Global HTTPS Load Balancer. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted for administrative access. (e.g., ['203.0.113.0/24']) |
| `application_domains` | `[]` | Yes | List of custom domain names for the Cloud Armor Load Balancer. Only used when enable_cloud_armor is true. (e.g., ['qdrant.example.com']) |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer. Only used when enable_cloud_armor is true. |
| `max_images_to_retain` | `7` | Yes | Maximum number of recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | Automatically delete untagged container images from Artifact Registry. (e.g., true)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which container images are eligible for deletion. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

**Read this first.** The load balancer is public, so the module refuses `enable_cloud_armor` and
`enable_cdn` at plan time unless `enable_api_key = true` (Lab 5). Cloud Armor filters attack patterns
and rate, not identity: the key is what protects your collections.
*(Code only: `Qdrant_CloudRun/validation.tf`.)*

#### Step 1 — Configure

```hcl
enable_api_key      = true                  # Group 3 — required: without it the plan is refused
enable_cloud_armor  = true
admin_ip_ranges     = ["203.0.113.0/24"]   # replace with your office/VPN range
application_domains = []                    # empty: use the automatic nip.io hostname
enable_cdn          = false                 # an API has nothing useful to cache
```

#### Step 2 — Apply

Expect about 15–17 new resources (security policy, NEG, backend service, URL map, global IP,
certificate, HTTPS proxy, forwarding rules), the key secret if it was off, and an ingress change on
the service. The apply takes 5–10 minutes; the managed certificate then needs to become `ACTIVE`,
which can take another 15–60 minutes.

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

# Qdrant through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/readyz"                                     # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/collections"                                # 401 without the key
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/readyz?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/readyz?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL stays closed (ingress is internal + load balancer)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/readyz"                                         # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, the rules include your admin range,
the preconfigured SQLi/XSS/LFI/RCE rules and a rate-based ban, the two probe URLs return **403**
and `/collections` is refused without the key. The `401` is *code only*; if it returns `200`, the
key is not in force — take the load balancer down (Revert) before anything else.

#### Explore further

- **Custom domain:** create an `A` record for `qdrant.<your-domain>` pointing at `LB_IP`, then
  set `application_domains = ["qdrant.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.
- The Artifact Registry fields in this group (`max_images_to_retain`, `delete_untagged_images`,
  `image_retention_days`) cannot prune the shared registry that Services_GCP owns.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then.
- WAF rules inspect request bodies only partly. Large vector upserts are JSON bodies the
  preconfigured rules can misread; if legitimate writes get 403, read the policy's logs before
  loosening a rule.
- The uptime check (Lab 14) becomes possible once the load balancer exists; it targets the
  load-balancer hostname.

#### Revert

```hcl
enable_cloud_armor  = false
enable_cdn          = false
admin_ip_ranges     = []
application_domains = []
```

Reverting deletes the load balancer, policy, certificate and IP and sets ingress back to
`internal`. Keep `enable_api_key` on or turn it off as you prefer. Remove any DNS record you
created.

---

### Lab 11 — Cloud Storage & NFS (Group 11)

> **Objective:** add buckets and GCS Fuse mounts beside Qdrant's `/qdrant/storage` mount,
> prove Qdrant's collections survive a restart, and see what `enable_nfs` does here.

**You will:** turn on versioning for the storage bucket · add a second bucket and mount · do a
write-restart-read against `/qdrant/storage` · read what `enable_nfs` changes and why it starts
empty.
**Time:** 25–35 min · **Cost:** small · **Prerequisites / external setup:** the Task 2 VM for the
API calls (optional — the bucket listing alone shows the files); the two CMEK options create a KMS
key ring and keys.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | `[]` | **No** | Additional GCS buckets to provision. The Qdrant storage bucket is automatically created. |
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) mounted into the Cloud Run service. Requires gen2 execution environment. |
| `nfs_mount_path` | `"/qdrant/storage"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/mnt/nfs') |
| `gcs_volumes` | `[]` | **No** | GCS buckets to mount as filesystem volumes via GCS Fuse. The Qdrant storage bucket is automatically added. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and storage encryption key. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption of container images in Artifact Registry. |

**What applies here.** The Qdrant configuration adds the `storage` bucket and its
`/qdrant/storage` mount for you. `storage_buckets` is merged with that bucket by `name_suffix`, so
you can add buckets or override `storage`'s settings. `gcs_volumes` is merged by `name` in the same
way: an entry with another name is mounted beside `/qdrant/storage`, and only an entry named
`storage` would replace the module's own mount.

**`enable_nfs` moves the place of Qdrant's data, not the data.** With `enable_nfs = true` the wrapper
stops mounting the `storage` bucket at `/qdrant/storage` and mounts the platform's shared disk there
instead (`nfs_mount_path`, default `/qdrant/storage`; the plan refuses any other path). The shared
disk starts **empty**: existing collections stay in the bucket and Qdrant does not see them. Qdrant
then logs *"NFS may cause data corruption due to inconsistent file locking"*, as it does for GCS
FUSE. So decide this before you load data.

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "storage", versioning_enabled = true },  # override the module's storage bucket
  { name_suffix = "imports" },                             # a new bucket for the extra mount
]
gcs_volumes = [
  # A new read-only mount; bucket_name empty = the storage_buckets entry with the same name
  { name = "imports", bucket_name = "", mount_path = "/mnt/imports", readonly = true },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-imports`, turns on versioning for `storage`, and rolls a new revision with
the extra volume. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module. That Qdrant's data survives a restart was seen on 2026-09-10 (1 collection,
3 points and identical search scores after a restart); the commands below were not run
there.

```bash
gcloud storage buckets list --project="$PROJECT" --format="table(name,versioning_enabled)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|readOnly"
# expect gcs-$SERVICE-storage at /qdrant/storage and gcs-$SERVICE-imports at /mnt/imports (read-only)
```

**Write-restart-read.** From the Task 2 VM, create a collection and three points (Qdrant's own
API, not part of the module), force a new revision and read them back:

```bash
gcloud compute ssh qdrant-lab-client --project="$PROJECT" --zone="$ZONE" --tunnel-through-iap --command="
  curl -s -X PUT $SERVICE_URL/collections/lab -H 'Content-Type: application/json' -d '{\"vectors\":{\"size\":4,\"distance\":\"Cosine\"}}';
  curl -s -X PUT '$SERVICE_URL/collections/lab/points?wait=true' -H 'Content-Type: application/json' \
    -d '{\"points\":[{\"id\":1,\"vector\":[0.1,0.2,0.3,0.4]},{\"id\":2,\"vector\":[0.4,0.3,0.2,0.1]},{\"id\":3,\"vector\":[0.2,0.2,0.2,0.2]}]}'"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
ready
vpccurl "$SERVICE_URL/collections/lab"           # points_count 3
gcloud storage ls -r "gs://gcs-$SERVICE-storage/collections/" | head -20
```

(Add `-H 'api-key: …'` if the key is on. The next **Update** removes `LAB_RESTART` again; that
is harmless.)

#### Explore further

- Submit `enable_nfs = true` with `nfs_mount_path = "/mnt/nfs"`: the plan fails, because Qdrant's
  collections would land on the instance's temporary disk.
- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(default_kms_key)"`.

#### Watch out for

- **Do not switch `enable_nfs` on a deployment that holds collections** (see *What applies here*):
  Qdrant starts empty. Switching it back mounts the bucket again, but removes the folder on the
  shared disk from the service.
- Do not name an entry of `gcs_volumes` `storage`: it replaces the module's own mount.
- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an
  entry other than `storage` deletes that bucket and its contents.

#### Revert

```hcl
storage_buckets = []
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-imports`, returns `storage` to the module's settings (versioning off;
existing noncurrent versions remain until deleted) and the mount to the module default.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** understand Qdrant's "no database" configuration and the guards that keep it
> consistent.

**You will:** confirm there is no Cloud SQL database or proxy · see the plan refuse rotation ·
learn which fields in this group do nothing on Qdrant.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Not referenced — Qdrant has no SQL database; the database_type is fixed to NONE by Qdrant_Common. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not referenced — Qdrant has no SQL database. Forwarded to foundation for compatibility. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys automated database password rotation. Not applicable — Qdrant has no SQL database. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a database password rotation before restarting Cloud Run. Not applicable — Qdrant has no SQL database. (e.g., 90) |

**What applies here.** `database_type = "NONE"` is the Qdrant default and must stay so: Qdrant
stores everything under `/qdrant/storage`. With it, the foundation creates no database, no user, no password
secret and no database jobs. `database_password_length` and `rotation_propagation_delay_sec`
therefore change nothing. The foundation still writes `DB_NAME`, `DB_USER`, `DB_PORT`, `DB_HOST`
and `DB_IP` into the environment of every service (placeholders here), and the
`db_*_env_var_name` aliases (Group 0) would copy them under other names; Qdrant reads none of
them.

#### Step 1 — Configure

Submit this and read the plan error:

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

The Cloud SQL proxy is not on this module's form at all: `enable_cloudsql_volume` is a hidden
Group 0 field, and the wrapper passes `false` to the foundation whatever it holds. *(Code only.)*

#### Step 2 — Apply

**Update**. It fails at plan with *"enable_auto_password_rotation = true requires database_type to
be set to a valid database engine (not "NONE")."*; nothing changes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -c -E "cloudsql|DB_PASSWORD"                   # 0
gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-$SERVICE$" --format="value(name)"   # none
```

*`database_type = "NONE"` with `enable_cloudsql_volume = false` is proven on `App_CloudRun`; not re-run on Qdrant.*

#### Watch out for

- **Do not change `database_type`.** Its description says it is not referenced, but the wrapper
  does forward it to the foundation (`Qdrant_CloudRun/main.tf`), where it switches the plan-time
  database checks and the backup and rotation features on; a Cloud SQL engine would at best create
  a database Qdrant never reads. *What else it would provision was not traced.*

#### Revert

```hcl
enable_auto_password_rotation = false
```

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring jobs next to Qdrant.

**You will:** add a chained pair of initialization jobs · add a scheduled job that reports the size
of Qdrant's storage · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Cloud Run jobs executed during deployment. Qdrant requires no default init job; only provide jobs for custom data loading or migration tasks. |
| `cron_jobs` | `[]` | Yes | Recurring scheduled tasks deployed as Cloud Run jobs. (e.g., for collection snapshots or maintenance tasks). |

Qdrant has **no default initialization job**, so nothing needs restating. Two things differ from
the foundation's defaults: in this module a job's `execute_on_apply` defaults to `false` (set it
explicitly), and a job cannot reach Qdrant's API unless its traffic counts as internal — jobs use
the service's `vpc_egress_setting`, and only `ALL_TRAFFIC` routes `run.app` calls through the VPC
(Lab 5). A job can, however, mount Qdrant's storage bucket by volume name.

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
  name = "storage-report", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /qdrant/storage && ls -la /qdrant/storage/collections"]   # read only
  mount_gcs_volumes = ["storage"]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Step 2 — Apply

Creates `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-storage-report` and the scheduler
trigger, and runs the two init jobs in order. The service itself is not changed. About 5 minutes.

#### Step 3 — Verify

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-storage-report-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-storage-report-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-storage-report\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)"          # the size of the storage and one directory per collection
```

Expected: both init jobs succeeded, `lab-second` after `lab-first`; the scheduler is `ENABLED`;
the manual run logs the storage size and one directory per collection. *Verified on
`Odoo_CloudRun`, Lab 13 job ordering and
scheduler; the `mount_gcs_volumes` mount on a job is code only; not re-run on Qdrant.*

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- Set `vpc_egress_setting = "ALL_TRAFFIC"` (Lab 5) and add a job running
  `curlimages/curl:8.10.1` with `args = ["-fsS", "<your-service-url>/readyz"]` (a
  literal URL — Cloud Run does not expand `$(VAR)`): it can now reach the internal service.

#### Watch out for

- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.
- Never write to `/qdrant/storage` from a job: that is a second writer on Qdrant's live segments. Seed collections through the API instead.
- `script_path` is resolved relative to the foundation's directory; Qdrant ships no job scripts.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

Your jobs and the trigger are deleted.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** understand Qdrant's probes, see why the uptime check needs a public endpoint, and
> add your own alert.

**You will:** read and tune the live probes · see the uptime check skipped on an internal service
· add a memory alert.
**Time:** 20 min · **Cost:** small · **Prerequisites:** `support_users` (Lab 2) if you want
notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. Qdrant exposes /readyz once fully ready. Example: &#123; enabled = true, type = "HTTP", path = "/readyz", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. Uses /livez (Qdrant's dedicated liveness endpoint). Do not change to /readyz — Qdrant marks itself not-ready while loading large collections, causing spurious container restarts. Example: &#123; enabled = true, type = "HTTP", path = "/livez", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Alternative startup probe configuration. |
| `health_check_config` | see `variables.tf` | Yes | Alternative liveness probe configuration. Uses /livez (Qdrant's dedicated liveness endpoint). |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check for the Qdrant service. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

**The live probes come from `startup_probe` and `liveness_probe`**, which the Qdrant
configuration hands to the foundation unchanged. Defaults: startup HTTP **`/readyz`**, 15 s initial
delay, every 10 s, up to 10 failures (Qdrant answers once its collections are loaded); liveness
HTTP **`/livez`**, 30 s initial delay, every 30 s, 3 failures. Both objects have no optional
fields, so restate every one when you change a probe. `startup_probe_config` and
`health_check_config` are forwarded but the foundation uses the application configuration's
probes instead, so changing them has no effect.

**The uptime check needs a public target.** The foundation creates it only when the service keeps
an instance warm (`min_instance_count >= 1`, the default here) **and** is publicly reachable —
`ingress_settings = "all"` or the Cloud Armor load balancer of Lab 10. On the default internal
service, `uptime_check_config.enabled = true` creates nothing.

#### Step 1 — Configure

```hcl
uptime_check_config = { enabled = true, path = "/readyz", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "qdrant-memory"
  metric_type        = "run.googleapis.com/container/memory/utilizations"
  comparison         = "COMPARISON_GT"
  threshold_value    = 0.85
  duration_seconds   = 300
  aggregation_period = "300s"
  per_series_aligner = "ALIGN_PERCENTILE_99"     # a distribution metric
}]
startup_probe = {
  enabled = true, type = "HTTP", path = "/readyz"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 30
}
```

The longer startup budget gives Qdrant time to load large collections from the bucket on a cold
start.

#### Step 2 — Apply

Creates your alert policy and rolls a new revision for the probe change. With default ingress no
uptime check is created; with Lab 10's load balancer in place, one is created against the
load-balancer hostname. About 3 minutes.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|path:|failureThreshold|periodSeconds"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: the startup probe on `/readyz` with `failureThreshold: 30`, liveness on `/livez`; no
uptime check on the internal service (one on `/readyz` if Lab 10 is applied); a policy for
`qdrant-memory`.

#### Explore further

- Edit `startup_probe_config` and watch nothing change on the revision.

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself.
- Lowering `min_instance_count` to 0 also removes any uptime check: a check against a
  scale-to-zero service either reports it down while it sleeps or keeps it warm.
- `/readyz` proves Qdrant has loaded, not that a particular collection is healthy; check
  `GET /collections/<name>` for `status: green`.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/readyz" }
alert_policies      = []
startup_probe = {
  enabled = true, type = "HTTP", path = "/readyz"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10
}
```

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

- Read a secret (`gcloud secrets versions access latest --secret=lab-api-key --project="$PROJECT"` (Lab 6)) and find the DATA_READ entry for it in Logs Explorer — it only exists with audit logging on.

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

2. **Scale** by changing the CPU and memory inputs and clicking **Update** on the deployment
   details page — the module owns the service spec, so a manual `gcloud` edit would be reverted on
   the next apply. Keep exactly one instance (Lab 4).

3. **Update the application version** by changing the version input via **Update** on the deployment details page; a new image builds and a new revision rolls out. See Lab 3.

4. **Manage secrets, storage, and jobs:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~qdrant-api-key" --format="value(name.basename())"   # the API key, if enabled
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"            # $SERVICE-files-export, and your jobs if any
   gcloud storage du -s "gs://gcs-$SERVICE-storage"                                                             # Qdrant's data size
   ```

5. **Snapshot or copy the storage bucket before risky changes** (version changes, storage changes): Lab 7.

6. **Mind regional quotas.** An always-on service holds Cloud Run CPU quota 24/7. Scale down with `min_instance_count = 0` through **Update**; never use `gcloud run services update --scaling=0`, which pins the service to zero instances permanently while still reporting `Ready`.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from the CLI or the Logs Explorer:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-<job>\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Logs Explorer filters:
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` and
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Monitoring** — open the Cloud Run dashboard for the service and review request
   count, request latency (P50/P95/P99), instance count (scaling behaviour), and CPU
   / memory utilisation. The module creates CPU and memory alert policies when monitoring is configured (`support_users`, `alert_policies` or an uptime check). An **uptime check** exists only if you enabled it **and** the service keeps at least one instance warm **and** is publicly reachable — on the default internal service there is none (Lab 14); confirm it is green under Monitoring → Uptime checks, and review Alerting → Policies.

3. **Audit trail** — with `enable_audit_logging = true` (Lab 23), data-access entries for secrets and KMS appear under **Logging → Logs Explorer** with `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with the workload deployed inside
the container.

- **Revision unhealthy / service won't serve:** inspect the latest revision and its
  logs for startup errors, and confirm env vars and secrets resolved. A changed `container_port` keeps the revision from ever becoming ready (Qdrant listens on 6333), while traffic stays on the previous revision. A revision that keeps failing its startup probe after a version change or a data load may simply need longer to load its collections — raise `startup_probe.failure_threshold` (Lab 14).
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 from your workstation:** expected — the service is internal (Lab 5). Read the page title: `404 Page not found` is the ingress, Google's `Error 404 (Not Found)!!1` page is a missing `run.invoker` binding or a front-end-owned path like `/healthz`.
- **404 from your own application on Cloud Run:** its egress is `PRIVATE_RANGES_ONLY`, so its calls to `run.app` are not internal. Set the caller's egress to `ALL_TRAFFIC` (Lab 5).
- **Collections missing after an Update:** check the revision still mounts `gcs-$SERVICE-storage` at `/qdrant/storage`. The usual causes are `enable_nfs` switched on (Qdrant then starts on the empty shared disk), an entry of your own named `storage` in `gcs_volumes` (Lab 11), or a changed `application_name` or `tenant_id`.
- **`Filesystem check failed for storage path /qdrant/storage` in the log:** expected on this variant — Qdrant's verdict on GCS FUSE (or NFS). It is not why a revision failed; look further down the log.
- **401 from Qdrant after enabling the key:** the client must send an `api-key: <key>` header; read the key from the `…-qdrant-api-key` secret (Lab 3).
- **Uptime check never appears:** expected on an internal service; it needs public ingress or the load balancer (Lab 14).
- **WAF probes still return 200:** Cloud Armor rules take 5–10 minutes to take effect after the apply (Lab 10).
- **Plan fails on ingress, IAP, the fence, or a feature combination:** read the message — these guards fire before anything is changed (Labs 2, 5, 7, 9, 12).
- **Image build or mirror failed:** review Cloud Build history for the failed build's
  log under Cloud Build → History.
- **403 / permission errors:** verify the runtime service account's IAM roles (it must be able to use the storage bucket) and that all referenced secrets exist in Secret Manager. With a fence on, an identity outside `fence_administrators` is denied by design.
- **`Quota exceeded` / 503 with no logs on cold start:** regional Cloud Run CPU quota is exhausted by always-on services; scale others down with `min_instance_count = 0` and wait a few minutes.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Cloud Run service,
the storage bucket **with every collection in it**, the backups bucket, Secret Manager secrets,
Cloud Run Jobs, and Artifact Registry images. Resources owned by **Services_GCP** (the VPC, shared
registry) are managed separately and are not removed here.

Feature labs can leave things behind that the module does not own — remove them yourself:

| Left behind by | What | How to remove |
|---|---|---|
| Task 2 | The `qdrant-lab-client` VM | `gcloud compute instances delete qdrant-lab-client --project="$PROJECT" --zone="$ZONE"` |
| Lab 6 | Secret `lab-api-key` you created | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 7 | Your backup bucket and its copies | `gcloud storage rm -r "gs://<your-backup-bucket>"` |
| Lab 5 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 8 | An extra role granted to the **shared** `cloudrun-sa-…` account | `gcloud projects remove-iam-policy-binding` |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 23 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### Qdrant-specific notes for Tasks 3–6

- **The data is the bucket.** `gs://gcs-$SERVICE-storage` holds every collection; a new revision
  or a replaced instance remounts it. Snapshot or copy it before version or storage changes
  (Lab 7); deleting the deployment deletes it.
- **Qdrant does not trust that storage.** The FUSE filesystem-check error is logged on every
  start. Data survived a restart in an earlier test, but for collections you cannot rebuild,
  prefer `Qdrant_GKE` with its block disk.
- **One writer.** Keep `max_instance_count = 1` and never write to `/qdrant/storage` from
  anything else.
- **Internal by design.** Health is read from the revision's readiness; API calls come from inside
  the VPC. Opening the service needs the API key; the module enforces that for public ingress, Cloud
  Armor and CDN (Labs 5 and 10).
- **Upgrades.** Set `application_version` to a newer release and move forwards only; `latest` means
  the pinned `v1.21.0`.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

**On Qdrant, many of these are declared but never passed to the foundation, so they do nothing:**
`container_image_source`, `container_image`, `container_build_config`, `container_resources`
(size comes from `cpu_limit`/`memory_limit`, Lab 4), `application_description`,
`additional_services`, `additional_containers`, `network_name`, `nfs_volume_name`,
`service_url_env_var_name`, `sql_instance_name`, `sql_instance_base_name`, `redis_host`,
`redis_port`, `redis_auth`, `enable_postgres_extensions`, `postgres_extensions`,
`enable_mysql_plugins`, `mysql_plugins`, `job_execution_wait_timeout`,
`module_writable_secret_ids`, `application_database_name`, `application_database_user`,
`binauthz_evaluation_mode`, `max_revisions_to_retain`, `prereq_subnet_cidr_override` and
`backup_uri`. `enable_redis` and `enable_cloudsql_volume` are overridden to `false`. The
`db_*_env_var_name` fields are forwarded but only copy the foundation's placeholder `DB_*` values
(Lab 12).

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. (e.g., "Qdrant Cloud Run: Deploy Qdrant vector database on Google Cloud Run.") |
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
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar. Qdrant does not use Cloud SQL — this should remain false. |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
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
| `container_build_config` | see `variables.tf` | Yes | Dockerfile path/content, context, `build_args`, target repo, `base_image` for the custom build. |
| `container_image` | `""` | Yes | Image URI for `prebuilt` (required then — plan-time check), or the mirroring source. |
| `container_image_source` | `"custom"` | Yes | `custom` builds the sample app with Cloud Build; `prebuilt` deploys `container_image` as-is. |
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
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Qdrant as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Set the display name and description, turn on Qdrant's API key, and change `application_version` to trace the new image and revision |
| Lab 4 — Runtime & Scaling | Size CPU/memory, and see why Qdrant stays at one instance and one revision |
| Lab 5 — Ingress, VPC & IAP | See why Qdrant is internal-only, watch the module refuse public ingress without an API key, and choose the egress mode |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | See what the scheduled backup copies when there is no database, see what the retention setting does, and protect collections with Qdrant snapshots |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | See the plan refuse custom SQL scripts on a module with no database, and what the NFS server fields in this group select |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Qdrant with a global HTTPS load balancer and a WAF — with the API key on, which the module requires |
| Lab 11 — Cloud Storage & NFS | Add buckets and a GCS Fuse mount beside `/qdrant/storage`, prove collections survive a restart, and see what `enable_nfs` changes |
| Lab 12 — Database Backend | Understand Qdrant's "no database" configuration and see the plan refuse rotation and the Cloud SQL proxy |
| Lab 13 — Jobs & Scheduled Tasks | Add your own chained initialization jobs and a scheduled job that reports the size of Qdrant's storage bucket |
| Lab 14 — Observability & Health | Tune Qdrant's `/readyz` and `/livez` probes, see why the uptime check needs a public endpoint, and add a custom alert policy |
| Lab 23 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
