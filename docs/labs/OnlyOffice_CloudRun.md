---
title: "OnlyOffice on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy OnlyOffice on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# OnlyOffice on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/OnlyOffice_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the image
build, the first deploy and Document Server's slow first start; each feature lab 10–45 minutes;
every lab end to end about 8–9 hours.

ONLYOFFICE Document Server is the open-source editing and conversion engine behind ONLYOFFICE
Docs: it renders and co-edits Word, Excel and PowerPoint documents in the browser and converts
between formats, on behalf of a **host application** (Nextcloud, Seafile, a document management
system or your own code) that owns the files and the users. It has **no user accounts and no
admin UI of its own**; integrators talk to it over HTTP and sign every request with a shared JWT
secret.

The **OnlyOffice on Cloud Run** module deploys it as a Cloud Run v2 service (gen2) on port **80**
(the image's bundled nginx), backed by Cloud SQL for PostgreSQL 15 through the Cloud SQL socket
at `/cloudsql`, with Redis on the shared NFS server and the NFS share mounted at
`/opt/onlyoffice/storage`. It is a thin wrapper: the Document Server pieces come from the shared
OnlyOffice application configuration —

- a **custom image** built with Cloud Build `FROM onlyoffice/documentserver:<tag>` (the build
  argument `ONLYOFFICE_VERSION`; `application_version = "latest"` is pinned to `8.3.3`), which
  adds a start-up script and patches the vendor launcher's database wait so it accepts the Cloud
  SQL socket directory;
- the start-up script (`cloud-entrypoint.sh`), which maps the platform's `DB_PASSWORD` onto
  Document Server's `DB_PWD` and `REDIS_HOST`/`REDIS_PORT`/`REDIS_AUTH` onto
  `REDIS_SERVER_HOST`/`REDIS_SERVER_PORT`/`REDIS_SERVER_PASS`, points Document Server's file
  storage at the NFS share when one is mounted (`OO_STORAGE_DIR`), and then hands over to the
  image's own `run-document-server.sh` — which creates the database schema on first boot and
  starts nginx, the document and conversion services and an internal RabbitMQ under supervisord;
- the `db-init` job, which creates the PostgreSQL role and database;
- one generated secret, the **JWT secret** (`secret-<tenant><hash>-onlyoffice-jwt-secret`), with
  `JWT_ENABLED=true`, `JWT_HEADER=Authorization`, `JWT_IN_BODY=true` and `WOPI_ENABLED=false`.

Everything else — networking, secrets, jobs, backups, security and monitoring — comes from the
App_CloudRun foundation. The module also creates a `gcs-<service>-storage` bucket (and the
default `data` bucket), but nothing mounts them; Document Server's files go to the NFS share.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not
ONLYOFFICE's editing features. It is many labs in one: everyone deploys and verifies a baseline,
then you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  retrieving the JWT secret and making a signed request. Everyone does this.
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
| Task 1 | 1 | Deploy OnlyOffice with defaults, retrieve the JWT secret, make a signed request, and find every resource it created | 45–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Document Server as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Pin the Document Server version and trace the new image and revision it produces | 15–20 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, remove Document Server's slow cold start, and see why more than one instance needs care | 30–40 min | Yes (always-on instance) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL, and see why IAP does not suit an editing service | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager-backed environment variables and see credential-named values moved into Secret Manager automatically | 20 min | Negligible | None |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reschedule the database backup, take one on demand, and see which file a restore actually reads | 20–30 min | Low | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Stage ordered SQL scripts in a bucket and have the module run them against the app database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Document Server with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | See where Document Server keeps its files, and prove the conversion store on NFS survives a new revision | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Find Document Server's database and credentials, see which settings really name them, and run an automatic password rotation end to end | 30–40 min | Low | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own chained initialization job (keeping `db-init`) and a scheduled job that reports the size of the shared file store | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read Document Server's `/healthcheck` probes, create an uptime check and a custom alert policy | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | See which Redis variables the module injects, how the start-up script renames them for Document Server, and why this edition does not use them | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy ONLYOFFICE Document Server from the RAD platform, retrieve its JWT secret, and prove it
  converts a document for a signed caller and refuses an unsigned one.
- Locate every resource the module provisions, and know where Document Server keeps its files.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Recognise the settings this module shows but does not use.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, Cloud SQL, Redis, Artifact Registry, and
  shared service accounts this module depends on). You do not need to deploy
  this yourself first — the platform automatically detects whether it already
  exists in the target project and provisions it before this module if not (see
  Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** authenticated: `gcloud auth login` and `gcloud auth application-default login`.
- **Project Owner** (or equivalent) IAM on the project.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including everything in the feature labs — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` and `python3` on your workstation (Task 2 signs a request with Python's standard
  library), and the URL of any small `.docx` file reachable from the internet, for the
  conversion test.

Set these shell variables once; every task below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"          # the region you deploy into
```

Task 1 adds `SERVICE`, `SERVICE_URL`, `DB_SECRET` and `JWT_SECRET_NAME`.

## How to change settings in the feature labs

- **Update with advanced mode.** On the **Deployments** page, open your deployment, click **Update**, tick **Enable advanced mode** so every group is shown, change the inputs the lab names, and submit. The update runs the same plan/apply pipeline as the first deploy, with real-time logs. The HCL snippets in each lab show the *values* to enter in the form; field names match the variable names.
- **Update-safe vs not.** Fields flagged update-safe (the **Update-safe** column in each lab's settings table) can be changed on a running deployment. Changing an **unflagged** field raises a warning that the change may destroy or replace resources — for example a bucket, the database password, or the load balancer. Read the lab's *Step 2 — Apply* before confirming. When the deployment's **Enforce Update Safe** option is on, unflagged fields are read-only and the lab cannot be run until it is turned off.
- **Plan-time rejection is expected and instructive.** Several labs ask you to submit an invalid combination on purpose (CDN without Cloud Armor, IAP without users). The update fails at *plan* with an error naming the variable and nothing is changed — that is the guardrail working.
- **One lab at a time.** Apply, verify, then **Revert** before starting the next lab — unless a lab says a later one builds on it. A list you pass (jobs, buckets, volumes) replaces the list on the form, so repeat your own earlier entries and the form's default ones. The module's built-in jobs and volumes stay, unless you give an entry the same name.
- **Verify by reading the deployed object back.** A green apply proves only that Terraform finished. Every *Verify* step reads the live service, job, bucket, secret or policy, or exercises the endpoint. Group tests on this module found several settings that applied cleanly and did nothing; the read-back is the only reliable signal.
- **Group 0 variables are never shown on the form** — they are set by the platform or by a wrapper module. See the [Appendix](#appendix--group-0-platform-wiring-variables).

---

## Task 1 — Deploy the baseline [Automated]

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **OnlyOffice (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the wrapper image in Cloud Build (`FROM onlyoffice/documentserver:8.3.3`
   for the default `latest`), creates the database password and the JWT secret, runs the
   `db-init` job (it creates the role and the database and grants the role rights on the
   `public` schema), and starts the service. Document Server is heavy — it starts nginx, its
   document and conversion services and RabbitMQ under supervisord, and creates its schema on
   the first boot — so the startup probe asks every 5 seconds and allows 10 minutes
   before giving up. First deploys take roughly **25–40 minutes** (Cloud SQL and
   the image build dominate; both are skipped when `Services_GCP` already provides the database
   and the image is cached).

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~onlyoffice" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   JWT_SECRET_NAME=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~onlyoffice-jwt-secret" --format="value(name.basename())" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"
   echo "DB secret: $DB_SECRET"; echo "JWT secret: $JWT_SECRET_NAME"
   ```

   The JWT secret is named after the **tenant** prefix, not the service name
   (`secret-<tenant><hash>-onlyoffice-jwt-secret`), so filter on its suffix as shown.

The baseline with defaults: 2 vCPU / 4 GiB, scale to zero (`min_instance_count = 0`), at most one
instance (`max_instance_count = 1`), request-based CPU billing, HTTP startup and liveness probes on `/healthcheck`, the
Cloud SQL socket mounted at `/cloudsql`, the NFS share mounted at `/opt/onlyoffice/storage`
(`enable_nfs = true`) and used as Document Server's file store, Redis on the NFS server
(`enable_redis = true`), and three buckets — `gcs-$SERVICE-data` (from `storage_buckets`),
`gcs-$SERVICE-storage` (added by the OnlyOffice configuration) and the foundation's
`gcs-$SERVICE-backups`.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |

## Task 2 — Access & verify the baseline [Manual]

Document Server has no sign-in page and no administrator to create. The first-run steps are:
confirm it is healthy, fetch the JWT secret that every caller must share, and prove a signed
request works while an unsigned one is refused.

1. **Health.** `/healthcheck` is the path of both probes:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthcheck"   # expect 200
   ```

   With the default `min_instance_count = 0` the first request after an idle period starts an
   instance from cold, and Document Server takes minutes, not seconds, to be ready; the request
   waits or times out meanwhile. Retry until it answers 200. Lab 4 shows how to keep an instance
   warm.

2. **Check what Document Server was told** (names only for secrets):

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DB_TYPE','DB_HOST','DB_NAME','DB_USER','DB_PASSWORD','JWT_ENABLED','JWT_HEADER','JWT_IN_BODY','JWT_SECRET','WOPI_ENABLED','REDIS_HOST','REDIS_PORT','NFS_SERVER_IP','OO_STORAGE_DIR')})"
   ```

   Expected: `DB_TYPE=postgres`; `DB_HOST` the socket directory `/cloudsql/<project>:<region>:<instance>`;
   `DB_NAME` and `DB_USER` the tenant-prefixed names the foundation created (not `onlyoffice`);
   `DB_PASSWORD` and `JWT_SECRET` secret references; `JWT_ENABLED=true`, `WOPI_ENABLED=false`;
   `REDIS_HOST` equal to `NFS_SERVER_IP`; and `OO_STORAGE_DIR=/opt/onlyoffice/storage`.
   `DB_PWD` and `REDIS_SERVER_HOST`, the names Document Server reads, are not in the revision:
   the start-up script derives them when the container starts, and prints them (without the
   password) to the log:

   ```bash
   gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"cloud-entrypoint\"" \
     --project="$PROJECT" --limit=20 --format="value(textPayload)"
   ```

   Expect `Using external Redis at <ip>:6379`, and `…/App_Data/cache/files ->
   /opt/onlyoffice/storage (shared, durable)`.
   *`REDIS_SERVER_HOST` set to the NFS server's IP was observed in the 2026-09-10 baseline.*

3. **Retrieve the JWT secret.** Every host application you connect (Nextcloud, Seafile, your
   own) must be configured with this value and with `$SERVICE_URL` as the Document Server
   address:

   ```bash
   export OO_JWT=$(gcloud secrets versions access latest --secret="$JWT_SECRET_NAME" --project="$PROJECT")
   echo "${#OO_JWT} characters"   # 48: the module generates it once and keeps it across revisions
   ```

4. **Prove JWT is enforced.** Ask Document Server to convert a public `.docx` to PDF, first
   without a token, then signed with the secret (HS256 over `{"payload": <request>}`, sent in the
   `Authorization` header that `JWT_HEADER` names):

   ```bash
   export DOCX_URL="<a-public-docx-url>"
   python3 - <<'PY'
   import base64, hashlib, hmac, json, os, time, urllib.request
   b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()
   body = {"async": False, "filetype": "docx", "outputtype": "pdf",
           "key": "lab-%d" % int(time.time()), "title": "lab.docx", "url": os.environ["DOCX_URL"]}
   def call(headers):
       req = urllib.request.Request(os.environ["SERVICE_URL"] + "/ConvertService.ashx",
                                    data=json.dumps(body).encode(), method="POST",
                                    headers={"Content-Type": "application/json", "Accept": "application/json", **headers})
       return urllib.request.urlopen(req, timeout=120).read().decode()
   print("unsigned:", call({}))
   head = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
   claims = b64(json.dumps({"payload": body}).encode())
   sig = b64(hmac.new(os.environ["OO_JWT"].encode(), (head + "." + claims).encode(), hashlib.sha256).digest())
   print("signed:  ", call({"Authorization": "Bearer " + head + "." + claims + "." + sig}))
   PY
   ```

   (Export `SERVICE_URL` first if your shell did not: `export SERVICE_URL`.) Expected: the
   unsigned call returns an error object with code `-8` (invalid token); the signed call returns
   `endConvert: true` and a `fileUrl` pointing back at this service. *An unsigned request
   rejected with `Error -8`, and a signed `docx → pdf` conversion returning a 169,106-byte PDF,
   were observed in the 2026-09-10 baseline; the exact
   request used there is not recorded, so this script is the documented ONLYOFFICE conversion
   API rather than a replay.* Download the PDF from `fileUrl` promptly — see the `secretString`
   note in Task 5.

5. **See what the baseline provisioned:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE OR name~onlyoffice-jwt" --format="value(name)"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
     | grep -E "mountPath|path: /|server:"
   ```

   Expect the database password and the JWT secret; the `db-init` job (plus the foundation's
   database and backup jobs); the three buckets from Task 1; and two volume mounts, `/cloudsql`
   and the NFS share at `/opt/onlyoffice/storage`.

**Never rotate the JWT secret casually.** Every connected host application holds a copy; a new
value breaks every integration until each host is updated.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Document Server as its own least-privilege service account inside a shared project.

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
resource_labels              = { environment = "lab", team = "documents" } # lowercase keys/values
dedicated_service_account_id = "onlyoffice-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Step 2 — Apply

Expect new IAM bindings and the dedicated account (created on first use), notification channels
and three alert policies, label changes on existing resources, and a **new revision** (the
service account is part of the revision template). About 5–8 minutes.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: onlyoffice-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~onlyoffice-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Document Server still starts under the new identity (JWT secret, DB and NFS all reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthcheck"   # expect 200
```

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- Read the secret's IAM policy to see the per-secret grant:
  `gcloud secrets get-iam-policy "$JWT_SECRET_NAME" --project="$PROJECT"`.
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves Document Server back to the shared account.
- The JWT secret is named after the tenant, not the service, but it is still this application's
  secret: the dedicated account is granted it like the database password.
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

> **Objective:** version Document Server deliberately, trace a version change through to a new image and revision, and see what the two naming fields change.

**You will:** pin `application_version` and watch a new build and revision roll out · set a
display name and description and read them back · confirm which name must never change.
**Time:** 15–20 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"onlyoffice"` | **No** | Internal identifier for the application. Used as a base name for Cloud Run service and Secret Manager secrets. (e.g., 'onlyoffice') |
| `display_name` | `"ONLYOFFICE Document Server"` | Yes | Human-readable name for the application. Shown in the platform UI. (e.g., 'ONLYOFFICE Document Server') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'ONLYOFFICE Document Server on Cloud Run') |
| `application_version` | `"latest"` | Yes | ONLYOFFICE Document Server image tag. Increment to trigger a new image build and revision. 'latest' is pinned to a sane tag at build time. (e.g., '8.3.3') |

**What each setting really does in this module.**

- `application_version` is the `onlyoffice/documentserver` tag the wrapper image is built from:
  it becomes the `ONLYOFFICE_VERSION` build argument, not `APP_VERSION` (which the foundation
  injects itself and would override). The default `latest` is **pinned to `8.3.3`** by the
  OnlyOffice configuration, so "latest" here does not follow upstream; set an explicit tag to
  move.
- `display_name` becomes the application display name the foundation uses (dashboards and the
  platform UI); `description` becomes the Cloud Run service's description. The Group 0
  `application_display_name` and `application_description` fields are not passed on by this
  wrapper (see the Appendix).

#### Step 1 — Configure

```hcl
application_version = "<an onlyoffice/documentserver tag>"   # e.g. a published 8.x tag; was "latest" (= 8.3.3)
display_name        = "ONLYOFFICE (lab)"
description         = "Document Server lab deployment"
```

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build (several minutes — the base
image is large) and creates a new revision, whose first start takes Document Server's usual
minutes. The name fields update the service in place. Nothing is destroyed.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# The image the revision runs, and the build that produced it
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"

# A new revision now serves 100% of traffic
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"

# Description recorded on the service
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description
```

Expect a new image reference (or digest), a new revision at 100%, the new description, and
`/healthcheck` still answering 200 once the revision is ready. The build log shows
`FROM onlyoffice/documentserver:<your tag>` and the `sed` patch's `grep -q` check passing.

#### Explore further

- Re-apply with the *same* version: no new build or revision is created — a rebuild needs a
  version change.
- With `latest`, read the image **digest** from the revision rather than trusting the tag
  (`gcloud run revisions describe <rev> --format="value(status.imageDigest)"`).
- **The build guards the launcher patch.** The Dockerfile patches the vendor
  `run-document-server.sh` so its database wait accepts the Cloud SQL socket directory, then runs
  `grep -q` on the result. If a future tag changes that script's wording, the **build fails**
  instead of shipping an image that waits for the database forever.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the
  form does not warn. Both are embedded in every resource name; a change creates a new service,
  database and secrets — including a new JWT secret, which breaks every connected host — and
  orphans the old ones.
- A tag that does not exist fails the build, and the service keeps the previous revision.
- Take a database backup (Lab 7) before moving `application_version` in either direction;
  downgrades were not tested.

#### Revert

```hcl
application_version = "latest"
display_name        = "ONLYOFFICE Document Server"
description         = "ONLYOFFICE Document Server - collaborative online office document editing"
```

Moving back to `latest` triggers another build (of `8.3.3`).

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Document Server correctly, remove its slow cold start, and understand why
> running more than one instance needs care.

**You will:** raise CPU/memory · keep a warm instance with always-allocated CPU · tag and split
traffic between revisions · see which runtime fields are live and which must not change.
**Time:** 30–40 min · **Cost:** yes — `min_instance_count = 1` with always-allocated CPU bills
an instance around the clock (at 2 vCPU / 4 GiB this is the dominant cost of the deployment) ·
**Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision infrastructure only. |
| `container_image_source` | `"custom"` | Yes | Determines how the container image is sourced. Use 'prebuilt' to deploy an existing image directly, or 'custom' to build a modified image from source using Cloud Build. |
| `container_image` | `""` | Yes | Full URI of the container image to deploy. Leave blank to use the default ONLYOFFICE Document Server image. |
| `cpu_limit` | `"2000m"` | Yes | CPU limit allocated to each container instance. (e.g., '2000m') |
| `memory_limit` | `"4Gi"` | Yes | Memory limit allocated to each container instance. Document Server bundles Postgres/Redis/RabbitMQ/nginx/converters and needs at least 4Gi for reliable operation. (e.g., '4Gi') |
| `cpu_always_allocated` | `true` | Yes | When true, the container has computing time for as long as it runs (cpu_idle=false, instance-based billing). Defaults to TRUE for this module: The Document Server saves a document some seconds after the last person has closed it, when no request is open any more. With false that save waits until the container gets computing time again (103 seconds in our test), and is lost if the container ends abruptly before. The container still scales to zero with min_instance_count = 0; Google ends an idle one after up to about 15 minutes, and that time is billed. |
| `container_resources` | `null` | Yes | CPU and memory resource limits allocated to each container instance. cpu_limit is specified in millicores (e.g., '2000m'). memory_limit is specified in Mi or Gi (e.g., '4Gi'). When set, overrides cpu_limit and memory_limit. |
| `min_instance_count` | `0` | Yes | Minimum number of Cloud Run container instances to keep running. Set to 0 to enable scale-to-zero. Set to 1 or more to eliminate cold starts. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Largest number of containers. Keep 1: people in the same document must be in the same container. |
| `container_port` | `80` | Yes | TCP port that ONLYOFFICE Document Server (nginx) listens on inside the container. Defaults to 80. |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended). |
| `timeout_seconds` | `300` | Yes | Maximum request duration in seconds before Cloud Run returns a 504. (e.g., 300) |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar for secure PostgreSQL Unix socket connections. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Cloud Run service resource. |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Always true for OnlyOffice (Docker Hub image). |
| `traffic_split` | `[]` | Yes | Traffic allocation across Cloud Run revisions for canary deployments. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. (e.g., 'http1' or 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path for the Cloud SQL Auth Proxy Unix socket. (e.g., '/cloudsql') |

**Module-specific notes.**

- `cpu_limit` and `memory_limit` size the container; `container_resources`, when set, replaces
  both. Document Server runs nginx, its document and conversion services and RabbitMQ in one
  container, and the module's own description sets **4 GiB as the floor** for reliable
  operation.
- `container_image_source` must stay `custom`: `prebuilt` would deploy the upstream image
  without the start-up script (so no `DB_PWD`, no `REDIS_SERVER_HOST`, no NFS file store) and
  without the launcher patch, and the revision would wait forever for a database host it can
  never reach through a socket path. `container_image` is only for a `prebuilt` image.
- `container_port` must stay `80`, where the bundled nginx listens.
- Keep `enable_cloudsql_volume = true`. With it, `DB_HOST` is the socket directory and the
  proxy handles TLS. Turned off, `DB_HOST` becomes the private IP over plain TCP, and nothing in
  the OnlyOffice configuration sets an SSL mode for Document Server's database client; that path
  was never tested.

#### Step 1 — Configure

```hcl
cpu_limit            = "4000m"   # conversions are CPU-bound
memory_limit         = "8Gi"     # headroom above the 4 GiB floor
cpu_always_allocated = true      # keep the services under supervisord running between requests
min_instance_count   = 1         # no multi-minute cold start for the first editor of the day
max_instance_count   = 1         # the default, one instance: see "Why one instance" below
timeout_seconds      = 600       # large conversions
service_labels       = { tier = "documents" }
service_annotations  = { "lab/owner" = "<your-email>" }
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**, which then needs Document
Server's start-up time before it takes traffic. About 5–10 minutes.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Expected: `cpu: 4000m` (or `'4'`), `memory: 8Gi`, `minScale: '1'`, `maxScale: '1'`,
`cpu-throttling: 'false'` (always-allocated), `timeoutSeconds: 600`, plus your label and
annotation. Then confirm an instance stays warm: wait 20 minutes without traffic and time a
request — it should answer quickly instead of paying a cold start.

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthcheck"
```

**Why one container.** The community edition keeps an open document, and who is in it, in the memory of one
container, and each container signs the download links with its own secret. Measured on Cloud Run on
2026-12-27: with two containers in use, opening the document ended with "Download failed" (403); with
one, six browsers edited the same document and saw each other's text. Redis does not help: this
edition does not use it.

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
  REVISION entry without `revision`, fail the plan. A split also runs two revisions at once, with
  the same caveats as two instances.
- **Request-based CPU with a warm instance.** Set `cpu_always_allocated = false` but keep
  `min_instance_count = 1`: the instance stays alive, but CPU is throttled between requests, so
  the internal services and the conversion queue run slowly while no request is in flight. The
  module's own description records this trade-off; its effect on Document Server was not
  measured.
- Try `min_instance_count = 3` with `max_instance_count = 2` to see the plan-time validation.

#### Watch out for

- `memory_limit` below `4Gi`: the module's description records 4 GiB as the minimum.
- `container_port` must stay 80, and `execution_environment = "gen1"` is refused at plan time
  while NFS is on.
- `min_instance_count = 1` is what makes the uptime check in Lab 14 possible; returning to 0
  removes it.
- Every new revision or instance generates a new `secretString`, so download links issued before
  a rollout stop working after it; the host application simply requests the conversion again.

#### Revert

```hcl
cpu_limit            = "2000m"
memory_limit         = "4Gi"
cpu_always_allocated = true
min_instance_count   = 0
max_instance_count   = 1
timeout_seconds      = 300
traffic_split        = []
service_labels       = {}
service_annotations  = {}
```

Reverting creates one more revision and stops the always-on billing.

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Document Server's `run.app` URL, and see why
> Google sign-in (IAP) in front of an editing engine breaks the host applications that call it.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails.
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

In-place update, about 2 minutes. No new database or storage changes.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])"   # expect internal
curl -s "$SERVICE_URL/healthcheck" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/healthcheck` returns 200.

**Who must reach Document Server.** Two kinds of caller: the **browsers** of the people editing
(the editor page loads Document Server's scripts and keeps a live connection to it), and the
**host application's server** (conversion requests, and Document Server's own callbacks to the
host when a document is saved). `internal` ingress suits only a host that runs inside the same
VPC *and* users whose browsers reach Document Server some other way, such as through the load
balancer in Lab 10.

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthcheck"`
  now returns **403**, while a browser signed in as an authorised user reaches it. *Code only on
  this module.* Note what that means: the host application's **server** is not a signed-in
  browser, so its conversion and editor requests are refused too unless it presents an IAP
  token. IAP therefore protects Document Server only when the host is built to authenticate to
  IAP; for ordinary integrations, rely on the JWT secret instead.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Document Server
  reachable by nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Document Server's outbound calls — fetching the
  source document from the host and posting the save callback — through the VPC and Cloud NAT.
  Use it when the host is only reachable on a private address; with the default
  `PRIVATE_RANGES_ONLY`, private addresses already go through the VPC and public ones straight
  out. Check the service still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; nginx's 404 from inside
  the container = wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- The JWT secret, not the network, is what stops strangers using your Document Server: with
  the default `ingress_settings = "all"` anyone can reach the URL and its static pages, but only
  signed requests to open or convert a document are honoured.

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

> **Objective:** pass configuration and credentials to Document Server safely, and see the
> module keep credential-looking values out of plain text.

**You will:** add plain env vars · reference an existing Secret Manager secret · watch a
credential-named variable get converted to a secret automatically.
**Time:** 20 min · **Cost:** negligible (one or two secrets) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision. Use for non-sensitive ONLYOFFICE Document Server configuration. (e.g., &#123; WOPI_ENABLED = "false" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of env var name to secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values written directly into Secret Manager during deployment. Use when the secret value is known at plan time and must be injected without referencing an existing secret. All values are treated as sensitive. (e.g., &#123; MY_API_KEY = "secret-value" }) |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created before proceeding. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets in Secret Manager. (e.g., '2592000s' for 30 days) |

#### Step 1 — Configure

Create the secret you will reference (pinned to your region, which RAD-managed projects require):

```bash
printf 'lab-secret-value' | gcloud secrets create oo-lab-marker --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  TZ                = "UTC"
  OO_LAB_MARKER     = "group-6"
  LAB_PASSWORD      = "not-a-real-password"   # credential-named: will be moved to Secret Manager
}
secret_environment_variables            = { OO_LAB_SECRET = "oo-lab-marker" }
protect_sensitive_environment_variables = true
secret_propagation_delay                = 60
```

#### Step 2 — Apply

Expect one new secret (for `LAB_PASSWORD`), IAM grants on the secrets, and a new revision.
About 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "name: (TZ|OO_LAB_MARKER|OO_LAB_SECRET|LAB_PASSWORD|JWT_SECRET)" -A4
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE-env-lab-password"
```

Expected: `TZ` and `OO_LAB_MARKER` have plain `value:` lines; `OO_LAB_SECRET`, `LAB_PASSWORD`
and the module's own `JWT_SECRET` have `secretKeyRef` blocks (no plaintext); a secret named
`secret-$SERVICE-env-lab-password-...` exists. Document Server ignores the `*LAB*` variables;
they only show the mechanism.

#### Explore further

- Set `protect_sensitive_environment_variables = false` and re-apply: `LAB_PASSWORD` now shows
  as plain text to anyone with read access to the service — the reason the default is `true`.
- Reference a secret that does not exist: the plan prints a warning naming it (it does not fail),
  and the revision then fails to start because the secret cannot be resolved.
- **Real Document Server settings go in the same map** and override the module's own values,
  because `environment_variables` is merged last. For example `WOPI_ENABLED = "true"` would turn
  on the WOPI protocol (`/hosting/discovery` answered 404 in the baseline because it is off).
  *Code only* — not run on this module; enable WOPI only for a host that speaks it.

#### Watch out for

- Secrets are read when an instance starts. Adding a new version of a referenced secret reaches
  Document Server only on the next revision or instance restart.
- In a RAD-managed project, secrets must be pinned to the deployment region; a secret with
  automatic (global) replication is refused by the location policy.

#### Revert

```hcl
environment_variables                   = {}
secret_environment_variables            = {}
protect_sensitive_environment_variables = true
secret_propagation_delay                = 30
```

Then delete the secret you created: `gcloud secrets delete oo-lab-marker --project="$PROJECT" --quiet`.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** schedule database backups, take one on demand, and understand what this module lets you restore.

**You will:** change the backup schedule and retention · run an on-demand backup and find the
file · see which file a restore actually reads.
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

**What is worth backing up here.** Document Server's database holds editing-session state,
not your documents: the documents live in the host application, and Document Server keeps only
working copies, its conversion cache and the `forgotten` store on the NFS share. The backup is
still worth having — it is what lets a restored deployment pick up interrupted sessions — but it
is not a backup of anyone's files.

**`backup_file` is a bare file name** inside `gs://gcs-$SERVICE-backups/`, default `backup.sql`.
Unlike the Foundation's sample app, the OnlyOffice configuration ships **no** `backup.sql`, so
`enable_backup_import = true` has nothing to read until you upload a dump under that name.

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"    # daily 04:30 UTC
backup_retention_days = 21
```

#### Step 2 — Apply

**Update**. Updates the Cloud Scheduler job and the backup job's retention setting (~2 min).

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Schedule and retention
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now and find the file
gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"
```

Expect the new schedule, a single lifecycle rule that only clears `unfinished-backups/`
after 2 days (the 21 days are applied by the backup job: from its next run it removes
archives in `backups/` older than that and keeps the newest three), and a new dump file in
the backups bucket after the export.

#### Explore further

- Trigger the scheduled path instead of the job: `gcloud scheduler jobs run "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION"`.
- **Restoring (read from the code, not run on this module).** A backup goes only into an **empty** database; on a site that has data the import stops and changes nothing. So make a second deployment with another `application_name` and `deploy_application = false`, and copy the backup file into its backups bucket. Then update that deployment with `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (the file name only) and `backup_format = "auto"`. Check the result, then set `enable_backup_import = false`.

#### Watch out for

- An import never replaces the data of a running site: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Set `enable_backup_import = false` and update again.
- `backup_file` is a filename, not a URI. A wrong name fails the import job, and the apply with
  it.
- An import that fails with `password authentication failed` usually means the database password
  and secret have diverged (Lab 12); re-run `$SERVICE-db-create`, then `$SERVICE-db-init`.

#### Revert

```hcl
backup_schedule       = "0 2 * * *"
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
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger for automatic deployment from GitHub. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository. (e.g., 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Yes | GitHub Personal Access Token for Cloud Build authentication. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced configuration for the Cloud Build trigger. |
| `enable_cloud_deploy` | `false` | **No** | Switches CI/CD from direct Cloud Build deployments to a Cloud Deploy pipeline. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of promotion stages for the Cloud Deploy pipeline. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image and lets Cloud Run check images against the project's Binary Authorization policy. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the policy requires attestations. The policy belongs to the whole project and is set in Services_GCP (binauthz_evaluation_mode). |

#### Step 1 — Configure

Binary Authorization (no external setup):

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` is not on this module's form and is not passed on (Appendix): the
policy mode is whatever the project's Binary Authorization policy already says, and
`ALWAYS_ALLOW` when the foundation creates it.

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

- **Guard rail.** Submit `enable_cloud_deploy = true` without `enable_cicd_trigger`: the plan fails with an explicit message.
- **Cloud Deploy** *(external)*: with the trigger working, set `enable_cloud_deploy = true`. Inspect `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` and the stage services `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. Promotion into `prod` waits for approval (`require_approval = true`).

#### Watch out for

- **This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations; that is set in `Services_GCP` (`binauthz_evaluation_mode`) and counts for the whole project, rollbacks included.
- Cloud Deploy is a **second code path**: each stage has its own service, database and jobs. A Cloud Deploy prebuilt deployment mirrors its image like the direct path.
- The GitHub token is needed only for the first connection; it is then kept in Secret Manager.

#### Revert

Set `enable_binary_authorization = false` (and `enable_cicd_trigger = false`, `enable_cloud_deploy = false` if you set them). The service drops its policy reference; the trigger and pipeline are removed. The attestor and the signing key belong to the whole project and are not removed.

---

### Lab 9 — Custom Initialisation & SQL (Group 9)

> **Objective:** run your own ordered SQL scripts against the Document Server database as part of a deployment.

**You will:** stage two interdependent scripts in a bucket · run them through the module's job · prove they ran in lexicographic order with the app user's privileges.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket for the scripts. This lab uses the module's default `gcs-$SERVICE-data` bucket, which always exists while `create_cloud_storage = true`.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket after provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing custom SQL scripts. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket for SQL scripts. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as the root database user. |

#### Step 1 — Configure

Stage two scripts where the second depends on the first, so the wrong order would fail loudly.
They use their own table and do not touch Document Server's tables:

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

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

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
- Do not edit Document Server's own tables this way: it creates and owns that schema itself on
  first boot.
- `use_root = true` runs arbitrary SQL with instance-wide privileges on a **shared** instance.

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket/path; apply. Delete the staged files: `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. The `lab_order` table stays in the database.

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Document Server behind a global HTTPS load balancer with a web application firewall,
> optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Document Server on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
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

# Document Server through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/healthcheck"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/healthcheck?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/healthcheck?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/healthcheck"                            # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**.

#### Explore further

- **Custom domain:** create an `A` record for `docs.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["docs.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/healthcheck" | grep -i location`.
- Check CDN hits on the editor's static scripts — the integration script host applications
  load is `/web-apps/apps/api/documents/api.js` — with
  `curl -sI "https://$LB_HOST/web-apps/apps/api/documents/api.js" | grep -i -E "age|cache"` on
  repeated requests. Conversion and editing requests are dynamic and are not cached.
- Rerun the signed conversion from Task 2 against `https://$LB_HOST` and look at the host in the
  returned `fileUrl`. *Not measured on this module*: if the WAF's preconfigured rules flag a
  document request, the editor fails behind the LB while working on `run.app` — read the
  policy's logs before loosening anything.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- **Reconfigure every host application** to use `https://$LB_HOST` (or your domain) as the
  Document Server address once Cloud Armor is on: the `run.app` URL it was using is now closed.
- Editing sessions keep a long-lived connection to Document Server. On Cloud Run such a
  connection is a request like any other and is cut at `timeout_seconds` (Lab 4, default 300 s);
  the editor has to reconnect each time. How the editor behaves at that cut was not measured.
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

> **Objective:** see where Document Server keeps its files, add a bucket and a GCS Fuse mount
> safely, and prove the conversion store on NFS survives a new revision.

**You will:** read the NFS-backed file store the start-up script configured · add a bucket and a
GCS Fuse mount · do a write–restart–read on the share.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised in the reference test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | see `variables.tf` | **No** | List of GCS buckets to provision for the application. |
| `enable_nfs` | `true` | **No** | Provisions a shared network folder (NFS) for OnlyOffice attachment storage. |
| `nfs_mount_path` | `"/opt/onlyoffice/storage"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/opt/onlyoffice/storage') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes using GCS Fuse. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and enables CMEK encryption on storage buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption on the Artifact Registry repository. |

**What each setting really does in this module.**

- `enable_nfs` mounts the shared NFS server's per-application directory at `nfs_mount_path` and
  is **load-bearing twice**. The wrapper passes the same path to the container as
  `OO_STORAGE_DIR`, and the start-up script makes Document Server's working folder
  (`App_Data/cache/files`) a link to it — that is where conversions and the `forgotten` store (documents whose editing session
  ended unsaved) go. And with `redis_host` empty, the NFS server is also the Redis server (Lab
  21); a plan-time check refuses `enable_nfs = false` unless you give a `redis_host`. Its
  description says "Cloud Filestore"; in practice it is the shared NFS VM that `Services_GCP`
  provides.
- `nfs_mount_path` moves the mount **and** the file store together, because both read the same
  variable. Files already on the share stay under the old layout.
- `storage_buckets` defaults to one `data` bucket; the OnlyOffice configuration adds a
  `storage` bucket on top, which stays whatever you put in the list. **Neither is mounted or
  used by Document Server.** `gcs_volumes` is empty by default, so adding one removes nothing.

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data" },                                   # keep the default bucket
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the extra mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry with the same name
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-media` and rolls a new revision with the extra volume. About 5–10 minutes
including Document Server's start-up.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-media at /mnt/gcs-media, the NFS volume at /opt/onlyoffice/storage, and /cloudsql
```

**Write–restart–read on the file store.** Run the signed conversion from Task 2 Step 4 (use a new
`key`), then force a new revision and list the share from a job — Lab 13's `share-size` job
mounts the same directory:

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud run jobs execute "$SERVICE-share-size" --project="$PROJECT" --region="$REGION" --wait   # after Lab 13
gcloud logging read "resource.labels.job_name=\"$SERVICE-share-size\"" --project="$PROJECT" \
  --limit=20 --format="value(textPayload)"
```

Expect `data/conv_<your key>…` and `forgotten/` on the share, owned by uid 105, after the
revision change. *A conversion landing in `data/conv_…/output.pdf` on the share, owned by uid
105, with `forgotten/` beside it, was observed on Cloud Run in the 2026-09-10 baseline.* (The next **Update** removes the `LAB_RESTART` variable
again; that is harmless.)

#### Explore further

- Read the start-up log line that proves the store was moved:
  `…/App_Data/cache/files -> /opt/onlyoffice/storage (shared, durable)` (Task 2 Step 2). With
  `enable_nfs = false` *and* a `redis_host` the line reads `OO_STORAGE_DIR unset/not writable;
  documents in work stay on this container's own disk`, and every conversion and unsaved document lives only as
  long as the instance.
- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.

#### Watch out for

- **A mount on the share is not proof it is used.** Before an earlier fix this module mounted the same
  share and wrote nothing to it. Prove it with a write–restart–read, as above.
- Removing an entry from `storage_buckets` (including the default `data`) deletes that bucket and
  its contents (`force_destroy` defaults to true).
- Do not turn `enable_nfs` off: it removes both the durable file store and, unless you set
  `redis_host`, Redis.

#### Revert

```hcl
storage_buckets = [{ name_suffix = "data" }]
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-media` and removes the mount.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** find Document Server's database identity, see which settings really name it, and rotate its password automatically without breaking the service.

**You will:** read the database name, user and host from the revision · confirm which variables
are inert · enable automatic password rotation and run it end to end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine. OnlyOffice requires PostgreSQL. (e.g., 'POSTGRES_15') |
| `db_name` | `"onlyoffice"` | Yes | Name of the PostgreSQL database for OnlyOffice. (e.g., 'onlyoffice') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"onlyoffice"` | Yes | Username of the PostgreSQL database user for OnlyOffice. (e.g., 'onlyoffice') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database user password. Valid range: 16-64. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after password rotation before restarting the Cloud Run service. (e.g., 90) |

**`db_name` and `db_user` do not name anything.** The foundation always creates the database and
user under names derived from the service name (`$SERVICE`, hyphens become underscores) and
injects those as `DB_NAME` and `DB_USER`; the `db-init` job and Document Server both read those.
Leave both at their defaults. `database_type` must stay a PostgreSQL version: a plan-time check
refuses MySQL. The `DB_*` alias variables (`db_host_env_var_name` and the rest) are
platform-wiring variables in this module (Appendix), not on the form; Document Server does not
need them — the start-up script already maps `DB_PASSWORD` onto the `DB_PWD` it reads.

#### Step 1 — Configure

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 90
```

#### Step 2 — Apply

**Update**. Adds the rotation job, a dispatcher service, an Eventarc trigger and a dedicated
rotator service account (~4 min).

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# The database identity the revision uses
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_NAME|DB_USER|DB_PASSWORD"
```

Expect `DB_HOST = /cloudsql/<project>:<region>:<instance>`, `DB_NAME` and `DB_USER` equal to the
service name with underscores, and `DB_PASSWORD` as a secret reference.

Now rotate the password end to end:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Expect a rotation-complete line, a new `ENABLED` version and the previous one `DISABLED` (kept
for rollback). Instances read the password at start-up — the start-up script copies it into
`DB_PWD` once — so force a fresh instance (apply an **Update** with a harmless change such as
`environment_variables = { ROTATION_CHECK = "1" }`), wait for `/healthcheck` to answer 200, and
repeat the signed conversion from Task 2, which needs the database. Check the revision log for
connection errors:

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 | grep -i -E "password authentication|ECONNREFUSED|database"
```

Rotation also runs on its own schedule: `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Explore further

- Set `db_name = "labdb"` and apply: no `labdb` database appears
  (`gcloud sql databases list --instance=<instance> --project="$PROJECT"`) and `DB_NAME` is
  unchanged.
- Submit `database_type = "MYSQL_8_0"` and read the plan error: OnlyOffice supports PostgreSQL
  only.

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** It writes a
  new password to Secret Manager while the database still holds the old one. Recover by
  re-running the idempotent database jobs:
  `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`,
  then `"$SERVICE-db-init"` (it also re-sets the role's password). Use
  `enable_auto_password_rotation` to change passwords.
- **Do not change `database_type`** on a running deployment, even between PostgreSQL versions:
  the form permits it, but the schema Document Server created lives in the current database.
- Keep `enable_cloudsql_volume = true` (Lab 4).

#### Revert

Set `enable_auto_password_rotation = false` and apply. The rotation job, dispatcher, trigger and
rotator account are removed; the database keeps the most recent password, which matches the
latest secret version.

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring jobs around Document Server without losing
> the module's essential `db-init` job.

**You will:** chain your own job after the built-in `db-init` job · add a nightly job that
reports the size of the shared file store · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed during deployment to initialise OnlyOffice. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks for OnlyOffice maintenance. |

**How the module's own job is replaced.** Your jobs run alongside OnlyOffice's own `db-init`; the
jobs are merged by name. Only a job of yours named `db-init` replaces it, and then it must do the
same work, as below.

#### Step 1 — Configure

```hcl
initialization_jobs = [
  { # your job, chained after db-init
    name = "lab-marker", description = "Write a marker to the NFS share"
    image = "alpine:3.19", mount_nfs = true, depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"]
    args = ["date -u > /opt/onlyoffice/storage/lab-marker.txt && echo 'lab init job ran' && cat /opt/onlyoffice/storage/lab-marker.txt"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "share-size", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["du -sh /opt/onlyoffice/storage && ls -lnR /opt/onlyoffice/storage | head -60"]
  mount_nfs = true, cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Step 2 — Apply

Creates `$SERVICE-lab-marker`, `$SERVICE-share-size` and the scheduler trigger, and runs the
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

gcloud scheduler jobs describe "$SERVICE-share-size-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-share-size-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-share-size\"" --project="$PROJECT" \
  --limit=60 --format="value(textPayload)"                       # size, then the listing
```

Expected: each init job succeeded in chain order (`lab-marker` completes after `db-init`), the
scheduler is `ENABLED` with your cron, and the manual run logs the share's size and lists
`lab-marker.txt` beside Document Server's `data/` and `forgotten/` directories (once a
conversion has run).

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- Count the `forgotten/` entries over time with the same job: they are documents whose editing
  session closed without the host saving them, which the host can still recover.

#### Watch out for

- Jobs you list in `initialization_jobs` run **alongside** the built-in `db-init`. A job with the same name **replaces** the built-in one, so it must do the same work.
- A relative `script_path` is resolved from the **foundation's** directory (`modules/App_CloudRun`),
  which is why the job in the example reaches the OnlyOffice script through `../OnlyOffice_Common/`.
- Init jobs bypass the image's entrypoint; they are plain containers with your command.
- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.
- Never delete under `data/` or `forgotten/` from a job while editors are open.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

The module's default `db-init` comes back; your jobs and the trigger are deleted. The marker file
stays on the share; it is a few bytes.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** read Document Server's probes, get an uptime check that pages you, and add your
> own metric alert.

**You will:** inspect the live probes and their start-up budget · create an uptime check on
`/healthcheck` · add a request-volume alert.
**Time:** 20 min · **Cost:** small (uptime check; an always-on instance is required — see
below) · **Prerequisites:** `min_instance_count >= 1` (Lab 4) for the uptime check, and
`support_users` (Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. It asks every 5 seconds from the start, because nobody gets in before the first good answer, and allows 10 minutes, the most Cloud Run permits, for a slow first start. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. |
| `startup_probe_config` | see `variables.tf` | Yes | Cloud Run service-level startup probe configuration. Determines when the container is ready to receive traffic after starting. Document Server is heavy and slow to become ready on first boot. |
| `health_check_config` | see `variables.tf` | Yes | Cloud Run service-level liveness probe configuration. Periodically checks whether the running container is healthy. If it fails failure_threshold consecutive times, Cloud Run restarts the container. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

**Which probe settings are live.** `startup_probe` and `liveness_probe` are the live ones: the
OnlyOffice configuration passes them to the foundation, which builds the revision's probes from
them. Both default to HTTP `GET /healthcheck` on port 80. The startup probe asks every 5
seconds from the start and allows 120 failures — 10 minutes in all — because Document Server
starts several services and creates its schema on first boot. `startup_probe_config` and
`health_check_config` are not used by this module.

#### Step 1 — Configure

```hcl
min_instance_count  = 1      # Group 4: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/healthcheck", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "oo-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
  duration_seconds   = 300
  aggregation_period = "300s"
}]
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthcheck"
  initial_delay_seconds = 120, timeout_seconds = 10, period_seconds = 60, failure_threshold = 3
}
```

#### Step 2 — Apply

Creates the uptime check, its failure alert (when `support_users` is set) and your alert policy,
and rolls a new revision for the probe change. About 5–10 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|initialDelaySeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: both probes on `/healthcheck`, the liveness probe now with `periodSeconds: 60`; an
uptime check `$SERVICE-uptime-check` on `/healthcheck` against the service host (or the
load-balancer hostname if Lab 10 is applied); a policy `$SERVICE-oo-request-volume`. In the
Console, **Monitoring → Uptime checks** shows the check passing from several regions within a
few minutes.

#### Explore further

- Set `min_instance_count = 0` and re-apply: the uptime check is removed. That is deliberate — a
  check against a scale-to-zero service either reports it down while it sleeps (Document
  Server's cold start is far longer than a 10-second check) or keeps it warm and silently bills
  it as always-on.
- Edit `startup_probe_config` and watch nothing change on the revision — confirming which fields
  are live.

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself, so
  an external check would fail forever while the service is healthy.
- Do not shorten the startup probe's budget: on a first boot, or after a version change,
  Document Server needs minutes before `/healthcheck` answers, and a revision whose startup
  probe gives up never takes traffic.
- `/healthcheck` is answered by Document Server itself, so it proves more than a listening
  nginx; how much of the database and Redis path it exercises was not measured on this module.
  The signed conversion in Task 2 is the end-to-end proof.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
liveness_probe = {
  enabled = true, type = "HTTP", path = "/healthcheck"
  initial_delay_seconds = 120, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3
}
min_instance_count  = 0      # only if you are not keeping Lab 4's warm instance
```

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** see exactly what the module tells Document Server about Redis, how the start-up script
> renames it, and that this edition does not use it.

**You will:** read the injected Redis variables and the names Document Server actually reads ·
point `redis_host` at the server explicitly · see the plan-time guard.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `true` | **No** | Passes the Redis address to the container. The community edition does not use Redis. |
| `redis_host` | `""` | Yes | Hostname or IP of the Redis server. Leave blank to use the NFS server IP when enable_redis is true. |
| `redis_port` | `"6379"` | Yes | TCP port for the Redis server. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if not required. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**How Redis reaches Document Server.** The foundation injects `REDIS_HOST` (the NFS server's IP when
`redis_host` is empty), `REDIS_PORT`, and — only when `redis_auth` is set — `REDIS_AUTH` as a
secret. Document Server reads none of those names: the start-up script copies them to
`REDIS_SERVER_HOST`, `REDIS_SERVER_PORT` and `REDIS_SERVER_PASS` before the launcher starts.
The community
edition then does **not** use them: it keeps its state in memory. A plan-time check refuses an empty
`redis_host` while `enable_redis` is on, unless `enable_nfs` is on to supply one.

#### Step 1 — Configure

First read the current values (Step 3), then point `redis_host` explicitly at the same server, so
nothing functional changes:

```hcl
enable_redis = true
redis_host   = "<the NFS_SERVER_IP value from Step 3>"
redis_port   = "6379"
```

#### Step 2 — Apply

**Update**. A new revision (~5–10 minutes including start-up).

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 -E "REDIS|NFS_SERVER_IP"
gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"external Redis\"" \
  --project="$PROJECT" --limit=5 --format="value(timestamp,textPayload)"
```

Expected before and after: `REDIS_HOST` equal to `NFS_SERVER_IP`, `REDIS_PORT = 6379`, and the
start-up line `Using external Redis at <ip>:6379` from each new instance. *`REDIS_SERVER_HOST`
equal to the NFS server's IP was observed in the 2026-09-10 baseline.*

#### Explore further

- Submit `enable_redis = false`: the plan is accepted, the Redis variables disappear, and the editor
  works as before.
- Submit `redis_host = ""` with `enable_nfs = false`: the plan fails, because there is no host to
  fall back to.
- **`redis_auth` (code only).** Setting it injects `REDIS_AUTH` as a secret and the start-up
  script passes it as `REDIS_SERVER_PASS`. The shared NFS-hosted Redis is not configured with
  that password by this module, so set it only for an external Redis that requires one.

#### Watch out for

- `redis_port` and `redis_auth` describe the server; they do not change it. Setting them wrong
  yields a Document Server that cannot reach Redis while the deploy succeeds — prove the change
  with the signed conversion from Task 2.
- Do not turn `enable_nfs` off to "save" the NFS server: with an empty `redis_host` the plan
  refuses it, and with one it still removes the durable file store (Lab 11).

#### Revert

```hcl
redis_host = ""
redis_port = "6379"
redis_auth = ""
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

- Read a secret (`gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`) and find the DATA_READ entry for it in Logs Explorer — it only exists with audit logging on.

#### Watch out for

- `vpc_sc_dry_run = false` on first enable can block Cloud Build, deployments and the running app at once if any identity or IP is missing from the access levels.
- With an empty `admin_ip_ranges`, VPC-SC is skipped to avoid locking administrators out.
- `admin_ip_ranges` is also Cloud Armor's allowlist (Lab 10); clearing it in the revert below
  clears both.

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
   manual `gcloud` edit (a manual edit would be reverted on the next apply). See Lab 4, including
   why more than one instance needs care.

3. **Update the application version** by changing the version input via **Update** on the deployment details page; a new image builds and a new revision rolls out. See Lab 3.

4. **Manage secrets, storage, and jobs:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE OR name~onlyoffice-jwt" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Re-run a database job** when credentials and database drift apart (for example after a
   password-length change): `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`,
   then the same for `"$SERVICE-db-init"`. Init jobs with `execute_on_apply = true` also re-run on
   every **Update**.

6. **Take a backup before risky changes**: `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Open a database session** for inspection or maintenance. The shared instance is usually private-IP only, so use **Cloud SQL Studio** in the console (database and user `$SERVICE` with hyphens as underscores, password from `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`).

8. **Mind regional quotas.** An always-on service holds Cloud Run CPU quota 24/7 — at this
   module's 2 vCPU default, more than most. Scale down with `min_instance_count = 0` through
   **Update**; never use `gcloud run services update --scaling=0`, which pins the service to zero
   instances permanently while still reporting `Ready`.

9. **Connecting a host application.** Give it `$SERVICE_URL` (or the load-balancer hostname from
   Lab 10) as the Document Server address and the JWT secret from Task 2. The host must also be
   reachable **from** Document Server, which fetches documents from it and posts the save
   callback to it (Lab 5, `vpc_egress_setting`).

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
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`. Every
   instance's first lines are the start-up script's `[cloud-entrypoint]` summary (database host,
   Redis host, JWT enabled, file store) — the quickest check of what an instance was given.

2. **Monitoring** — open the Cloud Run dashboard for the service and review request
   count, request latency (P50/P95/P99), instance count (scaling behaviour), and CPU
   / memory utilisation; conversions show up as CPU spikes. The module creates CPU and memory alert policies when monitoring is configured (`support_users`, `alert_policies` or an uptime check). An **uptime check** exists only if you enabled it **and** the service keeps at least one instance warm (Lab 14); confirm it is green under Monitoring → Uptime checks, and review Alerting → Policies.

3. **Audit trail** — with `enable_audit_logging = true` (Lab 22), data-access entries for secrets and KMS appear under **Logging → Logs Explorer** with `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques for the failure modes you are most likely to hit.

- **Revision never becomes ready:** Document Server needs minutes on a first boot; the startup
  probe allows about 11. Read the revision log before changing anything:
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **Log repeats `Waiting for connection to the /cloudsql/... host on port 5432`:** the vendor
  launcher's database wait runs `nc -z` against `DB_HOST`, and `nc` cannot use the socket
  directory as a host. The module's Dockerfile patches that wait at build time and fails the
  build (`grep -q`) if the patch no longer applies, so this line means the running image was
  built without the patch — check Cloud Build history for the failed patch step, update the
  `sed` pattern in `modules/OnlyOffice_Common/scripts/Dockerfile` for the new upstream wording,
  and rebuild. GKE is unaffected (its proxy listens on `127.0.0.1`).
- **404 with no container logs:** read the page title — Google's 404 means a missing
  `run.invoker` binding or a front-end-owned path like `/healthz`; `404 Page not found` is the
  internal-ingress rejection (Lab 5). Check `gcloud run services get-iam-policy "$SERVICE" …` for
  `allUsers` before suspecting the app.
- **Conversion or editor returns error `-8`:** the request's JWT is missing or signed with a
  different secret. Compare the host's configured secret with Task 2's value, and check
  `JWT_HEADER` (`Authorization`) on both sides.
- **A download link from Document Server returns 403 a little later:** the links are signed with
  `storage.fs.secretString`, which Document Server regenerates **on every boot**, so a link issued
  by an instance that has since restarted, scaled away or been replaced by a new revision — or by
  a different instance — is rejected. The document
  itself is on the share; the host requests the conversion again.
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the DB password
  secret exists and is accessible to the service account, and `db-init` completed.
  `password authentication failed` after an apply that touched `database_password_length` means
  the secret and the database diverged — re-run `$SERVICE-db-create` and `$SERVICE-db-init`.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  If a job of your own is named `db-init`, it has replaced the built-in one (Lab 13).
- **Files gone after a restart:** check the start-up log for `cache/files ->
  /opt/onlyoffice/storage`. `OO_STORAGE_DIR unset/not writable` means the store is on the
  container's ephemeral disk (Lab 11).
- **Redis errors in the log:** confirm `REDIS_HOST` and `NFS_SERVER_IP` agree and the NFS VM is
  running (Lab 21).
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end;
  use `/healthcheck` (Lab 14). No uptime check at all: the service scales to zero.
- **WAF probes still return 200:** Cloud Armor rules take 5–10 minutes to take effect after the apply (Lab 10).
- **Plan fails on Redis, the database type, IAP, the fence, or a feature combination:** read the
  message — these guards fire before anything is changed.
- **Image build failed:** review Cloud Build history; a nonexistent `application_version` tag or
  the launcher-patch check are the usual causes.
- **`Quota exceeded` / 503 with no logs on cold start:** regional Cloud Run CPU quota is exhausted by always-on services; scale others down with `min_instance_count = 0` and wait a few minutes.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific
gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Cloud Run service,
the app's database and user, the JWT and database secrets, GCS buckets, Cloud Run Jobs,
and Artifact Registry images. Resources owned by **Services_GCP** (the VPC, shared
Cloud SQL, NFS server, registry) are managed separately and are not removed here. Any host
application still pointing at this Document Server stops being able to open documents.

Feature labs can leave things behind that the module does not own — remove them yourself:

| Left behind by | What | How to remove |
|---|---|---|
| Lab 6 | Secret `oo-lab-marker` you created | `gcloud secrets delete oo-lab-marker --project="$PROJECT"` |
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
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources. (e.g., `rad-module-creator@<your-project-id>.iam.gserviceaccount.com`) |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for Binary Authorization. Not referenced in this application module. |
| `max_revisions_to_retain` | `7` | Yes | Maximum number of Cloud Run revisions to keep. Not referenced in this application module. |
| `db_host_env_var_name` | `""` | Yes | Extra env var for the host — on Cloud Run this is the instance's **private IP**, not the socket path. |
| `db_user_env_var_name` | `""` | Yes | Extra env var for the user. |
| `db_name_env_var_name` | `""` | Yes | Extra env var for the database name. |
| `db_port_env_var_name` | `""` | Yes | Extra env var for the port. |
| `service_url_env_var_name` | `""` | Yes | Extra env var for the service URL. **Not passed on by this wrapper** — setting it injects nothing. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | **Not passed on by this wrapper**; the Group 3 `display_name` is used instead (Lab 3). |
| `application_description` | see `variables.tf` | Yes | **Not passed on by this wrapper**; the Group 3 `description` is used instead (Lab 3). Its default still describes the foundation's sample Flask app. |
| `container_build_config` | see `variables.tf` | Yes | Build configuration for Cloud Build when container_image_source is 'custom'. Specifies the Dockerfile location, build context, build arguments, and target Artifact Registry repository. Set enabled = false to skip the build step. |
| `additional_services` | `[]` | Yes | List of supplementary Cloud Run services deployed alongside the main application (sidecar pattern such as a dedicated Redis, worker, or proxy). The URL of each can be injected into the main app via output_env_var_name. |
| `additional_containers` | `[]` | Yes | In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). The main (ingress) container starts after every sidecar whose startup_tcp_port is set. |
| `module_writable_secret_ids` | `{}` | Yes | Secret Manager secret IDs where the workload SA needs secretVersionAdder (write) access. Set by app modules whose post-install hooks write values back to SM. Leave empty when deploying standalone. |
| `network_name` | `""` | Yes | VPC to attach to; empty = discover the `Services_GCP` network. |
| `prereq_subnet_cidr_override` | `""` | **No** | Primary subnet CIDR of the **inline** VPC (standalone mode only). Empty = a unique /24 derived per deployment. Ignored on a `Services_GCP` foundation, so this lab does not change it. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Cloud Run volume name used for the NFS mount. Override when a deployment requires a second NFS share with a distinct volume name. (e.g., 'nfs-data-volume', 'nfs-media-volume') |
| `sql_instance_name` | `""` | **No** | Target a specific instance instead of discovery. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for an inline instance (standalone only). |
| `application_database_name` | `"crappdb"` | Yes | Name of the database to create within the Cloud SQL instance. Injected into the application as the DB_NAME environment variable. Only used when database_type is not 'NONE'. (e.g., 'app_db') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"crappuser"` | Yes | Username of the database user created for the application. Injected into the application as the DB_USER environment variable. Only used when database_type is not 'NONE'. (e.g., 'app_user') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `db_password_env_var_name` | `""` | Yes | Extra env var holding the password (same secret as `DB_PASSWORD`). |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions after the database is provisioned. Only applies when database_type is a PostgreSQL variant. The list and enabled flag are normally injected from the application module configuration when called from a wrapper. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database after provisioning via a Cloud Run job. Requires enable_postgres_extensions = true and a PostgreSQL database_type. Common extensions: 'postgis', 'uuid-ossp', 'pg_trgm', 'pgcrypto'. |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins listed in mysql_plugins after the database is provisioned. Only applies when database_type is a MySQL variant. Used for input validation only. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install in the application database after provisioning. Requires enable_mysql_plugins = true and a MySQL database_type. Common plugins: 'audit_log', 'validate_password'. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for an initialization or database setup job execution to finish before it aborts. Bounds the provisioners that run jobs via `gcloud run jobs execute --wait`. Set it to at least the job's own task timeout times (max_retries + 1), plus a margin. |

**What this wrapper actually passes on.** Besides the module metadata, it forwards
`resource_creator_identity`, `impersonation_service_account` and the five `db_*_env_var_name`
aliases. `requires_services`, `require_services_gcp_module`, `shared_users` and
`technical_support_users` are read by the platform, not by Terraform. **Every other variable in
this table is declared but not used**: `binauthz_evaluation_mode`, `max_revisions_to_retain`,
`service_url_env_var_name`, `application_display_name`, `application_description`,
`container_build_config`, `additional_services`, `additional_containers`,
`module_writable_secret_ids`, `network_name`, `prereq_subnet_cidr_override`, `nfs_volume_name`,
`sql_instance_name`, `sql_instance_base_name`, `application_database_name`,
`application_database_user`, `enable_postgres_extensions`, `postgres_extensions`,
`enable_mysql_plugins`, `mysql_plugins` and `job_execution_wait_timeout` — the foundation uses
its own defaults for them.

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Document Server as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Pin the Document Server version and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size CPU/memory, remove Document Server's slow cold start, and see why more than one instance needs care |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL, and see why IAP does not suit an editing service |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager-backed environment variables and see credential-named values moved into Secret Manager automatically |
| Lab 7 — Backup & Maintenance | Reschedule the database backup, take one on demand, and see which file a restore actually reads |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against the app database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Document Server with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | See where Document Server keeps its files, and prove the conversion store on NFS survives a new revision |
| Lab 12 — Database Backend | Find Document Server's database and credentials, see which settings really name them, and run an automatic password rotation end to end |
| Lab 13 — Jobs & Scheduled Tasks | Add your own chained initialization job (keeping `db-init`) and a scheduled job that reports the size of the shared file store |
| Lab 14 — Observability & Health | Read Document Server's `/healthcheck` probes, create an uptime check and a custom alert policy |
| Lab 21 — Redis Cache | See which Redis variables the module injects, how the start-up script renames them for Document Server, and why this edition does not use them |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
