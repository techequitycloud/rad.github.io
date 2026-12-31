---
title: "SparkyFitness on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy SparkyFitness on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# SparkyFitness on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/SparkyFitness_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the image
build and the first deploy; each feature lab 10–40 minutes; every lab end to end about 8–9 hours.

SparkyFitness is a self-hosted family food, fitness, water and health tracker: a Node.js API
server (`codewithcj/sparkyfitness_server`) on PostgreSQL, and a separate React frontend
(`codewithcj/sparkyfitness`) served by nginx. The **SparkyFitness on GKE Autopilot** module runs
them as **two Deployments** on the shared GKE Autopilot cluster:

- the **backend** is the module's main workload (`$SERVICE`, port 3010), with a Cloud SQL Auth
  Proxy sidecar to Cloud SQL for PostgreSQL 15. Its image is built by Cloud Build from a thin
  wrapper (`FROM codewithcj/sparkyfitness_server:<application_version>`) whose only change patches
  SSL into the app's three database connection pools — SSL is used only when the database host is
  not loopback, so on GKE, where the proxy listens on `127.0.0.1`, nothing changes;
- the **frontend** (`$SERVICE-frontend`, port 80) is a module-supplied sibling service running the
  prebuilt `codewithcj/sparkyfitness:<application_version>` image. It has **its own** external
  LoadBalancer Service on a reserved regional IP (`$SERVICE-frontend-ip`), and its nginx proxies
  `/api`, `/uploads`, `/mcp` and `/health-data` to the backend's in-cluster Service on port 80.
  Users browse this address until the site is on https; the `service_url` output always names the
  address to use.

The SparkyFitness-specific pieces come from the shared SparkyFitness application configuration:
the backend wrapper Dockerfile, the `db-init` job (creates the migration role with `CREATEDB` and
`CREATEROLE`, and the database), three generated secrets (`SPARKY_FITNESS_API_ENCRYPTION_KEY`,
`BETTER_AUTH_SECRET`, `SPARKY_FITNESS_APP_DB_PASSWORD`) and the backend's environment
(`SPARKY_FITNESS_FRONTEND_URL`, sign-up, admin, logging, SMTP). The backend applies its own
migrations on every boot and creates the limited-privilege runtime role (`app_db_user`) itself.
Everything else — networking, secrets, jobs, backups, security and monitoring — comes from the
App_GKE foundation.

The foundation's **Gateway** (with its `nip.io` certificate, IAP and Cloud Armor) leads to the
frontend, so it covers the whole app. A new site starts on the frontend's plain http address and moves
to https with the first Update after the certificate is ready (Lab 19).

This lab is about operating the **GKE module and the Google Cloud platform**, not SparkyFitness's
tracking features. It is many labs in one: everyone deploys and verifies a baseline, then you pick
the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  signing in for the first time. Everyone does this.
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
| Task 1 | 1 | Deploy SparkyFitness with defaults, open the frontend, sign in, and find every resource it created | 45–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see on the dashboard, pin the SparkyFitness release both images use, and know which identity field must never change | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Scale the backend with the HPA, add a disruption budget, choose VPA vs HPA, and see a CPU/memory change replace the pod | 30 min | Yes (more pods) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Configure SparkyFitness itself (sign-up, admin, logging, SMTP, public URL) and inject your own variables and Secret Manager secrets into the backend | 25 min | Negligible | SMTP only: an SMTP account |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Change session affinity, the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking the frontend-to-backend path | 30 min | No | Service mesh needs ASM (not available in RAD-managed projects) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convert the backend to a StatefulSet with a per-pod disk and prove a write–restart–read (SparkyFitness itself keeps its state in PostgreSQL) | 35 min | Yes (a 10 GiB disk per pod) | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune the backend's probes through the settings that really drive them (they also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Chain your own Jobs after SparkyFitness's `db-init`, add a scheduled CronJob, and add a third sibling service next to the frontend | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | See why the default NFS mount exists (it provides Redis, which SparkyFitness does not use), move it, and prove files on it survive a restart | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the backend with GCS Fuse, write to it, encrypt it with CMEK, and read the probe settings this group also holds | 30 min | Small (bucket, KMS key) | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | See which database names and users SparkyFitness really uses, read the `SPARKY_FITNESS_DB_*` connection variables, and run a real password rotation | 40 min | Small (rotation job) | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Schedule the database export CronJob, run a backup on demand, and see what a restore needs | 25 min | Small (backup bucket) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Run your own ordered SQL scripts from a GCS bucket against the SparkyFitness database | 20 min | Negligible | You stage one bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspect the Gateway the baseline already puts in front of the app, see the site move to https, and control the static IPs | 30 min | Yes (global LB + IP, already in the baseline) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Put IAP on the Gateway, in front of the whole app | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--redis-cache-group-21) | 21 | Attach a Cloud Armor WAF to the Gateway, and see the Redis variables the defaults inject (SparkyFitness does not use them) | 30 min | Yes (Armor policy) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy SparkyFitness from the RAD platform, open its frontend, sign in, and
  locate every resource it provisions — including the two public addresses (frontend and backend
  Gateway) and which one users actually need.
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
- `curl` on your workstation.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="sparkyfitness"      # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --region="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # backend Deployment / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy)
export WL="deploy/$SERVICE"                # the backend; becomes sts/$SERVICE in Lab 7
export FE="deploy/$SERVICE-frontend"       # the frontend sibling
# If the project has several database servers, this takes the first: compare it with
# the site's output database_instance_name.
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

`NS`, `SERVICE`, `PREFIX` and `DB_SECRET` are empty until the first deploy has finished; re-run the
block after Task 1. Task 1 adds `FRONT_URL` (the address users browse), `HOST`/`URL` (the backend
Gateway) and `LB_IP` (the Gateway IP, which the foundation-generic commands below refer to).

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

What the defaults give you:

- **Backend** Deployment `$SERVICE`: one pod (2 vCPU / 2 GiB) autoscaled from 1 to 3 by an HPA,
  with the Cloud SQL Auth Proxy sidecar, the `Recreate` update strategy (because the NFS share is
  mounted at `/mnt/nfs`), and startup, liveness and readiness probes on `GET /api/health` at port
  3010.
- **Frontend** Deployment `$SERVICE-frontend` (0.5 vCPU / 512 MiB, the same 1–3 replica range)
  and its Service `$SERVICE-frontend` of type `LoadBalancer` on the reserved regional IP
  `$SERVICE-frontend-ip`. It serves plain HTTP until the site is on https (Lab 19), then it only redirects.
- **Gateway** in front of the frontend (`enable_custom_domain = true`): a reserved global IP, a
  Google-managed certificate for a `<ip-with-dashes>.nip.io` hostname, a `HealthCheckPolicy` that
  mirrors the liveness probe, and a `GCPBackendPolicy` with a 3600-second timeout. With the Gateway
  on, the backend Service is `ClusterIP`.
- A PostgreSQL 15 database and user named after the service; the three SparkyFitness secrets and
  the database password in Secret Manager; the foundation's `gcs-<service>-backups` bucket and a
  nightly database-export CronJob.
- Redis wiring on (`enable_redis = true`, which needs the NFS server, `enable_nfs = true`), although
  SparkyFitness does not use Redis — see Lab 13 and Lab 21. No PodDisruptionBudget
  (`enable_pod_disruption_budget = false`).

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **SparkyFitness (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default. If a SparkyFitness already runs on the same tenant in this project (for example the Cloud Run variant), set a different `tenant_id` or `application_name` and update your shell variables to match. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   backend image with Cloud Build, creates the secrets, the namespace, the Kubernetes Secrets
   synced from Secret Manager, the frontend IP and the buckets, and runs the one-shot jobs: the
   foundation's `nfs-setup` and `db-create`, then SparkyFitness's `db-init`. Finally it creates the
   backend Deployment (whose first start applies the schema migrations and creates the runtime
   role), the frontend Deployment and its LoadBalancer Service, and the Gateway. A first deploy
   takes roughly **25–40 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the shell-variable block from **Prerequisites**, then
   list what is in the namespace and find both addresses:

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"

   # The address users browse: the frontend LoadBalancer (the service_url output)
   FRONT_IP=$(kubectl get svc "$SERVICE-frontend" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
   export FRONT_URL="http://$FRONT_IP"

   # The backend API's Gateway
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"      # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "frontend: $FRONT_URL   gateway: $URL"
   ```

   Expect two Deployments (`$SERVICE` with 2/2 containers, `$SERVICE-frontend` with 1/1),
   completed jobs `…-nfs-setup`, `…-db-create` and `…-db-init`, a CronJob `…-db-export`, a
   `LoadBalancer` Service `$SERVICE-frontend`, a `ClusterIP` Service `$SERVICE`, and a Gateway
   `${PREFIX}-gateway`. The deployment's **Outputs** show `service_url` and `frontend_url` (both the
   frontend) and `backend_cluster_url` (the backend's in-cluster address).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |
| `project_id` | *(required)* | **No** | The Google Cloud project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **The frontend answers.** This is the address you give users:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$FRONT_URL/"            # 200 — the React app
   curl -s -o /dev/null -w "%{http_code}\n" "$FRONT_URL/api/health"  # proxied by nginx to the backend
   ```

   In the 2026-09-08 record the frontend answered **200** with the real app markup. The second
   request goes through the frontend's nginx to the backend, so a 200 there proves the
   frontend-to-backend path; it was not recorded in that run.

2. **The backend answers on its own.** `/` on the backend returns **401** by design — the backend
   has no browser routes. Check the probe path at the pod, the way kubelet calls it. The backend
   image's own Docker `HEALTHCHECK` calls `curl`, so `curl` is in the container:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3010/api/health   # 200
   kubectl exec -n "$NS" "$WL" -c "$APP" -- curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3010/            # 401
   ```

   The Gateway's health check uses the same path and needs a literal `200`. Through the Gateway,
   once its certificate is `ACTIVE` (10–60 minutes), the same path should also return 200 — that
   is the backend API, not the app users open:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/health"
   ```

3. **Check what the backend was told** (no secret values):

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'for v in SPARKY_FITNESS_DB_HOST SPARKY_FITNESS_DB_NAME SPARKY_FITNESS_DB_USER SPARKY_FITNESS_APP_DB_USER SPARKY_FITNESS_FRONTEND_URL SPARKY_FITNESS_DISABLE_SIGNUP SPARKY_FITNESS_LOG_LEVEL GKE_SERVICE_URL REDIS_HOST NFS_SERVER_IP; do echo "$v=$(printenv $v)"; done'
   kubectl exec -n "$NS" "$FE" -- sh -c 'echo $SPARKY_FITNESS_SERVER_HOST:$SPARKY_FITNESS_SERVER_PORT $SPARKY_FITNESS_FRONTEND_URL'
   ```

   Expected: `SPARKY_FITNESS_DB_HOST=127.0.0.1` (the proxy sidecar); `SPARKY_FITNESS_DB_NAME` and
   `SPARKY_FITNESS_DB_USER` equal to the service name with hyphens as underscores (**not**
   `sparkyfitness_db`/`sparky` — see Lab 16); `SPARKY_FITNESS_APP_DB_USER` empty (the start script fills it in);
   `SPARKY_FITNESS_FRONTEND_URL` = `http://<frontend-ip>` (the same as `$FRONT_URL`; the backend uses
   it for CORS and session-origin checks); `GKE_SERVICE_URL` = the Gateway address; and
   `REDIS_HOST` equal to `NFS_SERVER_IP`. The frontend points at
   `$SERVICE.$NS.svc.cluster.local:80` — port 80, the backend Service port, not the container's
   3010.

4. **Sign in.** Open `$FRONT_URL` in a browser and sign in as `admin@example.com` (or your
   `admin_email`) with the generated password, then change it. The account is an administrator:

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~sparkyfitness.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Registration is closed on a new site. To let other people register, set `registration = "open"`
   (Lab 5).

5. **See what else the baseline created:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$APP" --format="value(name)"
   # …-api-encryption-key, …-better-auth-secret, …-app-db-password, plus the DB password
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE" --format="table(name,address,addressType)"
   ```

   **Never rotate `SPARKY_FITNESS_API_ENCRYPTION_KEY` or `BETTER_AUTH_SECRET` casually.** The first
   encrypts the API credentials SparkyFitness stores; the second signs sessions. Replacing the first
   makes stored credentials unreadable; replacing the second signs everyone out.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Identity (Group 2)

> **Objective:** Send monitoring alerts to named people and apply cost-attribution labels to every resource the module creates.

**You will:** add `support_users` and see the notification channels, default alerts and GKE dashboard appear · add `resource_labels` and confirm they land on an **already existing** namespace, Deployment and bucket.
**Time:** 15 min · **Cost:** none beyond alert/dashboard objects · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users granted IAM access and monitoring alert notifications. |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources. |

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `SparkyFitness - GKE Dashboard (…)` (from `display_name`). Google sends a verification email to new notification addresses.

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$FRONT_URL/api/health" >/dev/null; done`) to see request and CPU panels move.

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

> **Objective:** Change what operators see about SparkyFitness, pin the release both of its images use, and know which identity field must never change.

**You will:** set `display_name` and `description` and find them on the dashboard · pin `application_version` and watch both images change · understand why `application_name` is fixed.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` makes the dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"sparkyfitness"` | **No** | Internal identifier for the application. Must be lowercase with no spaces. (e.g., 'sparkyfitness') |
| `display_name` | `"SparkyFitness"` | Yes | Human-readable name shown in the platform UI. |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. |
| `application_version` | `"latest"` | Yes | SparkyFitness release to run, as an exact tag of its image. 'latest' means the tested release 'v1.14.1', so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. The same tag is used for the frontend and the backend image; tags start with 'v'. |

**What each setting really does in this module.**

- `display_name` and `description` reach the foundation through the SparkyFitness configuration
  and name the monitoring dashboard. They change no resource name.
- `application_version` is used **twice**: as the `SPARKYFITNESS_SERVER_VERSION` build argument of
  the backend wrapper (`FROM codewithcj/sparkyfitness_server:<version>`), and directly as the
  frontend's image tag (`codewithcj/sparkyfitness:<version>`). Keep the two halves on one release
  by changing this one setting; the default `latest` means the tested release `v1.14.1`.
- The form's hidden `application_display_name` / `application_description` (Group 0) are not
  passed by this module and change nothing.

#### Step 1 — Configure

```hcl
display_name        = "SparkyFitness (lab)"            # shows up in the dashboard title
description         = "SparkyFitness lab deployment"   # dashboard/description only
application_version = "<a SparkyFitness release tag>"  # a tag published for BOTH images; was "latest"
```

#### Step 2 — Apply

**Update**. The dashboard is updated in place. The version change runs Cloud Build for the backend (about 5 minutes), then both Deployments are replaced — the backend with `Recreate`, so a short gap.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "SparkyFitness (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
kubectl get "$WL" "$FE" -n "$NS" -o jsonpath='{range .items[*]}{.spec.template.spec.containers[0].image}{"\n"}{end}'
# backend: <registry>/…:<version>   frontend: codewithcj/sparkyfitness:<version>
curl -s -o /dev/null -w "%{http_code}\n" "$FRONT_URL/"                 # 200
```

#### Explore further

- Your accounts and logs survive the version change: they live in Cloud SQL, not in the pods. The
  backend applies any new migrations on its first start. The backend pods use
  `imagePullPolicy: Always` for the custom image, so a rebuilt image under a reused tag is still
  pulled.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded in
  every resource name; a change creates a new namespace, database and secrets — including a new
  `SPARKY_FITNESS_API_ENCRYPTION_KEY` — and orphans the old ones.
- A tag must exist for **both** `codewithcj/sparkyfitness_server` and `codewithcj/sparkyfitness`;
  a tag missing from either fails the build or leaves the frontend in `ImagePullBackOff`.
- Migrations do not run backwards; take a backup (Lab 17) before changing the version.

#### Revert

```hcl
display_name        = "SparkyFitness"
description         = "SparkyFitness - self-hosted family food, fitness, water, and health tracker"
application_version = "latest"     # triggers another build
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Control how many pods run and how big they are, choose between horizontal (HPA) and vertical (VPA) autoscaling, and learn which runtime settings are applied only when the workload is created.

**You will:** raise the HPA floor and ceiling and watch a second pod appear · lengthen the load-balancer timeout · change the size of the pod and see it replaced · see the plan refuse VPA with a minimum above 1.
**Time:** 30 min · **Cost:** each extra pod is billed for its requested CPU/memory (Autopilot bills requests) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Set to true to deploy the application. When false, only shared resources are created. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enable Vertical Pod Autoscaling (VPA). When enabled, HPA based on CPU/Memory is disabled. |
| `min_instance_count` | `1` | Yes | Minimum number of backend pod replicas. Set to 1 or more. |
| `max_instance_count` | `3` | Yes | Maximum number of backend pod replicas. Must be >= min_instance_count. |
| `timeout_seconds` | `3600` | Yes | Request timeout in seconds (0-3600). Increase for large export operations. |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar into the GKE pod. |
| `enable_image_mirroring` | `true` | **No** | Mirrors container images into Artifact Registry. Recommended to avoid Docker Hub rate limits. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |
| `cpu_limit` | `"2000m"` | Yes | CPU limit for the SparkyFitness backend container. (e.g., '1000m') |
| `memory_limit` | `"2Gi"` | Yes | Memory limit for the SparkyFitness backend container. (e.g., '1Gi') |
| `container_port` | `3010` | Yes | TCP port the SparkyFitness backend (codewithcj/sparkyfitness_server) listens on inside the container. Defaults to 3010. |
| `enable_pod_disruption_budget` | `false` | Yes | Creates a PodDisruptionBudget to ensure minimum pod availability during maintenance. |
| `pdb_min_available` | `1` | Yes | Minimum pods available during disruptions. Only used when enable_pod_disruption_budget is true. |
| `container_image_source` | `"custom"` | Yes | `custom` builds with Cloud Build; `prebuilt` deploys `container_image` as-is (plan fails if it is empty). Not shown in the form: this setting has no effect; the module decides how the image is made. |

#### Step 1 — Configure

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
cpu_limit          = "3000m"   # the backend pods are replaced with this size (see Verify)
memory_limit       = "4Gi"
enable_pod_disruption_budget = true
pdb_min_available            = 1
```

**Module-specific notes.** `cpu_limit` and `memory_limit` size the **backend** container; they reach
the pod through the SparkyFitness configuration, and the foundation's `container_resources` (a
hidden Group 0 variable here) is ignored. The frontend is fixed at 500m / 512 MiB by the module.
`container_port` must stay `3010`, where the backend listens; the Service still exposes port 80.
`min_instance_count`/`max_instance_count` drive **both** HPAs (backend and frontend).
`timeout_seconds` is the backend **Gateway's** backend timeout (`GCPBackendPolicy`), so it does not
apply to browser traffic, which reaches the frontend's L4 LoadBalancer.
`enable_pod_disruption_budget`/`pdb_min_available` create a PodDisruptionBudget for the backend.

#### Step 2 — Apply

**Update**. The HPAs are updated in place and scale the backend and the frontend to 2 pods within a minute or two; a PodDisruptionBudget is created. The backend is replaced with the new size: its old pods stop before the new ones start, so expect a short gap. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # backend and frontend pods
kubectl get hpa -n "$NS"                                               # one HPA per Deployment
kubectl get pdb -n "$NS"                                               # MIN AVAILABLE 1

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Expected: the HPA shows `2/5` and two pods run. The backend's resource columns show the sizes you set (`3` CPU / `4Gi`; Autopilot can round a size up to one it allows): the pods are replaced with the new size. *Read from the code (`App_GKE/container_sizes.tf`); the linked record is older.*

#### Explore further

- **Prove the plan guard:** set `enable_vertical_pod_autoscaling = true` while `min_instance_count = 2`. The update fails at plan with *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Then try `min_instance_count = 1` with VPA on: it applies, `kubectl get vpa -n "$NS"` shows `$SERVICE-vpa`, and `kubectl get hpa -n "$NS"` shows **No resources found**.
- **Prebuilt image:** `container_image_source = "prebuilt"` with an empty `container_image` fails the plan — try it to see the message. A real prebuilt image must listen on `container_port` and answer the probe path, or the rollout never becomes Ready.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.
- `max_instance_count` × the DB connections per pod must stay under Cloud SQL's `max_connections`.

#### Revert

```hcl
min_instance_count = 1
max_instance_count = 3
timeout_seconds    = 3600
cpu_limit          = "2000m"
memory_limit       = "2Gi"
enable_pod_disruption_budget = false
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

The HPAs scale back to one pod each and the PodDisruptionBudget is deleted.

---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Configure SparkyFitness itself through its own settings, and deliver extra configuration and secrets to the backend safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** choose the administrator and who can register · raise the log level · create a Secret Manager secret and inject it as an env var · watch a value named like a token become a `secretKeyRef` · read the rotation schedule.
**Time:** 25 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** the account you created in Task 2; SMTP needs an SMTP account (optional).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `public_uri` | `""` | Yes | Browser-reachable public URL of the SparkyFitness frontend (e.g. 'http://&lt;frontend-lb-ip>'), used as SPARKY_FITNESS_FRONTEND_URL for CORS/session-origin checks. This module reserves a static external IP for the frontend LoadBalancer (google_compute_address.frontend), so it is known at PLAN time — leave empty to use that reserved IP automatically, or set this to override with a custom domain. |
| `app_db_user` | `""` | Yes | Name of the limited database role the site works with. Leave empty: each site gets a role of its own, named after its database user. A site that already uses sparky_app keeps it. The backend creates the role at start; its password is generated. |
| `registration` | `"auto"` | Yes | Who can create an account. 'auto': closed on a new site; an existing site keeps its setting. 'closed': nobody registers. 'open': everybody who knows the address can register. |
| `disable_signup` | `false` | Yes | When true, nobody can register, whatever 'registration' says. |
| `admin_email` | `""` | Yes | First administrator of a new site (admin@example.com if empty). On an existing site, the account with this address becomes administrator at each start; set it only after that account exists. |
| `public_api_docs` | `false` | Yes | When true, makes the Swagger API docs (/api/api-docs) publicly accessible without login (SPARKY_FITNESS_PUBLIC_API_DOCS). |
| `allow_private_network_cors` | `false` | Yes | Allow CORS requests from private network address ranges (ALLOW_PRIVATE_NETWORK_CORS). Only enable on a private/self-hosted network — never on shared/public hosting. |
| `log_level` | `"ERROR"` | Yes | Backend logging level (SPARKY_FITNESS_LOG_LEVEL). One of DEBUG, INFO, WARN, ERROR. |
| `timezone` | `"Etc/UTC"` | Yes | Backend timezone (TZ), a TZ database name. (e.g., 'America/New_York', 'Etc/UTC') |
| `smtp_enabled` | `false` | Yes | Enable SMTP email sending for password resets and notifications. When true, set smtp_host/port/user/from and supply SPARKY_FITNESS_EMAIL_PASS via secret_environment_variables. |
| `smtp_host` | `""` | Yes | SMTP server hostname (SPARKY_FITNESS_EMAIL_HOST). (e.g., 'smtp.sendgrid.net') |
| `smtp_port` | `587` | Yes | SMTP server port (SPARKY_FITNESS_EMAIL_PORT). (e.g., 587 for STARTTLS, 465 for implicit TLS) |
| `smtp_secure` | `true` | Yes | Use implicit TLS for the SMTP connection (SPARKY_FITNESS_EMAIL_SECURE). |
| `smtp_user` | `""` | Yes | SMTP authentication username (SPARKY_FITNESS_EMAIL_USER). |
| `smtp_from` | `""` | Yes | Default sender email address (SPARKY_FITNESS_EMAIL_FROM). (e.g., 'noreply@example.com') |
| `environment_variables` | `{}` | Yes | Static environment variables for the SparkyFitness backend. |
| `secret_environment_variables` | `{}` | Yes | Environment variables from Secret Manager. Map env var name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created before proceeding. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for Secret Manager secrets. (e.g., '2592000s') |

**What the SparkyFitness settings do.** Each one becomes a backend environment variable through
the SparkyFitness configuration (read them back with `printenv` in Step 3):

| Setting | Backend variable | Notes |
|---|---|---|
| `public_uri` | `SPARKY_FITNESS_FRONTEND_URL` (backend **and** frontend) | Empty = the Gateway's https address once it answers, until then `http://<frontend-ip>` (Lab 19). Set it only to an address that really reaches the frontend. |
| `app_db_user` | `SPARKY_FITNESS_APP_DB_USER` | The runtime role the backend creates for itself on boot; its password is the generated `SPARKY_FITNESS_APP_DB_PASSWORD` secret. Set it once. |
| `disable_signup` | `SPARKY_FITNESS_DISABLE_SIGNUP` | `true` closes self-registration. |
| `admin_email` | `SPARKY_FITNESS_ADMIN_EMAIL` | On a new site the start script creates this account (`admin@example.com` if empty). On a site that has accounts, the backend grants admin to this **existing** account on start-up. Emitted even when empty. |
| `public_api_docs` | `SPARKY_FITNESS_PUBLIC_API_DOCS` | Makes the Swagger docs at `/api/api-docs` public. |
| `allow_private_network_cors` | `ALLOW_PRIVATE_NETWORK_CORS` | Leave `false` on anything reachable from the internet. |
| `log_level` | `SPARKY_FITNESS_LOG_LEVEL` | `DEBUG`, `INFO`, `WARN` or `ERROR`. |
| `timezone` | `TZ` | A TZ database name. |
| `smtp_enabled` + `smtp_host`, `smtp_port`, `smtp_secure`, `smtp_user`, `smtp_from` | `SPARKY_FITNESS_EMAIL_HOST`, `_PORT`, `_SECURE`, `_USER`, `_FROM` | Emitted only when `smtp_enabled = true`. The password is **not** a setting: supply `SPARKY_FITNESS_EMAIL_PASS` through `secret_environment_variables`. |

The backend also always gets `NODE_ENV=production` and an empty
`SPARKY_FITNESS_EXTRA_TRUSTED_ORIGINS`; your `environment_variables` are merged last, so they win.

#### Step 1 — Configure

Create the secret first (a reference to a missing secret fails the deployment). Pin the replica to your region — RAD-managed projects refuse globally replicated secrets:

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Then in **Update**:

```hcl
admin_email    = "<the-address-of-your-account>"     # administrator at each start
registration   = "closed"                            # "open" lets everybody register
log_level      = "INFO"
environment_variables = {
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/api"  # sentinel replaced with the Gateway URL
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}                                           # use single underscores: the sync rejects "__"
secret_propagation_delay = 45
```

#### Step 2 — Apply

**Update**. The secret is added to the SecretSync, the Kubernetes Secrets are updated and the backend pod is replaced (`Recreate`), which also applies `admin_email`. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/api / lab-secret-value / not-really-secret
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv SPARKY_FITNESS_ADMIN_EMAIL SPARKY_FITNESS_DISABLE_SIGNUP SPARKY_FITNESS_LOG_LEVEL'
# -> <your email> / true / INFO

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/api
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

A pod that is `2/2 Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting. SparkyFitness ignores the `LAB_*` variables; they only demonstrate delivery. Sign out and back in: your account now has the admin pages, and the sign-up form refuses new accounts. That app-side behaviour was not exercised in the reused record.

#### Explore further

- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). The Secret Manager → Kubernetes sync rotates about every **120 s**, so within ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` shows `v2`. The **running** process keeps the old value — env vars are read at start — until you restart it: `kubectl rollout restart "$WL" -n "$NS"`.
- Try a name with a double underscore (`LAB__KEY`) and observe the sync rejecting it.

#### Watch out for

- The referenced secret must exist before the update; otherwise the plan or the pod start fails.
- `secret_rotation_period` does not rotate anything — it only schedules notifications.
- Rotated values reach the Kubernetes Secret in ~2 minutes but reach the **pod** only on restart.

#### Revert

```hcl
log_level                    = "ERROR"
environment_variables        = {}
secret_environment_variables = {}
secret_propagation_delay     = 30
# keep registration = "closed" unless you want everybody to be able to register
```

Then delete the lab secret: `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — GKE Backend Config (Group 6)

> **Objective:** Shape how the workload is exposed inside the cluster and how it rolls out, and isolate the namespace with a NetworkPolicy without cutting off real traffic.

**You will:** switch session affinity · set the grace period and rollout timeout · enable network segmentation and prove the frontend still reaches the backend and the backend still reaches its database.
**Time:** 30 min · **Cost:** none · **Prerequisites / external setup:** service mesh requires Cloud Service Mesh on the cluster and is not available in RAD-managed projects; the `prereq_*` CIDRs only apply to an inline cluster (not this lab's foundation path).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type: 'ClusterIP', 'LoadBalancer', or 'NodePort'. |
| `workload_type` | `null` | **No** | Kubernetes workload type: 'Deployment' or 'StatefulSet'. |
| `termination_grace_period_seconds` | `60` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating the container. Valid range: 0–3600. |
| `enable_network_segmentation` | `false` | **No** | Enable Kubernetes NetworkPolicies for micro-segmentation. |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster. Leave empty to auto-discover a Services_GCP-managed cluster. |
| `namespace_name` | `""` | **No** | Kubernetes namespace for deployment resources. Leave empty to auto-generate. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"ClientIP"` | Yes | Session affinity mode: 'ClientIP' or 'None'. 'None' is fine for SparkyFitness (no WebSocket/session-stickiness requirement). |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes rollout to complete. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

`extra_service_ports` (a hidden Group 0 variable here) is declared but not passed by this module, so
the backend Service keeps its single port; it is left out.

```hcl
session_affinity                 = "None"   # spread requests across pods
termination_grace_period_seconds = 45
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Step 2 — Apply

**Update**. The backend Service is updated in place, a NetworkPolicy is created, and the pod template change triggers a backend rollout. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->3010/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy did not cut anything off: external traffic, the DB and Redis still work
curl -s -o /dev/null -w "%{http_code}\n" "$FRONT_URL/"             # 200: the frontend still serves
curl -s -o /dev/null -w "%{http_code}\n" "$FRONT_URL/api/health"   # 200: frontend -> backend still works
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=20                     # no database connection errors
```

The NetworkPolicy explicitly allows the load balancer and health-check ranges, client traffic on the container port (an L4 load balancer preserves the client IP), DNS, HTTPS to Google APIs, egress to the real Cloud SQL private IP and to the Redis host. The frontend-to-backend request in the second `curl` is the traffic specific to this module; the policy was not tested against this two-Deployment shape — if that request fails while `/` still answers, the policy is cutting the in-namespace path.

#### Explore further

- Set `deployment_strategy = "RollingUpdate"` and do a version bump: two backend pods briefly overlap. SparkyFitness keeps its state in PostgreSQL and does not write to the NFS share, so the overlap is harmless here; the inferred `Recreate` comes only from the share being mounted. (The variable's description says it is "not referenced"; this module does pass it to the foundation.)
- `service_type` applies to the **backend** Service, which is already `ClusterIP` while the Gateway is on (Lab 19). The frontend's `LoadBalancer` type is fixed by the module.
- `namespace_name = "lab-shared"` (on a fresh deployment) places the app in a namespace you name; `NS` and `SERVICE` then differ.

#### Watch out for

- Enable segmentation only after mapping the app's real traffic. The module covers DB, Redis, DNS, Google APIs and the LB; anything else (a third-party API on a non-443 port, another namespace) is blocked.
- `extra_service_ports` must stay TCP-only on a LoadBalancer Service — mixing UDP leaves the Service stuck permanently.
- `configure_service_mesh = true` in a RAD-managed project fails at apply with `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Revert

```hcl
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** Give each replica its own persistent block disk by switching the workload to a StatefulSet, and prove the data survives a pod replacement.

**You will:** convert the backend Deployment to a StatefulSet with a 10 GiB HDD PVC · add a headless Service · write a marker file, delete the pod, and read the marker back from the replacement. SparkyFitness keeps its data in PostgreSQL, so this lab demonstrates the mechanism rather than fixing a storage need — the 2026-09 GKE group test left the PVC off for that reason.
**Time:** 35 min · **Cost:** one 10 GiB standard persistent disk per replica (kept until you delete it) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Enable Persistent Volume Claim for StatefulSet. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each PVC. (e.g., '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Container path where the per-pod PVC is mounted. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass for PVCs. (e.g., 'standard-rwo') |
| `stateful_headless_service` | `null` | **No** | Create a headless service for the StatefulSet. |
| `stateful_pod_management_policy` | `null` | Yes | Pod management policy for the StatefulSet: 'OrderedReady' or 'Parallel'. |
| `stateful_update_strategy` | `null` | Yes | Update strategy for the StatefulSet: 'RollingUpdate' or 'OnDelete'. |
| `stateful_fs_group` | `null` | Yes | fsGroup for the StatefulSet pod security context. |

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
stateful_fs_group              = 1000            # any non-zero GID makes the PVC group-writable for a non-root app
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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/appdata /mnt/nfs   # a real block device + the NFS share

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /srv/appdata/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/appdata/marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$FRONT_URL/api/health"   # 200: still serving
```

#### Explore further

- Try `stateful_pvc_mount_path = "/mnt/nfs"` (the NFS path): the plan fails — *"A container cannot mount two volumes at one path."*
- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails along with the size/path companions if they are missing.
- Raise `min_instance_count` to 2: a second pod `$SERVICE-1` starts only after `-0` is Ready (`OrderedReady`) and gets its **own** PVC `data-$SERVICE-1` — per-pod storage is not shared storage (use NFS, Lab 13, for that).

#### Watch out for

- `stateful_fs_group` is create-time only on a StatefulSet: changing it later applies green and changes nothing.
- Changing `stateful_pvc_storage_class` later affects only new PVCs; existing disks keep their class with no plan diff.
- The default class is SSD-backed and the regional `SSD_TOTAL_GB` quota is small on lab projects; scaling to zero **keeps** PVCs.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a provider bug). The change has usually landed: run **Update** again unchanged; it completes.

#### Revert

```hcl
workload_type                  = null       # back to Deployment
stateful_pvc_enabled           = null
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/data"
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = null
stateful_pod_management_policy = null
stateful_update_strategy       = null
stateful_fs_group              = null
```

The StatefulSet is replaced by a Deployment (`export WL="deploy/$SERVICE"`). **PVCs are not deleted with the StatefulSet** — remove them to stop paying: `kubectl delete pvc -n "$NS" -l app="$APP"` (or `kubectl delete pvc data-$SERVICE-0 -n "$NS"`).

---

### Lab 10 — Observability (Group 10)

> **Objective:** Tune the probes that decide when a pod is started, alive and ready, and add synthetic and metric-based monitoring.

**You will:** find out which settings really drive the backend's probes · set probe timings and see them on the live pod and the Gateway health check · create an uptime check · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Kubernetes liveness probe configuration. |
| `startup_probe_config` | see `variables.tf` | Yes | Kubernetes startup probe configuration. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |

**Which probe settings are live on this module.** The two probe variables in this group,
`health_check_config` and `startup_probe_config`, are passed to the foundation but **not used**:
the foundation takes the probes from the SparkyFitness configuration, which is fed by
`liveness_probe` and `startup_probe` — two variables shown on the form in **Group 14**. Edit
those. `liveness_probe` drives kubelet's liveness **and** readiness probes and, through the
`HealthCheckPolicy`, the Gateway's health check. Their defaults:

| Setting | Path | Delay | Timeout | Period | Failures |
|---|---|---|---|---|---|
| `startup_probe` | `/api/health` | 20 s | 5 s | 10 s | 12 |
| `liveness_probe` | `/api/health` | 30 s | 5 s | 30 s | 3 |

`/api/health` is the backend's own unauthenticated health endpoint (the upstream image's Docker
`HEALTHCHECK` uses it). Every user request reaches this same backend process through the
frontend's nginx, so a 200 there is from the upstream that serves real traffic. The frontend has
its own fixed startup probe (`GET /` on port 80) and no liveness probe.

#### Step 1 — Configure

```hcl
startup_probe = {                 # Group 14
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/health"
  initial_delay_seconds = 10
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 15      # up to ~130 s for a slow start (first-boot migrations)
}
liveness_probe = {                # Group 14 — also the Gateway health check
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/health"   # must return a literal 200
  initial_delay_seconds = 20
  timeout_seconds       = 6
  period_seconds        = 20
  failure_threshold     = 5
}
uptime_check_config = {
  enabled        = true
  path           = "/api/health"  # answered by the backend, through the frontend
  check_interval = "60s"          # note the field name: check_interval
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

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: initialDelaySeconds 20, timeoutSeconds 6, periodSeconds 20, failureThreshold 5
# startup:            initialDelaySeconds 5,  timeoutSeconds 4, periodSeconds 8,  failureThreshold 12

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/health   60s
kubectl get healthcheckpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.config}{"\n"}'   # requestPath /api/health, checkIntervalSec 20
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions. The check goes through the Gateway and the frontend to the backend, so an outage of either trips it. The foundation decides the host, and the frontend's L4 address is not one it knows about.

#### Explore further

- Change `health_check_config.path` to `/nope` and apply: nothing changes on the pod or the `HealthCheckPolicy` — the proof that it is inert here. Revert it.
- Set `uptime_check_config.path = "/"` and watch the check fail: the backend answers 401 on `/` by design.
- Break the liveness probe on purpose (`path = "/nope"`): the app returns 404, kubelet restarts the container every `failure_threshold × period_seconds`, and `kubectl get pods` shows restarts climbing. Revert promptly.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host: a LoadBalancer Service with `reserve_static_ip = true` (probed as `<ip>.nip.io` over HTTP), a custom domain, or the Gateway with `enable_custom_domain = true`. On an ephemeral IP or a ClusterIP service the check is silently skipped.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error and the default is used. Check spelling.
- A probe path that returns 3xx, 204 or 401 keeps kubelet happy for redirects only, and always fails the Gateway health check (which needs a literal 200) — `/` on the backend is a 401.

#### Revert

```hcl
startup_probe       = { enabled = true, type = "HTTP", path = "/api/health", initial_delay_seconds = 20, timeout_seconds = 5, period_seconds = 10, failure_threshold = 12 }
liveness_probe      = { enabled = true, type = "HTTP", path = "/api/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }
uptime_check_config = { enabled = false, path = "/api/health" }
alert_policies       = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** add an ordered chain of init jobs (with an equal replacement of the default `db-init`) · add a CronJob and run it on demand · add an `nginx` sibling next to the module's own frontend and call it from the backend.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes jobs for initialization tasks. Defaults to a single db-init job — SparkyFitness's backend runs its own migrations (and self-heals the app_db_user role) on every boot, so no separate migrate job is needed. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | CronJobs to deploy alongside SparkyFitness. |
| `additional_services` | `[]` | **No** | Additional Kubernetes services to deploy alongside SparkyFitness. The frontend is already included; use this for any extra services. Removing an entry that has a persistent_volume deletes that disk with its data. |

#### Step 1 — Configure

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    image            = "postgres:15-alpine"
    script_path      = "../SparkyFitness_Common/scripts/db-init.sh"   # relative to the foundation
    secret_env_vars  = { ROOT_PASSWORD = "ROOT_PASSWORD" }
    max_retries      = 3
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

**Update**. New Jobs, a CronJob, a Deployment + Service for `nginx`, and a rollout of the backend (it gains `NGINX_URL`). Your `additional_services` are **added after** the module's own frontend, which stays. The apply waits ~45 s for `lab-base`. ~8 minutes.

A relative `script_path` is resolved against the **foundation's** directory, which is why the
example `db-init` points at `../SparkyFitness_Common/scripts/db-init.sh`. Writing
`scripts/db-init.sh`, as the foundation's own example does, would silently run the foundation's
generic script instead of SparkyFitness's, which grants the `CREATEROLE` the backend needs.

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'curl -s -o /dev/null -w "%{http_code}\n" "$NGINX_URL"'   # 200
kubectl get deploy -n "$NS"                                              # $SERVICE, $SERVICE-frontend, $SERVICE-nginx
```

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Jobs you list in `initialization_jobs` run **alongside** the built-in `db-init`. A job with the same name **replaces** the built-in one, so it must do the same work.
- The module-supplied frontend is not in `additional_services` on the form (it shows `[]`); it is added by the module. *Module-supplied sibling services are verified on N8N_AI (2026-11-18 representative run); not re-run on SparkyFitness.*
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods count towards a ResourceQuota (Lab 8) and are billed like any pod.
- Delete manual test Jobs you create (`kubectl delete job lab-cron-manual -n "$NS"`); the module does not manage them.

#### Revert

```hcl
initialization_jobs = []      # back to the module's own db-init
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
| `enable_cicd_trigger` | `false` | Yes | Enable automated Cloud Build trigger for CI/CD. |
| `github_repository_url` | `""` | Yes | GitHub repository URL for automated CI/CD. |
| `github_token` | `""` | Yes | GitHub Personal Access Token. Required when enable_cicd_trigger is true. |
| `github_app_installation_id` | `""` | Yes | GitHub App installation ID. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Cloud Build trigger configuration. |
| `enable_cloud_deploy` | `false` | **No** | Enable Google Cloud Deploy for managed pipeline. Requires enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered list of Cloud Deploy pipeline stages. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image for Binary Authorization. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the cluster checks them and the project's policy requires attestations. Both are set in Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Step 1 — Configure

```hcl
enable_binary_authorization = true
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

> **Objective:** Understand why SparkyFitness mounts an NFS share it does not write to, move the mount, prove files on it survive a pod replacement, and see that the NFS VM is also the default Redis host.

**You will:** move the mount to a new path and volume name · write, restart, read · compare `NFS_SERVER_IP` with `REDIS_HOST` · set the Job deadline.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `true` | **No** | Provisions a shared network folder (NFS). Required when no external redis_host is provided. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Container path for the NFS mount. (e.g., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. |
| `nfs_instance_name` | `""` | **No** | Existing NFS GCE VM name. Leave empty to auto-discover or create one. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the NFS GCE VM when auto-creating. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

#### Step 1 — Configure

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
job_active_deadline_seconds = 1800
```

#### Step 2 — Apply

**Update**. The backend pod template changes and the pod is recreated (Recreate strategy). ~5 minutes.

**What the share is for.** SparkyFitness keeps its entries in PostgreSQL, but photos are files. They
are on the share in `uploads`, and backups made inside the app in `app-backups`. The share is also
the default Redis host: a plan-time check refuses `enable_redis = true` without either `redis_host`
or `enable_nfs`. A mounted share means the `Recreate` strategy.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# NFS also carries Redis
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # equal
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Explore further

- Set `enable_nfs = false` while `enable_redis = true` and no `redis_host`: the plan fails, because the default Redis host **is** the NFS server. Then set **both** `enable_redis = false` and `enable_nfs = false`: the plan succeeds, the `REDIS_*` and `NFS_SERVER_IP` variables disappear, and the strategy becomes `RollingUpdate`. The plan also warns that photos are lost at every restart then, so do not try this on a site in use.
- With `enable_nfs = false` (and Redis off or pointed elsewhere) the inferred strategy becomes `RollingUpdate` — check `.spec.strategy.type`.

#### Watch out for

- Mount the share where the app **actually writes**. A mount at the wrong path gives you a healthy, empty share while the data stays on the pod's ephemeral disk — only a write–restart–read proves it.
- Lock-based stores (SQLite, LevelDB, bbolt, LMDB) misbehave on NFS; use a per-pod disk (Lab 7) for those.

#### Revert

```hcl
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
job_active_deadline_seconds = 3600
```

The marker file stays on the share (`/share/<SERVICE>`); it is removed when the deployment is deleted.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an application bucket, mount it into the pod with the GCS Fuse CSI driver, write to it as the non-root app user, and encrypt it with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it into the backend at `/srv/gcs` with ownership mount options · write a file from the pod and find it in the bucket · enable CMEK on the buckets · read the backend probe settings that sit in this group.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | `[]` | **No** | Cloud Storage buckets to create. |
| `gcs_volumes` | `[]` | **No** | GCS FUSE volume mounts via CSI driver. |
| `manage_storage_kms_iam` | `false` | **No** | Creates a CMEK KMS keyring and enables CMEK encryption on storage buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | Enables CMEK encryption of container images in Artifact Registry. |
| `max_images_to_retain` | `7` | Yes | Maximum container images to keep in Artifact Registry. 0 to disable. |
| `delete_untagged_images` | `true` | Yes | Automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which container images are eligible for deletion. 0 to disable.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration for the SparkyFitness backend (port 3010, /api/health). |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration for the SparkyFitness backend (port 3010, /api/health). |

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
  # mount_options REPLACES the defaults, so restate them; set uid/gid to the user the
  # backend runs as — read it first with: kubectl exec -n "$NS" "$WL" -c "$APP" -- id
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<uid>", "gid=<gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Step 2 — Apply

**Update** (warning: `storage_buckets` and `manage_storage_kms_iam` are not update-safe). A bucket and possibly a KMS key are created, and the backend pod is recreated with the Fuse sidecar. ~8 minutes. SparkyFitness does not read this bucket; it demonstrates the mechanism (the module itself declares no buckets of its own).

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

The write must reach the **bucket**, not just succeed in the container — the last command proves it.

#### Explore further

- Remove the `uid`/`gid`/mode options and write again. On a Deployment the mount is then owned by root, and a non-root process typically gets `Permission denied` — the GKE Fuse driver does not default to a writable owner for non-root users. The uid the SparkyFitness backend runs as was not recorded. (On a StatefulSet with `stateful_fs_group` set, the fsGroup makes it group-writable instead — that is how it worked in testing.)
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

#### The backend probe settings in this group

`startup_probe` and `liveness_probe` appear in this group on the form, but they are the backend's
**live** probe settings — the ones Lab 10 edits (and `liveness_probe` is also the Gateway health
check). Tune them there; `health_check_config`/`startup_probe_config` in Group 10 change nothing on
this module.

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** see which database names and users SparkyFitness really runs with, read the `SPARKY_FITNESS_DB_*` connection variables it is given, and rotate the database password without breaking it.

**You will:** read the real database, migration user and runtime user · see why `db_name`/`db_user` change nothing · enable automatic rotation and run one rotation end to end.
**Time:** 40 min · **Cost:** small (a Cloud Run job and Eventarc trigger for rotation) · **Prerequisites:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the generated database password. Valid range: 16–64. WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `db_name` | `"sparkyfitness_db"` | Yes | Name of the PostgreSQL database to create. Mapped to SPARKY_FITNESS_DB_NAME. (e.g., 'sparkyfitness_db') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"sparky"` | Yes | PostgreSQL admin/migration user. Upstream docs describe this role as the 'super user for DB initialization and migrations' — the backend connects with it on every boot to run its own migrations. Mapped to SPARKY_FITNESS_DB_USER. (e.g., 'sparky') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `enable_mysql_plugins` | `false` | Yes | Enable automatic installation of MySQL plugins. Not applicable for SparkyFitness (PostgreSQL only). |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. Not applicable for SparkyFitness (PostgreSQL only). |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a database password rotation event before restarting pods. |

**What this module fixes for you.** Three database settings other modules expose are fixed here:

- The engine is PostgreSQL 15 (from the SparkyFitness configuration); the form's `database_type`
  (Group 0) is not passed.
- The connection is delivered under SparkyFitness's own names: the module hard-wires
  `SPARKY_FITNESS_DB_HOST`, `_PORT`, `_NAME`, `_USER` and `_PASSWORD` as the foundation's alias
  variables. The Group 0 `db_*_env_var_name` fields are not passed.
- No extensions are installed — SparkyFitness needs none, and `enable_postgres_extensions` /
  `postgres_extensions` (Group 0) are not passed.

**Which names are real.** `db_name` (`sparkyfitness_db`) and `db_user` (`sparky`) are passed to the
SparkyFitness configuration, but the foundation names the database and the migration user after the
service (`$SERVICE` with hyphens as underscores) and injects those. Changing `db_name` or `db_user`
therefore changes nothing. `app_db_user` (Lab 5) **is** real: the backend creates that runtime role
itself on boot, using the migration user, which is why SparkyFitness's `db-init` grants it
`CREATEROLE`.

#### Step 1 — Configure

```hcl
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Step 2 — Apply

Creates the rotation job `<service>-pw-rotator` and the Eventarc trigger
`<service>-pw-rot-trigger`. 5–10 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# The real names, and the SparkyFitness aliases equal to the standard variables
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
  'echo "$DB_HOST=$SPARKY_FITNESS_DB_HOST $DB_NAME=$SPARKY_FITNESS_DB_NAME $DB_USER=$SPARKY_FITNESS_DB_USER app=$SPARKY_FITNESS_APP_DB_USER"'
# 127.0.0.1=127.0.0.1 <service_underscored>=<service_underscored> <same>=<same> app=
# Rotation plumbing
gcloud run jobs list --region="$REGION" --project="$PROJECT" --filter="metadata.name~${SERVICE}-pw-rotator"
gcloud eventarc triggers list --location="$REGION" --project="$PROJECT" --filter="name~${SERVICE}"
```

Now run one rotation end to end:

```bash
DB_SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)" \
  | grep -v -e master-password -e github -e rotation | head -1)
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3
gcloud run jobs execute "${SERVICE}-pw-rotator" --region="$REGION" --project="$PROJECT" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --limit=3     # a new ENABLED version, the old one DISABLED

# The Kubernetes Secret follows within ~2 minutes; compare fingerprints, not values
sleep 150
for s in $(kubectl get secret -n "$NS" -o name); do
  kubectl get "$s" -n "$NS" -o jsonpath='{.data.DB_PASSWORD}' 2>/dev/null | base64 -d | sha256sum | sed "s|-|$s|"; done | grep -v e3b0c442
gcloud secrets versions access latest --secret="$DB_SECRET" --project="$PROJECT" | sha256sum

# Restart the backend so it reads the new password, then check it reconnects
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
curl -s -o /dev/null -w "%{http_code}\n" "$FRONT_URL/api/health"                     # 200
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=30 | grep -i -E "password|authentication" || echo "no auth errors"
```

The backend reads `SPARKY_FITNESS_DB_PASSWORD` from the environment at start, so after the restart it
connects with the rotated password. Rotation changes the **migration** user's password only; the
runtime user's password is the separate `SPARKY_FITNESS_APP_DB_PASSWORD` secret, which rotation does
not touch.

#### Explore further

- See the two roles side by side: `gcloud sql users list --instance="$INSTANCE" --project="$PROJECT"`
  lists the service-named migration user and `<database user>_app` (created by the backend, not by Terraform).
- Change `db_name` to `lab_db` and apply: `printenv SPARKY_FITNESS_DB_NAME` in the backend still shows
  the service-named database — the proof that the field is inert. Revert it.

#### Watch out for

- **Restart after a rotation.** The running pod keeps the password it started with; once the old
  password is disabled, new database connections from that pod can fail until it restarts.
- **Do not change `database_password_length` on a running deployment.** It writes a new password to
  Secret Manager while the database keeps the old one, and the old secret version is destroyed —
  database connections fail until the database setup job is re-run. Rotation (above) is the
  supported way to change the password.
- `db_name`, `db_user` and the hidden `application_database_name` / `application_database_user`
  change nothing; the database and migration user are always named after the service.
- Never change `app_db_user` after the first deploy: the backend would create a second runtime role
  and the first would be left behind.

#### Revert

`enable_auto_password_rotation = false` (the job and trigger are deleted; the current password stays
valid), `rotation_propagation_delay_sec = 90`, and `db_name`/`db_user` back to their defaults if you
changed them.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** Schedule the SparkyFitness database export, take a backup on demand, and know how to restore one.

**You will:** move the backup CronJob schedule and retention · run an export now and find the file in the backup bucket · see what a restore needs, and which key.
**Time:** 25 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:** none. A restore (Step 4) needs a second deployment.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule for automated database backups. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Days to retain backup files. |
| `enable_backup_import` | `false` | **No** | Runs the import Job `<SERVICE>-db-import`, restoring `backup_file` into an **empty** database. It refuses a database that already has tables. Requires a database and a `backup_file` (plan-time checks). |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_format` | `"sql"` | Yes | Backup file format. |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

#### Step 2 — Apply

**Update**. The CronJob schedule and the backup job's retention setting are updated. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl get cronjob "$SERVICE-db-export" -n "$NS" -o jsonpath='{.spec.schedule}{"\n"}'          # 30 4 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now
kubectl create job lab-export-now --from=cronjob/"$SERVICE"-db-export -n "$NS"
kubectl wait --for=condition=complete job/lab-export-now -n "$NS" --timeout=600s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"    # a new backup-<time>.tar.gz
```

*Schedule, retention and export verified on `App_GKE`, Group 17; not re-run on SparkyFitness.*

#### Step 4 — A restore, if you need one

A backup made by this module holds the database **and** the shared disk with the uploaded photos. A backup can only be restored into an **empty** database; on a site that already has data the import stops and changes nothing. So restore into a new deployment, and keep the old one until you have checked the result.

**The key is not in the backup.** SparkyFitness stores the credentials of connected services (AI and food data providers, device accounts) under the key `SPARKY_FITNESS_API_ENCRYPTION_KEY`. The new site has to get it at its **first** deployment; on a site that exists the setting changes nothing. With another key the import stops before it changes anything. The output `data_key_secrets` of the old deployment names the secret; read the value with `gcloud secrets versions access latest --secret="<name>" --project="$PROJECT"`.

1. Find the newest backup file: `gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"`.
2. Create a second deployment with **another `application_name`**, the `application_version` of the old
   site and `deploy_application = false`. This makes the empty database and the backups bucket, but does
   not start SparkyFitness.
   Give it the old key now:

   ```hcl
   restore_data_keys = { SPARKY_FITNESS_API_ENCRYPTION_KEY = "<the old key>" }
   ```

3. Copy the file from bucket to bucket (that way it keeps its note about the key). `<NEW_SERVICE>` is the service name of the new
   deployment:
   `gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>.tar.gz" "gs://gcs-<NEW_SERVICE>-backups/"`
4. Update the new deployment. The job `<NEW_SERVICE>-db-import` restores the backup before SparkyFitness starts:

   ```hcl
   deploy_application   = true
   enable_backup_import = true
   backup_source        = "gcs"
   backup_file          = "<file>.tar.gz"   # the file name only
   backup_format        = "auto"            # taken from the file name
   ```

5. Sign in with an account of the **old** site, and check your entries and a photo. The old site's
   passwords apply, the administrator's too; the password in the new site's secret does not.
6. Set `enable_backup_import = false` and update once more. The restored data stays.

*These steps are read from the code; the restore was not run on SparkyFitness.*

#### Explore further

- Download the export (`gcloud storage cp "gs://gcs-$SERVICE-backups/backups/<file>" .`) and list what is inside (`tar tzf <file>`): `database.sql`, and the photos under `nfs_files/uploads/`.
- Try `enable_backup_import = true` with `backup_file = ""`: the plan fails.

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
| `enable_custom_sql_scripts` | `false` | **No** | Enable execution of custom SQL scripts from GCS. |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing custom SQL scripts. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix in GCS bucket for SQL scripts. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as database root user. |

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

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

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

> **Objective:** Understand the two public addresses this module creates — the Gateway's https address and the frontend's old http address — and control their static IPs and domains.

**You will:** inspect the Gateway the baseline already created · watch its certificate become ACTIVE · see its health check mirror `liveness_probe` · see the site move to https · learn what turning the Gateway off and renaming the static IP do.
**Time:** 30 min · **Cost:** a global external Application Load Balancer and a global static IP (already in the baseline), plus the frontend's regional IP · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create DNS `A` records if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes. The 'nfsserver' tag is required for NFS connectivity. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Enable custom domain via Kubernetes Gateway API with SSL certificates. |
| `application_domains` | `[]` | **No** | Custom domain names for the application. (e.g., ['sparkyfitness.example.com']) |
| `reserve_static_ip` | `true` | Yes | Reserve a static external IP for predictable endpoint configuration. |
| `static_ip_name` | `""` | **No** | Name for the reserved static IP. Leave empty to auto-generate. |

#### Step 1 — Configure

The baseline already has these values, so there is nothing to change for the Gateway itself:

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**What the Gateway covers.** It leads to the frontend, whose nginx passes `/api`, `/uploads`, `/mcp` and
`/health-data` on to the backend inside the cluster. `application_domains`, the certificate, IAP
(Lab 20) and Cloud Armor (Lab 21) therefore apply to the whole app.

**When the switch to https happens.** The certificate is only issued after the first deploy, so a new
site starts on its plain http address. The first **Update** after the certificate is ACTIVE moves the
site: its public address becomes `https://$HOST`, and the old address answers every request with a
308 redirect to it. A site that was installed before this feature needs two Updates, some ten
minutes apart: the first leads https to the pages, the second moves the site. If an Update stops with an
error during the move, run it again; the old address keeps working until then. The `https_status` output says why a site is, or is not yet, on https. With your
own domain the switch waits until the domain points to the Gateway. With `enable_cloud_deploy = true`
the pages stay on the plain address, because the Gateway then leads to one stage of the backend.

**Do not sign in while the site is on http:** the password travels unencrypted. Wait until `https_status` says
`https answers`.

**Changing the domain of a site that is already on https** interrupts it for the length of the Update: the old name
stops at once. If that Update fails, run it again; until then the site cannot be reached. Afterwards the site is on http
until the new certificate is ready, and the next Update moves it to https.

#### Step 2 — Apply

Nothing to apply. The baseline created a global IP `$SERVICE-gateway-ip`, a Gateway `$PREFIX-gateway`, an HTTPRoute `$PREFIX-route`, a `HealthCheckPolicy`, a `GCPBackendPolicy`, Certificate Manager objects `$SERVICE-cert-nipio` / `$SERVICE-cert-map`, and — separately — the frontend's regional `$SERVICE-frontend-ip`.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe (not health_check_config)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/health
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.timeoutSec}{"\n"}'      # 3600 (timeout_seconds)

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/health"   # 200
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"             # 200: the app
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'  # https://<a-b-c-d>.nip.io

OLD="http://$(kubectl get svc "$SERVICE-frontend" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')"
# The pages have their own Service behind the Gateway
kubectl get httproute -n "$NS" -o jsonpath='{range .items[0].spec.rules[*]}{.backendRefs[0].name}{"\n"}{end}'   # the last one: $SERVICE-frontend-pages

# After the certificate is ACTIVE and one more Update:
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$OLD/"      # 308 https://<a-b-c-d>.nip.io/
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE" --format="table(name,address,addressType)"

```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window. The Gateway path on this module was not measured in the reused record, which ran with `enable_custom_domain = false`.

#### Explore further

- **There is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` shows `ClusterIP`, and the frontend's own LoadBalancer only redirects once https answers, and from the start with IAP or Cloud Armor on.
- **Turn the Gateway off** with `enable_custom_domain = false` (not update-safe): the Gateway, its certificate and global IP are deleted and the backend Service becomes a `LoadBalancer` on a regional `$SERVICE-lb-ip` — the shape the 2026-09-08 record ran with. The site goes back to its plain http address.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate. Verify with `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Set `network_tags = ["lab-tag", "nfsserver"]` and confirm nothing changes (`kubectl get nodes -o wide` shows no new tags, NFS still mounted).

#### Watch out for

- Switching the Gateway on or off changes the **backend's** public address only; the frontend's `$SERVICE-frontend-ip` is reserved by the module itself and does not move.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

If you turned the Gateway off, setting `enable_custom_domain = true` again creates a new Gateway, IP and certificate — re-read `HOST` and `URL` (Task 1, step 3). Remove any DNS record you created.

---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (Lab 19's `enable_custom_domain = true`, or Lab 21's `enable_cloud_armor = true`); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enable Identity-Aware Proxy for authentication via Kubernetes Gateway. |
| `iap_authorized_users` | `[]` | Yes | User emails authorized to access via IAP. |
| `iap_authorized_groups` | `[]` | Yes | Google Groups authorized to access via IAP. |
| `iap_oauth_client_id` | `""` | Yes | OAuth client ID for IAP. Required when enable_iap is true. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth client secret for IAP. Required when enable_iap is true. |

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

Open `https://$HOST/` in a browser signed in as an authorised user: after sign-in you reach SparkyFitness. A user not on the list sees an IAP access-denied page. The old address only redirects while IAP is on: `curl -s -o /dev/null -w "%{http_code}\n" "$FRONT_URL/"` returns **308**. The Google sign-in itself was not tested on this module.

#### Explore further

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

`curl` to `https://$HOST/api/health` returns 200 again without a sign-in. Delete the OAuth client in the Console if you no longer need it.

---

### Lab 21 — Redis Cache (Group 21)

> **Objective:** Attach a Cloud Armor WAF to the Gateway, and understand the Redis variables the defaults inject into a SparkyFitness backend that does not use them.

**You will:** enable Cloud Armor and see a SQL-injection probe blocked at the Gateway · change the Redis port · set `redis_auth` and see `REDIS_URL` disappear and `REDIS_AUTH` appear as a secret.
**Time:** 30 min · **Cost:** a Cloud Armor policy · **Prerequisites / external setup:** none. SparkyFitness does not use Redis (the module's own description says so), so the Redis part inspects the injected configuration only.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Attaches a Cloud Armor security policy to the GKE Ingress backend. |
| `admin_ip_ranges` | `[]` | Yes | IP CIDR ranges permitted for administrative access. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the load balancer. |
| `enable_redis` | `true` | Yes | Enables the Foundation's generic Redis wiring (REDIS_HOST/PORT/URL env vars). SparkyFitness does not natively use Redis — left available as a generic Foundation capability for future backend versions. |
| `redis_host` | `""` | Yes | Hostname or IP of the Redis server. Leave blank to use the NFS server IP. |
| `redis_port` | `"6379"` | Yes | TCP port of the Redis server. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty for unauthenticated instances. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

#### Step 1 — Configure

**Cloud Armor and CDN in this group.** `enable_cloud_armor = true` creates a `<SERVICE>-waf-policy`
(OWASP rules plus rate limiting) and attaches it to the **Gateway**, in front of the pages and the API; `admin_ip_ranges` adds an
allowlist rule; `cloud_armor_policy_name` is not applied — the module always uses its own policy.
`enable_cdn` only forces the Gateway path; caching is not configured. While Cloud
Armor is on, the old http address only redirects.

```hcl
enable_cloud_armor = true
redis_port         = "6380"                      # visible change in the pod env
redis_auth         = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Step 2 — Apply

**Update**. A Cloud Armor policy is created and attached through the `GCPBackendPolicy`, the explicit-secrets Secret is updated and the backend pod is replaced. ~5 minutes; the WAF takes several more minutes to take effect at the edge.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

Compare with the baseline, where `REDIS_URL=redis://<nfs-ip>:6379` was present and `REDIS_AUTH` absent.

Cloud Armor, after a few minutes:

```bash
gcloud compute security-policies list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.securityPolicy}{"\n"}'
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/health?id=1%27%20OR%20%271%27=%271"     # 403 at the Gateway
curl -s -o /dev/null -w "%{http_code}\n" "$FRONT_URL/"       # 308: the old address only redirects
```

*Cloud Armor verified on `Odoo_GKE`, Group 21 — XSS/SQLi 403 after about 7 minutes; not re-run on SparkyFitness.*

#### Explore further

- Set `enable_redis = false`: all `REDIS_*` variables disappear. This matches what SparkyFitness actually needs, and it is what lets you turn `enable_nfs` off too (Lab 13). Not measured on this module.
- Point `redis_host` at a Memorystore instance's private IP (`gcloud redis instances list --region="$REGION"`) for a managed Redis.

#### Watch out for

- An app that reads `REDIS_URL` must build it itself once `redis_auth` is set, because the module stops composing a URL rather than embed the password in it.
- Pointing `redis_host` at a non-existent address deploys fine and fails only inside the app. With network segmentation (Lab 6) on, the NetworkPolicy allows egress to the configured Redis host.

#### Revert

```hcl
enable_cloud_armor = false
redis_port         = "6379"
redis_auth         = ""
```

---

### Lab 22 — VPC Service Controls & Audit Logging (Group 22)

> **Objective:** Turn on detailed Cloud Audit Logs for the project, and understand how the module builds — or honestly declines to build — a VPC Service Controls perimeter.

**You will:** enable data-access audit logs and read them back · request a VPC-SC perimeter in dry-run and read the module's own report of whether it was created.
**Time:** 15 min · **Cost:** increased Cloud Logging volume · **Prerequisites / external setup:** **[External setup required for VPC-SC]** the project must belong to an **organisation**, the deployer needs Access Context Manager admin at organisation scope, `admin_ip_ranges` must be non-empty, and a folder-nested project needs `organization_id`. In a RAD-managed project the VPC-SC fields are hidden. Audit logging needs nothing external.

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

curl -s "$FRONT_URL/api/health" >/dev/null     # generate a secret read on the next pod start, or wait a few minutes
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
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Scale** by changing `min_instance_count` / `max_instance_count` and clicking **Update** on the deployment details page — the module owns the workload spec and the HPA, so scaling is a configuration change, not a manual `kubectl scale` (a manual edit is overridden by the HPA or the next apply). The HPA never scales below 1 replica, so `min_instance_count = 0` does not park the app; to free cluster capacity on a lab project, delete the deployment when you are done (Task 6).

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; a new backend image builds, the frontend moves to the same tag, and the pods are replaced (Recreate while NFS is mounted, so expect a short backend gap). The backend applies new migrations on its first start.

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
   curl -s -o /dev/null -w "%{http_code}\n" "$FRONT_URL/api/health"     # 200 = backend up and reachable
   gcloud sql users list --instance="$INSTANCE" --project="$PROJECT"   # service-named migration user + <database user>_app
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # SparkyFitness backend (Node.js)
   kubectl logs -n "$NS" "$FE" --tail=50                      # frontend nginx access/error log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="sparkyfitness"` for the backend only, or `severity>=ERROR` for failures. The backend logs at `ERROR` by default; raise `log_level` (Lab 5) while diagnosing.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → SparkyFitness - GKE Dashboard**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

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
- **The frontend loads but sign-in or every API call fails:** check `$FRONT_URL/api/health`. A 502/504 there means the frontend's nginx cannot reach the backend — check the backend pod is Ready and the frontend's `SPARKY_FITNESS_SERVER_PORT` is `80` (the Service port, not 3010). A CORS or origin error in the browser means `SPARKY_FITNESS_FRONTEND_URL` does not match the address in the browser bar — set `public_uri` to the address you actually use (Lab 5).
- **The backend's `/` returns 401:** expected — the backend has no browser routes. Use the frontend (`service_url`).
- **Backend crash-loops with `permission denied to create role`:** the migration user lacks `CREATEROLE`. SparkyFitness's `db-init` grants it; a custom `initialization_jobs` list that replaced it with the foundation's generic script does not (Lab 11). Re-run SparkyFitness's `db-init`.
- **Backend cannot reach the database:** confirm the `cloud-sql-proxy` sidecar is running (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), the `db-create`/`db-init` Jobs succeeded, and `$PREFIX-secrets` exists. With network segmentation on (Lab 6), check the NetworkPolicy's Cloud SQL rule. After a password rotation, restart the backend (Lab 16).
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

**SparkyFitness-specific notes for teardown.** Deleting the deployment also releases the frontend's
regional IP `$SERVICE-frontend-ip`, which the module reserves itself. The backend's runtime role
`<database user>_app` was created by the backend, not by Terraform; it goes when the database is dropped with
the deployment, but if a teardown leaves the database behind, drop the role with it.

---

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Metadata only. |
| `credit_cost` | `300` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create and manage resources. |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `application_database_name` | `"gkeappdb"` | Yes | **Inert**: not passed by this module; the database is always named after `SERVICE`. |
| `application_database_user` | `"gkeappuser"` | Yes | **Inert**: not passed by this module; the user is always named after `SERVICE`. |
| `application_description` | see `variables.tf` | Yes | **Inert**: not passed by this module; the dashboard uses `description` (Group 3). |
| `application_display_name` | `"App_GKE Application"` | Yes | **Inert**: not passed by this module; the dashboard uses `display_name` (Group 3). |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY`. Declared but not passed by this module, so the foundation's default applies. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Socket path setting. On GKE the proxy listens on TCP loopback and this path is not mounted into the app container, so it has no visible effect. |
| `container_build_config` | see `variables.tf` | Yes | **Inert**: not passed by this module; the backend build comes from the SparkyFitness configuration. |
| `container_image` | `""` | Yes | **Inert**: not passed by this module. |
| `container_protocol` | `"http1"` | Yes | **Inert**: not passed by this module. |
| `container_resources` | see `variables.tf` | Yes | **Inert**: not passed by this module; size the backend with `cpu_limit`/`memory_limit` (Group 4). |
| `database_type` | `"POSTGRES"` | **No** | **Inert**: not passed by this module; the engine is PostgreSQL 15 from the SparkyFitness configuration. |
| `db_host_env_var_name` | `""` | Yes | **Inert**: the module hard-wires `SPARKY_FITNESS_DB_HOST`. |
| `db_name_env_var_name` | `""` | Yes | **Inert**: the module hard-wires `SPARKY_FITNESS_DB_NAME`. |
| `db_password_env_var_name` | `""` | Yes | **Inert**: the module hard-wires `SPARKY_FITNESS_DB_PASSWORD`. |
| `db_port_env_var_name` | `""` | Yes | **Inert**: the module hard-wires `SPARKY_FITNESS_DB_PORT`. |
| `db_user_env_var_name` | `""` | Yes | **Inert**: the module hard-wires `SPARKY_FITNESS_DB_USER`. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions after the database is provisioned. Only applies when database_type is a PostgreSQL variant (e.g., 'POSTGRES', 'POSTGRES_17'). Not referenced in deployment resources — used for input validation only (validates that database_type is a PostgreSQL variant when true). The extension list and enabled flag are injected from the application module configuration when this foundation module is called from a wrapper such as Django_GKE; setting this variable when deploying App_GKE standalone has no effect. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
| `network_name` | `""` | Yes | VPC to use; required only when several Services_GCP networks exist. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database after provisioning. Requires enable_postgres_extensions = true and a PostgreSQL database_type. Common extensions: 'postgis' (geospatial), 'uuid-ossp' (UUID generation), 'pg_trgm' (trigram text search), 'pgcrypto' (cryptographic functions). Not referenced — the extension list is derived from the application module configuration (local.selected_module.postgres_extensions) when called from a wrapper module, not from this variable directly. Setting this variable when deploying App_GKE standalone has no effect on deployment. |
| `prereq_subnet_cidr_override` | `""` | **No** | Inline VPC subnet override. Inline only. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for an inline instance (standalone only). |
| `sql_instance_name` | `""` | **No** | Use a specific Cloud SQL instance instead of discovering the Services_GCP one. |
| `extra_service_ports` | `[]` | Yes | Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod. Mirrors the App_GKE variable to satisfy convention checks; declared but NOT forwarded by this module, so setting it has no effect here. Defaults to an empty list, which renders exactly the Service this module rendered before. |
| `prereq_gke_master_cidr_override` | `""` | **No** | Inline cluster control-plane `/28`. Inline only. |
| `job_active_deadline_seconds` | `3600` | Yes | Wall-clock budget for a Kubernetes Job, measured from JOB CREATION - not from pod start. On Autopilot that distinction matters: the cluster scales to zero, so the first job after an idle period waits for a node to be provisioned and that wait is deducted from this budget before any work begins. It is also a single budget shared across all backoff_limit retries. Declared here to mirror the Foundation; main.tf does not forward it, so App_GKE's own default applies - the same inert pattern as job_execution_wait_timeout. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Rename what operators see on the dashboard, pin the SparkyFitness release both images use, and know which identity field must never change |
| Lab 4 — Runtime & Scaling | Scale the backend with the HPA, add a disruption budget, choose VPA vs HPA, and see a CPU/memory change replace the pod |
| Lab 5 — Environment Variables & Secrets | Configure SparkyFitness itself (sign-up, admin, logging, SMTP, public URL) and inject your own variables and Secret Manager secrets into the backend |
| Lab 6 — GKE Backend Config | Change session affinity, the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking the frontend-to-backend path |
| Lab 7 — StatefulSet / PVC | Convert the backend to a StatefulSet with a per-pod disk and prove a write–restart–read (SparkyFitness itself keeps its state in PostgreSQL) |
| Lab 10 — Observability | Tune the backend's probes through the settings that really drive them (they also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Chain your own Jobs after SparkyFitness's `db-init`, add a scheduled CronJob, and add a third sibling service next to the frontend |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | See why the default NFS mount exists (it provides Redis, which SparkyFitness does not use), move it, and prove files on it survive a restart |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the backend with GCS Fuse, write to it, encrypt it with CMEK, and read the probe settings this group also holds |
| Lab 16 — Database Backend | See which database names and users SparkyFitness really uses, read the `SPARKY_FITNESS_DB_*` connection variables, and run a real password rotation |
| Lab 17 — Backup & Maintenance | Schedule the database export CronJob, run a backup on demand, and see what a restore needs |
| Lab 18 — Custom SQL Scripts | Run your own ordered SQL scripts from a GCS bucket against the SparkyFitness database |
| Lab 19 — Access & Networking | Inspect the Gateway the baseline already puts in front of the app, see the site move to https, and control the static IPs |
| Lab 20 — Identity-Aware Proxy | Put IAP on the Gateway, in front of the whole app |
| Lab 21 — Redis Cache | Attach a Cloud Armor WAF to the Gateway, and see the Redis variables the defaults inject (SparkyFitness does not use them) |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
