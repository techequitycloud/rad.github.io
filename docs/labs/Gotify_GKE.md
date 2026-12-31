---
title: "Gotify on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Gotify on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Gotify on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Gotify_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the image
build, Cloud SQL and the Gateway certificate; each feature lab 10–40 minutes; every lab end to
end about 8–9 hours.

Gotify is an open-source, self-hosted server for real-time push notifications: applications send
messages over a small REST API with an *application token*, and clients receive them instantly
over a WebSocket stream with a *client token*. The **Gotify on GKE Autopilot** module builds a
thin wrapper image with Cloud Build (`FROM ghcr.io/gotify/server:<GOTIFY_VERSION>`; the default
`application_version = "latest"` is pinned to `2.9.1` by the module) and runs it as a
single-replica **StatefulSet** on the shared GKE Autopilot cluster, listening on port **80**. The
wrapper's start-up script maps the platform's `DB_*` variables onto Gotify's
`GOTIFY_DATABASE_DIALECT=postgres` and `GOTIFY_DATABASE_CONNECTION`, waits up to 60 seconds for the
Cloud SQL Auth Proxy sidecar to accept connections, and starts `/app/gotify-app`. State lives in
two places: messages, users, applications and clients in **Cloud SQL for PostgreSQL**, and
uploaded application images and plugins under **`/app/data`**, which is a 10 GiB HDD persistent
disk (PVC). The app is published through a Gateway with a Google-managed certificate on a
`<a-b-c-d>.nip.io` hostname. It is a thin wrapper: the Gotify-specific pieces (the Dockerfile and
start-up script, the `db-init` job that creates the database role and database, and the generated
admin password in Secret Manager) come from the shared Gotify application configuration, and
everything else — networking, secrets, jobs, backups, security and monitoring — comes from the
App_GKE foundation.

This lab is about operating the **GKE module and the Google Cloud platform**, not Gotify's
features. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including the
  first sign-in and one message sent and received. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by group
  (Lab 4 = Group 4). Gotify's form groups some settings differently from other modules (IAP is
  Group 5, environment variables sit with the Kubernetes backend settings in Group 6, backup
  timing sits with the StatefulSet in Group 7, custom SQL sits with reliability in Group 9); each
  lab covers exactly the settings its group shows. After the baseline the labs are independent of
  each other and can be run in any order.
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
| Task 1 | 1 | Deploy Gotify with defaults, sign in, send one message and receive it on the stream, and find every resource it created | 45–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size and scale the workload with the HPA, choose VPA vs HPA, and learn which runtime settings take effect only at creation | 30 min | Yes (more pods) | None |
| [Lab 5](#lab-5--identity-aware-proxy-group-5) | 5 | Require Google sign-in in front of the app with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Inject configuration and Secret Manager secrets into Gotify, shape the Kubernetes Service, and lock the namespace down with a NetworkPolicy without breaking the database or the stream | 35 min | No | Service mesh needs ASM (not available in RAD-managed projects) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Prove Gotify's uploaded images survive a pod replacement on the default per-pod disk, tune the StatefulSet, and move the backup schedule | 30 min | Already in the baseline (10 GiB HDD disk) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why Gotify gets no PodDisruptionBudget at one replica, read the spread settings, and run your own SQL scripts against its database | 25 min | Negligible | You stage one bucket (custom SQL) |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Understand why Gotify uses a per-pod disk rather than the shared NFS share, and what moving `/app/data` to NFS would take | 15 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the Gotify pod with GCS Fuse, write to it, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | See which Redis variables the module injects (Gotify itself does not use Redis) and why the setting needs a host | 10 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Add PostgreSQL extensions and connection aliases to Gotify's database and run a real password rotation that Gotify survives | 40 min | Small (rotation job) | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Take a backup on demand, see what it holds of the database and of the disk, and see what a restore needs | 25 min | Small (backup bucket) | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Read back the Gateway load balancer Gotify is published through by default (`nip.io` certificate, health check, static IP) and move it to your own domain | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Gotify from the RAD platform, sign in, send a message and receive it over the WebSocket
  stream, and locate every resource the module provisions in the cluster and the project.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket, secret or policy back.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Cloud SQL, Artifact
  Registry, and shared service accounts this module depends on). You do not need
  to deploy this yourself first — the platform automatically detects whether it
  already exists in the target project and provisions it before this module if
  not (see Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** and **kubectl** installed, plus the `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`); `gcloud auth login` and
  `gcloud auth application-default login` completed.
- **Project Owner** (or equivalent) IAM on the project, so you can read the cluster, Cloud SQL,
  Secret Manager and Monitoring. `kubectl` needs at least **Kubernetes Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` and `python3` on your workstation, and a WebSocket client for the stream test —
  `websocat` (recommended) or `curl` 8.x.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="gotify"             # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --location="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # StatefulSet / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy)
export WL="sts/$SERVICE"                   # Gotify runs as a StatefulSet (the PVC is on by default)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Run the derived-name block again after Task 1, once the namespace exists. Three more variables
come from the running deployment and are set in Tasks 1 and 2: `HOST` (the public HTTPS
hostname), `URL`, and `ADMIN_PW`.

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

What the defaults give you: one Gotify pod (1 vCPU / 512 MiB) and exactly one replica
(`min_instance_count = max_instance_count = 1`); a **StatefulSet** (because
`stateful_pvc_enabled = true` and `workload_type` is left empty) with a 10 GiB HDD (`rad-hdd-rwo`)
disk at `/app/data`; a Cloud SQL Auth Proxy sidecar to the shared PostgreSQL instance, with a
database and user named after the service; a Gateway with a reserved global IP, a Google-managed
certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname (`enable_custom_domain = true`); the
admin-password and database-password secrets in Secret Manager, synced into the namespace; a
nightly backup CronJob (`…-files-export`: the database, then the `/app/data` disk; Lab 17); and no
NFS and no Redis.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Gotify (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default. If a Gotify already runs on the same tenant in this project, set `application_name` (Group 3) to something else, such as `gotify-lab`, and update `APP` in your shell variables to match. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   Gotify image with Cloud Build, creates the secrets, the namespace and the Kubernetes Secrets
   synced from Secret Manager, and runs the one-shot jobs: the foundation's `db-create`, then
   Gotify's `db-init` (it creates or updates the database role and database idempotently). It
   then creates the StatefulSet — whose PVC is created with it — and the Gateway. Gotify creates
   its schema itself on first start (GORM auto-migration) and creates the first administrator
   from `GOTIFY_DEFAULTUSER_NAME` / `GOTIFY_DEFAULTUSER_PASS`. A first deploy takes roughly
   **25–40 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get sts,pods,pvc,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Expect a StatefulSet `$SERVICE` with one pod `$SERVICE-0` (`2/2`: Gotify plus the proxy), a
   PVC `data-$SERVICE-0` of 10Gi, completed jobs `…-db-create` and `…-db-init`, the CronJobs
   `…-files-export` (the nightly backup) and `…-db-export` (suspended; Lab 17), and a Gateway
   `${PREFIX}-gateway`.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the Gotify Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`, so nothing can bypass IAP
   (Lab 5) or Cloud Armor (Lab 21).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |
| `project_id` | *(required)* | **No** | The GCP project ID where resources deploy. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** `/health` is public, reports both the server and its database, and is the path of
   the startup, liveness and readiness probes and of the Gateway health check, which needs a
   literal `200`:

   ```bash
   curl -s -w "\n%{http_code}\n" "${URL}/health"    # {"health":"green","database":"green"}  200
   ```

   *Observed in the 2026-09-12 test record, with the
   Gateway backend reported HEALTHY.*

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour. Meanwhile reach the pod
   > through a port-forward: `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, then
   > `curl -s http://localhost:8080/health`.

2. **Sign in.** The first administrator is **`admin`** (the start-up script's default for
   `GOTIFY_DEFAULTUSER_NAME`); its password is generated by the module and stored in Secret
   Manager:

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~${APP}-admin-password" --format="value(name)" --limit=1)
   export ADMIN_PW=$(gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT")
   curl -s -u "admin:$ADMIN_PW" "$URL/current/user"; echo     # your user record, with "admin":true
   ```

   Then open `$URL` in a browser and sign in with the same credentials. Gotify applies the
   bootstrap user only when the database is first initialised, so changing the password in the UI
   afterwards is safe — but the Secret Manager value then no longer matches, so record the new
   one yourself. *Code only: the admin flow is read from the Common module and was not exercised
   in the test record.*

3. **Send and receive one message.** An *application* token sends; a *client* token subscribes:

   ```bash
   APP_TOKEN=$(curl -s -u "admin:$ADMIN_PW" -H "Content-Type: application/json" \
     -d '{"name":"lab-app","description":"lab notifications"}' "$URL/application" \
     | python3 -c 'import sys,json; print(json.load(sys.stdin)["token"])')
   CLIENT_TOKEN=$(curl -s -u "admin:$ADMIN_PW" -H "Content-Type: application/json" \
     -d '{"name":"lab-client"}' "$URL/client" \
     | python3 -c 'import sys,json; print(json.load(sys.stdin)["token"])')

   # Terminal 1 — subscribe (leave it running)
   websocat "wss://$HOST/stream?token=$CLIENT_TOKEN"

   # Terminal 2 — send
   curl -s "$URL/message?token=$APP_TOKEN" -F "title=Deploy complete" -F "message=Gotify is live on GKE" -F "priority=5"
   ```

   The message appears in terminal 1. *Code only: the stream through the Gateway was not
   exercised in the test record.* A WebSocket held open through the load balancer is subject
   to the backend timeout (`timeout_seconds`, Group 4, default 300 s); whether Gotify's keep-alive
   pings hold it open longer has not been measured on this module.

4. **See what the baseline provisioned:**

   ```bash
   # Containers in the pod: Gotify plus the Cloud SQL Auth Proxy
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'
   # /app/data is the block disk, not the container layer
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /app/data
   # What Gotify was told (no secret values)
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c \
     'for v in DB_HOST DB_PORT DB_NAME DB_USER; do echo "$v=$(printenv $v)"; done; printenv | cut -d= -f1 | grep -E "^(DB_PASSWORD|GOTIFY_DEFAULTUSER_PASS)$"'
   kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep -E "database endpoint ready|Starting Gotify"
   gcloud secrets list --project="$PROJECT" --filter="name~${APP}" --format="value(name)"
   ```

   Expected: containers `gotify` and `cloud-sql-proxy`; `/app/data` on a block device
   (`/dev/nvme…`, about 10G); `DB_HOST=127.0.0.1`, `DB_PORT=5432`, and `DB_NAME` / `DB_USER`
   equal to the service name with hyphens as underscores (not `gotify`); both secret names
   present. *`/app/data` as an ext4 block device and the `database endpoint ready after 2s` log
   line were observed in the 2026-09-12 test record.* The start-up script exports `GOTIFY_DATABASE_*` itself at boot, so those do not show
   in `printenv` from `kubectl exec`.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Identity (Group 2)

> **Objective:** Send monitoring alerts to named people and apply cost-attribution labels to every resource the module creates.

**You will:** add `support_users` and see the notification channels, default alerts and GKE dashboard appear · add `resource_labels` and confirm they land on an **already existing** namespace, Deployment and bucket.
**Time:** 15 min · **Cost:** none beyond alert/dashboard objects · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users to be granted access to the project and monitoring alerts. |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources created by this module. (e.g., &#123; environment = "dev", team = "platform" }) |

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `Gotify - GKE Dashboard (…)`. Google sends a verification email to new notification addresses.

*Verified on `App_GKE`, Group 2; not re-run on Gotify.*

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/health" >/dev/null; done`) to see request and CPU panels move.

#### Watch out for

- Labels must be lowercase keys/values (GCP label rules). An invalid label fails the apply on the first GCP resource that rejects it.
- `support_users` is for alerting only. Access to the app is controlled by IAP (Lab 5), not by this list.

#### Revert

```hcl
support_users   = []
resource_labels = {}
```

Reverting deletes the channels, alerts and dashboard (unless another monitoring feature — an uptime check or `alert_policies` — keeps monitoring switched on).

---

### Lab 3 — Application Identity (Group 3)

> **Objective:** Change what operators see about the application without disturbing any resource name, and know which identity field must never change.

**You will:** set a display name and description and find where they surface · understand why `application_name` is fixed · see what `application_version` does on a custom build.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` makes the dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"gotify"` | **No** | Internal identifier for the application. (e.g., 'gotify', 'gotify-analytics') |
| `application_display_name` | `"Gotify"` | Yes | Human-readable name for the application. (e.g., 'Gotify', 'Gotify Analytics') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Gotify on GKE') |
| `application_version` | `"latest"` | Yes | Version tag applied to the container image. Use a postgresql-prefixed tag (e.g., 'latest', 'postgresql-v2.11.3'). |

#### Step 1 — Configure

```hcl
application_display_name = "Lab GKE App"                       # shows up in the dashboard title
application_description  = "App_GKE lab deployment"            # documentation only
```

#### Step 2 — Apply

**Update**. Only the dashboard is updated in place; no workload change. ~3 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab GKE App"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Verified on `App_GKE`, Group 3; not re-run on Gotify.*

#### Explore further

- **Version bump:** set `application_version` to a numeric Gotify release published at `ghcr.io/gotify/server` (check the registry first — the build fails on a tag that does not exist; `latest` is pinned to `2.9.1` by the module). Ignore the field's hint about `postgresql-`-prefixed tags: the wrapper builds `FROM ghcr.io/gotify/server:<version>`. Watch **Cloud Build → History** for a new build, then confirm the new tag: `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. The pods use `imagePullPolicy: Always` for custom images, so a rebuilt image under a reused tag is still pulled.

#### Watch out for

- A version bump rebuilds the image — it tests Cloud Build as much as the module. If the build fails the workload keeps the previous image.
- Gotify is a single-replica StatefulSet, so a version rollout has a brief outage while `$SERVICE-0` is stopped and replaced.

#### Revert

```hcl
application_display_name = "Gotify"
application_description  = "App_GKE Custom Application - Flask App with Database"
application_version      = "latest"     # only if you bumped it; triggers another build
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Control how many pods run and how big they are, choose between horizontal (HPA) and vertical (VPA) autoscaling, and learn which runtime settings are applied only when the workload is created.

**You will:** raise the HPA floor and ceiling and watch a second pod appear · lengthen the load-balancer timeout · change the size of the pod and see it replaced · see the plan refuse VPA with a minimum above 1.
**Time:** 30 min · **Cost:** each extra pod is billed for its requested CPU/memory (Autopilot bills requests) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Kubernetes workload is deployed. Set to false to provision supporting infrastructure only. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enables Vertical Pod Autoscaling (VPA). Recommended for GKE Autopilot clusters to reduce cost. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Use 'custom' (default) to build a wrapper image via Cloud Build, or 'prebuilt' to deploy the official Gotify image directly. |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas. Sets the HPA minReplicas field. (e.g., 1, 2) |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas allowed. Sets the HPA maxReplicas field. (e.g., 10, 20) |
| `container_image` | `""` | Yes | Image URI deployed to GKE. (e.g., 'us-docker.pkg.dev/cloudrun/container/hello') |
| `container_port` | `80` | Yes | TCP port that the application listens on inside the container. Gotify defaults to 80. |
| `container_resources` | see `variables.tf` | Yes | CPU/Mem limits for the Gotify container. Example: &#123; cpu_limit = "1000m", memory_limit = "512Mi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds the load balancer waits for a backend pod response. Valid range: 0–3600. (e.g., 300) |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Use 'http1' for HTTP/1.1 or 'h2c' for HTTP/2. |
| `container_build_config` | see `variables.tf` | Yes | Build Config. Dockerfile/Context for custom builds. Example: &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image from its source registry into Artifact Registry before deployment. Recommended to avoid registry rate limits. |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod for secure Unix socket connections to Cloud SQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. (e.g., '/cloudsql') |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |
| `workload_type` | `null` | **No** | Workload kind. Left NULL so App_GKE auto-resolves it to a StatefulSet, which is what stateful_pvc_enabled = true requires -- the two are checked against each other at plan time and the combination 'Deployment' + stateful_pvc_enabled fails outright. The previous hard default of 'Deployment' is what made the misplaced /data mount invisible: turning the PVC on failed the plan, so nobody reached the point of discovering the mount path was wrong too. |

#### Step 1 — Configure

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
container_resources = {
  cpu_limit    = "2000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "1Gi"
  cpu_request  = "500m"
  mem_request  = "512Mi"        # mem_request — a misspelt key is silently dropped
}
```

#### Step 2 — Apply

**Update**. The HPA is updated in place and scales the StatefulSet to 2 pods (`$SERVICE-1` gets its own disk) within a minute or two. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Expected: the HPA shows `2/5` and two pods run. The resource columns show the sizes you set (Autopilot can round a size up to one it allows): the pods are replaced with the new size. *Read from the code (`App_GKE/container_sizes.tf`); the linked record is older.*

*Verified on `App_GKE`, Group 4; not re-run on Gotify.*

#### Explore further

- **Prove the plan guard:** set `enable_vertical_pod_autoscaling = true` while `min_instance_count = 2`. The update fails at plan with *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Then try `min_instance_count = 1` with VPA on: it applies, `kubectl get vpa -n "$NS"` shows `$SERVICE-vpa`, and `kubectl get hpa -n "$NS"` shows **No resources found**.
- **Prebuilt image:** `container_image_source = "prebuilt"` with an empty `container_image` fails the plan — try it to see the message. A real prebuilt image must listen on `container_port` and answer the probe path, or the rollout never becomes Ready.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.
- `max_instance_count` × the DB connections per pod must stay under Cloud SQL's `max_connections`.
- **Gotify should run one replica.** Its message bus is in-process, so a client receives only the
  messages delivered to the pod it is connected to, and on a StatefulSet each extra pod gets its
  **own** `/app/data` disk, so an image uploaded through one pod is missing on the other. Treat the
  two-pod step above as a scaling exercise and revert it.
- **`workload_type`** is left empty on purpose: with `stateful_pvc_enabled = true` the foundation
  resolves it to `StatefulSet`. Setting `workload_type = "Deployment"` while the PVC is on fails
  the plan; turning the PVC off to get a Deployment puts `/app/data` back on the container layer
  (see Lab 7). Read it back with `kubectl get sts,deploy -n "$NS"`.
- **`container_image_source = "prebuilt"`** skips the wrapper build and its start-up script. The
  script is what maps `DB_*` onto `GOTIFY_DATABASE_CONNECTION`, so a prebuilt `gotify/server`
  image would not reach Cloud SQL unless you set `GOTIFY_DATABASE_*` yourself (*code only*).

#### Revert

```hcl
min_instance_count = 1
max_instance_count = 1
timeout_seconds    = 300
container_resources = { cpu_limit = "1000m", memory_limit = "512Mi" }
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

The HPA scales back to one pod.

---

### Lab 5 — Identity-Aware Proxy (Group 5)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (Lab 19's `enable_custom_domain = true`, or Lab 21's `enable_cloud_armor = true`); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access Gotify. |
| `iap_authorized_users` | `[]` | Yes | Individual users or service accounts granted access through IAP. Only applies when enable_iap is true. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. Only applies when enable_iap is true. (e.g., ['group:engineering@example.com']) |
| `iap_oauth_client_id` | `""` | Yes | OAuth 2.0 Client ID for IAP. Required when enable_iap is true. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth 2.0 Client Secret for IAP. Required when enable_iap is true. |
| `iap_support_email` | `""` | Yes | Support email shown on the IAP consent screen. Required when enable_iap is true. Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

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

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you reach Gotify's own login page — IAP is a second gate, not a replacement for Gotify accounts. A user not on the list sees an IAP access-denied page.

*Verified on `App_GKE`, Group 20; not re-run on Gotify.*

#### Explore further

- **IAP also gates the API.** Senders posting to `/message` and clients opening `/stream` must now
  present a Google identity too, which ordinary Gotify clients (phone app, scripts) cannot do.
  IAP suits an admin-only Gotify; for a public notification endpoint use Cloud Armor (Lab 21)
  instead. *Code only on Gotify.*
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

`curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"` returns 200 again. Delete the OAuth client in the Console if you no longer need it.

---

### Lab 6 — GKE Backend & Cluster (Group 6)

> **Objective:** inject configuration and Secret Manager secrets into Gotify, shape the Kubernetes Service, and isolate the namespace with a NetworkPolicy while Gotify still reaches its database.

**You will:** add plain and secret environment variables and see how each is delivered · watch a credential-looking plain value get moved into a Kubernetes Secret · enable network segmentation and prove `/health` still reports the database green · tune the grace period and rollout timeout.
**Time:** 35 min · **Cost:** none · **Prerequisites / external setup:** none (you create one secret). Multi-Cluster Services needs a registered fleet and service mesh needs Cloud Service Mesh — both optional and not used here.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the pod at runtime. Use for non-sensitive Gotify configuration (e.g., &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Specified as a duration in seconds with an 's' suffix. Set to null to disable rotation notifications. (e.g., '2592000s' for 30 days) |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created before proceeding. Valid range: 0–300. (e.g., 30) |
| `gke_cluster_name` | `""` | **No** | Name of the target GKE Autopilot cluster. Leave empty to auto-discover a Services_GCP-managed cluster. |
| `namespace_name` | `""` | **No** | Kubernetes namespace in which the Gotify workload is deployed. Leave empty to auto-generate from application_name and tenant_id. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. (e.g., 'ClusterIP', 'NodePort', 'LoadBalancer') |
| `session_affinity` | `"None"` | Yes | Kubernetes Service session affinity. Use 'None' for stateless or 'ClientIP' to pin requests to the same pod. |
| `enable_multi_cluster_service` | `false` | Yes | Registers the service with GKE Multi Cluster Services for cross-cluster routing. Not shown in the form: this setting has no effect; the app runs in one cluster. |
| `configure_service_mesh` | `false` | **No** | Injects Anthos Service Mesh (Istio) sidecar proxies into the pod. |
| `termination_grace_period_seconds` | `30` | Yes | Seconds Kubernetes waits for the pod to terminate before force-killing. (e.g., 30) |
| `deployment_timeout` | `1800` | Yes | Maximum seconds to wait for the GKE deployment to reach a healthy state before reporting failure. (e.g., 600) |
| `network_tags` | `[]` | Yes | GCE network tags applied to GKE nodes in the cluster. Used for firewall rules. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_network_segmentation` | `false` | **No** | Applies Kubernetes NetworkPolicy rules to restrict pod-to-pod traffic within the namespace. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

On Gotify's form this group mixes two things other modules split: the environment and secret
settings (the first five rows) and the Kubernetes backend settings (the rest).

#### Step 1 — Configure

Create the secret first (a reference to a missing secret fails the deployment). Pin the replica
to your region — RAD-managed projects refuse globally replicated secrets:

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Then in **Update**:

```hcl
environment_variables = {
  GOTIFY_REGISTRATION = "false"               # a Gotify setting: no self-registration
  LAB_SELF_URL        = "$(GKE_SERVICE_URL)"  # sentinel replaced with the service URL
  LAB_API_TOKEN       = "not-really-secret"   # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"             # env name -> Secret Manager secret name
}                                             # single underscores: the sync rejects "__"
secret_propagation_delay         = 45
enable_network_segmentation      = true       # default-deny with explicit allow rules
termination_grace_period_seconds = 60         # let open streams close cleanly
deployment_timeout               = 2400
```

Do **not** set `GOTIFY_DATABASE_*` or `GOTIFY_SERVER_PORT` here: the start-up script exports them
from the platform's `DB_*` variables on every boot, so your values would be overwritten.

#### Step 2 — Apply

**Update** (warning: `enable_network_segmentation` is not update-safe). The secret is added to the
SecretSync, one NetworkPolicy is created, and the pod template changes, so `$SERVICE-0` is
replaced. 5–10 minutes.

#### Step 3 — Verify

```bash
# How each variable is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^(LAB_|GOTIFY_REGISTRATION)"
# GOTIFY_REGISTRATION  false
# LAB_SELF_URL         https://<a-b-c-d>.nip.io
# LAB_API_KEY          <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN        <PREFIX>-explicit-secrets   (moved out of plain text)
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'printenv LAB_API_KEY'   # lab-secret-value

# The NetworkPolicy, and Gotify still reaching Cloud SQL through it
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40
curl -s "$URL/health"; echo                                  # {"health":"green","database":"green"}
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.terminationGracePeriodSeconds}{"\n"}'   # 60
```

A pod that is `2/2 Running` is itself evidence: an unresolvable `secretKeyRef` keeps a pod from
starting, and `/health` reports `"database":"green"` only when Gotify's own connection works.
*Secret delivery verified on `App_GKE` (Group 5); the
NetworkPolicy with a PostgreSQL app behind it on `Odoo_GKE` (Group 6); not re-run on Gotify.*

#### Explore further

- Start a throwaway pod in another namespace and try to reach Gotify directly — it should time
  out: `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/health`.
- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`):
  the Kubernetes Secret follows in about two minutes, but the running process keeps the old
  value until `kubectl rollout restart "$WL" -n "$NS"`.

#### Watch out for

- **Never override `GOTIFY_DEFAULTUSER_PASS`** with a plain variable: it is the module's generated
  admin password, and Gotify applies it only at first database initialisation anyway.
- `secret_rotation_period` only schedules Secret Manager rotation **notifications**; it rotates
  nothing.
- `deployment_strategy` applies only to a Deployment. Gotify runs as a StatefulSet, which uses
  `stateful_update_strategy` (Lab 7) instead, so setting it here changes nothing. (Its description
  says it is never referenced; the foundation does read it for Deployments.)
- `network_tags` is computed by the foundation but no resource reads it, so it changes nothing.
- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app — a new namespace means a new StatefulSet and a **new, empty PVC**, so uploaded images do not
  follow. Pin them only to the values you see today (`$CLUSTER`, `$NS`).
- `service_type` is not used while the Gateway is on (the Service is `ClusterIP`); it matters only
  with `enable_custom_domain = false`.
- Turning on `configure_service_mesh` or `enable_multi_cluster_service` without the platform
  feature behind it fails the apply or does nothing useful.

#### Revert

```hcl
environment_variables            = {}
secret_environment_variables     = {}
secret_propagation_delay         = 30
enable_network_segmentation      = false
termination_grace_period_seconds = 30
deployment_timeout               = 1800
```

Then delete the lab secret: `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** prove that Gotify's uploaded images survive a pod replacement on the per-pod disk the baseline already has, tune the StatefulSet, and move the nightly backup.

**You will:** upload an application image and read it back after deleting the pod · read the StatefulSet's disk, class and policies · change the backup schedule and retention (they sit in this group on Gotify's form).
**Time:** 30 min · **Cost:** the baseline's 10 GiB HDD disk (already there) · **Prerequisites / external setup:** Task 2's `ADMIN_PW` and `APP_TOKEN`.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated database backup job. Leave empty to disable. (e.g., '0 2 * * *' for daily at 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7, 30) |
| `stateful_pvc_enabled` | `true` | **No** | Mounts a real block PersistentVolume at stateful_pvc_mount_path (/app/data). Must stay TRUE: Gotify writes uploaded application images and plugins to that directory, and with no volume they live on the container's ephemeral layer and are destroyed by any restart or rescheduling. Confirmed live 2026-09-12: an application image uploaded via POST /application/1/image landed at /app/data/images/&lt;name>.png and df reported that path as 'overlay' on '/' -- the ephemeral container filesystem. After replacing the pod the Postgres application row still carried image=image/&lt;name>.png while GET of that URL returned 404 and /app/data/images was EMPTY. The database keeps the reference and the blob is gone, so the UI shows a BROKEN IMAGE rather than an error, on every restart. Requires workload_type to be null so App_GKE resolves the workload to a StatefulSet; setting workload_type = 'Deployment' alongside this fails at plan time. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet. Only used when stateful_pvc_enabled is true. (e.g., '20Gi') |
| `stateful_pvc_mount_path` | `"/app/data"` | **No** | Filesystem path inside each pod container where the per-pod PVC is mounted. Must be /app/data: that is Gotify's data directory, holding uploaded application images (/app/data/images) and plugins (/app/data/plugins). The earlier default '/data' is a path that DOES NOT EXIST in the gotify/server image at all, so enabling the PVC mounted a volume nothing ever wrote to while the real data stayed on the ephemeral layer -- an operator who spotted the data loss and turned the PVC on would have gained nothing. Confirmed live 2026-09-12: an application image uploaded via POST /application/1/image landed at /app/data/images/&lt;name>.png and df reported that path as 'overlay' on '/' -- the ephemeral container filesystem. After replacing the pod the Postgres application row still carried image=image/&lt;name>.png while GET of that URL returned 404 and /app/data/images was EMPTY. The database keeps the reference and the blob is gone, so the UI shows a BROKEN IMAGE rather than an error, on every restart. |
| `stateful_pvc_storage_class` | `"rad-hdd-rwo"` | **No** | StorageClass for the per-pod PVC. Defaults to rad-hdd-rwo (pd-standard, HDD; a class the module makes, because a disk of GKE's own 'standard' class cannot take the snapshot the backup needs) rather than standard-rwo (Balanced PD, SSD): Gotify stores a handful of small PNGs and plugin files, the regional SSD_TOTAL_GB quota is tight (~500GB on lab projects against ~4TB for HDD), and scaling to zero KEEPS the PVC. HDD is still a real block device. |
| `stateful_headless_service` | `null` | **No** | Creates a headless Kubernetes Service alongside the StatefulSet. |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created, updated, and deleted in the StatefulSet. (e.g., 'OrderedReady' or 'Parallel') |
| `stateful_update_strategy` | `null` | Yes | Update Strategy for StatefulSet. 'RollingUpdate' vs 'OnDelete'. |
| `stateful_fs_group` | `0` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Set to 0 to leave fsGroup unset. |

**What applies here.** Unlike most modules, Gotify starts as a StatefulSet: `stateful_pvc_enabled`
defaults to `true` and the disk is mounted at **`/app/data`**, where Gotify keeps uploaded
application images (`/app/data/images`) and plugins (`/app/data/plugins`). Turning the PVC off
puts that directory back on the container layer, which loses every upload on the next restart —
the defect fixed in the test record. `backup_schedule` and `backup_retention_days` sit in this
group on Gotify's form but drive the backup: the CronJob `$SERVICE-files-export`, which backs up
the database and then this disk (see Lab 17).

#### Step 1 — Configure

The persistence test needs no change. To exercise the settings that are safe on a running
StatefulSet:

```hcl
stateful_pvc_size              = "10Gi"       # keep: a resize is not applied to an existing disk
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
backup_schedule                = "30 4 * * *" # export daily at 04:30 UTC
backup_retention_days          = 21          # how long the backup job keeps its archives
```

#### Step 2 — Apply

**Update**. The StatefulSet and the backup CronJobs are updated in place with the backup job's retention setting; nothing is replaced. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get sts,pvc -n "$NS"                       # sts/$SERVICE 1/1; data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /app/data      # a block device, not overlay
kubectl get cronjob "$SERVICE-files-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'       # 30 4 * * *
kubectl get cronjob "$SERVICE-db-export" -n "$NS"                                               # SUSPEND True
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Persistence: upload an image for the application you created in Task 2, replace the pod, read it back
APP_ID=$(curl -s -u "admin:$ADMIN_PW" "$URL/application" | python3 -c 'import sys,json; print([a["id"] for a in json.load(sys.stdin) if a["name"]=="lab-app"][0])')
curl -s -o /tmp/lab.png "https://www.gstatic.com/images/branding/product/1x/googleg_32dp.png"
IMG=$(curl -s -u "admin:$ADMIN_PW" -F "file=@/tmp/lab.png" "$URL/application/$APP_ID/image" \
  | python3 -c 'import sys,json; print(json.load(sys.stdin)["image"])')
curl -s -o /dev/null -w "%{http_code}\n" "$URL/$IMG"                  # 200
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
curl -s -o /dev/null -w "%{http_code}\n" "$URL/$IMG"                  # still 200
```

*Measured on Gotify in the 2026-09-12 test record:
before the fix `/app/data` was `overlay` and the image returned 404 after a pod replacement; after
it, `/app/data` was `/dev/nvme0n2 ext4` on a Bound 10Gi `standard` PVC and the image returned 200
(69 bytes). The schedule and retention settings are verified on `App_GKE`
(Group 17).*

#### Explore further

- Set `workload_type = "Deployment"` while the PVC is on: the plan fails, naming both settings.
- Set `stateful_pvc_mount_path = "/data"` in a scratch deployment and repeat the upload test:
  the disk mounts, nothing writes to it, and the image is gone after a pod replacement — the
  wrong-path failure the baseline fixed. Do not try it on a deployment whose images you keep.
- Raise `min_instance_count` to 2 (Lab 4): `$SERVICE-1` gets its **own** disk
  `data-$SERVICE-1`, so images uploaded through one pod are missing on the other.

#### Watch out for

- `stateful_pvc_enabled` and `stateful_headless_service` are not update-safe; turning the PVC off
  replaces the StatefulSet with a Deployment and puts `/app/data` on the container layer.
- `stateful_fs_group` defaults to `0` (unset): the Gotify process runs as root in this image
  (the wrapper sets `USER root`), so it can write the disk without an fsGroup. It is create-time
  only on a StatefulSet.
- Changing `stateful_pvc_storage_class` or `stateful_pvc_size` later affects only **new** PVCs;
  the existing disk keeps its class and size with no plan diff.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a
  provider bug). The change has usually landed: run **Update** again unchanged.
- Deleting the deployment does not delete the PVC with the StatefulSet; see Task 6.

#### Revert

```hcl
stateful_pod_management_policy = null
stateful_update_strategy       = null
backup_schedule                = "0 2 * * *"
backup_retention_days          = 7
```

The uploaded image stays on the disk; delete the application in the Gotify UI to remove it.

---

### Lab 8 — Resource Quota (Group 8)

> **Objective:** Cap the total CPU, memory and object counts the namespace may use, sized so normal rollouts still fit.

**You will:** create a ResourceQuota with headroom · read live usage against it · see the plan reject a bare-integer memory value.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Creates a Kubernetes ResourceQuota in the application namespace. |
| `quota_cpu_requests` | `""` | Yes | Total CPU requests allowed across all pods in the namespace. Leave empty for no quota. (e.g., '4', '4000m') |
| `quota_cpu_limits` | `""` | Yes | Total CPU limits allowed across all pods in the namespace. Leave empty for no quota. (e.g., '8', '8000m') |
| `quota_memory_requests` | `""` | Yes | Total memory requests allowed across all pods in the namespace. Must use binary unit suffixes (e.g., '4Gi', '8192Mi'). |
| `quota_memory_limits` | `""` | Yes | Total memory limits allowed across all pods in the namespace. Must use binary unit suffixes (e.g., '8Gi', '16384Mi'). |

#### Step 1 — Configure

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
quota_max_pods        = "20"
quota_max_services    = "10"
quota_max_pvcs        = "5"
```

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; pods are unaffected. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Expected: `Used` shows the running pod(s) — app plus proxy sidecar — well under `Hard`.

*Verified on `App_GKE`, Group 8; not re-run on Gotify.*

#### Explore further

- Set `quota_memory_requests = "8"`: the plan fails on variable validation before anything changes.
- Squeeze the quota to just above current usage (e.g. `quota_cpu_requests` equal to the used value) and do a version bump or `kubectl rollout restart "$WL" -n "$NS"`. With a RollingUpdate strategy the surge pod is refused (`kubectl get events -n "$NS" | grep -i quota` shows `exceeded quota`); this is why the lab sizes the quota at about twice the steady state.

#### Watch out for

- The quota counts **every** pod in the namespace, including init Jobs, the backup CronJob, and additional services (Lab 11). Size for the peak, not the steady state.
- A quota that fits exactly the running set deadlocks rolling updates.

#### Revert

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Reliability (Group 9)

> **Objective:** Keep the app serving through voluntary disruptions such as Autopilot node upgrades, and spread replicas across failure domains.

**You will:** run two replicas with a PDB that allows exactly one eviction · add topology spread constraints and see them on the pod spec · learn which PDB values block drains forever.
**Time:** 20 min · **Cost:** a second pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket against the application database after provisioning. |
| `custom_sql_scripts_bucket` | `""` | Yes | Name of the GCS bucket containing the SQL scripts. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket for SQL scripts. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_use_root` | `false` | Yes | Executes the custom SQL scripts as the root database user. |
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget (PDB) that limits how many pods can be simultaneously unavailable during voluntary disruptions. |
| `pdb_min_available` | `"1"` | Yes | Minimum number or percentage of pods that must remain available during voluntary disruptions. (e.g., '1', '50%') |
| `enable_topology_spread` | `false` | Yes | Adds Kubernetes TopologySpreadConstraints to distribute pods evenly across GKE node zones. |
| `topology_spread_strict` | `false` | Yes | Controls the whenUnsatisfiable behaviour of the topology spread constraint. When true, pods are rejected if the spread constraint cannot be satisfied. |

#### Step 1 — Configure

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
enable_topology_spread       = true
topology_spread_strict       = false  # safe with few replicas/zones
```

#### Step 2 — Apply

**Update**. The PDB is updated, the pod template gains the spread constraints (a rollout), and the HPA scales to 2. ~5–10 minutes. On a StatefulSet (if you kept Lab 7) you may see the provider's "Missing Resource Identity" error — re-run **Update**.

#### Step 3 — Verify

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

*Verified on `App_GKE`, Group 9; not re-run on Gotify.*

#### Explore further

- Set `pdb_min_available = "50%"` with `min_instance_count = 1`: `ALLOWED DISRUPTIONS` is `0` — 50% of one replica rounds up to one, so a single pod can never be evicted voluntarily.
- Set `pdb_min_available = "5"` with `max_instance_count = 5`: the plan fails — a PDB requiring every replica would block node drains permanently.
- `topology_spread_strict = true` with two replicas usually still schedules on Autopilot; with more replicas than zones, watch for `FailedScheduling` events.

#### Watch out for

- A PDB whose minimum equals the replica count blocks every drain and GKE upgrade. Keep a margin.
- `pdb_min_available = "1"` on a single replica allows zero disruptions; that is why the module
  skips the PDB when `max_instance_count` is 1 — Gotify's default. Two Gotify pods are for this
  exercise only (Lab 4 explains why Gotify should run one).

#### Part B — Custom SQL scripts

Gotify's form puts the four custom-SQL settings in this group. They run your own `.sql` files, in
filename order, against Gotify's PostgreSQL database in the Job `$SERVICE-custom-sql-scripts`.

```bash
export SQL_BUCKET="<your-bucket>"            # globally unique
gcloud storage buckets create "gs://$SQL_BUCKET" --project="$PROJECT" --location="$REGION" --uniform-bucket-level-access
printf 'CREATE TABLE IF NOT EXISTS lab_order_check (id int);\n' > 01-create.sql
printf 'INSERT INTO lab_order_check VALUES (1);\n' > 02-insert.sql
gcloud storage cp 01-create.sql 02-insert.sql "gs://$SQL_BUCKET/sql/"
```

```hcl
enable_custom_sql_scripts   = true
custom_sql_scripts_bucket   = "<your-bucket>"
custom_sql_scripts_path     = "sql"      # every .sql under sql/, sorted by name
custom_sql_scripts_use_root = false      # run as Gotify's own database user
```

```bash
kubectl logs -n "$NS" job/"$SERVICE"-custom-sql-scripts --all-containers   # 01-create.sql -> CREATE TABLE / 02-insert.sql -> INSERT 0 1
kubectl get job "$SERVICE-custom-sql-scripts" -n "$NS"                     # COMPLETIONS 1/1
```

*Verified on `Odoo_GKE` (Group 18); not re-run on Gotify.* Keep
your own tables out of Gotify's schema names; Gotify's auto-migration owns the tables it creates.
`enable_custom_sql_scripts` is not update-safe, and an empty `custom_sql_scripts_path` is refused
at plan time.

#### Revert

```hcl
min_instance_count        = 1
max_instance_count        = 1
pdb_min_available         = "1"
enable_topology_spread    = false
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

Then delete the staged bucket: `gcloud storage rm -r "gs://$SQL_BUCKET"`.

---

### Lab 10 — Observability (Group 10)

> **Objective:** Tune the probes that decide when a pod is started, alive and ready, and add synthetic and metric-based monitoring.

**You will:** set probe timings and see them on the live pod · create an uptime check against the default `nip.io` host · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Liveness Probe config. Gotify exposes /health for health checks. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup Probe config. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime Check config. Example: &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |

#### Step 1 — Configure

```hcl
startup_probe_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/health"
  initial_delay_seconds = 5
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 12      # up to ~100 s for a slow start
}
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/health"    # must return a literal 200
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/"           # a real page, not the probe path
  check_interval = "60s"         # note the field name: check_interval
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

**Update**. The pod template changes (a rollout), an uptime check and an alert policy are created. ~5–8 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 5,  timeoutSeconds 4, periodSeconds 8,  failureThreshold 12

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions.

*Verified on `App_GKE`, Group 10; not re-run on Gotify.*

#### Explore further

- Change `uptime_check_config.path` to `/health`: it is a good uptime target for Gotify because it also reports the database (`"database":"green"`).
- Break the liveness probe on purpose (`path = "/nope"`): the app returns 404, kubelet restarts the container every `failure_threshold × period_seconds`, and `kubectl get pods` shows restarts climbing. Revert promptly.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host: a LoadBalancer Service with `reserve_static_ip = true` (probed as `<ip>.nip.io` over HTTP), a custom domain, or the Gateway with `enable_custom_domain = true`. On an ephemeral IP or a ClusterIP service the check is silently skipped.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error and the default is used. Check spelling.
- A probe path that returns 3xx or 204 keeps kubelet happy but fails the Gateway health check (which needs a literal 200). Gotify's `/health` returns 200; keep it.
- **On Gotify, `health_check_config` and `startup_probe_config` are the live settings.** The
  wrapper maps `health_check_config` into the liveness probe (which the foundation also uses for
  readiness and the Gateway health check) and `startup_probe_config` into the startup probe.
  Gotify_GKE declares no `liveness_probe` variable. Its Cloud Run sibling is the other way round,
  so an edit copied from that module would change nothing here.
- Gotify's start-up script waits up to 60 s for the database before starting; keep the startup
  budget (`failure_threshold × period_seconds`) above that.

#### Revert

```hcl
startup_probe_config = { enabled = true, path = "/health" }
health_check_config  = { enabled = true, path = "/health" }
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** add an ordered chain of init jobs (with an equal replacement of the default `db-init`) · add a CronJob and run it on demand · add an `nginx` sibling and call it from inside the app container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Init Jobs. Kubernetes Jobs to run before app starts. Gotify initialises its schema automatically at startup; this list is used for the db-init job that pre-creates the database and user. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | Scheduled cluster tasks. (e.g., '0 2 * * *') |
| `additional_services` | `[]` | **No** | Sidecar or helper GKE services. Removing an entry that has a persistent_volume deletes that disk with its data. |

#### Step 1 — Configure

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    image            = "postgres:15-alpine"
    script_path      = "../Gotify_Common/scripts/create-db-and-user.sh"
    secret_env_vars  = { DB_PASSWORD = "DB_PASSWORD", ROOT_PASSWORD = "ROOT_PASSWORD" }
    timeout_seconds  = 600
    execute_on_apply = true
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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- bash -c \
  'h=${NGINX_URL#http://}; h=${h%%:*}; exec 3<>/dev/tcp/$h/80; printf "GET / HTTP/1.0\r\nHost: $h\r\n\r\n" >&3; head -1 <&3'
# HTTP/1.1 200 OK        (the Gotify image has bash but no python3 or curl)
```

*Verified on `App_GKE`, Group 11; not re-run on Gotify.*

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Jobs you list in `initialization_jobs` run **alongside** the built-in `db-init`. A job with the same name **replaces** the built-in one, so it must do the same work. The `script_path` must point at Gotify's script **relative to the foundation module** (`../Gotify_Common/scripts/create-db-and-user.sh`): a bare `scripts/…` path resolves inside App_GKE and the plan fails on a missing file (*code only*).
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods count towards a ResourceQuota (Lab 8) and are billed like any pod.
- Delete manual test Jobs you create (`kubectl delete job lab-cron-manual -n "$NS"`); the module does not manage them.

#### Revert

```hcl
initialization_jobs = []          # back to Gotify's built-in db-init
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
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger that automatically builds and deploys the application when code is pushed to the configured GitHub repository. |
| `github_repository_url` | `""` | Yes | `https://github.com/ORG/REPO`. |
| `github_token` | `""` | Yes | GitHub Personal Access Token (PAT) used to authenticate Cloud Build to the GitHub repository. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. Preferred for organisation-level repositories. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced configuration for the Cloud Build trigger. Only used when enable_cicd_trigger is true. |
| `enable_cloud_deploy` | `false` | **No** | Switches the CI/CD pipeline to a managed Google Cloud Deploy pipeline. Requires enable_cicd_trigger to be true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Cloud Deploy Stages. Defines promotion pipeline. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image for Binary Authorization. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the cluster checks them and the project's policy requires attestations. Both are set in Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Step 1 — Configure

```hcl
enable_binary_authorization = true
```

#### Step 2 — Apply

**Update** (the form warns: not update-safe). Expect the attestor, note and KMS signing key to be created or reused, and the image to be signed. The project policy stays as it is. ~5–8 minutes.

#### Step 3 — Verify

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations **and** the cluster checks images. Both are set in `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), and then they count for every pod in the cluster.

*Verified on `App_GKE`, Group 12; not re-run on Gotify.*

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

- A policy that requires attestations (`REQUIRE_ATTESTATION`, set in `Services_GCP`) refuses every image that has not been signed by each attestor in the policy, rollbacks included. `Services_GCP` has an attestor of its own, so this app's image is refused until that one has signed it too. Only try this in a throwaway project, and check `kubectl get events -n "$NS"` for `image policy webhook` denials.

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

> **Objective:** understand why Gotify keeps `/app/data` on a per-pod disk rather than the shared NFS share, and what moving it would take.

**You will:** see the plan refuse NFS and the PVC on the same path · read what the NFS path would give you · learn when NFS would be the right choice.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod. |
| `nfs_mount_path` | `"/app/data"` | **No** | Filesystem path inside the container where the NFS volume is mounted, when enable_nfs is used instead of the block PVC. Must be /app/data -- Gotify's data directory. The earlier generic default '/mnt/nfs' is a path Gotify never writes to. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. The deployment ID is appended to ensure uniqueness. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**What applies here.** `enable_nfs` defaults to `false`, and `nfs_mount_path` defaults to the same
`/app/data` as the PVC, so that whichever mechanism you choose mounts the directory Gotify actually
writes. Only one of them can own that path. The baseline uses the PVC; NFS is the alternative for
Gotify's Cloud Run sibling, which has no block device. Gotify does not use Redis, so nothing else
depends on the NFS share here.

#### Step 1 — Configure

Submit this and read the plan error:

```hcl
enable_nfs = true          # while stateful_pvc_enabled = true and both mount /app/data
```

#### Step 2 — Apply

**Update**. The plan fails with *"enable_nfs and stateful_pvc_enabled are both true and both mount
/app/data. A container cannot mount two volumes at one path."* Nothing changes.

#### Step 3 — Verify

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /app/data   <the PVC volume>      (no NFS volume)
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # both empty
```

*The guard is in the foundation's validation (`App_GKE/validation.tf`); the NFS mount and its
write–restart–read are verified on `App_GKE` (Group 13); not re-run on Gotify.*

#### Explore further

- To move `/app/data` to NFS you would set `stateful_pvc_enabled = false` and `enable_nfs = true`
  together. That replaces the StatefulSet with a Deployment (strategy inferred `Recreate`, so two
  pods never share the files) and mounts an **empty** share — copy `/app/data` across first or the
  existing images are lost. There is no reason to do this on GKE; it is documented for symmetry
  with the Cloud Run variant (*code only*).
- `nfs_instance_name` pins a specific NFS VM instead of auto-discovering the Services_GCP one;
  `nfs_volume_name` and `nfs_instance_base_name` only rename things.

#### Watch out for

- Mount whichever volume you use **at `/app/data`**. A mount anywhere else gives a healthy, empty
  volume while the images stay on the container layer — only a write–restart–read proves it.

#### Revert

Nothing to revert: the failed plan changed nothing (`enable_nfs = false`).

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an application bucket, mount it into the pod with the GCS Fuse CSI driver, write to it as the non-root app user, and encrypt it with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` with ownership mount options · write a file from the pod and find it in the bucket · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | Cloud Storage bucket configurations. Gotify does not require file storage; leave as default unless you need additional buckets. |
| `gcs_volumes` | `[]` | **No** | GCS Fuse Volumes. Mounts GCS buckets via CSI. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and grants the GCS service account the Cloud KMS encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, creates an Artifact Registry KMS key and enables at-rest encryption of container images. |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion from Artifact Registry. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

#### Step 1 — Configure

```hcl
create_cloud_storage = true
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets
  versioning_enabled = true
}]
gcs_volumes = [{
  name       = "assets"                # matches name_suffix, so bucket_name is derived
  mount_path = "/srv/gcs"
  readonly   = false
  # mount_options REPLACES the defaults, so restate them; uid/gid make the mount
  # make the mount writable regardless of the process user
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=0", "gid=0", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Step 2 — Apply

**Update** (warning: `storage_buckets` and `manage_storage_kms_iam` are not update-safe). A bucket and possibly a KMS key are created, and the pod is recreated with the Fuse sidecar. ~8 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

The write must reach the **bucket**, not just succeed in the container — the last command proves it.

*Verified on `App_GKE`, Group 14; not re-run on Gotify.*

#### Explore further

- Gotify itself does not read this bucket; the mount only demonstrates delivery. Do **not** mount a bucket at `/app/data`: the PVC owns that path (a plan-time check refuses the clash), and Gotify's uploads belong on a block disk.
- Upload a file from your shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) and list it from the pod after the stat cache expires (60 s).
- Note the backup bucket `gcs-$SERVICE-backups` (Lab 17) is created regardless of `storage_buckets`.

#### Watch out for

- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an entry deletes the bucket **with its contents**.
- `mount_options` replaces the default list — always restate `implicit-dirs` and the cache TTLs.
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a Services_GCP foundation, whose shared registry owns its own policy.
- A GCS mount path must not equal the PVC mount path (plan-time check).

#### Revert

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** Point the app at a Redis server and understand exactly which variables the module injects, with and without a password.

**You will:** change the Redis port · set `redis_auth` and see `REDIS_URL` disappear and `REDIS_AUTH` appear as a secret.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none. Gotify does not use Redis, so this lab only inspects what the foundation injects.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Injects `REDIS_HOST`, `REDIS_PORT` and (without a password) `REDIS_URL`. Requires a host: `redis_host`, or NFS (plan-time check). Set `false` for apps that do not use Redis. |
| `redis_host` | `""` | Yes | Redis host; empty = the NFS server's IP (Redis is co-hosted on the Services_GCP NFS VM). |
| `redis_port` | `"6379"` | Yes | Port; validated as a number at plan time. |

#### Step 1 — Configure

```hcl
enable_redis = true
redis_host   = "10.0.0.10"                 # any address: Gotify never connects to it
redis_port   = "6380"                      # visible change in the pod env
```

Gotify has no NFS share by default, so `enable_redis = true` **without** `redis_host` fails the
plan — the default Redis host is the NFS server. Try that first to see the guard.

#### Step 2 — Apply

**Update**. The explicit-secrets Secret is updated and the pod rolls. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.0.0.10
# REDIS_PORT  6380
# REDIS_URL   redis://10.0.0.10:6380
```

The baseline had none of these. `redis_auth` is not on Gotify's form: the variable is declared
(hidden, Group 0) but the wrapper does not pass it to the foundation, so setting it changes
nothing here.

*Verified on `App_GKE`, Group 15; not re-run on Gotify.*

#### Explore further

- Set `enable_redis = false`: all `REDIS_*` variables disappear. This is the right setting for apps that do not use Redis.
- Point `redis_host` at a Memorystore instance's private IP (`gcloud redis instances list --region="$REGION"`) for a managed Redis.

#### Watch out for

- Gotify ignores every `REDIS_*` variable. Leave `enable_redis = false` in real deployments.
- Pointing `redis_host` at a non-existent address deploys fine and fails only inside the app. With network segmentation (Lab 6) on, the NetworkPolicy allows egress to the configured Redis host.

#### Revert

```hcl
enable_redis = false
redis_host   = ""
redis_port   = "6379"
```

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** extend Gotify's PostgreSQL database with an extension, expose its connection under extra environment-variable names, and run a real password rotation that Gotify survives.

**You will:** install `pg_trgm` · add `LAB_DB_*` aliases · enable automatic rotation, run one rotation end to end and restart Gotify onto the new password.
**Time:** 40 min · **Cost:** small (a Cloud Run job and an Eventarc trigger for rotation) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES"` | **No** | Cloud SQL database engine to provision. Gotify requires PostgreSQL. (e.g., 'POSTGRES_15') |
| `application_database_name` | `"gotify"` | Yes | Name of the database to create within the Cloud SQL instance. (e.g., 'gotify') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"gotify"` | Yes | Username of the database user created for the application. (e.g., 'gotify') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length in characters of the randomly generated database user password. Valid range: 16–64 characters. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database. (e.g., ['uuid-ossp', 'pg_trgm']) |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins. Not applicable to Gotify (PostgreSQL only). |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins. Not applicable to Gotify (PostgreSQL only). |
| `enable_auto_password_rotation` | `false` | Yes | Enables automatic rotation of the database user password. |
| `rotation_propagation_delay_sec` | `90` | Yes | Time in seconds to wait after a new database password is written to Secret Manager before restarting GKE pods. (e.g., 90) |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What applies here.** Gotify connects with the platform's `DB_HOST`, `DB_PORT`, `DB_USER`,
`DB_PASSWORD` and `DB_NAME`, which its start-up script turns into `GOTIFY_DATABASE_CONNECTION` on
every boot, so the aliases below are extra copies that Gotify itself does not read.
`application_database_name` and `application_database_user` change nothing: the database and user
are always named after the service.

#### Step 1 — Configure

```hcl
database_type                  = "POSTGRES"
enable_postgres_extensions     = true
postgres_extensions            = ["pg_trgm"]
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
db_host_env_var_name           = "LAB_DB_HOST"
db_port_env_var_name           = "LAB_DB_PORT"
db_user_env_var_name           = "LAB_DB_USER"
db_password_env_var_name       = "LAB_DB_PASSWORD"
db_name_env_var_name           = "LAB_DB_NAME"
```

#### Step 2 — Apply

Creates the extensions job, the rotation job `<service>-pw-rotator`, the Eventarc trigger
`<service>-pw-rot-trigger`, and replaces `$SERVICE-0` with the alias variables. 8–15 minutes.

#### Step 3 — Verify

```bash
# The extensions job's log names what it installed
kubectl get jobs -n "$NS" | grep -i ext
kubectl logs -n "$NS" job/"$(kubectl get jobs -n "$NS" -o name | grep -i ext | head -1 | cut -d/ -f2)" --all-containers | tail -5
# Aliases equal the standard variables
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo "$DB_HOST=$LAB_DB_HOST $DB_NAME=$LAB_DB_NAME $DB_USER=$LAB_DB_USER"'
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

The Gotify image has no `psql`, so read the extension from the job log rather than from inside
the pod. Now run one rotation end to end:

```bash
DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)" \
  | grep -v -e admin-password -e github -e rotation | head -1)
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The Kubernetes Secret follows within ~2 minutes; then restart Gotify so it reads the new password
sleep 150
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s "$URL/health"; echo                       # {"health":"green","database":"green"}
```

The start-up script rebuilds `GOTIFY_DATABASE_CONNECTION` from `DB_PASSWORD` on every boot, so
after the restart Gotify connects with the rotated password, and `/health` reports the database
green only when that connection works. *Extensions, aliases and rotation verified on `Odoo_GKE`
(Group 16); not re-run on Gotify.*

#### Explore further

- Watch the restart: `kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | head -10` shows the start-up
  script's `DB host`, `DB name` and `DB user` lines and `database endpoint ready after …s`.
- Try `postgres_extensions = ["not_a_real_ext"]` and read the extensions job's log to see the
  failure reported.

#### Watch out for

- **Restart after a rotation.** The running pod keeps the password it started with; once the old
  version is disabled, Gotify's new connections fail until the pod restarts. Nothing restarts it
  for you.
- **Do not change `database_password_length` on a running deployment.** It writes a new password
  to Secret Manager while the database keeps the old one, and the old version is destroyed;
  connections fail until the database setup job is re-run. Use rotation instead.
- `database_type = "NONE"` would leave Gotify with no database to connect to, and it also requires
  `enable_cloudsql_volume = false` (a plan-time rule). Gotify on this module needs PostgreSQL.
- `"POSTGRES"` here and `"POSTGRES_15"` in the Cloud Run variant are equivalent; both select
  PostgreSQL.
- The MySQL plugin settings have no effect on PostgreSQL.

#### Revert

`enable_postgres_extensions = false`, `postgres_extensions = []` (the installed extension stays in
the database — harmless), `enable_auto_password_rotation = false` (the job and trigger are deleted;
the current password stays valid), all five `db_*_env_var_name` back to `""`.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** See the scheduled backup of the database and the disk, take a backup on demand, and know how to restore one.

**You will:** run a backup now and find what it wrote in the backup bucket · see what a restore needs.
**Time:** 25 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:** none. A restore (Step 2) needs a second deployment. The export schedule and retention are Group 7 settings on Gotify's form (Lab 7).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_backup_import` | `false` | **No** | Runs the import Job `<SERVICE>-db-import`, restoring `backup_file` into an **empty** database. It refuses a database that already has tables. Requires a database and a `backup_file` (plan-time checks). |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to import. |
| `backup_format` | `"sql"` | Yes | Backup file format. (e.g., 'sql', 'tar', 'gz', 'auto') |

**What a backup holds.** Gotify keeps its records in PostgreSQL and its uploaded images and plugins
on a disk of its own (`/app/data`, Lab 7). A site like that has one schedule, the CronJob
`$SERVICE-files-export`. Each run first backs up the database (a job `$SERVICE-files-database`, made
from the `db-export` CronJob's template) and then takes a snapshot of the disk and archives it. The
two archives have the same name: `backups/backup-<time>.tar.gz` (the database) and
`disk-backups/backup-<time>.tar.gz` (the disk). The CronJob `$SERVICE-db-export` stays, suspended;
a job made from it by hand backs up the database only. The job removes its own archives older than
`backup_retention_days` after a new one is complete and keeps the newest three; a disk archive goes
when its database archive has gone. The [App_GKE guide](../modules/App_GKE.md), Group 17, has the
full description.

**A site made before the class changed.** A new Gotify site has a disk of the class `rad-hdd-rwo`
(Lab 7), which can take a snapshot, so its backup is the full pair. A site made before keeps its
`standard` disk: the class of a disk cannot be changed, and the module ignores the setting on an
existing site. There the run still backs up the database, and that archive is complete and can be
restored. Then the run ends failed, and its log names the cause and ends with "THE DISK IS NOT IN
IT". The images and plugins in `/app/data` of such a site are in no backup; the cure for the disk
is a new site.

#### Step 1 — Take a backup

Take a backup, and note its name:

```bash
kubectl get cronjob -n "$NS"          # …-files-export on the schedule; …-db-export with SUSPEND True
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-files-export -n "$NS"
kubectl wait --for=condition=Ready pod -l job-name=lab-export-now -n "$NS" --timeout=300s
kubectl logs -f -n "$NS" job/lab-export-now                  # follows the run to its end
kubectl get job lab-export-now -n "$NS"                      # Complete (Failed on an older site's `standard` disk)
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"    # backup-<time>.tar.gz: the database
gcloud storage ls "gs://gcs-$SERVICE-backups/disk-backups/"  # backup-<time>.tar.gz with the same time: the disk
```

*The backup of a database with its disk was run on Vaultwarden, not on Gotify; what this lab says about `files-export`, the failed disk part and the `files-import` step is read from the foundation's code.*

#### Step 2 — A restore, if you need one

A backup holds the database (users, applications, clients, messages) and, in a second archive of the
same name, the disk with the images and plugins. The database can only be restored into an **empty**
database, and the disk only onto an empty disk; on a site that already has data the import stops and
changes nothing. So restore into a new deployment, and keep the old one until you have checked the
result:

1. Create a second deployment with **another `application_name`**, the `application_version` of the old
   site and `deploy_application = false`. This makes the empty database and the backups bucket, but does
   not start Gotify.
2. Copy both archives of one run into the new deployment's bucket. `<NEW_SERVICE>` is the service name of
   the new deployment:

   ```bash
   gcloud storage cp "gs://gcs-$SERVICE-backups/backups/backup-<time>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/backups/"
   gcloud storage cp "gs://gcs-$SERVICE-backups/disk-backups/backup-<time>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/disk-backups/"
   ```

   If there is no disk archive (an older site with a `standard` disk), say on purpose that the disk is not
   restored, with an empty object of the same name:
   `echo -n | gcloud storage cp - "gs://gcs-<NEW_SERVICE>-backups/disk-backups/backup-<time>.none"`
3. Update the new deployment. The job `<NEW_SERVICE>-db-import` restores the database, and the pod's first
   step, `files-import`, restores the disk from the archive of the same name:

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "backups/backup-<time>.tar.gz"   # path inside the backups bucket
   backup_format        = "auto"
   ```

4. Sign in with an account of the **old** site, and check your applications and their images. The old
   site's passwords apply, the administrator's too; the password in the new site's secret does not.
5. Set `enable_backup_import = false` and update once more. The restored data stays.

*These steps are read from the code; the restore was not run on Gotify.*

#### Explore further

- Download the database archive (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) and look inside: Gotify's tables (`users`, `applications`, `clients`, `messages`, …) are all there. Uploaded application images are **not** in this file — they live on the PVC (Lab 7), and their archive is `disk-backups/backup-<time>.tar.gz`.
- Try `enable_backup_import = true` with `backup_file = ""`: the plan fails.

#### Watch out for

- An import never replaces the data of a running site: it stops with *"already has … tables, so the backup was not restored"*, and the update fails. Set `enable_backup_import = false` and update again.
- On a site made before the class changed (a `standard` disk) the images in `/app/data` are in no backup, and every nightly run ends failed and says so. Copy `/app/data` out yourself (`kubectl cp`) and move to a new site.
- The step `files-import` never unpacks over files: on a disk that is in use it stops with an error, and the pod does not start.
- If the disk archive is missing and there is no `.none` object, the pod does not start and the log of `files-import` says why.
- `backup_file` is a path inside the backups bucket, not a `gs://` URI.
- Delete your manual Job afterwards: `kubectl delete job lab-export-now -n "$NS"`.

#### Revert

Nothing to revert on this site: the backup changed no setting. If you made a second deployment for a
restore and no longer need it, delete it.

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** understand the Gateway API global load balancer Gotify is published through by default — its `nip.io` certificate, health check and static IP — and move it to your own domain.

**You will:** read back the Gateway the baseline already created · see its health check mirror Gotify's `/health` probe · add your own domain · learn what renaming the static IP and turning the Gateway off do.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** a global external Application Load Balancer and a global static IP · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_domain` | `true` | **No** | Provisions a Kubernetes Ingress resource to route traffic using the hostnames specified in application_domains. |
| `application_domains` | `[]` | **No** | Custom domain names to associate with the application Ingress. Only used when enable_custom_domain is true. (e.g., ['analytics.example.com']) |
| `reserve_static_ip` | `true` | Yes | Provisions a global static external IP address for the load balancer. Recommended for production deployments. |
| `static_ip_name` | `""` | **No** | Name for the static IP address. Leave empty to automatically generate. |

#### Step 1 — Configure

The baseline already has the Gateway on (`enable_custom_domain = true`, `application_domains = []`,
`reserve_static_ip = true`), so start with Step 3 to read it back. To add your own domain:

```hcl
enable_custom_domain = true
application_domains  = ["push.example.com"]   # your domain
reserve_static_ip    = true
```

#### Step 2 — Apply

**Update**. A Certificate Manager certificate for your domain is added to the Gateway's
certificate map; the Gateway IP does not change. After the apply, create an `A` record for the
domain pointing at the Gateway IP (`$GW_IP`). Gotify builds no absolute URLs from configuration,
so it serves whichever host you use; point your senders and clients at the host you keep.

#### Step 3 — Verify

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours

# The Gateway health check mirrors health_check_config
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s "https://$HOST/health"; echo         # {"health":"green","database":"green"}
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'   # https://<a-b-c-d>.nip.io
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports
`PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during
that window. *A Gateway backend HEALTHY on `/health` was observed on Gotify in the 2026-09-12
test record — including a transient 503 right after
the Deployment-to-StatefulSet swap, while the NEG re-attached, which cleared without a change.
Custom domains and static-IP renaming are verified on `App_GKE` (Group 19).*

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` shows `ClusterIP`
  with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as
  `ClusterIP`, so nothing reaches the pod around IAP or Cloud Armor.
- **Turn the Gateway off** (`enable_custom_domain = false`): the Gateway, certificate and global IP are deleted, a regional
  `$SERVICE-lb-ip` is reserved, and the Service becomes an L4 `LoadBalancer` on plain HTTP — so
  tokens then cross the internet unencrypted. Read the new address with
  `kubectl get svc "$SERVICE" -n "$NS"`. Turn it back on afterwards. *Code only on Gotify.*
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the
  Gateway — new IP, new `nip.io` host, new certificate. Every sender and client must be pointed at
  the new host.

#### Watch out for

- Switching the Gateway on or off changes the public address. Update DNS records and every
  Gotify client and sender accordingly.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no
  certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the
  Gateway IP.
- WebSocket streams pass through this load balancer and its backend timeout (`timeout_seconds`,
  Lab 4); long-idle streams through the Gateway have not been measured on Gotify.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []          # back to the nip.io host
static_ip_name       = ""
```

If you renamed the static IP, reverting re-addresses the Gateway again — re-read `HOST` and `URL`
(Task 1, step 4). Remove any DNS record you created.

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor (which activates the Gateway with a `nip.io` certificate even without Lab 19) · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
**Time:** 35 min (rule propagation ~5–10 min) · **Cost:** a Cloud Armor policy (monthly + per-rule charges) and the global load balancer · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Attaches a Cloud Armor security policy to the GKE Ingress backend. |
| `admin_ip_ranges` | `[]` | Yes | Admin CIDR ranges. IPs allowed for privileged access. (e.g., ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the GKE Ingress backend. Only applies when enable_custom_domain is true. |

#### Step 1 — Configure

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 5) is OFF
```

#### Step 2 — Apply

**Update** (warning: `enable_cloud_armor` is not update-safe). The Gateway is already active in the baseline, so the policy is attached to its backend. ~10 minutes.

#### Step 3 — Verify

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/health"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Enable CDN yourself (the module cannot), then confirm:

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

*Verified on `App_GKE`, Group 21; not re-run on Gotify.*

#### Explore further

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`; the XSS probe then returns 200, because priority 100 allows you before the WAF rules.

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- Armor protects only the Gateway. If you turn the Gateway off (Lab 19 *Explore further*), the L4 Service IP is not protected.
- **The rate-based rule counts every request, including senders.** A busy application posting many messages a minute from one IP can be banned (`429`); exempt known senders with `admin_ip_ranges`. *Code only on Gotify.*
- A CDN setting you add out-of-band is managed by GKE's Gateway controller, which may reset it when it reconciles the backend — re-check `enableCDN` after later updates.

#### Revert

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

The policy is detached and deleted; the Gateway stays, because `enable_custom_domain = true` keeps it.

---

### Lab 22 — VPC Service Controls & Audit Logging (Group 22)

> **Objective:** Turn on detailed Cloud Audit Logs for the project, and understand how the module builds — or honestly declines to build — a VPC Service Controls perimeter.

**You will:** enable data-access audit logs and read them back · request a VPC-SC perimeter in dry-run and read the module's own report of whether it was created.
**Time:** 15 min · **Cost:** increased Cloud Logging volume · **Prerequisites / external setup:** **[External setup required for VPC-SC]** the project must belong to an **organisation**, the deployer needs Access Context Manager admin at organisation scope, `admin_ip_ranges` must be non-empty, and a folder-nested project needs `organization_id`. In a RAD-managed project the VPC-SC fields are hidden. Audit logging needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Enforces VPC Service Controls perimeters around the GCP APIs used by this module. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. Auto-discovered when empty. (e.g., ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. |
| `organization_id` | `""` | Yes | GCP Organization ID for the VPC-SC Access Context Manager policy. Auto-discovered from the project when empty. |
| `enable_audit_logging` | `false` | **No** | Enables detailed Cloud Audit Logs for all supported GCP services in the project. |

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

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

kubectl rollout restart "$WL" -n "$NS"   # the restarted pod reads its secrets again, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

If you also requested VPC-SC, the apply log contains a warning when the perimeter is skipped, and the platform's outputs report `vpc_sc_enabled = false` with no perimeter name — the module states what happened rather than what you asked for. Where it is created: `gcloud access-context-manager perimeters list --policy=<policy-id>` and dry-run violations under `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

*Verified on `App_GKE`, Group 22; not re-run on Gotify.*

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
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Keep one replica.** Gotify's message bus is in-process and each StatefulSet pod has its own `/app/data` disk, so leave `min_instance_count = max_instance_count = 1`. Other modules **scale** by changing `min_instance_count` / `max_instance_count` and clicking **Update** on the deployment details page — the module owns the workload spec and the HPA, so scaling is a configuration change, not a manual `kubectl scale` (a manual edit is overridden by the HPA or the next apply). The HPA never scales below 1 replica, so `min_instance_count = 0` does not park the app; to free cluster capacity on a lab project, delete the deployment when you are done (Task 6).

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; a new image builds and `$SERVICE-0` is replaced (a short gap; the StatefulSet stops the old pod before starting the new one). Gotify runs its schema migration on start. The Gotify version is `GOTIFY_VERSION` in the wrapper image: `latest` is pinned to `2.9.1`; give a numeric tag such as `2.9.1` to choose another.

4. **Restart pods** to pick up rotated secrets or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, files-export, db-export (suspended), your cron jobs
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

7. **Inspect the database** — the shared instance uses private IP, so check it from Gotify's own
   view rather than connecting from your workstation:

   ```bash
   curl -s "$URL/health"; echo                  # "database":"green" means Gotify's own connection works
   # If the project has several database servers, this takes the first: compare it with
   # the site's output database_instance_name.
   INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

8. **Back up uploaded images.** The nightly backup holds the database and the `/app/data` disk
   (Lab 17). On a site made before the class changed (a `standard` disk) it holds the database
   only: the disk part fails and the run says so. Application images live on the PVC; copy them
   out when you need a copy of your own:

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- tar czf - -C /app/data images > gotify-images.tgz
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Gotify's request log and start-up lines
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="gotify"` for the app only, or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → Gotify - GKE Dashboard**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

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

  `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory (which reports `OOMKilled`). Check the probe path returns a literal 200 at the pod (Task 2, step 3).
- **Gotify restarts once at boot with `connection refused` on `127.0.0.1:5432`:** the start-up script waits up to 60 s for the proxy, so a restart now means the proxy took longer than that (or is failing); read `kubectl logs "$SERVICE-0" -c cloud-sql-proxy -n "$NS"`. Before the baseline fix this race restarted every pod once.
- **`/health` reports `"database":"red"` or Gotify logs `password authentication failed`:** confirm the `cloud-sql-proxy` sidecar is running (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), the `db-create`/`db-init` Jobs succeeded, and `$PREFIX-secrets` exists. With network segmentation on (Lab 6), check the NetworkPolicy's Cloud SQL rule. After a password rotation, restart the pod (Lab 16).
- **An application image shows as broken after a restart:** `/app/data` is not on the disk. Check `kubectl exec … -- df -h /app/data` shows a block device and `stateful_pvc_mount_path` is `/app/data` (Lab 7).
- **`401`/`403` from `/message` or `/stream`:** application tokens send (`/message`), client tokens subscribe (`/stream`); they are not interchangeable. With IAP on (Lab 5), every API call also needs a Google identity.
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. A Job that hits `job_active_deadline_seconds` reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (Lab 8; raise the quota or use binary memory suffixes), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **No external IP / `<pending>`:** `kubectl describe svc "$SERVICE" -n "$NS"`; an address quota (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) is exhausted — free unused addresses (`gcloud compute addresses list --filter="status=RESERVED"`).
- **Gateway returns 503 / 404 / no TLS:** wait 5–15 minutes after `PROGRAMMED` and up to an hour for the certificate. If it persists, test the health path at the pod — the Gateway health check needs a literal `200`, while kubelet accepts redirects. `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; trust the HTTP response through the LB.
- **A setting "applied" but nothing changed:** check the lab's *Watch out for* — `stateful_fs_group`, `service_annotations`/`service_labels` (create-time only), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, the registry retention settings (inert on a foundation), and misspelt object keys (dropped silently).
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
| Lab 6 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Baseline / Lab 7 | The PersistentVolumeClaim `data-$SERVICE-0` and its disk — Gotify's uploaded images | `kubectl get pvc -A \| grep "$SERVICE"`; delete it, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 4 / Lab 9 | Extra PVCs (`data-$SERVICE-1`…) if you scaled out | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Manual Jobs (`lab-cron-manual`, `lab-export-now`); the image you uploaded in Lab 7 | Removed with the namespace; delete earlier with `kubectl delete job … -n "$NS"` |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; disabled/unused keys cost little. Destroy key versions in **Security → Key Management** if required |
| Lab 9 | Your staged SQL bucket | `gcloud storage rm -r "gs://$SQL_BUCKET"` |
| Lab 19 | DNS `A` records for your own domain | Delete them at your DNS provider |
| Lab 5 | OAuth client and consent screen | **APIs & Services → Credentials** |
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


## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose and capabilities. Used for documentation and UI display. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Metadata only. |
| `credit_cost` | `75` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Metadata only. |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance to use. Leave empty to auto-discover. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance. |
| `resource_creator_identity` | see `variables.tf` | Yes | Creator SA. IAM bindings. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `network_name` | `""` | Yes | Name of the VPC network to use. Leave empty to auto-discover. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Strategy for choosing target cluster. Not referenced. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR range for the inline GKE subnet. Not referenced. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for the Binary Authorization policy. Not referenced. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values to inject directly into Kubernetes Secrets, bypassing Secret Manager data source reads. Not referenced. |
| `scripts_dir` | `""` | Yes | Path to the directory containing initialisation and utility scripts. Not referenced. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
| `prereq_subnet_cidr_override` | `""` | **No** | Inline VPC subnet override. Inline only. |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |
| `extra_service_ports` | `[]` | Yes | Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod. Mirrors the App_GKE variable to satisfy convention checks; declared but NOT forwarded by this module, so setting it has no effect here. Defaults to an empty list, which renders exactly the Service this module rendered before. |
| `prereq_gke_master_cidr_override` | `""` | **No** | Inline cluster control-plane `/28`. Inline only. |
| `job_active_deadline_seconds` | `3600` | Yes | Wall-clock budget for a Kubernetes Job, measured from JOB CREATION - not from pod start. On Autopilot that distinction matters: the cluster scales to zero, so the first job after an idle period waits for a node to be provisioned and that wait is deducted from this budget before any work begins. It is also a single budget shared across all backoff_limit retries. Declared here to mirror the Foundation; main.tf does not forward it, so App_GKE's own default applies - the same inert pattern as job_execution_wait_timeout. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Size and scale the workload with the HPA, choose VPA vs HPA, and learn which runtime settings take effect only at creation |
| Lab 5 — Identity-Aware Proxy | Require Google sign-in in front of the app with IAP |
| Lab 6 — GKE Backend & Cluster | Inject configuration and Secret Manager secrets into Gotify, shape the Kubernetes Service, and lock the namespace down with a NetworkPolicy without breaking the database or the stream |
| Lab 7 — StatefulSet / PVC | Prove Gotify's uploaded images survive a pod replacement on the default per-pod disk, tune the StatefulSet, and move the backup schedule |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work |
| Lab 9 — Reliability | See why Gotify gets no PodDisruptionBudget at one replica, read the spread settings, and run your own SQL scripts against its database |
| Lab 10 — Observability | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Understand why Gotify uses a per-pod disk rather than the shared NFS share, and what moving `/app/data` to NFS would take |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the Gotify pod with GCS Fuse, write to it, and encrypt it with CMEK |
| Lab 15 — Redis Cache | See which Redis variables the module injects (Gotify itself does not use Redis) and why the setting needs a host |
| Lab 16 — Database Backend | Add PostgreSQL extensions and connection aliases to Gotify's database and run a real password rotation that Gotify survives |
| Lab 17 — Backup & Maintenance | Take a backup on demand, see what it holds of the database and of the disk, and see what a restore needs |
| Lab 19 — Access & Networking | Read back the Gateway load balancer Gotify is published through by default (`nip.io` certificate, health check, static IP) and move it to your own domain |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
