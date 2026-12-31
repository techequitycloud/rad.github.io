---
title: "LiteLLM on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy LiteLLM on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# LiteLLM on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/LiteLLM_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the first
deploy and the `nip.io` certificate; each feature lab 15–40 minutes; every lab end to end about
9–10 hours.

LiteLLM is an open-source AI gateway: one OpenAI-compatible API in front of many model providers,
with virtual keys, per-key and per-team budgets, spend tracking and an admin UI. The **LiteLLM on
GKE Autopilot** module runs the LiteLLM proxy as a Kubernetes Deployment on the shared GKE
Autopilot cluster, listening on port 4000, with a Cloud SQL Auth Proxy sidecar to Cloud SQL for
PostgreSQL 15 and a Gateway API load balancer with a Google-managed `nip.io` certificate in front.
The LiteLLM-specific pieces come from the shared LiteLLM application configuration: a custom
image built from the `ghcr.io/berriai/litellm-database` release named in `application_version`
(default `main-stable`) whose start-up script builds
`DATABASE_URL` from the platform's `DB_*` variables (URL-encoding the password) and sets LiteLLM's
public base URL from the Gateway address; the `db-init` job that creates the database role and
database; `STORE_MODEL_IN_DB = true`, so models are managed in the UI and stored in the database;
and two generated secrets, the master key (the admin credential) and the salt key (which encrypts
provider API keys stored in the database). Everything else — networking, secrets, jobs, backups,
security and monitoring — comes from the App_GKE foundation. LiteLLM keeps all its state in
PostgreSQL.

This lab is about operating the **GKE module and the Google Cloud platform**, not LiteLLM's
routing features. It is many labs in one: everyone deploys and verifies a baseline, then you pick
the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  the first sign-in to the admin UI and a call to the API with the master key. Everyone does this.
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
| Task 1 | 1 | Deploy LiteLLM with defaults, reach it over HTTPS, sign in to the admin UI, call the API with the master key, and find every resource it created | 45–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rebuild LiteLLM with a new `application_version`, rename what operators see, and learn what the version selects | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Scale LiteLLM with the HPA, choose VPA vs HPA, and see a CPU/memory change replace the pod | 30 min | Yes (more pods) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets (such as a provider API key) into the pod, without losing the module's own defaults | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Shape the Kubernetes Service (ports, affinity), the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking traffic | 30 min | No | Service mesh needs ASM (not available in RAD-managed projects) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Convert the workload to a StatefulSet with a per-pod persistent disk and **prove** persistence with a write–restart–read | 35 min | Yes (a 10 GiB disk per pod) | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Keep the gateway available during node upgrades with a PodDisruptionBudget and two replicas | 20 min | Yes (a second pod) | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Read LiteLLM's liveness and readiness probes, see how the liveness path drives the Gateway health check, and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Chain your own Jobs after LiteLLM's `db-init`, add a scheduled CronJob, and a sibling service LiteLLM's pod reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Turn on the shared NFS mount (which LiteLLM itself does not use), prove files on it survive a restart, and see the rollout strategy change | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | See which database settings really name LiteLLM's database, add env-var aliases, and run a real password rotation | 40 min | Small (rotation job) | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Schedule the database export CronJob, run a backup on demand, and see which file a restore actually reads | 25 min | Small (backup bucket) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Run your own ordered SQL scripts from a GCS bucket against the LiteLLM database | 20 min | Negligible | You stage one bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspect the Gateway API load balancer LiteLLM already runs behind, move it to your own domain, and control its static IP | 30 min | Yes (global LB + IP, already in the baseline) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require a Google sign-in, limited to named users or groups, before anyone reaches the gateway, and see what that does to API clients | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor-cdn--redis-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, see why CDN does not suit a gateway, and see which Redis variables reach LiteLLM | 40 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy LiteLLM from the RAD platform, reach it over HTTPS, sign in to its admin UI, call its API,
  and locate every resource it provisions.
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
- **To route real model calls:** an API key for at least one model provider (added inside
  LiteLLM, Task 2). None of the feature labs needs one.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="litellm"            # application_name (Group 3) — change if you chose another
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
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy)
export WL="deploy/$SERVICE"                # becomes sts/$SERVICE in Lab 7
# If the project has several database servers, this takes the first: compare it with
# the site's output database_instance_name.
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
export MASTER_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~$PREFIX AND name~litellm-master-key" --format="value(name)" --limit=1)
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

What the defaults give you: one LiteLLM pod (2 vCPU / 2 GiB) autoscaled from 1 to 3 pods by an
HPA; a Deployment with the `RollingUpdate` strategy (NFS is off); a Cloud SQL Auth Proxy sidecar,
so LiteLLM reaches PostgreSQL on `127.0.0.1`; an HTTP startup probe on `/health/readiness` and an
HTTP liveness probe on `/health/liveliness`; a Gateway with a reserved global IP, a
Google-managed certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname
(`enable_custom_domain = true`); a PostgreSQL database and user named after the service; the
master-key, salt-key and database-password secrets in Secret Manager; the foundation's
`gcs-<service>-backups` bucket; a nightly database-export CronJob; and a PodDisruptionBudget.
NFS and Redis are off.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **LiteLLM (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   LiteLLM image with Cloud Build, creates the secrets, the namespace, the Kubernetes Secrets
   synced from Secret Manager and the buckets, and runs the one-shot jobs: the foundation's
   `db-create`, then LiteLLM's `db-init`. Finally it creates the Deployment — on first start
   LiteLLM applies its Prisma schema before it reports ready — and the Gateway. A first deploy
   takes roughly **25–40 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the shell-variable block from **Prerequisites** so
   `NS`, `SERVICE`, `PREFIX` and the secret names are populated, then list what is in the
   namespace and find the public address:

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the LiteLLM Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`, so nothing can bypass Cloud
   Armor (Lab 21). A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it
   reports `PROGRAMMED`, and the `nip.io` certificate typically takes 10–60 minutes to become
   `ACTIVE`; wait before diagnosing anything.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `project_id` | *(required)* | **No** | The Google Cloud project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm LiteLLM is up through the Gateway and connected to its database:

   ```bash
   curl -s "$URL/health/liveliness"; echo                        # I'm alive!
   curl -s "$URL/health/readiness"; echo                         # JSON including "db":"connected"
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/health"        # 401: needs a key
   ```

   These are the answers recorded in the 2026-09-12 test.

2. Check the URL and database settings LiteLLM was given:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo GKE_SERVICE_URL=$GKE_SERVICE_URL; echo DB_HOST=$DB_HOST DB_NAME=$DB_NAME DB_USER=$DB_USER; echo STORE_MODEL_IN_DB=$STORE_MODEL_IN_DB'
   kubectl logs -n "$NS" "$WL" -c "$APP" | grep -E "DATABASE_URL constructed|PROXY_BASE_URL|Starting LiteLLM"
   ```

   Expect `GKE_SERVICE_URL` = `https://<ip-with-dashes>.nip.io` (the same as `$URL`),
   `DB_HOST=127.0.0.1` (the proxy sidecar), `DB_NAME`/`DB_USER` equal to the service name with
   underscores, and `STORE_MODEL_IN_DB=true`. The log shows the start-up script building
   `DATABASE_URL` and `Set PROXY_BASE_URL from GKE_SERVICE_URL: https://…nip.io`: the module's own
   value for `PROXY_BASE_URL` is the in-cluster address, which the script replaces with the public
   one. `DATABASE_URL` is not in the pod spec; it is built at start with the password URL-encoded.

3. Check the liveness path at the pod, the way kubelet calls it:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import urllib.request as u; print(u.urlopen('http://127.0.0.1:4000/health/liveliness').status)"
   # 200
   ```

4. Call the API with the master key, then sign in to the admin UI:

   ```bash
   MASTER_KEY=$(gcloud secrets versions access latest --secret="$MASTER_SECRET" --project="$PROJECT")
   curl -s "$URL/v1/models" -H "Authorization: Bearer $MASTER_KEY"; echo
   ```

   The model list is empty on a new deployment: the module configures no providers, and with
   `STORE_MODEL_IN_DB = true` you add models in the admin UI. Open `$URL/ui` and sign in. The
   module sets neither `UI_USERNAME` nor `UI_PASSWORD`, so LiteLLM falls back to its upstream
   default: username **`admin`**, password = the master key. The gateway is public behind the
   Gateway; the master key is what protects it.

5. *(Optional, needs a provider key.)* In the admin UI open **Models → Add Model**, choose a
   provider and paste its API key; LiteLLM stores it in the database, encrypted with the salt key.
   Then create a virtual key with a budget:

   ```bash
   curl -s "$URL/key/generate" -H "Authorization: Bearer $MASTER_KEY" \
     -H "Content-Type: application/json" -d '{"max_budget": 1}'; echo
   ```

   This step has not been run on this module for the lab.

6. See what else the baseline created:

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~litellm OR name~$SERVICE" --format="value(name)"
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"
   ```

   **Never rotate `LITELLM_SALT_KEY`.** It encrypts the provider API keys LiteLLM stored in the
   database; a new salt key leaves every stored model credential unreadable. Rotating the master
   key changes the admin login and every call that uses it.

---

## Part 2 — Feature labs

### Lab 2 — Deployment Identity (Group 2)

> **Objective:** Send monitoring alerts to named people and apply cost-attribution labels to every resource the module creates.

**You will:** add `support_users` and see the notification channels, default alerts and GKE dashboard appear · add `resource_labels` and confirm they land on an **already existing** namespace, Deployment and bucket.
**Time:** 15 min · **Cost:** none beyond alert/dashboard objects · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users to be granted access to the Google Cloud project, monitoring alerts and notifications. |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources created by this module. (e.g., &#123; env = "prod", team = "ai" }) |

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
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/health/liveliness" >/dev/null; done`) to see request and CPU panels move.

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

> **Objective:** version LiteLLM deliberately, rename what operators see, and know what the version selects.

**You will:** bump `application_version` and watch a new build and rollout · set a display name
and description · see how the tag picks a LiteLLM release.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"litellm"` | **No** | Internal identifier for the application. Used as a base name for the Kubernetes deployment and Secret Manager secrets. Must be lowercase with no spaces. (e.g., 'litellm', 'litellm-prod') |
| `display_name` | `"LiteLLM AI Gateway"` | Yes | Human-readable name for the application. Shown in the platform UI and monitoring dashboards. (e.g., 'LiteLLM AI Gateway') |
| `description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'LiteLLM AI Gateway - Unified LLM API proxy') |
| `application_version` | `"main-stable"` | Yes | Version tag applied to the container image and used for deployment tracking. (e.g., 'main-stable', 'v1.74.0') |

**What each setting really does in this module.**

- `application_version` **chooses the LiteLLM release**. It is the tag of the
  `ghcr.io/berriai/litellm-database` image the build starts from, and the tag of the image built.
  A tag that does not exist makes the build fail, and the running site stays as it was. Moving to
  a newer release can upgrade the database, which cannot be undone without a backup. The default,
  `main-stable`, is a moving tag: a rebuild on it can bring a newer release.
- `display_name` titles the deployment's dashboard (Lab 2); `description` is recorded in the
  module configuration.

This lab uses `v1.110.4`, a fixed tag that was the same image as `main-stable` when this guide
was written. `main-stable` moves, so your deployment may run a newer release by now (the admin UI
shows the version). If it does, use that release's tag instead: do not move to an older one. Take
a backup first (Lab 17).

#### Step 1 — Configure

```hcl
application_version = "v1.110.4"                    # was "main-stable" — forces a new build and rollout
display_name        = "LiteLLM AI Gateway (lab)"
description         = "LiteLLM gateway — lab walkthrough"
```

#### Step 2 — Apply

**Update**. The version change runs Cloud Build (about 3–5 minutes), then the pods are replaced
(`RollingUpdate`: a new pod becomes Ready before an old one stops).

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'   # …/litellm:v1.110.4
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
kubectl get pods -n "$NS" -l app="$APP"                                  # new pods, all containers Ready
curl -s "$URL/health/readiness"; echo                                   # database still connected
```

Your models and keys survive: they live in Cloud SQL, not in the pod. The pods use
`imagePullPolicy: Always` for custom images, so a rebuilt image under a reused tag is still
pulled.

#### Watch out for

- **A newer release can upgrade your database.** LiteLLM applies its own database migrations on
  start, both for a newer `application_version` and for a rebuild on `main-stable`, which moves.
  An upgrade cannot be undone without a backup, so take one (Lab 17) before a change.
- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded
  in every resource name; a change creates a new namespace, database and secrets — including a new
  salt key, so stored provider keys could not be carried over — and orphans the old ones.

#### Revert

```hcl
application_version = "main-stable"      # another build; it can bring a newer release
display_name        = "LiteLLM AI Gateway"
```

Restore the default `description` too.

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Control how many pods run and how big they are, choose between horizontal (HPA) and vertical (VPA) autoscaling, and learn which runtime settings are applied only when the workload is created.

**You will:** raise the HPA floor and ceiling and watch a second pod appear · lengthen the load-balancer timeout · change the size of the pod and see it replaced · see the plan refuse VPA with a minimum above 1.
**Time:** 30 min · **Cost:** each extra pod is billed for its requested CPU/memory (Autopilot bills requests) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Set to true to deploy the application infrastructure. When false, only shared resources (secrets, storage, IAM) are created without deploying the actual GKE workload. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enable Vertical Pod Autoscaling (VPA). When enabled, HPA based on CPU/Memory is disabled to avoid conflicts. |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas to keep running at all times. Set to 1 or more to avoid cold starts for the LLM proxy. (e.g., 1) |
| `max_instance_count` | `3` | Yes | Maximum number of pod replicas allowed to run concurrently. (e.g., 3) |
| `timeout_seconds` | `600` | Yes | Request timeout in seconds (0-3600). Increase for long-running LLM inference calls. (e.g., 600) |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod for secure Unix socket connections to Cloud SQL. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image into Artifact Registry before deployment. Recommended to avoid GHCR rate limits. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Kubernetes Service resource. |
| `cpu_limit` | `"2000m"` | Yes | CPU limit for each container instance. (e.g., '2000m' for 2 vCPUs) |
| `memory_limit` | `"2Gi"` | Yes | Memory limit for each container instance. LiteLLM requires at least 512Mi; 2Gi recommended for production. (e.g., '2Gi') |
| `container_port` | `4000` | Yes | TCP port that LiteLLM listens on inside the container. Defaults to 4000. |

**Module-specific notes.** On this module `cpu_limit` and `memory_limit` are the live size
settings; they reach the pod through the LiteLLM configuration, and the foundation's
`container_resources` (a platform-wiring variable here) is ignored. Keep `memory_limit` at 2 GiB
or more: LiteLLM crashes on start below that (recorded on the Cloud Run variant), even though
this variable's own description says 512 MiB. `container_port` must stay `4000`, where the
start-up script starts LiteLLM. LiteLLM resets budgets from a scheduler inside each running pod;
on GKE the HPA never goes below one pod, so that scheduler always has a pod to run in.

#### Step 1 — Configure

```hcl
min_instance_count = 2          # HPA floor: a second pod starts
max_instance_count = 5          # HPA ceiling / cost cap
timeout_seconds    = 600        # LB backend timeout (visible from Lab 19 on)
cpu_limit          = "3000m"   # the pod is replaced with this size (see Verify)
memory_limit       = "4Gi"
```

#### Step 2 — Apply

**Update**. The HPA is updated in place and scales the Deployment to 2 pods within a minute or two. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Expected: the HPA shows `2/5` and two pods run. The resource columns show the sizes you set (Autopilot can round a size up to one it allows): the pods are replaced with the new size. *Read from the code (`App_GKE/container_sizes.tf`); the linked record is older.*

#### Explore further

- **Prove the plan guard:** set `enable_vertical_pod_autoscaling = true` while `min_instance_count = 2`. The update fails at plan with *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Then try `min_instance_count = 1` with VPA on: it applies, `kubectl get vpa -n "$NS"` shows `$SERVICE-vpa`, and `kubectl get hpa -n "$NS"` shows **No resources found**.
- **Prebuilt image:** `container_image_source = "prebuilt"` with an empty `container_image` fails the plan — try it to see the message. A real prebuilt image must listen on `container_port` and answer the probe path, or the rollout never becomes Ready.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.
- `max_instance_count` × the DB connections per pod must stay under Cloud SQL's `max_connections`.
- Keys, models and spend are shared through the database, so extra pods agree on them. Request-rate limits that must hold across pods are a LiteLLM concern: upstream recommends Redis for them (Lab 21). Not tested on this module.
- `timeout_seconds` is the load balancer's backend timeout; long streaming completions need it above their longest response time.

#### Revert

```hcl
min_instance_count = 1
max_instance_count = 3
timeout_seconds    = 600
cpu_limit          = "2000m"
memory_limit       = "2Gi"
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

The HPA scales back to one pod.

---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Deliver configuration and secrets to the pod safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** create a Secret Manager secret and inject it as an env var · add plain env vars · watch a value named like a token become a `secretKeyRef` · read the rotation schedule.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | see `variables.tf` | Yes | Static environment variables for the application. (e.g., &#123; LITELLM_LOG = "INFO", NUM_WORKERS = "1" }) |
| `secret_environment_variables` | `{}` | Yes | Environment variables from Secret Manager. Map environment variable name to Secret Manager secret name. (e.g., &#123; OPENAI_API_KEY = "my-openai-key" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created before proceeding. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Set to null to disable. (e.g., '2592000s') |

#### Step 1 — Configure

Create the secret first (a reference to a missing secret fails the deployment). Pin the replica to your region — RAD-managed projects refuse globally replicated secrets:

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

Then in **Update**:

```hcl
environment_variables = {
  LITELLM_LOG   = "INFO"                    # restate the module's defaults: this map REPLACES them
  NUM_WORKERS   = "1"
  LAB_GROUP     = "5"                       # plain config, visible in the pod spec
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/health/liveliness"   # sentinel replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/health/liveliness / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/health/liveliness
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

LiteLLM ignores the `LAB_*` variables; they only show the mechanism. Real LiteLLM settings go in
the same two maps — for example a provider key as an environment variable
(`secret_environment_variables = { OPENAI_API_KEY = "<a secret you created>" }`) for a model you
define to read it, as an alternative to storing the key in the admin UI.

**This module's `environment_variables` has a non-empty default** (`LITELLM_LOG = "INFO"`,
`NUM_WORKERS = "1"`). A map you enter replaces it, so restate both, as above.

A pod whose containers are all `Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting.

#### Explore further

- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). The Secret Manager → Kubernetes sync rotates about every **120 s**, so within ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` shows `v2`. The **running** process keeps the old value — env vars are read at start — until you restart it: `kubectl rollout restart "$WL" -n "$NS"`.
- Try a name with a double underscore (`LAB__KEY`) and observe the sync rejecting it.

#### Watch out for

- The referenced secret must exist before the update; otherwise the plan or the pod start fails.
- `secret_rotation_period` does not rotate anything — it only schedules notifications.
- Do not put `LITELLM_MASTER_KEY` or `LITELLM_SALT_KEY` in these maps; the module already injects both from Secret Manager.
- Rotated values reach the Kubernetes Secret in ~2 minutes but reach the **pod** only on restart.

#### Revert

```hcl
environment_variables        = { LITELLM_LOG = "INFO", NUM_WORKERS = "1" }
secret_environment_variables = {}
secret_propagation_delay     = 30
```

Then delete the lab secret: `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — GKE Backend Config (Group 6)

> **Objective:** Shape how the workload is exposed inside the cluster and how it rolls out, and isolate the namespace with a NetworkPolicy without cutting off real traffic.

**You will:** add a second Service port · switch session affinity · set the grace period and rollout timeout · enable network segmentation and prove the app still serves and still reaches its database and Redis.
**Time:** 30 min · **Cost:** none · **Prerequisites / external setup:** service mesh requires Cloud Service Mesh on the cluster and is not available in RAD-managed projects; the `prereq_*` CIDRs only apply to an inline cluster (not this lab's foundation path).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. Requires Cloud Service Mesh on the cluster. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type: 'ClusterIP' (internal only), 'LoadBalancer' (external access), or 'NodePort'. 'ClusterIP' alone does not make the site internal: also set enable_custom_domain to false, and leave enable_cdn and enable_cloud_armor off. |
| `workload_type` | `null` | **No** | Kubernetes workload type: 'Deployment' (stateless) or 'StatefulSet' (stateful). |
| `termination_grace_period_seconds` | `30` | Yes | Seconds Kubernetes waits after sending SIGTERM before forcibly terminating the container. Valid range: 0–3600. (e.g., 30) |
| `enable_network_segmentation` | `false` | **No** | Enable Kubernetes NetworkPolicies for micro-segmentation, restricting pod-to-pod traffic within the namespace. |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy into. Leave empty to auto-discover a Services_GCP-managed cluster. (e.g., 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Kubernetes namespace in which to deploy the application resources. Leave empty to auto-generate from application_name and tenant_id. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"ClientIP"` | Yes | Session affinity mode for the Kubernetes Service. Use 'ClientIP' for sticky sessions or 'None' for round-robin. |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes Deployment rollout to complete. Increase for clusters pulling large images. (e.g., 1800) |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

```hcl
extra_service_ports = [{
  name        = "metrics"     # must be unique among the Service's ports
  port        = 9090          # TCP only: one L4 LB cannot mix TCP and UDP
  target_port = 4000          # LiteLLM has a single port
  protocol    = "TCP"
}]
session_affinity                 = "None"   # spread requests across pods
termination_grace_period_seconds = 45
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Step 2 — Apply

**Update**. The Service is updated in place, a NetworkPolicy is created, and the pod template change triggers a rollout. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{range .spec.ports[*]}{.name} {.port}->{.targetPort}/{.protocol}{"\n"}{end}{.spec.sessionAffinity}{"\n"}'
# http 80->4000/TCP, metrics 9090->4000/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 RollingUpdate

# The policy did not cut anything off: external traffic through the Gateway still works
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health/liveliness"     # 200
```

Then check `curl -s "$URL/health/readiness"` still reports the database connected: that proves the
pod still reaches Cloud SQL through the proxy. The extra port is on the Service only (the Gateway
routes port 443 to the main port), and Redis is off on this module unless you turned it on in
Lab 15.

The NetworkPolicy explicitly allows the load balancer and health-check ranges, client traffic on the container port (an L4 load balancer preserves the client IP), DNS, HTTPS to Google APIs, egress to the real Cloud SQL private IP and to the Redis host.

#### Explore further

- Set `deployment_strategy = "Recreate"` and do a version bump: every old pod stops before a new one starts, so there is a gap. The default `RollingUpdate` is inferred because NFS is off.
- `service_type` has no visible effect while the Gateway is on: the Service is created as `ClusterIP` anyway (Lab 19). Reach it directly with `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`.
- `namespace_name = "lab-shared"` (on a fresh deployment) places the app in a namespace you name; `NS` and `SERVICE` then differ.

#### Watch out for

- Enable segmentation only after mapping the app's real traffic. The module covers DB, Redis, DNS, Google APIs and the LB; anything else (a third-party API on a non-443 port, another namespace) is blocked. Whether HTTPS to non-Google model providers is allowed by the policy was not checked on this module — send a real completion after enabling it.
- `extra_service_ports` must stay TCP-only on a LoadBalancer Service — mixing UDP leaves the Service stuck permanently.
- `configure_service_mesh = true` in a RAD-managed project fails at apply with `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Revert

```hcl
extra_service_ports              = []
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
| `stateful_pvc_enabled` | `null` | **No** | Enable Persistent Volume Claim for StatefulSet. Only used when workload_type is 'StatefulSet'. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet. (e.g., '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Filesystem path inside each pod container where the per-pod PVC is mounted. (e.g., '/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass used to provision the StatefulSet PVCs. (e.g., 'standard-rwo') |
| `stateful_headless_service` | `null` | **No** | Create a headless service for the StatefulSet to enable stable network identities. |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created, updated, and deleted. Use 'OrderedReady' or 'Parallel'. |
| `stateful_update_strategy` | `null` | Yes | Update strategy for the StatefulSet. Use 'RollingUpdate' or 'OnDelete'. |
| `stateful_fs_group` | `0` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Set to 0 to leave unset. |

**On this module the PVC is a mechanism exercise only.** LiteLLM keeps all its data in
PostgreSQL and writes nothing to `/srv/appdata`; the marker file below is yours.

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
stateful_fs_group              = 1000            # the LiteLLM image runs as root (USER root), so this is not needed to write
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
curl -s -o /dev/null -w "%{http_code}\n" "$URL/health/liveliness"   # 200: still serving
```

#### Explore further

- With NFS on (Lab 13), try `stateful_pvc_mount_path = "/mnt/nfs"`: the plan fails — *"A container cannot mount two volumes at one path."*
- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails along with the size/path companions if they are missing.
- Raise `min_instance_count` to 2: a second pod `$SERVICE-1` starts only after `-0` is Ready (`OrderedReady`) and gets its **own** PVC `data-$SERVICE-1` — per-pod storage is not shared storage (use NFS, Lab 13, for that).

#### Watch out for

- `stateful_fs_group` is create-time only on a StatefulSet: changing it later applies green and changes nothing.
- Changing `stateful_pvc_storage_class` later affects only new PVCs; existing disks keep their class with no plan diff.
- The default class is SSD-backed and the regional `SSD_TOTAL_GB` quota is small on lab projects; scaling to zero **keeps** PVCs.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a provider bug). The change has usually landed: run **Update** again unchanged; it completes.

#### Revert

```hcl
workload_type                  = null               # back to the inferred Deployment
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

> **Objective:** Keep the app serving through voluntary disruptions such as Autopilot node upgrades, and spread replicas across failure domains.

**You will:** run two replicas with a PDB that allows exactly one eviction · learn which PDB values block drains forever.
**Time:** 20 min · **Cost:** a second pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget that limits how many pods can be simultaneously unavailable during voluntary disruptions. |
| `pdb_min_available` | `"1"` | Yes | Minimum number or percentage of pods that must remain available during voluntary disruptions. (e.g., '1', '50%') |

#### Step 1 — Configure

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
```

#### Step 2 — Apply

**Update**. The PDB is updated and the HPA scales to 2. ~5–10 minutes. On a StatefulSet (if you kept Lab 7) you may see the provider's "Missing Resource Identity" error — re-run **Update**.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
```

#### Explore further

- Set `pdb_min_available = "50%"` with `min_instance_count = 1`: `ALLOWED DISRUPTIONS` is `0` — 50% of one replica rounds up to one, so a single pod can never be evicted voluntarily.
- Set `pdb_min_available = "5"` with `max_instance_count = 5`: the plan fails — a PDB requiring every replica would block node drains permanently.

#### Watch out for

- A PDB whose minimum equals the replica count blocks every drain and GKE upgrade. Keep a margin.
- At the baseline (one pod, `pdb_min_available = "1"`) the PDB allows **zero** disruptions, so a node drain waits on it. Two replicas, as in this lab, is the setting that makes the PDB useful.

#### Revert

```hcl
min_instance_count = 1
max_instance_count = 3
pdb_min_available  = "1"
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** understand LiteLLM's probes and how the liveness path drives the Gateway health check, then add synthetic and metric-based monitoring.

**You will:** read the live probes and the Gateway health check · see which probe variables are
live on this module · create an uptime check against the `nip.io` host · add a custom alert
policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:**
Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Kubernetes liveness probe. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Kubernetes startup probe. LiteLLM runs database migrations on startup; use a generous timeout. |
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration for LiteLLM. Uses /health/readiness which validates DB connectivity and confirms Prisma migrations have completed before traffic is routed to the pod. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration for LiteLLM. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Monitors service availability. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |

**Which probe settings are live.** `startup_probe` and `liveness_probe` reach the pod through the
LiteLLM configuration. `startup_probe_config` and `health_check_config` are **not used** on this
module. `liveness_probe` drives kubelet's liveness *and* readiness probes and, because the
foundation mirrors it into the Gateway's `HealthCheckPolicy`, the load-balancer health check as
well — which needs a **literal 200**. The defaults are deliberate:

- `startup_probe`: HTTP `/health/readiness`, up to 30 × 10 seconds. It answers 200 only once the
  database is connected, which covers LiteLLM's first-start schema work.
- `liveness_probe`: HTTP `/health/liveliness` every 30 s. It answers 200 *I'm alive!* without
  touching the database, so a database outage does not make kubelet restart a healthy process in
  a loop it cannot fix, nor the Gateway drop every pod at once. The 2026-09-12 test reviewed this
  choice and kept it.

#### Step 1 — Configure

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/health/liveliness"    # answers 200 without a key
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
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].readinessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].startupProbe.httpGet.path}{"\n"}'
# /health/liveliness  /health/liveliness  /health/readiness
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /health/liveliness

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /health/liveliness   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions.

#### Explore further

- Point the uptime check at `/health/readiness` to be paged when the database is unreachable too;
  that is a reasonable choice for an uptime check, unlike for the liveness probe.
- Edit `health_check_config` and apply: the pod's probes and the `HealthCheckPolicy` do not
  change — confirming which variable is live.

#### Watch out for

- **Do not set `liveness_probe.path` to `/health`.** It needs a key and answers 401: kubelet
  would restart the pod and the Gateway would serve 503.
- Do not point the liveness probe at `/health/readiness` either: a short database outage would
  then take every pod out of the Gateway at once.
- `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; the HTTP response
  through the Gateway is the signal.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/health/liveliness" }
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
| `initialization_jobs` | `[]` | Yes | Kubernetes jobs for initialization tasks. The default job creates the LiteLLM database and user. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | List of CronJobs to deploy. |
| `additional_services` | `[]` | **No** | List of additional Kubernetes services to deploy alongside LiteLLM. Removing an entry that has a persistent_volume deletes that disk with its data. |

#### Step 1 — Configure

```hcl
initialization_jobs = [
  {                                   # optional: replaces the built-in db-init with an equal job
    name             = "db-init"
    description      = "Create LiteLLM Database and User"
    image            = "postgres:15-alpine"
    script_path      = "../LiteLLM_Common/scripts/db-init.sh"
    secret_env_vars  = {}                 # as in the default; the foundation injects DB_PASSWORD and ROOT_PASSWORD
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
kubectl exec -n "$NS" "$WL" -c "$APP" -- python3 -c \
  "import os, urllib.request as u; print(u.urlopen(os.environ['NGINX_URL']).status)"
# 200
```

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Jobs you list in `initialization_jobs` run **alongside** the built-in `db-init`. A job with the same name **replaces** the built-in one, so it must do the same work.
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods are billed like any pod. LiteLLM itself makes no use of `NGINX_URL`; it only shows the mechanism.
- The `db-init` job creates LiteLLM's role and database. A list without it leaves a fresh deployment with no database user, and LiteLLM cannot start.
- LiteLLM's own periodic work (budget resets, spend roll-ups) runs inside the pod, not as a CronJob; you do not need one for it.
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
| `enable_cicd_trigger` | `false` | Yes | Enable automated Cloud Build trigger for CI/CD. |
| `github_repository_url` | `""` | Yes | GitHub repository URL for automated CI/CD. (e.g., 'https://github.com/username/repo') |
| `github_token` | `""` | Yes | GitHub Personal Access Token. Required when enable_cicd_trigger is true. |
| `github_app_installation_id` | `""` | Yes | GitHub App installation ID for Cloud Build. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Cloud Build trigger configuration for automated CI/CD pipeline. |
| `enable_cloud_deploy` | `false` | **No** | Enable Google Cloud Deploy for a managed Dev → Staging → Prod promotion pipeline. Requires enable_cicd_trigger = true. |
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

> **Objective:** turn on the shared NFS mount, prove files on it survive a pod replacement, and see how NFS changes the rollout strategy and provides Redis.

**You will:** enable NFS at a path of your choice · write, restart, read · compare
`NFS_SERVER_IP` with `REDIS_HOST` · see the update strategy switch to `Recreate`.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod as a shared persistent volume. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Only used when enable_nfs is true. (e.g., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**LiteLLM does not use the share.** It keeps all its state in PostgreSQL. NFS is off by default;
turning it on is a mechanism exercise, and it is what lets Lab 21 use the default Redis host,
which is the NFS server. `nfs_instance_name` and `nfs_instance_base_name` name the NFS server to
use or create; leave them alone on a `Services_GCP` foundation.

#### Step 1 — Configure

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/shared"
nfs_volume_name = "lab-nfs-vol"
```

#### Step 2 — Apply

**Update** (warning: `enable_nfs` is not update-safe). The pod template changes, the update
strategy becomes `Recreate`, and the pods are replaced — a short outage for API clients.
~5 minutes.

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

# NFS would also carry Redis (empty REDIS_HOST unless Lab 21 turned Redis on)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Explore further

- Set `enable_redis = true` with no `redis_host` while NFS is off: the plan fails, because the
  default Redis host **is** the NFS server.

#### Watch out for

- With NFS on, every rollout stops the old pods before starting new ones: version bumps gain an
  outage they did not have before. For a gateway other programs call, keep NFS off unless you
  need it for Redis.
- Mount the share where the app **actually writes**; only a write–restart–read proves it.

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

> **Objective:** Provision an application bucket, mount it into the pod with the GCS Fuse CSI driver, write to it as the non-root app user, and encrypt it with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` with ownership mount options · write a file from the pod and find it in the bucket · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | Cloud Storage buckets to create for the application. |
| `gcs_volumes` | `[]` | **No** | GCS FUSE volume mounts via CSI driver. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and grants the GCS service account encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables at-rest encryption of container images with a customer-managed key. |
| `max_images_to_retain` | `7` | Yes | Maximum number of container images to keep in Artifact Registry. Set to 0 to disable. |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion. Set to 0 to disable.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

**LiteLLM does not read or write any bucket.** The LiteLLM configuration creates none — only the
foundation's `backups` bucket exists — and LiteLLM keeps its data in PostgreSQL. Buckets and mounts
you add here are for your own use.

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
  # writable by a non-root process (the LiteLLM image runs as root, so it can write either way)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=999", "gid=999", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Step 2 — Apply

**Update** (warning: `storage_buckets` and `manage_storage_kms_iam` are not update-safe). A bucket and possibly a KMS key are created, and the pod is recreated with the Fuse sidecar. ~8 minutes.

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

- The GKE Fuse driver does not default to a writable owner for non-root users, which is what the `uid`/`gid` options are for. The LiteLLM image runs as root, so on this module the write succeeds with or without them; an app running as a non-root user would get `Permission denied` without them.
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

### Lab 16 — Database Backend (Group 16)

> **Objective:** Adapt the database connection to an application's expected variable names, understand which DB settings are inert or dangerous, and run a real password rotation.

**You will:** add alias env vars for host/user/name/port/password · confirm `application_database_name`/`user` rename nothing · enable automatic password rotation, trigger it, and confirm the app reconnects.
**Time:** 40 min · **Cost:** small (a rotation Cloud Run Job, a dispatcher service and an Eventarc trigger) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length in characters of the randomly generated database user password. Valid range: 16–64. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_mysql_plugins` | `false` | Yes | Enable automatic installation of MySQL plugins. Only applicable when using MySQL databases. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. |
| `db_name` | `"litellm_db"` | Yes | Name of the database to create. (e.g., 'litellm_db') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"litellm_user"` | Yes | Username of the database user. (e.g., 'litellm_user') Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `enable_auto_password_rotation` | `false` | Yes | Deploys an automated database password rotation job. Requires secret_rotation_period to be set. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a password rotation event before restarting the application. (e.g., 90) |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**LiteLLM-specific notes.**

- `db_name` and `db_user` are **not used for naming**: the foundation creates the database and
  user under names derived from the service name and injects those as `DB_NAME` and `DB_USER`,
  from which LiteLLM's start-up script builds `DATABASE_URL`. The step below proves they are
  inert.
- `enable_mysql_plugins` and `mysql_plugins` do not apply: LiteLLM runs on PostgreSQL only, and
  its start-up script builds a `postgresql://` URL. `database_type` is a platform-wiring variable
  here (Appendix); leave it at PostgreSQL.
- LiteLLM does not need the `DB_*` aliases; the ones below only show the mechanism.

#### Step 1 — Configure

```hcl
db_name                        = "labgkedb"          # set to prove it is inert
db_user                        = "labgkeuser"
db_host_env_var_name           = "MYAPP_DB_HOST"     # aliases for an app expecting other names
db_user_env_var_name           = "MYAPP_DB_USER"
db_name_env_var_name           = "MYAPP_DB_NAME"
db_port_env_var_name           = "MYAPP_DB_PORT"
db_password_env_var_name       = "MYAPP_DB_PASSWORD"
enable_auto_password_rotation  = true
rotation_propagation_delay_sec = 120
```

#### Step 2 — Apply

**Update**. The pod rolls with the new env vars; the rotation job, dispatcher and trigger are created. ~8 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# Aliases carry the same values as the standard names
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'for v in HOST USER NAME PORT; do echo "$v: $(printenv DB_$v) / $(printenv MYAPP_DB_$v)"; done; [ "$DB_PASSWORD" = "$MYAPP_DB_PASSWORD" ] && echo "password alias matches"'
# HOST: 127.0.0.1 / 127.0.0.1 ...

# application_database_name/user created nothing
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep -c labgkedb   # 0

# Rotation machinery
gcloud run jobs list --project="$PROJECT" --region="$REGION" --filter="metadata.name~$SERVICE-pw-rotator" --format="value(metadata.name)"
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation,topics)"
```

Now rotate the password for real, then make the app pick it up:

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # note the latest version
gcloud run jobs execute "$SERVICE-pw-rotator" --project="$PROJECT" --region="$REGION" --wait
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)"   # new ENABLED version, old DISABLED

sleep 150   # the Secret Manager -> Kubernetes Secret sync rotates about every 120 s
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=100 | grep -i -E "P1000|P1001|authentication" || echo "no Prisma auth errors"
curl -s "$URL/health/readiness"; echo                       # database connected
```

The readiness answer reads the database with the new password — the start-up script put it into
`DATABASE_URL` when the restarted pod started.

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)" | head -3
```

#### Explore further

- Rotation changes the **database** password only. The master key and salt key are separate secrets and are not rotated — and the salt key must never be.

#### Watch out for

- **Do not change `database_password_length` on a running deployment.** It writes a new secret version while the database keeps the old password, and the old version is destroyed — every connection fails until `db-create` is re-run. Use rotation instead.
- After a rotation, pods keep the password they started with. New DB connections from an unrestarted pod fail once the old password stops working; restart the workload after the sync interval (the step above does this).
- On GKE all DB host variables, including `DB_IP` and the host alias, resolve to `127.0.0.1` (the proxy). On Cloud Run the same alias resolves to the instance's private IP — do not assume they match across platforms.

#### Revert

```hcl
db_name                       = "litellm_db"
db_user                       = "litellm_user"
db_host_env_var_name          = ""
db_user_env_var_name          = ""
db_name_env_var_name          = ""
db_port_env_var_name          = ""
db_password_env_var_name      = ""
enable_auto_password_rotation = false
rotation_propagation_delay_sec = 90
```

Disabling rotation removes the job, dispatcher and trigger; the current (rotated) password remains valid.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** Schedule the database export, take a backup on demand, and restore a backup file into the database.

**You will:** move the backup CronJob schedule and retention · run an export now and find the file in the backup bucket · see which file a restore reads.
**Time:** 25 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:** none. Nothing stages a sample backup for LiteLLM.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule for automated database backups. Leave empty to disable. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Enable automatic import of database backup during deployment. |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_format` | `"sql"` | Yes | Backup file format. |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`, a file name in the backups bucket. |

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

**`backup_uri` is not used.** The import reads the file named in `backup_file` on the form (default `backup.sql`)
from `gs://gcs-$SERVICE-backups/`. Nothing stages
that file for LiteLLM; see *Explore further*.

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
- **Restoring (read from the code, not run on this module).** A backup goes only into an **empty** database; on a site that has data the import stops and changes nothing. So make a second deployment with another `application_name` and `deploy_application = false`, and copy the backup file into its backups bucket. Then update that deployment with `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (the file name only) and `backup_format = "auto"`. Check the result, then set `enable_backup_import = false`. A dump from another deployment brings provider keys encrypted with **that** deployment's `LITELLM_SALT_KEY`; they are unreadable here unless the salt keys match.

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
| `enable_custom_sql_scripts` | `false` | **No** | Enable execution of custom SQL scripts from GCS during initialization. |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket name containing custom SQL scripts. Only used when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix in GCS bucket for SQL scripts. Scripts are executed in alphabetical order. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as database root user instead of application user. |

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
- Keep your tables separate from LiteLLM's: its Prisma migrations own that schema.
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

> **Objective:** understand the Gateway API load balancer LiteLLM already runs behind, move it to your own domain if you have one, and control its static IP.

**You will:** inspect the Gateway, certificate and health check the baseline created · optionally
switch to your own domain and see LiteLLM's base URL follow · learn what renaming the static IP
does.
**Time:** 30 min · **Cost:** a global external Application Load Balancer and a global static IP —
already part of the baseline · **Prerequisites / external setup:** none for `nip.io`; a domain and
the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes and pods for VPC firewall rules. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Set to true to enable custom domain configuration via Kubernetes Gateway API with SSL certificates. |
| `application_domains` | `[]` | **No** | List of custom domains for the application. (e.g., ['litellm.example.com']) |
| `reserve_static_ip` | `true` | Yes | Reserve a static external IP for predictable endpoint configuration. Recommended for production. |
| `static_ip_name` | `""` | **No** | Name for the reserved static IP. Leave empty to auto-generate from resource prefix. |

#### Step 1 — Configure

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**These are LiteLLM's defaults: the baseline already runs behind the Gateway** (Task 1, step 3),
so applying them changes nothing. Use this lab to inspect the Gateway, then either move it to
your own domain (`application_domains = ["llm.example.com"]`, then an `A` record pointing at the
Gateway IP) or, under *Explore further*, switch it off. LiteLLM's `PROXY_BASE_URL` follows
`GKE_SERVICE_URL` on each pod start (Task 2, step 2).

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
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /health/liveliness

curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health/liveliness"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'          # https://<a-b-c-d>.nip.io
```

In the 2026-09-12 record `PROXY_BASE_URL` was the Gateway's `nip.io` address.

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` shows `ClusterIP`
  with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as
  `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. `NodePort` is not converted
  and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- **Switch the Gateway off** with `enable_custom_domain = false`: the Service becomes a real
  `LoadBalancer` with its own IP and `GKE_SERVICE_URL` follows the new address on the next pod
  start. LiteLLM's `PROXY_BASE_URL` follows it, and clients reach it over plain HTTP — not tested
  on this module.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway
  — new IP, new `nip.io` host, new certificate, and a new public URL for LiteLLM.

#### Watch out for

- Changing the public address breaks every client configured with the old base URL; update them
  together.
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

> **Objective:** put a Google sign-in in front of LiteLLM, and see what that means for an API gateway.

**You will:** create an OAuth client · enable IAP on the Gateway · weigh IAP against LiteLLM's own keys.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth
consent screen and an OAuth 2.0 client (Console only).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enable Identity-Aware Proxy (IAP) for authentication via Kubernetes Gateway. Requires enable_custom_domain to be true. |
| `iap_authorized_users` | `[]` | Yes | List of user emails authorized to access via IAP. Only applies when enable_iap is true. |
| `iap_authorized_groups` | `[]` | Yes | List of Google Groups authorized to access via IAP. Only applies when enable_iap is true. |
| `iap_oauth_client_id` | `""` | Yes | OAuth client ID for IAP. Required when enable_iap is true. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth client secret for IAP. Required when enable_iap is true. |

**What IAP needs here.** The Gateway, which this module has by default, and an OAuth client of your
own. The support email belongs to the consent screen of that client, so there is no field for it in
the form.

#### Step 1 — External setup (Console)

1. **APIs & Services → OAuth consent screen**: configure it (type *Internal* if your project is in an
   organisation, else *External*), with your support email.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web
   application**. Create it, then edit it and add the authorised redirect URI
   `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (with the new client ID).
3. Copy the client ID and secret.

#### Step 2 — Configure

```hcl
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
```

Try it first **without** the client ID and secret: the plan fails with *"When enable_iap is true,
both iap_oauth_client_id and iap_oauth_client_secret must be provided …"*, and nothing is changed.
An empty list of users and groups is refused as well. Then fill everything in and **Update**.
~5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "$URL/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Open `$URL` in a browser as an authorised user: after the Google sign-in you reach
LiteLLM's own login page. A user who is not on the list sees an
access-denied page.

*Verified on `App_GKE`, Group 20; not re-run on LiteLLM.*

#### Watch out for

- The right to pass IAP is given at **project** level, so it also opens other IAP-protected apps in
  the same project to the same people.
- IAP protects only the **Gateway** path. `service_type = "NodePort"` is not behind it.
- **IAP blocks API clients.** OpenAI-compatible clients and SDKs send a bearer key, not a Google
  identity, so behind IAP every API call from them is refused. IAP suits an admin-only deployment; a
  gateway that other programs call is protected by LiteLLM's master key and virtual keys.

#### Revert

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
```

Delete the OAuth client in the Console if you no longer need it.

---

### Lab 21 — Cloud Armor, CDN & Redis (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of LiteLLM that blocks common attacks and rate-limits clients, see why CDN does not suit a gateway, and see which Redis variables reach LiteLLM.

**You will:** enable Cloud Armor · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · turn Redis on and read what the pod receives.
**Time:** 35 min (rule propagation ~5–10 min) · **Cost:** a Cloud Armor policy (monthly + per-rule charges) and the global load balancer · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Attaches a Cloud Armor security policy to the GKE Ingress backend. |
| `admin_ip_ranges` | `[]` | Yes | List of IP CIDR ranges permitted to bypass network restrictions for administrative access. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Set to true to enable Cloud CDN via GCPBackendPolicy. Automatically configures Gateway API with CDN settings. |
| `enable_redis` | `false` | Yes | Enables Redis as a caching backend for LiteLLM by injecting REDIS_HOST and REDIS_PORT environment variables. |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server. Only used when enable_redis is true. |
| `redis_port` | `"6379"` | Yes | TCP port of the Redis server. Only used when enable_redis is true. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if authentication is not required. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

#### Step 1 — Configure

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = false                  # API responses depend on the caller's key: never cache them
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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/health/liveliness"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/health/liveliness?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/health/liveliness?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

**Do not enable CDN on this backend.** On GKE `enable_cdn` cannot switch Cloud CDN on by itself
(it only forces the Gateway path), and for an API gateway you should not add it out-of-band
either: completions and key-management responses are per caller.

**Now the Redis part of this group.** Apply a second **Update**:

```hcl
enable_redis = true
enable_nfs   = true                         # Group 13: the default Redis host is the NFS server
redis_port   = "6379"
redis_auth   = "lab-redis-password"         # switches REDIS_URL -> REDIS_AUTH secret
```

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST       10.x.x.x
# REDIS_PORT       6379
# REDIS_AUTH       <PREFIX>-explicit-secrets
# REDIS_PASSWORD   (a secret reference, from the LiteLLM configuration)
```

The LiteLLM configuration passes `REDIS_HOST`, `REDIS_PORT` and `REDIS_PASSWORD` — the names
LiteLLM reads. The module ships no LiteLLM config file that turns on a Redis cache or Redis-backed
rate limiting, so whether LiteLLM uses these variables without one has not been tested here.

#### Explore further

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health/liveliness"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`. A busy client that legitimately sends many requests from one IP would trip it too; put such callers in `admin_ip_ranges`.
- **WAF and prompts.** The SQLi/XSS rules inspect request content; a prompt that quotes code or SQL could match them. Send a realistic completion through the Gateway before moving clients over. Not tested on this module.
- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`; the XSS probe then returns 200, because priority 100 allows you before the WAF rules.

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- Armor protects only the Gateway. A remaining external L4 IP on the Service (Lab 19 *Explore further*) is not protected.
- Turning Redis on with NFS also switches the rollout strategy to `Recreate` (Lab 13).

#### Revert

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
enable_redis       = false
enable_nfs         = false
redis_auth         = ""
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
| `enable_vpc_sc` | `false` | Yes | Enables VPC Service Controls perimeter enforcement for this deployment. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. |
| `organization_id` | `""` | Yes | GCP Organization ID for the VPC-SC Access Context Manager policy. |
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
   kubectl get deploy,sts,pods,hpa,pdb,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Scale** by changing `min_instance_count` / `max_instance_count` and clicking **Update** on the deployment details page — the module owns the workload spec and the HPA, so scaling is a configuration change, not a manual `kubectl scale` (a manual edit is overridden by the HPA or the next apply). The HPA never scales below 1 replica, so `min_instance_count = 0` does not park the app; to free cluster capacity on a lab project, delete the deployment when you are done (Task 6).

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; a new image builds and the pods are replaced (`RollingUpdate`, or `Recreate` if you turned NFS on).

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
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=200 | grep -i prisma | tail -5   # migrations and connection errors
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # LiteLLM proxy output
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="litellm"` for the app only, or `severity>=ERROR` for failures.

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

  `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory (which reports `OOMKilled`). Check the probe path returns a literal 200 at the pod (Task 2, step 3).
- **`/health/readiness` does not report the database connected, or the log shows Prisma `P1000`/`P1001`:** confirm the `cloud-sql-proxy` sidecar is running (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), the `db-create`/`db-init` Jobs succeeded, and `$PREFIX-secrets` exists. With network segmentation on (Lab 6), check the NetworkPolicy's Cloud SQL rule. After a password rotation, restart the pods (Lab 16).
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. A Job that hits `job_active_deadline_seconds` reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (a namespace ResourceQuota; this module does not expose one on its form), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **No external IP / `<pending>`:** `kubectl describe svc "$SERVICE" -n "$NS"`; an address quota (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) is exhausted — free unused addresses (`gcloud compute addresses list --filter="status=RESERVED"`).
- **Gateway returns 503 / 404 / no TLS:** wait 5–15 minutes after `PROGRAMMED` and up to an hour for the certificate. If it persists, test the health path at the pod — the Gateway health check needs a literal `200`, while kubelet accepts redirects. `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; trust the HTTP response through the LB.
- **A setting "applied" but nothing changed:** check the lab's *Watch out for* — `stateful_fs_group`, `service_annotations`/`service_labels` (create-time only), `network_tags`, `db_name`/`db_user`, `health_check_config`/`startup_probe_config`, `cloud_armor_policy_name`, the registry retention settings (inert on a foundation), and misspelt object keys (dropped silently).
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

### LiteLLM-specific notes for Tasks 3–6

- **Upgrading LiteLLM.** Set `application_version` to a newer release tag (Lab 3). On the default
  `main-stable`, any rebuild can also bring a newer release. LiteLLM migrates its schema on start,
  and this cannot be undone without a backup, so take an export (Lab 17) first.
- **The two LiteLLM secrets.** The master key is the admin credential and UI password; the salt
  key encrypts stored provider keys and must never change (Task 2, step 6).
- **Pod never Ready.** Read the pod log: `OOMKilled` means `memory_limit` is under 2 GiB; a Prisma
  `P1000`/`P1001` error means the proxy sidecar, the `db-init` job or the credentials (Lab 16).
- **Model calls fail but the gateway is healthy.** Check the provider key stored on the model in
  the admin UI, and — with network segmentation on (Lab 6) — that the pod can reach the provider.
- **IAP.** It refuses every client that sends only an API key (Lab 20).
- **Tear-down.** Deleting the deployment drops the LiteLLM database — every model, key, team,
  budget and spend record. Take an export first (Lab 17) and keep it with the matching
  `LITELLM_SALT_KEY` value if you may restore it elsewhere.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. Used for documentation and UI display. Do not modify unless customising the module. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Used by the platform to enforce deployment ordering. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Used for documentation and platform service visibility. Metadata only. |
| `credit_cost` | `110` | **No** | Number of platform credits consumed when this module is deployed. Used by the platform billing system. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. If true, users must have sufficient credits to deploy this module. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Set to true to make it publicly listed in the catalogue; false restricts it to authorised users only. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `database_type` | `"POSTGRES"` | **No** | Cloud SQL database engine. LiteLLM requires PostgreSQL for spend tracking. Not referenced — setting this variable has no effect on deployment in this application module. |
| `resource_creator_identity` | see `variables.tf` | Yes | The Service Account used by Terraform to create resources in the destination project. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `application_display_name` | `"LiteLLM AI Gateway"` | Yes | Human-readable name for the application. Not referenced — setting this variable has no effect on deployment in this application module. |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_image_source` | `"custom"` | Yes | Determines how the container image is sourced. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_image` | `""` | Yes | Image URI. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_resources` | see `variables.tf` | Yes | CPU/Memory limits. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_build_config` | see `variables.tf` | Yes | Build Config. Not referenced — setting this variable has no effect on deployment in this application module. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path where the Cloud SQL Auth Proxy Unix socket is mounted. Not referenced — setting this variable has no effect on deployment in this application module. |
| `iap_support_email` | `""` | Yes | Support email address displayed on the OAuth consent screen for IAP. Not referenced — setting this variable has no effect on deployment in this application module. |
| `network_name` | `""` | Yes | Name of the VPC network to use. Not referenced — setting this variable has no effect on deployment in this application module. |
| `enable_multi_cluster_service` | `false` | Yes | Enables Multi-Cluster Services (MCS) by creating a ServiceExport. Not referenced — setting this variable has no effect on deployment in this application module. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Strategy for choosing target cluster. Not referenced — setting this variable has no effect on deployment in this application module. |
| `enable_resource_quota` | `false` | Yes | Creates a Kubernetes ResourceQuota limiting CPU, memory, and object counts. Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_cpu_requests` | `""` | Yes | Total CPU requests allowed across all pods in the namespace. Not referenced. |
| `quota_cpu_limits` | `""` | Yes | Total CPU limits allowed across all pods in the namespace. Not referenced. |
| `quota_memory_requests` | `""` | Yes | Total memory requests allowed across all pods in the namespace. Must use binary unit suffixes (e.g., '4Gi'). Not referenced. |
| `quota_memory_limits` | `""` | Yes | Total memory limits allowed across all pods in the namespace. Must use binary unit suffixes (e.g., '8Gi'). Not referenced. |
| `quota_max_pods` | `""` | Yes | Maximum number of pods allowed in the namespace. Not referenced. |
| `quota_max_services` | `""` | Yes | Maximum number of Kubernetes Services allowed in the namespace. Not referenced. |
| `quota_max_pvcs` | `""` | Yes | Maximum number of PersistentVolumeClaims allowed in the namespace. Not referenced. |
| `enable_topology_spread` | `false` | Yes | Adds Kubernetes TopologySpreadConstraints to distribute pods evenly across GKE node zones. Not referenced. |
| `topology_spread_strict` | `false` | Yes | Controls whenUnsatisfiable behaviour of the topology spread constraint. Not referenced. |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance to use. Leave empty to auto-discover. Not referenced. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance. Not referenced. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR range for the inline GKE subnet created when a Services_GCP VPC exists but no GKE cluster is present. Not referenced. |
| `application_database_name` | `"litellm_db"` | Yes | Name of the database to create. Not referenced — the LiteLLM module uses db_name instead. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"litellm_user"` | Yes | Username of the database user. Not referenced — the LiteLLM module uses db_user instead. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions. Not referenced — LiteLLM does not require custom extensions. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install. Not referenced. |
| `backup_file` | `"backup.sql"` | Yes | A bare **filename** in the backup bucket — the module builds the `gs://` URI itself. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | `ALWAYS_ALLOW`, `REQUIRE_ATTESTATION`, `ALWAYS_DENY`. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
| `prereq_subnet_cidr_override` | `""` | **No** | Inline VPC subnet override. Inline only. |
| `extra_service_ports` | `[]` | Yes | Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod. Mirrors the App_GKE variable to satisfy convention checks; declared but NOT forwarded by this module, so setting it has no effect here. Defaults to an empty list, which renders exactly the Service this module rendered before. |
| `prereq_gke_master_cidr_override` | `""` | **No** | Inline cluster control-plane `/28`. Inline only. |
| `job_active_deadline_seconds` | `3600` | Yes | Wall-clock budget for a Kubernetes Job, measured from JOB CREATION - not from pod start. On Autopilot that distinction matters: the cluster scales to zero, so the first job after an idle period waits for a node to be provisioned and that wait is deducted from this budget before any work begins. It is also a single budget shared across all backoff_limit retries. Declared here to mirror the Foundation; main.tf does not forward it, so App_GKE's own default applies - the same inert pattern as job_execution_wait_timeout. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Rebuild LiteLLM with a new `application_version`, rename what operators see, and learn what the version selects |
| Lab 4 — Runtime & Scaling | Scale LiteLLM with the HPA, choose VPA vs HPA, and see a CPU/memory change replace the pod |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets (such as a provider API key) into the pod, without losing the module's own defaults |
| Lab 6 — GKE Backend Config | Shape the Kubernetes Service (ports, affinity), the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking traffic |
| Lab 7 — StatefulSet / PVC | Convert the workload to a StatefulSet with a per-pod persistent disk and **prove** persistence with a write–restart–read |
| Lab 9 — Reliability | Keep the gateway available during node upgrades with a PodDisruptionBudget and two replicas |
| Lab 10 — Observability | Read LiteLLM's liveness and readiness probes, see how the liveness path drives the Gateway health check, and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Chain your own Jobs after LiteLLM's `db-init`, add a scheduled CronJob, and a sibling service LiteLLM's pod reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Turn on the shared NFS mount (which LiteLLM itself does not use), prove files on it survive a restart, and see the rollout strategy change |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it, and encrypt it with CMEK |
| Lab 16 — Database Backend | See which database settings really name LiteLLM's database, add env-var aliases, and run a real password rotation |
| Lab 17 — Backup & Maintenance | Schedule the database export CronJob, run a backup on demand, and see which file a restore actually reads |
| Lab 18 — Custom SQL Scripts | Run your own ordered SQL scripts from a GCS bucket against the LiteLLM database |
| Lab 19 — Access & Networking | Inspect the Gateway API load balancer LiteLLM already runs behind, move it to your own domain, and control its static IP |
| Lab 20 — Identity-Aware Proxy | Require a Google sign-in, limited to named users or groups, before anyone reaches the gateway, and see what that does to API clients |
| Lab 21 — Cloud Armor, CDN & Redis | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, see why CDN does not suit a gateway, and see which Redis variables reach LiteLLM |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
