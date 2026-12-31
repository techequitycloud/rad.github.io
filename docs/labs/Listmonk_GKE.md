---
title: "Listmonk on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Listmonk on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Listmonk on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Listmonk_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the first
deploy and the `nip.io` certificate; each feature lab 15–40 minutes; every lab end to end about
9–10 hours.

Listmonk is a self-hosted newsletter and mailing-list manager written in Go: subscribers, lists,
templates and campaigns, an admin UI and a REST API, all backed by PostgreSQL. The **Listmonk on
GKE Autopilot** module runs it as a single-replica Kubernetes Deployment on the shared GKE
Autopilot cluster, listening on port 9000, with a Cloud SQL Auth Proxy sidecar to Cloud SQL for
PostgreSQL 15 and a Gateway API load balancer with a Google-managed `nip.io` certificate in front.
The Listmonk-specific pieces come from the shared Listmonk application configuration: a custom
image built from the `listmonk/listmonk` release named in `application_version` (default
`v6.2.0`) with the PostgreSQL client added, whose start-up script installs the schema
idempotently, upgrades it when a newer release needs that, writes the deployment's public URL into
Listmonk's `app.root_url` setting and re-seeds a programmatic API user (`rad-api`) on every start; the
`db-init` job that creates the database role and database; an `uploads` bucket; and two generated
secrets, the admin password and the API token. Everything else — networking, secrets, jobs,
backups, security and monitoring — comes from the App_GKE foundation. Listmonk keeps its state in
PostgreSQL, except for uploaded media, which it writes to `/listmonk/uploads`, where the `uploads`
bucket is mounted by default.

This lab is about operating the **GKE module and the Google Cloud platform**, not Listmonk's
campaign features. It is many labs in one: everyone deploys and verifies a baseline, then you
pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  the first sign-in. Everyone does this.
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
| Task 1 | 1 | Deploy Listmonk with defaults, reach it over HTTPS, sign in as the admin, and find every resource it created | 45–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rebuild Listmonk with a new `application_version`, and see which identity fields this module ignores | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Read the single-replica setting and why Listmonk must keep it, and see a CPU/memory change replace the pod | 25 min | Yes (larger pod) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Shape the Kubernetes Service, the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking traffic | 30 min | No | None |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convert the workload to a StatefulSet with a persistent disk and **prove** persistence with a write–restart–read | 35 min | Yes (a 10 GiB disk) | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why a single-replica Listmonk gets no PodDisruptionBudget, and what that means during node upgrades | 15 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Read Listmonk's TCP probes and the Gateway health check they drive, and add an uptime check on a public path and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Chain your own Jobs after Listmonk's `db-init`, add a scheduled CronJob, and a sibling service Listmonk's pod reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Turn on the shared NFS mount (which Listmonk itself does not use), prove files on it survive a restart, and see the rollout strategy change | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | See the `uploads` bucket mounted where Listmonk writes media, and prove an upload survives a pod replacement | 30 min | Small (bucket storage) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Turn Redis on and see exactly which variables reach the pod — which Listmonk itself never reads | 15 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | See which database settings really name Listmonk's database, add env-var aliases, and run a real password rotation | 40 min | Small (rotation job) | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Schedule the database export CronJob, run a backup on demand, and see which file a restore actually reads | 25 min | Small (backup bucket) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Run your own ordered SQL scripts from a GCS bucket against the Listmonk database | 20 min | Negligible | You stage one bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspect the Gateway API load balancer Listmonk already runs behind, move it to your own domain, and see Listmonk's links follow | 30 min | Yes (global LB + IP, already in the baseline) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of Listmonk with IAP, and see what that does to subscriber links | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Listmonk from the RAD platform, reach it over HTTPS, sign in as its administrator, and
  locate every resource it provisions.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed Kubernetes object, job, bucket, secret or policy back.
- Recognise the settings this module shows but does not use, and the ones that apply only when
  the workload is created.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Cloud SQL,
  Filestore, Artifact Registry, and shared service accounts this module depends
  on). You do not need to deploy this yourself first — the platform
  automatically detects whether it already exists in the target project and
  provisions it before this module if not (see Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** and **kubectl** installed, plus the `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`); `gcloud auth login` and
  `gcloud auth application-default login` completed.
- **Project Owner** (or equivalent) IAM on the project, so you can read the cluster, Cloud SQL,
  Secret Manager and Monitoring. `kubectl` needs at least **Kubernetes Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` and `python3` on your workstation.
- **To send real campaigns:** an SMTP server you control (configured inside Listmonk under
  **Settings → SMTP**). None of the labs needs one.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="listmonk"           # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION="$REGION"
gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # Deployment / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, NetworkPolicy)
export WL="deploy/$SERVICE"                # becomes sts/$SERVICE in Lab 7
# If the project has several database servers, this takes the first: compare it with
# the site's output database_instance_name.
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
export ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~$PREFIX AND name~listmonk-admin-password" --format="value(name)" --limit=1)
export API_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~$PREFIX AND name~listmonk-api-token" --format="value(name)" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

`NS`, `SERVICE`, `PREFIX` and the secret names are empty until the first deploy has finished;
re-run the block after Task 1. Task 1 adds `HOST` and `URL` (the public HTTPS address). Several
labs below were written for the foundation's generic form and refer to `LB_IP`; on this module the
equivalent is the Gateway address, so Task 1 also sets `LB_IP` to it.

## How to change settings in the feature labs

- **The Update flow.** Open the deployment from the **Deployments** page, click **Update**, tick **Enable advanced mode** so every group is shown, change only the settings the lab names, then submit. The platform re-plans and applies the module against the same deployment. The HCL snippets in each lab show the values to enter; each line maps to one form field with the same name.
- **Update-safe vs not.** Each lab's settings table has an **Update-safe** column taken from the module's own metadata. A field flagged update-safe can be changed on a running deployment. A field **without** the flag shows a warning before you change it, because the change may destroy or replace a resource (a bucket, the workload, an IP address). When the deployment is set to **Enforce Update Safe**, unflagged fields are read-only — that is the platform protecting a production deployment, not a bug. In a lab project, read the warning, understand what will be replaced, then proceed.
- **Some fields are hidden in RAD-managed projects.** A few settings (VPC-SC, service mesh, `protect_sensitive_environment_variables`) are removed from the form when the project is RAD-managed and are reverted server-side on update. They are still documented below; run those parts in a bring-your-own project.
- **Plan-time validation is part of the lesson.** If a combination is invalid, the update fails at **plan** with an error naming the variables, and nothing is changed. Several labs deliberately show you one.
- **One lab at a time.** Apply one lab, verify it, then **Revert** (or keep it if a later lab says it builds on it). Mixing labs makes it hard to tell which change caused what.
- **Verify by reading back the deployed resource.** Every Verify step reads the live object — `kubectl get … -o jsonpath`, `gcloud … describe`, an env var inside the pod, a `curl` of the endpoint, or a write–restart–read for storage. When this module was tested group by group, several settings applied green while changing nothing (they are called out in each lab's *Watch out for*). A green apply is not proof.

---

## Task 1 — Deploy the baseline [Automated]

The baseline is the module's defaults. Group 1 (`project_id`, `tenant_id`, `region`) is the only
group you must set, so it is covered here rather than in its own lab.

What the defaults give you: **one** Listmonk pod (1 vCPU / 512 MiB) with an autoscaler that never adds a pod —
`min_instance_count` and `max_instance_count` are both 1, so the HPA stays at 1, and there is no
PodDisruptionBudget; a Deployment with the `RollingUpdate` strategy (NFS is off); a Cloud SQL Auth
Proxy sidecar, so Listmonk reaches PostgreSQL on `127.0.0.1`; TCP startup and liveness probes on
port 9000; a Gateway with a reserved global IP, a Google-managed certificate and a
`<ip-with-dashes>.nip.io` HTTPS hostname (`enable_custom_domain = true`); a PostgreSQL database and
user named after the service; the admin-password, API-token and database-password secrets in
Secret Manager; a `gcs-<service>-uploads` bucket (mounted at `/listmonk/uploads` by default — Lab 14) and the
foundation's `gcs-<service>-backups`; and a nightly database-export CronJob. NFS and Redis are off.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Listmonk (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   Listmonk image with Cloud Build, creates the secrets, the namespace, the Kubernetes Secrets
   synced from Secret Manager and the buckets, and runs the one-shot jobs: the foundation's
   `db-create`, then Listmonk's `db-init`. Finally it creates the Deployment, whose start-up
   script runs `./listmonk --install --idempotent --yes` and `./listmonk --upgrade --yes`, sets `app.root_url`
   and upserts the `rad-api` user before Listmonk listens, and the Gateway. A first deploy takes roughly
   **25–40 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the shell-variable block from **Prerequisites** so
   `NS`, `SERVICE`, `PREFIX` and the secret names are populated, then list what is in the
   namespace and find the public address:

   ```bash
   kubectl get deploy,pods,svc,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the Listmonk Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`, so nothing can bypass IAP
   (Lab 20) or Cloud Armor (Lab 21). A fresh Gateway can return `404`/`502` or refuse TLS for
   5–15 minutes after it reports `PROGRAMMED`, and the `nip.io` certificate typically takes
   10–60 minutes to become `ACTIVE`; wait before diagnosing anything.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm Listmonk is up through the Gateway:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"       # expect 200
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/health"   # expect 403: /api/* needs auth
   ```

   `/health` is Listmonk's public health endpoint; everything under `/api/` needs a login or an
   API token (recorded in the test findings for this module). That is why the module probes
   over TCP rather than HTTP on `/api/health`, the path its probe variables name (Lab 10).

2. Check the URL and database settings Listmonk was given:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo GKE_SERVICE_URL=$GKE_SERVICE_URL; echo DB_HOST=$DB_HOST DB_NAME=$DB_NAME DB_USER=$DB_USER; echo API_USER=$LISTMONK_API_USER'
   ```

   Expect `GKE_SERVICE_URL` = `https://<ip-with-dashes>.nip.io` (the same as `$URL`),
   `DB_HOST=127.0.0.1` (the proxy sidecar), `DB_NAME`/`DB_USER` equal to the service name with
   underscores, and `API_USER=rad-api`. The start-up script maps `DB_*` onto Listmonk's own
   `LISTMONK_db__*` settings (with `ssl_mode = disable`, right for the loopback proxy) and writes
   `GKE_SERVICE_URL` into `app.root_url`, so links in emails and on the public subscription pages
   use the Gateway address.

3. Check Listmonk answers at the pod, the way kubelet would reach it. The image is Alpine-based,
   so it has BusyBox `wget` but no `curl`:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- wget -q -S -O /dev/null http://127.0.0.1:9000/health 2>&1 | head -1
   # a 200 status line
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep -E "schema install|app.root_url|API user|Starting listmonk"
   ```

   The log shows each start-up step in order: `Running listmonk schema install (idempotent)...`,
   `Setting app.root_url to …`, `API user 'rad-api' ensured (token re-asserted from secret)` and
   `Starting listmonk...`.

4. Sign in. Retrieve the admin password, open `$URL/admin`, and sign in as **`admin`**:

   ```bash
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   The Listmonk configuration passes `admin_username` as `LISTMONK_ADMIN_USER` and the secret as
   `LISTMONK_ADMIN_PASSWORD`, which the install uses to create the super-admin on a fresh
   database. If you see
   Listmonk's first-run setup page instead of a login, create the admin there straight away —
   until then anyone who finds the `nip.io` address can. Change the password in **Users** after
   the first sign-in; the secret is read only when the database is first installed.

5. Prove the programmatic API user works:

   ```bash
   TOKEN=$(gcloud secrets versions access latest --secret="$API_SECRET" --project="$PROJECT")
   curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: token rad-api:$TOKEN" "$URL/api/lists"   # expect 200
   ```

6. See what else the baseline created:

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~listmonk OR name~$SERVICE" --format="value(name)"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"
   ```

   **Do not rotate the API-token secret casually.** Anything that calls Listmonk with it must be
   given the new value at the same time, and the running pod keeps the old one until it restarts.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Identity (Group 2)

> **Objective:** Send monitoring alerts to named people and apply cost-attribution labels to every resource the module creates.

**You will:** add `support_users` and see the notification channels, default alerts and GKE dashboard appear · add `resource_labels` and confirm they land on an **already existing** namespace, Deployment and bucket.
**Time:** 15 min · **Cost:** none beyond alert/dashboard objects · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of recipients of monitoring alerts. |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources created by this module. |

#### Step 1 — Configure

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Step 2 — Apply

Click **Update**. Expect notification channels, two alert policies and a dashboard to be **created**, and labels to be **updated in place** on the namespace, Deployment, Service account objects and buckets. Nothing is replaced. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Labels reached the live Kubernetes objects (they existed before this update)
kubectl get ns "$NS" --show-labels | tr ',' '\n' | grep -E "env=|cost-team="
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.labels}{"\n"}'          # contains cost-team: platform

# ...and a GCS bucket
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(labels)"

# Monitoring objects created by support_users
gcloud beta monitoring channels list --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,type,labels.email_address)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,enabled)"                                      # cpu- and memory-utilization-alert
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "GKE Dashboard"
```

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `App_GKE Application - GKE Dashboard (…)`. Google sends a verification email to new notification addresses.

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/health" >/dev/null; done`) to see request and CPU panels move.

#### Watch out for

- Labels must be lowercase keys/values (GCP label rules). An invalid label fails the apply on the first GCP resource that rejects it.
- `support_users` is for alerting only. Access to the app is controlled by IAP (Lab 20), not by this list.

#### Revert

```hcl
support_users   = []
resource_labels = {}
```

Reverting deletes the channels, alerts and dashboard (unless another monitoring feature — an uptime check or `alert_policies` — keeps monitoring switched on).

---

### Lab 3 — Application Identity (Group 3)

> **Objective:** version Listmonk deliberately, and know which identity fields this module ignores.

**You will:** bump `application_version` and watch a new build and rollout · confirm what the
version selects · see which naming fields are inert.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"listmonk"` | **No** | Internal identifier for the application. Must be lowercase with no spaces. (e.g., 'listmonk') |
| `application_display_name` | `"Listmonk"` | Yes | Human-readable name for the application. (e.g., 'Listmonk') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. |
| `application_version` | `"v6.2.0"` | Yes | Version tag applied to the container image. (e.g., 'v6.2.0', 'v3.0.0') |
| `admin_username` | `"admin"` | Yes | Sign-in name of the first administrator, used only when a new site is set up. At least 3 characters. |

**What each setting really does in this module.**

- `application_version` **chooses the Listmonk release**. It is the tag of the
  `listmonk/listmonk` image the build starts from, and the tag of the image built. `latest` is the
  one exception: it means the release this module was tested with, which is `v6.2.0` today, not
  the newest one. A tag that does not exist makes the build fail, and the running site stays as it
  was. Moving to a newer release can upgrade the database, which cannot be undone without a
  backup.
- `application_display_name` and `application_description` are passed to the Listmonk
  configuration as the display name and description; the display name titles the dashboard
  (Lab 2).
- `admin_username` names the first super-admin and is used only when the database is first
  installed. Changing it later renames nothing; rename the account in Listmonk under **Users**.

This lab uses `latest`. It builds the same release as `v6.2.0` under another image tag, so you
see a new build and a new rollout, and nothing is upgraded.

#### Step 1 — Configure

```hcl
application_version      = "latest"             # was "v6.2.0" — same release, new image tag
application_display_name = "Listmonk (lab)"
```

#### Step 2 — Apply

**Update**. The version change runs Cloud Build (about 3–5 minutes), then the pod is replaced
(`RollingUpdate`: the new pod starts before the old one stops).

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'   # …/listmonk:latest
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
kubectl get pods -n "$NS" -l app="$APP"                                  # a new pod, all containers Ready
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"                  # 200
```

Your lists and subscribers survive: they live in Cloud SQL, not in the pod. The pods use
`imagePullPolicy: Always` for custom images, so a rebuilt image under a reused tag is still
pulled.

#### Explore further

- Set `admin_username = "lab-admin"` and apply: the existing administrator keeps the name `admin`.

#### Watch out for

- **A newer release can upgrade your database.** At every start the start-up script runs
  `--install --idempotent` and then `--upgrade`, which does nothing when the database is up to
  date. So a newer `application_version` can upgrade the database when the new pod starts.
  Moving from 5.1.0 to 6.2.0 was tested: a subscriber, a campaign and a changed setting were
  kept. An upgrade cannot be undone without a backup, so take an export (Lab 17) first, and read
  the pod log if the new pod never becomes Ready — with `RollingUpdate` the old pod keeps serving
  meanwhile.
- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded
  in every resource name; a change creates a new namespace, database and secrets — including a
  new API token — and orphans the old ones.

#### Revert

```hcl
application_version      = "v6.2.0"
application_display_name = "Listmonk"
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** understand why Listmonk runs as exactly one pod, size it, and learn which runtime settings are applied only when the workload is created.

**You will:** read the replica settings and confirm that the autoscaler stays at one pod · change the size of the pod and see it replaced · see the plan refuse a minimum above the maximum.
**Time:** 25 min · **Cost:** the larger pod is billed for its size until you revert · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Kubernetes workload is deployed. Set to false to provision infrastructure only. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Use 'prebuilt' or 'custom'. |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas. Sets the HPA minReplicas. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas. MUST remain 1: Listmonk caches API users PER-INSTANCE, so any API user created at runtime is usable only on the replica that created it and returns 403 'invalid API credentials' from the others — an intermittent, credential-shaped failure that reads as database non-persistence. Measured at replicas=2: a user created via POST /api/users on pod-A authenticated 200 against pod-A and 403 against pod-B, while ordinary data (a list created on pod-A) WAS visible from pod-B, confirming the shared database is coherent and only the user cache is not. The boot-seeded rad-api token is unaffected because every replica re-asserts it from Secret Manager at start. Scale vertically (cpu_limit / memory_limit) instead. |
| `container_image` | `"listmonk/listmonk:latest"` | Yes | Full URI of the container image. Used when container_image_source is 'prebuilt'. (e.g., 'listmonk/listmonk:latest') |
| `container_port` | `9000` | Yes | TCP port that Listmonk listens on inside the container. Defaults to 9000. |
| `container_resources` | see `variables.tf` | Yes | CPU and memory resource requests and limits for the container. |
| `container_build_config` | see `variables.tf` | Yes | Build configuration for Cloud Build when container_image_source is 'custom'. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image into Artifact Registry before deployment. |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar for secure Unix socket connections to Cloud SQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |

**Why one replica.** Listmonk caches API users per process. Measured on this module on 2026-09-10
with two replicas: an API user created through the admin UI or `POST /api/users` on one pod
authenticated **200** there and **403** on the other, while ordinary data such as lists was
visible from both, and the boot-seeded `rad-api` token worked on both because every pod re-asserts
it at start. That is why `max_instance_count` defaults to 1 and its description says it must stay
there. With `max_instance_count = 1` the HorizontalPodAutoscaler stays at 1 pod, and there is no
PodDisruptionBudget (Lab 9). Scale Listmonk vertically instead, through `container_resources`.

`container_port` must stay 9000 (the Listmonk configuration sets
`LISTMONK_app__address = "0.0.0.0:9000"`).

#### Step 1 — Configure

```hcl
min_instance_count = 1
max_instance_count = 1
container_resources = {
  cpu_limit    = "2000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "1Gi"
  cpu_request  = "500m"
  mem_request  = "512Mi"        # mem_request — a misspelt key is silently dropped
}
```

#### Step 2 — Apply

**Update**. The apply completes green. ~3 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.replicas}{"\n"}'       # 1

# The size of the running pod
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Expected: an HPA fixed at 1, and one replica. The resource columns show the sizes you set (Autopilot can round a size up to one it allows): the pods are replaced with the new size. *Read from the code (`App_GKE/container_sizes.tf`); the linked record is older.*

#### Explore further

- **Prove the plan guard:** set `min_instance_count = 2` with `max_instance_count = 1`. The update
  fails at plan because the minimum exceeds the maximum.

#### Watch out for

- **Do not raise `max_instance_count` above 1.** A second replica makes every API user you create
  yourself fail intermittently with 403 — a failure that looks like lost data.
- `service_annotations` and `service_labels` are **create-time only** on a
  running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.

#### Revert

```hcl
min_instance_count  = 1
max_instance_count  = 1
container_resources = { cpu_limit = "1000m", memory_limit = "512Mi" }
```

---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Deliver configuration and secrets to the pod safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** create a Secret Manager secret and inject it as an env var · add plain env vars · watch a value named like a token become a `secretKeyRef` · read the rotation schedule.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the GKE pod at runtime. |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables into the GKE pod. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created before proceeding. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets. Set to null to disable. (e.g., '2592000s') |

#### Step 1 — Configure

Create the secret first (a reference to a missing secret fails the deployment). Pin the replica to your region — RAD-managed projects refuse globally replicated secrets:

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Then in **Update**:

```hcl
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/health"   # sentinel replaced with the service URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Step 2 — Apply

**Update**. The secret is added to the SecretSync, the Kubernetes Secrets are updated and the pod is rolled. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/health / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/health
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Listmonk ignores the `LAB_*` variables; they only show the mechanism. Listmonk reads its own
configuration from `LISTMONK_*` variables with a **double underscore** between sections
(`LISTMONK_app__address`); those work as plain `environment_variables`, but not as
`secret_environment_variables`, because the Secret Manager sync rejects `__` in key names. That
is also why this module leaves `db_password_env_var_name` empty on GKE: the start-up script maps
`DB_PASSWORD` onto `LISTMONK_db__password` itself. Most Listmonk settings, such as SMTP, live in
its database and are changed in the admin UI.

A pod whose containers are all `Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting.

#### Explore further

- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). The Secret Manager → Kubernetes sync rotates about every **120 s**, so within ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` shows `v2`. The **running** process keeps the old value — env vars are read at start — until you restart it: `kubectl rollout restart "$WL" -n "$NS"`.
- Try a name with a double underscore (`LAB__KEY`) and observe the sync rejecting it.

#### Watch out for

- The referenced secret must exist before the update; otherwise the plan or the pod start fails.
- `secret_rotation_period` does not rotate anything — it only schedules notifications.
- Rotated values reach the Kubernetes Secret in ~2 minutes but reach the **pod** only on restart.

#### Revert

```hcl
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Then delete the lab secret: `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — GKE Backend Config (Group 6)

> **Objective:** Shape how the workload is exposed inside the cluster and how it rolls out, and isolate the namespace with a NetworkPolicy without cutting off real traffic.

**You will:** switch session affinity · set the grace period · enable network segmentation and prove the app still serves and still reaches its database.
**Time:** 30 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. Use 'LoadBalancer' for external access or 'ClusterIP' for internal. 'ClusterIP' alone does not make the site internal: also set enable_custom_domain to false, and leave enable_cdn and enable_cloud_armor off. |
| `workload_type` | `null` | **No** | Kubernetes workload controller. Use 'Deployment' for stateless or 'StatefulSet' for stateful. |
| `termination_grace_period_seconds` | `30` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating. Valid range: 0–3600. (e.g., 60) |
| `enable_network_segmentation` | `false` | **No** | Creates Kubernetes NetworkPolicy resources to restrict traffic between pods. |
| `namespace_name` | `""` | **No** | Kubernetes namespace for the application. Leave empty to auto-generate from application_name. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"ClientIP"` | Yes | Session affinity for the Kubernetes Service. Use 'ClientIP' or 'None'. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

```hcl
session_affinity                 = "None"   # no effect with one pod, but visible on the Service
termination_grace_period_seconds = 45       # time for an in-flight campaign batch to finish
enable_network_segmentation      = true
```

#### Step 2 — Apply

**Update**. The Service is updated in place, a NetworkPolicy is created, and the pod template change triggers a rollout. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->9000/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 RollingUpdate

# The policy did not cut anything off: external traffic through the Gateway still works
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"     # 200
```

Then call the API with the `rad-api` token (Task 2, step 5): `/api/lists` reads the database, so
a 200 proves the pod still reaches Cloud SQL through the proxy. Redis is off on this module unless
you turned it on in Lab 15. Outbound SMTP to a mail provider on port 587 or 25 is **not** in the
policy's allow list — see *Watch out for*.

The NetworkPolicy explicitly allows the load balancer and health-check ranges, client traffic on the container port (an L4 load balancer preserves the client IP), DNS, HTTPS to Google APIs, egress to the real Cloud SQL private IP and to the Redis host.

#### Explore further

- Set `deployment_strategy = "Recreate"` and do a version bump: the old pod stops before the new one starts, so there is a short gap but never two Listmonk processes at once. The default `RollingUpdate` is inferred because NFS is off.
- `service_type` has no visible effect while the Gateway is on: the Service is created as `ClusterIP` anyway (Lab 19). Reach it directly with `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`.
- `namespace_name = "lab-shared"` (on a fresh deployment) places the app in a namespace you name; `NS` and `SERVICE` then differ.

#### Watch out for

- Enable segmentation only after mapping the app's real traffic. The module covers DB, Redis, DNS, Google APIs and the LB; anything else is blocked — for Listmonk that includes **SMTP to your mail provider** on ports 25, 465 or 587, so campaigns would stop sending. Not tested on this module.

#### Revert

```hcl
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 30
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** Give each replica its own persistent block disk by switching the workload to a StatefulSet, and prove the data survives a pod replacement.

**You will:** convert the Deployment to a StatefulSet with a 10 GiB HDD PVC · add a headless Service · write a marker file, delete the pod, and read the marker back from the replacement.
**Time:** 35 min · **Cost:** one 10 GiB standard persistent disk per replica (kept until you delete it) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Enables PVC templates in the StatefulSet spec. Only applies when workload_type is 'StatefulSet'. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each StatefulSet PVC. (e.g., '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Path inside each pod where the per-pod PVC is mounted. (e.g., '/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | StorageClass for StatefulSet PVCs. Leave null to use cluster default. |
| `stateful_headless_service` | `null` | **No** | Creates a headless Kubernetes Service for stable DNS entries per StatefulSet pod. |
| `stateful_pod_management_policy` | `null` | Yes | Pod creation/deletion order for StatefulSet. Use 'OrderedReady' or 'Parallel'. |
| `stateful_update_strategy` | `null` | Yes | Update strategy for the StatefulSet. Use 'RollingUpdate' or 'OnDelete'. |
| `stateful_fs_group` | `0` | Yes | GID set as pod-level fsGroup in the StatefulSet security context. Set to 0 to leave unset. |

**On this module the PVC is a mechanism exercise.** Listmonk keeps its data in PostgreSQL and
writes nothing to `/srv/appdata`; the marker file below is yours. The one path Listmonk does
write to is `/listmonk/uploads` (media) — see *Explore further*.

#### Step 1 — Configure

```hcl
workload_type                  = "StatefulSet"   # explicit, though stateful_pvc_enabled implies it
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/srv/appdata"  # NOT /mnt/nfs — one path, one volume
stateful_pvc_storage_class     = "rad-hdd-rwo"      # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 1000            # the Listmonk image runs as root (USER root), so this is not needed to write
```

#### Step 2 — Apply

The form warns: `workload_type` and `stateful_pvc_enabled` are not update-safe. The Deployment `$SERVICE` is **destroyed** and a StatefulSet `$SERVICE` is created, so expect a short outage. ~10 minutes. Then:

```bash
export WL="sts/$SERVICE"
```

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata   # a real block device

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"   # 200: still serving
```

#### Explore further

- Point the disk at Listmonk's media path instead: `stateful_pvc_mount_path = "/listmonk/uploads"`. The default bucket mount (Lab 14) then gives way and uploads under **Campaigns → Media** are kept on the disk, not in the bucket. Checked in a plan, not on a running site.
- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails along with the size/path companions if they are missing.
- With more replicas, each StatefulSet pod would get its **own** PVC — per-pod storage is not shared storage. Listmonk must stay at one replica anyway (Lab 4).

#### Watch out for

- `stateful_fs_group` is create-time only on a StatefulSet: changing it later applies green and changes nothing.
- Changing `stateful_pvc_storage_class` later affects only new PVCs; existing disks keep their class with no plan diff.
- The default class is SSD-backed and the regional `SSD_TOTAL_GB` quota is small on lab projects; scaling to zero **keeps** PVCs.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a provider bug). The change has usually landed: run **Update** again unchanged; it completes.

#### Revert

```hcl
workload_type                  = "Deployment"       # back to Deployment
stateful_pvc_enabled           = false
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data"
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 0
```

The StatefulSet is replaced by a Deployment (`export WL="deploy/$SERVICE"`). **PVCs are not deleted with the StatefulSet** — remove them to stop paying: `kubectl delete pvc -n "$NS" -l app="$APP"` (or `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

---

### Lab 9 — Reliability (Group 9)

> **Objective:** understand how the module protects availability during voluntary disruptions, and why a single-replica Listmonk gets no PodDisruptionBudget.

**You will:** confirm no PDB exists at the defaults · read why · see what a node upgrade does to a
one-pod app.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget to limit pod unavailability during voluntary disruptions. |
| `pdb_min_available` | `"1"` | Yes | Minimum pods that must remain available during disruptions. Accepts an integer or percentage. (e.g., '1', '50%') |

**A PDB needs at least two replicas to be useful.** With `pdb_min_available = "1"` and one
replica, a PDB would allow zero voluntary disruptions and block every node drain and GKE upgrade.
The foundation therefore skips the PDB whenever `max_instance_count` is 1 — which on Listmonk is
always, because a second replica breaks user-created API credentials (Lab 4). So
`enable_pod_disruption_budget` is on by default and still creates nothing here.

#### Step 1 — Configure

```hcl
enable_pod_disruption_budget = true
pdb_min_available            = "1"
```

These are the defaults; there is nothing to change for a single-replica app.

#### Step 2 — Apply

No apply is needed. If you apply anyway, nothing is created.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get pdb -n "$NS"                                              # No resources found
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.replicas}{" "}{.spec.strategy.type}{"\n"}'   # 1 RollingUpdate
```

#### Explore further

- During an Autopilot node upgrade the single pod is evicted and rescheduled; expect a short
  outage while the new pod starts and runs its start-up steps. Because the update strategy is
  `RollingUpdate`, a *rollout* (a version bump) does not have that gap — the new pod becomes Ready
  before the old one stops.
- Schedule campaigns away from the cluster's maintenance window if a few minutes of downtime
  matter.

#### Watch out for

- Do not raise `max_instance_count` to get a PDB: the API-user cache problem (Lab 4) is worse
  than a short restart.
- A `pdb_min_available` equal to the replica count would block every drain; the module refuses
  that combination at plan time on apps that scale.

#### Revert

Nothing to revert.

---

### Lab 10 — Observability (Group 10)

> **Objective:** understand Listmonk's probes and the Gateway health check they drive, then add synthetic and metric-based monitoring on a path that works.

**You will:** read the live probes and the Gateway health check · see which probe variable is
live on this module · create an uptime check on Listmonk's public health path · add a custom
alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:**
Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Kubernetes liveness probe configuration. Listmonk exposes /api/health. |
| `startup_probe_config` | see `variables.tf` | Yes | Kubernetes startup probe configuration. |
| `uptime_check_config` | see `variables.tf` | **No** | Cloud Monitoring uptime check configuration. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |

**Which probe settings are live.** This module has no separate `liveness_probe` variable: its
wrapper maps `health_check_config` into the Listmonk configuration's liveness probe and
`startup_probe_config` into its startup probe, so on Listmonk **both are live**.
`health_check_config` drives kubelet's liveness *and* readiness probes and, because the foundation
mirrors it into the Gateway's `HealthCheckPolicy`, the load-balancer health check as well.

Both default to **TCP** on port 9000. Their `path` field says `/api/health`, but a TCP probe
ignores the path — which matters, because `/api/health` needs authentication and answers 403. Do
not switch either probe to HTTP on that path: kubelet would mark the pod unready and the Gateway
would serve 503. If you want an HTTP probe, use `/health`, Listmonk's public endpoint.
`uptime_check_config` is an HTTP check and **does** use its path, and its default is
`/api/health` too — so an uptime check left on the default would fail forever. Set it to `/health`.

#### Step 1 — Configure

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/health"               # public; the default /api/health answers 403
  check_interval = "60s"                   # note the field name: check_interval
  timeout        = "10s"
}
alert_policies = [{
  name               = "lab-cpu-limit"
  metric_type        = "kubernetes.io/container/cpu/limit_utilization"   # a GAUGE metric
  comparison         = "COMPARISON_GT"
  threshold_value    = 0.85
  duration_seconds   = 300
  aggregation_period = "60s"
}]
```

#### Step 2 — Apply

**Update**. An uptime check and an alert policy are created; the pod is not changed. ~3–5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.tcpSocket.port}{"  "}{.spec.template.spec.containers[0].readinessProbe.tcpSocket.port}{"  "}{.spec.template.spec.containers[0].startupProbe.tcpSocket.port}{"\n"}'
# 9000  9000  9000
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# a TCP check on the serving port

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /health   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions.

#### Explore further

- Switch the liveness probe to HTTP on the public path and watch it become an `httpGet` probe and
  an HTTP health check:
  `health_check_config = { enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }`.
  Run the probe the way kubelet would first (Task 2, step 3). Not tested on this module.
- A TCP check proves only that something listens on 9000; the uptime check on `/health` proves
  Listmonk answers HTTP through the whole path.

#### Watch out for

- **Never give a probe the path `/api/health` with type `HTTP`.** It answers 403: the pod never
  becomes Ready (startup) or is restarted in a loop (liveness), and the Gateway serves 503.
- Change probes in `health_check_config` and `startup_probe_config` on this module — it has no
  `liveness_probe` variable.
- `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; the HTTP response
  through the Gateway is the signal.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/api/health" }
alert_policies      = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** add an ordered chain of init jobs (with an equal replacement of the default `db-init`) · add a CronJob and run it on demand · add an `nginx` sibling and call it from inside the app container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes Jobs executed once during deployment to initialise the application. The default db-init job creates the PostgreSQL database and user. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | Recurring scheduled tasks deployed as Kubernetes CronJobs. |
| `additional_services` | `[]` | **No** | Supplementary Kubernetes Deployments alongside the main application. Removing an entry that has a persistent_volume deletes that disk with its data. |

#### Step 1 — Configure

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    description      = "Create Listmonk Database and User"
    image            = "postgres:15-alpine"
    script_path      = "../Listmonk_Common/scripts/db-init.sh"
    secret_env_vars  = { ROOT_PASSWORD = "database_password_secret", DB_PASSWORD = "database_password_secret" }   # as in the default
    execute_on_apply = true
    max_retries      = 1
    timeout_seconds  = 600
  },
  {
    name             = "lab-base"
    image            = "curlimages/curl:8.11.1"
    command          = ["sh", "-c"]
    args             = ["echo base start; sleep 45; echo base done"]
    execute_on_apply = true           # Terraform WAITS for it -> dependents start after it COMPLETES
    needs_db         = false          # no Cloud SQL proxy / DB env needed
    needs_secrets    = false
  },
  {
    name            = "lab-dependent"
    image           = "curlimages/curl:8.11.1"
    command         = ["sh", "-c"]
    args            = ["echo dependent start"]
    depends_on_jobs = ["lab-base"]
    needs_db        = false
    needs_secrets   = false
  }
]
cron_jobs = [{
  name     = "lab-cron"
  schedule = "0 3 * * *"              # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  args     = ["echo gke cron ran"]
}]
additional_services = [{
  name  = "nginx"                     # -> Service <SERVICE>-nginx, env NGINX_URL
  image = "nginx:alpine"
  port  = 80
}]
```

#### Step 2 — Apply

**Update**. New Jobs, a CronJob, a Deployment + Service for `nginx`, and a rollout of the app (it gains `NGINX_URL`). The apply waits ~45 s for `lab-base`. ~8 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE
kubectl logs -n "$NS" job/"$SERVICE"-lab-base --all-containers

kubectl get cronjob "$SERVICE-lab-cron" -n "$NS"                         # SCHEDULE 0 3 * * *
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # gke cron ran

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $NGINX_URL'         # http://<SERVICE>-nginx:80
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'wget -q -S -O /dev/null "$NGINX_URL" 2>&1 | head -1'
# a 200 status line
```

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Jobs you list in `initialization_jobs` run **alongside** the built-in `db-init`. A job with the same name **replaces** the built-in one, so it must do the same work.
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods are billed like any pod. Listmonk itself makes no use of `NGINX_URL`; it only shows the mechanism.
- The `db-init` job creates Listmonk's role and database. A list without it leaves a fresh deployment with no database user, and Listmonk cannot start. The schema install and the API-user seed are not jobs — they run in the pod's start-up script.
- Delete manual test Jobs you create (`kubectl delete job lab-cron-manual -n "$NS"`); the module does not manage them.

#### Revert

```hcl
initialization_jobs = []           # back to the module's own db-init
cron_jobs           = []
additional_services = []
```

---

### Lab 12 — CI/CD (Group 12)

> **Objective:** Switch Binary Authorization on for this app, see what it does and does not do, and understand how the GitHub-triggered Cloud Build pipeline and the Cloud Deploy promotion pipeline are configured.

**You will:** enable Binary Authorization and read back the cluster setting and the project policy · see that the default policy blocks nothing · walk through the CI/CD and Cloud Deploy settings.
**Time:** 20 min for Binary Authorization; +40 min for CI/CD if you have a repo · **Cost:** none for BinAuthz; Cloud Build minutes for CI/CD · **Prerequisites / external setup:** **[External setup required for CI/CD]** a GitHub repository containing a Dockerfile, plus a GitHub Personal Access Token (`repo`, `admin:repo_hook`) or a Cloud Build GitHub App installation. Binary Authorization needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger that auto-builds on GitHub push. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository for CI/CD. |
| `github_token` | `""` | Yes | GitHub Personal Access Token for Cloud Build authentication. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced configuration for the Cloud Build trigger. |
| `enable_cloud_deploy` | `false` | **No** | Switches CI/CD to a managed Cloud Deploy pipeline. Requires enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of promotion stages for the Cloud Deploy pipeline. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image for Binary Authorization. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the cluster checks them and the project's policy requires attestations. Both are set in Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Step 1 — Configure

```hcl
enable_binary_authorization = true
# binauthz_evaluation_mode is a platform-wiring variable here (Appendix); its default
# "ALWAYS_ALLOW" audits everything and blocks nothing
```

#### Step 2 — Apply

**Update** (the form warns: not update-safe). Expect the attestor, note and KMS signing key to be created or reused, and the image to be signed. The project policy stays as it is. ~5–8 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations **and** the cluster checks images. Both are set in `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), and then they count for every pod in the cluster.

#### CI/CD walkthrough (read-only unless you have a repository)

With a repository and token you would set:

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Verify with `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, push a commit, and watch **Cloud Build → History** build and roll out a new image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). Adding `enable_cloud_deploy = true` creates a delivery pipeline (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) and one namespace per stage; promotions to `prod` wait for approval.

#### Explore further

- A stricter policy (`REQUIRE_ATTESTATION`) is set in `Services_GCP`, not here. It counts for the whole project and refuses every image that has not been signed by each attestor in the policy, rollbacks included.

#### Watch out for

- The Binary Authorization policy is a **project-wide singleton**: tightening it affects every workload in every namespace of the project, not just this app.
- Cloud Deploy without the CI/CD trigger is refused at plan time — releases come only from the pipeline.
- Under Cloud Deploy the base-namespace Service is not created; workloads run in per-stage namespaces.

#### Revert

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — NFS Storage (Group 13)

> **Objective:** turn on the shared NFS mount, prove files on it survive a pod replacement, and see how NFS changes the rollout strategy and provides Redis.

**You will:** enable NFS at a path of your choice · write, restart, read · compare
`NFS_SERVER_IP` with `REDIS_HOST` · see the update strategy switch to `Recreate`.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) mounted as a shared persistent volume. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for an inline NFS GCE VM when no existing server is found. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**Listmonk does not use the share.** It keeps its data in PostgreSQL and writes media to
`/listmonk/uploads`, which this module makes durable by mounting the `uploads` bucket there by
default (Lab 14), not NFS. NFS is
off by default. Turning it on is a mechanism exercise — and it is the prerequisite for Lab 15,
because the default Redis host is the NFS server. `nfs_instance_name` and `nfs_instance_base_name`
name the NFS server to use or create; leave them alone on a `Services_GCP` foundation.

#### Step 1 — Configure

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/shared"        # anywhere Listmonk does not already use
nfs_volume_name = "lab-nfs-vol"
```

#### Step 2 — Apply

**Update** (warning: `enable_nfs` is not update-safe). The pod template changes, the update
strategy becomes `Recreate`, and the pod is replaced — a short outage. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# NFS would also carry Redis (empty REDIS_HOST unless Lab 15 turned Redis on)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Explore further

- Set `enable_redis = true` with no `redis_host` while NFS is off: the plan fails, because the
  default Redis host **is** the NFS server.
- With `nfs_mount_path = "/listmonk/uploads"` the default bucket mount (Lab 14) gives way and
  media are kept on the share instead (checked in a plan, not on a running site). The bucket
  mount is the default and needs no NFS.

#### Watch out for

- Mount the share where the app **actually writes**. A mount at the wrong path gives you a
  healthy, empty share while the data stays on the pod's ephemeral disk — only a
  write–restart–read proves it.
- With NFS on, every rollout stops the old pod before starting the new one: version bumps gain a
  short outage they did not have before.

#### Revert

```hcl
enable_nfs      = false
nfs_mount_path  = "/mnt/nfs"
nfs_volume_name = "nfs-data-volume"
```

The strategy returns to `RollingUpdate`. The marker file stays on the share (`/share/<SERVICE>`);
it is removed when the deployment is deleted.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** see the module's `uploads` bucket mounted where Listmonk writes media, prove an upload survives a pod replacement, and encrypt the buckets with a customer-managed key.

**You will:** read back the default mount of `gcs-<service>-uploads` at `/listmonk/uploads` with the GCS Fuse CSI driver ·
upload an image in Listmonk and find it in the bucket · replace the pod and confirm the image
still loads · optionally enable CMEK.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | `[]` | **No** | List of GCS buckets to provision. Only used when create_cloud_storage is true. |
| `gcs_volumes` | `[]` | **No** | GCS buckets to mount as filesystem volumes using the GCS Fuse CSI driver. The uploads bucket is always mounted at /listmonk/uploads as well, so uploaded media survive a restart; your entries are added to it. An entry with that mount path takes its place. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS key for storage encryption. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption on Artifact Registry. |
| `max_images_to_retain` | `7` | Yes | Maximum container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | Automatically delete untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which container images are eligible for deletion. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

**Where Listmonk writes.** The Listmonk configuration sets `LISTMONK_upload__provider =
filesystem` and `LISTMONK_upload__filesystem__upload_path = /listmonk/uploads`, and creates the
`gcs-<service>-uploads` bucket. The module always mounts that bucket at `/listmonk/uploads`, so
every image uploaded under **Campaigns → Media** is written to the bucket and is still there
after the next pod replacement. Your own `gcs_volumes` entries are added to this mount. It is
left out only when your own entry, NFS or a persistent disk is mounted at `/listmonk/uploads`;
uploads are then kept there (checked in a plan, not on a running site). This lab shows the mount
and proves it.

#### Step 1 — Configure

```hcl
gcs_volumes = []                       # leave empty: the module mounts gcs-<service>-uploads at /listmonk/uploads by default
# manage_storage_kms_iam = true        # optional: CMEK on the module's buckets
```

The Listmonk image runs as root, so the default mount options are enough to write; an app running
as a non-root user would also need `uid`/`gid` mount options.

#### Step 2 — Apply

Nothing to apply for the mount: it is there by default, and the pod already runs with the GCS
Fuse sidecar. Run **Update** only if you turned on CMEK. ~5–8 minutes.

#### Step 3 — Verify

The default mount and the upload-restart-read were tested on a real Listmonk GKE site on 25 December 2026. The CMEK option was not run on this module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'df -h /listmonk/uploads; echo probe > /listmonk/uploads/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-uploads/probe.txt"                                  # probe
```

Now the real test. In the admin UI open **Campaigns → Media** and upload a small image, then:

```bash
gcloud storage ls "gs://gcs-$SERVICE-uploads/"                     # your image is in the bucket
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
```

Reload **Media** and open the image: it must still display. Tested on a real site on 25 December
2026: the file was still there, identical, after a restart and after a second apply.

#### Explore further

- With the earlier code, which did not mount the bucket, the same upload and restart lost the
  file: the media record survived and the file did not.
- With `manage_storage_kms_iam = true`, check
  `gcloud storage buckets describe "gs://gcs-$SERVICE-uploads" --format="value(default_kms_key)"`.

#### Watch out for

- Adding your own `gcs_volumes` entries keeps the default mount. An entry of yours mounted at
  `/listmonk/uploads` takes its place, and uploads then go to your bucket (checked in a plan,
  not on a running site).
- **Existing sites:** files uploaded before this change are inside the pod, not in the bucket.
  The update replaces the pod and they are lost. Nothing copies them. Download them from the
  Media page before you update and upload them again afterwards.
- The `uploads` bucket has `force_destroy` set: deleting the deployment deletes every uploaded
  file. Copy them out first (Task 6 notes).
- A PVC (Lab 7) or NFS (Lab 13) mounted at `/listmonk/uploads` takes the place of the bucket
  mount: uploads are then on that disk, not in the bucket (checked in a plan, not on a running site).
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a
  `Services_GCP` foundation, whose shared registry owns its own policy.

#### Revert

```hcl
gcs_volumes            = []
manage_storage_kms_iam = false
```

The mount stays: it is the default, and uploads keep going to the bucket. KMS keyrings and keys cannot be deleted in
GCP; a key you created stays (unused) in the project.

---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** Point the app at a Redis server and understand exactly which variables the module injects, with and without a password.

**You will:** change the Redis port · set `redis_auth` and see `REDIS_URL` disappear and `REDIS_AUTH` appear as a secret.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none — Step 1 turns on NFS too, because the default Redis host is the NFS server and Listmonk ships with NFS off.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Enables Redis. Listmonk does not require Redis; this variable is provided for platform compatibility. |
| `redis_host` | `""` | Yes | Redis server hostname or IP. Required when enable_redis is true. |
| `redis_port` | `"6379"` | Yes | Redis server TCP port. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Redis authentication password. Leave empty if not required. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

#### Step 1 — Configure

```hcl
enable_redis = true
enable_nfs   = true                        # Group 13: without it or a redis_host the plan fails
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Step 2 — Apply

**Update**. The explicit-secrets Secret is updated and the pod is replaced (NFS makes the strategy `Recreate`). ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Compare with the baseline, where Redis is off and no `REDIS_*` variable is present. Without
`redis_auth`, the same command shows `REDIS_URL=redis://<nfs-ip>:6380` instead of `REDIS_AUTH`.

**What Listmonk does with them: nothing.** Listmonk has no Redis support and reads no `REDIS_*`
variable; the module's own `enable_redis` description says so. Treat this lab as reading the
foundation's injected configuration.

#### Explore further

- Set `enable_redis = false`: all `REDIS_*` variables disappear. This is the right setting for apps that do not use Redis.
- Point `redis_host` at a Memorystore instance's private IP (`gcloud redis instances list --region="$REGION"`) for a managed Redis.

#### Watch out for

- An app that reads `REDIS_URL` must build it itself once `redis_auth` is set, because the module stops composing a URL rather than embed the password in it.
- Pointing `redis_host` at a non-existent address deploys fine and fails only inside the app. With network segmentation (Lab 6) on, the NetworkPolicy allows egress to the configured Redis host.

#### Revert

```hcl
enable_redis = false
enable_nfs   = false
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** see which database settings really name Listmonk's database, add env-var aliases, and run a real password rotation without breaking Listmonk.

**You will:** confirm `application_database_name`/`user` rename nothing · add alias env vars for
host/user/name/port · enable automatic password rotation, trigger it, and confirm Listmonk
reconnects.
**Time:** 40 min · **Cost:** small (a rotation Cloud Run Job, a dispatcher service and an Eventarc trigger) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after password rotation before restarting the application. (e.g., 90) |
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database engine. Listmonk requires PostgreSQL. |
| `application_database_name` | `"listmonk"` | Yes | Name of the database to create within Cloud SQL. (e.g., 'listmonk') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"listmonk"` | Yes | Username of the database user for the Listmonk application. (e.g., 'listmonk') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Valid range: 16–64. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions. Listmonk does not require additional extensions. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install. |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins. Not applicable for Listmonk (PostgreSQL only). |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. Not applicable for Listmonk. |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**Listmonk-specific notes.**

- `application_database_name` and `application_database_user` are **not used for naming** (their
  descriptions say so): the foundation creates the database and user under names derived from the
  service name and injects those as `DB_NAME` and `DB_USER`, which Listmonk's start-up script maps
  onto `LISTMONK_db__database` and `LISTMONK_db__user`.
- `database_type` must stay `POSTGRES_15`: the start-up script and the `db-init` job both use
  `psql`, and Listmonk supports only PostgreSQL. `enable_mysql_plugins` and `mysql_plugins` do
  not apply; Listmonk needs no PostgreSQL extensions.
- Listmonk does not need the `DB_*` aliases; the ones below only show the mechanism. Leave
  `db_password_env_var_name` empty: Listmonk's own name for it, `LISTMONK_db__password`, contains
  a double underscore, which the GKE secret sync rejects, and the start-up script maps
  `DB_PASSWORD` onto it anyway.

#### Step 1 — Configure

```hcl
application_database_name      = "labgkedb"          # set to prove it is inert
application_database_user      = "labgkeuser"
db_host_env_var_name           = "MYAPP_DB_HOST"     # aliases for an app expecting other names
db_user_env_var_name           = "MYAPP_DB_USER"
db_name_env_var_name           = "MYAPP_DB_NAME"
db_port_env_var_name           = "MYAPP_DB_PORT"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Step 2 — Apply

**Update**. The pod rolls with the new env vars; the rotation job, dispatcher and trigger are created. ~8 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Aliases carry the same values as the standard names
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'for v in HOST USER NAME PORT; do echo "$v: $(printenv DB_$v) / $(printenv MYAPP_DB_$v)"; done'
# HOST: 127.0.0.1 / 127.0.0.1 ...

# application_database_name/user created nothing
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep -c labgkedb   # 0

# Rotation machinery
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-pw-rotator" --format="value(metadata.name)"
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"
```

Now rotate the password for real, then make Listmonk pick it up:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # note the latest version
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # new ENABLED version, old DISABLED

sleep 150   # the Secret Manager -> Kubernetes Secret sync rotates about every 120 s
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=100 | grep -i -E "password authentication|API user|Starting listmonk"
curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: token rad-api:$TOKEN" "$URL/api/lists"   # 200
```

The start-up script's `psql` steps and Listmonk itself connect with the new password; the API
call reads the database.

#### Explore further

- `database_type = "NONE"` with `enable_cloudsql_volume = true` fails the plan — read the error,
  but do not apply a working `NONE`: Listmonk cannot run without PostgreSQL.

#### Watch out for

- **Do not change `database_password_length` on a running deployment.** It writes a new secret version while the database keeps the old password — every connection fails until `db-create` is re-run. Use rotation instead.
- After a rotation, the pod keeps the password it started with until it restarts; restart after the sync interval (the step above does this).
- Rotation changes the **database** password only. The admin password and the `rad-api` token are separate secrets and are not rotated.

#### Revert

```hcl
application_database_name      = "listmonk"
application_database_user      = "listmonk"
db_host_env_var_name           = ""
db_user_env_var_name           = ""
db_name_env_var_name           = ""
db_port_env_var_name           = ""
enable_auto_password_rotation  = false
rotation_propagation_delay_sec = 90
```

Disabling rotation removes the job, dispatcher and trigger; the current (rotated) password remains valid.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** Schedule the database export, take a backup on demand, and restore a backup file into the database.

**You will:** move the backup CronJob schedule and retention · run an export now and find the file in the backup bucket · see which file a restore reads.
**Time:** 25 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:** none. Nothing stages a sample backup for Listmonk.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to import. (e.g., 'backup.sql') |
| `backup_format` | `"sql"` | Yes | Backup file format. |
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated database backup. Leave empty to disable. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Days to retain backup files. (e.g., 7) |

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

**Which file a restore reads.** The import reads `backup_file`, a bare file name in
`gs://gcs-$SERVICE-backups/` — on this module it is on the form, default `backup.sql`, so
`enable_backup_import = true` restores `gs://gcs-$SERVICE-backups/backup.sql`. Nothing stages
that file for Listmonk; see *Explore further*. The backup covers the database only — subscribers,
lists, campaigns, templates and settings — not uploaded media (Lab 14).

#### Step 2 — Apply

**Update**. The CronJob schedule and the backup job's retention setting are updated. ~3 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/"            # a new timestamped export
```

#### Explore further

- Download the export you just made (`gcloud storage cp gs://gcs-$SERVICE-backups/<file> .`) and look inside.
- **Restoring (read from the code, not run on this module).** A backup goes only into an **empty** database; on a site that has data the import stops and changes nothing. So make a second deployment with another `application_name` and `deploy_application = false`, and copy the backup file into its backups bucket. Then update that deployment with `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (the file name only) and `backup_format = "auto"`. Check the result, then set `enable_backup_import = false`. Restart the pod afterwards so the start-up script re-applies `app.root_url` and the `rad-api` user to the restored rows.

#### Watch out for

- An import never replaces the data of a running site: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Set `enable_backup_import = false` and update again.
- `backup_file` is a filename, not a `gs://` URI.
- Delete your manual Job afterwards: `kubectl delete job lab-export-now -n "$NS"`.

#### Revert

```hcl
backup_schedule       = "0 2 * * *"
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Custom SQL Scripts (Group 18)

> **Objective:** Run your own SQL scripts, in a guaranteed order, against the app database during deployment.

**You will:** stage two scripts whose order matters · run them as the app user · read the Job log proving the order.
**Time:** 20 min · **Cost:** negligible · **Prerequisites / external setup:** a GCS bucket you create (Step 1). The module grants the workload service account read access to it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket against the database after provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing the SQL scripts. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket for SQL scripts. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as the root database user. |

#### Step 1 — Configure

Stage two scripts where `02` fails if it runs before `01`:

```bash
export SQL_BUCKET="<your-bucket>"            # globally unique, e.g. $PROJECT-lab-sql
gcloud storage buckets create "gs://$SQL_BUCKET" --project="$PROJECT" --location="$REGION" --uniform-bucket-level-access
printf 'CREATE TABLE IF NOT EXISTS lab_order_check (id int);\n' > 01-create.sql
printf 'INSERT INTO lab_order_check VALUES (1);\n' > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://$SQL_BUCKET/sql/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "<your-bucket>"   # the bucket you just created
custom_sql_scripts_path     = "sql"             # every .sql under sql/ runs, sorted by name
custom_sql_scripts_use_root = false             # run as the app's own DB user
```

#### Step 2 — Apply

**Update** (warning on `enable_custom_sql_scripts`). A bucket IAM grant and the scripts Job are created. ~5 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud storage buckets get-iam-policy "gs://$SQL_BUCKET" --format="table(bindings.role,bindings.members)" | grep objectViewer
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers
# Found 2 SQL script(s) / 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
# Executing scripts as application user / Cloud SQL Proxy shutdown signal sent
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                 # COMPLETIONS 1/1
```

#### Explore further

- Add `03-select.sql` (`SELECT count(*) FROM lab_order_check;`) and change any script so the Job is re-created; the count grows on each run because `02` is not idempotent — design real scripts to be safe to re-run.
- `custom_sql_scripts_use_root = true` and a `CREATE EXTENSION IF NOT EXISTS pg_trgm;` script shows when root is needed.

#### Watch out for

- Scripts run in **filename** order; prefix them `01-`, `02-`…
- Keep your tables separate from Listmonk's: its installer owns that schema.
- Scripts must exist before the update; a missing prefix makes the Job find nothing.

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Then delete the staged bucket (Task 6 lists it too): `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** understand the Gateway API load balancer Listmonk already runs behind, move it to your own domain if you have one, and control its static IP.

**You will:** inspect the Gateway, certificate and health check the baseline created · optionally
switch to your own domain and watch Listmonk's links follow · learn what renaming the static IP
does.
**Time:** 30 min · **Cost:** a global external Application Load Balancer and a global static IP —
already part of the baseline · **Prerequisites / external setup:** none for `nip.io`; a domain and
the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes and pods for firewall rule targeting. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Provisions a Kubernetes Ingress for custom domain routing. |
| `application_domains` | `[]` | **No** | Custom domain names for the application Ingress. Only used when enable_custom_domain is true. |
| `reserve_static_ip` | `true` | Yes | Provisions a global static external IP for the load balancer. Recommended for production. |
| `static_ip_name` | `""` | **No** | Name for the static IP address. Leave empty to auto-generate. |

#### Step 1 — Configure

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**These are Listmonk's defaults: the baseline already runs behind the Gateway** (Task 1, step 3),
so applying them changes nothing. Use this lab to inspect the Gateway, then either move it to
your own domain (`application_domains = ["lists.example.com"]`, then an `A` record pointing at
the Gateway IP) or, under *Explore further*, switch it off. Listmonk's public links follow
`GKE_SERVICE_URL`: the start-up script writes it into `app.root_url` on every pod start.

#### Step 2 — Apply

Only if you set a domain: **Update** (warning: `enable_custom_domain` is not update-safe). The
Gateway `$PREFIX-gateway`, HTTPRoute, `HealthCheckPolicy`, `GCPBackendPolicy` and global IP
`$SERVICE-gateway-ip` already exist; a certificate for your domain is added. ~10 minutes, then up
to an hour for the certificate.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # a TCP check

curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'          # https://<a-b-c-d>.nip.io
```

After a domain change, restart the pod and check the log line `Setting app.root_url to …` names
the new host.

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` shows `ClusterIP`
  with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as
  `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. `NodePort` is not converted
  and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- **Switch the Gateway off** with `enable_custom_domain = false`: the Service becomes a real
  `LoadBalancer` with its own IP and `GKE_SERVICE_URL` follows the new address on the next pod
  start. Listmonk's `app.root_url` follows it on that start, and browsers reach it over plain HTTP —
  not tested on this module.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway
  — new IP, new `nip.io` host, new certificate, and a new public URL for Listmonk.

#### Watch out for

- Changing the public address moves Listmonk's own URL with it. Unsubscribe, opt-in and archive
  links in emails **already sent** point at the old address and stop working.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no
  certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the
  Gateway IP.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

This is the baseline. If you switched the Gateway off, switching it back on creates a new global
IP, `nip.io` host and certificate: re-run Task 1, step 3 to refresh `HOST`, `URL` and `LB_IP`.
Remove any DNS record you created.

---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (Lab 19's `enable_custom_domain = true`, or Lab 21's `enable_cloud_armor = true`); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy to require Google identity authentication. |
| `iap_authorized_users` | `[]` | Yes | Users granted access through IAP. Use format 'user:email@example.com'. |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. Use format 'group:name@example.com'. |
| `iap_oauth_client_id` | `""` | Yes | OAuth 2.0 Client ID for IAP backend service. Required when enable_iap is true. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth 2.0 Client Secret for IAP. Required when enable_iap is true. |
| `iap_support_email` | `""` | Yes | Support email shown on the OAuth consent screen. Required when enable_iap is true. Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

#### Step 1 — External setup (Console)

1. **APIs & Services → OAuth consent screen**: configure it (type *Internal* if your project is in an organisation, else *External*), with your support email.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web application**. Create it, then edit it and add the authorised redirect URI `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (substituting the new client ID).
3. Copy the client ID and secret.

#### Step 2 — Configure

```hcl
enable_custom_domain    = true                       # Gateway with HTTPS (from Lab 19)
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
iap_support_email       = "<your-email>"
```

Try it first **without** the client ID/secret: the plan fails with *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — and the companion check for an authorised identity. Then fill them in and **Update**. ~5–10 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you reach Listmonk's own sign-in page. A user not on the list sees an IAP access-denied page.

#### Explore further

- **IAP blocks subscriber links too.** Opt-in, unsubscribe and archive links in emails, and the public subscription form, all go through the Gateway, so subscribers who are not on the list get an IAP denial. Integrations calling the API with the `rad-api` token have no Google identity either. IAP suits an internal Listmonk, not one that mails the public.
- Try `enable_cdn = true` with IAP on: the plan fails — *"Cloud CDN and IAP cannot be enabled together."*

#### Watch out for

- IAP protects only the **Gateway** path. With the Gateway on, a `LoadBalancer` Service is created as `ClusterIP`, so there is no second address (see Lab 19 *Explore further*); `service_type = "NodePort"` is not converted and is not behind IAP — don't combine them.
- The IAP accessor role is granted at **project** level, so it also opens other IAP-protected apps in the same project to the same people.
- An empty allowlist is refused at plan time rather than locking everyone out.

#### Revert

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` to `https://$HOST/health` returns 200 again. Delete the OAuth client in the Console if you no longer need it.

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor (which activates the Gateway with a `nip.io` certificate even without Lab 19) · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
**Time:** 35 min (rule propagation ~5–10 min) · **Cost:** a Cloud Armor policy (monthly + per-rule charges) and the global load balancer · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Enables Cloud Armor WAF fronted by a Global HTTPS Load Balancer. |
| `admin_ip_ranges` | `[]` | Yes | IP CIDR ranges permitted for administrative access. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the GKE Ingress backend. Only applies when enable_custom_domain is true. |

#### Step 1 — Configure

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Step 2 — Apply

**Update** (warning: `enable_cloud_armor` is not update-safe). If the Gateway was not already active (Lab 19 reverted), it is created now with a `nip.io` certificate, and the regional LB IP is released. ~10 minutes, plus certificate time.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud compute security-policies describe "$SERVICE-waf-policy" --project="$PROJECT" \
  --format="table(rules.priority,rules.action,rules.description)"
# 100 allow (admin), 1000-1003 deny(403), 2000 rate_based_ban, 2147483647 allow

BS=$(gcloud compute backend-services list --project="$PROJECT" --global \
  --filter="securityPolicy~$SERVICE-waf-policy" --format="value(name)")
echo "Backend service: $BS"
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="yaml(securityPolicy,enableCDN)"
# securityPolicy: .../<SERVICE>-waf-policy   enableCDN: false

export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Enable CDN yourself (the module cannot), then confirm:

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Explore further

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`; the XSS probe then returns 200, because priority 100 allows you before the WAF rules.

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- Armor protects only the Gateway. A remaining external L4 IP on the Service (Lab 19 *Explore further*) is not protected.
- A CDN setting you add out-of-band is managed by GKE's Gateway controller, which may reset it when it reconciles the backend — re-check `enableCDN` after later updates.

#### Revert

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

The policy is detached and deleted; if no other Group 19–21 feature keeps the Gateway, it is removed and a regional LB IP is reserved again (re-read `LB_IP`).

---

### Lab 22 — VPC Service Controls & Audit Logging (Group 22)

> **Objective:** Turn on detailed Cloud Audit Logs for the project, and understand how the module builds — or honestly declines to build — a VPC Service Controls perimeter.

**You will:** enable data-access audit logs and read them back · request a VPC-SC perimeter in dry-run and read the module's own report of whether it was created.
**Time:** 15 min · **Cost:** increased Cloud Logging volume · **Prerequisites / external setup:** **[External setup required for VPC-SC]** the project must belong to an **organisation**, the deployer needs Access Context Manager admin at organisation scope, `admin_ip_ranges` must be non-empty, and a folder-nested project needs `organization_id`. In a RAD-managed project the VPC-SC fields are hidden. Audit logging needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Enables VPC Service Controls perimeter enforcement. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. Auto-discovered when empty. |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. |
| `organization_id` | `""` | Yes | GCP Organization ID for the VPC-SC policy. Auto-discovered when empty. |
| `enable_audit_logging` | `false` | **No** | Enables detailed Cloud Audit Logs for all supported GCP services. |

#### Step 1 — Configure

```hcl
enable_audit_logging = true
# Only in a bring-your-own project inside an organisation:
# enable_vpc_sc    = true
# vpc_sc_dry_run   = true
# admin_ip_ranges  = ["<your-ip>/32"]     # Group 21 field; required for VPC-SC
# organization_id  = "<your-org-id>"      # if the project sits under a folder
```

#### Step 2 — Apply

**Update** (warning on `enable_audit_logging`). ~3 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/" >/dev/null     # generate a secret read on the next pod start, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

If you also requested VPC-SC, the apply log contains a warning when the perimeter is skipped, and the platform's outputs report `vpc_sc_enabled = false` with no perimeter name — the module states what happened rather than what you asked for. Where it is created: `gcloud access-context-manager perimeters list --policy=<policy-id>` and dry-run violations under `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

#### Explore further

- In **IAM & Admin → Audit Logs**, see the per-service checkboxes the module set.
- With a perimeter in dry-run, review a day of violation logs before ever setting `vpc_sc_dry_run = false`.

#### Watch out for

- Audit configs are **project-wide**: they affect logging (and cost) for every service in the project, and another app that also manages them can overwrite or remove them.
- Enforcing VPC-SC without reviewing dry-run logs can break image pulls, the Cloud SQL proxy and Secret Manager reads at once.

#### Revert

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload** — controller, pods, autoscaler, disruption budget and volumes:

   ```bash
   kubectl get deploy,sts,pods,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Do not scale out.** Listmonk runs as one replica, and must stay there (Lab 4). The module owns the workload spec, so a manual `kubectl scale` is reverted by the next apply. To free cluster capacity on a lab project, delete the deployment when you are done (Task 6).

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; a new image builds and the pod is replaced (`RollingUpdate`, or `Recreate` if you turned NFS on).

4. **Restart pods** to pick up rotated secrets or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, db-export, your cron jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Re-run a database setup job** (for example after a manual password change) by re-creating it from its definition:

   ```bash
   kubectl get job "$SERVICE-db-create" -n "$NS" -o json \
     | python3 -c "import json,sys; j=json.load(sys.stdin); m=j['metadata']; [m.pop(k,None) for k in ('uid','resourceVersion','creationTimestamp','managedFields','ownerReferences')]; m['name']+='-rerun'; s=j['spec']; s.pop('selector',None); s['template']['metadata'].get('labels',{}).pop('controller-uid',None); s['template']['metadata'].get('labels',{}).pop('batch.kubernetes.io/controller-uid',None); j.pop('status',None); print(json.dumps(j))" \
     | kubectl apply -f -
   kubectl logs -n "$NS" job/"$SERVICE"-db-create-rerun --all-containers | tail -5
   kubectl delete job "$SERVICE-db-create-rerun" -n "$NS"
   ```

7. **Inspect the database** — the shared instance uses private IP, so check it from the app's own view rather than connecting from your workstation:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=200 | grep -i -E "schema install|root_url|API user|error" | tail -5
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Listmonk output
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="listmonk"` for the app only, or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

3. **Load-balancer view** — once the Gateway is active (Labs 19–21), **Network services → Load balancing** shows request rate, latency and backend health, and Cloud Armor decisions appear in the load balancer's request logs (`resource.type="http_load_balancer"`, field `jsonPayload.enforcedSecurityPolicy`).

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques, plus the failure modes observed when this module was tested group by group on a live project.

- **The apply succeeded but there is no workload (no namespace, no pods).** The module discovers the cluster and reads its status by impersonating `resource_creator_identity`; if that impersonation is denied, the status read fails. Older versions treated that as "no cluster" and skipped every Kubernetes resource while reporting success. The module now **fails the plan** with *"Cluster '…' was discovered … but its status could not be read"* and the exact `gcloud … --impersonate-service-account` command to reproduce it. Fix the impersonation grant, or (outside the platform) use the caller identity.
- **Pod not Ready / CrashLoopBackOff:** inspect events and logs:

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory (which reports `OOMKilled`). On this module the probes are TCP; a probe kill means Listmonk stopped listening on 9000, or someone switched a probe to HTTP on `/api/health` (Lab 10).
- **The pod log stops before `Starting listmonk...`, or shows `password authentication failed`:** confirm the `cloud-sql-proxy` sidecar is running (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), the `db-create`/`db-init` Jobs succeeded, and `$PREFIX-secrets` exists. With network segmentation on (Lab 6), check the NetworkPolicy's Cloud SQL rule. After a password rotation, restart the pods (Lab 16).
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. A Job that hits `job_active_deadline_seconds` reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (a namespace ResourceQuota; this module does not expose one on its form), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **No external IP / `<pending>`:** `kubectl describe svc "$SERVICE" -n "$NS"`; an address quota (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) is exhausted — free unused addresses (`gcloud compute addresses list --filter="status=RESERVED"`).
- **Gateway returns 503 / 404 / no TLS:** wait 5–15 minutes after `PROGRAMMED` and up to an hour for the certificate. If it persists, check the `HealthCheckPolicy` still mirrors a TCP probe (Lab 10). `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; trust the HTTP response through the LB.
- **A setting "applied" but nothing changed:** check the lab's *Watch out for* — `stateful_fs_group`, `service_annotations`/`service_labels` (create-time only), `network_tags`, `application_database_name`/`user`, `admin_username`, `cloud_armor_policy_name`, the registry retention settings (inert on a foundation), and misspelt object keys (dropped silently).
- **StatefulSet update fails with "Missing Resource Identity After Update":** a provider bug. Run **Update** again unchanged; in testing the second run completed both times.
- **Image build or mirror failed:** review **Cloud Build → History**; the workload keeps its previous image.
- **403 / permission errors from the app:** the pod runs as the Kubernetes SA bound by Workload Identity to `gke-sa-<PREFIX>`; each secret the app reads must grant that SA `secretAccessor` (the module does this for secrets it knows about — check with `gcloud secrets get-iam-policy`).

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace, the database and user, Secret Manager secrets, GCS buckets,
Kubernetes Jobs, the Gateway and static IPs, the Cloud Armor policy, and monitoring objects. Resources owned by **Services_GCP**
(the VPC, GKE cluster, shared Cloud SQL, NFS server, registry) are managed separately and are
not removed here.

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (and their disks) if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Manual Jobs (`lab-cron-manual`, `lab-export-now`) | Removed with the namespace; delete earlier with `kubectl delete job … -n "$NS"` |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; disabled/unused keys cost little. Destroy key versions in **Security → Key Management** if required |
| Lab 18 | Your staged SQL bucket | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | DNS `A` records for your own domain | Delete them at your DNS provider |
| Lab 20 | OAuth client and consent screen | **APIs & Services → Credentials** |
| Lab 21 | CDN enabled out-of-band | Removed with the backend service when the Gateway is deleted |
| Lab 12 | Binary Authorization attestor, note and signing key; project policy | Shared with other apps — leave unless the project is yours alone |

After deletion, confirm:

```bash
kubectl get ns "$NS"                                                     # NotFound
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

A static IP or VPC address can take 20–30 minutes to be released after its load balancer is deleted; if a delete fails on an address still in use, wait and retry.

---

### Listmonk-specific notes for Tasks 3–6

- **Upgrading Listmonk.** Set `application_version` to a newer release (Lab 3). The start-up
  script upgrades the database when the new pod starts. An upgrade cannot be undone without a
  backup, so take an export first (Lab 17) and watch the new pod's log.
- **Single replica.** Keep `max_instance_count = 1` (Lab 4); API users you create yourself are
  cached per process.
- **API token for integrations.** The `rad-api` user and its secret-backed token are re-seeded on
  every start; point integrations at the token secret rather than at a token copied out of the UI.
- **Links in emails point at the wrong host.** `app.root_url` is rewritten from `GKE_SERVICE_URL`
  on every pod start (Lab 19); changing it under **Settings** does not last.
- **Media missing after a restart.** The `uploads` bucket is mounted by default; read the
  mount back to see what sits at `/listmonk/uploads` (Lab 14). Files uploaded before
  the update that added the default mount were inside the pod and are lost.
- **Tear-down.** Deleting the deployment drops the Listmonk database — every subscriber, list and
  campaign — and the `uploads` bucket. Take an export first (Lab 17) and copy the media:
  `gcloud storage cp -r "gs://gcs-$SERVICE-uploads" ./listmonk-uploads`.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | The description of the module. |
| `module_documentation` | see `variables.tf` | **No** | The URL to the module documentation. |
| `module_dependency` | `["Services_GCP"]` | **No** | Specify the names of the modules this module depends on. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Specify the module services. |
| `credit_cost` | `110` | **No** | Specify the module cost. |
| `require_credit_purchases` | `false` | **No** | Set to true to require credit purchases. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for Binary Authorization. Not referenced — has no effect in this module. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values to inject directly into Kubernetes Secrets. Not referenced — has no effect in this module. |
| `scripts_dir` | `""` | Yes | Path to the initialisation scripts directory. Defaults to the module's built-in scripts. Not referenced — has no effect in this module. |
| `container_protocol` | `"http1"` | Yes | `h2c` advertises `appProtocol: kubernetes.io/h2c` on the Service port so Gateway backends speak HTTP/2 cleartext (gRPC). |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
| `network_name` | `""` | Yes | VPC to use; required only when several Services_GCP networks exist. |
| `prereq_subnet_cidr_override` | `""` | **No** | Inline VPC subnet override. Inline only. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for an inline instance (standalone only). |
| `sql_instance_name` | `""` | **No** | Use a specific Cloud SQL instance instead of discovering the Services_GCP one. |
| `timeout_seconds` | `300` | Yes | Backend timeout written to the Gateway's `GCPBackendPolicy` (`timeoutSec`). Takes effect once the Gateway exists (Labs 19–21). |
| `extra_service_ports` | `[]` | Yes | Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod. Mirrors the App_GKE variable to satisfy convention checks; declared but NOT forwarded by this module, so setting it has no effect here. Defaults to an empty list, which renders exactly the Service this module rendered before. |
| `prereq_gke_master_cidr_override` | `""` | **No** | Inline cluster control-plane `/28`. Inline only. |
| `job_active_deadline_seconds` | `3600` | Yes | Wall-clock budget for a Kubernetes Job, measured from JOB CREATION - not from pod start. On Autopilot that distinction matters: the cluster scales to zero, so the first job after an idle period waits for a node to be provisioned and that wait is deducted from this budget before any work begins. It is also a single budget shared across all backoff_limit retries. Declared here to mirror the Foundation; main.tf does not forward it, so App_GKE's own default applies - the same inert pattern as job_execution_wait_timeout. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Rebuild Listmonk with a new `application_version`, and see which identity fields this module ignores |
| Lab 4 — Runtime & Scaling | Read the single-replica setting and why Listmonk must keep it, and see a CPU/memory change replace the pod |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend Config | Shape the Kubernetes Service, the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking traffic |
| Lab 7 — StatefulSet / PVC | Convert the workload to a StatefulSet with a persistent disk and **prove** persistence with a write–restart–read |
| Lab 9 — Reliability | See why a single-replica Listmonk gets no PodDisruptionBudget, and what that means during node upgrades |
| Lab 10 — Observability | Read Listmonk's TCP probes and the Gateway health check they drive, and add an uptime check on a public path and a custom alert |
| Lab 11 — Workload Automation | Chain your own Jobs after Listmonk's `db-init`, add a scheduled CronJob, and a sibling service Listmonk's pod reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Turn on the shared NFS mount (which Listmonk itself does not use), prove files on it survive a restart, and see the rollout strategy change |
| Lab 14 — Cloud Storage | See the `uploads` bucket mounted where Listmonk writes media, and prove an upload survives a pod replacement |
| Lab 15 — Redis Cache | Turn Redis on and see exactly which variables reach the pod — which Listmonk itself never reads |
| Lab 16 — Database Backend | See which database settings really name Listmonk's database, add env-var aliases, and run a real password rotation |
| Lab 17 — Backup & Maintenance | Schedule the database export CronJob, run a backup on demand, and see which file a restore actually reads |
| Lab 18 — Custom SQL Scripts | Run your own ordered SQL scripts from a GCS bucket against the Listmonk database |
| Lab 19 — Access & Networking | Inspect the Gateway API load balancer Listmonk already runs behind, move it to your own domain, and see Listmonk's links follow |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of Listmonk with IAP, and see what that does to subscriber links |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
