---
title: "AdGuardHome on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy AdGuardHome on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# AdGuardHome on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/AdGuardHome_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 25–35 minutes, most of it waiting for the image
build and the first deploy; each feature lab 5–40 minutes; every lab end to end about 6–7 hours.

AdGuard Home is an open-source, network-wide DNS ad- and tracker-blocking server with a web
administration console. The **AdGuard Home on Cloud Run** module builds a thin wrapper image with
Cloud Build (`FROM adguard/adguardhome:<tag>`, the tag taken from `application_version`; the
default `latest` resolves to the pinned `v1.0.3`) and runs it as a Cloud Run v2 service (gen2,
1 vCPU / 512 MiB, request-based CPU) listening on port **3000**, scaling between zero and one
instance. There is **no database** (`database_type = "NONE"`): AdGuard Home keeps its whole
configuration in one YAML file and its query log and statistics in a work directory, and the
module mounts two Cloud Storage buckets with **GCS Fuse** for them — `gcs-$SERVICE-conf` at
`/opt/adguardhome/conf` and `gcs-$SERVICE-work` at `/opt/adguardhome/work` (two mounts rather than
one, because the parent directory also holds the AdGuard Home binary and a single mount would
hide it). The wrapper's entrypoint checks both directories are writable, prints a scope banner,
and starts `AdGuardHome --no-check-update -c <conf>/AdGuardHome.yaml -h 0.0.0.0 -w <work>`. The
AdGuard-Home-specific pieces come from the shared AdGuard Home application configuration;
everything else — networking, secrets, jobs, security and monitoring — comes from the
App_CloudRun foundation. The module creates one secret: the generated password of the
administrator `admin`. At the first start of a new site the entrypoint sets AdGuard Home up with
that administrator, before the site can be reached, so nobody sees a setup wizard.

> **This deployment does not serve DNS.** AdGuard Home's purpose is answering DNS queries on
> port 53 (UDP and TCP), and encrypted DNS on ports such as 853. Cloud Run accepts only HTTP(S)
> requests on one container port, so none of those can reach the container, whatever you
> configure. What you get is the **web admin console** on port 3000, for managing filter lists,
> rules, clients and upstream servers. Do not point devices at this service as a DNS resolver.

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not AdGuard
Home's filtering features. It is many labs in one: everyone deploys and verifies a baseline, then
you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  signing in to AdGuard Home. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Two groups (custom SQL, database) have
  nothing to act on because there is no database; their labs explain why and show the guards.
  The backup group copies AdGuard Home's buckets instead of a database.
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
| Task 1 | 1 | Deploy AdGuard Home with defaults, sign in as its administrator, and find every resource it created | 25–35 min | Baseline | None |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run AdGuard Home as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app's display name/description, pin `application_version` and trace the new image and revision it produces | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, keep an instance warm, read the build configuration, and see why one instance is the ceiling | 25–35 min | Small (only while an instance is kept warm) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL, put Google sign-in in front of the admin console, and grant the service account an extra role | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | See what the scheduled backup copies when there is no database, and how to copy AdGuard Home's configuration out of its bucket | 10 min | No | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | See why custom SQL scripts are refused on AdGuard Home, and what the NFS naming fields do | 5 min | No | None |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front the admin console with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | Read the two GCS Fuse mounts back, add a bucket without losing them, and prove the configuration survives a new revision | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Understand AdGuard Home's "no database" configuration, which database fields do nothing here, and the plan-time guards | 10 min | No | None |
| [Lab 13](#lab-13--cron-jobs-additional-services--sidecars-group-13) | 13 | Add chained initialization jobs, a scheduled job that reads the configuration bucket, and a sibling Cloud Run service | 30–40 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read AdGuard Home's probes, see which probe fields are live, and add an uptime check and a custom alert | 20 min | Small (needs a warm instance) | None |
| [Lab 15](#lab-15--access--networking-group-15) | 15 | Pin the VPC network by name instead of relying on discovery | 10 min | No | None |
| [Lab 16](#lab-16--redis-cache-group-16) | 16 | See what the module injects when Redis is enabled — on an app that does not use it | 10 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy AdGuard Home from the RAD platform, sign in as its administrator, and locate every resource
  it provisions.
- Explain what this deployment can and cannot do on Cloud Run (an admin console, not a DNS
  resolver), and where its configuration lives.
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **AdGuard Home (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform creates the `conf` and `work` buckets, builds the wrapper image with Cloud Build
   (`FROM adguard/adguardhome:v1.0.3` for the default `latest`), and starts the service with
   both buckets mounted. There is no database and no initialization job; one secret holds the
   generated administrator password. First
   deploys take roughly **10–20 minutes**, most of it the image build.

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~adguardhome" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL   (web admin console only, not a DNS resolver)"
   ```

The baseline with defaults: 1 vCPU / 512 MiB, request-based CPU, `min_instance_count = 0`
(scale to zero) and `max_instance_count = 1`, gen2, public ingress, no database
(`database_type = "NONE"`), no NFS, no Redis, and three buckets: `gcs-$SERVICE-conf` and
`gcs-$SERVICE-work` (added by the AdGuard Home configuration and mounted) and
`gcs-$SERVICE-backups` (always created by the foundation).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |

## Task 2 — Access & verify the baseline [Manual]

1. Check that AdGuard Home answers. The site is already set up, so the root path redirects to
   the sign-in page:

   ```bash
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$SERVICE_URL/"
   ```

   Expect a redirect (3xx) to `/login.html`. *The 2026-08-15 baseline recorded a redirect to `/install.html`, the setup
   wizard; that was before the module set up a new site at its first start. The redirect to
   `/login.html` is upstream behaviour, not measured here.* The service scales to zero,
   so the first request after an idle period waits for a cold start.

2. Check the start-up wiring:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; c=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]; \
   print([p['containerPort'] for p in c.get('ports', [])]); \
   print([(m['name'], m['mountPath']) for m in c.get('volumeMounts', [])])"
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50 \
     | grep -E "WEB ADMIN CONSOLE ONLY|Config :|Work   :|WARN"
   ```

   Expected: port `3000`; volumes mounted at `/opt/adguardhome/conf` and `/opt/adguardhome/work`;
   the entrypoint's banner naming the two directories, and **no** `WARN … falling back to /tmp`
   line (that line means a mount is missing and nothing will persist).

3. Read the generated administrator password from Secret Manager:

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~adguardhome-admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Open `$SERVICE_URL` in a browser and sign in as `admin` with that password (AdGuard Home's
   own login, not a RAD-managed one). There is no setup wizard: the module created the
   administrator at the first start, before the site could be reached. It also set the web
   interface port to 3000 — the probes and the public URL are fixed to that port — and the DNS
   port to 53 (which cannot be reached on Cloud Run anyway). Keep the password safe: anyone who
   can read the secret can sign in as `admin`.

4. Confirm the configuration landed in the bucket:

   ```bash
   gcloud storage ls -r "gs://gcs-$SERVICE-conf/" "gs://gcs-$SERVICE-work/" | head -20
   ```

   Expect `AdGuardHome.yaml` in the `conf` bucket: the entrypoint wrote it at the first start.
   *The sign-in and persistence were not part of the test record;
   Lab 11 proves the configuration survives a new revision.*

What the baseline provisioned, in one view:

```bash
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE" --format="value(metadata.name)"   # $SERVICE-files-export
gcloud secrets list --project="$PROJECT" --filter="name~adguardhome-admin-password" --format="value(name.basename())"            # the administrator password
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
```

Expect one job (`$SERVICE-files-export`, the files backup of Lab 7), one secret (the generated administrator password), and the three buckets listed above.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> AdGuard Home as its own least-privilege service account inside a shared project.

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
resource_labels              = { environment = "lab", team = "network" } # lowercase keys/values
dedicated_service_account_id = "adguardhome-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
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
# expect: adguardhome-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~adguardhome-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-conf" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# AdGuard Home still starts under the new identity (both buckets reachable): no /tmp fallback warning
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"   # expect a 3xx (to the login page)
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50 | grep -c "falling back"   # 0
```

#### Explore further

- Compare with the tenant-shared account: list the roles of `cloudrun-sa-*` the same way. The
  shared account has project-wide access to every app's secrets in the tenant; the dedicated one
  is limited to this app's secrets, so it cannot read another app's credentials.
- Read the storage bucket's IAM policy to see the per-bucket grant:
  `gcloud storage buckets get-iam-policy "gs://gcs-$SERVICE-conf"`. (AdGuard Home has one
  secret of its own, the generated administrator password.)
- **Fence (read-only walkthrough if you lack the org roles).** With `fence_enabled = true` the
  plan first probes the deploying identity's permissions; if `iam.denyAdmin` or `tagAdmin` is
  missing it **fails at plan time** with a message naming the missing permission, before
  anything is created. When it succeeds you will see a tag key `fence-$SERVICE` bound to the
  app's resources and a deny policy that blocks every principal except the dedicated account and
  `fence_administrators`.

#### Watch out for

- Changing `dedicated_service_account_id` after the fact re-points every job and the service; do
  it in a quiet period. Clearing it moves AdGuard Home back to the shared account. The new
  identity also needs to reach the `conf` and `work` buckets; the foundation grants it access to
  the app's own buckets. If it could not, the entrypoint would fall back to `/tmp` and the
  configuration would stop persisting — check for the `falling back` warning.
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

*Dedicated service account verified on `Odoo_CloudRun`; the fence was not exercised there either (it needs organisation roles); not re-run on AdGuard Home.*

---

### Lab 3 — Application Identity (Group 3)

> **Objective:** change how the application is named and versioned, and trace a version bump through to a new image and revision.

**You will:** set a display name and description · bump `application_version` and watch a new build and revision roll out · confirm which name must never change.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"adguardhome"` | **No** | Internal identifier for the application. Used as a base name for the Cloud Run service, Artifact Registry repository, and Secret Manager secrets. (e.g., 'adguardhome') |
| `application_display_name` | `"AdGuard Home"` | Yes | Human-readable name for the application. Shown in the platform UI and Cloud Run console. (e.g., 'AdGuard Home') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'AdGuard Home web admin console on Cloud Run') |
| `application_version` | `"latest"` | Yes | Version tag applied to the container image. Use a 'v'-prefixed tag (e.g., 'latest', 'v1.0.3'). |

#### Step 1 — Configure

```hcl
application_display_name = "AdGuard Home (lab)"              # free text
application_description  = "AdGuard Home admin console - lab" # becomes the Cloud Run service description
application_version      = "<an exact adguard/adguardhome tag, e.g. vX.Y.Z>"   # default "latest" builds v1.0.3
```

**What the AdGuard Home fields in this group do:**

- `application_display_name` is the name shown in the platform and on the monitoring dashboard.
- `application_description` is passed to the AdGuard Home application configuration, and the
  foundation uses that value as the Cloud Run service description.
- `application_version` is the `adguard/adguardhome` tag the wrapper image is built `FROM`. It
  is passed as the build argument `ADGUARDHOME_VERSION` (not `APP_VERSION`, which the foundation
  sets itself). The value `latest` is translated to the pinned `v1.0.3`, so the default build
  is reproducible; any other value is used verbatim. AdGuard Home's tags carry a `v` prefix.
- `application_name` (`adguardhome`) is the base of every resource name — see *Watch out for*.

#### Step 2 — Apply

**Update** with advanced mode. A version change runs a **Cloud Build** build of the wrapper image
(a few minutes) and creates a new revision; the description updates the service in place. The
configuration is in the `conf` bucket, not in the container, so a new revision keeps it.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(description,spec.template.spec.containers[0].image)"
# AdGuard Home admin console - lab   …/adguardhome:<your tag> (or its digest)
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="table(metadata.name,metadata.creationTimestamp,status.conditions[0].status)"
```

Then open the URL: you get the login page and the same administrator, because `AdGuardHome.yaml` is in
the `conf` bucket. *Version bump, build and new revision verified on `App_CloudRun`; not re-run on AdGuard Home.*

#### Explore further

- The dashboard's footer shows the running AdGuard Home version; compare it with the tag you set.
  The image runs with `--no-check-update`, so AdGuard Home's own in-app updater is switched off —
  upgrades happen only through `application_version`.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the form does not warn. Both are embedded in every resource name; a change creates a brand-new service, buckets and secrets and orphans or destroys the old ones — including `gcs-$SERVICE-conf`, which holds the whole configuration.
- `application_name` plus `tenant_id` must fit the 63-character naming budget — a plan-time check rejects names that are too long.
- A tag that does not exist fails the Cloud Build step; the service keeps its previous revision.
- AdGuard Home migrates `AdGuardHome.yaml` to its current schema when a newer version starts
  (upstream behaviour). Going back to an
  older `application_version` after an upgrade is untested; copy the `conf` bucket first (Lab 7).

#### Revert

```hcl
application_display_name = "AdGuard Home"
application_description  = "AdGuard Home web admin console on Cloud Run (configuration management only — see module docs for the DNS-port limitation)"
application_version      = "latest"
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size AdGuard Home's container, decide between scale-to-zero and a warm instance,
> and read how the image is built.

**You will:** raise CPU/memory and keep an instance warm · label and annotate the service · read
the build configuration and the image-source switch · see why one instance is the ceiling.
**Time:** 25–35 min · **Cost:** small — only while `min_instance_count = 1` keeps an instance
warm · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision supporting infrastructure only without deploying the AdGuard Home container. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Use 'custom' (default) to build a thin wrapper image via Cloud Build (adds the persistent-storage-aware entrypoint over the official image), or 'prebuilt' to deploy the official AdGuard Home image directly (config/work directories will not be wired to persistent storage). |
| `container_image` | `"adguard/adguardhome"` | Yes | Full URI of the container image to deploy. Defaults to the official AdGuard Home image from Docker Hub. Override to use a custom-built image or a mirrored copy. (e.g., 'us-docker.pkg.dev/my-project/my-repo/adguardhome:latest') |
| `container_build_config` | see `variables.tf` | Yes | Build configuration for Cloud Build when container_image_source is 'custom'. Example: &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = "" }. |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid GitHub Container Registry rate limits in production. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to each container instance. (e.g., '1000m', '2000m') |
| `memory_limit` | `"512Mi"` | Yes | Memory limit allocated to each container instance. (e.g., '512Mi', '1Gi', '2Gi') |
| `min_instance_count` | `0` | Yes | Minimum number of Cloud Run container instances. Set to 0 (the module default) to enable scale-to-zero — safe here since AdGuard Home's config/query-log persist on GCS volumes, not in-memory. Valid range: 0–1000. |
| `max_instance_count` | `1` | Yes | Maximum number of Cloud Run container instances allowed to run concurrently. Valid range: 1–1000. |
| `container_port` | `3000` | Yes | TCP port that the application listens on inside the container. AdGuard Home's web admin console listens on 3000 (the module sets this at the first start). NOTE: this is the web UI port only — it is NOT DNS port 53, which this module cannot expose on Cloud Run. Keep AdGuard Home's own web port at 3000, or this platform's health probe and public URL (both fixed at container_port) will stop matching what the container actually listens on. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Cloud Run service. Use 'http1' for standard HTTP/1.1 or 'h2c' for HTTP/2 cleartext. |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment generation. Use 'gen2' (recommended) for faster startup and improved networking. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds that Cloud Run allows for a single request. Valid range: 0–3600. (e.g., 300) |
| `cpu_always_allocated` | `false` | Yes | When true, the Cloud Run container is allocated CPU at all times (instance-based billing). AdGuard Home's web admin console is a plain request/response app in this deployment shape (DNS resolution is not reachable — see module docs), so the module default is false (request-based billing, scale-to-zero friendly). Set true only if you rely on AdGuard Home's own in-process background work (scheduled filter-list refresh) continuing to run even while no admin-console request is in flight. |
| `enable_cloudsql_volume` | `false` | Yes | Mounts the Cloud SQL instance on the Cloud Run service as a volume exposing a Unix domain socket for socket connections to Cloud SQL. The entrypoint resolves socket paths to TCP localhost automatically. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. (e.g., '/cloudsql') |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions for canary or blue-green deployments. All entries must sum to exactly 100. Leave empty to send all traffic to the latest revision. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Cloud Run service resource. |

**Why the defaults are what they are.** The admin console is a small Go program, so 1 vCPU /
512 MiB is enough, and with nothing reachable but the console there is no reason to keep an
instance alive: `min_instance_count = 0` scales to zero after about 15 idle minutes, and
`cpu_always_allocated = false` bills CPU only while a request is served. The cost is a cold start
on the first visit. `max_instance_count = 1` keeps a single writer on `AdGuardHome.yaml` and the
work directory, which sit on GCS Fuse mounts that provide no locking between instances.

**The image fields in this group.**

- `container_image_source = "custom"` (default) builds the wrapper with Cloud Build:
  `ADGUARDHOME_VERSION` comes from `application_version`, and the Dockerfile and entrypoint come
  from the AdGuard Home application configuration's `scripts` directory. `"prebuilt"` would
  deploy `container_image` (`adguard/adguardhome`) directly, **without the wrapper entrypoint**,
  so the image's own start command and paths would apply instead. *Untested on this module.*
- `container_build_config` is merged over the application's build settings by the foundation:
  any non-empty `dockerfile_path`, `context_path` or `artifact_repo_name` you set replaces the
  application's value, your `build_args` are added to `ADGUARDHOME_VERSION`, and the foundation
  then adds `APP_VERSION`. Leave it at `{ enabled = true }` unless you are adding a build argument
  your own Dockerfile reads; `enabled = false` turns the build off.
- `enable_image_mirroring` controls whether the foundation copies images into the project's
  Artifact Registry.
- `deploy_application = false` provisions everything except the Cloud Run service itself.

#### Step 1 — Configure

```hcl
cpu_limit           = "1000m"
memory_limit        = "1Gi"                     # headroom for large filter lists
min_instance_count  = 1                         # no cold starts; bills one instance continuously
timeout_seconds     = 600
service_labels      = { tier = "network" }
service_annotations = { "lab/owner" = "<your-name>" }
```

#### Step 2 — Apply

**Update**. A new revision is created (resources, scaling, labels and annotations are part of the
template). The buckets are untouched. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier|lab/owner|execution-environment"
```

Expected: `memory: 1Gi`, `minScale: '1'`, `maxScale: '1'`, `cpu-throttling: 'true'`
(request-based CPU), `execution-environment: gen2`, `timeoutSeconds: 600`, plus your label and
annotation. *Verified on `App_CloudRun`; not
re-run on AdGuard Home.*

#### Explore further

- Read the build that produced the running image:
  `gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3` and open the latest log
  to see `ADGUARDHOME_VERSION` passed as a build argument.
- `cpu_always_allocated = true` keeps CPU allocated between requests. The console does nothing
  between requests, so this only adds cost here.
- Try `min_instance_count = 2` with `max_instance_count = 1` to see the plan-time validation.

#### Watch out for

- `container_port` must stay `3000` **and** match the web-interface port in `AdGuardHome.yaml`,
  which the module sets to 3000 at the first start. The module passes `container_port` to the application configuration, so changing
  it moves the Cloud Run port and both probes — to a port AdGuard Home is not listening on, unless
  you also change it in `AdGuardHome.yaml`.
- Do not raise `max_instance_count` or use `traffic_split`: both can put two instances on the
  same configuration and work directory.
- `execution_environment = "gen1"` is not supported for GCS Fuse volumes; keep `gen2`.
- `enable_cloudsql_volume = true` is refused at plan time (it needs a database), and
  `cloudsql_volume_mount_path` and `container_protocol` have nothing to act on here.

#### Revert

```hcl
cpu_limit           = "1000m"
memory_limit        = "512Mi"
min_instance_count  = 0
timeout_seconds     = 300
service_labels      = {}
service_annotations = {}
```

---

### Lab 5 — Ingress, VPC & IAP (Group 5)

> **Objective:** control which networks can reach the admin console's `run.app` URL, require a
> Google sign-in before anyone reaches it, and give the service account an extra role.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails · add an IAM role to the runtime service account.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the
Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Controls which traffic sources are permitted to reach the Cloud Run service. (e.g., 'all', 'internal', 'internal-and-cloud-load-balancing') |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Controls which outbound traffic is routed through the VPC network. |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access the AdGuard Home admin console. Recommended, since the console itself controls DNS filtering policy for the (non-functional-on-this-platform) resolver. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access through IAP. Only applies when enable_iap is true. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. Only applies when enable_iap is true. (e.g., ['group:engineering@example.com']) |
| `additional_cloudrun_sa_roles` | `[]` | Yes | Extra IAM roles to grant the Cloud Run service account in addition to the standard set. |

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

Then set `ingress_settings = "all"` again and confirm `/` answers with its redirect again. *Verified on `App_CloudRun`; not re-run on AdGuard Home.*

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"`
  now returns **403**, while a browser signed in as an authorised user reaches AdGuard Home's login.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave the app
  reachable by nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends AdGuard Home's outbound calls (filter-list
  downloads, upstream DNS lookups the console makes) through Cloud NAT. Check the service still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; AdGuard Home's own response =
  wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a Google sign-in in front of the console; AdGuard Home still asks for its own admin
  login behind it. IAP is a good fit here: the console is the only thing reachable, and only
  administrators need it.

#### Revert

```hcl
ingress_settings      = "all"
vpc_egress_setting    = "PRIVATE_RANGES_ONLY"
enable_iap            = false
iap_authorized_users  = []
iap_authorized_groups = []
```

Disabling IAP restores the public invoker binding.

**`additional_cloudrun_sa_roles`** adds project-level IAM roles to the service account the
revision runs as (the tenant-shared one, or the dedicated one from Lab 2). AdGuard Home calls no
Google API, so it needs none; the field exists for apps that do. To see it work:

```hcl
additional_cloudrun_sa_roles = ["roles/monitoring.viewer"]
```

```bash
SA=$(gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)")
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~$SA" --format="value(bindings.role)" | grep monitoring.viewer
```

The role is granted to the whole account, so with the tenant-shared account every app in the
tenant gains it — prefer the dedicated account (Lab 2) first. Set the list back to `[]` to
remove it. *Code only; not exercised in a recorded test.*

---

### Lab 6 — Environment Variables & Secrets (Group 6)

> **Objective:** deliver configuration and credentials to the container the right way, and see the module protect a credential you put in the wrong place.

**You will:** add plain environment variables · reference an existing Secret Manager secret · watch a credential-named plain variable get converted into a secret · add a custom service annotation and service labels.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** create one secret (Step 1).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the Cloud Run revision at runtime. AdGuard Home reads almost all of its configuration from its own YAML file rather than environment variables, so this is rarely needed. |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. The administrator's password is generated by the module and needs no entry here. (e.g., &#123; MY_SECRET = "my-secret-name" }) |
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

`LAB_PASSWORD`'s value no longer appears anywhere in the service description — only a secret reference does — yet the container still sees `LAB_PASSWORD=not-a-real-secret`. *Verified on `App_CloudRun`; not re-run on AdGuard Home.*

#### Explore further

- Reference a secret that does not exist (`{ MISSING = "no-such-secret" }`) and read the failure — referenced secrets must exist before deployment.
- Change `secret_rotation_period` to `"604800s"` (7 days) and check the secret the module created for `LAB_PASSWORD`: `gcloud secrets describe "$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}-env-lab-password" --format="value(name.basename())" --limit=1)" --project="$PROJECT" --format="yaml(rotation,topics)"`. Try `"604800"` without the `s` to see the plan-time format check.
- Name a variable `SMTP_PASSWORD_SECRET_NAME`: names like `*_SECRET_NAME`, `*_SECRET_ID`, `*_KEY_ID` and `*_PUBLIC_KEY` are deliberately left as plain text.

#### Watch out for

- A `run.googleapis.com/…` key in `service_annotations` fails the apply — those are system annotations.
- Secret values are read at **instance start**; adding a new secret version does not reach running instances until a new instance starts.
- `secret_rotation_period` only schedules a notification; nothing is rotated (AdGuard Home has no database password to rotate — Lab 12).
- **AdGuard Home reads no environment variables of its own.** All of its settings live in `AdGuardHome.yaml` (written at the first start and by the console), so the variables in this lab reach the container but change nothing in AdGuard Home's behaviour; the lab demonstrates the platform mechanism. Change AdGuard Home's settings in its console.
- **Never set `PORT`.** Cloud Run sets it from `container_port` and rejects a revision that defines it.

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** see what the foundation's scheduled backup copies on a module without a database,
> and how to take a copy of AdGuard Home's configuration yourself.

**You will:** find the files backup job and its schedule · see what `backup_retention_days`
does here · learn what an import does here · copy the `conf` and `work` buckets.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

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
it creates no `db-export` job. Because this site has buckets of its own, it creates the job
`$SERVICE-files-export` instead, and the scheduler `$SERVICE-backup-schedule` starts it at
`backup_schedule`. The job copies the files of `gcs-$SERVICE-conf` and `gcs-$SERVICE-work` into
`files/conf/` and `files/work/` of the backups bucket `gcs-$SERVICE-backups`; a site without a
folder on the shared disk gets no `backups/backup-<time>.tar.gz` archive, only this copy. The files
are copied as they are; unlike on a shared disk, SQLite files are not checked.
`backup_retention_days` has nothing to remove on this site: the backup job removes archives older
than that many days, and a site with only buckets has none; the running copy in `files/` is never
pruned. `enable_backup_import = true` is no longer refused at plan time; the end of Step 3 says what
it does here. `backup_source` and `backup_format` are only read by an import, and so is
`backup_file` (a bare file name the foundation would look for in the backups bucket).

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

Do not submit `enable_backup_import = true` on this running site. Before the files backup existed
the plan refused it (*"enable_backup_import = true requires database_type to be set to a valid
database engine (not "NONE")."*); now the update creates the job `$SERVICE-files-import` and runs
it. A site without a folder on the shared disk has no archive, so `backup_file` can stay as it is:
the job copies each bucket back from `files/<bucket>/` of the site's backups bucket, and only when
none of the site's buckets holds a file. On this running site, whose buckets hold files, it stops
with *"ERROR: bucket … already holds files. Files that are there are never replaced. Nothing has
been changed."* (or, while no backup has run yet, with *"… holds no copy of a bucket of this site,
so there is nothing to restore."*) and the update fails. To restore, deploy a new site with
`deploy_application = false`, copy the folder `files/` of the old site's backups bucket into the new
one (`gcloud storage rsync -r gs://OLD-BACKUPS/files gs://NEW-BACKUPS/files`), then update with
`deploy_application = true` and `enable_backup_import = true`; see *A site that has only buckets* in
the [App_CloudRun guide](../modules/App_CloudRun.md). *Read from the foundation's code
(`App_CloudRun/files_backup.tf` and its two scripts); not run on AdGuard Home. The "no database"
configuration is proven on `App_CloudRun`, and the 2026-08-15 test record applied group 7 on
AdGuard Home and passed.*

**Protecting your configuration.** Everything AdGuard Home keeps is in two buckets:
`gcs-$SERVICE-conf` holds `AdGuardHome.yaml` (filters, rules, clients, upstreams and the admin
account) and `gcs-$SERVICE-work` holds the query log and statistics. The configuration file is
what matters; copy it before risky changes:

```bash
gcloud storage cp -r "gs://gcs-$SERVICE-conf/*" "gs://gcs-$SERVICE-backups/manual-$(date +%Y%m%d)/conf/"
gcloud storage ls -r "gs://gcs-$SERVICE-backups/"
```

To restore, copy the file back into the `conf` bucket and force a new revision (Lab 11 shows
how). *Code only; not tested here.*

#### Watch out for

- `backup_retention_days` applies only to the backup job's own archives in `backups/`: a copy you put into the backups bucket yourself is never removed by it. Copy elsewhere for long-term retention.
- The backups bucket and the storage bucket are both deleted with the deployment
  (`force_destroy`). Download a copy before you tear down.
- `AdGuardHome.yaml` contains the admin password hash; treat a copy of it as a credential.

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
`AdGuardHome_CloudRun/main.tf`, so the foundation's default (`ALWAYS_ALLOW`) applies whatever you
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

AdGuard Home is already built from a Dockerfile (the wrapper and its entrypoint script in the
AdGuard Home configuration), so a repository holding those two files is enough for the trigger
to build it.

#### Explore further

- **Guard rails.** Submit `cicd_enable_cloud_deploy = true` alone, then `enable_cloud_deploy = true` without `enable_cicd_trigger`: both fail at plan with an explicit message.
- **Cloud Deploy** *(external)*: with the trigger working, set `enable_cloud_deploy = true` and `cicd_enable_cloud_deploy = true`. Inspect `gcloud deploy delivery-pipelines list --project="$PROJECT" --region="$REGION"` and the stage services `$SERVICE-dev`, `$SERVICE-staging`, `$SERVICE-prod`. Promotion into `prod` waits for approval (`require_approval = true`).

#### Watch out for

- A stricter policy (`REQUIRE_ATTESTATION`) is set in `Services_GCP`, not here. It counts for the whole project and refuses every image that has not been signed by each attestor in the policy, rollbacks included.
- Cloud Deploy is a **second code path**: each stage has its own service and jobs. Whether each stage gets its own `conf`/`work` mounts on AdGuard Home has not been tested; check the stage services' volumes before configuring a stage.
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

Custom SQL scripts run against the app's Cloud SQL database. AdGuard Home has none — its
configuration is a YAML file in the `conf` bucket.

The three NFS fields in this group belong with Lab 11: `nfs_instance_name` targets a specific
NFS server VM instead of auto-discovering the Services_GCP one, `nfs_instance_base_name` names an
inline NFS VM in a standalone deployment, and `nfs_volume_name` is the name of the volume in the
revision. All three are forwarded to the foundation but are read only when `enable_nfs = true`,
which AdGuard Home leaves off.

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
revision (`curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"` → the usual redirect). *The guard is in the
foundation's validation; "no database" is proven on `App_CloudRun`.*

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put the AdGuard Home admin console behind a global HTTPS load balancer with a web application
> firewall, optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
the console on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked · turn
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

# The console through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/"                      # the usual 3xx
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"                            # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**. *Verified on `Odoo_CloudRun`; not re-run on AdGuard Home.*

#### Explore further

- **Custom domain:** create an `A` record for `adguard.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["adguard.<your-domain>"]`. Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/" | grep -i location`.
- Check CDN hits with `curl -sI "https://$LB_HOST/" | grep -i -E "age|cache"` on repeated requests.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- Point your browser at the load-balancer hostname once Cloud Armor is on; the `run.app` URL is
  closed.
- The OWASP rules inspect request bodies. Saving a custom filtering rule that contains
  script-like or SQL-like text can trip them and return 403; read the load balancer's request log
  for the rule that fired. *Not tested on AdGuard Home.*
- The module sets no CDN cache policy of its own, so Cloud CDN's defaults decide what is cached.
  The console is an authenticated admin UI, so CDN gains little here; check the headers above before relying on it.
- The uptime check (Lab 14) moves to the load-balancer hostname when Cloud Armor is on.
- `image_retention_days`, `max_images_to_retain` and `delete_untagged_images` cannot prune the
  shared Artifact Registry that Services_GCP owns (see the table).
- Do not combine CDN with IAP (Lab 5).
- **The load balancer does not make DNS reachable.** It is an HTTPS load balancer for the
  console only; port 53 is still not served.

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

> **Objective:** read back the two GCS Fuse mounts that hold AdGuard Home's state, add a bucket
> without losing them, and prove the configuration survives a new revision.

**You will:** read the `conf` and `work` mounts from the revision · add a bucket and a third
mount beside them · do a change → new revision → read-back.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised in the group test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | List of GCS buckets to provision alongside the AdGuard Home deployment, IN ADDITION to the two buckets ('conf' and 'work') this module always provisions for AdGuard Home's own config and query-log/stats persistence. Leave as default unless you need additional buckets. |
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the Cloud Run service. Requires gen2 execution environment. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. (e.g., '/mnt/nfs') |
| `gcs_volumes` | `[]` | **No** | List of GCS buckets to mount as filesystem volumes inside the container using GCS Fuse. Your entries are added to this module's own mounts for AdGuard Home's 'conf' and 'work' directories; an entry with one of those names replaces that mount. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and grants the GCS service account the Cloud KMS encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and enables at-rest encryption of container images with a customer-managed key. |

**How AdGuard Home uses this group.** The AdGuard Home configuration adds two buckets,
`gcs-$SERVICE-conf` and `gcs-$SERVICE-work` (through the module's own bucket list, so they exist
whatever you put in `storage_buckets`), and mounts them with GCS Fuse at
`/opt/adguardhome/conf` and `/opt/adguardhome/work`, with the mount options `implicit-dirs`,
`stat-cache-ttl=60s` and `type-cache-ttl=60s`.

**Your `gcs_volumes` entries are added to both mounts.** The foundation joins your list and the
module's own by `name`. Only an entry named `conf` or `work` replaces the module's mount, so do not
use those names. With another path, the entrypoint finds the directory unwritable, logs
`WARN … falling back to '/tmp/…'`, and AdGuard Home starts **as a new, empty site** on the
container's disk (administrator `admin`, the generated password). Your real configuration is then
still in the bucket. *Read from the code.*

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "lab-files", versioning_enabled = true },   # a new bucket
]
gcs_volumes = [
  # A new mount; bucket_name empty = derived from the storage_buckets entry "lab-files"
  { name = "lab-files", bucket_name = "", mount_path = "/mnt/lab-files", readonly = true },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-lab-files` and a new revision with three volumes. About 3–5 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|mountOptions"
# expect the conf, work and lab-files buckets at their three mount paths
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50 | grep -c "falling back"   # 0
```

**Change → new revision → read-back.** In the console, add a custom filtering rule (for example
`||example.org^`). Then force a new revision:

```bash
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
```

Open the URL again: you get the login page, and after you sign in the rule is still listed. The
rule is also in the bucket:
`gcloud storage cat "gs://gcs-$SERVICE-conf/AdGuardHome.yaml" | grep -n "example.org"`. (The next
**Update** removes the `LAB_RESTART` variable again; that is harmless.) *GCS Fuse mounts verified
on `Odoo_CloudRun`; the 2026-08-15 test
record applied group 11 on AdGuard Home and passed, but did not test persistence of a change.*

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-conf" --format="value(default_kms_key)"`.
- `enable_nfs = true` would mount the shared NFS share at `nfs_mount_path` (`/mnt/nfs`), which
  AdGuard Home does not use. *Untested.*

#### Watch out for

- **Do not name a `gcs_volumes` entry `conf` or `work`** (above). If you did, removing it brings the
  bucket data back on the next revision.
- Removing an entry from `storage_buckets` deletes that bucket and its contents (`force_destroy`
  defaults to true). The `conf` and `work` buckets are added by the module and are not affected.
- **Revision overlap.** Upstream AdGuard Home keeps its statistics and sessions in bbolt database
  files in the work directory, and bbolt holds an exclusive file lock for the whole life of the
  process. On Cloud Run an outgoing revision can stay alive while the new one starts; on another
  module that used bbolt this left every later revision unable to start. Whether that happens
  here over GCS Fuse has **not been tested**. The default `min_instance_count = 0` lets idle
  revisions shut down; if a new revision fails its startup probe after an update, check its logs
  for a lock or timeout error on the work directory.

#### Revert

```hcl
storage_buckets = []     # DELETES gs://gcs-<SERVICE>-lab-files and its objects
gcs_volumes     = []     # the module's own conf and work mounts stay
```

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** understand the module's "no database" configuration and the guards that keep it
> consistent.

**You will:** confirm there is no Cloud SQL database or proxy · see the plan refuse rotation ·
learn which fields in this group do nothing on this module, and use the one that does.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Database engine. AdGuard Home has no external database (all configuration is a local YAML file), so this defaults to NONE and must not be changed. (e.g., 'NONE') |
| `application_database_name` | `"adguardhome"` | Yes | Name of the database to create within the Cloud SQL instance. Not used — AdGuard Home has no external database (database_type is NONE). (e.g., 'adguardhome') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"adguardhome"` | Yes | Username of the database user created for the application. Not used — AdGuard Home has no external database (database_type is NONE). (e.g., 'adguardhome') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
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
| `service_url_env_var_name` | `""` | Yes | Additional environment variable name to expose the Cloud Run service URL alongside the standard CLOUDRUN_SERVICE_URL. Leave empty to use CLOUDRUN_SERVICE_URL only. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions after the database is provisioned. Not shown in the form: this setting has no effect; the app brings its own list of database extensions. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database after provisioning. Requires enable_postgres_extensions = true. Not shown in the form: this setting has no effect; the app brings its own list of database extensions. |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins. Not applicable to AdGuard Home (no external database). Not shown in the form: this setting has no effect; the app brings its own list of database plugins. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. Not applicable to AdGuard Home (no external database). Not shown in the form: this setting has no effect; the app brings its own list of database plugins. |

**What applies here.** The AdGuard Home configuration fixes `database_type = "NONE"`, and the
foundation takes the database type from the application configuration, not from the form: the
`database_type` field is forwarded by `AdGuardHome_CloudRun/main.tf` and then discarded, so
changing it provisions nothing. *That was measured on this module in the 2026-08-15 test
record (group 12).* With no database, the foundation creates no database, user, password secret
or database jobs, so in this group:

- `application_database_name` and `application_database_user` are passed to the application
  configuration, which sets an empty database name and user — they change nothing.
- `database_password_length`, `enable_auto_password_rotation` and
  `rotation_propagation_delay_sec` act on a password that does not exist.
- `sql_instance_name` and `sql_instance_base_name` name a Cloud SQL instance to use or create;
  none is used.
- `db_host_env_var_name`, `db_user_env_var_name`, `db_name_env_var_name` and
  `db_port_env_var_name` add aliases that would only repeat the placeholder `DB_*` values (below);
  `db_password_env_var_name` adds nothing, because it needs a database.
- `enable_postgres_extensions`/`postgres_extensions` and `enable_mysql_plugins`/`mysql_plugins`
  install extensions or plugins into a database of that engine; both toggles are refused at plan
  time here.
- **`service_url_env_var_name` is the one live field**: it adds a variable with the service's own
  URL. AdGuard Home does not read it, but it shows the mechanism.

#### Step 1 — Configure

```hcl
service_url_env_var_name = "LAB_PUBLIC_URL"   # live: injects the service URL
```

Then, separately, submit each of these and read the plan error (nothing is changed):

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
enable_postgres_extensions    = true     # refused: needs a PostgreSQL engine
```

#### Step 2 — Apply

**Update**. The first change creates a new revision with the extra variable. The other two fail
at plan with *"enable_auto_password_rotation = true requires database_type to be set to a valid
database engine (not "NONE")."* and *"enable_postgres_extensions = true requires database_type to
be a PostgreSQL variant …"*.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "LAB_PUBLIC_URL|DB_HOST|DB_PORT"
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -c -E "cloudsql|DB_PASSWORD"                                                            # 0
```

Expected: `LAB_PUBLIC_URL` set to the service's `https://…run.app` URL, `DB_PORT = "0"` and an
empty `DB_HOST` (the foundation injects `DB_*` whatever the database type — the other finding of
the 2026-08-15 record), and no Cloud SQL volume or password. *`database_type = "NONE"` with
`enable_cloudsql_volume = false` is proven on `App_CloudRun`.*

#### Watch out for

- The plan-time guards read the form's `database_type`. Setting it to an engine would let these
  features past their checks while the foundation still provisions no database; leave it at
  `NONE`.

#### Revert

```hcl
service_url_env_var_name      = ""
enable_auto_password_rotation = false
enable_postgres_extensions    = false
```

---

### Lab 13 — Cron Jobs, Additional Services & Sidecars (Group 13)

> **Objective:** run your own work beside AdGuard Home — one-time jobs, a scheduled job and a
> sibling Cloud Run service — and see how the sibling's URL reaches the main container.

**You will:** add a chained pair of initialization jobs · add a nightly job that reads the
configuration bucket · deploy a sibling service and see its URL injected.
**Time:** 30–40 min · **Cost:** small (one extra service, scale-to-zero) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | List of Cloud Run jobs executed once during deployment to initialise the application. AdGuard Home needs no database bootstrap (no external database) and no admin account is pre-created — this list is available for operator-supplied custom init jobs only. |
| `cron_jobs` | `[]` | Yes | List of recurring scheduled tasks deployed as Cloud Run jobs triggered by Cloud Scheduler. |
| `additional_services` | `[]` | Yes | List of additional Cloud Run services deployed alongside the main application. |

AdGuard Home has **no default initialization job** — the entrypoint creates the configuration at
the first start —
so `initialization_jobs` is entirely yours. The AdGuard Home configuration copies each entry
through, filling defaults for anything you leave out (1 vCPU / 512 MiB, 1200 s timeout, one
retry, `execute_on_apply = false`). Jobs can mount the module's volumes by name
(`mount_gcs_volumes = ["conf"]`), but should only read them while the service is running.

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
  name = "conf-check", schedule = "17 3 * * *", image = "alpine:3.19"
  command = ["/bin/sh", "-c"], args = ["ls -l /opt/adguardhome/conf && grep -c '' /opt/adguardhome/conf/AdGuardHome.yaml"]
  mount_gcs_volumes = ["conf"]                            # the module's conf volume, by name
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
additional_services = [{
  name = "hello", image = "us-docker.pkg.dev/cloudrun/container/hello", port = 8080
  output_env_var_name = "LAB_HELLO_URL"                   # injected into AdGuard Home's container
}]
```

`execute_on_apply = true` is set explicitly because the AdGuard Home configuration defaults it to
`false` for your jobs.

#### Step 2 — Apply

Creates `$SERVICE-lab-first`, `$SERVICE-lab-second`, `$SERVICE-conf-check` with its scheduler
trigger, and the sibling service, then runs the two init jobs in order. The main service gets a
new revision carrying `LAB_HELLO_URL`. About 5–8 minutes.

#### Step 3 — Verify

```bash
for J in lab-first lab-second; do
  gcloud run jobs executions list --job="$SERVICE-$J" --project="$PROJECT" --region="$REGION" \
    --limit=1 --format="value(name,status.succeededCount,status.completionTime)"
done
gcloud scheduler jobs run "$SERVICE-conf-check-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-conf-check\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                     # the file listing and a line count
gcloud run services list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE" \
  --format="table(metadata.name,status.url)"                   # the main service and the sibling
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 LAB_HELLO_URL
```

Expected: both init jobs succeeded, `lab-second` after `lab-first`; the manual cron run lists
`AdGuardHome.yaml`; a second service exists; and `LAB_HELLO_URL` holds the sibling's URL. *Job
ordering and the scheduler verified on `Odoo_CloudRun`; caller-supplied `additional_services`
verified on `App_CloudRun`; not re-run on
AdGuard Home.*

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- The sibling's ingress defaults to internal only, so `curl` from your laptop gets the internal
  ingress 404 while a job inside the VPC reaches it.

#### Watch out for

- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.
- `mount_gcs_volumes` names a volume from the service's GCS volume list. The module's `conf` and
  `work` volumes stay in that list when you add your own in Lab 11.
- Do not write to the `conf` or `work` mounts from a job while the service is running.
- An `additional_services` entry inherits `cpu_always_allocated` from the main service and is
  probed over HTTP on `/` by default; choose an image that answers there.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

Your jobs, the trigger and the sibling service are deleted; the main service gets a revision
without `LAB_HELLO_URL`.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** read AdGuard Home's probes, see which probe fields are live, then add an uptime
> check and your own alert.

**You will:** read the live probes · keep an instance warm and add an uptime check on `/` · add
a request-volume alert · see which probe fields are inert.
**Time:** 20 min · **Cost:** small (a warm instance and the uptime check) · **Prerequisites:**
`support_users` (Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe. AdGuard Home has no dedicated health endpoint; the admin-console root '/' returns 200 both before and after initial setup. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Configuration for a Google Cloud Monitoring uptime check. Example: &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |
| `startup_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run startup probe passed to AdGuardHome_Common. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the Cloud Run liveness probe passed to AdGuardHome_Common. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |

**The live probes come from `startup_probe` and `liveness_probe`**, which the AdGuard Home
configuration hands to the foundation:

- `startup_probe` — **HTTP** `GET /`, 15 s initial delay, 10 s timeout, every 10 s, up to 30 failures.
- `liveness_probe` — **HTTP** `GET /`, 15 s initial delay, 10 s timeout, every 30 s, 3 failures.

AdGuard Home has no dedicated health endpoint; `/` answers with a redirect, which the probes
accept — the 2026-08-15 baseline came up healthy on a redirect (at that time to the setup wizard).

`startup_probe_config` and `health_check_config` are declared and forwarded but the foundation
uses the application configuration's probes instead, so changing them has no effect on the
revision.

#### Step 1 — Configure

```hcl
min_instance_count  = 1
uptime_check_config = { enabled = true, path = "/login.html", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "adguardhome-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 100
  duration_seconds   = 300
  aggregation_period = "300s"
}]
```

**Why `/login.html`, not `/`.** The uptime check the module creates sets no accepted status codes,
so it counts only a 2xx as up, and `/` answers with a redirect. AdGuard
Home serves its sign-in page at `/login.html` without authentication. *The path is upstream
behaviour, not measured here.*

**Also set `min_instance_count = 1` (Lab 4).** AdGuard Home defaults to 0, and the foundation
creates no uptime check on a scale-to-zero service. With 1, an instance is billed continuously.

#### Step 2 — Apply

**Update**. Creates the uptime check, its failure alert (when `support_users` is set) and your
alert policy; the revision is unchanged. About 2 minutes.

#### Step 3 — Verify

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=yaml \
  | grep -A8 -E "startupProbe|livenessProbe"        # httpGet path / on both
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,httpCheck.path,period)"                                  # /login.html 60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~adguardhome-request-volume" \
  --format="table(displayName,enabled)"
```

*Verified on `App_CloudRun`; not re-run on AdGuard Home.*

#### Explore further

- Change `health_check_config.path` to `/nope` and apply: the revision's liveness probe still
  calls `/`. That is the inert field, demonstrated.

#### Watch out for

- An uptime check on `/` reports the service down forever, because it receives a redirect.
- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself, so
  an external check would fail forever while the service is healthy.
- Returning `min_instance_count` to 0 removes the uptime check on the next apply — a check
  against a scale-to-zero service either reports it down while it sleeps or keeps it warm.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
min_instance_count  = 0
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
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"     # the usual redirect
```

*Verified on `App_CloudRun`; not re-run on
AdGuard Home.*

#### Explore further

- Submit a network name that does not exist and read the plan error; nothing changes.

#### Watch out for

- Pinning a network that is not Services_GCP's turns off discovery of the shared NFS server and
  other shared resources. AdGuard Home uses none of them, but Lab 16's Redis fallback does.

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
| `enable_redis` | `false` | **No** | Enables Redis configuration for the application by injecting REDIS_HOST and REDIS_PORT environment variables into the Cloud Run service. AdGuard Home does not require Redis; leave as false. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server injected as the REDIS_HOST environment variable. Only used when enable_redis is true. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | Injected as `REDIS_PORT`. |

AdGuard Home does not use Redis, and its form text says to leave `enable_redis = false`. The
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

Expected: `REDIS_HOST` (the NFS VM's IP), `REDIS_PORT = 6379` and `REDIS_URL = redis://<ip>:6379`.
AdGuard Home's behaviour is unchanged. *Verified on `App_CloudRun`; not re-run on AdGuard Home.*

#### Explore further

- In a project with no discoverable NFS server, `enable_redis = true` with an empty `redis_host`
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

- AdGuard Home has one secret of its own, the generated administrator password. Read it (Task 2, step 3), or create and read one of your own (Lab 6), and find the entry for it in Logs Explorer — data-access entries only exist with audit logging on.

#### Watch out for

- `vpc_sc_dry_run = false` on first enable can block Cloud Build, deployments and the running app at once if any identity or IP is missing from the access levels.
- With an empty `admin_ip_ranges`, VPC-SC is skipped to avoid locking administrators out.

*Verified on `App_CloudRun`, audit logging and the VPC-SC skip path; not re-run on AdGuard Home.*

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
   manual `gcloud` edit (a manual edit would be reverted on the next apply). Keep
   `max_instance_count = 1` (Lab 4); `min_instance_count = 1` removes cold starts at the cost of
   an always-running instance.

3. **Update the application version** by changing the version input via **Update** on the deployment details page; the wrapper image is rebuilt by Cloud Build and a new revision rolls out. See Lab 3.

4. **Manage secrets, storage, and jobs:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name.basename())"   # the ones you added; the administrator password is listed as in Task 2, step 3
   gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"   # the files backup job and your jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   gcloud storage ls -l "gs://gcs-$SERVICE-conf/" "gs://gcs-$SERVICE-work/"                            # configuration and query log
   ```

5. **Copy the data bucket before risky changes** (a version change, a storage change, a
   teardown) — Lab 7 shows the command. There are no database jobs to re-run.

6. **Mind regional quotas.** An always-on service holds Cloud Run CPU quota 24/7. Scale down with `min_instance_count = 0` through **Update**; never use `gcloud run services update --scaling=0`, which pins the service to zero instances permanently while still reporting `Ready`.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from the CLI or the Logs Explorer:

   ```bash
   gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=50
   # a job's logs
   gcloud logging read "resource.type=\"cloud_run_job\" AND resource.labels.job_name=\"$SERVICE-conf-check\"" \
     --project="$PROJECT" --limit=50 --format="value(timestamp,textPayload)"
   ```

   Logs Explorer filters:
   `resource.type="cloud_run_revision" AND resource.labels.service_name="<service>"` and
   `resource.type="cloud_run_job" AND resource.labels.job_name="<service>-<job>"`.
   Every revision starts with the entrypoint's banner (`WEB ADMIN CONSOLE ONLY`); a
   `WARN … falling back to '/tmp/…'` line means a mount is missing and changes will not persist.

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
  logs for startup errors, and confirm env vars and secrets resolved. A wrong `container_port` (it must be 3000, matching the web-interface port in `AdGuardHome.yaml`) or a startup probe on a path the app does not serve keeps the revision from ever becoming ready, while traffic stays on the previous revision.
  ```bash
  gcloud run revisions list --service="$SERVICE" --project="$PROJECT" --region="$REGION"
  gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100
  ```
- **404 with no container logs:** read the page title (Lab 5) — the app's response, Google's 404 (missing `run.invoker` or a front-end-owned path like `/healthz`), or the ingress 404 (`404 Page not found`). Check `gcloud run services get-iam-policy "$SERVICE" …` for `allUsers` before suspecting the app.
- **The service does not start and the log says `AdGuard Home was not started`:** the configuration folder cannot be read, or the site is new and the administrator password did not reach the container. Check the `conf` mount (Task 2, step 2) and that the administrator password secret exists (Task 2, step 3).
- **Your settings are gone after a restart:** the `conf` mount is missing, so AdGuard Home fell back to `/tmp` and started as a new, empty site there (administrator `admin`, the generated password). Look for the `falling back` warning and check the revision's volume mounts (Task 2, step 2); the usual cause is a `gcs_volumes` entry of your own named `conf` with another path (Lab 11). The configuration is still in `gcs-$SERVICE-conf`.
- **Every new revision fails its startup probe after a change to `AdGuardHome.yaml`:** the web-interface port was changed away from 3000. Set the `http` section's `address` back to `0.0.0.0:3000` in `AdGuardHome.yaml` in the `conf` bucket (copy it first), then force a new revision.
- **"Is it blocking ads on my network?"** No. DNS (port 53) cannot reach a Cloud Run service; only the console is served.
- **A new revision never becomes ready after an update, with a lock or timeout error on the work directory:** see the bbolt note in Lab 11; let the old revision shut down (`min_instance_count = 0`) and retry. *Not observed on this module; included because the storage engine belongs to that class.*
- **Initialisation job failed:** list executions and read the failed one's logs:
  ```bash
  gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~^$SERVICE"
  gcloud run jobs executions list --job="$SERVICE-<job>" --project="$PROJECT" --region="$REGION"
  ```
- **Uptime check failing on a healthy service:** it is probing `/healthz` (answered by the front end) or `/` (a redirect); use `/login.html` (Lab 14). No uptime check at all: `min_instance_count` was lowered to 0 (Lab 4).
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

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Cloud Run service,
the `conf` and `work` buckets **with the whole configuration** (`force_destroy`), the backups
bucket, Cloud Run Jobs, any sibling service from Lab 13, and Artifact Registry images. Resources owned by **Services_GCP** (the
VPC, shared registry) are managed separately and are not removed here. Download a copy of
`AdGuardHome.yaml` from `gcs-$SERVICE-conf` first if you want to keep your configuration.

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

### AdGuard Home-specific notes for Tasks 3–6

- **It is a console, not a resolver.** Nothing in Tasks 3–6 makes DNS reachable on Cloud Run.
  For real DNS service, AdGuard Home needs a host that can expose port 53 (UDP and TCP), which
  neither this module nor its GKE variant provides.
- **Your configuration is one file.** `gcs-$SERVICE-conf/AdGuardHome.yaml` holds filters, rules,
  clients, upstreams and the admin account (as a password hash). Copy it before upgrades and
  before tear-down; the `work` bucket holds only the query log and statistics.
- **First access.** The module creates the administrator `admin` with a generated password
  before the site can be reached. The password is in Secret Manager (Task 2, step 3). Keep it
  safe, and limit who may read the secret.
- **Keep the web port at 3000** in `AdGuardHome.yaml`; `container_port` and both
  probes are fixed to it.
- **Upgrades.** Change `application_version` (Lab 3); the wrapper is rebuilt by Cloud Build.
  AdGuard Home's in-app updater is disabled (`--no-check-update`).

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them. Some are declared only to mirror the foundation: `AdGuardHome_CloudRun/main.tf` does not pass them on, so changing them has no effect — those rows say so.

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
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run AdGuard Home as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Rename the app's display name/description, pin `application_version` and trace the new image and revision it produces |
| Lab 4 — Runtime & Scaling | Size CPU/memory, keep an instance warm, read the build configuration, and see why one instance is the ceiling |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL, put Google sign-in in front of the admin console, and grant the service account an extra role |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables, watch a credential-named variable get moved into Secret Manager automatically, and label/annotate the service |
| Lab 7 — Backup & Maintenance | See what the scheduled backup copies when there is no database, and how to copy AdGuard Home's configuration out of its bucket |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | See why custom SQL scripts are refused on AdGuard Home, and what the NFS naming fields do |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front the admin console with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | Read the two GCS Fuse mounts back, add a bucket without losing them, and prove the configuration survives a new revision |
| Lab 12 — Database Backend | Understand AdGuard Home's "no database" configuration, which database fields do nothing here, and the plan-time guards |
| Lab 13 — Cron Jobs, Additional Services & Sidecars | Add chained initialization jobs, a scheduled job that reads the configuration bucket, and a sibling Cloud Run service |
| Lab 14 — Observability & Health | Read AdGuard Home's probes, see which probe fields are live, and add an uptime check and a custom alert |
| Lab 15 — Access & Networking | Pin the VPC network by name instead of relying on discovery |
| Lab 16 — Redis Cache | See what the module injects when Redis is enabled — on an app that does not use it |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
