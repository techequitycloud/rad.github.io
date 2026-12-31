---
title: "Plane on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Plane on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Plane on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Plane_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 40–50 minutes, most of it waiting for the first
deploy; each feature lab 10–40 minutes; every lab end to end about 7–8 hours.

Plane is an open-source project-management tool: workspaces, projects, issues, cycles and
modules, in a web UI and a REST API. The **Plane on Cloud Run** module deploys it as a Cloud Run
v2 service (gen2) backed by Cloud SQL for PostgreSQL 15. It is a thin wrapper. The
Plane-specific pieces come from the shared Plane application configuration:

- a custom image built `FROM makeplane/plane-aio-community` (the tag `v1.5.3` when
  `application_version` is `latest`). It is Plane's **all-in-one** image: one container runs the
  web front ends, the Django API with Gunicorn, the live server, the Celery workers and Celery
  beat under supervisord, with Caddy in front listening on port **80**. The module adds a
  start-up script that composes `DATABASE_URL`, `REDIS_URL` and `AMQP_URL` from the platform's
  variables and hands over to the image's own `/app/start.sh`;
- a **RabbitMQ sidecar** named `mq` (`rabbitmq:3.13-management-alpine`, 0.5 vCPU / 512 MiB) in
  the same Cloud Run revision. Plane's Celery broker is RabbitMQ, reached at `127.0.0.1:5672`;
  the sidecar keeps its queues on its own temporary disk;
- Redis, reached through the Redis server the shared NFS VM runs (Plane reads it as
  `REDIS_URL` and needs it reachable);
- two initialization jobs, `db-init` (creates the role and the database) and `migrate` (runs
  Plane's Django migrations to completion with a dedicated CPU before the service starts, and
  then creates the first instance administrator);
- four generated secrets: the first password of the administrator `admin@example.com`, Django's
  `SECRET_KEY`, the live server's `LIVE_SERVER_SECRET_KEY`, and
  the RabbitMQ password shared by the app and the sidecar.

Everything else — networking, secrets, jobs, backups, security and monitoring — comes from the
App_CloudRun foundation. **File uploads are off by default**, so attachments and pictures are refused
until you set `enable_file_uploads = true` (Lab 6). Issues, projects and cycles work without them.

The baseline keeps one instance warm (`min_instance_count = 1`) with CPU billed only while a
request is being served. The instance **is** Plane's scheduler — Celery beat runs inside it — so
scaling it to zero stops scheduled work; Lab 4 shows the measurement behind that default.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not Plane's
project-management features. It is many labs in one: everyone deploys and verifies a baseline,
then you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  signing in as Plane's instance administrator. Everyone does this.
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
| Task 1 | 1 | Deploy Plane with defaults, sign in as the instance administrator, and find every resource it created | 40–50 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Plane as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, pin `application_version` and trace the new image and revision it produces | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, see why the one warm instance is Plane's scheduler, and split traffic between revisions | 30–40 min | Yes (always-on instance) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL and put Google sign-in in front of Plane | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, switch on file uploads, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reschedule the database backup, take one on demand, and see which file a restore actually reads | 20–30 min | Low | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Stage ordered SQL scripts in a bucket and have the module run them against the app database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Plane with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | See which bucket Plane's S3 client points at, add buckets and a GCS Fuse mount, and see why the NFS share stays mounted | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Find Plane's database and credentials, see which settings really name them, and run an automatic password rotation end to end | 30–40 min | Low | None |
| [Lab 13](#lab-13--initialization-jobs--health-checks-group-13) | 13 | Read the `db-init` → `migrate` chain, and extend it without losing either job | 20–25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read Plane's `/health` probes, create an uptime check, and add a custom alert policy | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | See where Plane's `REDIS_URL` comes from, why Redis is not the Celery broker, and what `redis_auth` does to it | 15 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Plane from the RAD platform, sign in as its instance administrator, and locate every
  resource it provisions.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Recognise the settings this module shows but does not use.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, Cloud SQL, Redis/NFS, Artifact Registry,
  and shared service accounts this module depends on). You do not need to deploy
  this yourself first — the platform automatically detects whether it already
  exists in the target project and provisions it before this module if not (see
  Task 1).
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Plane (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the Plane image in Cloud Build, creates the database password and the
   four Plane secrets, creates the `storage` bucket, runs `db-init` (it creates or updates the
   role, creates the database, and grants the role on the `public` schema) and then `migrate`
   (Plane's Django migrations, run to completion in a job with its own CPU, then the first administrator), and only then starts
   the service with its RabbitMQ sidecar. The startup probe allows about five minutes for the
   all-in-one container to answer `/health`. First deploys take roughly **25–40 minutes** (Cloud
   SQL and the image build dominate; both are skipped when `Services_GCP` already provides the
   database and the image is cached).

3. When it completes, discover the resources with name-agnostic filters:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~^plane" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --format=json | python3 -c "import json,sys; e=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]['env']; \
   print(next(x['value'] for x in e if x['name']=='WEB_URL'))")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

   `SERVICE_URL` is read from `WEB_URL`, the address Plane builds its links from and allows for
   cross-origin requests. The module computes it as `https://<service>-<project-number>.<region>.run.app`.

The baseline with defaults: 2 vCPU / 4 GiB for Plane plus 0.5 vCPU / 512 MiB for the `mq`
sidecar; exactly one warm instance (`min_instance_count = 1`, `max_instance_count = 1`),
CPU billed only during requests; HTTP startup and liveness probes on `/health`; the Cloud SQL
socket at `/cloudsql`; the NFS share mounted at `/mnt/nfs` (Plane stores nothing there — it is
mounted because the NFS VM also runs the Redis server Plane uses); and the `storage` bucket,
created but not mounted.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The Google Cloud project ID into which all module resources are deployed. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm Plane is up:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"   # the probe path
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"         # expect 200
   ```

   The earlier record shows `/` answering **200** on both variants; `/health` is the path both
   probes use, served by Caddy in front of the API. The instance is kept warm, so there is no cold
   start on the first request.

2. Read the start-up wiring Plane was given and what the script composed from it:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; c=json.load(sys.stdin)['spec']['template']['spec']['containers']; \
   [print(x.get('name'), x['image'].split('@')[0]) for x in c]; e=c[0]['env']; \
   print({x['name']: x.get('value', '<secret>') for x in e if x['name'] in ('DB_HOST','DB_IP','DB_NAME','DB_USER','DB_PASSWORD','REDIS_HOST','REDIS_URL','NFS_SERVER_IP','RABBITMQ_HOST','RABBITMQ_PASSWORD','WEB_URL','SECRET_KEY','AWS_S3_BUCKET_NAME')})"
   gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"Composed\"" \
     --project="$PROJECT" --limit=6 --format="value(textPayload)"
   ```

   Expected, read from the code: two containers, Plane's and `mq` (RabbitMQ); `DB_HOST` the Cloud
   SQL socket directory and `DB_IP` the instance's private IP; `DB_NAME` and `DB_USER` the
   tenant-prefixed names the foundation created (not `plane_db`/`plane_user`); `REDIS_HOST` the
   same IP as `NFS_SERVER_IP` and `REDIS_URL = redis://<that IP>:6379`; `RABBITMQ_HOST = 127.0.0.1`;
   `AWS_S3_BUCKET_NAME = gcs-<service>-storage`; and `DB_PASSWORD`,
   `RABBITMQ_PASSWORD` and `SECRET_KEY` as secret references. The log lines show the start-up
   script composing `DATABASE_URL` (host = the **private IP** with `sslmode=require` — the script
   prefers `DB_IP`, so Plane reaches Cloud SQL over TCP, not through the mounted socket) and
   `AMQP_URL` (host `127.0.0.1:5672`, vhost `plane`). There is no `Composed REDIS_URL` line,
   because the foundation already injected one.

3. **Sign in as the instance administrator.** The `migrate` job creates the instance administrator
   `admin@example.com` with a generated password before the service is created. The deployment's
   **Outputs** show `admin_password_secret`, the name of the Secret Manager secret that holds it:

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Open `$SERVICE_URL/god-mode/` in a browser — Plane's instance-admin panel — and sign in with
   that password. Then open `$SERVICE_URL/`, sign in with the same account, and create a workspace
   and a project with one issue. You can then change the password in Plane.

   The module patches Plane's proxy so `/god-mode` without the trailing slash redirects (308) to
   `/god-mode/`. The earlier record does not include this sign-in; it is read from the code.

4. See what else the baseline created:

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~plane" --format="value(name)"
   # the DB password plus …-plane-key, …-plane-live-key, …-plane-rabbitmq-password and …-plane-admin-password
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
   # …-db-init and …-migrate
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   # gcs-$SERVICE-storage and gcs-$SERVICE-backups
   ```

   **Do not rotate the `…-plane-key` secret** casually: it is Plane's Django `SECRET_KEY`; a new
   one signs every user out.

5. **Uploads.** Try attaching a file to your issue. Expect it to fail: the S3 client has no
   credentials GCS accepts (Overview). Lab 6 shows how to supply them.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Plane as its own least-privilege service account inside a shared project.

**You will:** add support users and labels · switch the runtime identity to a dedicated service
account · read how the optional IAM-deny fence works and why it needs organisation-level access.
**Time:** 20–25 min · **Cost:** none · **Prerequisites / external setup:** the fence needs
`roles/iam.denyAdmin` and `roles/resourcemanager.tagAdmin`, and `iam.denyAdmin` can only be
granted at **organisation** (or folder) scope — a project Owner alone cannot enable it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users granted IAM access to the project and added as recipients for monitoring alerts and notifications. (e.g., ['admin@example.com', 'ops@example.com']) |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources created by this module. Use to enforce organisational tagging policies such as cost centre, environment, or team ownership. (e.g., &#123; env = "prod", team = "engineering" }) |
| `dedicated_service_account_id` | `""` | **No** | Run this application as its OWN service account (this account ID, 6-30 characters: lowercase letters, digits and hyphens) instead of the tenant-shared cloudrun-sa-&lt;tenant>. The dedicated account gets only the network, Cloud SQL client and logging roles project-wide, plus access to this application's own secrets, buckets and jobs, so it cannot read other applications' secrets and they cannot read its. Use it for any application that runs instructions influenced by untrusted input, such as an AI agent. Empty keeps the shared account. Switching a running deployment can break an app that relied on the shared account's project-wide grants. |
| `fence_enabled` | `false` | **No** | Fences this application off inside a shared project: its secrets, buckets, service and jobs are tagged, and an IAM deny policy lets only its own service account and fence_administrators reach them, so the tenant-shared account loses its project-wide access to them. Requires dedicated_service_account_id. The deployer needs roles/resourcemanager.tagAdmin and roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Email addresses of people who may still reach this application's fenced resources when fence_enabled is on: whoever deploys it, and break-glass administrators. (e.g., ['admin@example.com']) |

#### Step 1 — Configure

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "projects" } # lowercase keys/values
dedicated_service_account_id = "plane-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: plane-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~plane-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Plane still starts under the new identity (secrets, DB, Redis and the sidecar all reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"   # expect 200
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
  it in a quiet period. Clearing it moves Plane back to the shared account.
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

> **Objective:** change how Plane is named on the platform, and pin the Plane release the image is built from.

**You will:** change the display name and description and read them back · pin
`application_version` to an exact Plane release and trace the build and revision it produces ·
confirm which name must never change.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"plane"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and Secret Manager secrets. Must be lowercase and contain no spaces. (e.g., 'plane', 'plane-prod') |
| `display_name` | `"Plane - Project Management"` | Yes | Human-readable name for the application. Shown in the platform UI and monitoring dashboards. (e.g., 'Plane PM', 'Plane Production') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Plane - Open-source project management tool') |
| `application_version` | `"v1.5.3"` | Yes | Plane release to run, as an exact tag of its image. 'latest' means the tested release 'v1.5.3', so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. A moving tag such as 'stable' follows every new release without a test and is not recommended. |

**What each setting really does in this module.**

- `display_name` becomes the name of the deployment's Cloud Monitoring dashboard, and
  `description` the Cloud Run service's description.
- `application_version` chooses the Plane release. The Plane configuration passes it to the
  Dockerfile as the build argument `APPLICATION_VERSION`, which the `FROM` line uses:
  `makeplane/plane-aio-community:<version>`. The default is `v1.5.3`, and `latest` is also
  translated to `v1.5.3`, an exact release. It is also the image tag in Artifact Registry, and a
  change triggers a build and a new revision.

#### Step 1 — Configure

```hcl
display_name        = "Plane (lab)"                  # free text, safe to change any time
description         = "Plane lab walkthrough"
application_version = "<a Plane release tag>"        # an exact tag published for plane-aio-community
```

Choose a tag that exists on Docker Hub for `makeplane/plane-aio-community`; the default
`v1.5.3` is the tested release.

#### Step 2 — Apply

**Update** with advanced mode. The description and dashboard name update in place; the version
change runs a Cloud Build build and rolls out a new revision. A newer release runs its migrations
in the `migrate` job before the new revision starts only if the jobs are re-executed (Lab 13);
the all-in-one image's own start-up also migrates.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml | grep -i description
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.containers[0].image)"     # …/plane:<your tag>
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
```

The build log's `FROM` step names `makeplane/plane-aio-community:<your tag>`. The dashboard is
under **Monitoring → Dashboards** with your display name.

#### Explore further

- Set `application_version = "latest"` and compare the build log: the `FROM` line uses `v1.5.3`,
  not `latest`.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the
  form does not warn. Both are embedded in every resource name, including the storage bucket and
  the secrets; a change creates a new service, database, bucket and secrets and orphans the old
  ones.
- The moving tag `stable` can still be set by hand, but then any rebuild can pick up a newer
  Plane, whose migrations then run against your database. Take a backup (Lab 7) before any
  version change, and keep an exact release for anything you care about.
- A downgrade is not supported by Plane's migrations: an older release against a migrated
  database may fail to start.

#### Revert

```hcl
display_name        = "Plane - Project Management"
description         = "Plane - Open-source project management tool (Jira/Linear alternative) for issues, cycles, modules and roadmaps"
application_version = "v1.5.3"     # the default, an exact release
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Plane correctly, understand why its one warm instance is the scheduler,
> and roll out safely with traffic splitting.

**You will:** raise memory · read the measurement behind `min_instance_count = 1` · tag and split
traffic between revisions · see why more than one instance duplicates Plane's scheduler.
**Time:** 30–40 min · **Cost:** the default already keeps one instance warm; nothing here adds
another · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only without deploying the Plane application container. |
| `cpu_limit` | `"2000m"` | Yes | CPU limit allocated to each container instance. Specified in millicores (e.g., '2000m' = 2 vCPU). Plane requires a minimum of 1 vCPU; 2 vCPUs recommended for production. (e.g., '2000m') |
| `memory_limit` | `"4Gi"` | Yes | Memory limit allocated to each container instance. Specified in Mi or Gi (e.g., '2Gi', '4Gi'). Plane requires a minimum of 1Gi; 2Gi recommended for production. (e.g., '4Gi') |
| `cpu_always_allocated` | `false` | Yes | When true, CPU is allocated at all times (cpu_idle=false, instance-based billing). Defaulted to FALSE for cost-first COLD-START (request-based billing, paired with min_instance_count=0): CPU is billed only while serving a request and the service scales to zero when idle. TRADE-OFF: Celery notifications/webhooks/exports defer until the next request wakes the instance; the project-management UI works on-request. Set this true AND min_instance_count>=1 to restore continuous operation. |
| `min_instance_count` | `1` | Yes | Minimum number of Cloud Run container instances. Defaults to 1, NOT 0: this module bundles the Celery WORKER and BEAT alongside the api and web under supervisord in one image (additional_services = []), so the instance IS Plane's scheduler. At 0 it is reaped ~15 minutes after the last request and every periodic task silently stops -- notification stacking, export cleanup and webhooks among them. Measured on a default deploy against the GKE variant as a control: beat fired stack_email_notification at 03:50, 03:55 and 04:00 and then nothing, while GKE fired all six of 03:50 through 04:15; instance_count went to 0 at 04:02, which matches the last successful task at 04:00 and the first missed one at 04:05. Valid range: 0-1000. |
| `max_instance_count` | `1` | Yes | Maximum number of Cloud Run container instances allowed to run concurrently. Acts as a cost ceiling. Must be greater than or equal to min_instance_count. Default 1: every container runs Plane's task scheduler (beat), so with more than one each periodic task runs once per container. Raise it only if you accept that. (e.g., 1) |
| `container_port` | `80` | Yes | TCP port that Plane's internal reverse proxy (Caddy) listens on inside the all-in-one container. Defaults to 80. |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for faster startup, improved networking, and full Linux compatibility including NFS mounts. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds that Cloud Run allows for a single request to complete. Increase for long-running LLM inference requests. Valid range: 0–3600. (e.g., 300) |
| `enable_cloudsql_volume` | `true` | Yes | Mounts the Cloud SQL instance on the Cloud Run service as a volume exposing a Unix domain socket (at the cloudsql_volume_mount_path), enabling secure socket connections to Cloud SQL. Required when Plane connects to Cloud SQL via a socket path. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. (e.g., &#123; "run.googleapis.com/cloudsql-instances" = "project:region:instance" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. (e.g., &#123; category = "production", tier = "llm-platform" }) |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for standard HTTP/1.1 or 'h2c' for HTTP/2 cleartext. (e.g., 'http1' or 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. Only used when enable_cloudsql_volume is true. (e.g., '/cloudsql') |

**Module-specific notes.** `cpu_limit`, `memory_limit`, `min_instance_count` and
`max_instance_count` reach the service through the Plane configuration. Caddy, Plane's internal
reverse proxy, listens on 80, so `container_port` must stay `80`. The `mq` sidecar's 0.5 vCPU /
512 MiB is fixed in the wrapper and not on the form. Celery workers and Celery beat run in the
same container as the web server, under supervisord.

**Why `min_instance_count = 1` and not `cpu_always_allocated`.** The variable's own description
records an earlier measurement: at `min = 0`, beat fired `stack_email_notification` at 03:50, 03:55
and 04:00 and then nothing, and the instance count went to 0 at 04:02; the GKE variant fired all
six. With `min = 1` the ledger records 8 of 8 over 36 idle minutes **with CPU throttling still
on**. So the instance must *exist*, but it does not need CPU between requests for this light
periodic work — `cpu_always_allocated` stays `false`.

#### Step 1 — Configure

```hcl
memory_limit  = "6Gi"       # headroom; the all-in-one container runs every Plane process
traffic_split = []
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes, plus
Plane's start-up.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling"
```

Expected: `memory: 6Gi` on the Plane container and `512Mi` on `mq`, `minScale: '1'`,
`maxScale: '1'` and `cpu-throttling: 'true'`.

**See the scheduler run.** Beat logs each task it sends; with the instance warm you should see
`stack_email_notification` roughly every five minutes, with no traffic:

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=300 \
  | grep -i "stack_email_notification"
```

The task name is the one an earlier measurement used; the exact log wording depends on the Plane
release.

#### Explore further

- **Traffic splitting / canary.** List revisions, then send 10 % to the newest and keep 90 % on
  the previous one:

  ```hcl
  traffic_split = [
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", percent = 10, tag = "canary" },
    { type = "TRAFFIC_TARGET_ALLOCATION_TYPE_REVISION", revision = "<previous-revision-name>", percent = 90, tag = "stable" },
  ]
  ```

  Verify with `gcloud run services describe "$SERVICE" ... --format="yaml(status.traffic)"`. Each
  revision runs its own beat, so while two revisions are live, periodic tasks can fire twice.
- Try `min_instance_count = 3` with `max_instance_count = 2` to see the plan-time validation.

#### Watch out for

- **`min_instance_count = 0` silently stops Plane's periodic work** ~15 minutes after the last
  request, while the app still looks healthy whenever someone opens it.
- **More than one instance duplicates the scheduler, so the default is one
  (`max_instance_count = 1`).** Every instance runs its own Celery beat and its own RabbitMQ
  sidecar, so from the code each extra instance sends every periodic task again, and work queued
  on one instance's broker is invisible to the others. This was not measured. Raise
  `max_instance_count` only if you need the capacity and accept that (duplicate notifications
  are the likely symptom).
- `memory_limit` must stay at or above 512Mi (gen2 Cloud Run's floor); the module's guidance is
  at least 1Gi and 2Gi recommended, and the default is 4Gi.

#### Revert

```hcl
memory_limit  = "4Gi"
traffic_split = []
```

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach Plane's `run.app` URL and require a Google
> sign-in before anyone sees the Plane login page.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the
Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Controls which traffic sources are permitted to reach the Cloud Run service. Use 'all' to allow public internet traffic (required for Plane access). |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Controls which outbound traffic from the Cloud Run service is routed through the VPC network. |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access the Plane application. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access through IAP. Only applies when enable_iap is true. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. Only applies when enable_iap is true. (e.g., ['group:engineering@example.com']) |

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
curl -s "$SERVICE_URL/" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/health` returns 200.

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"`
  now returns **403**, while a browser signed in as an authorised user reaches Plane's sign-in
  page. This is also the safe way to keep `/god-mode/` (Task 2) away from strangers.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Plane reachable by
  nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Plane's outbound calls (webhooks, e-mail, the S3
  endpoint) through the VPC and Cloud NAT. Check the service still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; Plane's own 404 page =
  wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a sign-in in front of Plane; Plane still requires its own login behind it, and API
  clients using a Plane API key must now also pass IAP.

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
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision at runtime. Use for non-sensitive Plane configuration such as log level, CORS origins, or feature flags. (e.g., &#123; LOG_LEVEL = "INFO", WEB_API_CORS_ALLOW_ORIGINS = "https://my-app.example.com" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. (e.g., &#123; OPENAI_API_KEY = "my-openai-key" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created or updated before proceeding. Allows Secret Manager global replication to complete. Valid range: 0–300. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Specified as a duration in seconds with an 's' suffix. Set to null to disable rotation notifications. (e.g., '2592000s' for 30 days) |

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
- Your `environment_variables` are merged **after** the Plane configuration's own, so a key such
  as `WEB_URL` or `RABBITMQ_HOST` you set here replaces the module's value. `DATABASE_URL`,
  `REDIS_URL` and `AMQP_URL` set here are used as they are: the start-up script composes each one
  only when it is not already set.

#### Uploads: letting people attach files

Uploads are off by default. Try to attach a file to an issue first: Plane reports an error. Then set

```hcl
enable_file_uploads = true
```

and apply. The module makes one service account (`plane-files-…`) and one storage key for it. That
account can use the bucket `gcs-$SERVICE-storage` and nothing else. Attach the file again and look at it
in the bucket:

```bash
gcloud storage ls "gs://gcs-$SERVICE-storage/**" --project="$PROJECT"
gcloud storage hmac list --project="$PROJECT" --format="value(serviceAccountEmail,state)"
```

**The key does not expire.** It stands in Secret Manager and in the deployment's state. To replace it,
switch the setting off, apply, switch it on and apply; files cannot be opened in between.

#### Revert

Set `enable_file_uploads = false`, `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** schedule database backups, take one on demand, and understand what this module lets you restore.

**You will:** change the backup schedule and retention · run an on-demand backup and find the
file · see which file a restore actually reads.
**Time:** 20–30 min · **Cost:** low (bucket storage) · **Prerequisites / external setup:** none;
a restore needs a dump of your own in the backups bucket.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression defining when the automated database backup job runs. Leave empty to disable scheduled backups. (e.g., '0 2 * * *' for daily at 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7 for one week, 30 for one month) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. When true, restores the backup file specified by backup_file. |
| `backup_source` | `"gcs"` | **No** | Source system for backup file import. Use 'gcs' to import from a Cloud Storage path, or 'gdrive' to import from Google Drive. |
| `backup_format` | `"sql"` | Yes | Format of the backup file to be imported. (e.g., 'sql', 'gz', 'tar') |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

**There is no sample dump for Plane.** `backup_file` names a file inside
`gs://gcs-$SERVICE-backups/`, and nothing stages one, so turning on `enable_backup_import` without
uploading a dump first gives an import job with no file to read. The restore itself was not run
on this module.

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
gcloud scheduler jobs describe "$SERVICE-backup-schedule" --project="$PROJECT" --location="$REGION" --format="value(schedule)"
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format=yaml | grep -A6 -i lifecycle    # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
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

- The database dump holds Plane's workspaces, projects, issues and comments. File attachments,
  once you have made uploads work (Lab 6), are objects in `gs://gcs-$SERVICE-storage`; copy that
  bucket too for a complete backup, and keep the two from the same moment. RabbitMQ's queues are
  on the sidecar's temporary disk and are not backed up by anything.
- A dump from a newer Plane release than the one running may not load; Plane migrations
  only go forward.
- `backup_file` is a filename, not a URI.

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
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger that automatically builds and deploys the application when code is pushed to the configured GitHub repository. |
| `github_repository_url` | `""` | Yes | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | GitHub Personal Access Token (PAT) used to authenticate Cloud Build to the GitHub repository. Required when enable_cicd_trigger is true. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. Mutually exclusive with github_token. (e.g., '12345678') |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced configuration for the Cloud Build trigger. Controls which branches and file paths activate the build. |
| `enable_cloud_deploy` | `false` | **No** | Switches the CI/CD pipeline from direct Cloud Build deployments to a managed Google Cloud Deploy pipeline. Requires enable_cicd_trigger to be true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of promotion stages for the Cloud Deploy delivery pipeline. Only used when enable_cloud_deploy is true. Removing a stage from the list deletes the database and the buckets of that stage. |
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

#### Revert

Set `enable_binary_authorization = false` (and `enable_cicd_trigger = false`, `enable_cloud_deploy = false`, `cicd_enable_cloud_deploy = false` if you set them). The service drops its policy reference; the trigger and pipeline are removed. The attestor and the signing key belong to the whole project and are not removed.

---

### Lab 9 — Custom Initialisation & SQL (Group 9)

> **Objective:** run your own ordered SQL scripts against the app database as part of a deployment.

**You will:** stage two interdependent scripts in a bucket · run them through the module's job · prove they ran in lexicographic order with the app user's privileges.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket holding your `.sql` files. This lab uses the backups bucket, `gcs-$SERVICE-backups`, which always exists.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket against the application database after provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | Name of the GCS bucket containing the SQL scripts to execute (without the gs:// prefix). Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket from which SQL scripts are synchronised and executed. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Executes the custom SQL scripts as the root database user instead of the application database user. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover or create one. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM created when no existing NFS server is found. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

#### Step 1 — Configure

Stage two scripts where the second depends on the first, so the wrong order would fail loudly:

```bash
printf 'CREATE TABLE IF NOT EXISTS lab_order (id SERIAL PRIMARY KEY, note TEXT);\n' > 01-create.sql
printf "INSERT INTO lab_order (note) VALUES ('ran second');\n"                   > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://gcs-$SERVICE-backups/sqlscripts/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "gcs-<service>-backups"  # paste the real bucket name ($SERVICE expanded)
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
- `use_root = true` runs arbitrary SQL with instance-wide privileges on a **shared** instance.
- Do not change Plane's own tables this way: Plane's migrations own that schema, and
  a later migration may conflict with your change. Use the web UI or the REST API for data.

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket/path; apply. Delete the staged files: `gcloud storage rm "gs://gcs-$SERVICE-backups/sqlscripts/**"`. The `lab_order` table stays in the database.

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Plane behind a global HTTPS load balancer with a web application firewall,
> optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Plane on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
on CDN.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables a Cloud Armor Web Application Firewall (WAF) security policy fronted by a Global HTTPS Load Balancer. When enabled, configure application_domains with your custom domain names. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted to bypass certain network restrictions for administrative access. (e.g., ['203.0.113.0/24', '198.51.100.0/24']) |
| `application_domains` | `[]` | Yes | List of custom domain names to associate with the Cloud Armor Load Balancer. Only used when enable_cloud_armor is true. (e.g., ['plane.example.com']) |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer. Only used when enable_cloud_armor is true. |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry for this deployment. Set to 0 to disable the retention guard. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images from the inline-created Artifact Registry repository.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion from the inline-created Artifact Registry repository. Set to 0 to disable age-based deletion. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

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

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
LB_IP=$(gcloud compute addresses describe "$SERVICE-lb-ip" --global --project="$PROJECT" --format="value(address)")
LB_HOST="$(echo "$LB_IP" | tr . -).nip.io"; echo "https://$LB_HOST"

# Policy exists and is ATTACHED to the backend (an unattached policy protects nothing)
gcloud compute backend-services describe "$SERVICE-backend" --global --project="$PROJECT" \
  --format="value(securityPolicy,enableCDN)"
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules[].priority,rules[].action,rules[].match.config.srcIpRanges)"

# Plane through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/health"                      # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/health"                   # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**.

#### Explore further

- **Custom domain:** create an `A` record for `plane.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["plane.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Check CDN hits with `curl -sI "https://$LB_HOST/static/<a file>" | grep -i -E "age|cache"` on
  repeated requests; take a real file name under `/static/` from the sign-in page's source.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- **Plane keeps believing it lives at the `run.app` address.** The start-up script sets `WEB_URL`,
  `CORS_ALLOWED_ORIGINS` and `DOMAIN_NAME` from the platform-injected `CLOUDRUN_SERVICE_URL` on
  every start, overwriting anything you set in `environment_variables`. Read from the code, links
  Plane builds (invitations, e-mails) keep naming `run.app`, and cross-origin requests from the
  load-balancer host or your domain may be refused — while `run.app` itself is closed by this
  lab's ingress change. Neither effect was tested on this module; check sign-in and an invitation
  link on the new hostname before relying on it.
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

> **Objective:** see which bucket Plane's S3 client points at, add a bucket and a GCS Fuse mount,
> and understand why the NFS share stays mounted although Plane writes nothing to it.

**You will:** read the storage wiring · add a bucket and mount it · write to it from a job and
read it back from the bucket · see why `enable_nfs` must stay on.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** none. The two CMEK
options create a KMS key ring and keys; they were not exercised in the reference test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. Set to false to skip bucket creation. |
| `storage_buckets` | see `variables.tf` | **No** | List of GCS buckets to provision for the application. Each entry defines a bucket with a name suffix, storage class, versioning, lifecycle rules, and access controls. |
| `enable_nfs` | `true` | **No** | Provisions a shared network folder (NFS) and mounts it into the Cloud Run service as a shared persistent volume. Required when enable_redis is true with no external redis_host. Requires gen2 execution environment. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. (e.g., '/mnt/nfs') |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes inside the container using GCS Fuse. Each entry specifies the bucket name, container mount path, and optional mount options. Requires gen2 execution environment. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and storage encryption key, and enables CMEK encryption on all storage buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and enables at-rest encryption of container images with a customer-managed key. |

**Where Plane keeps its data.** Workspaces, projects, issues and comments are in PostgreSQL. File
attachments go to object storage through Plane's S3 client: the Plane configuration sets
`AWS_S3_BUCKET_NAME = gcs-$SERVICE-storage` and `AWS_S3_ENDPOINT_URL =
https://storage.googleapis.com`, and that bucket is created by the module (with
`public_access_prevention = "inherited"`, so it follows the project's setting). It is **not**
mounted into the container, and uploads are refused until `enable_file_uploads = true` (Lab 6). RabbitMQ's
queues live on the `mq` sidecar's temporary disk. The NFS share at `nfs_mount_path` holds nothing
of Plane's: it is mounted because `enable_redis` uses the Redis server on the same NFS VM.

**`gcs_volumes` adds mounts here.** The Plane configuration supplies no GCS mount of its own, so
whatever you list is the whole set and nothing of Plane's is displaced. Plane itself does not
read a mounted path; a mount is for your own jobs or tooling.

#### Step 1 — Configure

```hcl
storage_buckets = [
  { name_suffix = "exports", storage_class = "STANDARD" },   # added to the module's storage bucket
]
gcs_volumes = [
  { name = "exports", bucket_name = "", mount_path = "/mnt/exports", readonly = false },
]
```

An empty `bucket_name` resolves to the bucket whose `name_suffix` matches `name`.

#### Step 2 — Apply

Creates `gcs-$SERVICE-exports` and rolls a new revision with the extra mount. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath"
# expect gcs-$SERVICE-exports at /mnt/exports, the NFS volume at /mnt/nfs and /cloudsql
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# gcs-$SERVICE-storage, gcs-$SERVICE-backups and gcs-$SERVICE-exports
```

**Write and read back.** Cloud Run has no shell into the service, so write through a job that
mounts the same volume (Lab 13 shows the job fields): a one-off job with
`mount_gcs_volumes = ["exports"]` and `args = ["echo hello > /mnt/exports/probe.txt"]`, then
`gcloud storage cat "gs://gcs-$SERVICE-exports/probe.txt"`. The mount mechanism is the one
verified on `Odoo_CloudRun`; it was not measured on this module.

#### Explore further

- `manage_storage_kms_iam = true` encrypts the module's buckets with a customer-managed key;
  check with `gcloud storage buckets describe "gs://gcs-$SERVICE-storage" --format="value(default_kms_key)"`.
- Read the NFS VM's IP and compare it with `REDIS_HOST` on the revision (Task 2): they are equal,
  which is why the share stays on.

#### Watch out for

- **Do not turn `enable_nfs` off while `enable_redis` is on and `redis_host` is empty.** Redis is
  on the NFS VM, and Plane needs a reachable `REDIS_URL`. An empty `/mnt/nfs`
  is expected here and is not evidence the share is unused. If you point `redis_host` at a
  Memorystore instance, the share can go.
- The `storage` bucket exists whatever you pass in `storage_buckets`. A bucket you add and later
  remove from the list is deleted with its contents (`force_destroy` defaults to true) — and the
  `storage` bucket itself is `force_destroy = true`, so it goes with the deployment (Task 6).

#### Revert

```hcl
storage_buckets = []
gcs_volumes     = []
```

`gcs-$SERVICE-exports` is deleted with its contents.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** find Plane's database identity, see which settings really name it, and rotate its password automatically without breaking Plane.

**You will:** read the database name, user and host from the revision · confirm which variables
are inert · enable automatic password rotation and run it end to end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine to provision. Plane requires PostgreSQL — use 'POSTGRES_15' (recommended) or 'POSTGRES_14'. |
| `db_name` | `"plane_db"` | Yes | Name of the database to create within the Cloud SQL PostgreSQL instance. Injected as the DB_NAME environment variable. (e.g., 'plane_db', 'plane_prod') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"plane_user"` | Yes | Username of the database user created for the Plane application. Injected as the DB_USER environment variable. (e.g., 'plane_user', 'plane_svc') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | **No** | Length in characters of the randomly generated database user password. Valid range: 16–64 characters. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. Requires secret_rotation_period to be set. |
| `rotation_propagation_delay_sec` | `90` | Yes | Number of seconds to wait after a database password rotation event before restarting the Cloud Run service. (e.g., 90) |

**`db_name` and `db_user` do not name anything.** The Plane configuration passes them on, but
the foundation always creates the database and user under names derived from the service name
(`$SERVICE`, hyphens become underscores) and injects those as `DB_NAME` and `DB_USER`; the
start-up script builds `DATABASE_URL` and the `POSTGRES_*` variables Plane reads from them.
Leave both at their defaults. `database_type` on the form only feeds the foundation's plan
checks: the engine actually provisioned is `POSTGRES_15`, fixed in the Plane configuration.

**How Plane reaches the database on Cloud Run.** The socket is mounted at `/cloudsql`, but the
start-up script prefers `DB_IP` over `DB_HOST`, so Plane connects over TCP to the instance's
private IP on port 5432 with `sslmode=require` (Task 2's "Composed DATABASE_URL" line).

**Who sets the user's password.** `db-init.sh` runs `ALTER USER … WITH PASSWORD` with the current
secret value every time it runs, so re-running `db-init` re-aligns the database with Secret
Manager.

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
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A2 -E "DB_HOST|DB_IP|DB_NAME|DB_USER|DB_PASSWORD"
```

Expect `DB_HOST = /cloudsql/<project>:<region>:<instance>`, `DB_IP` = the private IP, `DB_NAME`
and `DB_USER` equal to the service name with underscores, and `DB_PASSWORD` as a secret
reference. Now rotate:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # before
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-pw-rotator\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -E "Step|Rotation complete"
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state,createTime)"   # after
```

Expect a rotation-complete line, a new `ENABLED` version and the previous one `DISABLED`. Plane
reads the password when an instance starts, and the warm instance keeps its old connection
string until then. Force a fresh instance (apply an **Update** with a harmless change such as
`environment_variables = { ROTATION_CHECK = "1" }`), sign in and open a project — that reads the
database. Check the log for connection errors:

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 | grep -i -E "password authentication|OperationalError"
```

#### Explore further

- Set `db_name = "labdb"` and apply: no `labdb` database appears and `DB_NAME` is unchanged.

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** It writes a
  new password to Secret Manager while the database still holds the old one. Recover by
  re-running the idempotent database job:
  `gcloud run jobs execute "$SERVICE-db-init" --project="$PROJECT" --region="$REGION" --wait`.
- **Do not change `database_type`.** Plane needs PostgreSQL, and the Plane configuration fixes
  `POSTGRES_15`.

#### Revert

Set `enable_auto_password_rotation = false` and apply. The rotation job, dispatcher, trigger and
rotator account are removed; the database keeps the most recent password.

---

### Lab 13 — Initialization Jobs & Health Checks (Group 13)

> **Objective:** read the `db-init` → `migrate` chain the module runs before Plane starts, and add your own job without losing either.

**You will:** read both default jobs and their order · chain a job after them ·
read the executions in order.
**Time:** 20–25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during or after deployment to initialise the application. Plane runs its own database migrations on startup (migrator step in the all-in-one image); use this for additional setup tasks. |

**What the module runs by default.** Two jobs, in order. They run again whenever a job or its image changes:

1. `db-init` — image `postgres:15-alpine`, script `db-init.sh` from the Plane configuration. It
   creates the role or resets its password to the current secret, grants the role to `postgres`,
   creates the database owned by the role (or re-owns it), and grants the role all on the
   `public` schema. It registers an `EXIT` trap first that tells the Cloud SQL proxy to shut down,
   retried, so the job cannot hang after its work.
2. `migrate` — Plane's own image, `/platform-entrypoint.sh migrate-only`, 1 vCPU / 1 GiB,
   `depends_on_jobs = ["db-init"]`. It runs Plane's Django migrator to completion. The job's
   description gives the reason: on the service, request-based CPU could starve the migrator
   part-way. It then creates the first instance administrator if Plane has none.

On Cloud Run the jobs finish before the service revision is created. Before 2026-11-18 the wrapper
did not forward `initialization_jobs`, so the foundation's placeholder `db-init` replaced Plane's
(see *What was tested*).

**Jobs you pass run alongside both defaults.** The foundation merges the jobs by name, so a job
named `db-init` or `migrate` replaces the built-in one. A `migrate` job of your own also needs
`secret_env_vars = { ADMIN_PASSWORD = "<admin_password_secret>" }`, or it cannot create the first
administrator. Pass only your own job, as below.

#### Step 1 — Configure

```hcl
initialization_jobs = [
  { # your job, chained after migrate
    name = "lab-marker", description = "Prove a chained init job runs"
    image = "alpine:3.19", depends_on_jobs = ["migrate"], execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab init job ran' && date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
```

The default `db-init` and `migrate` jobs need no entry here.

#### Step 2 — Apply

Creates `$SERVICE-lab-marker` and runs the chain in order. About 5–8 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
for J in db-init migrate lab-marker; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-migrate\"" \
  --project="$PROJECT" --limit=20 --format="value(textPayload)" | grep -i -E "migrate-only|Apply|No migrations"
```

Expected: all three succeeded, in order; the `migrate` log starts with `migrate-only mode:
running docker-entrypoint-migrator.sh to completion` (the module's own line), and `db-init`'s log
shows Plane's script, not the foundation's `Sample DB Init complete` placeholder. The earlier record
shows the chain completing on the baseline; the third job is yours.

#### Explore further

- Set `execute_on_apply = false` on `lab-marker`: the job is still created, but the apply no
  longer runs it; run it with
  `gcloud run jobs execute "$SERVICE-lab-marker" --project="$PROJECT" --region="$REGION" --wait`.

#### Watch out for

- **A job named `db-init` or `migrate` in `initialization_jobs` replaces the built-in one** (above).
- Cloud Run Jobs need at least 1 vCPU / 512Mi.
- The `initialization_jobs` description says Plane "runs its own database migrations on startup";
  it does, but the module runs them first in `migrate` so the service never starts against a
  half-migrated schema.

#### Revert

```hcl
initialization_jobs = []
```

The two default jobs stay; `$SERVICE-lab-marker` is deleted.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** understand how Plane's probes are set up, get an uptime check that pages you, and add your own metric alert.

**You will:** read the live probes · see which probe variables are live · create an uptime check
on `/health` · add a request-volume alert.
**Time:** 20 min · **Cost:** small (an uptime check; the warm instance is already the default) ·
**Prerequisites:** `min_instance_count >= 1` (the default) for the uptime check, and
`support_users` (Lab 2) for notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. Plane exposes an HTTP endpoint at /. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. Periodically checks whether the running Plane container is healthy. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Alternative startup probe configuration. Takes precedence over startup_probe when both are set. |
| `health_check_config` | see `variables.tf` | Yes | Alternative liveness probe configuration. Takes precedence over liveness_probe when both are set. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check that periodically sends HTTP requests to the Plane application. Example: &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

**Which probe settings are live.** `startup_probe` and `liveness_probe` reach the service through
the Plane configuration. `startup_probe_config` and `health_check_config` are **not used** in this
module. The defaults are HTTP probes on `/health`, served through Caddy: the startup probe starts
after 30 seconds and allows 30 failures 10 seconds apart (about five and a half minutes); the
liveness probe runs every 30 seconds and allows three failures. Migrations already ran in the
`migrate` job (Lab 13), so the startup window covers the all-in-one container's own start-up.

#### Step 1 — Configure

```hcl
uptime_check_config = { enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "plane-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 50
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

#### Step 2 — Apply

Creates the uptime check, its failure alert (when `support_users` is set) and your alert policy.
About 3–5 minutes.

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "startupProbe|livenessProbe|path:|periodSeconds|initialDelaySeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: both probes on `/health`; an uptime check `$SERVICE-uptime-check` on `/health`; a policy
`$SERVICE-plane-request-volume`. The uptime check goes through Cloud Run's front end, which
answers some paths itself (`/healthz`, for example); `/health` is not one of them, and the earlier
record shows Plane answering through `run.app`. That `/health` returns 200 through the front end
was not separately recorded.

#### Explore further

- Set `min_instance_count = 0` and re-apply: the uptime check is removed, deliberately — and so
  is Plane's scheduler (Lab 4). Put it back.
- Edit `startup_probe_config` and watch nothing change on the revision.

#### Watch out for

- `/health` proves Caddy and the API answer, not that Celery beat or the RabbitMQ sidecar are
  working. The scheduler's log lines (Lab 4) are the evidence for those.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/health" }
alert_policies      = []
```

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** see where Plane's `REDIS_URL` comes from, why Redis is not Plane's task broker, and what setting a Redis password does to it.

**You will:** read the injected Redis variables and the composed URLs · tell Redis and RabbitMQ
apart · read what `redis_auth` adds and removes.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `true` | **No** | Enables Redis as the Plane Celery task queue backend and cache store. Required for Plane background task processing (notifications, webhooks, exports). When true and no redis_host is provided, defaults to the NFS server IP. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server. Only used when enable_redis is true. Leave blank to default to the NFS server IP address. Override with an external Redis host such as a Memorystore instance for production. (e.g., '10.0.0.5', 'redis.example.internal') |
| `redis_port` | `"6379"` | Yes | TCP port of the Redis server. Only used when enable_redis is true. Must match the port configured on the Redis instance. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**What Plane uses.** Plane reads `REDIS_URL` and needs it reachable. With
the defaults the foundation injects `REDIS_URL = redis://<host>:6379`, where the host is
`redis_host` or, when that is empty, the NFS VM, and the module's start-up script leaves an
injected value alone (it composes its own only when none is set). **Celery's broker is not
Redis:** it is the RabbitMQ sidecar, reached through `AMQP_URL` (Task 2). The `enable_redis`
description calls Redis "the Plane Celery task queue backend"; the code says otherwise.

**Sharing.** The NFS VM's Redis is shared by every app in the tenant that uses it. Plane's URL
names no database number, so it uses database 0. A second Plane deployment in the same tenant
would share Plane's Redis keys with the first; this was not measured. Keep one Plane per tenant,
or give a second one its own Redis with `redis_host`.

#### Step 1 — Configure

Nothing needs to change to read the wiring. Read the variables and the start-up log:

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 -E "REDIS|NFS_SERVER_IP|RABBITMQ_HOST"
gcloud logging read "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"$SERVICE\" AND textPayload:\"Composed\"" \
  --project="$PROJECT" --limit=6 --format="value(textPayload)"
```

#### Step 2 — Apply

No update for the read-only part. **Do not apply `redis_auth`** on this module — see *Watch out
for*.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

Expected: `REDIS_HOST` equal to `NFS_SERVER_IP`, `REDIS_PORT = 6379`, `REDIS_URL = redis://<that IP>:6379`, and `RABBITMQ_HOST = 127.0.0.1`; in the log, `Composed DATABASE_URL` and
`Composed AMQP_URL` but no `Composed REDIS_URL`. What the foundation injects, read from its code:

| `redis_auth` | Injected |
|---|---|
| empty (default) | `REDIS_HOST`, `REDIS_PORT` and `REDIS_URL = redis://<host>:<port>` |
| set | `REDIS_HOST`, `REDIS_PORT`, and `REDIS_AUTH` as a secret reference — **no `REDIS_URL`** |

#### Explore further

- Set `enable_redis = true`, `redis_host = ""` and `enable_nfs = false` in a project with no
  discoverable NFS server: the plan fails, because there is no host to fall back to. With a
  `Services_GCP` NFS server present, the same settings pass the plan.

#### Watch out for

- **`redis_auth` breaks Plane's Redis connection (read from the code; not tested).** With a
  password set, the foundation stops injecting `REDIS_URL` and injects the password as
  `REDIS_AUTH`. The start-up script then composes `REDIS_URL` itself, but it looks for the
  password in `REDIS_PASSWORD`, which nothing sets, so the URL has no password. The Plane
  configuration builds a password-carrying URL internally and never passes it on. Leave
  `redis_auth` empty, and use a Redis server without a password on a private network.
- Do not set `enable_redis = false`: Plane needs `REDIS_URL`.
- `redis_port` and `redis_auth` describe the server; they do not change it.

#### Revert

Nothing to revert for the read-only steps.

---

### Lab 22 — VPC Service Controls & Audit Logging (Group 22)

> **Objective:** enable detailed audit logging, and request a VPC-SC perimeter while checking honestly whether one was created.

**You will:** turn on DATA_READ/DATA_WRITE/ADMIN_READ audit logs and read the project config back · request a dry-run VPC-SC perimeter · compare what you asked for with the module's outputs.
**Time:** 20–30 min · **Cost:** yes — detailed audit logs increase Cloud Logging volume · **Prerequisites / external setup:** **[External setup required]** for VPC-SC: the project must belong to a GCP **organisation**, the deployer needs org-level Access Context Manager rights, a folder-nested project needs `organization_id`, and `admin_ip_ranges` must be non-empty. Audit logging needs nothing external. In RAD-managed projects the VPC-SC fields are hidden.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Enables VPC Service Controls perimeter enforcement for this deployment. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. When empty, subnets are auto-discovered from the VPC network. |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. Set to false to actively enforce the perimeter. |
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
   manual `gcloud` edit (a manual edit would be reverted on the next apply). See Lab 4.

3. **Update the application version** by changing the version input via **Update** on the deployment details page; a new image builds or is mirrored and a new revision rolls out. See Lab 3.

4. **Manage secrets, storage, and jobs:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # init + scheduled jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

5. **Re-run a database job** when credentials and database drift apart (for example after a password-length change): `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`. Init jobs with `execute_on_apply = true` also re-run on every **Update**.

6. **Take a backup before risky changes**: `gcloud run jobs execute "$SERVICE-db-export" --project="$PROJECT" --region="$REGION" --wait` (Lab 7).

7. **Open a database session** for inspection or maintenance. The shared instance is usually private-IP only, so use **Cloud SQL Studio** in the console (database and user `$SERVICE`, password from `gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT"`). If the instance has a public IP, `gcloud sql connect "$SQL_INSTANCE" --project="$PROJECT" --user="$SERVICE" --database="$SERVICE"` also works.

8. **Mind regional quotas.** A warm instance holds Cloud Run quota 24/7. Scale down with `min_instance_count = 0` through **Update** only when you accept that Plane's scheduled work stops while it is at zero (Lab 4); never use `gcloud run services update --scaling=0`, which pins the service to zero instances permanently while still reporting `Ready`.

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

3. **Audit trail** — with `enable_audit_logging = true` (Lab 22), data-access entries for secrets and KMS appear under **Logging → Logs Explorer** with `logName:"cloudaudit.googleapis.com%2Fdata_access"`.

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
- **Database connection errors:** confirm the Cloud SQL instance is `RUNNABLE`, the
  DB password secret exists and is accessible to the service account, and the init job completed. `password authentication failed` after an apply that touched `database_password_length` means the secret and the database diverged — re-run `$SERVICE-db-create`. A following `pg_hba.conf … no encryption` line is psql's non-SSL retry, not a TLS problem.
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-db-init" --project="$PROJECT" --region="$REGION"
  ```
  A job named `db-init` or `migrate` in `initialization_jobs` replaces the built-in one (Lab 13).
- **App lost its Redis URL:** setting `redis_auth` withdraws `REDIS_URL` (Lab 21).
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use `/health` (Lab 14). No uptime check at all: the service scales to zero.
- **WAF probes still return 200:** Cloud Armor rules take 5–10 minutes to take effect after the apply (Lab 10).
- **Plan fails on IAP, the fence, or a feature combination:** read the message — these guards fire before anything is changed (Labs 5, 2, 10).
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
| Lab 6 | Secret `lab-api-key` you created | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 9 | Local `01-create.sql` / `02-insert.sql` files (the bucket copies go with the bucket) | delete locally |
| Lab 5 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 22 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### Plane-specific notes

- **Day 2 — upgrades.** The image is built from the exact release in `application_version`
  (default `v1.5.3`), so a rebuild does not upgrade Plane. To upgrade, set the exact tag of the
  newer release (Lab 3). The `migrate` job then runs
  the new release's migrations before the new revision starts (Lab 13). Take a database backup
  (Lab 7) first.
- **Day 2 — keep the instance.** `min_instance_count = 1` is what keeps Celery beat alive
  (Lab 4). Scaling to zero to save quota stops notifications and other periodic work.
- **Day 2 — keep one instance.** More than one duplicates the scheduler and splits the broker
  (Lab 4).
- **The generated password does not sign in:** it is the *first* password. The deployment
  never changes an existing account, and the secret does not follow a password you choose in
  Plane.
- **Troubleshoot — background work never happens.** Check the instance count stayed at 1 and
  read the log for `stack_email_notification` (Lab 4) and the `Composed AMQP_URL` line (Task 2).
  The RabbitMQ sidecar must be in the revision; if it is missing, Celery has no broker.
- **Troubleshoot — Redis connection errors in the log.** Plane needs a reachable `REDIS_URL` (Lab 21):
  check `enable_redis`, `enable_nfs` and that `redis_auth` is empty.
- **Troubleshoot — uploads fail.** Expected until `enable_file_uploads = true` (Lab 6).
- **Troubleshoot — `password authentication failed` on start-up.** Read the latest
  `$SERVICE-db-init` execution log (Lab 13). If it contains `Sample DB Init complete`, the
  deployment last applied before the wrapper forwarded `initialization_jobs`; apply an **Update**
  to run Plane's own script, which also resets the role's password to the current secret.
- **Troubleshoot — links or sign-in on a custom domain.** Plane is told its address is the
  `run.app` URL on every start (Lab 10).
- **Tear down.** Deleting the deployment deletes the database, the three Plane secrets and the
  `storage` bucket with any uploaded files; export what you need first.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Used by the platform to enforce deployment ordering. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Used for documentation and platform service visibility. Metadata only. |
| `credit_cost` | `175` | **No** | Number of platform credits consumed when this module is deployed. Used by the platform billing system. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. If true, users must have sufficient credits to deploy this module. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Set to true to make it publicly listed in the catalogue; false restricts it to authorised users only. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources in the destination project. Needs the Editor role and the few admin roles that RAD's set-up script grants in the target project; Owner is not required. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for the Binary Authorization policy. Not referenced — setting this variable has no effect on deployment in this application module. |
| `max_revisions_to_retain` | `7` | Yes | Maximum number of Cloud Run revisions to keep after each deployment. Not referenced — setting this variable has no effect on deployment in this application module. |
| `db_host_env_var_name` | `""` | Yes | Extra env var for the host — on Cloud Run this is the instance's **private IP**, not the socket path. |
| `db_user_env_var_name` | `""` | Yes | Extra env var for the user. |
| `db_name_env_var_name` | `""` | Yes | Extra env var for the database name. |
| `db_port_env_var_name` | `""` | Yes | Extra env var for the port. |
| `service_url_env_var_name` | `""` | Yes | Extra env var for the service URL (`CLOUDRUN_SERVICE_URL`). |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs triggered by Cloud Scheduler. Not referenced — setting this variable has no effect on deployment in this application module. |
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
| `db_password_env_var_name` | `""` | Yes | Extra env var holding the password (same secret as `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Yes | Same as above for MySQL plugins. |
| `enable_postgres_extensions` | `false` | Yes | Validation only when deploying `App_CloudRun` directly — extensions are installed only when a wrapper module supplies them. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for an initialization or database setup job execution to finish before it aborts. Bounds the provisioners that run jobs via `gcloud run jobs execute --wait`, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own task timeout times (max_retries + 1), plus a margin. |
| `module_writable_secret_ids` | `{}` | Yes | Secret Manager secret IDs where the workload SA needs secretVersionAdder (write) access. Set by app modules whose post-install hooks write values back to SM. Leave empty when deploying standalone. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install in the application database after provisioning. Requires enable_mysql_plugins = true and a MySQL database_type. Common plugins: 'audit_log' (audit logging for compliance), 'validate_password' (password strength enforcement). Verify plugin availability for your specific MySQL version in Cloud SQL before enabling. Not referenced — the plugin list is derived from the application module configuration (local.selected_module.mysql_plugins) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `network_name` | `""` | Yes | VPC to attach to; empty = discover the `Services_GCP` network. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name used on the revision. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database after provisioning via a Cloud Run job. Requires enable_postgres_extensions = true and a PostgreSQL database_type. Common extensions: 'postgis' (geospatial), 'uuid-ossp' (UUID generation), 'pg_trgm' (trigram text search), 'pgcrypto' (cryptographic functions). Not referenced — the extension list is derived from the application module configuration (local.selected_module.postgres_extensions) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_CloudRun standalone has no effect on deployment. |
| `prereq_subnet_cidr_override` | `""` | **No** | Primary subnet CIDR of the **inline** VPC (standalone mode only). Empty = a unique /24 derived per deployment. Ignored on a `Services_GCP` foundation, so this lab does not change it. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for an inline instance (standalone only). |
| `sql_instance_name` | `""` | **No** | Target a specific instance instead of discovery. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Plane as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, pin `application_version` and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size CPU/memory, see why the one warm instance is Plane's scheduler, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of Plane |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, switch on file uploads, and label/annotate the service |
| Lab 7 — Backup & Maintenance | Reschedule the database backup, take one on demand, and see which file a restore actually reads |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against the app database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Plane with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | See which bucket Plane's S3 client points at, add buckets and a GCS Fuse mount, and see why the NFS share stays mounted |
| Lab 12 — Database Backend | Find Plane's database and credentials, see which settings really name them, and run an automatic password rotation end to end |
| Lab 13 — Initialization Jobs & Health Checks | Read the `db-init` → `migrate` chain, and extend it without losing either job |
| Lab 14 — Observability & Health | Read Plane's `/health` probes, create an uptime check, and add a custom alert policy |
| Lab 21 — Redis Cache | See where Plane's `REDIS_URL` comes from, why Redis is not the Celery broker, and what `redis_auth` does to it |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
