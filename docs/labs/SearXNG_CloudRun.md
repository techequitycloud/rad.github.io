---
title: "SearXNG on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy SearXNG on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# SearXNG on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/SearXNG_CloudRun)**

## Overview


**Estimated time:** core path (Tasks 1–2) about 25–35 minutes, most of it waiting for the image
build; each feature lab 10–40 minutes; every lab end to end about 6–7 hours.

SearXNG is a self-hosted metasearch engine: it forwards a query to many public search engines and
returns the merged results without profiling the person searching. The **SearXNG on Cloud Run**
module deploys it as a single Cloud Run v2 service (gen2) listening on port 8080. It has **no
database and no storage bucket** (`database_type = "NONE"`, `storage_buckets = []` in the shared
configuration) and creates exactly one secret, `SEARXNG_SECRET`, a 32-character random key that
SearXNG uses to sign its cookies and image-proxy URLs.

The image is always **built**, not pulled: a short Dockerfile `FROM searxng/searxng` adds a RAD
settings override (`settings.rad.yml`) and an entrypoint wrapper. At start-up the wrapper writes
the real secret into the settings file, turns on the **JSON and CSV output formats** next to the
HTML page, sets the bot-detection limiter from `enable_limiter` (off by default), points SearXNG
at Redis when one is configured, and then hands over to the stock entrypoint. The JSON API is why
the module exists — internal callers such as an n8n workflow query it — and the stock image ships
it disabled. Everything else — networking, identity, security and monitoring — comes from the
App_CloudRun foundation.

The wrapper fixes scaling: the service **always scales to zero** (`min_instance_count` is hard-set
to `0` in the wrapper) and runs at most `max_instance_count` instances (default 3), with
request-based CPU billing.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not
SearXNG's search-engine settings. It is many labs in one: everyone deploys and verifies a
baseline, then you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including a
  search through the HTML page and through the JSON API. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Three groups (7, 9 and 12) are about a SQL
  database this app does not have; those labs explain what the settings do here instead.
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
| Task 1 | 1 | Deploy SearXNG with defaults, run a search through the HTML page and the JSON API, and find every resource it created | 25–35 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run SearXNG as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Pin `application_version` to a SearXNG release and trace the new image and revision it produces | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory and the instance ceiling, see why the image must stay `custom`, and split traffic between revisions | 30–40 min | No | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL, choose how outbound calls to search engines leave, and put Google sign-in in front of an app with no login | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | See why the database-backup settings have nothing to act on here, and what there is to keep instead | 10 min | No | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Learn why custom SQL has nothing to run against here, and what the NFS discovery settings in this group would select | 10 min | No | None |
| [Lab 10](#lab-10--cloud-armor--cdn-group-10) | 10 | Front SearXNG with a global HTTPS load balancer, a WAF and CDN on a nip.io hostname, and watch an XSS probe get blocked | 30–40 min | **Yes** (load balancer, policy) | None (custom domain optional: needs DNS) |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Add a bucket and a GCS Fuse mount to a stateless app, and see what a revision change keeps and loses | 20 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Confirm from the running service that SearXNG has no database, and what the remaining database setting does | 10 min | No | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own chained initialization jobs and a scheduled job that queries SearXNG's JSON API | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read the live probes, learn which health path works from outside Cloud Run, and add a request-volume alert | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Point SearXNG at Redis, read the Valkey endpoint the wrapper writes, and switch on the bot-detection limiter | 20–30 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives


By the end of this lab you will be able to:

- Deploy SearXNG from the RAD platform, query it through both the HTML page and the JSON API,
  and locate every resource the module provisions.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, secret or policy back.
- Explain why the image must be built rather than pulled, and when to turn on the limiter.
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

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-gcp-project-id>"
export REGION="us-central1"          # the region you deploy into
```

The module names the service `<application_name><tenant_id><8-character hash>` (for example
`searxngdemo1a2b3c4d`). Task 1 sets `SERVICE`, `SERVICE_URL` and `SECRET` (the `SEARXNG_SECRET`
secret).

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]


1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **SearXNG (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform creates the `SEARXNG_SECRET` secret, builds the image with Cloud Build (the
   upstream `searxng/searxng` image plus the RAD settings override and entrypoint), and starts
   the service. There is no database, no bucket and no initialization job, so a first deploy is
   mostly the image build: roughly **10–20 minutes**, longer if `Services_GCP` has to be
   provisioned first.

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~searxng" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~searxng AND name~-key" --format="value(name.basename())" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "Secret: $SECRET"
   ```

The baseline with defaults: 1 vCPU / 512 MiB, **scale to zero** (fixed by the wrapper) with up to
three instances, request-based CPU billing (`cpu_always_allocated = false`), gen2, public ingress
(`ingress_settings = "all"`), no Cloud SQL, no NFS, no Redis, no bucket, and the limiter **off**.
SearXNG has no login of any kind, so anyone with the URL can search through your instance and
call its JSON API until you restrict it (Lab 5) or turn the limiter on (Lab 21).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]


1. Confirm the service is serving:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"          # expect 200 (the search page)
   curl -s "$SERVICE_URL/healthz" | grep -o "<title>[^<]*</title>"    # Google's 404 page, NOT the app
   ```

   The startup and liveness probes call `/healthz` **inside** the instance, where SearXNG answers
   it. From outside, Cloud Run's front end answers `/healthz` itself with Google's
   `Error 404 (Not Found)!!1` page and the request never reaches the container — measured on this
   module in the baseline run. Use `/` for any check you make from outside.

2. **Search through the HTML page and the JSON API.** Open `$SERVICE_URL` in a browser and search
   for anything. Then call the API the module exists to serve:

   ```bash
   curl -s "$SERVICE_URL/search?q=google+cloud+run&format=json" \
     | python3 -c "import json,sys; d=json.load(sys.stdin); print(len(d['results']), 'results'); print(d['results'][0]['url'])"
   curl -s -o /dev/null -w "csv: %{http_code}\n" "$SERVICE_URL/search?q=test&format=csv"   # expect 200
   ```

   A number of results and a URL is the pass. A **403** on `format=json` means the service is
   running the stock image, not the RAD build — see Lab 4. There is no first-run account and no
   admin password: SearXNG has none.

3. Check what the wrapper told the container and that the override is in place:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']; c=s['spec']['containers'][0]; \
   print({e['name']: e.get('value', '<secret>') for e in c['env'] if e['name'].startswith(('SEARXNG','ENABLE_REDIS','REDIS','INSTANCE','AUTOCOMPLETE'))}); \
   print('port', c['ports'][0]['containerPort']); print({k: v for k, v in s['metadata']['annotations'].items() if 'Scale' in k or 'throttling' in k})"
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
     | grep -i "searxng-rad-entrypoint" | head
   ```

   Expected: `SEARXNG_BIND_ADDRESS = 0.0.0.0:8080`, `SEARXNG_SECRET` as a secret reference,
   `SEARXNG_LIMITER = false`, empty `SEARXNG_LIMITER_PASS_IPS` and
   `SEARXNG_LIMITER_TRUSTED_PROXIES`, `ENABLE_REDIS = false`, `INSTANCE_NAME = SearXNG`; port
   `8080`; `maxScale` `3` and no `minScale` (zero); `cpu-throttling` `true`. With the limiter and
   Redis off the entrypoint logs nothing of its own, so an empty second command is normal; Lab 21
   makes it log.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> SearXNG as its own least-privilege service account inside a shared project.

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
resource_labels              = { environment = "lab", team = "search" } # lowercase keys/values
dedicated_service_account_id = "searxng-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: searxng-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~searxng-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud secrets describe "$SECRET" --project="$PROJECT" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# SearXNG still starts under the new identity (it must read SEARXNG_SECRET to boot)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
```

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- Read the secret's IAM policy to see the per-secret grant:
  `gcloud secrets get-iam-policy "$SECRET" --project="$PROJECT"`.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves SearXNG back to the shared account.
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

> **Objective:** pin SearXNG to a known release and trace a version change through to a new
> image and revision.

**You will:** set `application_version` to a SearXNG image tag · watch a new build and revision
roll out · confirm which name must never change.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** a SearXNG image tag that
exists on Docker Hub (`searxng/searxng`); pick one from the project's tag list.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"searxng"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and Secret Manager secrets. Must be lowercase and contain no spaces. (e.g., 'searxng') |
| `application_version` | `"latest"` | Yes | SearXNG release to run, as an exact tag of its image. 'latest' means the tested release '2026.12.26-34c191342', so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. |

`application_version` reaches the build as the `APP_VERSION` build argument, and the Dockerfile
uses it in its first line (`FROM searxng/searxng:${APP_VERSION}`), so the version you choose is the
SearXNG release you run. The display name and description (`display_name`, `description`) are
hidden Appendix variables that this wrapper never forwards to the foundation; they change nothing
on the service.

#### Step 1 — Configure

```hcl
application_version = "<a-searxng-tag>"   # e.g. a dated tag from searxng/searxng on Docker Hub
```

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build (~3–5 min) and creates a new
revision. Nothing is destroyed.

#### Step 3 — Verify

```bash
# The image the revision runs, and the build that produced it
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# The running SearXNG reports its version on its /config endpoint
curl -s "$SERVICE_URL/config" | python3 -c "import json,sys; print(json.load(sys.stdin).get('version'))"
```

Expected: an image tagged with your version (or its digest), a new revision, and `/config`
reporting the matching SearXNG version. The JSON API must still return results (Task 2): the
override is re-applied on every build. Version-driven rebuilds are verified on
Odoo_CloudRun; the `/config` read-back was not measured on this module.

#### Explore further

- Re-apply with `application_version = "latest"`: it means the tested release
  `2026.12.26-34c191342`, and the image is tagged with that release. A rebuild reuses the tag, so
  to tell two builds apart read the image **digest** from the revision
  (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the
  form does not warn. Both are embedded in every resource name; a change creates a brand-new
  service and secret and orphans or destroys the old ones.
- **A rebuild of the same tag does not always reach the running service.** In the baseline run a
  rebuilt `latest` image left the service on the old digest until a new revision was forced. If
  `/config` still shows the old version, force one (Lab 11's `LAB_RESTART` trick).
- SearXNG renames settings between releases; the override in this module is small
  (`use_default_settings: true` plus secret, limiter and formats), but read the release notes
  before jumping several versions.

#### Revert

Set `application_version = "latest"` and apply, or keep the pinned tag.

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size SearXNG for its traffic, understand why its image must be built, and roll out
> safely with traffic splitting.

**You will:** raise CPU/memory and the instance ceiling · read back what the wrapper fixes and what
it lets you change · see what `container_image_source = "prebuilt"` would cost · tag and split
traffic between revisions.
**Time:** 30–40 min · **Cost:** none at idle — the service still scales to zero · **Prerequisites:**
none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only without deploying the SearXNG container. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. 'custom' (the default) builds from SearXNG_Common/scripts/Dockerfile, which is the ONLY delivery mechanism for settings.rad.yml -- the override that enables the JSON/CSV output formats, makes the limiter controllable from enable_limiter, and injects $SEARXNG_SECRET. 'prebuilt' deploys the stock searxng/searxng image, which ships json/csv DISABLED and the limiter unconditionally ON, so every API request returns HTTP 403 while the HTML UI keeps working, and enable_limiter/limiter_pass_ips have no effect; choose it only if you do not need the REST API. (e.g., 'custom' or 'prebuilt') |
| `container_image` | `""` | Yes | Full URI of the container image to deploy. Leave blank to use the default SearXNG image. Override when deploying a custom or mirrored image. (e.g., 'us-docker.pkg.dev/my-project/my-repo/searxng:latest') |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. Cloud Run Gen2 with always-on CPU requires at least 1 CPU; increase for higher traffic. (e.g., '1000m', '2000m') |
| `memory_limit` | `"512Mi"` | Yes | Memory limit allocated to each container instance. SearXNG requires at least 256Mi; 512Mi is recommended. (e.g., '512Mi', '1Gi') |
| `cpu_always_allocated` | `false` | Yes | When true, CPU is allocated at all times (cpu_idle=false, instance-based billing). Defaulted to false (request-based billing): SearXNG is a stateless search proxy with no in-process background work, so CPU is only needed while serving a request. |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for faster startup and improved networking. |
| `timeout_seconds` | `60` | Yes | Maximum duration in seconds that Cloud Run allows for a single request to complete before returning a 504 timeout. Valid range: 0–3600. (e.g., 60) |
| `max_instance_count` | `3` | Yes | Maximum number of Cloud Run instances to scale to. Acts as a cost ceiling and limits concurrent search capacity. (e.g., 3, 10) |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Cloud Run service resource. |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for HTTP/1.1 or 'h2c' for HTTP/2 cleartext. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path for the Cloud SQL Auth Proxy Unix socket. Not used by SearXNG. |

What is live here, read from the wrapper: `cpu_limit`, `memory_limit` and `max_instance_count`
reach the service through the shared configuration; the instance **minimum is fixed at 0** by the
wrapper, and the `min_instance_count` Appendix variable is not used at all. SearXNG does all its
work inside a request (it fans the query out to the engines and merges the answers), so there is no
background work for request-based CPU to starve, which is why `cpu_always_allocated` defaults to
`false`.

#### Step 1 — Configure

```hcl
cpu_limit            = "2000m"   # 2 vCPU: more parallel engine requests per query
memory_limit         = "1Gi"
max_instance_count   = 5         # more concurrent searches before requests queue
timeout_seconds      = 120       # slow upstream engines
service_labels       = { tier = "search" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/search?q=test&format=json"
```

Expected: `cpu: 2000m` (or `'2'`), `memory: 1Gi`, `maxScale: '5'`, **no `minScale`** (still zero),
`cpu-throttling: 'true'`, `timeoutSeconds: 120`, plus your label and annotation. After a quiet
period the first search pays a cold start; later ones do not. Resizing and labels are verified on
Odoo_CloudRun.

#### Explore further

- **Why `custom` matters (read, do not apply).** `container_image_source = "prebuilt"` deploys the
  stock `searxng/searxng` image without the RAD override. In the baseline run, before the default
  was fixed, exactly that configuration served the HTML page and HTML search normally while
  `format=json` and `format=csv` returned **403**. `enable_limiter` and `limiter_pass_ips` also
  stop doing anything, because the stock image never reads them. Keep `custom`.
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

#### Watch out for

- You cannot keep an instance warm on this module: there is no form field that reaches the
  service's minimum. Every search after about 15 idle minutes pays a cold start.
- `container_port` (Appendix) must stay 8080: the wrapper sets `SEARXNG_BIND_ADDRESS =
  0.0.0.0:8080`, so SearXNG listens there whatever the port says.
- More instances are safe without Redis while the limiter is off, because SearXNG keeps nothing
  between requests. With the limiter on, every instance shares its counters through Redis
  (Lab 21).

#### Revert

```hcl
cpu_limit           = "1000m"
memory_limit        = "512Mi"
max_instance_count  = 3
timeout_seconds     = 60
traffic_split       = []
service_labels      = {}
service_annotations = {}
```

Reverting creates one more revision.

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach SearXNG's `run.app` URL, decide how its outbound
> calls to search engines leave, and require a Google sign-in before anyone can search.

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
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy to require Google identity authentication before accessing SearXNG. Recommended for internal or organisation-only deployments. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access through IAP. Only applies when enable_iap is true. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. Only applies when enable_iap is true. (e.g., ['group:engineering@example.com']) |

#### Step 1 — Configure

Start with ingress (no external setup). `internal` is the natural setting for a SearXNG that only
serves server-to-server callers inside the VPC:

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
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/` returns 200. Ingress and IAP behaviour
are verified on Odoo_CloudRun.

#### Explore further

- **Egress.** SearXNG's whole job is outbound HTTPS to public search engines. With the default
  `PRIVATE_RANGES_ONLY`, only private-range traffic enters the VPC and those calls leave Cloud Run
  directly. `ALL_TRAFFIC` routes them through the VPC and Cloud NAT instead (the baseline run
  confirmed Cloud NAT was present and searches returned results), which gives the searches a
  NAT address. Apply it and confirm a JSON search still returns results.
- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` now
  returns **403**, while a browser signed in as an authorised user reaches the search page.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`. IAP suits people using the HTML page; a
  server-to-server caller of the JSON API would then need an identity token.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave SearXNG reachable by
  nobody.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission **or** a path the front end
  owns, such as `/healthz`; SearXNG's own 404 page = wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.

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
| `environment_variables` | see `variables.tf` | Yes | Plain-text environment variables injected into the Cloud Run revision at runtime. Use for SearXNG configuration such as instance name, autocomplete provider, or custom settings. (e.g., &#123; INSTANCE_NAME = "My SearXNG", AUTOCOMPLETE = "google" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. (e.g., &#123; EXTRA_SECRET = "my-searxng-secret" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created before proceeding. Allows Secret Manager global replication to complete. Valid range: 0–300. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. (e.g., '2592000s' for 30 days) |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated password rotation job. Not applicable to SearXNG — leave false. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a secret rotation event before restarting the service. (e.g., 90) |

`enable_auto_password_rotation` and `rotation_propagation_delay_sec` sit in this group but rotate
the **database** password, which this app does not have. The rotation job is created only when the
foundation finds a database for the app, so on SearXNG they change nothing; leave them at their
defaults. The secret this app does have, `SEARXNG_SECRET`, is generated once and never rotated by
the module.

#### Step 1 — Configure

Create the secret the service will reference (a user-managed replica in your region, which satisfies location-restricting org policies):

```bash
printf 'lab-demo-value' | gcloud secrets create lab-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Then set:

```hcl
environment_variables = {
  INSTANCE_NAME        = "SearXNG"         # restate the module defaults: this map REPLACES them
  AUTOCOMPLETE         = ""
  SEARXNG_BIND_ADDRESS = "0.0.0.0:8080"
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

#### Explore further

- Reference a secret that does not exist (`{ MISSING = "no-such-secret" }`) and read the failure — referenced secrets must exist before deployment.
- Change `secret_rotation_period` to `"604800s"` (7 days) and check `gcloud secrets describe "$SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"`. Try `"604800"` without the `s` to see the plan-time format check.
- Name a variable `SMTP_PASSWORD_SECRET_NAME`: names like `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` and `*_PUBLIC_KEY` are deliberately left as plain text.

#### Watch out for

- A `run.googleapis.com/…` key in `service_annotations` fails the apply — those are system annotations.
- Secret values are read at **instance start**; adding a new secret version does not reach running instances until a new instance starts.
- `secret_rotation_period` only schedules a notification; nothing rotates `SEARXNG_SECRET`. If you
  ever replace it, existing preference cookies and image-proxy links stop validating.
- Verified on App_CloudRun (plain and secret variables, the automatic move into Secret Manager, labels and annotations).

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** understand what the backup settings do for an app with no database, and what
> there is to keep instead.

**You will:** confirm no backup scheduler or export job exists · read why an import is not a
useful thing to request here · note the two things worth keeping for a SearXNG deployment.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated backup jobs. SearXNG is stateless; this schedule applies only if backups are configured separately. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. |
| `enable_backup_import` | `false` | **No** | Triggers a one-time import job during deployment. Not typically used for SearXNG. |
| `backup_source` | `"gcs"` | **No** | Source system for backup import. Use 'gcs' or 'gdrive'. |
| `backup_format` | `"sql"` | Yes | Format of the backup file to import. (e.g., 'sql', 'tar', 'gz') |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

What these do here, read from the code:

- The foundation's backup scheduler and export job back up a **Cloud SQL database**. The shared
  configuration fixes `database_type = "NONE"`, so the foundation looks for no database for this app
  and creates neither. `backup_schedule` therefore changes nothing. `backup_retention_days` has
  nothing to act on: it is not a bucket lifecycle rule but the age after which a backup job removes
  its own archives, and this site has no backup job. The foundation still creates the
  `gcs-$SERVICE-backups` bucket for every deployment; nothing writes to it.
- **Do not set `enable_backup_import = true`.** On a database-less module that has no folder on
  the shared disk and no bucket of its own, as here, the foundation normally
  refuses an import at plan time, but that check reads the foundation's own `database_type` input,
  which this wrapper does not forward — so here the check sees the foundation default (`POSTGRES`)
  and does not fire. What the apply would then do was not measured. There is no database to
  import into in any case.

#### Step 1 — Configure

Nothing to configure. Read the backup machinery back instead.

#### Step 2 — Apply

No apply.

#### Step 3 — Verify

```bash
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" --format="value(name)" | grep "$SERVICE" || echo "no scheduler jobs"
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"
# expect no …-backup-schedule scheduler job and no …-db-export job
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)" 2>/dev/null   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

The absence of the backup jobs with `database_type = "NONE"` is *code only* on this module — read
the list commands above rather than trusting this sentence. The database backup path itself is
verified on App_CloudRun.

#### Explore further

- What there is to keep for SearXNG: the **image** (Artifact Registry keeps every build;
  `application_version` names an exact release, so a rebuild is reproducible) and the **`SEARXNG_SECRET`**
  value, if you want existing preference cookies to survive a redeploy into another project:
  `gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT"`. Everything a
  user sets in **Preferences** is stored in that user's browser cookie, not on the server.

#### Watch out for

- A user's preferences live in a cookie signed with `SEARXNG_SECRET`; a new secret (for example a
  fresh deployment) resets them to the defaults. There is no server-side data to lose.

#### Revert

Nothing to revert.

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

Binary Authorization (no external setup). The enforcement mode is the Foundation's `ALWAYS_ALLOW`:
this wrapper declares `binauthz_evaluation_mode` only as a hidden Appendix variable and does not
forward it, so it cannot be changed from the form.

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
- Cloud Deploy is a **second code path**: each stage has its own service and its own copy of the module's secret.
- Verified on App_CloudRun (Binary Authorization read-back and the plan-time Cloud Deploy guard); the GitHub and Cloud Deploy paths need external setup and are *code only* for this module.
- The GitHub token is needed only for the first connection; it is then kept in Secret Manager.

#### Revert

Set `enable_binary_authorization = false` (and `enable_cicd_trigger = false`, `enable_cloud_deploy = false` if you set them). The service drops its policy reference; the trigger and pipeline are removed. The attestor and the signing key belong to the whole project and are not removed.

---

### Lab 9 — Custom Initialisation & SQL (Group 9)

> **Objective:** understand why custom SQL has nothing to run against here, and what the two NFS
> discovery settings in this group would select.

**You will:** read why the custom-SQL settings are inert for this app · find the NFS server an
empty `nfs_instance_name` would select.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket. Not applicable to SearXNG (no database). |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing SQL scripts. Not applicable to SearXNG. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket for SQL scripts. Not applicable to SearXNG. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as root user. Not applicable to SearXNG. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM created when no existing NFS server is found. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

- The custom-SQL job runs only when the foundation finds a database for the app; with
  `database_type = "NONE"` it does not, so nothing would run. As in Lab 7, the plan-time check that
  normally refuses `enable_custom_sql_scripts = true` on a database-less module reads an input this
  wrapper does not forward, so on SearXNG it does not fire. Leave `enable_custom_sql_scripts`
  off.
- `nfs_instance_name` and `nfs_instance_base_name` are forwarded to the foundation but matter only
  when `enable_nfs = true` (Lab 11), which this module leaves off. With NFS on, an empty
  `nfs_instance_name` auto-discovers the shared NFS server that `Services_GCP` provides; a name
  pins a specific VM; and `nfs_instance_base_name` names the VM the foundation creates itself only
  in a standalone deployment with no `Services_GCP`. The same discovery also supplies the default
  **Redis** host in Lab 21, because that NFS VM co-hosts Redis.

#### Step 1 — Configure

Nothing to configure. Look at the server discovery would choose:

#### Step 2 — Apply

No apply.

#### Step 3 — Verify

```bash
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" \
  --format="table(name,zone.basename(),networkInterfaces[0].networkIP,status)"
```

That is the server an empty `nfs_instance_name` would select, and its IP is the Redis host Lab 21
injects. The custom-SQL job itself is verified on Odoo_CloudRun, which has a database to run it
against; nothing here was measured on SearXNG.

#### Explore further

- None for this app.

#### Watch out for

- Do not turn on `enable_custom_sql_scripts` or `enable_nfs` here to experiment: neither has
  anything to act on, and the database guard does not protect this module.

#### Revert

Nothing to revert.

---

### Lab 10 — Cloud Armor & CDN (Group 10)

> **Objective:** put a Global HTTPS Load Balancer with a Cloud Armor WAF and CDN in front of the service, and prove the WAF blocks attacks.

**You will:** see the CDN-without-Armor guard fire · provision the LB, policy and a zero-config nip.io certificate · confirm the policy is attached and CDN is on · watch an XSS probe turn into a 403 · see the direct `run.app` URL closed.
**Time:** 30–40 min (certificate issuance takes 10–30 min) · **Cost:** **yes** — forwarding rules, a global IP and the Cloud Armor policy bill while they exist · **Prerequisites / external setup:** none; a custom domain is optional and needs DNS control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor WAF security policy fronted by a Global HTTPS Load Balancer. Recommended to protect SearXNG from abuse or DDoS. |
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
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"            # expect 200 (the search page)
curl -s "https://$LB_HOST/search?q=test&format=json" | head -c 200; echo   # JSON through the LB
curl -s -o /dev/null -w "direct run.app: %{http_code}\n" "$SERVICE_URL/"   # expect 404 (ingress)
```

Then test the WAF. Allow **5–10 minutes after the apply** for rules to take effect:

```bash
curl -s -o /dev/null -w "XSS:  %{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E"   # expect 403
curl -s -o /dev/null -w "SQLi: %{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27%3D%271"          # expect 403
curl -s -o /dev/null -w "OK:   %{http_code}\n" "https://$LB_HOST/"                                        # expect 200
```

A JSON result list through the LB proves the whole chain — LB → Cloud Armor → serverless NEG → Cloud Run → SearXNG → the upstream engines. Backend health checks are not supported for serverless NEGs, so the HTTP response is the only signal.

#### Explore further

- `curl -sI "http://$LB_HOST/"` returns a redirect to `https://$LB_HOST/` — host-preserving. Calling by bare IP gives a certificate mismatch; always use the nip.io host.
- Behind the load balancer, `X-Forwarded-For` carries the caller's address followed by the load balancer's own addition; only the entries the load balancer adds are trustworthy. SearXNG has no route that echoes headers, so this is not something you can read back from the app.
- Fetch a static asset twice (`curl -sI "https://$LB_HOST/static/themes/simple/img/searxng.png"`) and look for an `Age` header to see CDN caching. Search results are per-query and should not be cached; whether a given path is cached depends on the headers SearXNG sends, which was not measured.
- The WAF, the nip.io certificate and the closed `run.app` URL are verified on App_CloudRun and Odoo_CloudRun; nothing here was measured on SearXNG.

#### Watch out for

- Do not leave a request to the direct `run.app` URL as your health signal — it is closed by design once the LB is on.
- A custom domain's certificate stays `PROVISIONING` until its DNS A record points at `$LB_IP`.
- Never put `0.0.0.0/0` in `admin_ip_ranges`; it exempts everyone from the WAF.
- The rate-based ban rule counts requests per client IP at the load balancer, which sees the real
  client address. It is a coarser but more reliable abuse control for a public SearXNG than the
  in-app limiter on Cloud Run (Lab 21).

#### Revert

```hcl
enable_cdn         = false
enable_cloud_armor = false
admin_ip_ranges    = []
```

The LB, certificate, IP and policy are destroyed and ingress returns to your `ingress_settings` value (`all`), reopening the `run.app` URL. If you used a custom domain, remove its DNS record yourself.

---

### Lab 11 — Cloud Storage & NFS (Group 11)

> **Objective:** add a bucket and a GCS Fuse mount to a stateless app, and see exactly what
> survives a new revision.

**You will:** create a bucket and mount it · write a file through the mount and read it back after
a forced revision · see that nothing SearXNG writes on its own needs persisting.
**Time:** 20 min · **Cost:** small · **Prerequisites / external setup:** the CMEK option creates a
KMS key ring and keys; it is not exercised here.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `false` | **No** | Controls whether the module provisions GCS buckets. SearXNG is stateless and typically requires no persistent storage. |
| `storage_buckets` | `[]` | **No** | List of GCS buckets to provision. Only used when create_cloud_storage is true. |
| `enable_nfs` | `false` | **No** | Mounts the shared NFS share (served by the `Services_GCP` NFS VM) into the container. SearXNG is stateless and does not require NFS. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes using GCS Fuse. Requires gen2 execution environment. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and grants the GCS service account the encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and enables CMEK encryption of container images. |

The module provisions **no** bucket and **no** mount of its own (`storage_buckets = []` and
`gcs_volumes = []` in the shared configuration), so whatever you list here is the whole set. SearXNG
keeps nothing on disk between requests: its settings come from the image and the environment, and
user preferences live in browser cookies.

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "lab", storage_class = "STANDARD" },
]
gcs_volumes = [
  # bucket_name empty = derived from storage_buckets entry "lab": gcs-<service>-lab
  { name = "lab", bucket_name = "", mount_path = "/mnt/lab", readonly = false },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-lab` and rolls a new revision with the volume mounted. About 3 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"          # expect gcs-$SERVICE-lab at /mnt/lab
```

Write through the bucket, force a new revision, and read it back from the mount's bucket:

```bash
echo "written $(date -u)" | gcloud storage cp - "gs://gcs-$SERVICE-lab/marker.txt"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-lab/marker.txt"
```

The object is still there after the new revision: the bucket is outside the container. (The next
**Update** removes the `LAB_RESTART` variable again; that is harmless.) Bucket creation and GCS
Fuse mounts are verified on Odoo_CloudRun; nothing here was measured on SearXNG.

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-lab" --format="value(default_kms_key)"`.
- `enable_nfs` (default `false`) would mount the shared NFS share at `nfs_mount_path`. SearXNG
  never writes there; the share's only use to this module is that the same VM co-hosts Redis
  (Lab 21), and Redis does not need the mount.

#### Watch out for

- Removing an entry from `storage_buckets` deletes that bucket and its contents (`force_destroy`
  defaults to true).
- A mount is not a way to change SearXNG's configuration: the entrypoint regenerates
  `settings.yml` from the image's override on every start.

#### Revert

```hcl
create_cloud_storage = false
storage_buckets      = []
gcs_volumes          = []
```

This deletes `gcs-$SERVICE-lab` and its contents and removes the mount.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** confirm from the running service that SearXNG has no database, and understand the
> one database setting the form still shows.

**You will:** read the revision's database variables and volumes · read what
`database_password_length` would do.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not used by SearXNG. Valid range: 16–64. WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |

The engine is fixed to `NONE` by the shared configuration, and the module does not mount the Cloud
SQL socket (`enable_cloudsql_volume = false`). `database_password_length` sizes a password for a
database that does not exist; changing it does nothing useful here. The database-name, user and
alias variables are hidden Appendix variables; the alias variables are forwarded but have no
database to describe. The automatic password rotation in Lab 6's group has nothing to rotate.

#### Step 1 — Configure

Nothing to configure.

#### Step 2 — Apply

No apply.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
  | python3 -c "import json,sys; s=json.load(sys.stdin)['spec']['template']['spec']; \
print({e['name']: e.get('value', '<secret>') for e in s['containers'][0]['env'] if e['name'].startswith(('DB_','CLOUDRUN'))}); \
print('volumes:', [v['name'] for v in s.get('volumes', [])])"
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
```

Expected: no `DB_PASSWORD` secret reference and no Cloud SQL socket among the volumes; any `DB_*`
values are empty or absent; `CLOUDRUN_SERVICE_URL` is the project-number form of the service URL;
no database-password secret in the list. The `database_type = "NONE"` path is verified on
App_CloudRun.

#### Explore further

- SearXNG does not need to know its own public URL for the JSON API to work. If you want absolute
  links in its HTML (for example behind the load balancer of Lab 10), SearXNG reads
  `SEARXNG_BASE_URL`; set it through `environment_variables` (Lab 6). Not measured here.

#### Watch out for

- Do not set `database_type` to an engine on this module; the shared configuration fixes `NONE`
  and SearXNG would never use a database.

#### Revert

Nothing to revert.

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring Cloud Run jobs next to SearXNG, including one
> that exercises its JSON API on a schedule.

**You will:** add a chained pair of initialization jobs · add a nightly job that runs a search
through the JSON API · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during deployment. SearXNG is stateless and requires no initialisation jobs. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs. (e.g., for periodic cache warming) |

The module supplies **no** initialization jobs of its own, so there is nothing to restate: whatever
you list is the whole set.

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
  name = "search-probe", schedule = "17 3 * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -s -o /dev/null -w 'json search: %{http_code}\\n' \"$CLOUDRUN_SERVICE_URL/search?q=test&format=json\""]
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

The cron job reads the service URL from `CLOUDRUN_SERVICE_URL`, which the foundation injects into
the service; if it is absent from the job's environment, paste the URL in place of the variable.

#### Step 2 — Apply

Creates `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-search-probe` and the scheduler
trigger, and runs the init chain in order. About 5 minutes.

#### Step 3 — Verify

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-search-probe-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-search-probe-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-search-probe\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                # json search: 200
```

Expected: both init jobs succeeded, `lab-second` completing after `lab-first`; the scheduler is
`ENABLED` with your cron; the manual run logs `json search: 200`. Job chaining and cron scheduling
are verified on Odoo_CloudRun; the probe's result is *code only* on this module.

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- Turn the limiter on (Lab 21) and run the probe again: an API call with no browser headers is
  what the limiter is designed to throttle, unless the caller's address is in `limiter_pass_ips`.

#### Watch out for

- Each probe run is a real search fanned out to public engines. Keep the schedule infrequent.
- Init jobs run plain containers with your command; they do not run SearXNG.
- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

Your jobs and the trigger are deleted.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** read SearXNG's live probes, choose a health path that works from outside Cloud Run,
> and add your own metric alert.

**You will:** inspect the probes on the revision · prove which path the front end owns · add a
request-volume alert · understand why this module cannot get a meaningful uptime check.
**Time:** 20 min · **Cost:** small (alert policy) · **Prerequisites:** `support_users` (Lab 2) if you
want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration. SearXNG starts quickly; a short initial delay is sufficient. Example: &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration. Periodically checks whether the running SearXNG container is healthy. Example: &#123; enabled = true, type = "HTTP", path = "/healthz", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Cloud Monitoring uptime check that periodically probes the SearXNG service. Use a path the GOOGLE FRONT END forwards: on Cloud Run the GFE intercepts /healthz and answers its own 404 before the request reaches the container. Measured on this module -- /healthz returned Google's "Error 404 (Not Found)!!1" page with no server-timing header, while /stats, /config and an unknown path all reached SearXNG and returned its own pages. The container-local startup and liveness probes may safely keep /healthz, since they bypass the GFE. Example: &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

`startup_probe` and `liveness_probe` are the live probe settings: the wrapper passes them to the
shared configuration, which puts them on the revision. Both default to HTTP `/healthz`, which
SearXNG answers inside the instance.

#### Step 1 — Configure

```hcl
alert_policies = [{
  name               = "searxng-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthz"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 60, failure_threshold = 3
}
```

#### Step 2 — Apply

Creates your alert policy and rolls a new revision for the probe change. About 3 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"

# The front end owns /healthz; SearXNG's own pages pass through
for P in /healthz /zzz-not-a-route /stats; do
  printf '%s  ' "$P"; curl -s "$SERVICE_URL$P" | grep -o "<title>[^<]*</title>" | head -1
done
```

Expected: the liveness probe shows `periodSeconds: 60` on path `/healthz`; a policy
`$SERVICE-searxng-request-volume`; `/healthz` returns Google's `Error 404 (Not Found)!!1` page
while the unknown path returns **SearXNG's** 404 page and `/stats` a SearXNG page. That split was
measured on this module in the baseline run; probes and alert policies are verified on
Odoo_CloudRun.

#### Explore further

- **Uptime check.** `uptime_check_config` defaults its path to `/`, which is correct here. But the
  foundation creates an uptime check only for a service that keeps at least one instance warm, and
  this wrapper fixes the minimum at zero, so `uptime_check_config = { enabled = true, ... }` creates
  **no** check on this module. That is deliberate in the foundation: a check against a
  scale-to-zero service either reports it down while it sleeps or keeps it warm and bills it as
  always-on. Watch request errors with an alert policy instead.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert. Search latency
  is dominated by the slowest upstream engine.

#### Watch out for

- Never point any check from outside Cloud Run at `/healthz`; it fails forever against a healthy
  service.
- `startup_probe_config` and `health_check_config` are hidden Appendix names here: the wrapper
  feeds the same two probe variables into them, so there is nothing separate to tune.

#### Revert

```hcl
alert_policies = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthz"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
```

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** connect SearXNG to Redis, read the endpoint the entrypoint writes into its
> settings, and turn on the bot-detection limiter with an allowlist for trusted callers.

**You will:** enable Redis and read the injected variables · find the Valkey line in the entrypoint's
log · switch the limiter on and see the plan refuse it without Redis · read what the limiter can and
cannot tell apart on Cloud Run.
**Time:** 20–30 min · **Cost:** none (the shared NFS VM co-hosts Redis) · **Prerequisites /
external setup:** a `Services_GCP` NFS server in the project, or your own Redis host.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Enables Redis for SearXNG rate limiting and bot detection. Recommended for public-facing deployments to prevent abuse. When true, configure redis_host or the module defaults to 127.0.0.1. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server. Leave blank to default to the NFS server IP when enable_redis is true. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if Redis does not require authentication. Treated as sensitive. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |
| `enable_limiter` | `false` | Yes | Enables the SearXNG bot-detection limiter (rate limiting and abuse protection). Requires enable_redis. Leave false for a private, API-only instance: the limiter treats header-less server-to-server JSON calls as bots and blocks them. Set true on any instance reachable from the public internet, and exempt your callers with limiter_pass_ips. |
| `limiter_pass_ips` | `[]` | Yes | Source CIDR ranges exempt from the limiter's bot detection, for trusted server-to-server callers such as n8n. Only applies when enable_limiter is true; everything not listed stays rate-limited. (e.g., ['10.0.0.0/8']) |
| `limiter_trusted_proxies` | `[]` | Yes | Reverse-proxy CIDRs whose X-Forwarded-For header the bot detector should trust when resolving a client IP. Leave empty unless a proxy you control fronts the service: naming a wide range lets a caller spoof an allowlisted source address and bypass limiter_pass_ips entirely. (e.g., ['130.211.0.0/22']) |

How the pieces fit, read from the code:

- SearXNG reads its Redis (it calls it Valkey) endpoint **only** from its settings file. The
  entrypoint therefore takes `REDIS_URL`, rewrites the scheme to `valkey://`, appends `/0` if no
  database number is given, and writes it into `settings.yml` at start-up.
- With `enable_redis = true` and no password, the foundation injects `REDIS_HOST`, `REDIS_PORT` and
  `REDIS_URL` pointing at `redis_host`, or at the shared NFS VM when `redis_host` is empty. The
  wrapper also sets a `REDIS_URL` of its own with a `127.0.0.1` fallback, but the foundation's
  value is applied last and wins whenever an NFS server is discovered.
- With `redis_auth` set, the foundation stops injecting `REDIS_URL`, and the shared SearXNG
  configuration delivers a password-bearing `REDIS_URL` as a Secret Manager reference instead. That
  URL is built from `redis_host` or `127.0.0.1` — **not** the NFS address — so a password needs an
  explicit `redis_host`.
- `enable_limiter` becomes `SEARXNG_LIMITER`; the entrypoint writes it into `settings.yml`, and
  refuses to start (`FATAL: the limiter is enabled but REDIS_URL is unset`) if the limiter is on
  with no Redis. The wrapper additionally fails the **plan** when `enable_limiter = true` and
  `enable_redis = false`.
- With the limiter on, `limiter_pass_ips` and `limiter_trusted_proxies` are written into
  `limiter.toml` as `pass_ip` and `trusted_proxies`; `link_token` stays off so API clients are not
  forced through a browser round-trip.

#### Step 1 — Configure

First submit the limiter alone to see the guard:

```hcl
enable_limiter = true
enable_redis   = false
```

Then the working combination:

```hcl
enable_redis     = true
redis_host       = ""                 # empty: the shared NFS VM, which co-hosts Redis
enable_limiter   = true
limiter_pass_ips = ["10.0.0.0/8"]     # your trusted server-to-server callers
```

#### Step 2 — Apply

The first submission fails at **plan** with `enable_limiter = true requires enable_redis = true`;
nothing changes. The second creates a new revision (~2 min). `enable_redis` is not update-safe:
the form warns before you confirm.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "REDIS|SEARXNG_LIMITER"
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="value(networkInterfaces[0].networkIP)"
curl -s -o /dev/null "$SERVICE_URL/"     # wake an instance so it logs its start-up
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=200 \
  | grep "searxng-rad-entrypoint"
```

Expected: `REDIS_HOST` equal to the NFS VM's IP, `REDIS_URL = redis://<that IP>:6379`,
`SEARXNG_LIMITER = true`, `SEARXNG_LIMITER_PASS_IPS = 10.0.0.0/8`; and two entrypoint lines,
`valkey url set to valkey://<that IP>:6379/0` and `limiter ON; /etc/searxng/limiter.toml pass_ip =
["10.0.0.0/8"]`. The foundation's Redis injection is verified on
App_CloudRun; **the limiter itself was never exercised live** on this module, so treat the
behaviour below as what the code predicts, not as a measured result.

#### Explore further

- **What the limiter can identify on Cloud Run.** Cloud Run's front end delivers the real client
  address, but only as the **rightmost** entry of `X-Forwarded-For` (it appends and never
  replaces); the connection itself always comes from a link-local address. With
  `limiter_trusted_proxies` empty, SearXNG uses the connection address, so every caller looks the
  same to it and `limiter_pass_ips` cannot match a real caller's address. Trusting a proxy range
  makes SearXNG read `X-Forwarded-For`, but this repository's measurements found it takes the
  **leftmost** entry, which the caller controls. Neither setting gives per-client limiting or a
  working allowlist on the direct `run.app` URL. For a public instance, prefer IAP (Lab 5) or the
  load balancer's rate-based ban (Lab 10).
- With a password: set `redis_auth` **and** an explicit `redis_host`, apply, and read
  `REDIS_URL` again — it is now a secret reference, and `REDIS_AUTH` appears as one too.

#### Watch out for

- **Never set `limiter_trusted_proxies` to a wide range** such as `0.0.0.0/0`: it tells the bot
  detector to believe a caller-supplied `X-Forwarded-For`, so anyone can claim an allowlisted
  address.
- With the limiter on, header-less API calls (n8n and similar) are treated as bots unless their
  source matches `limiter_pass_ips` — and on Cloud Run, per the note above, it will not.
- `enable_redis = true` with no `redis_host` and no discoverable NFS server leaves the wrapper's
  `redis://127.0.0.1:6379`, where nothing listens on Cloud Run; this module has no plan-time check
  for that case.

#### Revert

```hcl
enable_limiter          = false
limiter_pass_ips        = []
limiter_trusted_proxies = []
enable_redis            = false
redis_host              = ""
redis_auth              = ""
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

- Read a secret (`gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT"`) and find the DATA_READ entry for it in Logs Explorer — it only exists with audit logging on.

#### Watch out for

- `vpc_sc_dry_run = false` on first enable can block Cloud Build, deployments and the running app at once if any identity or IP is missing from the access levels.
- With an empty `admin_ip_ranges`, VPC-SC is skipped to avoid locking administrators out.
- A perimeter does not affect SearXNG's own outbound searches to public engines (those are not Google APIs); it governs calls to Google APIs such as Secret Manager.
- Audit logging and the VPC-SC skip path are verified on App_CloudRun.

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

2. **Scale** by changing `max_instance_count` and the CPU/memory inputs and clicking **Update** —
   the module owns the service spec, so a manual `gcloud` edit would be reverted on the next
   apply. The minimum is fixed at zero (Lab 4).

3. **Update SearXNG** by changing `application_version` via **Update**; a new image builds and a
   new revision rolls out (Lab 3). Afterwards, re-run the JSON search from Task 2 — it is the
   check that proves the RAD override is still in the image.

4. **Inspect the secret and any jobs:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE OR name~searxng" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   ```

   There is no database job to re-run and no database to back up.

5. **Mind regional quotas.** Scale-to-zero means this service holds no CPU quota at idle. Never
   use `gcloud run services update --scaling=0`, which pins a service to zero instances
   permanently while still reporting `Ready`.

---

## Task 4 — Observe: Logging & Monitoring [Manual]


1. **Logs** — from the CLI or the Logs Explorer:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=300 \
     | grep -i -E "searxng-rad-entrypoint|ERROR|engine"     # start-up wiring and engine failures
   ```

   Logs Explorer filter:
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"`.

2. **Monitoring** — open the Cloud Run dashboard for the service and review request
   count, request latency (P50/P95/P99), instance count (it drops to zero when idle), and CPU /
   memory utilisation. The module creates CPU and memory alert policies when monitoring is
   configured (`support_users` or `alert_policies`). There is **no uptime check** on this module
   (Lab 14).

3. **Audit trail** — with `enable_audit_logging = true` (Lab 22), data-access entries for the
   secret appear under **Logging → Logs Explorer** with `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Task 5 — Troubleshoot & debug [Manual]


Durable techniques for the failure modes you are most likely to hit.

- **Revision unhealthy / service won't serve:** inspect the latest revision and its logs. A
  `FATAL: the limiter is enabled but REDIS_URL is unset` line means the limiter is on without
  Redis (Lab 21).
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **JSON API returns 403, HTML search works:** the service is running the stock image without the
  RAD override — check `container_image_source` is `custom` (Lab 4) and that the newest build
  reached the revision. If the limiter is on, a 403/429 can also be the limiter rejecting a
  header-less caller (Lab 21).
- **`/healthz` returns Google's 404 from outside:** expected — Cloud Run's front end owns that
  path. Use `/`.
- **404 with no container logs on every path:** read the page title — Google's 404 on `/` means
  the `allUsers` invoker binding is missing (`gcloud run services get-iam-policy "$SERVICE" …`);
  `404 Page not found` is the internal-ingress rejection (Lab 5).
- **Few or no results:** SearXNG depends on public engines, some of which rate-limit or block
  data-centre addresses; engine errors appear in the service log and on the result page. Check
  egress (Lab 5).
- **Search slow after a quiet period:** a cold start; the minimum is fixed at zero.
- **Image build failed:** review Cloud Build history for the failed build's log.
- **403 / permission errors on start-up:** the runtime service account must be able to read
  `SEARXNG_SECRET`; with a fence on (Lab 2), only the dedicated account and
  `fence_administrators` can.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas.

---

## Task 6 — Tear down [Automated]


On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). Delete removes the Cloud Run service, the `SEARXNG_SECRET` secret, any buckets and jobs you added, and the image. There is no database or user data to lose. Resources owned by **Services_GCP** (the VPC, the shared registry, the NFS/Redis VM) are managed separately and are not removed here.

Feature labs can leave things behind that the module does not own — remove them yourself:

| Left behind by | What | How to remove |
|---|---|---|
| Lab 6 | Secret `lab-api-key` you created | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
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
| `display_name` | `"SearXNG Search"` | Yes | Human-readable name for the application. Shown in the platform UI and monitoring dashboards. (e.g., 'SearXNG Search') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. Populates the Cloud Run service description. (e.g., 'SearXNG privacy-respecting metasearch engine') |
| `container_port` | `8080` | Yes | TCP port that SearXNG listens on inside the container. Defaults to 8080. |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar. SearXNG does not use a database — leave false. |
| `max_revisions_to_retain` | `7` | Yes | Maximum number of Cloud Run revisions to keep after each deployment. Set to 0 to disable pruning. Not referenced — setting this variable has no effect on deployment in this application module. |
| `db_host_env_var_name` | `""` | Yes | Extra env var for the host — on Cloud Run this is the instance's **private IP**, not the socket path. |
| `db_user_env_var_name` | `""` | Yes | Extra env var for the user. |
| `db_name_env_var_name` | `""` | Yes | Extra env var for the database name. |
| `db_port_env_var_name` | `""` | Yes | Extra env var for the port. |
| `service_url_env_var_name` | `""` | Yes | Extra env var for the service URL (`CLOUDRUN_SERVICE_URL`). |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for Binary Authorization. Not referenced — setting this variable has no effect on deployment in this application module. |
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. SearXNG does not use a database — this must remain 'NONE'. |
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
| `health_check_config` | see `variables.tf` | Yes | Liveness probe; restarts the container after `failure_threshold` (3) failures every `period_seconds` (30). |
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
| `startup_probe_config` | see `variables.tf` | Yes | Gate before an instance gets traffic. Fields: `type` (HTTP/TCP), `path`, `initial_delay_seconds` (10), `timeout_seconds` (5), `period_seconds` (10), `failure_threshold` (10). |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run SearXNG as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Pin `application_version` to a SearXNG release and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size CPU/memory and the instance ceiling, see why the image must stay `custom`, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL, choose how outbound calls to search engines leave, and put Google sign-in in front of an app with no login |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | See why the database-backup settings have nothing to act on here, and what there is to keep instead |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Learn why custom SQL has nothing to run against here, and what the NFS discovery settings in this group would select |
| Lab 10 — Cloud Armor & CDN | Front SearXNG with a global HTTPS load balancer, a WAF and CDN on a nip.io hostname, and watch an XSS probe get blocked |
| Lab 11 — Cloud Storage & NFS | Add a bucket and a GCS Fuse mount to a stateless app, and see what a revision change keeps and loses |
| Lab 12 — Database Backend | Confirm from the running service that SearXNG has no database, and what the remaining database setting does |
| Lab 13 — Jobs & Scheduled Tasks | Add your own chained initialization jobs and a scheduled job that queries SearXNG's JSON API |
| Lab 14 — Observability & Health | Read the live probes, learn which health path works from outside Cloud Run, and add a request-volume alert |
| Lab 21 — Redis Cache | Point SearXNG at Redis, read the Valkey endpoint the wrapper writes, and switch on the bot-detection limiter |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
