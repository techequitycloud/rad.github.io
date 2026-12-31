---
title: "Ollama on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Ollama on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Ollama on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Ollama_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 40–60 minutes, most of it waiting for the first
deploy and for a model to download; each feature lab 10–40 minutes; every lab end to end about
6–7 hours.

Ollama is an open-source server that runs large language models (Llama, Mistral, Gemma, Qwen,
Phi and others) and serves them through a REST API on port 11434 (`/api/generate`, `/api/chat`,
`/api/tags`, `/api/pull`, `/api/version`). It has **no browser UI and no authentication of its
own**: anyone who can reach the port can pull models and run inference. The **Ollama on Cloud Run**
module deploys it as a Cloud Run v2 service (gen2, CPU only) from the upstream `ollama/ollama`
image, which it **mirrors** into Artifact Registry at the tag `application_version` (default
`latest`) — there is no image build. The service is **internal by default**
(`ingress_settings = "internal"`), so it is meant to be called by other workloads in the same VPC,
not from the internet. Model weights live in a Cloud Storage bucket, `<tenant-prefix>-models`,
mounted with GCS Fuse at `/mnt/gcs`; the module sets `OLLAMA_MODELS=/mnt/gcs/ollama/models`,
`OLLAMA_HOST=0.0.0.0:11434` and `OLLAMA_KEEP_ALIVE=24h`. There is no database, no Redis (both are
switched off in the wrapper) and no application secret. When you set `default_model`, the module
adds a one-shot `model-pull` job that downloads that model into the bucket during the apply. It is
a thin wrapper: the Ollama-specific pieces (image, port, mount, environment, probes, the
`model-pull` job and its script) come from the shared Ollama application configuration, and
everything else — networking, jobs, security and monitoring — comes from the App_CloudRun
foundation.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not about
choosing or prompting models. It is many labs in one: everyone deploys and verifies a baseline, then
you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it from inside the
  VPC, including pulling a small model and running one inference. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Two groups (custom SQL, database) have
  nothing to act on because there is no database; their labs explain why and show the guards.
  The backup group can copy the models bucket instead of a database.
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
| Task 1 | 1 | Deploy Ollama with defaults, reach it from inside the VPC, pull a small model and run one inference, and find every resource it created | 40–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Ollama as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory for the model you serve, choose between a warm instance and scale-to-zero, and split traffic between revisions | 30–40 min | Yes (CPU and memory of the warm instance) | None |
| [Lab 5](#lab-5--ingress-iap-cloud-armor--vpc-service-controls-group-5) | 5 | Decide who can reach the unauthenticated API: keep it internal, see what `all` would expose, put IAP or a load balancer in front, and request a VPC-SC perimeter | 30–40 min | Yes (load balancer, log volume) | IAP: an OAuth consent screen; VPC-SC: a GCP organisation |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | See what the backup job copies when there is no database, and how to protect the models bucket | 10 min | No | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization for the mirrored image and read the policy back; understand what CI/CD means for a module with no build | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--initialisation-jobs--custom-sql-group-9) | 9 | Replace the model-pull job with your own initialisation job, add a scheduled job, and see why custom SQL is refused | 25–30 min | Low (job runs) | None |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Read back the models bucket and its mount, prove a pulled model survives a new revision, and learn why adding a GCS volume drops the models mount | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Understand Ollama's "no database" configuration and the plan-time guards that keep it consistent | 10 min | No | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read and tune Ollama's probes, see why the default uptime check cannot exist on an internal service, and add a custom alert policy | 20 min | Small | None |
| [Lab 19](#lab-19--module-settings-group-19) | 19 | Pull a model during the apply with `default_model`, size the job's timeout, and prove the model reached the bucket | 20–40 min | Small (bucket storage, job run) | None (the model downloads from the Ollama registry) |

## Objectives

By the end of this lab you will be able to:

- Deploy Ollama from the RAD platform, reach its internal-only API from inside the VPC, and
  locate every resource it provisions.
- Pull a model into the GCS-backed model store and prove it survives a new revision.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket or policy back.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, Artifact Registry, and shared service
  accounts this module depends on). You do not need to deploy this yourself
  first — the platform automatically detects whether it already exists in the
  target project and provisions it before this module if not (see Task 1).
- A Google Cloud project with **billing enabled**, and regional Cloud Run CPU and memory quota for
  one 4 vCPU / 8 GiB instance that stays warm (`min_instance_count = 1`).
- **gcloud CLI** authenticated: `gcloud auth login` and `gcloud auth application-default login`.
- **Project Owner** (or equivalent) IAM on the project.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `python3` on your workstation (used to parse JSON below).

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="ollama"             # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Derived names. The module names the service after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character tenant hash
# and the models bucket after the TENANT prefix (tenant_id + the same hash):
export SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.name)" | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export PREFIX="${SERVICE#${APP}}"               # e.g. demo1a2b3c4d
export MODELS_BUCKET="${PREFIX}-models"
export SERVICE_URL=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(status.url)")
echo "Service=$SERVICE  Bucket=$MODELS_BUCKET  URL=$SERVICE_URL"
```

Run the block again after Task 1, once the service exists.

**Reaching the API.** The service is internal-only, so a `curl` from your workstation gets a 404
(*Google's internal-ingress page, `404 Page not found`*). Every Verify step that calls Ollama
therefore runs `curl` from **inside the VPC**, in a throwaway Cloud Run job attached to the same
subnet with **all** egress routed through the VPC. That last part matters: a caller with the
default `PRIVATE_RANGES_ONLY` egress sends the request for the `run.app` hostname over the internet
and is rejected exactly like your workstation. *That rule was measured on N8N_AI_CloudRun: a job on
the same network with `PRIVATE_RANGES_ONLY` got 404 from that solution's internal Ollama service on
`/api/version`, the same job with `ALL_TRAFFIC` got 200.*

```bash
# The network and subnet the service is attached to (Direct VPC egress annotation)
read NETWORK SUBNET < <(gcloud run services describe "$SERVICE" --project="$PROJECT" \
  --region="$REGION" --format=json | python3 -c 'import json,sys
a=json.load(sys.stdin)["spec"]["template"]["metadata"]["annotations"]
n=json.loads(a["run.googleapis.com/network-interfaces"])[0]; print(n["network"], n["subnetwork"])')
export NETWORK SUBNET

# Run one shell command inside the VPC and print its output
in_vpc() {
  gcloud run jobs deploy ollama-lab-client --project="$PROJECT" --region="$REGION" \
    --image=curlimages/curl:8.10.1 --network="$NETWORK" --subnet="$SUBNET" \
    --vpc-egress=all-traffic --max-retries=0 --task-timeout=1800 \
    --command=sh --args="^|^-c|$1" --quiet >/dev/null || return 1
  local EXEC; EXEC=$(gcloud run jobs execute ollama-lab-client --project="$PROJECT" \
    --region="$REGION" --wait --format="value(metadata.name)")
  sleep 20   # log delivery lag
  gcloud logging read "resource.type=\"cloud_run_job\" AND labels.\"run.googleapis.com/execution_name\"=\"$EXEC\"" \
    --project="$PROJECT" --order=asc --format="value(textPayload)"
}
```

*The `in_vpc` helper is this guide's own; the test record says only that the Cloud Run variant
was called from inside the VPC, not how.* Delete the helper job when you finish (Task 6).

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. When the App_CloudRun Foundation was tested group by group, several settings applied cleanly and did nothing; the read-back is the only reliable signal. On Ollama, every call to the API itself goes through `in_vpc` (Prerequisites).
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

The baseline is the module's defaults. Group 1 (`project_id`, `tenant_id`, `region`) is the only
group you must set, so it is covered here rather than in its own lab.

What the defaults give you: one Cloud Run service (gen2) running `ollama/ollama:latest` mirrored
into Artifact Registry, 4 vCPU / 8 GiB, exactly one instance (`min_instance_count =
max_instance_count = 1`, so it never scales to zero), request-based CPU (the foundation default —
this wrapper does not declare `cpu_always_allocated`), a 3600-second request timeout for long
generations, `ingress_settings = "internal"` and `vpc_egress_setting = "PRIVATE_RANGES_ONLY"`; the
bucket `<tenant-prefix>-models` mounted read-write at `/mnt/gcs`; and **no model**
(`default_model = ""`, so no `model-pull` job is created). No database, no Cloud SQL socket, no
Redis, no NFS, no secrets.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Ollama (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then mirrors the
   Ollama image into the shared Artifact Registry (no Cloud Build build), creates the models
   bucket and the service. A first deploy into a project that already has Services_GCP takes
   roughly **10–20 minutes**; the image is large (well over a gigabyte), so the mirror step is the
   slow part.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `SERVICE`, `MODELS_BUCKET`, `SERVICE_URL`, `NETWORK` and `SUBNET` are populated, then list what
   was created:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.metadata.annotations,spec.template.spec.containers[0].image,spec.template.spec.containers[0].resources,spec.template.spec.volumes)"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --filter="name~${PREFIX}" --format="value(name)"
   ```

   Expect the image path in your Artifact Registry ending `…/ollama:latest` (or its digest), a
   `gcs` volume for bucket `$MODELS_BUCKET`, one job (`$SERVICE-files-export`, the files backup
   job, which nothing starts while `backup_schedule` is empty), and the models bucket plus the foundation's
   own buckets (for example `gcs-$SERVICE-backups`, which nothing uses here).

4. The deployment's **Outputs** show `api_url` (the service URL), `ollama_api_url` (`api_url` +
   `/api`) and `models_bucket`. There is no `service_url` output: the module calls it `api_url`
   because there is no browser UI at that address.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Confirm it is internal.** From your workstation:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/api/version"     # 404
   curl -s "$SERVICE_URL/api/version" | grep -o '<title>.*</title>'        # <title>404 Page not found</title>
   ```

   *The external 404 on this module was observed in the 2026-09-14 baseline; that `404 Page not found` is the internal-ingress
   page was verified on `App_CloudRun`, Group 15.*

2. **Health and version, from inside the VPC.** `/` is the path of the startup and liveness
   probes; Ollama answers it with the plain text `Ollama is running`:

   ```bash
   in_vpc "curl -sS $SERVICE_URL/; echo; curl -sS $SERVICE_URL/api/version; echo; curl -sS $SERVICE_URL/api/tags"
   ```

   Expect `Ollama is running`, `{"version":"…"}` and `{"models":[]}` — no model yet. *`/api/version`
   → 200 and `/api/tags` → 200 from inside the VPC were observed in the 2026-09-14 baseline, where the version was the pinned `0.3.14`; with the
   default `latest` you get whatever is current.*

3. **There is no first-run sign-in.** Ollama has no accounts, no admin password and no secret in
   Secret Manager. Anything that can reach the service can use it — which is why the internal
   ingress is the security boundary (Lab 5).

4. **Pull a small model and run one inference.** A pull goes through the running server and writes
   into `OLLAMA_MODELS`, which is on the GCS-backed mount:

   ```bash
   in_vpc "curl -sS $SERVICE_URL/api/pull -d '{\"model\":\"qwen2.5:0.5b\",\"stream\":false}'; echo; \
           curl -sS $SERVICE_URL/api/generate -d '{\"model\":\"qwen2.5:0.5b\",\"prompt\":\"Reply with the single word OK\",\"stream\":false}'"
   gcloud storage ls -r "gs://$MODELS_BUCKET/ollama/models/" | head
   ```

   Expect `{"status":"success"}`, then a JSON object with a `response` field and
   `"done":true`, and `blobs/` and `manifests/` objects in the bucket. The first generation on a
   CPU-only instance can take tens of seconds while the model loads. *A real `POST /api/generate`
   returning 200 with `"done_reason":"stop"` was observed in the 2026-09-14 baseline on the GKE
   variant with the same model; on this Cloud Run variant the record verified `/api/tags` listing
   the pulled model, not a generation.*

5. **See what the baseline provisioned:**

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "OLLAMA_"
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format="value(metadata.annotations['run.googleapis.com/ingress'])"            # internal
   gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

   Expect `OLLAMA_MODELS=/mnt/gcs/ollama/models`, `OLLAMA_HOST=0.0.0.0:11434`,
   `OLLAMA_KEEP_ALIVE=24h`, ingress `internal`, and `allUsers` holding `roles/run.invoker` — so
   callers inside the VPC need no identity token. *The `allUsers` invoker grant on a non-IAP service
   is foundation behaviour, verified on `App_CloudRun`.*

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Ollama as its own least-privilege service account inside a shared project.

**You will:** add support users and labels · switch the runtime identity to a dedicated service
account · read how the optional IAM-deny fence works and why it needs organisation-level access.
**Time:** 20–25 min · **Cost:** none · **Prerequisites / external setup:** the fence needs
`roles/iam.denyAdmin` and `roles/resourcemanager.tagAdmin`, and `iam.denyAdmin` can only be
granted at **organisation** (or folder) scope — a project Owner alone cannot enable it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users granted IAM access and monitoring alert recipients. (e.g., ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources. (e.g., &#123; env = "prod", team = "ai" }) |
| `dedicated_service_account_id` | `""` | **No** | Run this application as its OWN service account (this account ID, 6-30 characters: lowercase letters, digits and hyphens) instead of the tenant-shared cloudrun-sa-&lt;tenant>. The dedicated account gets only the network, Cloud SQL client and logging roles project-wide, plus access to this application's own secrets, buckets and jobs, so it cannot read other applications' secrets and they cannot read its. Use it for any application that runs instructions influenced by untrusted input, such as an AI agent. Empty keeps the shared account. Switching a running deployment can break an app that relied on the shared account's project-wide grants. |
| `fence_enabled` | `false` | **No** | Fences this application off inside a shared project: its secrets, buckets, service and jobs are tagged, and an IAM deny policy lets only its own service account and fence_administrators reach them, so the tenant-shared account loses its project-wide access to them. Requires dedicated_service_account_id. The deployer needs roles/resourcemanager.tagAdmin and roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Email addresses of people who may still reach this application's fenced resources when fence_enabled is on: whoever deploys it, and break-glass administrators. (e.g., ['admin@example.com']) |

#### Step 1 — Configure

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "ai" }  # lowercase keys/values
dedicated_service_account_id = "ollama-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: ollama-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~ollama-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://$MODELS_BUCKET" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Ollama still serves, and can still read the models bucket, under the new identity
in_vpc "curl -sS $SERVICE_URL/api/tags"     # the model pulled in Task 2 is still listed
```

*Verified on `Odoo_CloudRun`, Group 2;
not re-run on Ollama.* The models bucket is one of this module's own buckets, so it is among the
resources the dedicated account is granted (*code only on Ollama*). The service takes no secrets,
so there is no per-secret grant to read here.

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- Read the bucket's IAM policy to see the per-bucket grant:
  `gcloud storage buckets get-iam-policy "gs://$MODELS_BUCKET" --format=json | grep -B2 ollama-lab-sa`.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves Ollama back to the shared account.
- `dedicated_service_account_id` is the setting the variable's own text recommends for anything
  that runs instructions influenced by untrusted input. Ollama itself only serves models, but if
  agents call it with tools, isolating its identity is cheap.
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

> **Objective:** change how the deployment is named and described, and trace a version change through to a newly mirrored image and a new revision.

**You will:** set a display name and the service description · pin `application_version` to an exact Ollama release and watch it mirrored and rolled out · confirm which name must never change.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"ollama"` | **No** | Internal identifier for the application. Used as a base name for Cloud Run service, Artifact Registry repo, and resource naming. (e.g., 'ollama', 'ollama-prod') |
| `application_display_name` | `"Ollama LLM Server"` | Yes | Human-readable name for the application shown in the platform UI. (e.g., 'Ollama LLM Server') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Ollama LLM inference server') |
| `application_version` | `"latest"` | Yes | Ollama Docker image tag. Use 'latest' or a pinned tag such as '0.3.12'. (e.g., 'latest') |

**This module's `description`.** The Ollama module names this field `description`, not the
foundation's `application_description` (which is declared too, but hidden in Group 0 and not
passed on). `description` goes to the Ollama configuration and from there to the Cloud Run
service's description field. **`application_version` is the upstream image tag**: the module
mirrors `ollama/ollama:<application_version>` into Artifact Registry under the same tag; it never
builds an image.

#### Step 1 — Configure

```hcl
application_display_name = "Ollama (lab)"                    # free text, safe to change any time
description              = "Ollama lab deployment"           # recorded on the Cloud Run service
application_version      = "0.3.14"                          # an exact tag from Docker Hub's ollama/ollama page
```

#### Step 2 — Apply

**Update** with advanced mode. The version change re-runs the image mirror (a Cloud Build step that
copies the image; no Dockerfile build) and creates a new revision; the name fields update the
service in place. Nothing is destroyed, and the models in the bucket are untouched. Allow 10–15
minutes — the mirror copies a large image.

#### Step 3 — Verify

```bash
# The revision runs the mirrored tag
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"          # …/ollama:0.3.14 (or its digest)

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description

# The server reports the version you asked for
in_vpc "curl -sS $SERVICE_URL/api/version"                          # {"version":"0.3.14"}
```

*A mirror of `ollama/ollama:0.3.14` with no build step, and `/api/version` reporting `0.3.14`, were
observed in the 2026-09-14 baseline. The mirror mechanism
(a `crane copy` of the amd64 image into the shared repository) is verified on Homepage_CloudRun
(2026-11-18 representative run).* The model you pulled in Task 2 is still listed by
`/api/tags` — it lives in the bucket, not the image.

#### Explore further

- With `application_version = "latest"` the tag is reused, so you cannot tell from the tag what is running. Read the image **digest** from the revision instead (`gcloud run revisions describe <rev> --project="$PROJECT" --region="$REGION" --format="value(status.imageDigest)"`).
- Re-apply with the *same* version: no new revision is created.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the form does not warn. Both are embedded in every resource name; a change creates a brand-new service and buckets and orphans or destroys the old ones — including the models bucket and every model in it.
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check rejects names that are too long.
- A tag that does not exist on Docker Hub fails the mirror step, and the service keeps the previous image.
- The models bucket is named after the **tenant** prefix, not the service name. Two Ollama deployments with different `application_name`s in the same tenant would both try to own `<tenant-prefix>-models`.
- Newer Ollama releases can change the on-disk model format or API; pin a version you have tested rather than leaving `latest` in production.

#### Revert

Restore `application_display_name = "Ollama LLM Server"` and the default `description`. Keep the
pinned `application_version` or set it back to `"latest"` (one more mirror and revision).

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size the Ollama instance for the model you serve, choose between a warm instance
> and scale-to-zero, and roll out safely with traffic splitting.

**You will:** raise CPU/memory for a bigger model · try scale-to-zero and see the cold start ·
tag and split traffic between revisions · see which runtime fields are live in this wrapper.
**Time:** 30–40 min · **Cost:** yes — the default already keeps one 4 vCPU / 8 GiB instance alive
around the clock; raising the size raises that cost · **Prerequisites:** a model pulled (Task 2).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set false to provision storage and IAM without deploying the container. |
| `cpu_limit` | `"4000m"` | Yes | CPU limit per container instance. 3B models: '4000m'; 7B models: '8000m'. Cloud Run max is '8'. (e.g., '8000m') |
| `memory_limit` | `"8Gi"` | Yes | Memory limit per container instance. 3B models: '8Gi'; 7B models: '16Gi'. (e.g., '16Gi') |
| `min_instance_count` | `1` | Yes | Minimum instances. Set to 1 to avoid cold-start model-loading latency on each request. Set to 0 for cost savings at the expense of a 60–120 s cold start. |
| `cpu_always_allocated` | `false` | Yes | Keep CPU between requests (instance-based billing). Needed for work the app does without a request: schedulers, queue workers, timed jobs. Default `false`: CPU only while a request is served, which costs less. |
| `max_instance_count` | `1` | Yes | Maximum number of concurrently running instances. (e.g., 1) |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment. Use 'gen2' for NFS and GCS Fuse support. |
| `timeout_seconds` | `3600` | Yes | Maximum request duration in seconds. Increase for long inference requests. Valid range: 0–3600. (e.g., 3600) |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version. Use 'http1' for standard HTTP/1.1. (e.g., 'http1') |
| `traffic_split` | `[]` | Yes | Traffic allocation across Cloud Run revisions for canary deployments. Leave empty to send all traffic to the latest revision. |
| `enable_image_mirroring` | `true` | Yes | Mirror the Ollama image to Artifact Registry before deployment to avoid Docker Hub rate limits. Not shown in the form: this setting has no effect; the module decides whether the image is copied. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Cloud Run service resource. |

**How the sizing reaches the container.** `cpu_limit` and `memory_limit` are passed to the
Ollama configuration, which hands them to the foundation as the container's limits. The
foundation's own `container_resources` is declared in this wrapper but hidden in Group 0 and not
passed on, so it does nothing. `enable_image_mirroring` is also inert: the wrapper always passes
`true`. There is no `cpu_always_allocated` on this form, so CPU is **request-based** — allocated
while a request (a generation, a pull) is in flight and throttled between requests. That suits
Ollama, whose work happens inside requests; `OLLAMA_KEEP_ALIVE=24h` keeps a loaded model in
memory between them.

#### Step 1 — Configure

```hcl
cpu_limit           = "8000m"    # 8 vCPU — the module's guidance for 7B models
memory_limit        = "16Gi"     # model weights must fit in memory with headroom
max_instance_count  = 1          # keep one instance; see "Watch out for"
timeout_seconds     = 3600       # long generations; the maximum Cloud Run allows
service_labels      = { tier = "inference" }
service_annotations = { "lab/owner" = "<your-email>" }
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. The new instance mounts the same
bucket, so models already pulled are still there. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
in_vpc "curl -sS $SERVICE_URL/api/tags"
```

Expected: `cpu: 8000m` (or `'8'`), `memory: 16Gi`, `minScale: '1'`, `maxScale: '1'`,
`timeoutSeconds: 3600`, your label and annotation, and the Task 2 model still listed.
*Verified on `App_CloudRun`, Group 4; not
re-run on Ollama.*

#### Explore further

- **Scale to zero.** Set `min_instance_count = 0`, wait 20 minutes with no traffic, then time a
  generation with `in_vpc "time curl -sS $SERVICE_URL/api/generate -d '…'"`. The first request
  starts an instance and loads the model from the GCS mount; the module's text estimates 60–120
  seconds. *Not measured on this module.*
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
  each tag gets its own URL (`https://canary---...run.app`), internal like the main one. Entries
  that do not sum to 100, or a REVISION entry without `revision`, fail the plan. A canary is a good
  way to try a new `application_version` against the same model store.
- Try `min_instance_count = 3` with `max_instance_count = 2` to see the plan-time validation.

#### Watch out for

- **Memory must hold the model.** A model larger than the free memory fails to load or gets the
  instance killed and restarted. Ollama's library page lists each model's size; leave headroom.
  Cloud Run also ties memory to CPU (8 vCPU needs at least 4 GiB; 32 GiB is the ceiling).
- **More than one instance means more than one copy of every loaded model** in memory, and every
  instance shares one bucket. Pulls are best made with a single instance; concurrent pulls into the
  same model store from several instances were not tested.
- **Scale-to-zero drops loaded models.** Each cold start re-reads the weights over GCS Fuse.
- `execution_environment` must stay `gen2` for the GCS Fuse mount. The plan-time gen2 check reads
  only the `gcs_volumes` you pass, not the module's own models mount, so `gen1` is not refused at
  plan time (*code only*).
- `container_protocol` has nothing to gain here: Ollama speaks HTTP/1.1. Keep `http1`.
- `container_port` (Group 0) is inert; the port, 11434, comes from the Ollama configuration.

#### Revert

```hcl
cpu_limit           = "4000m"
memory_limit        = "8Gi"
min_instance_count  = 1
max_instance_count  = 1
timeout_seconds     = 3600
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Reverting creates one more revision.

---

### Lab 5 — Ingress, IAP, Cloud Armor & VPC Service Controls (Group 5)

> **Objective:** decide who can reach an API that has no authentication of its own, and see
> exactly what each access setting would expose.

**You will:** read the internal ingress back and prove the boundary from both sides · see what
`ingress_settings = "all"` would expose and why nothing in this module stops it · read how IAP and
the Cloud Armor load balancer change who can call Ollama · turn on audit logging and request a
VPC-SC perimeter, reading back whether it was really created.
**Time:** 30–40 min · **Cost:** yes if you enable the load balancer (forwarding rules, a global IP,
the Cloud Armor policy) or detailed audit logs (log volume) · **Prerequisites / external setup:**
IAP needs an OAuth consent screen (a brand, which cannot be deleted); VPC-SC needs a GCP
**organisation**, org-level Access Context Manager rights and a non-empty `admin_ip_ranges`. In
RAD-managed projects the VPC-SC fields are hidden.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"internal"` | Yes | Traffic sources permitted to reach the Cloud Run service. Keep 'internal' (default) so only services within the same VPC can call the Ollama API — setting 'all' exposes the unauthenticated inference endpoint to the public internet. Enable IAP alongside 'all' if external access is required. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Outbound traffic routing through VPC. Use 'PRIVATE_RANGES_ONLY' unless all egress must go via VPC. |
| `enable_iap` | `false` | **No** | Enable Identity-Aware Proxy for Google identity authentication. Required when ingress_settings is 'all' to prevent unauthenticated public access to the Ollama inference API. |
| `iap_authorized_users` | `[]` | Yes | Users granted access through IAP. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. (e.g., ['group:ai-team@example.com']) |
| `enable_vpc_sc` | `false` | Yes | Enable VPC Service Controls perimeter enforcement. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. |
| `vpc_sc_dry_run` | `true` | Yes | Log VPC-SC violations without blocking. Set false to actively enforce. |
| `organization_id` | `""` | Yes | GCP Organization ID for VPC-SC Access Context Manager policy. |
| `enable_audit_logging` | `false` | **No** | Enable detailed Cloud Audit Logs for all supported GCP services. |
| `admin_ip_ranges` | `[]` | Yes | IP CIDR ranges permitted for administrative access. (e.g., ['203.0.113.0/24']) |
| `enable_cloud_armor` | `false` | **No** | Enable Cloud Armor WAF fronted by a Global HTTPS Load Balancer. |
| `application_domains` | `[]` | Yes | Custom domain names to associate with the Cloud Armor Load Balancer. (e.g., ['ollama.example.com']) |
| `enable_cdn` | `false` | Yes | Enable Cloud CDN on the Global HTTPS Load Balancer. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Cloud SQL Auth Proxy socket mount path. **Inert here:** the wrapper hard-wires `enable_cloudsql_volume = false`, so nothing is mounted at this path. |

**Ollama has no login.** Whoever reaches port 11434 can list, pull and delete models and run
inference on your bill. On Cloud Run the only things standing between a caller and the API are
**ingress** and, optionally, **IAP**. The variable texts say IAP is "required" with `all`, but
**this wrapper enforces nothing**: unlike Ollama_GKE, it has no plan-time check, so
`ingress_settings = "all"` without IAP, or `enable_cloud_armor = true` without IAP, publishes the
API to the internet (*code only — read from the wrapper; no Ollama_CloudRun `validation.tf`
exists*).

#### Step 1 — Configure

Keep the access settings as they are and change only the low-risk ones first:

```hcl
ingress_settings     = "internal"            # the default — keep it
vpc_egress_setting   = "PRIVATE_RANGES_ONLY" # Ollama's own outbound; model pulls go to the internet
enable_audit_logging = true
enable_vpc_sc        = true
vpc_sc_dry_run       = true                  # observe, never enforce on first enable
vpc_cidr_ranges      = ["10.0.0.0/8"]
admin_ip_ranges      = ["<your-admin-cidr>"] # VPC-SC skips when empty
# organization_id    = "<your-org-id>"       # required if the project sits under a folder
```

#### Step 2 — Apply

**Update** (~3–5 min). In a project without an organisation, or folder-nested without
`organization_id`, the log shows `WARNING: VPC Service Controls skipped — …` and no perimeter is
created; the apply still succeeds.

#### Step 3 — Verify

```bash
# 1. The boundary, from outside and from inside
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # internal
curl -s -o /dev/null -w "outside: %{http_code}\n" "$SERVICE_URL/api/tags"    # 404
in_vpc "curl -s -o /dev/null -w 'inside: %{http_code}' $SERVICE_URL/api/tags"   # inside: 200

# 2. Audit logging is real
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# expect allServices with ADMIN_READ, DATA_READ, DATA_WRITE, plus secretmanager and cloudkms entries

# 3. Did a perimeter actually get created?
gcloud access-context-manager policies list --organization="<your-org-id>" 2>/dev/null
gcloud access-context-manager perimeters list --policy="<policy-id>" 2>/dev/null | grep -i "$PROJECT"
```

*Internal ingress → `404 Page not found` from outside was verified on `App_CloudRun`, Group 15, and observed on this module in the
2026-09-14 baseline. Audit logging and the VPC-SC skip were verified on `App_CloudRun`, Group 18;
not re-run on Ollama.* Compare with the deployment's outputs: `vpc_sc_enabled`,
`vpc_sc_perimeter_name`, `vpc_sc_dry_run_mode`, `audit_logging_enabled`. When VPC-SC was skipped,
`vpc_sc_enabled = false` and the perimeter name is empty **even though you set
`enable_vpc_sc = true`** — trust the output and the perimeter list, not the input.

#### Explore further

- **IAP (external setup).** With a consent screen in place, `ingress_settings = "all"`,
  `enable_iap = true` and `iap_authorized_users = ["<your-email>"]` turn on Cloud Run's built-in
  IAP and **remove** the `allUsers` invoker grant. Submitting `enable_iap = true` with no users, or
  in a project with no OAuth brand, fails at plan and changes nothing. *Both guards verified on
  `App_CloudRun`, Group 16; IAP itself is external setup and was not enabled there.* The catch for
  Ollama: its callers are programs, not browsers. Every caller — including those inside the VPC —
  then needs an authorised identity and token, so IAP is a fit only if your client applications can
  present one.
- **Cloud Armor load balancer.** `enable_cloud_armor = true` creates a global HTTPS load
  balancer with a WAF policy and a `<ip-dashed>.nip.io` certificate, and switches ingress to
  `internal-and-cloud-load-balancing`. *Verified on `App_CloudRun`, Group 17.* For Ollama that
  makes the API **public through the load balancer**; the WAF filters attack patterns, not
  callers. Only combine it with IAP, or with `admin_ip_ranges` and your own deny rules.
  `enable_cdn = true` without Cloud Armor fails at plan; CDN adds nothing for an inference API.
- **What `all` alone would do.** `ingress_settings = "all"` keeps `allUsers` as invoker, so the
  `run.app` URL answers anyone on the internet. Do not apply it outside a throwaway project; if you
  do, revert at once.
- `vpc_egress_setting = "ALL_TRAFFIC"` routes Ollama's own outbound traffic (including model
  downloads) through the VPC and its Cloud NAT. It does not change who can call Ollama.

#### Watch out for

- **Callers need `ALL_TRAFFIC` egress, not Ollama.** A client service in the same project that
  keeps the default `PRIVATE_RANGES_ONLY` reaches the `run.app` name over the internet and gets the
  internal-ingress 404. Set `ALL_TRAFFIC` on the **caller** (as `in_vpc` does).
- `vpc_sc_dry_run = false` on first enable can block Cloud Build, deployments and the running app
  at once if any identity or IP is missing from the access levels.
- `enable_iap` and `enable_cloud_armor` are not update-safe: they replace access bindings and
  create or destroy the load balancer.

#### Revert

```hcl
ingress_settings     = "internal"
vpc_egress_setting   = "PRIVATE_RANGES_ONLY"
enable_iap           = false
enable_cloud_armor   = false
enable_cdn           = false
enable_vpc_sc        = false
enable_audit_logging = false
admin_ip_ranges      = []
```

---

### Lab 6 — Environment Variables & Secrets (Group 6)

> **Objective:** deliver configuration and credentials to the container the right way, and see the module protect a credential you put in the wrong place.

**You will:** add plain environment variables · reference an existing Secret Manager secret · watch a credential-named plain variable get converted into a secret · add a custom service annotation and service labels.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** create one secret (Step 1).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Additional plain-text environment variables injected into the container. OLLAMA_MODELS, OLLAMA_HOST, and OLLAMA_KEEP_ALIVE are set automatically. (e.g., &#123; OLLAMA_NUM_PARALLEL = "2" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of env var name to secret name. (e.g., &#123; API_KEY = "ollama-api-key" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after secret creation before proceeding. Valid range: 0–300. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets in Secret Manager. (e.g., '2592000s' for 30 days) |
| `enable_auto_password_rotation` | `false` | Yes | Deploy automated password rotation. Not applicable for Ollama (no database). |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after password rotation before restarting the service. (e.g., 90) |

#### Step 1 — Configure

Create the secret the service will reference (a user-managed replica in your region, which satisfies location-restricting org policies):

```bash
printf 'lab-demo-value' | gcloud secrets create lab-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Then set:

```hcl
environment_variables = {
  OLLAMA_NUM_PARALLEL = "2"                  # plain Ollama setting: parallel requests per model
  LAB_PASSWORD        = "not-a-real-secret"  # credential-named: will be moved into Secret Manager
}
secret_environment_variables = { API_KEY = "lab-api-key" }               # existing secret by NAME
service_annotations          = { "lab.example.com/owner" = "platform-team" }  # NOT run.googleapis.com/*
service_labels               = { tier = "inference" }
secret_propagation_delay     = 45
```

#### Step 2 — Apply

**Update**. Creates one new secret for `LAB_PASSWORD`, IAM grants on both secrets, and a new revision (~3 min).

#### Step 3 — Verify

```bash
# Plain vs secret-backed variables on the live revision
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A4 -E "OLLAMA_|LAB_PASSWORD|API_KEY"
# expect OLLAMA_NUM_PARALLEL and the three module OLLAMA_* values plain;
# LAB_PASSWORD and API_KEY with valueFrom.secretKeyRef

# The secret the module created for LAB_PASSWORD
gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())"

# The service account was granted access to your secret
gcloud secrets get-iam-policy lab-api-key --project="$PROJECT" --format="table(bindings.role,bindings.members)"

# Annotation and labels
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(metadata.annotations,metadata.labels)" | grep -E "lab.example.com|tier"
```

`LAB_PASSWORD`'s value no longer appears anywhere in the service description — only a secret
reference does. *Verified on `App_CloudRun`,
Group 5; not re-run on Ollama.* Ollama ignores `API_KEY` and `LAB_PASSWORD` — it has no setting
that reads them; they only demonstrate the mechanism. `OLLAMA_NUM_PARALLEL` is a real Ollama server
setting.

**What Ollama reads.** The module sets `OLLAMA_MODELS`, `OLLAMA_HOST` and `OLLAMA_KEEP_ALIVE`; your
`environment_variables` are merged over them, so a key with the same name **replaces** the
module's value. Do not override `OLLAMA_MODELS` (models would land on the instance's in-memory
disk and vanish) or `OLLAMA_HOST` (the port must stay 11434). `OLLAMA_KEEP_ALIVE` is safe to
change — for example `"5m"` to unload idle models sooner.

**Password rotation does not apply.** `enable_auto_password_rotation` rotates a Cloud SQL user's
password, and there is no database: submitting `true` fails the plan with *"enable_auto_password_rotation
= true requires database_type to be set to a valid database engine (not "NONE")."*
`rotation_propagation_delay_sec` is only read by that rotation. *The guard is in the foundation's
`validation.tf`; "no database" on Cloud Run is verified on `App_CloudRun`.*

#### Explore further

- Reference a secret that does not exist (`{ MISSING = "no-such-secret" }`) and read the failure — referenced secrets must exist before deployment.
- Change `secret_rotation_period` to `"604800s"` (7 days) and check the module-created secret with `gcloud secrets describe <the LAB_PASSWORD secret> --project="$PROJECT" --format="yaml(rotation,topics)"`. Try `"604800"` without the `s` to see the plan-time format check.
- Name a variable `SMTP_PASSWORD_SECRET_NAME`: names like `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` and `*_PUBLIC_KEY` are deliberately left as plain text.

#### Watch out for

- A `run.googleapis.com/…` key in `service_annotations` fails the apply — those are system annotations.
- Secret values are read at **instance start**; adding a new secret version does not reach running instances until a new instance starts.
- `secret_rotation_period` only schedules a notification; nothing is rotated.

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** see what the foundation's backup job does on Ollama, which has no database, and
> protect what does matter — the models bucket.

**You will:** find the files backup job and confirm it has no schedule · learn what an import
does here · understand what is worth protecting in an Ollama deployment.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `""` | Yes | Cron expression for the backup of the models, for example `0 3 * * *`. Empty, the default, makes no backup. The models can be downloaded again; switch it on when you made your own. |
| `backup_retention_days` | `7` | Yes | Days to retain backup files. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | For a new site only: restore the models, once, from the files/ folder of this deployment's backups bucket. Put the copy of an earlier backup there first. |
| `backup_source` | `"gcs"` | **No** | Source system for backup import. |
| `backup_format` | `"sql"` | Yes | Format of the backup file. |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

**What applies here.** With `database_type = "NONE"` the foundation finds no Cloud SQL instance, so
it creates no `$SERVICE-db-export` job. Because this site has a bucket of its own (the models
bucket), it creates the job `$SERVICE-files-export` instead, which copies the files of that bucket
into `files/models/` of the backups bucket; there is no `backups/backup-<time>.tar.gz` archive.
Nothing starts the job: `backup_schedule` is `""` here, so there is no scheduler. Setting a schedule
creates `$SERVICE-backup-schedule`, and every model is then stored twice. The foundation still
creates the `gcs-$SERVICE-backups` bucket, empty until the job runs, and `backup_retention_days` has
nothing to remove on this site: the backup job removes archives older than that many days, and a
site with only buckets has none; the running copy in `files/` is never pruned. `enable_backup_import
= true` is no longer refused at plan time (the end of Step 3 says what it does here);
`backup_source`, `backup_file` and `backup_format` are only read by an import.

#### Step 1 — Configure

```hcl
backup_retention_days = 21          # how long the backup job keeps archives (this site has none)
```

#### Step 2 — Apply

**Update**. Only the backup job's retention setting changes; the
service is not touched. ~2 minutes.

#### Step 3 — Verify

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~db-export"   # nothing
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-files-export"   # one job
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep "$SERVICE"           # nothing (backup_schedule is "")
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Do not submit `enable_backup_import = true` on this running site. Before the files backup existed
the plan refused it (*"enable_backup_import = true requires database_type to be set to a valid
database engine (not "NONE")."*); now the update creates the job `$SERVICE-files-import` and runs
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
(`App_CloudRun/files_backup.tf` and its two scripts); not run on Ollama. "No database" on Cloud Run
is verified on `App_CloudRun`.*

**Protecting Ollama.** The only state is the model store, and every model in it can be pulled
again from the Ollama registry. Two things are worth doing:

1. **Record what you serve.** Keep the list of model names and tags (`/api/tags`) with your
   configuration, and pin `application_version` (Lab 3), so a rebuild reproduces the same setup.
2. **Copy custom models.** If you created models with `/api/create` (a Modelfile on top of a base
   model), they exist only in the bucket. Copy the store elsewhere:

   ```bash
   gcloud storage cp -r "gs://$MODELS_BUCKET/ollama" "gs://<your-archive-bucket>/ollama-$(date +%Y%m%d)/"
   ```

   *Code only.*

#### Watch out for

- The models bucket is created with `force_destroy = true`: **deleting the deployment deletes every
  model in it** (Task 6).
- Leave `backup_schedule` empty unless you want a second copy of every model: a schedule starts
  `$SERVICE-files-export`, which copies the models bucket into the backups bucket.

#### Revert

```hcl
backup_retention_days = 7
```

---

### Lab 8 — CI/CD & GitHub Integration (Group 8)

> **Objective:** switch Binary Authorization on for the service, see what it does and does not do, and understand what the GitHub-driven build and Cloud Deploy pipeline would mean for a module that never builds an image.

**You will:** enable Binary Authorization and read the setting back from the service and its siblings · see a plan-time guard on the Cloud Deploy toggles · *(external)* connect a GitHub repository and build on push · *(external)* promote a release through dev → staging → prod.
**Time:** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Cost:** none (Cloud Deploy stages add services) · **Prerequisites / external setup:** **[External setup required]** for CI/CD only — a GitHub repository you control and either a Personal Access Token (scopes `repo`, `admin:repo_hook`) or a Cloud Build GitHub App installation ID. Binary Authorization needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Enable a Cloud Build trigger for automated builds on GitHub pushes. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository. (e.g., 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Yes | GitHub Personal Access Token for Cloud Build authentication. |
| `github_app_installation_id` | `""` | Yes | Cloud Build GitHub App installation ID, alternative to github_token. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced Cloud Build trigger configuration. |
| `enable_cloud_deploy` | `false` | **No** | Switch CI/CD to a managed Cloud Deploy pipeline with promotion stages. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered promotion stages for the Cloud Deploy pipeline. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image and lets Cloud Run check images against the project's Binary Authorization policy. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the policy requires attestations. The policy belongs to the whole project and is set in Services_GCP (binauthz_evaluation_mode). |

#### Step 1 — Configure

Binary Authorization (no external setup):

```hcl
enable_binary_authorization = true
```

This wrapper hides `binauthz_evaluation_mode` in Group 0 and does not pass it on, so you cannot
choose the mode here; the policy uses the foundation's default.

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

*Binary Authorization and the CI/CD guards were verified on `App_CloudRun`, Group 8; not re-run on Ollama. The digest
path Binary Authorization needs for a **mirrored** image was not exercised on Homepage_CloudRun
(2026-11-18 representative run), where Binary Authorization was disabled on the test platform.*

**CI/CD on a prebuilt module.** Ollama is deployed from the mirrored upstream image; there is no
source in this module to build. A trigger builds whatever your repository contains, so it only
makes sense if your repository holds a Dockerfile built `FROM ollama/ollama:<tag>` (for example to
bake models into the image). *Code only on Ollama.*

#### Explore further

- **Guard rail.** Submit `enable_cloud_deploy = true` without `enable_cicd_trigger`: it fails at plan with an explicit message.
- **Cloud Deploy** *(external)*: with the trigger working, set `enable_cloud_deploy = true`. Inspect `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` and the stage services `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. Promotion into `prod` waits for approval (`require_approval = true`). Each stage is a separate Ollama service, but every stage mounts the **same** models bucket (its name has no stage component) — *code only*.

#### Watch out for

- **This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations; that is set in `Services_GCP` (`binauthz_evaluation_mode`) and counts for the whole project, rollbacks included.
- Cloud Deploy is a **second code path**: each stage has its own service and jobs. A Cloud Deploy prebuilt deployment mirrors its image like the direct path.
- The GitHub token is needed only for the first connection; it is then kept in Secret Manager.

#### Revert

Set `enable_binary_authorization = false` (and `enable_cicd_trigger = false`, `enable_cloud_deploy = false` if you set them). The service drops its policy reference; the trigger and pipeline are removed. The attestor and the signing key belong to the whole project and are not removed.

---

### Lab 9 — Initialisation Jobs & Custom SQL (Group 9)

> **Objective:** replace the module's model-pull job with your own initialisation job, add a
> scheduled job, and see why custom SQL scripts are refused.

**You will:** supply an initialisation job that pulls two models into the store · add a nightly
job that refreshes them · read both back · see the plan refuse custom SQL.
**Time:** 25–30 min · **Cost:** low (job runs; each job instance is billed while it runs) ·
**Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Run custom SQL scripts from GCS against the database. Not applicable for Ollama. |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing SQL scripts. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket for SQL scripts. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as root database user. |
| `initialization_jobs` | `[]` | Yes | Cloud Run jobs to execute once during or after deployment. Jobs you add run alongside the built-in ones; a job with the same name replaces the built-in one. |
| `cron_jobs` | `[]` | Yes | Recurring scheduled tasks deployed as Cloud Run jobs triggered by Cloud Scheduler. |

**How jobs work in this module.** With `initialization_jobs` empty, the Ollama configuration
adds one job, `model-pull`, but **only** when `default_model` is set (Lab 19). Your own
`initialization_jobs` run next to it; only a job that is itself named `model-pull` replaces it. Jobs use the Ollama image unless you set `image`. On Cloud Run they
receive the service's plain environment (so `OLLAMA_MODELS` is already set — the examples restate
it for clarity), but they mount **only** the volumes they name, so a job that writes models must
list `mount_gcs_volumes = ["ollama-models"]` or it writes to its own throwaway disk. The `ollama` binary is the only
useful tool in the image: it has no `curl`, `wget` or `python3`, and its `/bin/sh` is dash, so
`set -o pipefail` and bash-only syntax fail. `custom_sql_scripts_*` need a database and do nothing
here.

#### Step 1 — Configure

```hcl
initialization_jobs = [{
  name              = "lab-pull"
  description       = "Pull two models into the GCS model store"
  command           = ["/bin/sh", "-c"]
  args              = ["ollama serve & P=$!; until ollama list >/dev/null 2>&1; do sleep 2; done; ollama pull qwen2.5:0.5b && ollama pull all-minilm; S=$?; kill $P; exit $S"]
  env_vars          = { OLLAMA_MODELS = "/mnt/gcs/ollama/models", OLLAMA_HOST = "127.0.0.1:11434" }
  mount_gcs_volumes = ["ollama-models"]
  cpu_limit         = "2000m"
  memory_limit      = "4Gi"
  timeout_seconds   = 1800
  execute_on_apply  = true      # run it during this apply
}]
cron_jobs = [{
  name              = "lab-refresh"
  schedule          = "0 3 * * *"     # 03:00 UTC daily: re-pull to pick up updated tags
  command           = ["/bin/sh", "-c"]
  args              = ["ollama serve & P=$!; until ollama list >/dev/null 2>&1; do sleep 2; done; ollama pull qwen2.5:0.5b; S=$?; kill $P; exit $S"]
  env_vars          = { OLLAMA_MODELS = "/mnt/gcs/ollama/models", OLLAMA_HOST = "127.0.0.1:11434" }
  mount_gcs_volumes = ["ollama-models"]
  memory_limit      = "2Gi"
  timeout_seconds   = 1800
}]
```

#### Step 2 — Apply

**Update**. Creates the `lab-pull` job and runs it during the apply (the apply waits for it), and
creates the `lab-refresh` job with a Cloud Scheduler trigger. ~5–10 minutes, most of it the
download.

#### Step 3 — Verify

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
gcloud run jobs executions list --job="$SERVICE-lab-pull" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount)"
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep lab-refresh
in_vpc "curl -sS $SERVICE_URL/api/tags"          # both models listed
```

The service lists models it did not pull itself because it reads the same bucket.
*Module-supplied and caller-supplied jobs, `execute_on_apply` and cron jobs were verified on
`Odoo_CloudRun` and `App_CloudRun`, Groups 6–7; this Ollama job is code only.
The `ollama list` readiness loop is the one the fixed `model-pull` script uses, verified end to end
in the 2026-09-14 baseline.*

Then submit `enable_custom_sql_scripts = true` and read the plan error: *"enable_custom_sql_scripts
= true requires database_type to be set to a valid database engine (not "NONE")."*

#### Explore further

- Run the scheduled job now instead of waiting: `gcloud scheduler jobs run <the lab-refresh scheduler name> --project="$PROJECT" --location="$REGION"`, then read its execution with `gcloud run jobs executions list`.
- Read a failed execution's logs: `gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-lab-pull\"" --project="$PROJECT" --limit=50 --format="value(textPayload)"`.

#### Watch out for

- **Do not name a job of your own `model-pull`.** It would replace the automatic one.
- **Cloud Run jobs have a 512 MiB / 1 vCPU floor.** Keep every job at or above it.
- A job that never stops the background `ollama serve` runs until its timeout and is reported as
  failed — always `kill` it, as above.
- Several jobs pulling into the store at once (or a job pulling while the service also pulls) was
  not tested; schedule them apart.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

The jobs and scheduler are removed; the models they pulled stay in the bucket. Delete one with
`in_vpc "curl -sS -X DELETE $SERVICE_URL/api/delete -d '{\"model\":\"all-minilm\"}'"`.

---

### Lab 11 — Cloud Storage & NFS (Group 11)

> **Objective:** read back the models bucket and its GCS Fuse mount, prove a pulled model survives
> a new revision, and add a bucket and a second mount without losing the models mount.

**You will:** inspect the bucket and the mount · do a write–restart–read on the model store · add
a bucket and a second mount the safe way · learn two settings to be careful with.
**Time:** 25 min · **Cost:** small (bucket storage) · **Prerequisites / external setup:** a model
pulled (Task 2). The two CMEK options create a KMS key ring and keys; they were not exercised.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Provision GCS buckets defined in storage_buckets. The models bucket is always created. **Not so — see below:** `false` also skips the models bucket. |
| `storage_buckets` | `[]` | **No** | Additional GCS buckets to provision. The Ollama models bucket is always created automatically. |
| `enable_nfs` | `false` | **No** | Provision and mount a shared network folder (NFS) into the container. Not required for Ollama (uses GCS). |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path where the NFS volume is mounted. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |
| `gcs_volumes` | `[]` | **No** | Additional GCS buckets to mount as filesystem volumes. The Ollama models bucket is always appended. |
| `manage_storage_kms_iam` | `false` | **No** | Create a CMEK KMS key for GCS encryption. |
| `enable_artifact_registry_cmek` | `false` | **No** | Enable CMEK encryption for Artifact Registry. |

**Where Ollama keeps its state.** One bucket, `<tenant-prefix>-models`, created by the module with
`force_destroy = true`, no versioning and uniform bucket-level access, mounted read-write at
`/mnt/gcs` (mount options `implicit-dirs`, `metadata-cache-ttl-secs=60`). Ollama writes models to
`OLLAMA_MODELS=/mnt/gcs/ollama/models` as content-addressed blob files plus small manifests — whole
files, written once, which is the kind of workload GCS Fuse handles well. Everything else in the
container is temporary.

**Two settings to know.**

- `gcs_volumes`: your entries are **added** to the models mount. The name `ollama-models` belongs to
  the module: an entry of yours with that name is ignored, so use another name. *Read from the
  code.*
- `create_cloud_storage = false` skips **every** module bucket, the models bucket included, while
  the service still mounts it by name — the revision would fail to start (*code only*). Keep it
  `true`.

#### Step 1 — Configure

```hcl
storage_buckets = [
  { name_suffix = "modelfiles" },                               # a new bucket: gcs-<service>-modelfiles
]
gcs_volumes = [
  # A new read-only mount; bucket_name empty = derived from the storage_buckets entry "modelfiles"
  { name = "modelfiles", bucket_name = "", mount_path = "/mnt/modelfiles", readonly = true },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-modelfiles` and rolls a new revision with both volumes. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep -E "${PREFIX}"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|readOnly"
# expect $MODELS_BUCKET at /mnt/gcs and gcs-$SERVICE-modelfiles at /mnt/modelfiles (read-only)
```

**Write–restart–read on the model store.** Force a new revision and confirm the model is still
there without pulling it again:

```bash
gcloud storage ls "gs://$MODELS_BUCKET/ollama/models/manifests/" -r | head
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
in_vpc "curl -sS $SERVICE_URL/api/tags"          # the Task 2 model is still listed
```

(The next **Update** removes the `LAB_RESTART` variable again; that is harmless.) *Module-supplied
GCS volumes and a write–restart–read were verified on `Odoo_CloudRun`, Group 11; on this module the 2026-09-14
baseline observed the pulled model listed by `/api/tags` from the bucket.*

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://$MODELS_BUCKET" --format="value(default_kms_key)"`.

#### Watch out for

- **Deleting the deployment deletes every model** (`force_destroy = true`).
- Removing an entry from `storage_buckets` deletes that bucket and its contents.
- `enable_nfs` adds nothing for Ollama: nothing points at the share unless you also move
  `OLLAMA_MODELS`, which was not tested. It also needs the shared NFS VM.
- The models bucket's `public_access_prevention` is `inherited`, not `enforced`: it is private
  unless an organisation or project policy, or someone, grants public access. Do not.

#### Revert

```hcl
storage_buckets = []
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-modelfiles` and returns to the module's own models mount.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** understand Ollama's "no database" configuration and the plan-time guards that keep
> it consistent.

**You will:** confirm there is no database, no socket and no database job · see the foundation's
guards refuse database features · learn why `database_type` must stay `NONE`.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Set to 'NONE' for Ollama — no database is provisioned. |
| `database_password_length` | `32` | **No** | Length of the generated database password. Not used by Ollama (no database). Valid range: 16–64. WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |

**What applies here.** `database_type = "NONE"` is the only option the form offers. With it, the
foundation looks for no Cloud SQL instance, creates no database, user, password secret or
`db-create`/`db-init` job, and the wrapper hard-wires `enable_cloudsql_volume = false`, so there is
no `/cloudsql` socket. `database_password_length` is read only when a password is generated, so it
is inert. The `db_*_env_var_name` aliases (Group 0) are passed to the foundation but have no
database values to expose.

#### Step 1 — Configure

Nothing to change. Optionally submit `enable_auto_password_rotation = true` (Group 6) to see a
guard fire.

#### Step 2 — Apply

None needed for the read-back. A guard check fails at plan and changes nothing.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.metadata.annotations)" | grep -i cloudsql      # nothing
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -E "DB_|PASSWORD"
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~db-"   # nothing
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"    # nothing app-owned
```

Expect no Cloud SQL annotation, no database jobs and no database secret. The foundation may still
inject empty or placeholder `DB_*` variables; Ollama does not read them. *Verified on
`App_CloudRun` with `database_type = "NONE"`
and `enable_cloudsql_volume = false`; not re-run on Ollama.*

#### Watch out for

- Do not try to "add" a database by changing `database_type`: the form allows only `NONE`, and
  Ollama has nothing that would use one.
- The guards that refuse `enable_custom_sql_scripts` and
  `enable_auto_password_rotation` with `NONE` (Labs 6, 9) are the same foundation checks.

#### Revert

Nothing to revert.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** read and tune Ollama's probes, see why the uptime check cannot exist on an internal
> service, and add your own metric alert.

**You will:** inspect the live probes and change one · request an uptime check and see none
created · add a request-latency alert · learn which fields in this group are inert.
**Time:** 20 min · **Cost:** small (alert policy) · **Prerequisites:** `support_users` (Lab 2) if
you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe_config` | see `variables.tf` | Yes | Cloud Run startup probe configuration. Ollama needs a longer initial delay to load models from GCS. |
| `health_check_config` | see `variables.tf` | Yes | Cloud Run liveness probe configuration. |
| `uptime_check_config` | see `variables.tf` | **No** | Google Cloud Monitoring uptime check configuration. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |
| `startup_probe` | see `variables.tf` | Yes | Startup probe forwarded to Ollama_Common config. Ollama's / endpoint responds once the server is ready. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe forwarded to Ollama_Common config. |
| `max_images_to_retain` | `7` | Yes | Maximum number of container images to keep in Artifact Registry. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | Automatically delete untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which container images are eligible for deletion. Set to 0 to disable.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

**Which probe fields are live.** `startup_probe` and `liveness_probe` go to the Ollama configuration,
which the foundation reads for the revision's probes: both are HTTP `GET /` on port 11434, which
Ollama answers with `Ollama is running` as soon as the server is up — it does not wait for a model.
The startup probe allows 30 s + 20 × 15 s; the liveness probe checks every 30 s after 60 s.
`startup_probe_config` and `health_check_config` are declared too but not read for this module.
`max_images_to_retain`, `delete_untagged_images` and `image_retention_days` apply only to an
inline Artifact Registry; on a Services_GCP foundation the shared registry owns its cleanup policy
and these do nothing.

#### Step 1 — Configure

```hcl
liveness_probe = {
  enabled = true, type = "HTTP", path = "/api/version"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
uptime_check_config = { enabled = true, path = "/" }
alert_policies = [{
  name               = "ollama-slow-requests"
  metric_type        = "run.googleapis.com/request_latencies"
  comparison         = "COMPARISON_GT"
  threshold_value    = 60000           # ms — a generation slower than a minute
  duration_seconds   = 300
  aggregation_period = "300s"
  per_series_aligner = "ALIGN_PERCENTILE_99"
}]
```

#### Step 2 — Apply

Rolls a new revision for the probe change and creates your alert policy. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E -A6 "startupProbe|livenessProbe" | grep -E "Probe|path:|periodSeconds|initialDelaySeconds|port:"
gcloud monitoring uptime list-configs --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"   # nothing
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: the liveness probe on `/api/version` every 60 s; **no uptime check**; a policy
`$SERVICE-ollama-slow-requests`. The foundation creates an uptime check only for an endpoint the
internet can reach — the `run.app` URL with `ingress_settings = "all"`, or a load balancer — and
only when at least one instance stays warm. An internal service gets none, by design. *Probe
wiring through the module configuration, the uptime-check rules and `per_series_aligner` were
verified on `App_CloudRun` and
`Odoo_CloudRun`; not re-run on Ollama.*

#### Explore further

- Watch for a failing probe in the revision's logs: `gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"probe\"" --project="$PROJECT" --limit=20 --format="value(timestamp,textPayload)"`.
- Edit `startup_probe_config` and watch nothing change on the revision — confirming which fields are live.
- To monitor an internal Ollama, alert on the **callers'** errors, or on `run.googleapis.com/container/instance_count` dropping to zero.

#### Watch out for

- Keep probes on a cheap path (`/` or `/api/version`). Never probe `/api/generate` or `/api/chat`:
  that would run inference on every probe.
- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself.
- For `run.googleapis.com/request_latencies` (a distribution metric) use a percentile
  `per_series_aligner`, as above.

#### Revert

```hcl
liveness_probe = {
  enabled = true, type = "HTTP", path = "/"
  initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 19 — Module settings (Group 19)

> **Objective:** pull a model into the store during the apply with `default_model`, give the job
> enough time, and prove the model reached the bucket and the server.

**You will:** set `default_model` and watch the `model-pull` job run during the apply · read its
log and the bucket back · run one inference against the pulled model · see how a slow pull is
bounded.
**Time:** 20–40 min, depending on the model size · **Cost:** small (bucket storage; the job runs
at the service's CPU and memory while it downloads) · **Prerequisites / external setup:** none —
the job downloads from the Ollama model registry over the internet.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `default_model` | `""` | Yes | Ollama model to pull on first deployment. Stored in GCS and loaded on startup. Leave empty to skip auto-pull. Common values: 'llama3.2:3b' (fast, ~2 GB), 'mistral' (7B, ~4 GB), 'llama3:8b' (8B, ~5 GB). (e.g., 'llama3.2:3b') |
| `model_pull_timeout_seconds` | `3600` | Yes | Timeout in seconds for the model-pull initialisation job. Large models can take 10–30 minutes on first pull. Valid range: 300–7200. (e.g., 3600) |

**What these settings do.** With `default_model` non-empty (and `initialization_jobs` empty — a
custom list replaces this job, Lab 9), the Ollama configuration adds a Cloud Run job
`$SERVICE-model-pull` that runs **during the apply** (`execute_on_apply = true`, up to two
retries). It runs the module's `model-pull.sh` with the Ollama image: it starts `ollama serve` in
the background, waits until `ollama list` answers, runs `ollama pull <default_model>` into
`/mnt/gcs/ollama/models` on the models mount, and stops the server. The job gets the same
`cpu_limit` and `memory_limit` as the service and a task timeout of `model_pull_timeout_seconds`
(300–7200, checked at plan time). The apply waits for the job and fails if it fails. Changing
`default_model` on a running deployment changes the job, so it runs again on that **Update**;
models pulled earlier stay in the bucket.

#### Step 1 — Configure

```hcl
default_model              = "qwen2.5:0.5b"   # about 400 MB — quick to pull on CPU
model_pull_timeout_seconds = 1200
```

#### Step 2 — Apply

**Update**. Creates `$SERVICE-model-pull` and runs it; the deployment log shows `Executing Job:`
and `✓ Job completed successfully`. A small model takes a minute or two; a 7B model several
minutes or more.

#### Step 3 — Verify

```bash
gcloud run jobs executions list --job="$SERVICE-model-pull" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,status.succeededCount,status.failedCount,status.completionTime)"
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-model-pull\"" \
  --project="$PROJECT" --limit=50 --order=asc --format="value(textPayload)" \
  | grep -E "Ollama is ready|Pulling model|Pull complete|Done|ERROR"
gcloud storage ls "gs://$MODELS_BUCKET/ollama/models/manifests/registry.ollama.ai/library/"
in_vpc "curl -sS $SERVICE_URL/api/tags; echo; curl -sS $SERVICE_URL/api/generate -d '{\"model\":\"qwen2.5:0.5b\",\"prompt\":\"Say OK\",\"stream\":false}'"
```

Expect one succeeded execution; `Ollama is ready (attempt N)`, `Pulling model: qwen2.5:0.5b`,
`Pull complete. Stopping server...` and `Done.` in the log; a `qwen2.5` manifest directory in the
bucket; and the model in `/api/tags` with a generation answering. *The fixed `model-pull` job was
verified end to end on both variants in the 2026-09-14 baseline: the job completed 1/1 in 48 s (that time is from the GKE variant), and `/api/tags` listed
`qwen2.5:0.5b` (397,821,319 bytes, `Q4_K_M`) — on this Cloud Run variant pulled into its own
bucket.*

#### Explore further

- Pull a model the service cannot hold: set a larger `default_model` than `memory_limit` allows.
  The **pull** succeeds (it only downloads), but a generation against it fails or restarts the
  instance. Pulling and serving are sized separately in your head, even though the job and the
  service share one size here.
- Set `model_pull_timeout_seconds = 300` with a multi-gigabyte model: the job is stopped at the
  task timeout, retried twice, and the apply fails. *Code only.*

#### Watch out for

- **The job runs again whenever its definition changes** — a new `default_model`, timeout, CPU or
  memory. Re-pulling a model already in the store is fast (only missing layers download).
- `default_model` pulls **one** model. For several, use `initialization_jobs` (Lab 9), which
  replaces this job.
- The job inherits the service's size: with the default 4 vCPU / 8 GiB it is well above Cloud
  Run's 1 vCPU / 512 MiB job floor, but lowering `cpu_limit` or `memory_limit` lowers it too.
- Before the round-171 fix this job failed every time (dash rejected `set -o pipefail`, and the
  image has no `curl`). If you copy the script into your own job, keep it POSIX `sh` and probe
  readiness with `ollama list`.

#### Revert

```hcl
default_model              = ""
model_pull_timeout_seconds = 3600
```

The job is removed; the pulled model stays in the bucket (delete it with `/api/delete`, Lab 9).

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the service and its revisions** (each deploy creates an immutable
   revision; traffic shifts to the newest healthy one):

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION"
   gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
   ```

2. **Scale and size** by changing `cpu_limit`, `memory_limit` and the instance counts and clicking
   **Update** on the deployment details page — the module owns the service spec, so a manual
   `gcloud` edit would be reverted on the next apply. See Lab 4.

3. **Update Ollama** by changing `application_version` via **Update**; the new tag is mirrored and
   a new revision rolls out against the same model store. See Lab 3.

4. **Manage models** through the API, from inside the VPC:

   ```bash
   in_vpc "curl -sS $SERVICE_URL/api/tags"                                              # list
   in_vpc "curl -sS $SERVICE_URL/api/pull -d '{\"model\":\"<name:tag>\",\"stream\":false}'"   # add
   in_vpc "curl -sS -X DELETE $SERVICE_URL/api/delete -d '{\"model\":\"<name:tag>\"}'"        # remove
   gcloud storage du -s "gs://$MODELS_BUCKET"                                           # store size
   ```

   Or let the module pull one model during the apply (`default_model`, Lab 19).

5. **Jobs.** `gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"`
   shows `model-pull` (if `default_model` is set), `files-export` (Lab 7) and any jobs you added (Lab 9). A job with
   `execute_on_apply = true` re-runs on an **Update** only when its definition changes; run it by
   hand with `gcloud run jobs execute "$SERVICE-model-pull" --project="$PROJECT" --region="$REGION" --wait`.

6. **Point your applications at it.** Give each client the `api_url` output (for clients using
   Ollama's API) or `api_url` + `/v1` (Ollama's OpenAI-compatible endpoint). Each client must run in
   the same VPC with **all** egress routed through it (`ALL_TRAFFIC`), or it gets a 404.

7. **Mind regional quotas.** The default keeps one 4 vCPU / 8 GiB instance up 24/7, which holds
   Cloud Run CPU and memory quota. Scale down with `min_instance_count = 0` through **Update**;
   never use `gcloud run services update --scaling=0`, which pins the service to zero instances
   permanently while still reporting `Ready`.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from the CLI or the Logs Explorer:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # the model-pull job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-model-pull\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Ollama logs one `[GIN]` line per API request (status, latency, path) and logs model loads.
   Logs Explorer filters:
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` and
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.

2. **Monitoring** — open the Cloud Run dashboard for the service and review request count, request
   latency (generations are long; P99 in tens of seconds is normal on CPU), instance count, and CPU
   / memory utilisation. Memory stays high while a model is loaded (`OLLAMA_KEEP_ALIVE=24h`). The
   module creates CPU and memory alert policies when monitoring is configured (`support_users` or
   `alert_policies`). There is **no uptime check** on the default internal service (Lab 14).

3. **Audit trail** — with `enable_audit_logging = true` (Lab 5), data-access entries appear under
   **Logging → Logs Explorer** with `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Task 5 — Troubleshoot & debug [Manual]

- **404 from your workstation or from a client app:** that is the internal ingress, not a fault.
  The title `404 Page not found` identifies it. Call from inside the VPC, and give the **caller**
  `ALL_TRAFFIC` egress (Lab 5).
- **Revision unhealthy / service won't serve:** the probes call `GET /` on port 11434, which Ollama
  answers as soon as its server starts. Read the revision logs for the startup error:
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **`/api/tags` empty after a restart / models vanished:** check the revision still mounts
  `$MODELS_BUCKET` at `/mnt/gcs`. An `OLLAMA_MODELS` override in `environment_variables` moves the store (Lab 6).
- **`model-pull` job failed:** list executions and read the failed one's log:
  ```bash
  gcloud run jobs executions list --job="$SERVICE-model-pull" --project="$PROJECT" --region="$REGION"
  ```
  `ERROR: Ollama failed to start after 30 attempts` means the local server never answered
  `ollama list`; a stop at exactly `model_pull_timeout_seconds` means the download is too slow for
  the timeout; a registry error usually means a misspelt model name or tag.
- **Generation fails, instance restarts, or `memory limit exceeded`:** the model does not fit in
  `memory_limit`. Use a smaller or more heavily quantised model, or raise memory (Lab 4).
- **Very slow first answer:** the model is loading from GCS into memory (and on scale-to-zero, an
  instance is starting first). Later requests are faster while the model stays loaded.
- **Image mirror failed:** a non-existent `application_version` tag fails the mirror step; read the
  Cloud Build log under Cloud Build → History.
- **`Quota exceeded` / 503 with no logs on cold start:** regional Cloud Run CPU or memory quota is
  exhausted; scale other services down with `min_instance_count = 0` and wait a few minutes.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Cloud Run service, its jobs, and the buckets, **including the models bucket and every model in it** (it is created with `force_destroy = true`). Resources owned by **Services_GCP** (the VPC, the shared registry) are managed separately and are not removed here.

Feature labs and this guide can leave things behind that the module does not own — remove them yourself:

| Left behind by | What | How to remove |
|---|---|---|
| Prerequisites (`in_vpc`) | The helper job `ollama-lab-client` | `gcloud run jobs delete ollama-lab-client --project="$PROJECT" --region="$REGION"` |
| Lab 6 | Secret `lab-api-key` you created | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 7 | A copy of the model store in your archive bucket | `gcloud storage rm -r "gs://<your-archive-bucket>/ollama-…"` |
| Lab 5 | The OAuth brand / consent screen (IAP) | cannot be deleted; harmless |
| Lab 5 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 5 | A VPC-SC access policy reused from the organisation | org-owned; not removed |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them. In this wrapper only the module
metadata, the two identity variables and the five `db_*_env_var_name` aliases are passed to the
foundation. **Every other variable below is declared but not passed on — it is inert whatever its
description says** (`requires_services`, `shared_users` and `technical_support_users` are read by
the platform, not by Terraform). The wrapper instead hard-wires `container_image_source =
"prebuilt"`, `enable_image_mirroring = true`, `enable_cloudsql_volume = false` and Redis off.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | GCP services enabled or consumed by this module. |
| `credit_cost` | `175` | **No** | Number of platform credits consumed when this module is deployed. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create resources. (e.g., `rad-module-creator@<your-project-id>.iam.gserviceaccount.com`) |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts (discovery scripts, image mirroring, NFS setup, etc.). Required for cross-project deployments where the Terraform runner does not have direct project permissions. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `db_host_env_var_name` | `""` | Yes | Extra env var for the host — on Cloud Run this is the instance's **private IP**, not the socket path. |
| `db_user_env_var_name` | `""` | Yes | Extra env var for the user. |
| `db_name_env_var_name` | `""` | Yes | Extra env var for the database name. |
| `db_port_env_var_name` | `""` | Yes | Extra env var for the port. |
| `service_url_env_var_name` | `""` | Yes | **Inert** (not passed on). |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for the Binary Authorization policy. Use 'ALWAYS_ALLOW' (default) for initial setup, 'REQUIRE_ATTESTATION' to enforce signed images, or 'ALWAYS_DENY' for lockdown. Only used when enable_binary_authorization is true and Services_GCP has not pre-configured the policy. Not referenced — setting this variable has no effect on deployment in this application module. |
| `max_revisions_to_retain` | `7` | Yes | Maximum number of Cloud Run revisions to keep after each deployment. Not referenced — setting this variable has no effect on deployment in this application module. |
| `additional_containers` | `[]` | Yes | In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). Use for sidecars the app must reach over a non-HTTP/loopback protocol that Cloud Run service-to-service cannot carry, e.g. a MongoDB the app connects to at 127.0.0.1:27017. The main (ingress) container starts after every sidecar whose startup_tcp_port is set. mount_nfs mounts the shared Filestore volume (requires enable_nfs=true) at nfs_mount_path, e.g. for a database data dir. Example: [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | **Inert** (not passed on). |
| `application_database_name` | `"crappdb"` | Yes | **Inert.** No database. |
| `application_database_user` | `"crappuser"` | Yes | **Inert.** No database. |
| `application_description` | see `variables.tf` | Yes | **Inert.** Its default still describes the foundation's sample app; the live field is `description` (Group 3). |
| `container_build_config` | see `variables.tf` | Yes | Dockerfile path/content, context, `build_args`, target repo, `base_image` for the custom build. |
| `container_image` | `""` | Yes | **Inert.** The image, `ollama/ollama`, comes from the Ollama configuration. |
| `container_image_source` | `"prebuilt"` | Yes | Determines how the container image is sourced. INERT IN THIS MODULE, and the default now says so: main.tf pins container_image_source = 'prebuilt' with enable_image_mirroring = true and container_build_config = &#123; enabled = false }, so the Foundation always MIRRORS ollama/ollama:&lt;application_version> and never builds. Setting this variable changes nothing. It previously defaulted to 'custom', which described behaviour that never happens - measured in campaign an earlier test, the Cloud Run apply ran mirror_image with Source: ollama/ollama:0.3.14 and no build step at all, and both variants ended up on the same mirrored digest. The pin is deliberate and correct (Ollama ships a large vendor image and the module's Dockerfile adds nothing), but note that Ollama_Common/scripts/Dockerfile is therefore DEAD CODE carrying a trap: it hardcodes FROM ollama/ollama:latest with no build ARG and build_args = &#123;}, so if anyone ever un-pins this to 'custom', a deployment pinned to a specific version would build from :latest and push it to the version tag. |
| `container_port` | `11434` | Yes | **Inert.** The port, 11434, comes from the Ollama configuration. |
| `container_resources` | see `variables.tf` | Yes | **Inert.** Size the container with `cpu_limit` and `memory_limit` (Group 4). |
| `db_password_env_var_name` | `""` | Yes | Extra env var holding the password (same secret as `DB_PASSWORD`). |
| `enable_cloudsql_volume` | `true` | Yes | **Inert.** The wrapper passes `false`; there is no database. |
| `enable_mysql_plugins` | `false` | Yes | Same as above for MySQL plugins. |
| `enable_postgres_extensions` | `false` | Yes | Validation only when deploying `App_CloudRun` directly — extensions are installed only when a wrapper module supplies them. |
| `enable_redis` | `false` | Yes | **Inert.** The wrapper passes `false` and empty Redis settings. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for an initialization or database setup job execution to finish before it aborts. Bounds the provisioners that run jobs via `gcloud run jobs execute --wait`, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own task timeout times (max_retries + 1), plus a margin. |
| `module_writable_secret_ids` | `{}` | Yes | Secret Manager secret IDs where the workload SA needs secretVersionAdder (write) access. Set by app modules whose post-install hooks write values back to SM. Leave empty when deploying standalone. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install in the application database after provisioning. Requires enable_mysql_plugins = true and a MySQL database_type. Common plugins: 'audit_log' (audit logging for compliance), 'validate_password' (password strength enforcement). Verify plugin availability for your specific MySQL version in Cloud SQL before enabling. Not referenced — the plugin list is derived from the application module configuration (local.selected_module.mysql_plugins) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `network_name` | `""` | Yes | **Inert** (not passed on); the foundation discovers the `Services_GCP` network. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | **Inert** (not passed on). |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database after provisioning via a Cloud Run job. Requires enable_postgres_extensions = true and a PostgreSQL database_type. Common extensions: 'postgis' (geospatial), 'uuid-ossp' (UUID generation), 'pg_trgm' (trigram text search), 'pgcrypto' (cryptographic functions). Not referenced — the extension list is derived from the application module configuration (local.selected_module.postgres_extensions) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `prereq_subnet_cidr_override` | `""` | **No** | Primary subnet CIDR of the **inline** VPC (standalone mode only). Empty = a unique /24 derived per deployment. Ignored on a `Services_GCP` foundation, so this lab does not change it. |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |
| `redis_host` | `""` | Yes | **Inert** (Redis is hard-wired off). |
| `redis_port` | `"6379"` | Yes | **Inert** (Redis is hard-wired off). |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for an inline instance (standalone only). |
| `sql_instance_name` | `""` | **No** | Target a specific instance instead of discovery. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Ollama as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, bump `application_version` and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size CPU/memory for the model you serve, choose between a warm instance and scale-to-zero, and split traffic between revisions |
| Lab 5 — Ingress, IAP, Cloud Armor & VPC Service Controls | Decide who can reach the unauthenticated API: keep it internal, see what `all` would expose, put IAP or a load balancer in front, and request a VPC-SC perimeter |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | See what the backup job copies when there is no database, and how to protect the models bucket |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization for the mirrored image and read the policy back; understand what CI/CD means for a module with no build |
| Lab 9 — Initialisation Jobs & Custom SQL | Replace the model-pull job with your own initialisation job, add a scheduled job, and see why custom SQL is refused |
| Lab 11 — Cloud Storage & NFS | Read back the models bucket and its mount, prove a pulled model survives a new revision, and learn why adding a GCS volume drops the models mount |
| Lab 12 — Database Backend | Understand Ollama's "no database" configuration and the plan-time guards that keep it consistent |
| Lab 14 — Observability & Health | Read and tune Ollama's probes, see why the default uptime check cannot exist on an internal service, and add a custom alert policy |
| Lab 19 — Module settings | Pull a model during the apply with `default_model`, size the job's timeout, and prove the model reached the bucket |
