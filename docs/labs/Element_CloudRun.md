---
title: "Element on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Element on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Element on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Element_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 20–30 minutes, most of it waiting for the image
build; each feature lab 5–30 minutes; every lab end to end about 5 hours.

Element is the reference web client for **Matrix**, the open messaging protocol. It is a static
single-page application: the browser downloads it, then talks directly to a Matrix
**homeserver** (such as Synapse), which holds every account, room and message. The **Element on
Cloud Run** module builds a small wrapper image with Cloud Build
(`FROM vectorim/element-web:<tag>`, the tag taken from `application_version`; the default
`latest` resolves to the pinned `v1.12.38`) and runs it as a Cloud Run v2 service (gen2, 1 vCPU /
512 MiB, request-based CPU, **0 to 3 instances**) serving nginx on port **80**. The wrapper adds
one entrypoint script: at container start it writes Element's runtime configuration,
`/app/config.json`, from two environment variables the module sets — `HOMESERVER_URL` and
`HOMESERVER_NAME`, taken from `homeserver_url` and `homeserver_name` — and then starts nginx.
Left blank (the defaults), they fall back to the **public matrix.org** homeserver
(`https://matrix-client.matrix.org`, server name `matrix.org`); the form says so.

There is **no database, no storage bucket of the app's own, no secret and no job**: Element keeps
nothing on the server. It is a thin wrapper — the Element-specific pieces (the wrapper Dockerfile
and entrypoint, the port and the `/` probes) come from the shared Element application
configuration, and everything else — networking, secrets, jobs, security and monitoring — comes
from the App_CloudRun foundation.

> **Element needs a homeserver.** On its own this module gives you a client for matrix.org. To
> self-host the whole chat stack, deploy **Synapse** first and point `homeserver_url` at its
> `api_url` output. The solution catalogue does exactly that: in *Secure Team Communications*
> Synapse is wave 1 and Element wave 2, and in *Learning Management Platform* waves 4 and 5, each
> with `wires_from: [Synapse]` — the producer's wave strictly lower than the consumer's.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not Matrix
itself. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults, verify the client and its
  generated configuration, and sign in through it. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. The backup, custom-SQL, database and Redis groups
  have nothing to act on in a static client; their labs explain why and show the guards.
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
| Task 1 | 1 | Deploy Element with defaults, read its generated `config.json`, and find every resource it created | 20–30 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Element as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Point Element at your own Matrix homeserver, pin `application_version`, and trace the new image and revision | 15–20 min | No | A homeserver URL (Synapse or any Matrix server) |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, scale from zero to three instances, switch to the upstream prebuilt image and see what it loses, and split traffic between revisions | 30–40 min | Small | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL and put Google sign-in in front of Element | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and see the rotation fields refuse a module with no database | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | See why the database backup has nothing to back up here, and see that the retention setting has nothing to act on | 10 min | No | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Watch the plan refuse custom SQL scripts without a bucket, and learn why Element's database guard would not fire | 5 min | No | None |
| [Lab 10](#lab-10--cloud-armor--cdn-group-10) | 10 | Front Element with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | See why Element needs no storage, and add a bucket and GCS Fuse mount anyway to read them back | 20 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Understand Element's "no database" configuration and the one database field left on the form | 10 min | No | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own chained initialization jobs and a scheduled job that checks the client's configuration | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read Element's `/` probes, and add an uptime check (which needs a warm instance) and a custom alert | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | See the Redis fields inject variables a static client never reads, and the plan-time guard on them | 10 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Element from the RAD platform, read the configuration it generates at start-up, sign in
  to a Matrix homeserver through it, and locate every resource it provisions.
- Point Element at your own homeserver and explain where the chat data actually lives.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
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

Task 1 adds `SERVICE` and `SERVICE_URL`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Element (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default (or set `homeserver_url` and `homeserver_name` now if you already run a homeserver — Lab 3), and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the wrapper image with Cloud Build (`FROM vectorim/element-web:v1.12.38`
   for the default `latest`, plus the entrypoint script) and starts the service. There is no
   database, no secret and no initialization job, so a first deploy takes roughly **10–15
   minutes**, most of it the image build.

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~element" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   ```

The baseline with defaults: 1 vCPU / 512 MiB, request-based CPU, 0 to 3 instances (it scales to
zero when idle — `min_instance_count = 0` is a hidden group-0 field), gen2, public ingress
(`all`), timeout 60 s, no database (`database_type = "NONE"`, `enable_cloudsql_volume = false`),
no NFS, no Redis, no storage bucket of its own (`create_cloud_storage = false`), and one bucket the
foundation always creates, `gcs-$SERVICE-backups`.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. Check that Element answers with the real client, not just nginx. Both probes call `/`:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"            # expect 200
   curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"            # expect <title>Element</title>
   ```

   The first request after an idle period pays a cold start (the service scales to zero).
   *`/` returned 200 on 2026-09-09 and 200 with `<title>Element</title>` on
   2026-09-16.*

2. Read the configuration the entrypoint generated — this file is the whole product surface:

   ```bash
   curl -s "$SERVICE_URL/config.json" | python3 -m json.tool
   ```

   With the defaults expect `"base_url": "https://matrix-client.matrix.org"` and
   `"server_name": "matrix.org"` under `default_server_config` → `m.homeserver`, plus
   `"brand": "Element"`. *These are the values an earlier test read back on 2026-09-16.*

3. Check what the module gave the container:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; c=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]; \
   print({x['name']: x.get('value', '<secret>') for x in c['env'] if x['name'].startswith('HOMESERVER') or x['name'] in ('PORT','DB_HOST')}); \
   print(c['ports'], c.get('volumeMounts', []))"
   ```

   Expected: `HOMESERVER_URL` and `HOMESERVER_NAME` both **empty** (the entrypoint treats empty
   as unset and falls back to matrix.org), an empty `DB_HOST`, no `PORT`, container port `80` and
   no volume mounts.

4. Open `$SERVICE_URL` in a browser. Element shows its welcome page. There is **no account on
   Element itself**: **Sign in** or **Create account** talks to the homeserver in `config.json` —
   matrix.org by default, a third-party service whose terms then apply to you. To keep accounts
   and messages in your own project, point Element at your own Synapse first (Lab 3).

What the baseline provisioned, in one view:

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # none
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"                                # none
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"                                   # gcs-$SERVICE-backups
```

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Element as its own least-privilege service account inside a shared project.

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
resource_labels              = { environment = "lab", team = "media" } # lowercase keys/values
dedicated_service_account_id = "element-lab-sa"          # 6–30 chars: lowercase, digits, hyphens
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
# expect: element-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~element-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Element still serves under the new identity
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect 200
```

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- Read the backups bucket's IAM policy to see the per-bucket grant:
  `gcloud storage buckets get-iam-policy "gs://gcs-$SERVICE-backups"`. (Element has no secrets
  and no data bucket of its own.)
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves Element back to the shared account. Element
  itself calls no Google API, so the identity matters mainly for the jobs you add (Lab 13).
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

*Dedicated service account verified on `Odoo_CloudRun`; the fence was not exercised there either (it needs organisation roles); not re-run on Element.*

---

### Lab 3 — Application Identity (Group 3)

> **Objective:** point Element at your own Matrix homeserver, and trace a version bump through to
> a new image and revision.

**You will:** set `homeserver_url` and `homeserver_name` and read them back from `config.json` ·
bump `application_version` and watch a new build and revision roll out · confirm which name must
never change.
**Time:** 15–20 min · **Cost:** none · **Prerequisites / external setup:** the client URL of a
Matrix homeserver — the `api_url` output of a Synapse deployment, or any homeserver you use.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"element"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and Secret Manager secrets. Must be lowercase and contain no spaces. (e.g., 'element') |
| `application_version` | `"latest"` | Yes | Element image tag applied to the container and used for deployment tracking. 'latest' resolves to a pinned known-good element-web tag at build time. (e.g., 'latest', 'v1.12.38') |
| `homeserver_url` | `""` | Yes | Base URL of the Matrix homeserver Element connects to. Written into /app/config.json at container start. Leave blank to default to the public matrix.org homeserver. (e.g., 'https://matrix.example.org') |
| `homeserver_name` | `""` | Yes | Matrix server name (delegation identity) advertised by Element, typically the bare domain of your homeserver. Leave blank to default to 'matrix.org'. (e.g., 'example.org') |

**What the Element fields in this group do:**

- `homeserver_url` and `homeserver_name` are injected as `HOMESERVER_URL` and `HOMESERVER_NAME`
  and written into `/app/config.json` by the entrypoint **at container start**, so a change needs
  only a new revision, not a rebuild. Blank values fall back to `https://matrix-client.matrix.org`
  and `matrix.org`. `homeserver_url` is the address Element calls (the homeserver's client API);
  `homeserver_name` is the server name in user IDs such as `@alice:example.org`, usually the bare
  domain. They are written as given — Element does not check them.
- `application_version` is the `vectorim/element-web` tag the wrapper image is built `FROM`. It is
  passed as the build argument `ELEMENT_VERSION` (not `APP_VERSION`, which the foundation sets
  itself). `latest` is translated to the pinned `v1.12.38`; any other value is used verbatim, so
  use the upstream tag form with the `v` prefix.
- The display name and description are not on this form: `application_display_name`,
  `display_name` and `description` are group-0 fields the wrapper does not pass on (see the
  [Appendix](#appendix--group-0-platform-wiring-variables)).

#### Step 1 — Configure

Find your homeserver's client URL first (for a RAD Synapse deployment, its `api_url` output on the
deployment page), then:

```hcl
homeserver_url      = "https://<your-synapse-host>"      # the homeserver's client API base URL
homeserver_name     = "<your-matrix-domain>"             # e.g. example.org
application_version = "<an exact vectorim/element-web tag>"   # optional; default "latest" builds v1.12.38
```

#### Step 2 — Apply

**Update** with advanced mode. A homeserver change creates a new revision (the environment changed)
in a minute or two; a version change also runs a **Cloud Build** build of the wrapper image first.

#### Step 3 — Verify

```bash
curl -s "$SERVICE_URL/config.json" | python3 -m json.tool        # base_url / server_name = your values
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"       # …/element:<your tag> (or its digest)
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
```

Then open `$SERVICE_URL` in a private browser window: the sign-in page now names your homeserver.
*`config.json` reflecting the two variables was verified on 2026-09-16 with the
defaults; a self-hosted homeserver was not part of any Element record. Version bump, build and new
revision verified on `App_CloudRun`.*

#### Explore further

- Leave `homeserver_name` blank while setting `homeserver_url`: `config.json` then pairs your URL
  with `server_name: matrix.org`, a mismatch Element will show at sign-in. The two are independent
  defaults in the entrypoint.
- A browser that has used the old homeserver may keep it in local storage; use a private window
  when you switch.
- Compare the image digest before and after a version bump: the wrapper adds only the entrypoint
  script, so the build is the upstream image plus one file.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the form does not warn. Both are embedded in every resource name; a change creates a brand-new service and orphans or destroys the old one. (Element holds no data, so the cost is a new URL.)
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check rejects names that are too long.
- A tag that does not exist fails the Cloud Build step; the service keeps its previous revision.
- Your homeserver must allow the Element origin (`$SERVICE_URL`) for browser requests; Synapse's
  client API normally does. If sign-in fails with a network error, check the homeserver, not
  Element. *Not tested here.*

#### Revert

```hcl
homeserver_url      = ""          # back to matrix.org
homeserver_name     = ""
application_version = "latest"
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Element's container, scale it between zero and several instances, and see
> what the upstream prebuilt image would lose.

**You will:** raise memory, the instance ceiling and the request timeout · label and annotate the
service · split traffic between revisions · read what `container_image_source = "prebuilt"` does.
**Time:** 30–40 min · **Cost:** small — instances bill only while serving (request-based CPU,
scale to zero) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only without deploying the Element container. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Element ships as a thin CUSTOM build (FROM vectorim/element-web) so the entrypoint can inject the homeserver config.json at startup; keep 'custom'. (e.g., 'prebuilt' or 'custom') |
| `container_image` | `""` | Yes | Full URI of the container image to deploy. Leave blank to use the default Element image. Override when deploying a custom or mirrored image. (e.g., 'us-docker.pkg.dev/my-project/my-repo/element:latest') |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. Cloud Run Gen2 with always-on CPU requires at least 1 CPU; increase for higher traffic. (e.g., '1000m', '2000m') |
| `memory_limit` | `"512Mi"` | Yes | Memory limit allocated to each container instance. Element requires at least 256Mi; 512Mi is recommended. (e.g., '512Mi', '1Gi') |
| `cpu_always_allocated` | `false` | Yes | When true, CPU is allocated at all times (cpu_idle=false, instance-based billing). Defaulted to false (request-based billing): Element is a stateless search proxy with no in-process background work, so CPU is only needed while serving a request. |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for faster startup and improved networking. |
| `timeout_seconds` | `60` | Yes | Maximum duration in seconds that Cloud Run allows for a single request to complete before returning a 504 timeout. Valid range: 0–3600. (e.g., 60) |
| `max_instance_count` | `3` | Yes | Maximum number of Cloud Run instances to scale to. Acts as a cost ceiling and limits concurrent search capacity. (e.g., 3, 10) |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Cloud Run service resource. |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for HTTP/1.1 or 'h2c' for HTTP/2 cleartext. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path for the Cloud SQL Auth Proxy Unix socket. Not used by Element. |

**Why the defaults are what they are.** Element on the server is nginx handing out static files;
the browser does all the work. 1 vCPU / 512 MiB is generous for that, `cpu_always_allocated =
false` is right because nothing runs between requests, and the service scales from **zero** to
**three** instances: any instance can serve any request, because there is no state to share.
(Two field descriptions here were written for a different app — `cpu_always_allocated` calls
Element "a stateless search proxy" and `max_instance_count` speaks of "search capacity"; the
values are still sensible for a static client.) `min_instance_count` is a hidden group-0 field
defaulting to `0`; set it to `1` only if the cold start on the first visit bothers you.

#### Step 1 — Configure

```hcl
cpu_limit           = "1000m"                 # unchanged; keep ≥ 1000m if you ever turn on cpu_always_allocated
memory_limit        = "1Gi"
max_instance_count  = 5
timeout_seconds     = 120
service_labels      = { tier = "frontend" }
service_annotations = { "lab/owner" = "<your-name>" }
```

#### Step 2 — Apply

**Update**. A new revision is created (resources, labels and annotations are part of the
template). About 2–3 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier|lab/owner|execution-environment"
```

Expected: `memory: 1Gi`, `maxScale: '5'`, no `minScale` (or `'0'`), `cpu-throttling: 'true'`,
`execution-environment: gen2`, `timeoutSeconds: 120`, plus your label and annotation. *Verified
on `App_CloudRun`; `min_instance_count = 1`
reaching the service as `minScale=1` was verified on Element in an earlier test (2026-09-09).*

#### Explore further

- **Traffic split.** Element is stateless, so splitting traffic between two revisions is safe
  here (unlike on a SQLite-backed module). After a homeserver change (Lab 3), send half the
  traffic to the previous revision with `traffic_split` and fetch `/config.json` a few times to
  see both answers. Remember to clear the split.
- **Prebuilt image.** `container_image_source = "prebuilt"` with
  `container_image = "vectorim/element-web:v1.12.38"` deploys the upstream image without the
  wrapper. Nothing then writes `/app/config.json` from `HOMESERVER_URL`, so the homeserver setting
  stops working and Element uses whatever configuration the upstream image ships. *Code only.*
  An empty `container_image` with `prebuilt` fails the plan.

#### Watch out for

- `container_port` (group 0) must stay `80`: the wrapper's nginx listens there and both probes
  call it. Do not add a `PORT` environment variable (Lab 6).
- `cloudsql_volume_mount_path` and `container_protocol` have nothing to act on here (no database;
  nginx serves HTTP/1.1).
- Keep `cpu_limit` at `1000m` or above if you ever turn `cpu_always_allocated` on — Cloud Run
  rejects less than one vCPU with always-on CPU.

#### Revert

```hcl
memory_limit        = "512Mi"
max_instance_count  = 3
timeout_seconds     = 60
service_labels      = {}
service_annotations = {}
traffic_split       = []
```

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Element's `run.app` URL, and require a Google
> sign-in before anyone reaches Element.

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
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy to require Google identity authentication before accessing Element. Recommended for internal or organisation-only deployments. |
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

Then set `ingress_settings = "all"` again and confirm `/` returns 200. *Verified on `App_CloudRun`; not re-run on Element.*

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  now returns **403**, while a browser signed in as an authorised user reaches Element.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Element
  reachable by nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` routes the container's outbound traffic through the VPC.
  Element's server makes no outbound calls — the **browser** calls the homeserver — so this
  changes nothing visible; check the service still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; nginx's own 404 page =
  wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP protects only the Element files. The homeserver is a separate service with its own
  ingress; IAP here does not stop anyone using the homeserver with another Matrix client.
- Restricting `ingress_settings` to `internal` makes the client unreachable for every browser
  outside the VPC — Element is a browser app, so that is rarely useful.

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
| `environment_variables` | `{}` | Yes | Additional plain-text environment variables injected into the Cloud Run revision at runtime. The Matrix homeserver is configured via homeserver_url / homeserver_name; use this for any extra Element overrides. (e.g., &#123; ELEMENT_DEFAULT_THEME = "dark" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. (e.g., &#123; EXTRA_SECRET = "my-element-secret" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created before proceeding. Allows Secret Manager global replication to complete. Valid range: 0–300. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. (e.g., '2592000s' for 30 days) |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated password rotation job. Not applicable to Element — leave false. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a secret rotation event before restarting the service. (e.g., 90) |

**The two rotation fields in this group** (`enable_auto_password_rotation`,
`rotation_propagation_delay_sec`) rotate a Cloud SQL password; Element has no database, so leave
them off. Be aware that the usual plan-time refusal does **not** protect you here: the foundation's
guard compares `enable_auto_password_rotation` with the form's `database_type`, and
`Element_CloudRun/main.tf` does not pass `database_type` on (it is a hidden group-0 field), so the
guard sees the foundation's own default (`POSTGRES`) and lets the update through. What the
foundation then creates against a module with no database was not tested. *Code only.*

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

`LAB_PASSWORD`'s value no longer appears anywhere in the service description — only a secret reference does — yet the container still sees `LAB_PASSWORD=not-a-real-secret`. *Verified on `App_CloudRun`; not re-run on Element.*

#### Explore further

- Reference a secret that does not exist (`{ MISSING = "no-such-secret" }`) and read the failure — referenced secrets must exist before deployment.
- Change `secret_rotation_period` to `"604800s"` (7 days) and check the secret the module created for `LAB_PASSWORD`: `gcloud secrets describe "$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())" --limit=1)" --project="$PROJECT" --format="yaml(rotation,topics)"`. Try `"604800"` without the `s` to see the plan-time format check.
- Name a variable `SMTP_PASSWORD_SECRET_NAME`: names like `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` and `*_PUBLIC_KEY` are deliberately left as plain text.

#### Watch out for

- A `run.googleapis.com/…` key in `service_annotations` fails the apply — those are system annotations.
- Secret values are read at **instance start**; adding a new secret version does not reach running instances until a new instance starts.
- `secret_rotation_period` only schedules a notification; nothing is rotated (Element has no database password to rotate — see below).
- **Do not set `HOMESERVER_URL` or `HOMESERVER_NAME` here** — use `homeserver_url` and `homeserver_name` (Lab 3). Both paths end up as environment variables, and which one wins is the foundation's merge order, not something to rely on.
- Element's nginx ignores every other environment variable you add; this lab exercises the platform mechanism, not the app.
- **Never set `PORT`.** Cloud Run sets it from `container_port` and rejects a revision that defines it.

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** see why the foundation's database backup has nothing to back up on this module,
> and set the one field that still does something.

**You will:** confirm that no export job exists · see that `backup_retention_days` has nothing to
act on · learn why an import must not be attempted here. **Time:** 10 min · **Cost:** none ·
**Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated backup jobs. Element is stateless; this schedule applies only if backups are configured separately. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. |
| `enable_backup_import` | `false` | **No** | Triggers a one-time import job during deployment. Not typically used for Element. |
| `backup_source` | `"gcs"` | **No** | Source system for backup import. Use 'gcs' or 'gdrive'. |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`: a file name in the backups bucket, or the file ID when `backup_source = "gdrive"`. |
| `backup_format` | `"sql"` | Yes | Format of the backup file to import. (e.g., 'sql', 'tar', 'gz') |

**What applies here.** The foundation's export job, its schedule and the import work on a Cloud SQL
database or, for a site without one, on its folder on the shared disk and its buckets. Element has
none of these: its configuration sets `database_type = "NONE"`, and there is no NFS mount and no
bucket of its own, so the foundation creates no `db-export` or `files-export` job and no scheduler;
`backup_schedule` therefore changes nothing. The backups bucket `gcs-$SERVICE-backups` is still
created, and `backup_retention_days` has nothing to act on: it is not a bucket lifecycle rule but
the age after which a backup job removes its own archives, and this site has no backup job.
`backup_source` and `backup_format` are only read by an import, and `backup_uri` is not passed to
the foundation at all by `Element_CloudRun/main.tf` (the foundation reads `backup_file`).

#### Step 1 — Configure

```hcl
backup_retention_days = 21          # no effect here: this site has no backup job
```

#### Step 2 — Apply

**Update**. This site has no backup job, so the value has nothing to act on; the service is not touched. About 1 minute.

#### Step 3 — Verify

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-db-export"   # none
gcloud scheduler jobs list --project="$PROJECT" --location="$REGION" | grep "$SERVICE"                       # none
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle            # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

*The "no database" configuration is proven on `App_CloudRun`; not re-run on Element.*

**Nothing to back up.** Element keeps no state on the server: the image is rebuilt from the
pinned tag, and `config.json` is regenerated from two form fields at every start. Accounts, rooms
and messages live on the homeserver — back up Synapse (its database and media), not Element.

#### Watch out for

- **Do not try `enable_backup_import = true` here.** On modules that pass `database_type` on, the
  plan refuses it when the type is `NONE` and the site has neither a folder on the shared disk
  nor a bucket of its own. `Element_CloudRun` does not pass it on, so that guard
  sees the foundation's default (`POSTGRES`) and does not fire; the result against a module with
  no database was not tested. *Code only.*
- The backups bucket is deleted with the deployment (`force_destroy`).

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

`binauthz_evaluation_mode` is declared on this module (group 0) but **not forwarded** by
`Element_CloudRun/main.tf`, so the foundation's default (`ALWAYS_ALLOW`) applies whatever you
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

Element is already built from a Dockerfile (the wrapper and its entrypoint script in the Element
configuration), so a repository holding those two files is enough for the trigger to build it.

#### Explore further

- **Guard rail.** Submit `enable_cloud_deploy = true` without `enable_cicd_trigger`: it fails at plan with an explicit message.
- **Cloud Deploy** *(external)*: with the trigger working, set `enable_cloud_deploy = true`. Inspect `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` and the stage services `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. Promotion into `prod` waits for approval (`require_approval = true`).

#### Watch out for

- A stricter policy (`REQUIRE_ATTESTATION`) is set in `Services_GCP`, not here. It counts for the whole project and refuses every image that has not been signed by each attestor in the policy, rollbacks included.
- Cloud Deploy is a **second code path**: each stage has its own service and jobs. Each stage service gets the same `HOMESERVER_*` values unless you change them; point stages at different homeservers deliberately. *Not tested on Element.*
- The GitHub token is needed only for the first connection; it is then kept in Secret Manager.

#### Revert

Set `enable_binary_authorization = false` (and `enable_cicd_trigger = false`, `enable_cloud_deploy = false` if you set them). The service drops its policy reference; the trigger and pipeline are removed. The attestor and the signing key belong to the whole project and are not removed.

---

### Lab 9 — Custom Initialisation & SQL (Group 9)

> **Objective:** see that custom SQL scripts have nothing to run against on Element, watch the
> bucket guard refuse them, and learn why the database guard would not.

**You will:** submit the feature without a bucket and read the plan-time refusal · learn what the
two NFS fields filed in this group do.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket. Not applicable to Element (no database). |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing SQL scripts. Not applicable to Element. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket for SQL scripts. Not applicable to Element. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as root user. Not applicable to Element. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM created when no existing NFS server is found. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

Custom SQL scripts run against the app's Cloud SQL database. Element has none.

The two NFS fields in this group belong with Lab 11: `nfs_instance_name` targets a specific
NFS server VM instead of auto-discovering the Services_GCP one, and `nfs_instance_base_name`
names an inline NFS VM in a standalone deployment. Both are forwarded to the foundation but are
read only when `enable_nfs = true`, which Element leaves off.

#### Step 1 — Configure

Submit the feature **without** a bucket:

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = ""
```

#### Step 2 — Apply

**Update**. The plan fails: *"enable_custom_sql_scripts = true requires a non-empty
custom_sql_scripts_bucket."* Nothing is changed. Do **not** go on to supply a bucket: the
second guard, which refuses custom SQL on a module with `database_type = "NONE"`, reads the form's
`database_type`, which `Element_CloudRun/main.tf` does not pass on — so on this module it would
not fire, and the outcome was not tested. `custom_sql_scripts_use_root` is read only by that job.

#### Step 3 — Verify

The deployment's last operation shows the plan failure and the service still serves its current
revision (`curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` → 200). *The bucket guard is
in the foundation's validation and is read from the code.*

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor & CDN (Group 10)

> **Objective:** put Element behind a global HTTPS load balancer with a web application
> firewall, optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Element on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
on CDN.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor WAF security policy fronted by a Global HTTPS Load Balancer. Recommended to protect Element from abuse or DDoS. |
| `admin_ip_ranges` | `[]` | Yes | IP CIDR ranges permitted to bypass network restrictions for administrative access. |
| `application_domains` | `[]` | Yes | Custom domain names for the Cloud Armor Load Balancer. Only used when enable_cloud_armor is true. (e.g., ['search.example.com']) |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer. Only used when enable_cloud_armor is true. |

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

# Element through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                      # 200
curl -s "https://$LB_HOST/config.json" | python3 -m json.tool | grep base_url     # same homeserver
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**. *Verified on `Odoo_CloudRun`; not re-run on Element.*

#### Explore further

- **Custom domain:** create an `A` record for `chat.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["chat.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Check CDN hits with `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` on repeated requests.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- Point your browser at the load-balancer hostname once Cloud Armor is on; the `run.app` URL is
  closed. Cloud Armor protects only the Element files: the browser talks to the homeserver
  directly, so chat traffic never passes through this load balancer.
- Element is static files, so CDN suits it well; but `config.json` is generated per revision —
  after a homeserver change (Lab 3), a cached copy can serve the old homeserver until it expires.
  *Not tested on Element.*
- The module sets no CDN cache policy of its own, so Cloud CDN's defaults decide what is cached.
  Check the headers above before relying on CDN for Element.
- The uptime check (Lab 14) moves to the load-balancer hostname when Cloud Armor is on.
- This module has no Artifact Registry retention fields on the form: `max_images_to_retain`,
  `delete_untagged_images` and `image_retention_days` are hidden group-0 fields that
  `Element_CloudRun/main.tf` does not pass on.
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

> **Objective:** see why Element needs no storage, then add a bucket and a GCS Fuse mount
> anyway and read them back — the platform mechanism, on a module that does not depend on it.

**You will:** confirm the baseline has no data bucket and no mount · add a bucket and mount it ·
read the mount back from the revision.
**Time:** 20 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised in the group test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `false` | **No** | Controls whether the module provisions GCS buckets. Element is stateless and typically requires no persistent storage. |
| `storage_buckets` | `[]` | **No** | List of GCS buckets to provision. Only used when create_cloud_storage is true. |
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the container. Element is stateless and does not require NFS. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes using GCS Fuse. Requires gen2 execution environment. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and grants the GCS service account the encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and enables CMEK encryption of container images. |

**How Element uses this group.** It does not. Element's server is static files plus a
`config.json` regenerated at every start, so the Element configuration declares no bucket and no
volume, and `create_cloud_storage` defaults to `false`. The backups bucket exists regardless
(Lab 7). Anything you mount here is for your own use — nginx will not serve it.

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "lab", versioning_enabled = false },
]
gcs_volumes = [
  { name = "lab", bucket_name = "", mount_path = "/mnt/lab", readonly = true },   # bucket_name empty = derived from "lab"
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-lab` and a new revision with the volume. `create_cloud_storage` and
`storage_buckets` are not update-safe (buckets are created or deleted). About 3 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|mountOptions"            # gcs-$SERVICE-lab at /mnt/lab
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"    # still 200
```

*GCS Fuse mounts and bucket creation verified on `Odoo_CloudRun`; not re-run on Element.*

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-lab" --format="value(default_kms_key)"`.
- `enable_nfs = true` would mount the shared NFS share at `nfs_mount_path` (`/mnt/nfs`). Element
  has no use for it. *Untested.*

#### Watch out for

- Removing an entry from `storage_buckets` deletes that bucket and its contents (`force_destroy`
  defaults to true).
- With `create_cloud_storage = false` (the default), entries in `storage_buckets` are not created.

#### Revert

```hcl
storage_buckets      = []     # DELETES gs://gcs-<SERVICE>-lab
gcs_volumes          = []
create_cloud_storage = false
```

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** understand Element's "no database" configuration and the one database field
> left on the form.

**You will:** confirm there is no Cloud SQL database or proxy · learn why the remaining field
does nothing here.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not used by Element. Valid range: 16–64. WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |

**What applies here.** The Element configuration fixes `database_type = "NONE"` and
`enable_cloudsql_volume = false`, and the foundation takes both from the application
configuration. With no database, the foundation creates no database, user, password secret or
database jobs, so `database_password_length` — the only database field on this form — changes
nothing (its warning describes a database this module does not have). `database_type` itself is
a hidden group-0 field that `Element_CloudRun/main.tf` does not pass on; the consequence for the
plan-time guards is described in Labs 6, 7 and 9.

#### Step 1 — Configure

Nothing to change. Read the service instead.

#### Step 2 — Apply

None.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -c -E "cloudsql|DB_PASSWORD"                                         # 0
gcloud secrets list --project="$PROJECT" --filter="name~cloudsql.*-$SERVICE$" --format="value(name)"   # none
```

The service does carry `DB_NAME` and `DB_USER` (both the service name), `DB_PORT = "0"` and an
empty `DB_HOST`: the foundation injects them whatever the database type (measured on
AdGuardHome_CloudRun in an earlier test). Element does not read them. *`database_type =
"NONE"` with `enable_cloudsql_volume = false` is proven on `App_CloudRun`; not re-run on Element.*

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring jobs next to Element.

**You will:** add a chained pair of initialization jobs · add a nightly job that mounts the
client's public `config.json` and logs the homeserver it names · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during deployment. Element is stateless and requires no initialisation jobs. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs. (e.g., for periodic cache warming) |

Element has **no default initialization job** and the Element configuration injects none, so
nothing needs restating. Jobs run as separate Cloud Run Jobs with their own image; they cannot
see inside the Element container.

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
  name = "config-check", schedule = "17 3 * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -fsS <your SERVICE_URL>/config.json"]    # literal URL: Cloud Run does not expand $(VAR)
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Step 2 — Apply

Creates `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-config-check` and the scheduler
trigger, and runs the two init jobs in order. The service itself is not changed. About 5 minutes.

#### Step 3 — Verify

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs describe "$SERVICE-config-check-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-config-check-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-config-check\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # sizes and the database file
```

Expected: both init jobs succeeded, `lab-second` after `lab-first`; the scheduler is `ENABLED`
with your cron; the manual run logs Element's `config.json`, with the homeserver it points at. *Verified on
`Odoo_CloudRun`, Lab 13 job ordering and
scheduler; not re-run on Element.*

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- Each scheduled run is an inbound request to Element, so a frequent schedule wakes a
  scale-to-zero service and adds a cold start to the job's run time.

#### Watch out for

- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.
- `mount_gcs_volumes` names a volume from the service's GCS volume list; Element has none
  unless you added one in Lab 11.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

Your jobs and the trigger are deleted.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** read Element's `/` probes, see why an uptime check is not created on a
> scale-to-zero service, and add your own alert.

**You will:** read the live probes · request an uptime check and confirm it is (correctly) not
created · add a request-volume alert.
**Time:** 20 min · **Cost:** small (uptime check) · **Prerequisites:** `support_users` (Lab 2) if
you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration. Element starts quickly; a short initial delay is sufficient. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration. Periodically checks whether the running Element container is healthy. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Cloud Monitoring uptime check that periodically probes the Element service. Example: &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

**The live probes come from `startup_probe` and `liveness_probe`.** The wrapper hands them to the
Element configuration *and* passes the same two values to the foundation's
`startup_probe_config` / `health_check_config` inputs, so there is a single source:

- `startup_probe` — **HTTP** `GET /`, 10 s initial delay, every 10 s, up to 6 failures.
- `liveness_probe` — **HTTP** `GET /`, 15 s initial delay, every 30 s, 3 failures.

`/` returns 200 from nginx as soon as it is up. The variables literally named
`startup_probe_config` and `health_check_config` (group 0) are not passed on at all, so they do
nothing.

**The uptime check needs a warm instance.** The foundation creates an uptime check only when the
service keeps at least one instance (`min_instance_count >= 1`) — a check against a scale-to-zero
service either reports it down during cold starts or keeps it warm and changes its cost.
Element's `min_instance_count` is `0` and is a hidden group-0 field, so **from the form,
`uptime_check_config` does nothing on this module**. This lab shows that, and adds an alert
policy, which does not depend on it.

#### Step 1 — Configure

```hcl
uptime_check_config = { enabled = true, path = "/", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "element-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Step 2 — Apply

**Update**. Creates your alert policy (and the notification channels, if `support_users` is set);
the revision is unchanged and **no uptime check** is created. About 2 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A8 -E "startupProbe|livenessProbe"        # httpGet path / on both
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,httpCheck.path,period)"                                  # none — scale-to-zero
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~element-request-volume" \
  --format="table(displayName,enabled)"
```

*Alert policies and uptime checks verified on `App_CloudRun`; the `min_instance_count >= 1` gate is read
from the foundation code (`App_CloudRun/monitoring.tf`); not re-run on Element.*

#### Explore further

- Change `liveness_probe.path` to `/config.json` and apply: the revision's probes follow it
  (`/config.json` is served by nginx too). Change it back afterwards.
- In a self-managed Terraform workflow, `min_instance_count = 1` makes the uptime check appear
  on the next apply — that is what an earlier test verified reaches the service as `minScale=1`.

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself, so
  an external check would fail forever while the service is healthy.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.
- A healthy Element says nothing about the homeserver. Monitor Synapse separately.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** see the Redis fields inject variables that a static client never reads, and the
> plan-time guard that protects them.

**You will:** submit Redis with no host and read the plan error · set an explicit host and find
the injected variables on the revision.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Enables Redis for Element rate limiting and bot detection. Recommended for public-facing deployments to prevent abuse. When true, configure redis_host or the module defaults to 127.0.0.1. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server. Leave blank to default to the NFS server IP when enable_redis is true. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if Redis does not require authentication. Treated as sensitive. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**What applies here.** Unlike most no-database modules, `Element_CloudRun/main.tf` forwards all
four fields to the foundation, which injects `REDIS_HOST`, `REDIS_PORT` and (without a password)
`REDIS_URL`, or stores `redis_auth` as a secret injected as `REDIS_AUTH`. **Element's nginx reads
none of them.** The `enable_redis` description — "Redis for Element rate limiting and bot
detection" — was written for a different application; Element has no such feature, and the
claim that the host otherwise "defaults to 127.0.0.1" is also wrong: with `redis_host` empty the
foundation uses the NFS server's IP, and refuses the plan if there is none.

#### Step 1 — Configure

First submit Redis with no host, in a project where no NFS server is discoverable (or simply read
the guard):

```hcl
enable_redis = true
redis_host   = ""
```

Then the variant that applies:

```hcl
enable_redis = true
redis_host   = "10.0.0.5"        # any address — nothing will connect to it
redis_port   = "6379"
```

#### Step 2 — Apply

**Update**. Without a host and without an NFS server the plan fails with *"enable_redis = true
with an empty redis_host requires either an explicit redis_host, enable_nfs = true, or a
discoverable NFS server …"*. With a host it applies and rolls a new revision (~2 minutes). In a
project where Services_GCP runs its NFS VM, the first form also applies, using that VM's IP.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "REDIS_(HOST|PORT|URL)"
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"            # 200 — Element is unaffected
```

Expected: `REDIS_HOST = 10.0.0.5`, `REDIS_PORT = 6379`, `REDIS_URL = redis://10.0.0.5:6379`, and
Element still serving. *Redis injection verified on `App_CloudRun`; the empty-host guard is read from the
foundation's validation; not re-run on Element.*

#### Revert

```hcl
enable_redis = false
redis_host   = ""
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

- Element creates no secrets of its own. Create and read one (Lab 6) and find the entry for it in Logs Explorer — data-access entries only exist with audit logging on.

#### Watch out for

- `vpc_sc_dry_run = false` on first enable can block Cloud Build, deployments and the running app at once if any identity or IP is missing from the access levels.
- With an empty `admin_ip_ranges`, VPC-SC is skipped to avoid locking administrators out.

*Verified on `App_CloudRun`, audit logging and the VPC-SC skip path; not re-run on Element.*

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
   manual `gcloud` edit (a manual edit would be reverted on the next apply). Element is
   stateless, so any `max_instance_count` is safe (Lab 4).

3. **Update the application version** by changing the version input via **Update** on the deployment details page; the wrapper image is rebuilt by Cloud Build and a new revision rolls out. Change the homeserver the same way (no rebuild). See Lab 3.

4. **Manage secrets, storage, and jobs:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"   # none unless you added some
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # your jobs only
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   curl -s "$SERVICE_URL/config.json" | python3 -m json.tool                                          # the homeserver Element uses
   ```

5. **There is nothing to back up** on the Element side (Lab 7); back up the homeserver instead.

6. **Mind regional quotas.** An always-on service holds Cloud Run CPU quota 24/7. Scale down with `min_instance_count = 0` through **Update**; never use `gcloud run services update --scaling=0`, which pins the service to zero instances permanently while still reporting `Ready`.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from the CLI or the Logs Explorer:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-config-check\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Logs Explorer filters:
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` and
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.
   The service's logs are nginx access and error lines plus the entrypoint's start-up; a failed
   `config.json` write would show there before nginx starts.

2. **Monitoring** — open the Cloud Run dashboard for the service and review request
   count, request latency (P50/P95/P99), instance count (scaling behaviour), and CPU
   / memory utilisation. The module creates CPU and memory alert policies when monitoring is configured (`support_users`, `alert_policies` or an uptime check). An **uptime check** exists only if you enabled it **and** the service keeps at least one instance warm (Lab 14); confirm it is green under Monitoring → Uptime checks, and review Alerting → Policies.

3. **Audit trail** — with `enable_audit_logging = true` (Lab 23), data-access entries for secrets and KMS appear under **Logging → Logs Explorer** with `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit. These are
platform-level diagnostics and do not change with the workload deployed inside
the container.

- **Revision unhealthy / service won't serve:** inspect the latest revision and its
  logs for startup errors, and confirm env vars and secrets resolved. A wrong `container_port` (it must be 80) or a startup probe on a path nginx does not serve keeps the revision from ever becoming ready, while traffic stays on the previous revision.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 with no container logs:** read the page title (Lab 5) — the app's response, Google's 404 (missing `run.invoker` or a front-end-owned path like `/healthz`), or the ingress 404 (`404 Page not found`). Check `gcloud run services get-iam-policy "$SERVICE" …` for `allUsers` before suspecting the app.
- **Element offers matrix.org instead of your homeserver:** `homeserver_url` is empty or the revision predates your change — read `/config.json` (Task 2). A browser may also remember the old server; try a private window.
- **Sign-in fails with a network or CORS error:** the homeserver is unreachable from the browser or rejects the Element origin. Element only hands out files; debug the homeserver.
- **Revision rejected mentioning `PORT`:** an environment variable named `PORT` was added (Lab 6). Cloud Run sets it itself; remove it.
- **Homeserver setting ignored after switching to `prebuilt`:** the upstream image has no entrypoint that writes `config.json` (Lab 4); go back to `custom`.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use `/` (Lab 14). No uptime check at all: expected — the service scales to zero (Lab 14).
- **WAF probes still return 200:** Cloud Armor rules take 5–10 minutes to take effect after the apply (Lab 10).
- **Plan fails on IAP, the fence, or a feature combination:** read the message — these guards fire before anything is changed (Labs 2, 5, 10).
- **Image build or mirror failed:** review Cloud Build history for the failed build's
  log under Cloud Build → History. A non-existent `application_version` tag fails here.
- **403 / permission errors:** verify the runtime service account's IAM roles and
  that all referenced secrets exist in Secret Manager. With a fence on, an identity outside `fence_administrators` is denied by design.
- **`Quota exceeded` / 503 with no logs on cold start:** regional Cloud Run CPU quota is exhausted by always-on services; scale others down with `min_instance_count = 0` and wait a few minutes.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Cloud Run service, the backups bucket, any
bucket you added in Lab 11, Cloud Run Jobs, and Artifact Registry images. Element holds no user
data, so nothing is lost that the homeserver does not already hold; deleting Element does not
touch the homeserver or its accounts. Resources owned by **Services_GCP** (the VPC, shared
registry) are managed separately and are not removed here.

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

### Element-specific notes for Tasks 3–6

- **Element holds no state.** The image is rebuilt from a pinned tag and `config.json` is written
  from `homeserver_url` / `homeserver_name` at every start. Accounts, rooms and messages live on
  the homeserver.
- **Self-host the homeserver deliberately.** Blank homeserver fields mean public matrix.org.
  Deploy Synapse first and set `homeserver_url` to its `api_url` (Lab 3), or deploy the two
  together through a solution that wires them.
- **Scale freely.** Any instance can serve any request; `max_instance_count` and `traffic_split`
  are safe here. The service scales to zero by default, so the first visit after a quiet period
  waits for a cold start.
- **Keep `custom`.** The upstream prebuilt image ignores the homeserver fields (Lab 4).
- **Never add `PORT`.** nginx listens on `container_port = 80`; an explicit `PORT` variable is
  rejected by Cloud Run.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them. Many are declared only to mirror the foundation: `Element_CloudRun/main.tf` and `element.tf` do not pass them on, so changing them has no effect — those rows say so. The `db_*_env_var_name` aliases are forwarded, but with no database they would only repeat the placeholder `DB_*` values described in Lab 12.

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
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. **Not passed on by this wrapper — no effect here.** |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources in the destination project. Needs the Editor role and the few admin roles that RAD's set-up script grants in the target project; Owner is not required. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Required for cross-project deployments where the Terraform runner does not have direct project permissions. Leave empty to use the runner's own credentials. **Not passed on by this wrapper — no effect here.** |
| `display_name` | `"Element"` | Yes | Human-readable name for the application. Shown in the platform UI and monitoring dashboards. (e.g., 'Element') **Not passed on by this wrapper — no effect here.** |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. Populates the Cloud Run service description. (e.g., 'Element Matrix web client') **Not passed on by this wrapper — no effect here.** |
| `container_port` | `80` | Yes | TCP port that Element (nginx) listens on inside the container. Defaults to 80. **Not passed on by this wrapper — the Element configuration fixes port 80.** |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar. Element does not use a database — leave false. **Not passed on by this wrapper — no effect here.** |
| `max_revisions_to_retain` | `7` | Yes | Maximum number of Cloud Run revisions to keep after each deployment. Set to 0 to disable pruning. Not referenced — setting this variable has no effect on deployment in this application module. |
| `db_host_env_var_name` | `""` | Yes | Extra env var for the host — on Cloud Run this is the instance's **private IP**, not the socket path. |
| `db_user_env_var_name` | `""` | Yes | Extra env var for the user. |
| `db_name_env_var_name` | `""` | Yes | Extra env var for the database name. |
| `db_port_env_var_name` | `""` | Yes | Extra env var for the port. |
| `service_url_env_var_name` | `""` | Yes | Extra env var for the service URL (`CLOUDRUN_SERVICE_URL`). **Not passed on by this wrapper — no effect here.** |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for Binary Authorization. Not referenced — setting this variable has no effect on deployment in this application module. |
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Element does not use a database — this must remain 'NONE'. **Not passed on by this wrapper — the Element configuration fixes `NONE`; see Labs 6, 7 and 9 for what that does to the plan-time guards.** |
| `max_images_to_retain` | `7` | Yes | Maximum number of container images to keep in Artifact Registry. Set to 0 to disable. **Not passed on by this wrapper — no effect here.** |
| `delete_untagged_images` | `true` | Yes | Automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. **Not passed on by this wrapper — no effect here.** |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion from Artifact Registry. Set to 0 to disable.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. **Not passed on by this wrapper — no effect here.** |
| `additional_containers` | `[]` | Yes | In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). Use for sidecars the app must reach over a non-HTTP/loopback protocol that Cloud Run service-to-service cannot carry, e.g. a MongoDB the app connects to at 127.0.0.1:27017. The main (ingress) container starts after every sidecar whose startup_tcp_port is set. mount_nfs mounts the shared Filestore volume (requires enable_nfs=true) at nfs_mount_path, e.g. for a database data dir. Example: [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. **Not passed on by this wrapper — no effect here.** |
| `additional_services` | `[]` | Yes | Separate Cloud Run services named `$SERVICE-<name>`. Their URL is injected into the main container as `<NAME>_URL` (or `output_env_var_name`). Default ingress is internal-only. **Not passed on by this wrapper — no effect here.** |
| `application_database_name` | `"crappdb"` | Yes | **Inert.** The database is always named after `$SERVICE` (hyphens → underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inert.** The user is always named after `$SERVICE`. |
| `application_description` | see `variables.tf` | Yes | Description recorded on the Cloud Run service. **Not passed on by this wrapper — no effect here.** |
| `application_display_name` | `"Element"` | Yes | Human-readable name for the platform UI and dashboards. **Not passed on by this wrapper — no effect here.** |
| `backup_file` | `"backup.sql"` | **No** | A bare **filename** — the module builds `gs://gcs-$SERVICE-backups/<file>` itself. |
| `container_build_config` | see `variables.tf` | Yes | Dockerfile path/content, context, `build_args`, target repo, `base_image` for the custom build. **Not passed on by this wrapper — no effect here.** |
| `container_resources` | see `variables.tf` | Yes | CPU/memory limits (optional `cpu_request`, `mem_request`). **Not passed on by this wrapper — size Element with `cpu_limit` and `memory_limit` (Lab 4).** |
| `db_password_env_var_name` | `""` | Yes | Extra env var holding the password (same secret as `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Yes | Same as above for MySQL plugins. **Not passed on by this wrapper — no effect here.** |
| `enable_postgres_extensions` | `false` | Yes | Validation only when deploying `App_CloudRun` directly — extensions are installed only when a wrapper module supplies them. **Not passed on by this wrapper — no effect here.** |
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe, which periodically checks whether the running container is healthy. If the probe fails failure_threshold consecutive times, Cloud Run restarts the container. Ensure the health check endpoint responds quickly and does not perform heavy operations. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. **Not passed on — the liveness probe comes from `liveness_probe` (Lab 14).** |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for an initialization or database setup job execution to finish before it aborts. Bounds the provisioners that run jobs via `gcloud run jobs execute --wait`, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own task timeout times (max_retries + 1), plus a margin. **Not passed on by this wrapper — no effect here.** |
| `min_instance_count` | `0` | Yes | Instances kept warm. `0` = scale to zero. Forwarded to the Element configuration (fixed in an earlier test, 2026-09-09); `1` removes cold starts and lets an uptime check be created (Lab 14). |
| `module_writable_secret_ids` | `{}` | Yes | Secret Manager secret IDs where the workload SA needs secretVersionAdder (write) access. Set by app modules whose post-install hooks write values back to SM. Leave empty when deploying standalone. **Not passed on by this wrapper — no effect here.** |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install in the application database after provisioning. Requires enable_mysql_plugins = true and a MySQL database_type. Common plugins: 'audit_log' (audit logging for compliance), 'validate_password' (password strength enforcement). Verify plugin availability for your specific MySQL version in Cloud SQL before enabling. Not referenced — the plugin list is derived from the application module configuration (local.selected_module.mysql_plugins) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `network_name` | `""` | Yes | VPC to attach to; empty = discover the `Services_GCP` network. **Not passed on by this wrapper — no effect here.** |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name used on the revision. **Not passed on by this wrapper — no effect here.** |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database after provisioning via a Cloud Run job. Requires enable_postgres_extensions = true and a PostgreSQL database_type. Common extensions: 'postgis' (geospatial), 'uuid-ossp' (UUID generation), 'pg_trgm' (trigram text search), 'pgcrypto' (cryptographic functions). Not referenced — the extension list is derived from the application module configuration (local.selected_module.postgres_extensions) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `prereq_subnet_cidr_override` | `""` | **No** | Primary subnet CIDR of the **inline** VPC (standalone mode only). Empty = a unique /24 derived per deployment. Ignored on a `Services_GCP` foundation, so this lab does not change it. **Not passed on by this wrapper — no effect here.** |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for an inline instance (standalone only). **Not passed on by this wrapper — no effect here.** |
| `sql_instance_name` | `""` | **No** | Target a specific instance instead of discovery. **Not passed on by this wrapper — no effect here.** |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe, which determines when the container is ready to receive traffic after starting. Cloud Run will not route requests to the instance until the startup probe succeeds. Use a generous period_seconds and failure_threshold for slow-starting applications. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. **Not passed on — the startup probe comes from `startup_probe` (Lab 14).** |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Element as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Point Element at your own Matrix homeserver, pin `application_version`, and trace the new image and revision |
| Lab 4 — Runtime & Scaling | Size CPU/memory, scale from zero to three instances, switch to the upstream prebuilt image and see what it loses, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of Element |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and see the rotation fields refuse a module with no database |
| Lab 7 — Backup & Maintenance | See why the database backup has nothing to back up here, and see that the retention setting has nothing to act on |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Watch the plan refuse custom SQL scripts without a bucket, and learn why Element's database guard would not fire |
| Lab 10 — Cloud Armor & CDN | Front Element with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | See why Element needs no storage, and add a bucket and GCS Fuse mount anyway to read them back |
| Lab 12 — Database Backend | Understand Element's "no database" configuration and the one database field left on the form |
| Lab 13 — Jobs & Scheduled Tasks | Add your own chained initialization jobs and a scheduled job that checks the client's configuration |
| Lab 14 — Observability & Health | Read Element's `/` probes, and add an uptime check (which needs a warm instance) and a custom alert |
| Lab 21 — Redis Cache | See the Redis fields inject variables a static client never reads, and the plan-time guard on them |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
