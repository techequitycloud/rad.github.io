---
title: "Vaultwarden on Cloud Run \u2014 Lab Guide"
description: "Hands-on lab: deploy Vaultwarden on Cloud Run in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Vaultwarden on Cloud Run — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Vaultwarden_CloudRun)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 40–50 minutes, most of it waiting for the first
deploy; each feature lab 10–45 minutes; every lab end to end about 7–8 hours.

Vaultwarden is a lightweight, Rust implementation of the Bitwarden server API: the official
Bitwarden web vault, browser extensions, desktop and mobile apps all talk to it. The
**Vaultwarden on Cloud Run** module deploys it as a Cloud Run v2 service (gen2) listening on
port 80, backed by Cloud SQL for PostgreSQL 15. It is a thin wrapper: the Vaultwarden-specific
pieces come from the shared Vaultwarden application configuration — a custom image built from
`vaultwarden/server` (pinned to `1.38.0`) whose entrypoint assembles Vaultwarden's
`DATABASE_URL` from the platform's `DB_*` variables (the Cloud SQL socket form) and sets
`DOMAIN` to the site's own address, or adds a scheme to yours if it lacks one, then hands over to the image's own `/start.sh`; and a `db-init` job
that creates the database role and database. The wrapper itself sets `ROCKET_PORT`,
`SIGNUPS_ALLOWED` (off by default), `WEB_VAULT_ENABLED` and `DATA_FOLDER=/data`, and `DOMAIN`
only when you give it one (otherwise the entrypoint fills it in). Everything else — networking, secrets, jobs, backups, security and
monitoring — comes from the App_CloudRun foundation.

**Where Vaultwarden keeps its state.** The vault itself (users, ciphers, organisations) is in
PostgreSQL. `/data` holds the RSA key that signs every login session (`rsa_key.pem`), file
attachments, Sends, the icon cache and any settings saved from the admin page. On Cloud Run
nothing backs `/data` except the shared NFS share, which the module mounts there by default
(`enable_nfs = true`, `nfs_mount_path = "/data"`). The module also creates two buckets,
`gcs-$SERVICE-data` and `gcs-$SERVICE-vaultwarden-attachments`; **neither is mounted**, and
Vaultwarden does not write to either (see Lab 11).

This lab is about operating the **Cloud Run module and the Google Cloud platform**, not
Vaultwarden's password-management features. It is many labs in one: everyone deploys and
verifies a baseline, then you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  how the first account gets created when sign-up is closed. Everyone does this.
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
| Task 1 | 1 | Deploy Vaultwarden with defaults, create the first account while sign-up stays closed, and find every resource it created | 35–45 min | Baseline | None (the admin-token path creates one secret, shown) |
| [Lab 2](#lab-2--deployment-environment--isolation-group-2) | 2 | Add alert recipients and cost labels, and run Vaultwarden as its own service account instead of the tenant-shared one | 20–25 min | No | Fence only: an organisation-level IAM role |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Pin `application_version`, give Vaultwarden its public `domain`, and control sign-up and the web vault | 15–20 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size CPU/memory, keep the session key shared across instances, and split traffic between revisions | 30–40 min | Small (extra instances under load, only if you raise the maximum) | None |
| [Lab 5](#lab-5--ingress-vpc--iap-group-5) | 5 | Control who can reach the `run.app` URL and put Google sign-in in front of the vault and its admin page | 15–30 min | No | IAP only: an OAuth consent screen |
| [Lab 6](#lab-6--environment-variables--secrets-group-6) | 6 | Inject plain and Secret Manager environment variables (including Vaultwarden's `ADMIN_TOKEN`), watch a credential-named variable get moved into Secret Manager, and label/annotate the service | 20–30 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | Reschedule the database backup, take one on demand, and see which file a restore actually reads | 20–30 min | Low | None |
| [Lab 8](#lab-8--cicd--github-integration-group-8) | 8 | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline | 20 min (BinAuthz) / 40+ min (CI/CD) | No | **[External setup required]** for CI/CD: GitHub repo + token or App installation |
| [Lab 9](#lab-9--custom-initialisation--sql-group-9) | 9 | Stage ordered SQL scripts in a bucket and have the module run them against the app database | 20–30 min | No | Upload two `.sql` files (shown) |
| [Lab 10](#lab-10--cloud-armor-domains--artifact-registry-group-10) | 10 | Front Vaultwarden with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain | 30–45 min | Yes (load balancer, Cloud Armor) | Custom domain only: DNS you control |
| [Lab 11](#lab-11--cloud-storage--nfs-group-11) | 11 | See where Vaultwarden's session key and attachments live, add a bucket and a GCS Fuse mount, and prove the session key survives a new revision | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Find Vaultwarden's database and credentials, see which settings really name them, and run an automatic password rotation end to end | 30–40 min | Low | None |
| [Lab 13](#lab-13--jobs--scheduled-tasks-group-13) | 13 | Add your own chained initialization job and a scheduled job that checks Vaultwarden answers | 25 min | Small | None |
| [Lab 14](#lab-14--observability--health-group-14) | 14 | Read Vaultwarden's `/alive` probes, create an uptime check and a custom alert policy | 20 min | Small | None |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Prove that Redis is off for Vaultwarden, and see what turning it on would inject (Vaultwarden has no Redis client) | 10 min | No | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created | 20–30 min | Yes (log volume) | **[External setup required]** for VPC-SC: a GCP organisation |

## Objectives

By the end of this lab you will be able to:

- Deploy Vaultwarden from the RAD platform, create its first account without opening sign-up to
  the internet, and locate every resource it provisions.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed service, job, bucket, secret or policy back.
- Recognise the settings this module shows but does not use.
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

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Vaultwarden (Cloud Run)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform builds the Vaultwarden image in Cloud Build (a thin layer over
   `vaultwarden/server:1.38.0`), creates the database password secret, runs the `db-init` job (it
   creates the role and the database), and starts the service with the NFS share mounted at
   `/data`. Vaultwarden creates its tables on first start. First deploys take roughly
   **20–35 minutes** (Cloud SQL and the NFS server dominate; both are skipped when
   `Services_GCP` already provides them).

3. When it completes, discover the resources with name-agnostic filters, so the commands keep
   working whatever the deployment suffix:

   ```bash
   SERVICE=$(gcloud run services list --project="$PROJECT" --region="$REGION" \
     --filter="metadata.name~vaultwarden" --format="value(metadata.name)" --limit=1)
   SERVICE_URL=$(gcloud run services describe "$SERVICE" \
     --project="$PROJECT" --region="$REGION" --format="value(status.url)")
   DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
   echo "Service: $SERVICE"; echo "URL: $SERVICE_URL"; echo "DB secret: $DB_SECRET"
   ```

The baseline with defaults: 1 vCPU / 512 MiB, **one instance always warm**
(`min_instance_count = 1`) and never more than one (`max_instance_count = 1`), request-based CPU billing, HTTP startup and liveness
probes on `/alive`, the Cloud SQL socket mounted at `/cloudsql`, the NFS share mounted at `/data`,
sign-up closed (`SIGNUPS_ALLOWED=false`), the web vault on, **no admin token** (so the `/admin`
page is disabled), no `DOMAIN`, and two buckets (`gcs-$SERVICE-data`,
`gcs-$SERVICE-vaultwarden-attachments`) plus the foundation's backups bucket.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment. (e.g., 'us-central1') |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm Vaultwarden is up:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/alive"   # expect 200
   curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/"        # the web vault; expect 200
   ```

   `/alive` is the path both probes use. It proves the Rust server is listening; it does not
   prove the database is reachable — the first sign-in below does.

2. Read what the wrapper told Vaultwarden, and where `/data` lives:

   ```bash
   gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=json \
     | python3 -c "import json,sys; c=json.load(sys.stdin)['spec']['template']['spec']['containers'][0]; \
   print({x['name']: x.get('value', '<secret>') for x in c['env'] if x['name'] in ('ROCKET_PORT','SIGNUPS_ALLOWED','WEB_VAULT_ENABLED','DATA_FOLDER','DOMAIN','ADMIN_TOKEN','DB_HOST','DB_NAME','DB_USER')}); \
   print([m['mountPath'] for m in c.get('volumeMounts',[])])"
   ```

   Expect `ROCKET_PORT=80`, `SIGNUPS_ALLOWED=false`, `WEB_VAULT_ENABLED=true`,
   `DATA_FOLDER=/data`, no `DOMAIN` and no `ADMIN_TOKEN`, `DB_HOST` set to the
   `/cloudsql/<project>:<region>:<instance>` socket directory, and mounts at `/data` (NFS) and
   `/cloudsql`. `DATABASE_URL` is not on the list: the entrypoint builds it inside the container.

3. **Create the first account — sign-up is closed.** With `SIGNUPS_ALLOWED=false` and no admin
   token, nobody can create an account on a fresh deployment. The service is public (`ingress =
   all`, `allUsers` may invoke it), so choose how to open the door deliberately:

   - **Admin page and an invitation (keeps sign-up closed).** Create an admin token as a secret
     — `tr -d` matters, a trailing newline becomes part of the token — then reference it:

     ```bash
     openssl rand -base64 48 | tr -d '\n' | gcloud secrets create vaultwarden-admin-token \
       --project="$PROJECT" --replication-policy=user-managed --locations="$REGION" --data-file=-
     ```

     ```hcl
     secret_environment_variables = { ADMIN_TOKEN = "vaultwarden-admin-token" }   # Group 6
     ```

     After the **Update**, open `$SERVICE_URL/admin`, sign in with the token
     (`gcloud secrets versions access latest --secret=vaultwarden-admin-token --project="$PROJECT"`)
     and invite your own address under **Users**. Then create the account with that address
     from the web vault. Upstream Vaultwarden lets an invited address register while sign-up is
     closed, and accepts invitations without e-mail when no SMTP server is configured; neither was
     exercised on this module.
   - **Open sign-up briefly.** Set `signups_allowed = true` (Group 3), register, and set it back
     to `false` in the next **Update**. While it is `true`, **anyone who finds the URL can create
     an account** on your password manager. Keep that window short, or close the URL first with
     ingress or IAP (Lab 5).

   The 2026-09-10 record registered an account on this module but does not say which path it
   used.

4. **Sign in and prove the session survives a new revision.** Sign in to the web vault, create
   one item, then force a new revision and reload the page:

   ```bash
   gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
     --update-env-vars=LAB_RESTART="$(date +%s)"
   ```

   You stay signed in and the item is still there: the item is in PostgreSQL and the key that
   signed your session is on the NFS share, not in the revision. This is the check the
   2026-09-10 record used to find, and then confirm the fix for, the session-key defect (see
   *What was tested*). The next **Update** removes `LAB_RESTART` again; that is harmless.

**Is this deployment claimable by a stranger?** Not with the defaults: sign-up is closed and the
admin page is off. It becomes claimable while `signups_allowed = true`, and the admin page is
reachable by anyone on the internet once `ADMIN_TOKEN` is set — guard it with a long random
token, and with IAP or restricted ingress (Lab 5) if you keep it on.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Environment & Isolation (Group 2)

> **Objective:** route alerts to your team, label every resource for cost reporting, and run
> Vaultwarden as its own least-privilege service account inside a shared project.

**You will:** add support users and labels · switch the runtime identity to a dedicated service
account · read how the optional IAM-deny fence works and why it needs organisation-level access.
**Time:** 20–25 min · **Cost:** none · **Prerequisites / external setup:** the fence needs
`roles/iam.denyAdmin` and `roles/resourcemanager.tagAdmin`, and `iam.denyAdmin` can only be
granted at **organisation** (or folder) scope — a project Owner alone cannot enable it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users granted IAM access and monitoring alert recipients. |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources created by this module. (e.g., &#123; env = "prod", team = "security" }) |
| `dedicated_service_account_id` | `""` | **No** | Run this application as its OWN service account (this account ID, 6-30 characters: lowercase letters, digits and hyphens) instead of the tenant-shared cloudrun-sa-&lt;tenant>. The dedicated account gets only the network, Cloud SQL client and logging roles project-wide, plus access to this application's own secrets, buckets and jobs, so it cannot read other applications' secrets and they cannot read its. Use it for any application that runs instructions influenced by untrusted input, such as an AI agent. Empty keeps the shared account. Switching a running deployment can break an app that relied on the shared account's project-wide grants. |
| `fence_enabled` | `false` | **No** | Fences this application off inside a shared project: its secrets, buckets, service and jobs are tagged, and an IAM deny policy lets only its own service account and fence_administrators reach them, so the tenant-shared account loses its project-wide access to them. Requires dedicated_service_account_id. The deployer needs roles/resourcemanager.tagAdmin and roles/iam.denyAdmin. |
| `fence_administrators` | `[]` | **No** | Email addresses of people who may still reach this application's fenced resources when fence_enabled is on: whoever deploys it, and break-glass administrators. (e.g., ['admin@example.com']) |

#### Step 1 — Configure

```hcl
support_users                = ["<your-email>"]                     # alerts + project access
resource_labels              = { environment = "lab", team = "security" } # lowercase keys/values
dedicated_service_account_id = "vaultwarden-lab-sa"   # 6–30 chars: lowercase, digits, hyphens
fence_enabled                = false            # true only if you hold the org-level roles
fence_administrators         = ["<your-email>"] # used only when fence_enabled = true
```

#### Step 2 — Apply

Expect new IAM bindings and the dedicated account (created on first use), notification channels
and three alert policies, label changes on existing resources, and a **new revision** (the
service account is part of the revision template). About 5–8 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# The revision runs as the dedicated account
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="value(spec.template.spec.serviceAccountName)"
# expect: vaultwarden-lab-sa@<your-project-id>.iam.gserviceaccount.com

# Its project-level roles are the narrow set
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.members~vaultwarden-lab-sa@" --format="value(bindings.role)"
# expect roles such as cloudsql.client, compute.networkUser, logging.logWriter, vpcaccess.user

# Labels landed
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format="value(metadata.labels)"
gcloud storage buckets describe "gs://gcs-$SERVICE-vaultwarden-attachments" --format="value(labels)"

# Alert channels and policies for this service
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName)" | grep "$SERVICE"

# Vaultwarden still works under the new identity (DB secret, Cloud SQL and NFS all reachable)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/alive"   # expect 200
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
  it in a quiet period. Clearing it moves Vaultwarden back to the shared account.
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


---

### Lab 3 — Application Identity (Group 3)

> **Objective:** version Vaultwarden deliberately, give it the public URL it builds links from,
> and decide who may register and whether the web vault is served.

**You will:** pin `application_version` and watch a new build and revision roll out · set
`domain` and read `DOMAIN` back · switch `signups_allowed` and `web_vault_enabled` and see their
environment variables change.
**Time:** 15–20 min · **Cost:** none · **Prerequisites / external setup:** a custom `domain`
needs a host that already reaches this service (Lab 10).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"vaultwarden"` | **No** | Internal identifier for the application. Must be lowercase with no spaces. (e.g., 'vaultwarden') |
| `display_name` | `"Vaultwarden Password Manager"` | Yes | Human-readable name shown in the platform UI. (e.g., 'Vaultwarden Password Manager') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Self-hosted Bitwarden-compatible password manager') |
| `application_version` | `"1.38.0"` | Yes | Version tag for the Vaultwarden container image. (e.g., '1.38.0', 'latest') |
| `domain` | `""` | Yes | Public URL of the Vaultwarden instance, used for attachments, passkeys, invitations and links in mails. Leave empty to use the site's own address; otherwise a full URL including the scheme. (e.g., 'https://vault.example.com') |
| `signups_allowed` | `false` | Yes | Allow new users to register accounts. Set to false after initial setup to prevent unauthorised registrations. Can be re-enabled when inviting new users. |
| `web_vault_enabled` | `true` | Yes | Serve the Vaultwarden web vault UI. Disable if all users access via Bitwarden desktop or mobile clients only. |

**What each setting really does in this module.**

- `application_version` is the `vaultwarden/server` tag the image is built from (the Dockerfile's
  `APP_VERSION` build argument; default `1.38.0`).
- `display_name` is shown in the platform UI and monitoring names, and `description` becomes the
  Cloud Run service's description. Both are live; neither changes Vaultwarden's behaviour.
- `domain` becomes `DOMAIN`; when it is empty, the entrypoint uses the site's own address. Vaultwarden uses it for links it generates
  (attachments, invitations, e-mails). Give the full URL with scheme; if you give a bare host,
  the entrypoint prefixes `https://`.
- `signups_allowed` becomes `SIGNUPS_ALLOWED`; `web_vault_enabled` becomes `WEB_VAULT_ENABLED`.
  Both are read at start, so each change rolls a new revision. The `signups_allowed` description
  says to set it to false "after initial setup"; the default is already `false` (Task 2, step 3).

#### Step 1 — Configure

```hcl
application_version = "<a newer vaultwarden/server tag>"   # was "1.38.0"
domain              = "<your $SERVICE_URL value>"          # e.g. https://vaultwarden...run.app
web_vault_enabled   = true                                  # false = API-only (apps and extensions)
signups_allowed     = false                                 # keep closed (Task 2, step 3)
```

#### Step 2 — Apply

**Update** with advanced mode. The version change runs Cloud Build (a few minutes for this thin
image) and creates a new revision; the other fields change environment variables only, so they
roll a revision without a build. Nothing is destroyed.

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

# What Vaultwarden was told
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A1 -E "DOMAIN|SIGNUPS_ALLOWED|WEB_VAULT_ENABLED"
```

Expect a new image reference, a new revision at 100%, `DOMAIN` equal to your URL, and
`/alive` still `200`. Your account and items are still there and you stay signed in: they live
in Cloud SQL and on the NFS share, not in the revision.

#### Explore further

- Set `web_vault_enabled = false`: `$SERVICE_URL/` stops serving the web vault while the
  Bitwarden apps and browser extensions keep working against the same URL.
- Re-apply with the *same* version: no new build or revision is created — a rebuild needs a
  version change.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy**, even though the
  form does not warn. Both are embedded in every resource name; a change creates a new service,
  database and NFS directory and orphans the old ones — the vault included.
- Set `domain` only to a URL that reaches this service. Once Cloud Armor closes the `run.app` URL
  (Lab 10), set it to the load-balancer hostname.
- Vaultwarden migrates its schema forward on start; take a backup (Lab 7) before moving
  `application_version`, and do not move it backwards.

#### Revert

```hcl
application_version = "1.38.0"
domain              = ""
signups_allowed     = false
web_vault_enabled   = true
```

Moving back to `1.38.0` triggers another build.

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size Vaultwarden correctly, understand why it runs one instance by default and
> what changes when you allow more,
> and roll out with traffic splitting.

**You will:** raise CPU/memory · allow more instances and confirm they share one session key ·
tag and split traffic between revisions · see which runtime fields are live.
**Time:** 30–40 min · **Cost:** small — the default already keeps one instance warm; more
instances bill only while they run · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Cloud Run service is deployed. Set to false to provision infrastructure only. |
| `container_image_source` | `"custom"` | Yes | Determines how the container image is sourced. Use 'custom' to build from source, or '' for the prebuilt image. |
| `container_image` | `""` | Yes | Full URI of the container image. Leave blank to use the default Vaultwarden image. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit per container instance. Must be at least 1000m on Cloud Run gen2 with always-allocated CPU. (e.g., '1000m', '2000m') |
| `memory_limit` | `"512Mi"` | Yes | Memory limit per container instance. Vaultwarden typically uses under 100Mi at rest. (e.g., '256Mi', '512Mi') |
| `cpu_always_allocated` | `false` | Yes | When true, CPU is allocated at all times (cpu_idle=false, instance-based billing). Defaulted to false: Vaultwarden serves on request; set true only if you enable its WebSocket push-notification server (clients otherwise poll). |
| `container_resources` | `null` | Yes | Structured CPU and memory resource limits for the container. When set, takes precedence over cpu_limit and memory_limit. Useful for specifying resource requests alongside limits for more precise scheduling. Leave null to use cpu_limit and memory_limit directly. |
| `container_port` | `80` | Yes | TCP port Vaultwarden listens on. Must match ROCKET_PORT. Defaults to 80. |
| `execution_environment` | `"gen2"` | Yes | Cloud Run execution environment. Use 'gen2' for NFS and improved networking. |
| `timeout_seconds` | `300` | Yes | Maximum request duration in seconds. Valid range: 0–3600. (e.g., 300) |
| `enable_cloudsql_volume` | `true` | Yes | Injects the Cloud SQL Auth Proxy sidecar to enable Unix socket connections to Cloud SQL. Required when database_type is not 'NONE'. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Cloud Run service. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Cloud Run service. |
| `min_instance_count` | `1` | Yes | Minimum number of Cloud Run instances. Set to 1 to avoid cold starts for a password manager. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Maximum number of Cloud Run instances. Default 1: every container runs Vaultwarden's job scheduler, so with more than one timed jobs such as reminder mails run once per container. Raise it only if you accept that. (e.g., 1) |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version for the Cloud Run service. (e.g., 'http1' or 'h2c') |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container for the Cloud SQL Auth Proxy Unix socket. (e.g., '/cloudsql') |
| `enable_image_mirroring` | `true` | Yes | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `traffic_split` | `[]` | Yes | Defines traffic allocation across Cloud Run revisions. Leave empty to send all traffic to the latest revision. |

**Defaults worth knowing.** `min_instance_count = 1` keeps one instance warm so the vault
answers without a cold start, and `cpu_always_allocated = false` means you pay for CPU only
during requests. `max_instance_count = 1` is the default because every container runs
Vaultwarden's job scheduler: with more than one, timed jobs such as reminder mails run once per
container. You can raise it if you accept that. Sign-in keeps working across instances because
`/data` is shared over NFS: every instance reads the same `rsa_key.pem`, so a session signed by
one instance is accepted by the others (Lab 11). `container_port` must stay `80`: the wrapper sets `ROCKET_PORT` from it, so
the two always agree.

#### Step 1 — Configure

```hcl
cpu_limit           = "2000m"   # 2 vCPU
memory_limit        = "1Gi"     # Vaultwarden itself needs far less; headroom for attachments
min_instance_count  = 1         # the module default: no cold starts
max_instance_count  = 3         # opt-in for this lab; the default is 1 (see "Watch out for")
timeout_seconds     = 600       # long attachment uploads
service_labels      = { tier = "security" }
service_annotations = { "lab/owner" = "<your-email>" }
```

#### Step 2 — Apply

Expect an in-place update of the service and **one new revision**. About 3–5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "cpu:|memory:|minScale|maxScale|cpu-throttling|timeoutSeconds|tier:|lab/owner"
```

Expected: `cpu: 2000m` (or `'2'`), `memory: 1Gi`, `minScale: '1'`, `maxScale: '3'`,
`timeoutSeconds: 600`, plus your label and annotation. Confirm the warm instance answers quickly:

```bash
time curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/alive"
```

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
  REVISION entry without `revision`, fail the plan. Both revisions read the same `/data`, so a
  user bounced between them stays signed in.
- `cpu_always_allocated = true` is only worth it if you enable Vaultwarden's WebSocket
  notifications and want them pushed between requests (its description says so); the default
  request-based billing serves the vault and the API.
- Try `min_instance_count = 3` with `max_instance_count = 2` to see the plan-time validation.

#### Watch out for

- **More than one instance repeats timed jobs.** Every container runs Vaultwarden's job
  scheduler, so with `max_instance_count` above 1 timed jobs such as reminder mails run once per
  container. The default is 1; this lab raises it on purpose and the revert puts it back.
- **Do not combine `max_instance_count > 1` with `enable_nfs = false`.** Each instance would mint
  its own session key and reject tokens issued by its siblings — the defect the 2026-09-10 test
  measured (Lab 11).
- `min_instance_count = 1` is what makes the uptime check in Lab 14 possible; `0` removes it and
  brings back cold starts.
- `execution_environment = "gen1"` is refused at plan time while NFS is on.

#### Revert

```hcl
cpu_limit           = "1000m"
memory_limit        = "512Mi"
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

> **Objective:** control which networks can reach Vaultwarden's `run.app` URL and require a
> Google sign-in before anyone reaches the vault or its admin page.

**You will:** restrict ingress and observe the distinct 404 · choose an egress mode · read (or
apply) IAP and see the plan-time guardrails.
**Time:** 15 min (ingress/egress); +15 min for IAP · **Cost:** none · **Prerequisites / external
setup:** IAP needs an **OAuth consent screen (OAuth brand)** in the project, created in the
Cloud Console (APIs & Services → OAuth consent screen) — gcloud can no longer create one on new
projects. A brand cannot be deleted once created.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `ingress_settings` | `"all"` | Yes | Controls which traffic sources can reach the Cloud Run service. Use 'all' for public internet, 'internal' for VPC-only. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | Controls outbound traffic routing through VPC. Use 'ALL_TRAFFIC' or 'PRIVATE_RANGES_ONLY'. |
| `enable_iap` | `false` | **No** | Enables Identity-Aware Proxy to require Google identity authentication. Useful for restricting admin panel access. |
| `iap_authorized_users` | `[]` | Yes | Users granted access via IAP. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access via IAP. (e.g., ['group:security@example.com']) |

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
curl -s "$SERVICE_URL/alive" | grep -o "<title>[^<]*</title>"
# expect: <title>404 Page not found</title>  (the internal-ingress rejection)
```

Then set `ingress_settings = "all"` again and confirm `/alive` returns 200.

#### Explore further

- **IAP** (needs the consent screen):

  ```hcl
  enable_iap            = true
  iap_authorized_users  = ["user:<your-email>"]
  iap_authorized_groups = []
  ```

  Verify: an unauthenticated `curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/alive"`
  now returns **403**, while a browser signed in as an authorised user reaches the web vault.
  `gcloud run services get-iam-policy "$SERVICE" --project="$PROJECT" --region="$REGION"` shows
  the IAP service agent as invoker and no `allUsers`.
- **Guardrails, without a brand:** set `enable_iap = true` with no users, or in a project with no
  consent screen. The plan fails before anything changes. This is deliberate: enabling IAP
  removes public access in the same apply, so a later failure would leave Vaultwarden reachable
  by nobody.
- `vpc_egress_setting = "ALL_TRAFFIC"` sends Vaultwarden's outbound calls (SMTP, website-icon downloads)
  through Cloud NAT. Check the service still serves 200.

#### Watch out for

- The three 404s look alike but mean different things: `404 Page not found` = internal ingress;
  Google's `Error 404 (Not Found)!!1` page = missing invoker permission; Vaultwarden's own 404 =
  wrong path.
- IAP and Cloud CDN are mutually exclusive — do not combine IAP with Lab 10's `enable_cdn`.
- IAP adds a sign-in in front of Vaultwarden; the vault still requires its master password
  behind it. **The Bitwarden desktop and mobile apps and browser extensions cannot complete an
  IAP sign-in**, so IAP suits a web-vault-only or admin-only deployment, not one your users sync
  from their devices. Restricting ingress has the same effect on devices outside your network.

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


---

### Lab 6 — Environment Variables & Secrets (Group 6)

> **Objective:** deliver configuration and credentials to the container the right way, and see the module protect a credential you put in the wrong place.

**You will:** add plain environment variables · reference an existing Secret Manager secret · watch a credential-named plain variable get converted into a secret · add a custom service annotation and service labels.
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** create one secret (Step 1).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | see `variables.tf` | Yes | Plain-text environment variables injected at runtime. Use for non-sensitive Vaultwarden configuration. (e.g., &#123; LOG_LEVEL = "warn", SHOW_PASSWORD_HINT = "false" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of env var name to Secret Manager secret name. (e.g., &#123; ADMIN_TOKEN = "vaultwarden-admin-token" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any non-empty `environment_variables` entry whose name looks like a credential (`…PASSWORD`, `…SECRET`, `…TOKEN`, `…API_KEY`, …) into Secret Manager and injects it as a secret under the same name. Hidden in RAD-managed projects. |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after secret creation before proceeding. Valid range: 0–300. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets. (e.g., '2592000s' for 30 days) |

**Vaultwarden's own secret.** The example in `secret_environment_variables` above is the one
Vaultwarden actually uses: `ADMIN_TOKEN` turns on the `/admin` page (Task 2, step 3). The module
creates no Vaultwarden secrets of its own — the only generated secret is the database password.
Put `ADMIN_TOKEN` in `environment_variables` instead and `protect_sensitive_environment_variables`
moves it into Secret Manager, because its name ends in `TOKEN`. The other example values
(`LOG_LEVEL`, `SHOW_PASSWORD_HINT`) are real Vaultwarden settings.

#### Step 1 — Configure

Create the secret the service will reference (a user-managed replica in your region, which satisfies location-restricting org policies):

```bash
printf 'lab-demo-value' | gcloud secrets create lab-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Then set:

```hcl
environment_variables = {
  LOG_LEVEL    = "info"                 # plain configuration (a real Vaultwarden setting)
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

#### Revert

Set `environment_variables = {}`, `secret_environment_variables = {}`, `service_annotations = {}`, `service_labels = {}`, `secret_propagation_delay = 30`, and apply. Then delete the secret you created yourself: `gcloud secrets delete lab-api-key --project="$PROJECT"`. The module-created `LAB_PASSWORD` secret is removed by the apply.

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** schedule database backups, take one on demand, and understand what this module
> lets you restore.

**You will:** change the backup schedule and retention · run an on-demand backup and find the
file · see which file a restore actually reads.
**Time:** 20–30 min · **Cost:** low (bucket storage) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated database backup. (e.g., '0 2 * * *' for daily at 02:00 UTC) |
| `backup_retention_days` | `30` | Yes | Number of days to retain backup files. (e.g., 30) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database restore during deployment. Configure backup_source, backup_file, and backup_format before enabling. |
| `backup_source` | `"gcs"` | **No** | Source for backup import. Use 'gcs' for Cloud Storage or 'gdrive' for Google Drive. |
| `backup_format` | `"sql"` | Yes | Format of the backup file. (e.g., 'sql', 'gz', 'tar') |
| `backup_file` | `"backup.sql"` | **No** | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

**What a backup covers.** The export job dumps the PostgreSQL database — users, vault items and
organisations. It does **not** copy `/data` on the NFS share, so attachments, Sends and the
session key (`rsa_key.pem`) are outside it. Losing only the key signs everyone out; losing the
share loses attachments. **Restoring:** `enable_backup_import = true` restores
`gs://gcs-$SERVICE-backups/<backup_file>` (default `backup.sql`); this module ships no sample
dump, so the file must be one you uploaded.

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

- Vault items are encrypted on the client with each user's master key, so a restored dump is
  readable by the same users with the same master passwords — but restoring into a different
  deployment signs everyone out, because that deployment has its own `rsa_key.pem`.
- Turning `enable_backup_import` on without uploading the file first gives an import job with
  nothing to read, and fails the apply.
- Back up `/data` yourself if attachments matter: a cron job that mounts the share (Lab 13) can
  copy `/data/attachments` to a bucket.

#### Revert

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 30
```

---

### Lab 8 — CI/CD & GitHub Integration (Group 8)

> **Objective:** switch Binary Authorization on for the service, see what it does and does not do, and understand (or run) the GitHub-driven build and Cloud Deploy promotion pipeline.

**You will:** enable Binary Authorization and read the setting back from the service and its siblings · see a plan-time guard on the Cloud Deploy toggles · *(external)* connect a GitHub repository and build on push · *(external)* promote a release through dev → staging → prod.
**Time:** 20 min (Binary Authorization) / 40+ min (CI/CD) · **Cost:** none (Cloud Deploy stages add services) · **Prerequisites / external setup:** **[External setup required]** for CI/CD only — a GitHub repository you control and either a Personal Access Token (scopes `repo`, `admin:repo_hook`) or a Cloud Build GitHub App installation ID. Binary Authorization needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger for automated deployments on GitHub push. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository for CI/CD. (e.g., 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Yes | GitHub Personal Access Token for Cloud Build GitHub connection. Required on first apply when enable_cicd_trigger is true. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. Alternative to PAT for org repositories. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced Cloud Build trigger configuration. |
| `enable_cloud_deploy` | `false` | **No** | Switches CI/CD to a managed Google Cloud Deploy pipeline with promotion stages. Requires enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered promotion stages for the Cloud Deploy pipeline. Removing a stage from the list deletes the database and the buckets of that stage. |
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
**Time:** 20–30 min · **Cost:** none · **Prerequisites / external setup:** a bucket holding your `.sql` files — this lab uses the module's own `gcs-$SERVICE-data` bucket, which Vaultwarden does not use.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket after provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket name containing SQL scripts to execute. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket for SQL scripts. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as the root database user. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS instance to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM when no existing NFS server is found. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**The two NFS settings in this group** choose the NFS server whose share is mounted at `/data`:
`nfs_instance_name` names an existing server (empty = discover the one `Services_GCP` created),
and `nfs_instance_base_name` is the base name of the server the module creates inline when none
is found. Change neither on a running deployment — a different server is a different, empty
`/data`, which signs every user out and loses attachments. The SQL steps below run against the
Vaultwarden database; keep your tables out of Vaultwarden's own schema, which it migrates itself.

#### Step 1 — Configure

Stage two scripts where the second depends on the first, so the wrong order would fail loudly:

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

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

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

#### Revert

Set `enable_custom_sql_scripts = false` and clear the bucket/path; apply. Delete the staged files: `gcloud storage rm "gs://gcs-$SERVICE-data/sqlscripts/**"`. The `lab_order` table stays in the database.

---


---

### Lab 10 — Cloud Armor, Domains & Artifact Registry (Group 10)

> **Objective:** put Vaultwarden behind a global HTTPS load balancer with a web application
> firewall, optional CDN and a hostname with a managed certificate.

**You will:** enable Cloud Armor (which builds the load balancer and switches ingress) · reach
Vaultwarden on an automatic `nip.io` hostname · prove XSS and SQL-injection probes are blocked ·
turn on CDN.
**Time:** 30–45 min (certificate provisioning dominates) · **Cost:** yes — a global forwarding
rule, a static IP and a Cloud Armor policy bill while they exist · **Prerequisites / external
setup:** none for `nip.io`; a custom domain needs DNS you control.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables Cloud Armor WAF fronted by a Global HTTPS Load Balancer. Recommended for Vaultwarden to prevent brute-force attacks. |
| `admin_ip_ranges` | `[]` | Yes | IP CIDR ranges permitted for administrative access. |
| `application_domains` | `[]` | Yes | Custom domain names for the Cloud Armor Load Balancer. Required for the DOMAIN variable to be correctly set. (e.g., ['vault.example.com']) |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the Global HTTPS Load Balancer. Note: do NOT cache authenticated API responses. Only safe for static vault assets. |
| `max_images_to_retain` | `7` | Yes | Maximum number of container images to keep in Artifact Registry. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | Automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which container images are eligible for deletion. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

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

# Vaultwarden through the load balancer (after the certificate is ACTIVE)
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/alive"                          # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/alive?q=%3Cscript%3Ealert(1)%3C/script%3E"  # 403
curl -s -o /dev/null -w "%{http_code}\n" "https://$LB_HOST/alive?id=1%27%20OR%20%271%27=%271"          # 403

# The run.app URL is now closed (ingress is LB-only)
curl -s -o /dev/null -w "%{http_code}\n" "$SERVICE_URL/alive"                            # 404
```

Expected: `securityPolicy` points at `$SERVICE-waf-policy`, `enableCDN` is `True`, the rules
include your admin range, SQLi/XSS/LFI/RCE preconfigured rules and a rate-based ban, and the two
probe URLs return **403**.

#### Explore further

- **Custom domain:** create an `A` record for `vault.<your-domain>` pointing at `LB_IP`, then set
  `application_domains = ["vault.<your-domain>"]` and `domain = "https://vault.<your-domain>"`
  (Lab 3). Watch the certificate with
  `gcloud certificate-manager certificates list --project="$PROJECT"` until it is `ACTIVE`.
- HTTP on port 80 redirects to HTTPS while preserving the host:
  `curl -sI "http://$LB_HOST/alive" | grep -i location`.
- Check CDN hits with `curl -sI "https://$LB_HOST/images/favicon-32x32.png" | grep -i -E "age|cache"` (a web-vault asset; the path may differ by web-vault release)
  on repeated requests.
- `enable_cdn = true` with Cloud Armor off fails the plan; try it to see the guard.

#### Watch out for

- **WAF rules take about 5–10 minutes to propagate** after the apply; probes may return 200
  until then. Wait before concluding the policy is not working.
- Once Cloud Armor is on, the `run.app` URL is closed: point every Bitwarden client at the
  load-balancer hostname, and set `domain` to it (Lab 3) so Vaultwarden's own links match.
- The preconfigured WAF rules inspect request bodies and query strings. Bitwarden clients send
  encrypted blobs, and whether any rule misfires on real client traffic **has not been tested on
  this module** — sync a device through the load balancer and watch for 403s before relying on
  it.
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


---

### Lab 11 — Cloud Storage & NFS (Group 11)

> **Objective:** see where Vaultwarden keeps the files it cannot put in the database, add a bucket
> and a GCS Fuse mount, and prove the session key survives a new revision.

**You will:** read the `/data` mount and what is on it · add a bucket and a GCS Fuse mount · do a
write-restart-read on the mount and a sign-in-restart check on `/data`.
**Time:** 25 min · **Cost:** small · **Prerequisites / external setup:** the two CMEK options
create a KMS key ring and keys; they were not exercised in the reference test.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether GCS buckets are provisioned. Set to false to skip bucket creation. |
| `storage_buckets` | see `variables.tf` | **No** | List of GCS buckets to provision. The default 'data' bucket stores Terraform state and backups. |
| `enable_nfs` | `true` | **No** | Mount the shared NFS volume at nfs_mount_path. Defaults to TRUE because DATA_FOLDER is /data and Vaultwarden keeps its RSA session-signing key (rsa_key.pem), its admin token and all file ATTACHMENTS there. On Cloud Run nothing else backs /data, so with this false the key is regenerated on every new revision and EVERY EXISTING SESSION IS INVALIDATED -- measured: a token returning 200 on /api/sync returned 401 after one revision change -- and with max_instance_count > 1 each instance mints its own key, so a token issued by one is rejected by another. The vault itself is in Cloud SQL and is unaffected; what breaks is session continuity and attachment durability. NFS is the right backing here (unlike Qdrant in an earlier test): the vault is Postgres, so /data holds no database file and NFS's weaker locking is irrelevant, while a SHARED /data also gives every instance the same signing key. |
| `nfs_mount_path` | `"/data"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Must be '/data' -- that is DATA_FOLDER, where Vaultwarden writes rsa_key.pem, its admin token and file attachments. Mounting the share anywhere else leaves those on the container's ephemeral filesystem. (e.g., '/data') |
| `gcs_volumes` | `[]` | **No** | GCS buckets mounted as container volumes via GCS Fuse. Useful for serving Vaultwarden attachments from GCS. |
| `manage_storage_kms_iam` | `false` | **No** | Creates and manages CMEK KMS keys for storage bucket encryption. |
| `enable_artifact_registry_cmek` | `false` | **No** | Enables CMEK encryption for Artifact Registry container images. |

**Where Vaultwarden keeps its files.** `DATA_FOLDER` is `/data`, and on Cloud Run only the NFS share
backs it (`enable_nfs = true`, `nfs_mount_path = "/data"`). It holds `rsa_key.pem` (signs every
session), `attachments/`, `sends/`, `icon_cache/` and `config.json` when you save settings from
the admin page. The two buckets the module creates — `gcs-$SERVICE-data` from `storage_buckets`
and `gcs-$SERVICE-vaultwarden-attachments` from the Vaultwarden configuration — are **not
mounted** and Vaultwarden has no bucket storage of its own, so attachments never reach either
bucket despite the name. Buckets and mounts you add here are for your own use, for example an
export location.

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [
  { name_suffix = "data", location = "" },                    # keep the default bucket
  { name_suffix = "media", storage_class = "STANDARD" },      # a new bucket for the mount
]
gcs_volumes = [
  # bucket_name empty = derived from the storage_buckets entry "media"
  { name = "media", bucket_name = "", mount_path = "/mnt/gcs-media", readonly = false },
]
```

#### Step 2 — Apply

Creates `gcs-$SERVICE-media` and rolls a new revision with the extra volume. About 3–5 minutes.
`gcs-$SERVICE-vaultwarden-attachments` comes from the Vaultwarden configuration, not from this
list, so it is not affected.

#### Step 3 — Verify

*Verified on `Odoo_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
# expect gcs-$SERVICE-data, gcs-$SERVICE-media, gcs-$SERVICE-vaultwarden-attachments, gcs-$SERVICE-backups
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" --format=export \
  | grep -E "bucketName|mountPath|server:|path:"
# expect gcs-$SERVICE-media at /mnt/gcs-media, the NFS volume at /data, and /cloudsql
```

**Write-restart-read on the mount.** Write an object into the bucket, force a new revision, and
confirm it is still there:

```bash
echo "lab file $(date -u)" | gcloud storage cp - "gs://gcs-$SERVICE-media/lab.txt"
gcloud run services update "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --update-env-vars=LAB_RESTART="$(date +%s)"
gcloud storage cat "gs://gcs-$SERVICE-media/lab.txt"     # the same text
```

**Sign-in-restart on `/data`.** The same revision change is the real test of `/data`: if you
were signed in to the web vault before it, you are still signed in after it, and an attachment
you uploaded still downloads. That is the evidence the 2026-09-10 record used (a token answering
`200` on `/api/sync` before and after a new revision). The next **Update** removes `LAB_RESTART`
again; that is harmless.

#### Explore further

- `manage_storage_kms_iam = true` encrypts the buckets with a customer-managed key; check with
  `gcloud storage buckets describe "gs://gcs-$SERVICE-data" --format="value(default_kms_key)"`.
- Do **not** try to move attachments onto a bucket by mounting one at `/data/attachments`: that
  path was never tested, and Cloud Storage FUSE gives none of the file semantics NFS gives.

#### Watch out for

- **Keep `enable_nfs = true` and `nfs_mount_path = "/data"`.** With the share off or mounted
  elsewhere, `/data` is the container's own disk: every new revision mints a new
  `rsa_key.pem` and signs every user out, attachments vanish on restart, and with more than one
  instance each instance rejects the others' sessions. The vault itself is in PostgreSQL and is
  not lost — but this was measured, and it is the module's most serious failure mode.
- Removing an entry from `storage_buckets` deletes that bucket and its contents
  (`force_destroy` defaults to true). Passing the list **replaces** the default, so restate
  `data` if you use it (Lab 9 does).

#### Revert

```hcl
storage_buckets = [{ name_suffix = "data", location = "" }]
gcs_volumes     = []
```

This deletes `gcs-$SERVICE-media` and the extra mount.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** find Vaultwarden's database identity, see which settings really name it, and
> rotate its password automatically without breaking Vaultwarden.

**You will:** read the database name, user and host from the revision · confirm which variables
are inert · enable automatic password rotation and run it end to end.
**Time:** 30–40 min · **Cost:** low (a rotation job and a small dispatcher service) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine. Vaultwarden supports MySQL and PostgreSQL. (e.g., 'MYSQL_8_0', 'POSTGRES_15') |
| `db_name` | `"vaultwarden"` | Yes | Name of the database for Vaultwarden. (e.g., 'vaultwarden') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"vaultwarden"` | Yes | Database user for Vaultwarden. (e.g., 'vaultwarden') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `database_password_length` | `32` | **No** | Length of the generated database password. Valid range: 16–64. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys automated database password rotation via Cloud Run and Eventarc. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after password rotation before restarting the Cloud Run service. (e.g., 90) |

**`db_name` and `db_user` do not name anything.** The foundation always creates the database and
user under names derived from the service name (`$SERVICE`, hyphens become underscores) and
injects those as `DB_NAME` and `DB_USER`; Vaultwarden's entrypoint builds `DATABASE_URL` from
them. Leave both at their defaults. The `DB_*` alias variables (`db_host_env_var_name` and the
rest) are platform-wiring variables in this module (Appendix), not on the form; Vaultwarden does
not need them.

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
for rollback). Vaultwarden's entrypoint puts the password into `DATABASE_URL` once, at start, so
force a fresh instance (apply an **Update** with a harmless change such as
`environment_variables = { ROTATION_CHECK = "1" }`), then sign in to the web vault and open an
item — that reads the database. Check the revision log for connection errors:

```bash
gcloud run services logs read "$SERVICE" --project="$PROJECT" --region="$REGION" --limit=100 | grep -i -E "database|connection|authentication"
```

Rotation also runs on its own schedule: `gcloud eventarc triggers list --project="$PROJECT" --location="$REGION" --filter="name~$SERVICE"`.

#### Explore further

- Set `db_name = "labdb"` and apply: no `labdb` database appears
  (`gcloud sql databases list --instance=<instance> --project="$PROJECT"`) and `DB_NAME` is
  unchanged.

#### Watch out for

- **`database_password_length` breaks login if changed on a running deployment.** It writes a
  new password to Secret Manager while the database still holds the old one. Recover by
  re-running the idempotent database job:
  `gcloud run jobs execute "$SERVICE-db-create" --project="$PROJECT" --region="$REGION" --wait`.
  Use `enable_auto_password_rotation` to change passwords.
- **Do not change `database_type` to MySQL.** The `db-init` job would switch to MySQL, but the
  entrypoint only ever builds a `postgresql://` URL, so Vaultwarden could not connect.
- Keep `enable_cloudsql_volume = true` (Lab 4): the entrypoint expects the socket directory in
  `DB_HOST`; the TCP branch it also has was not exercised.

#### Revert

Set `enable_auto_password_rotation = false` and apply. The rotation job, dispatcher, trigger and
rotator account are removed; the database keeps the most recent password, which matches the
latest secret version.

---

### Lab 13 — Jobs & Scheduled Tasks (Group 13)

> **Objective:** add your own one-time and recurring jobs around Vaultwarden without losing the
> module's essential `db-init` job.

**You will:** chain your own job after the built-in `db-init` job · add a scheduled job that
checks Vaultwarden answers · run the scheduled job on demand.
**Time:** 25 min · **Cost:** small · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Cloud Run jobs executed once during deployment for initialisation. |
| `cron_jobs` | `[]` | Yes | Recurring scheduled tasks deployed as Cloud Run jobs. |

The module's only default job is `db-init`; your own jobs run next to it. Vaultwarden runs its own
housekeeping (purging trashed items, expired Sends) on internal timers inside the service, so it
needs no cron job from you.

#### Step 1 — Configure

```hcl
initialization_jobs = [
  { # your job, chained after db-init
    name = "lab-marker", description = "Prove a chained init job runs"
    image = "alpine:3.19", depends_on_jobs = ["db-init"], execute_on_apply = true
    command = ["/bin/sh", "-c"], args = ["echo 'lab init job ran' && date -u"]
    cpu_limit = "1000m", memory_limit = "512Mi"   # Cloud Run Jobs floor: 1 vCPU / 512Mi
  },
]
cron_jobs = [{
  name = "vault-ping", schedule = "17 * * * *", image = "curlimages/curl:8.10.1"
  command = ["/bin/sh", "-c"]
  args = ["curl -fsS -o /dev/null <service-url>/alive && echo vault-ok"]   # paste $SERVICE_URL
  cpu_limit = "1000m", memory_limit = "512Mi"
}]
```

#### Step 2 — Apply

Creates `$SERVICE-lab-marker`, `$SERVICE-vault-ping` and its scheduler trigger, and runs the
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

gcloud scheduler jobs describe "$SERVICE-vault-ping-trigger" --location="$REGION" --project="$PROJECT" \
  --format="value(schedule,state)"
gcloud scheduler jobs run "$SERVICE-vault-ping-trigger" --location="$REGION" --project="$PROJECT"
# after a minute:
gcloud logging read "resource.labels.job_name=\"$SERVICE-vault-ping\"" --project="$PROJECT" \
  --limit=10 --format="value(textPayload)"                       # vault-ok
```

Expected: each init job succeeded in chain order (`lab-marker` completes after `db-init`), the
scheduler is `ENABLED` with your cron, and the manual run logs `vault-ok`.

#### Explore further

- Set `paused = true` on the cron entry and re-apply: the scheduler job becomes `PAUSED`.
- A cron job with `mount_nfs = true` sees the share at the foundation's job mount path; it is a
  way to copy `/data/attachments` to a bucket (Lab 7). Not tested on this module.

#### Watch out for

- Jobs you list in `initialization_jobs` run **alongside** the built-in `db-init`. A job with the same name **replaces** the built-in one, so it must do the same work.
- `script_path` is relative to the module directory, as shown.
- Init jobs bypass Vaultwarden's container entrypoint; they are plain containers with your command.
- Cloud Run Jobs need at least 1 vCPU / 512Mi; smaller values are rejected.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
```

The module's default `db-init` comes back; your jobs and the trigger are deleted.

---

### Lab 14 — Observability & Health (Group 14)

> **Objective:** understand Vaultwarden's probes, get an uptime check that pages you, and add your
> own metric alert.

**You will:** read the live probes · see which probe variables are live · create an uptime check
on `/alive` · add a request-volume alert.
**Time:** 20 min · **Cost:** small (uptime check; the default warm instance already satisfies it)
· **Prerequisites:** `min_instance_count >= 1` (the default) for the uptime check, and
`support_users` (Lab 2) if you want notifications.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration. Vaultwarden starts quickly; 30s initial delay is sufficient. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration. |
| `uptime_check_config` | see `variables.tf` | **No** | Google Cloud Monitoring uptime check configuration. |
| `alert_policies` | `[]` | Yes | Metric-threshold alert policies notifying `support_users`. Fields: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`). |

**Which probe settings are live.** `startup_probe` and `liveness_probe` reach the service — both
are HTTP probes on `/alive`, Vaultwarden's unauthenticated health path (startup: 30 s initial
delay, up to 6 failures 10 s apart; liveness: every 30 s). `startup_probe_config` and
`health_check_config` (Appendix) are not used. The uptime check is off by default; its default
path is already `/alive`.

#### Step 1 — Configure

```hcl
min_instance_count  = 1      # Group 4 default: a scale-to-zero service deliberately gets no uptime check
uptime_check_config = { enabled = true, path = "/alive", check_interval = "60s", timeout = "10s" }
alert_policies = [{
  name               = "vault-request-volume"
  metric_type        = "run.googleapis.com/request_count"
  comparison         = "COMPARISON_GT"
  threshold_value    = 10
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
  | grep -E "startupProbe|livenessProbe|httpGet|path:|periodSeconds|failureThreshold"
gcloud monitoring uptime list-configs --project="$PROJECT" \
  --format="table(displayName,httpCheck.path,monitoredResource.labels.host,period)" | grep "$SERVICE"
gcloud alpha monitoring policies list --project="$PROJECT" --format="value(displayName,enabled)" | grep "$SERVICE"
```

Expected: `startupProbe` and `livenessProbe` with `httpGet` on `/alive`; an uptime check
`$SERVICE-uptime-check` on `/alive` against the service host (or the load-balancer hostname if
Lab 10 is applied); a policy `$SERVICE-vault-request-volume`. In the Console,
**Monitoring → Uptime checks** shows the check passing from several regions within a few
minutes.

#### Explore further

- Set `min_instance_count = 0` and re-apply: the uptime check is removed. That is deliberate — a
  check against a scale-to-zero service either reports it down while it sleeps or keeps it warm
  and silently bills it as always-on.
- Edit `startup_probe_config` and watch nothing change on the revision — confirming which fields
  are live.

#### Watch out for

- Do not point an uptime check at `/healthz`: Cloud Run's front end answers that path itself.
- `/alive` answers while the database is unreachable; pair the uptime check with an alert on
  5xx responses if you want to catch a broken database connection.
- For `run.googleapis.com/request_latencies` (a distribution metric) set
  `per_series_aligner = "ALIGN_PERCENTILE_99"` (or another percentile) in the alert.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/alive" }
alert_policies      = []
```

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** confirm that Redis is off for Vaultwarden, and see what the module would inject
> if you turned it on.

**You will:** read the (absent) Redis variables · turn Redis on and read what is injected · set
`redis_auth` and observe what is added and what is removed.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none (the shared NFS VM co-hosts Redis).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | **No** | Enables Redis connectivity. Vaultwarden does not use Redis natively, but this can be enabled for future use or custom integrations. |
| `redis_host` | `""` | Yes | Hostname or IP of the Redis server. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | TCP port of the Redis server. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if not required. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**Vaultwarden has no Redis client.** `enable_redis` defaults to `false` and nothing in the
Vaultwarden configuration reads `REDIS_*`. Turning it on only adds environment variables that
Vaultwarden ignores — which makes this module a safe place to watch the foundation's injection
logic, and nothing more.

#### Step 1 — Configure

```hcl
enable_redis = true
redis_port   = "6380"                     # changes only what is injected; it does not reconfigure Redis
redis_auth   = "lab-redis-secret"         # injected as a SECRET; REDIS_URL is withdrawn
```

#### Step 2 — Apply

**Update**. Creates the Redis auth secret and a new revision (~2 min).

#### Step 3 — Verify

*Verified on `App_CloudRun`*, which calls the same Foundation code; this step was not re-run on this module.

Read the variables before and after:

```bash
gcloud run services describe "$SERVICE" --project="$PROJECT" --region="$REGION" \
  --format="yaml(spec.template.spec.containers[0].env)" | grep -A3 REDIS
```

| `redis_auth` | Injected |
|---|---|
| `""` (baseline) | `REDIS_HOST` = NFS VM IP, `REDIS_PORT` = 6379, `REDIS_URL` = `redis://<ip>:6379` |
| set | `REDIS_HOST`, `REDIS_PORT` = 6380, `REDIS_AUTH` as a secret reference — **no `REDIS_URL`** |

`REDIS_HOST` equals `NFS_SERVER_IP` when `redis_host` is empty — check both in the same output.

#### Explore further

- Set `enable_redis = true`, `redis_host = ""` and `enable_nfs = false` in a project with no discoverable NFS server: the plan fails, because there is no host to fall back to.

#### Watch out for

- An app that reads only `REDIS_URL` loses its Redis configuration the moment you set `redis_auth`; such an app must build the URL itself from `REDIS_HOST`, `REDIS_PORT` and `REDIS_AUTH`.
- `redis_port` and `redis_auth` describe the server; they do not change it. Setting them wrong yields an app that cannot connect while the deploy succeeds.
- Set `enable_redis = false` for apps that do not use Redis — Vaultwarden is one.

#### Revert

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

`REDIS_URL` returns and the auth secret is deleted.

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
| `enable_audit_logging` | `false` | **No** | Enables detailed Cloud Audit Logs for all GCP services in the project. |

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

8. **Mind regional quotas.** An always-on service holds Cloud Run CPU quota 24/7. Scale down with `min_instance_count = 0` through **Update**; never use `gcloud run services update --scaling=0`, which pins the service to zero instances permanently while still reporting `Ready`.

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
  If you supplied `initialization_jobs` without `db-init`, the database setup no longer runs.
- **App lost its Redis URL:** setting `redis_auth` withdraws `REDIS_URL` (Lab 21).
- **Uptime check failing on a healthy service:** it is probing `/healthz` through the front end; use a path the app serves (Lab 14). No uptime check at all: the service scales to zero.
- **Data missing after a restart:** prove where the app writes with a write-restart-read (Lab 11) — a mount on the wrong path looks healthy and stays empty.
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
| Lab 5 | The OAuth brand / consent screen | cannot be deleted; harmless |
| Lab 6 | Secret `lab-api-key` you created | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 8 | Binary Authorization attestor/KMS key the module created if absent | shared project resources; keep or delete deliberately |
| Lab 9 | Local `01-create.sql` / `02-insert.sql` files (the bucket copies go with the bucket) | delete locally |
| Lab 10 | DNS A record for a custom domain | remove at your DNS provider |
| Lab 22 | A VPC-SC access policy reused from the organisation | org-owned; not removed |

If the destroy fails with `resourceInUseByAnotherResource` on the network shortly after the service is deleted, GCP is still releasing the service's serverless IP reservations — wait 20–30 minutes and run **Delete** again.

---

### Vaultwarden-specific notes for Tasks 3–6

- **Upgrading Vaultwarden.** Pin `application_version` to a `vaultwarden/server` tag (Lab 3).
  The image is rebuilt from that tag and Vaultwarden migrates its schema on the first start of
  the new revision. Take a backup first (Lab 7): rolling the revision back does not undo a
  migration.
- **Everyone was signed out after a deploy.** `/data` is not on the shared NFS share. Check the
  revision's mounts (Task 2, step 2): `/data` must be an NFS volume. Restore `enable_nfs = true`
  and `nfs_mount_path = "/data"` (Lab 11).
- **Revision never becomes ready.** Read the revision log first. A database error usually means
  the `db-init` job did not run or the password diverged (re-run `$SERVICE-db-create`). An error
  that `DOMAIN` must contain the protocol means `domain` was given without `https://` and the
  entrypoint did not run — check that `container_image_source` is still `custom`.
- **Nobody can register.** That is the default (Task 2, step 3): use the admin page with an
  `ADMIN_TOKEN` secret, or open `signups_allowed` briefly.
- **Bitwarden apps cannot reach the server.** If Lab 5 (IAP or internal ingress) or Lab 10
  (Cloud Armor) is applied, devices must use a URL they can reach without a Google sign-in.
- **Tear-down.** Deleting the deployment drops the Vaultwarden database — every account and
  vault item — and the module's NFS directory with the attachments. Make sure users have
  exported their vaults, and take a database export first (Lab 7). Delete the
  `vaultwarden-admin-token` secret you created yourself:
  `gcloud secrets delete vaultwarden-admin-token --project="$PROJECT"`.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Metadata only. |
| `credit_cost` | `75` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for Binary Authorization. Not referenced — for documentation only. |
| `db_host_env_var_name` | `""` | Yes | Extra env var for the host — on Cloud Run this is the instance's **private IP**, not the socket path. |
| `db_user_env_var_name` | `""` | Yes | Extra env var for the user. |
| `db_name_env_var_name` | `""` | Yes | Extra env var for the database name. |
| `db_port_env_var_name` | `""` | Yes | Extra env var for the port. |
| `service_url_env_var_name` | `""` | Yes | Extra env var for the service URL (`CLOUDRUN_SERVICE_URL`). |
| `max_revisions_to_retain` | `7` | Yes | Maximum Cloud Run revisions to keep. Set to 0 to disable pruning. Not referenced. |
| `additional_containers` | `[]` | Yes | In-pod SIDECAR containers added to the SAME Cloud Run service as the main app (multi-container revision), sharing localhost and the pod lifecycle — distinct from additional_services (separate services). Use for sidecars the app must reach over a non-HTTP/loopback protocol that Cloud Run service-to-service cannot carry, e.g. a MongoDB the app connects to at 127.0.0.1:27017. The main (ingress) container starts after every sidecar whose startup_tcp_port is set. mount_nfs mounts the shared Filestore volume (requires enable_nfs=true) at nfs_mount_path, e.g. for a database data dir. Example: [&#123; name="mongo", image="mongo:7", args=["--dbpath","/data/db"], mount_nfs=true, nfs_mount_path="/data/db", startup_tcp_port=27017 }]. |
| `additional_services` | `[]` | Yes | Separate Cloud Run services named `$SERVICE-<name>`. Their URL is injected into the main container as `<NAME>_URL` (or `output_env_var_name`). Default ingress is internal-only. |
| `application_database_name` | `"crappdb"` | Yes | **Inert.** The database is always named after `$SERVICE` (hyphens → underscores). |
| `application_database_user` | `"crappuser"` | Yes | **Inert.** The user is always named after `$SERVICE`. |
| `application_description` | see `variables.tf` | Yes | Description recorded on the Cloud Run service. |
| `application_display_name` | `"App_CloudRun Application"` | Yes | Human-readable name for the platform UI and dashboards. |
| `container_build_config` | see `variables.tf` | Yes | Dockerfile path/content, context, `build_args`, target repo, `base_image` for the custom build. |
| `db_password_env_var_name` | `""` | Yes | Extra env var holding the password (same secret as `DB_PASSWORD`). |
| `enable_mysql_plugins` | `false` | Yes | Same as above for MySQL plugins. |
| `enable_postgres_extensions` | `false` | Yes | Validation only when deploying `App_CloudRun` directly — extensions are installed only when a wrapper module supplies them. |
| `health_check_config` | see `variables.tf` | Yes | Liveness probe; restarts the container after `failure_threshold` (3) failures every `period_seconds` (30). |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for an initialization or database setup job execution to finish before it aborts. Bounds the provisioners that run jobs via `gcloud run jobs execute --wait`, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own task timeout times (max_retries + 1), plus a margin. |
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
| Lab 2 — Deployment Environment & Isolation | Add alert recipients and cost labels, and run Vaultwarden as its own service account instead of the tenant-shared one |
| Lab 3 — Application Identity | Pin `application_version`, give Vaultwarden its public `domain`, and control sign-up and the web vault |
| Lab 4 — Runtime & Scaling | Size CPU/memory, keep the session key shared across instances, and split traffic between revisions |
| Lab 5 — Ingress, VPC & IAP | Control who can reach the `run.app` URL and put Google sign-in in front of the vault and its admin page |
| Lab 6 — Environment Variables & Secrets | Inject plain and Secret Manager environment variables (including Vaultwarden's `ADMIN_TOKEN`), watch a credential-named variable get moved into Secret Manager, and label/annotate the service |
| Lab 7 — Backup & Maintenance | Reschedule the database backup, take one on demand, and see which file a restore actually reads |
| Lab 8 — CI/CD & GitHub Integration | Turn on Binary Authorization and read the policy back; walk through (or run) the GitHub → Cloud Build → Cloud Deploy pipeline |
| Lab 9 — Custom Initialisation & SQL | Stage ordered SQL scripts in a bucket and have the module run them against the app database |
| Lab 10 — Cloud Armor, Domains & Artifact Registry | Front Vaultwarden with a global HTTPS load balancer, a WAF and CDN, on a nip.io or custom domain |
| Lab 11 — Cloud Storage & NFS | See where Vaultwarden's session key and attachments live, add a bucket and a GCS Fuse mount, and prove the session key survives a new revision |
| Lab 12 — Database Backend | Find Vaultwarden's database and credentials, see which settings really name them, and run an automatic password rotation end to end |
| Lab 13 — Jobs & Scheduled Tasks | Add your own chained initialization job and a scheduled job that checks Vaultwarden answers |
| Lab 14 — Observability & Health | Read Vaultwarden's `/alive` probes, create an uptime check and a custom alert policy |
| Lab 21 — Redis Cache | Prove that Redis is off for Vaultwarden, and see what turning it on would inject (Vaultwarden has no Redis client) |
| Lab 22 — VPC Service Controls & Audit Logging | Enable detailed audit logging, and attempt a VPC-SC perimeter, reading back whether it was really created |
