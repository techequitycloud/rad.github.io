---
title: "AnythingLLM on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy AnythingLLM on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# AnythingLLM on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/AnythingLLM_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the image
build, the first deploy and the `nip.io` certificate; each feature lab 15–40 minutes; every lab
end to end about 9–10 hours.

AnythingLLM is an open-source "chat with your documents" application: it ingests files into
workspaces, embeds them into a vector store, and answers questions about them with the LLM
provider you configure. The **AnythingLLM on GKE Autopilot** module runs it as a Kubernetes
Deployment on the shared GKE Autopilot cluster, listening on port **3001**, with a Cloud SQL
Auth Proxy sidecar to Cloud SQL for PostgreSQL 15 and a Gateway API load balancer with a
Google-managed `nip.io` certificate in front. The AnythingLLM-specific pieces come from the shared
AnythingLLM application configuration: a custom image built from
AnythingLLM's own PostgreSQL image (`mintplexlabs/anythingllm:pg-<version>`); an entrypoint that builds
`DATABASE_URL` from the platform's `DB_*` variables, applies AnythingLLM's own
database migrations, keeps the settings made in the web page on the shared disk, starts the document **collector** from its own directory, and then
the server; the `db-init` job that creates the database role and database; and four generated
secrets (`JWT_SECRET`, `AUTH_TOKEN`, `SIG_KEY`, `SIG_SALT`). Everything else — networking,
secrets, jobs, backups, security and monitoring — comes from the App_GKE foundation.

AnythingLLM keeps its users, workspaces and chats in PostgreSQL, but its **files** — uploaded
documents, the parsed copies and the LanceDB vector index — under `STORAGE_DIR`
(`/app/server/storage`). The module mounts the shared **NFS** share exactly there
(`enable_nfs = true`), so the knowledge base survives pod replacement. Two path facts matter
throughout this lab: AnythingLLM derives the collector's upload folder from `STORAGE_DIR`
(`../../collector/hotdir`), so the share must stay at `/app/server/storage`; and the collector
must run from `/app/collector`, which the entrypoint does.

This lab is about operating the **GKE module and the Google Cloud platform**, not AnythingLLM's
features. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  the first sign-in and a document upload. Everyone does this.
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
| Task 1 | 1 | Deploy AnythingLLM with defaults, reach it over HTTPS, sign in, upload a document, and find every resource it created | 45–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename the app, and see what `application_version` does — and does not — change in the image | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Read why AnythingLLM runs one pod, size it, choose VPA vs HPA, and see a CPU/memory change replace the pod | 30 min | Small | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod — such as an LLM provider key — and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Shape the Kubernetes Service, the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking traffic | 30 min | No | Service mesh needs ASM (not available in RAD-managed projects) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Move AnythingLLM's storage from the NFS share to a per-pod persistent disk and **prove** the knowledge base survives a pod replacement | 40 min | Yes (a 20 GiB disk) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap the namespace with a ResourceQuota sized so a restart and the module's Jobs still fit | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why the module skips the PodDisruptionBudget for AnythingLLM's single pod, and read topology spread on the pod spec | 20 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Read AnythingLLM's `/api/ping` probes, see why the liveness path must return a literal 200 for the Gateway, and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Add your own Jobs alongside (or instead of) `db-init`, a scheduled CronJob, and a sibling service AnythingLLM's pod reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | See where the NFS share sits and why it must stay at `/app/server/storage`, then prove documents and vectors survive a pod replacement | 25 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root app user, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Turn Redis on and see exactly which variables reach AnythingLLM's pod, with and without a password | 15 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | See which database settings really name AnythingLLM's database, add connection aliases, and run a real password rotation | 40 min | Small (rotation job) | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | Schedule the database export CronJob, run a backup on demand, and see which file a restore actually reads | 25 min | Small (backup bucket) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | Run your own ordered SQL scripts from a GCS bucket against the AnythingLLM database | 20 min | Negligible | You stage one bucket |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspect the Gateway API load balancer AnythingLLM already runs behind, move it to your own domain, and control its static IP | 30 min | Yes (global LB + IP, already in the baseline) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of AnythingLLM with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy AnythingLLM from the RAD platform, reach it over HTTPS, sign in, upload a document, and
  locate every resource it provisions.
- Explain where AnythingLLM keeps its data (PostgreSQL for records, NFS for files and vectors) and
  why the storage path cannot move.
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

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="anythingllm"        # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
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
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

`NS`, `SERVICE`, `PREFIX` and `DB_SECRET` are empty until the first deploy has finished; re-run the
block after Task 1. Task 1 adds `HOST` and `URL` (the public HTTPS address). Several labs below
were written for the foundation's generic form and refer to `LB_IP`; on this module the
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

What the defaults give you: one AnythingLLM pod (2 vCPU / 4 GiB) with an HPA pinned to exactly
one pod (`min_instance_count = max_instance_count = 1`); a Deployment with the `Recreate` update
strategy (because NFS is mounted); the shared NFS share mounted at `/app/server/storage`, which is
also `STORAGE_DIR`; a Cloud SQL Auth Proxy sidecar, so the app reaches PostgreSQL on `127.0.0.1`;
a Gateway with a reserved global IP, a Google-managed certificate and a
`<ip-with-dashes>.nip.io` HTTPS hostname (`enable_custom_domain = true`); a PostgreSQL 15 database
and user named after the service; the four AnythingLLM secrets and the database password in
Secret Manager; a `gcs-<service>-data` bucket (from this module's `storage_buckets` default), a
`gcs-<service>-docs` bucket (from the AnythingLLM configuration) and the foundation's
`gcs-<service>-backups`; and a nightly database-export CronJob. Redis, the PodDisruptionBudget and
the ResourceQuota are off.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **AnythingLLM (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   AnythingLLM image with Cloud Build, creates the secrets, the namespace, the Kubernetes Secrets
   synced from Secret Manager and the buckets, and runs the one-shot jobs: the foundation's
   `nfs-setup` and `db-create`, then AnythingLLM's `db-init` (`postgres:15-alpine` running
   `create-db-and-user.sh`). Finally it creates the Deployment, whose start runs AnythingLLM's own
   database migrations before the server listens, and the Gateway. A first deploy takes
   roughly **25–40 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the shell-variable block from **Prerequisites** so
   `NS`, `SERVICE`, `PREFIX` and `DB_SECRET` are populated, then list what is in the namespace and
   find the public address:

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the AnythingLLM Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`, so nothing can bypass IAP
   (Lab 20) or Cloud Armor (Lab 21). A fresh Gateway can return `404`/`502` or refuse TLS for
   5–15 minutes after it reports `PROGRAMMED`, and the `nip.io` certificate typically takes
   10–60 minutes to become `ACTIVE`; wait before diagnosing anything.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g. 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `project_id` | *(required)* | **No** | The GCP project ID where resources deploy. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm AnythingLLM is up through the Gateway. Both probes call `/api/ping`:

   ```bash
   curl -s -w "\n%{http_code}\n" "$URL/api/ping"     # expect {"online":true} and 200
   ```

   *An earlier test (2026-09-15) recorded `/api/ping` answering a literal 200 at the pod IP.* A 200 here
   proves the server process is up; it does not prove the database or the collector work — the
   sign-in and upload below do.

2. Check the wiring the pod was given:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo STORAGE_DIR=$STORAGE_DIR SERVER_PORT=$SERVER_PORT; echo DB_HOST=$DB_HOST DB_NAME=$DB_NAME DB_USER=$DB_USER; echo GKE_SERVICE_URL=$GKE_SERVICE_URL'
   kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /app/server/storage
   ```

   Expect `STORAGE_DIR=/app/server/storage`, `SERVER_PORT=3001`, `DB_HOST=127.0.0.1` (the proxy
   sidecar), `DB_NAME`/`DB_USER` equal to the service name with underscores, and
   `/app/server/storage` on an NFS filesystem. `DATABASE_URL` is not in the pod spec: the
   entrypoint builds it at start-up, with the password URL-encoded.

3. Check the probe path at the pod, the way kubelet calls it. The image is Node-based, so use
   `node`:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
     "require('http').get('http://127.0.0.1:3001/api/ping',r=>console.log(r.statusCode))"
   # 200
   ```

4. Sign in. There is no user name: the module injects `AUTH_TOKEN`, which puts AnythingLLM
   behind one password — the value of that secret (the output `admin_password_secret` names it).
   Read it:

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" \
     --secret="$(gcloud secrets list --project="$PROJECT" --filter="name~$APP AND name~auth-token" \
     --format="value(name.basename())" --limit=1)"
   ```

   Open `$URL` and enter it when asked. *Neither test record describes the
   sign-in.* Treat this value like an admin password: anyone holding it can use the instance. Then
   configure an LLM provider in AnythingLLM's settings (that needs your own provider account or a
   model endpoint; the module configures none).

5. Upload a document. Create a workspace and upload a small PDF or text file (an upload, not
   pasted text — pasted text bypasses the collector). Then check where it went:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls /app/server/storage; ls /app/server/storage/documents | head; ls /app/server/storage/lancedb 2>/dev/null | head'
   ```

   The parsed document appears under `documents/`; after you embed it into the workspace, a
   `lancedb/` table appears — all on the NFS share. *This is the upload → parse → embed path
   an earlier test and 203 proved; embedding needs the embedder AnythingLLM is configured with.*

6. See what else the baseline created:

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~$APP" --format="value(name)"
   # the DB password plus …-jwt-secret, …-auth-token, …-sig-key and …-sig-salt
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"
   ```

   **Do not rotate the four AnythingLLM secrets casually.** `JWT_SECRET` signs sessions (a new
   value signs everyone out), `AUTH_TOKEN` is the sign-in password, and `SIG_KEY`/`SIG_SALT` are
   used by AnythingLLM to encrypt values it stores — replacing them can make stored credentials
   unreadable.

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
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/api/ping" >/dev/null; done`) to see request and CPU panels move.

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

> **Objective:** change how the application is named, and see what `application_version` does — and does not — change in the image.

**You will:** set a display name and description and read them back · set `application_version` and watch a build and rollout · read the Dockerfile's base image to see which AnythingLLM release actually runs.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"anythingllm"` | **No** | Internal identifier for the AnythingLLM application. Used as a base name for K8s deployment and Secret Manager secrets. (e.g., 'anythingllm') |
| `application_display_name` | `"AnythingLLM"` | Yes | Human-readable name for the application. (e.g., 'AnythingLLM') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'AnythingLLM Private AI Workspace on GKE') |
| `application_version` | `"1.21.0"` | Yes | AnythingLLM version to install, 1.21.0 or later. `latest` installs the release this module was tested with. |

**What each setting really does in this module.**

- `application_display_name` and `application_description` are passed to the AnythingLLM
  configuration and used by the foundation as the workload's display name (the monitoring
  dashboard title) and description.
- `application_version` chooses the AnythingLLM release: the image is built from AnythingLLM's
  PostgreSQL image of that version (`mintplexlabs/anythingllm:pg-<version>`). `latest` means the
  release this module was tested with, not a moving tag.
- `application_name` (`anythingllm`) is the base of every resource name — see *Watch out for*.

#### Step 1 — Configure

```hcl
application_display_name = "AnythingLLM (lab)"
application_description  = "AnythingLLM lab deployment"
application_version      = "1.21.0"    # must exist as mintplexlabs/anythingllm:pg-<version>
```

#### Step 2 — Apply

**Update**. The version change runs Cloud Build (about 5–10 minutes for the AnythingLLM image),
then the pod is replaced (Recreate, so a short gap). On start the entrypoint applies the database
migrations that AnythingLLM ships with that release. If one fails, the app does not start and the
pod log says why.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'   # …/anythingllm:1.21.0
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
kubectl get pods -n "$NS" -l app="$APP"                                  # a new pod, all containers Ready
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/ping"               # 200
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep -i "lab"
```

Your workspaces and documents survive: records are in Cloud SQL and files on the NFS share, not
in the pod. The pods use `imagePullPolicy: Always` for custom images, so a rebuilt image under a
reused tag is still pulled.

#### Explore further

- Open the Cloud Build log of the new build and find the `FROM mintplexlabs/anythingllm:pg-…`
  step: it names the AnythingLLM release you are now running.

#### Watch out for

- **A version change alters the database, and there is no way back except a backup.** Take a
  database backup (Lab 17) and a copy of the NFS share (Lab 13) first.
- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded
  in every resource name; a change creates a new namespace, database, share directory and secrets
  and orphans the old ones.
- If the build fails, the workload keeps the previous image.

#### Revert

```hcl
application_display_name = "AnythingLLM"
application_description  = "AnythingLLM Private AI Workspace on GKE"
application_version      = "latest"
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size AnythingLLM's pod, understand why it runs exactly one replica, choose between HPA and VPA, and learn which runtime settings apply only when the workload is created.

**You will:** read the HPA pinned at one pod · lengthen the load-balancer timeout · change the size of the pod and see it replaced · see the plan refuse VPA with a minimum above 1 · read the build and image-source fields.
**Time:** 30 min · **Cost:** the larger pod is billed for its size until you revert · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Kubernetes workload is deployed. Set to false to provision infrastructure only. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enables Vertical Pod Autoscaling (VPA) to automatically adjust CPU and memory requests. Recommended for GKE Autopilot. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Use 'prebuilt' for existing image URI, or 'custom' to build from source. |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas. Set to 1 to keep AnythingLLM warm for AI operations. |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas. Acts as a cost ceiling. Must be >= min_instance_count. |
| `container_image` | `""` | Yes | Image URI to deploy to GKE. Leave empty to use the module-built image. (e.g., 'us-docker.pkg.dev/my-project/my-repo/anythingllm:latest') |
| `container_port` | `3001` | Yes | TCP port that the AnythingLLM application listens on inside the container. Defaults to 3001. |
| `container_resources` | see `variables.tf` | Yes | CPU/Memory limits for the AnythingLLM container. AI workloads require at least 2 vCPUs and 4Gi RAM. Example: &#123; cpu_limit = "2000m", memory_limit = "4Gi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Yes | Maximum duration the load balancer waits for a backend pod response. Increase for long-running AI document processing. Valid range: 0–3600. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. (e.g., 'http1' or 'h2c') |
| `container_build_config` | see `variables.tf` | Yes | Build configuration for Cloud Build. Example: &#123; enabled = true, dockerfile_path = "Dockerfile", context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image from its source registry into Artifact Registry before deployment. |
| `enable_cloudsql_volume` | `true` | Yes | Injects a Cloud SQL Auth Proxy sidecar container for secure database connectivity. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path where the Cloud SQL Auth Proxy Unix socket is mounted. (e.g., '/cloudsql') |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |

**Why one pod.** `min_instance_count = max_instance_count = 1`. AnythingLLM's LanceDB vector
index and uploaded files live in one directory on the NFS share; two pods writing the same index
would contend for the same files, and the module uses the `Recreate` strategy for the same
reason. Keep both at 1.

**Module-specific notes.**

- `container_resources` is the live size setting here: the wrapper routes its `cpu_limit` and
  `memory_limit` through the AnythingLLM configuration (requests and ephemeral storage come from
  the same variable). The default is 2 vCPU / 4 GiB; the description asks for at least that for
  AI workloads. Changing it replaces the pod (see *Verify*).
- `container_port` must stay `3001` (`SERVER_PORT`), where AnythingLLM listens.
- `container_image_source = "custom"` builds the AnythingLLM image (Lab 3). `"prebuilt"` would run
  `container_image` directly — the upstream image would then use its SQLite schema and none of
  the entrypoint's fixes. *Untested.*
- `container_build_config`: non-empty values you set replace the application's, except that the
  wrapper fixes `dockerfile_path = "Dockerfile"` and `context_path = "."`; `build_args` you add
  reach the build but the Dockerfile reads none.
- `enable_cloudsql_volume = true` is what gives the pod the proxy sidecar on `127.0.0.1`; keep it.

#### Step 1 — Configure

```hcl
timeout_seconds     = 600          # LB backend timeout — long uploads and chats (visible from Lab 19 on)
container_resources = { cpu_limit = "4000m", memory_limit = "8Gi" }   # the pod is replaced with this size (see Verify)
service_labels      = { tier = "ai" }
```

#### Step 2 — Apply

**Update**. The Gateway backend policy picks up the timeout in place, and the pod is replaced with the new size: the old pod stops before the new one starts, so expect a short gap. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 1  MAXPODS 1  REPLICAS 1
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600

# The size of the running pod
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Expected: one pod; the timeout is 600; the resource columns show the sizes you set (`4` CPU / `8Gi`;
Autopilot can round a size up to one it allows): the pod is replaced with the new size. *Read from
the code (`App_GKE/container_sizes.tf`); the linked record is older.* The new `service_labels` value
does not reach the existing Service: `service_labels` and `service_annotations` apply only when the
Service is created.

#### Explore further

- **Prove the plan guard:** set `enable_vertical_pod_autoscaling = true` with `min_instance_count = 2` (and `max_instance_count = 2`). The update fails at plan with *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. With `min_instance_count = 1` and VPA on, it applies: `kubectl get vpa -n "$NS"` shows `$SERVICE-vpa` and `kubectl get hpa -n "$NS"` shows **No resources found**.
- Try `min_instance_count = 2` with `max_instance_count = 1` to see the module's own plan check.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**; leaving them unset makes them equal to the limits, so the default bills 2 vCPU / 4 GiB around the clock.
- Do not raise `max_instance_count` above 1 (see *Why one pod*).

#### Revert

```hcl
timeout_seconds     = 300
container_resources = { cpu_limit = "2000m", memory_limit = "4Gi" }
service_labels      = {}
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Deliver configuration and secrets to the pod safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** create a Secret Manager secret and inject it as an env var · add plain env vars · watch a value named like a token become a `secretKeyRef` · read the rotation schedule.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Static env vars injected into the container. (e.g., &#123; LLM_PROVIDER = "openai", EMBEDDING_ENGINE = "native" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of env var name to secret name. (e.g., &#123; OPENAI_API_KEY = "anythingllm-openai-key" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_rotation_period` | `"2592000s"` | Yes | Secret rotation schedule. (e.g., '2592000s' for 30 days) |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created before proceeding. (e.g., 30) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/api/ping"   # sentinel replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/api/ping / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/api/ping
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

AnythingLLM ignores the `LAB_*` variables; they only show the mechanism. Real AnythingLLM settings
go in the same two maps — for example an LLM provider's API key in `secret_environment_variables`,
under the environment-variable name upstream AnythingLLM documents for that provider. *Not tested
on this module;* configuring the provider in AnythingLLM's settings page (Task 2) is the tested-free
alternative and stores the key in the database instead.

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

### Lab 6 — GKE Backend & Cluster (Group 6)

> **Objective:** Shape how the workload is exposed inside the cluster and how it rolls out, and isolate the namespace with a NetworkPolicy without cutting off real traffic.

**You will:** switch session affinity · set the grace period and rollout timeout · enable network segmentation and prove the app still serves and still reaches its database and Redis.
**Time:** 30 min · **Cost:** none · **Prerequisites / external setup:** service mesh requires Cloud Service Mesh on the cluster and is not available in RAD-managed projects; the `prereq_*` CIDRs only apply to an inline cluster (not this lab's foundation path).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Yes | Enables Multi-Cluster Services (MCS) by creating a ServiceExport for the application. Not shown in the form: this setting has no effect; the app runs in one cluster. |
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. (e.g., 'ClusterIP', 'LoadBalancer', or 'NodePort') |
| `workload_type` | `null` | **No** | Kubernetes workload type. Use 'Deployment' for stateless or 'StatefulSet' for persistent vector store data. Setting stateful_pvc_enabled = true auto-selects StatefulSet. |
| `termination_grace_period_seconds` | `60` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating the container. Valid range: 0–3600. (e.g., 60) |
| `enable_network_segmentation` | `false` | **No** | Creates Kubernetes NetworkPolicy resources to restrict pod-to-pod traffic. |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy into. Leave empty to auto-discover. (e.g., 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Kubernetes namespace for the application. Leave empty to auto-generate. (e.g., 'anythingllm-prod'). An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"ClientIP"` | Yes | Session affinity mode for the Kubernetes Service. (e.g., 'None' or 'ClientIP') |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes Deployment rollout to complete. (e.g., 1800) |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

```hcl
session_affinity                 = "None"   # matters only with several pods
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
# http 80->3001/TCP, None

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.strategy.type}{"\n"}'   # 45 Recreate

# The policy did not cut anything off: external traffic through the Gateway still works
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/ping"     # 200
```

Then sign in to AnythingLLM and open a workspace: that reads the database, so it proves the pod
still reaches Cloud SQL through the proxy. Redis is off on this module unless you turned it on in Lab 15.

`extra_service_ports` is a platform-wiring variable on this module (Appendix) that the wrapper
does not pass on, so the Service always has the single port AnythingLLM listens on.

The NetworkPolicy explicitly allows the load balancer and health-check ranges, client traffic on the container port (an L4 load balancer preserves the client IP), DNS, HTTPS to Google APIs, egress to the real Cloud SQL private IP and to the Redis host.

#### Explore further

- Set `deployment_strategy = "RollingUpdate"` and do a version bump: two pods briefly overlap. With NFS mounted that is exactly the situation the inferred `Recreate` avoids.
- `service_type` has no visible effect while the Gateway is on: the Service is created as `ClusterIP` anyway (Lab 19). Reach it directly with `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`.
- `enable_multi_cluster_service = true` creates a `ServiceExport` for fleet-wide consumption; it needs a fleet with Multi-Cluster Services, which a lab project does not have. *Not tested on this module.*
- `namespace_name = "lab-shared"` (on a fresh deployment) places the app in a namespace you name; `NS` and `SERVICE` then differ.

#### Watch out for

- Enable segmentation only after mapping the app's real traffic. The module covers DB, Redis, DNS, Google APIs and the LB; anything else (a third-party API on a non-443 port, another namespace) is blocked.
- `configure_service_mesh = true` in a RAD-managed project fails at apply with `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Revert

```hcl
session_affinity                 = "ClientIP"
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** move AnythingLLM's storage from the shared NFS share to a per-pod persistent disk by switching the workload to a StatefulSet, and prove the knowledge base survives a pod replacement.

**You will:** turn NFS off and a 20 GiB HDD PVC on at the same path · see the plan refuse both at once · upload a document, delete the pod, and find the document and its vectors on the replacement.
**Time:** 40 min · **Cost:** one 20 GiB standard persistent disk (kept until you delete it) · **Prerequisites / external setup:** none. **The new disk starts empty:** documents already on the NFS share are not copied to it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Enables PVC templates in the StatefulSet spec for persistent AnythingLLM storage. Only applies when workload_type is 'StatefulSet'. Setting this to true auto-selects StatefulSet workload type. |
| `stateful_pvc_size` | `"20Gi"` | Yes | Storage size for each StatefulSet PVC. Recommended minimum 20Gi for AnythingLLM vector store data. (e.g., '20Gi') |
| `stateful_pvc_mount_path` | `"/app/server/storage"` | **No** | Filesystem path where the per-pod PVC is mounted. Use /app/server/storage for AnythingLLM's storage directory. (e.g., '/app/server/storage') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass for StatefulSet PVCs. (e.g., 'standard-rwo') |
| `stateful_headless_service` | `null` | **No** | Creates a headless Kubernetes Service alongside the StatefulSet for stable pod DNS entries. |
| `stateful_pod_management_policy` | `null` | Yes | Pod creation order policy: 'OrderedReady' or 'Parallel'. |
| `stateful_update_strategy` | `null` | Yes | StatefulSet update strategy: 'RollingUpdate' or 'OnDelete'. |
| `stateful_fs_group` | `1000` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Kubernetes will chown the PVC mount to this GID on attach. Set to 1000 to match the AnythingLLM container user. Set to 0 to leave fsGroup unset. |

**On this module the PVC replaces the NFS share; the two are alternatives.** Both default to
`/app/server/storage`, the one path AnythingLLM can use (Lab 13), and a container cannot mount
two volumes at one path, so you must turn `enable_nfs` off in the same update. With NFS off the
wrapper sets `STORAGE_DIR` to `/app/server/storage`, which is where the PVC mounts.
`stateful_fs_group = 1000` makes the disk writable by the image's non-root `anythingllm` user.
*This combination is not in either test record;* the mechanism is proven on `App_GKE`.

#### Step 1 — Configure

```hcl
enable_nfs                     = false            # required: the PVC takes over the same path
stateful_pvc_enabled           = true             # implies workload_type = "StatefulSet"
stateful_pvc_size              = "20Gi"
stateful_pvc_mount_path        = "/app/server/storage"
stateful_pvc_storage_class     = "rad-hdd-rwo"       # HDD: keeps SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_fs_group              = 1000
```

#### Step 2 — Apply

The form warns: `stateful_pvc_enabled` is not update-safe. The Deployment `$SERVICE` is
**destroyed** and a StatefulSet `$SERVICE` is created with a new, empty disk, so expect a short
outage and an empty document list. ~10 minutes. Then:

```bash
export WL="sts/$SERVICE"
```

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; a Bound 20Gi rad-hdd-rwo PVC
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'df -h /app/server/storage; echo $STORAGE_DIR'   # a block device, /app/server/storage
```

Now upload a document into a workspace again (Task 2, step 5) and embed it, then:

```bash
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /app/server/storage/lancedb
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /app/server/storage/lancedb   # the same table
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/ping"                         # 200
```

#### Explore further

- Keep `enable_nfs = true` and set `stateful_pvc_enabled = true`: the plan fails — *"enable_nfs and stateful_pvc_enabled are both true and both mount /app/server/storage. A container cannot mount two volumes at one path."*
- Set `stateful_pvc_enabled = true` with `workload_type = "Deployment"`: the plan fails, because a per-pod disk needs a StatefulSet.

#### Watch out for

- **Switching between NFS and the PVC does not move data.** Each switch shows AnythingLLM an empty storage folder while the database still lists the old workspaces' documents. Copy `/app/server/storage` across (for example with `kubectl cp` through your workstation) before switching if you need the contents.
- `stateful_fs_group` is create-time only on a StatefulSet: changing it later applies green and changes nothing.
- The default class `standard-rwo` is SSD-backed and the regional `SSD_TOTAL_GB` quota is small on lab projects; scaling to zero **keeps** PVCs.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a provider bug). The change has usually landed: run **Update** again unchanged; it completes.

#### Revert

```hcl
enable_nfs                     = true
stateful_pvc_enabled           = null
stateful_pvc_size              = "20Gi"
stateful_pvc_mount_path        = "/app/server/storage"
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = null
stateful_fs_group              = 1000
```

The StatefulSet is replaced by a Deployment (`export WL="deploy/$SERVICE"`) mounting the NFS share
again, with the documents that were on it before this lab. **PVCs are not deleted with the
StatefulSet** — remove the disk to stop paying: `kubectl get pvc -n "$NS"`, then
`kubectl delete pvc <name> -n "$NS"`.

---

### Lab 8 — Resource Quota (Group 8)

> **Objective:** cap the total CPU and memory AnythingLLM's namespace may use, sized so a restart and the module's Jobs still fit.

**You will:** create a ResourceQuota with headroom · read live usage against it · see the plan reject a bare-integer memory value.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Creates a Kubernetes ResourceQuota in the application namespace. |
| `quota_cpu_requests` | `""` | Yes | Total CPU requests allowed in the namespace. (e.g., '4', '4000m') |
| `quota_cpu_limits` | `""` | Yes | Total CPU limits allowed in the namespace. (e.g., '8', '8000m') |
| `quota_memory_requests` | `""` | Yes | Total memory requests allowed in the namespace. Must use binary suffix (e.g., '8Gi'). |
| `quota_memory_limits` | `""` | Yes | Total memory limits allowed in the namespace. Must use binary suffix (e.g., '16Gi'). |

**On this module** only the four CPU and memory fields are on the form. The object-count limits
(`quota_max_pods`, `quota_max_services`, `quota_max_pvcs`) are platform-wiring variables the wrapper does not pass on, so the
foundation defaults apply when the quota is on (20 pods, among others). AnythingLLM's pod requests
about 2 vCPU / 4 GiB plus the proxy sidecar; the `db-init` Job, the nightly export and any Jobs
you add in Lab 11 count too.

#### Step 1 — Configure

```hcl
enable_resource_quota = true
quota_cpu_requests    = "6"       # app + sidecar + a Job or two, with margin
quota_cpu_limits      = "12"
quota_memory_requests = "12Gi"    # binary suffix: "12Gi", never "12"
quota_memory_limits   = "24Gi"
```

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; the pod is unaffected. ~3 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.cpu, limits.memory, pods, …
```

Expected: `Used` shows the running pod — app plus proxy sidecar — under `Hard`.

#### Explore further

- Set `quota_memory_requests = "12"`: the plan fails on variable validation before anything changes.
- Squeeze `quota_cpu_requests` to just above current usage, then run the export on demand (Lab 17): the Job's pod is refused (`kubectl get events -n "$NS" | grep -i quota` shows `exceeded quota`).

#### Watch out for

- The quota counts **every** pod in the namespace, including init Jobs, the backup CronJob and additional services (Lab 11). Size for the peak, not the steady state.
- With `Recreate` (the default here) a restart does not need surge room, but switching to `RollingUpdate` does: a quota that fits exactly one pod then deadlocks the rollout.

#### Revert

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Reliability (Group 9)

> **Objective:** understand what disruption protection a single-replica AnythingLLM can and cannot have, and see the PodDisruptionBudget and topology-spread mechanisms on the pod spec.

**You will:** turn the PDB on and see the module skip it for one replica · add topology spread constraints and read them on the pod spec · learn which PDB values block drains forever.
**Time:** 20 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `false` | Yes | Creates a Kubernetes PodDisruptionBudget limiting pod unavailability during voluntary disruptions. |
| `pdb_min_available` | `"1"` | Yes | Minimum pods that must remain available during voluntary disruptions. (e.g., '1', '50%') |
| `enable_topology_spread` | `false` | Yes | Adds TopologySpreadConstraints to distribute pods evenly across GKE node zones. |
| `topology_spread_strict` | `false` | Yes | When true, uses 'DoNotSchedule' if topology spread cannot be satisfied. Only used when enable_topology_spread is true. |

**AnythingLLM runs one pod (Lab 4), and that shapes this whole group.** The foundation skips the
PodDisruptionBudget whenever `max_instance_count` is 1, because a 1-of-1 budget would block
every node drain and GKE upgrade forever, and zero allowed disruptions is the only other answer.
A node upgrade therefore restarts AnythingLLM with a short gap; the NFS share keeps its data.
Topology spread is likewise recorded on the pod spec but has nothing to spread. Do not raise the
replica count to make these work (Lab 13, *Watch out for*).

#### Step 1 — Configure

```hcl
enable_pod_disruption_budget = true
pdb_min_available            = "1"
enable_topology_spread       = true
topology_spread_strict       = false  # ScheduleAnyway
```

#### Step 2 — Apply

**Update**. No PDB is created; the pod template gains the spread constraints, so the pod is
recreated. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get pdb -n "$NS"                                    # No resources found (max_instance_count is 1)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Explore further

- Read the reasoning in the plan: with `enable_pod_disruption_budget = true` the plan creates no `kubernetes_pod_disruption_budget_v1` resource. On a module that runs several replicas the same setting creates `<PREFIX>-pdb`.
- `topology_spread_strict = true` with one pod still schedules; strict spread only matters once there are more pods than zones.

#### Watch out for

- A PDB whose minimum equals the replica count blocks every drain and GKE upgrade. That is why the module refuses to create one here.
- Autopilot may still evict the single pod during maintenance; expect a brief outage, not data loss.

#### Revert

```hcl
enable_pod_disruption_budget = false
enable_topology_spread       = false
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** understand AnythingLLM's probes and why its liveness path decides whether the Gateway serves it, then add synthetic and metric-based monitoring.

**You will:** read the live probes and the Gateway health check · see which probe variables are
live on this module · create an uptime check against the `nip.io` host · add a custom alert
policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:**
Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Liveness probe config. AnythingLLM uses /api/ping. Example: &#123; enabled = true, type = "HTTP", path = "/api/ping", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup probe config. AnythingLLM requires a longer startup window for AI model loading. Example: &#123; enabled = true, type = "HTTP", path = "/api/ping", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check config. Example: &#123; enabled = true, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Configuration for the startup probe passed to AnythingLLM_Common. AnythingLLM requires a longer startup window for AI model loading. Example: &#123; enabled = true, type = "HTTP", path = "/api/ping", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 10, failure_threshold = 30 }. |
| `liveness_probe` | see `variables.tf` | Yes | Configuration for the liveness probe passed to AnythingLLM_Common. Example: &#123; enabled = true, type = "HTTP", path = "/api/ping", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Which probe settings are live.** `startup_probe` and `liveness_probe` reach the pod through the
AnythingLLM configuration. `startup_probe_config` and `health_check_config` are **not used** on this
module. `liveness_probe` drives kubelet's liveness *and* readiness probes and, because the
foundation mirrors it into the Gateway's `HealthCheckPolicy`, the load balancer health check as
well. That check needs a **literal 200**, while kubelet accepts any 2xx or 3xx.

- `startup_probe`: HTTP `/api/ping`, initial delay 60 s, then every 10 s up to 30 failures — about
  six minutes for the entrypoint to wait for the database, apply the
  migrations, and start the server.
- `liveness_probe`: HTTP `/api/ping`, initial delay 30 s, every 30 s, 3 failures. An earlier test
  recorded `/api/ping` answering a literal 200 at the pod IP, so the Gateway check passes.
- `/api/ping` proves the server process answers; it does not touch the database or the
  collector. That is why Task 2 checks sign-in and an upload separately.

#### Step 1 — Configure

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/api/ping"   # answers a literal 200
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
# /api/ping  /api/ping  /api/ping
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /api/ping

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/ping   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions.

#### Explore further

- Edit `health_check_config` and apply: the pod's probes and the `HealthCheckPolicy` do not change
  — confirming which variable is live.
- Run the probe the way kubelet does (Task 2, step 3) against `/` and `/api/ping` and
  compare the status codes (the `/` result was not recorded on this module).

#### Watch out for

- **Keep `liveness_probe.path` on a path that answers a literal 200.** A path that redirects or
  answers 204 leaves the pod Ready and `kubectl` healthy, while the Gateway serves 503. Check any
  new path with the pod-IP probe in Task 2, step 3 before applying it.
- The uptime check's alert treats any non-2xx answer as down, so give it the same kind of path.
- The uptime check is created because `min_instance_count = 1`; it would be skipped on a module
  that scales to zero.
- `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; the HTTP response
  through the Gateway is the signal.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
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
| `initialization_jobs` | `[]` | Yes | Kubernetes Jobs to run before the application starts. Leave empty to use the default db-init job. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | Scheduled cluster tasks as Kubernetes CronJobs. |
| `additional_services` | `[]` | **No** | Sidecar or helper GKE services deployed alongside AnythingLLM. Removing an entry that has a persistent_volume deletes that disk with its data. |

#### Step 1 — Configure

```hcl
initialization_jobs = [
  {                                   # optional: a job named db-init replaces the built-in one
    name             = "db-init"
    description      = "Create AnythingLLM Database and User"
    image            = "postgres:15-alpine"
    script_path      = "../AnythingLLM_Common/scripts/create-db-and-user.sh"
    execute_on_apply = true           # user-supplied jobs default to false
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
kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e \
  "require('http').get(process.env.NGINX_URL,r=>console.log(r.statusCode))"
# 200
```

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Jobs you supply run alongside the default `db-init`; a job with the same name **replaces** it.
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods are billed like any pod. AnythingLLM itself makes no use of `NGINX_URL`; it only shows the mechanism.
- The `db-init` job creates AnythingLLM's role and database. If your own `db-init` does not do the same, a fresh deployment has no database user and AnythingLLM cannot start.
- `create-db-and-user.sh` asks the Cloud SQL proxy to shut down only on its last line and has no exit trap, so if a `psql` step fails the script exits early, the proxy keeps running and the Job can sit `Running` until its deadline instead of failing. If `db-init` hangs, read its log (`kubectl logs -n "$NS" job/<name> --all-containers`).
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
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger for automatic builds and deployments from GitHub. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository. (e.g., 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Yes | GitHub Personal Access Token for Cloud Build authentication. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced Cloud Build trigger configuration. |
| `enable_cloud_deploy` | `false` | **No** | Switches CI/CD to a managed Google Cloud Deploy pipeline. Requires enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Cloud Deploy promotion pipeline stages. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image for Binary Authorization. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the cluster checks them and the project's policy requires attestations. Both are set in Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Step 1 — Configure

```hcl
enable_binary_authorization = true
```

**The enforcement mode is fixed on this module.** `binauthz_evaluation_mode` is a platform-wiring
variable (Appendix) that the wrapper does not pass on, so the foundation default `ALWAYS_ALLOW`
(every image runs) always applies.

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

- Read the imported policy (`gcloud container binauthz policy export --project="$PROJECT"`): its default rule is `ALWAYS_ALLOW`, whatever you set in `binauthz_evaluation_mode` on this module.
- A CI/CD build rebuilds from the `application_version` release, so a push alone does not upgrade AnythingLLM (Lab 3).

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

> **Objective:** see where AnythingLLM's files live on the shared NFS share, understand why the mount path must stay at `/app/server/storage`, and prove documents and vectors survive a pod replacement.

**You will:** rename the NFS volume and read the mount back · check the storage layout on the share · replace the pod and confirm the workspace still answers from the same documents · compare `NFS_SERVER_IP` with `REDIS_HOST`.
**Time:** 25 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** a workspace with one uploaded document (Task 2, step 5).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `true` | **No** | Mounts the shared platform NFS into the pod for persistent AnythingLLM storage. REQUIRED for the knowledge base and defaulted true: AnythingLLM keeps its LanceDB vector index under STORAGE_DIR, which is the pod's EPHEMERAL disk without NFS — so the KB is silently wiped on every pod restart / redeploy (documents' metadata persists in Postgres, but the vectors are gone). With NFS on, anythingllm.tf points STORAGE_DIR at nfs_mount_path so the vectors survive. |
| `nfs_mount_path` | `"/app/server/storage"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. Override when mounting a second NFS share alongside the first. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**This is the storage AnythingLLM depends on.** The wrapper sets `STORAGE_DIR` to
`nfs_mount_path` whenever `enable_nfs` is on, and AnythingLLM writes everything that is not a
database row there: `documents/` (parsed uploads), `lancedb/` (the vector index) and its other
working folders. The collector's upload folder is derived from the same value
(`STORAGE_DIR/../../collector/hotdir`), which resolves to `/app/collector/hotdir` only when
`STORAGE_DIR` is `/app/server/storage`. **Do not change `nfs_mount_path`.** The 2026-09-09
record is the proof: with the share at `/mnt/nfs`, every multipart upload failed with
`ENOENT` on `/collector/hotdir/…`; moving the mount to `/app/server/storage` fixed it.

The share also explains two other defaults: the Deployment uses the `Recreate` strategy (two
pods must never write the same LanceDB files), and `min_instance_count = max_instance_count = 1`
(Lab 4).

#### Step 1 — Configure

```hcl
enable_nfs      = true
nfs_mount_path  = "/app/server/storage"   # unchanged — see above
nfs_volume_name = "lab-nfs-vol"           # a visible, harmless change
```

#### Step 2 — Apply

**Update**. The pod template changes and the pod is recreated (Recreate strategy, so a short
gap). The share's contents are untouched. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`* for the mount mechanism; the AnythingLLM persistence check below is what the test record (an earlier test and 203) proved on this module.

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /app/server/storage   lab-nfs-vol   (among the other mounts)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'df -h /app/server/storage; echo STORAGE_DIR=$STORAGE_DIR'
kubectl exec -n "$NS" "$WL" -c "$APP" -- ls /app/server/storage            # documents, lancedb, …

# Persistence across a pod replacement: what was there before is still there after
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls -R /app/server/storage/documents | wc -l; ls /app/server/storage/lancedb'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls -R /app/server/storage/documents | wc -l; ls /app/server/storage/lancedb'

# NFS would also carry Redis (empty REDIS_HOST unless Lab 15 turned Redis on)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
```

The counts and the LanceDB table names match before and after. Then open the workspace in the
browser and ask a question about the document you uploaded: the answer cites it. *An earlier test
recorded the workspace, document, `vectorCount: 1` and the LanceDB table surviving a pod
replacement; answering needs a configured LLM provider, which no record covers.*

#### Explore further

- Read why the path matters without breaking anything: `kubectl exec -n "$NS" "$WL" -c "$APP" -- node -e "console.log(require('path').resolve(process.env.STORAGE_DIR,'../../collector/hotdir'))"` prints `/app/collector/hotdir`. Substitute `/mnt/nfs` for `process.env.STORAGE_DIR` to see the `/collector/hotdir` path an earlier test failed on.
- Set `enable_nfs = false` while `enable_redis = true` and no `redis_host`: the plan fails, because the default Redis host **is** the NFS server.

#### Watch out for

- **`enable_nfs = false` puts AnythingLLM's storage on the pod's ephemeral disk.** `STORAGE_DIR` falls back to `/app/server/storage` inside the container, so the app still runs — and every document and vector is lost on the next pod replacement, while the database still lists them. The supported alternative is a per-pod disk at the same path (Lab 7).
- LanceDB is a file-based store. The share is safe here because only one pod ever writes it; do not raise `max_instance_count` or switch to `RollingUpdate`.
- Uploads go through the collector, which the entrypoint starts from `/app/collector`. Pasted text bypasses it, so a working paste does not prove uploads work.

#### Revert

```hcl
nfs_volume_name = "nfs-data-volume"
```

Nothing on the share changes; it is removed only when the deployment is deleted.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an application bucket, mount it into the pod with the GCS Fuse CSI driver, write to it as the non-root app user, and encrypt it with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` with ownership mount options · write a file from the pod and find it in the bucket · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | see `variables.tf` | **No** | Cloud Storage bucket configurations for the AnythingLLM application. |
| `gcs_volumes` | `[]` | **No** | GCS Fuse volumes to mount via CSI. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates CMEK KMS keys and enables CMEK encryption on storage buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption on container images in Artifact Registry. |
| `max_images_to_retain` | `7` | Yes | Maximum number of container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | Automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

**AnythingLLM does not write to these buckets.** The module creates `gcs-<service>-data` (this
module's `storage_buckets` default) and `gcs-<service>-docs` (from the AnythingLLM configuration),
and injects the docs bucket's name as `GOOGLE_CLOUD_STORAGE_BUCKET_NAME`. Neither bucket is
mounted, and no test record shows AnythingLLM reading that variable: its documents and vectors
live on the NFS share (Lab 13). Buckets and mounts you add here are for your own use. Setting
`storage_buckets` replaces the `data` entry; the `docs` bucket comes from the AnythingLLM
configuration and stays.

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
  # writable by AnythingLLM's non-root user (uid/gid 1000)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=1000", "gid=1000", "file-mode=0664", "dir-mode=0775"]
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

- The GKE Fuse driver does not default to a writable owner for non-root users, which is what the `uid`/`gid` options are for. AnythingLLM's container runs as the non-root `anythingllm` user, so without `uid=1000`/`gid=1000` the write fails with `Permission denied`.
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
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** `enable_nfs = true` (the default) or a `redis_host`, because the default Redis host is the NFS server.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Enables Redis as a cache backend. Not required for AnythingLLM core functionality. |
| `redis_host` | `null` | Yes | Hostname or IP address of the Redis server. Required when enable_redis is true. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | TCP port of the Redis server. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if not required. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

#### Step 1 — Configure

```hcl
enable_redis = true
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Step 2 — Apply

**Update**. The explicit-secrets Secret is updated and the pod rolls. ~5 minutes.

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

**What AnythingLLM does with them.** The AnythingLLM configuration sets nothing Redis-specific, and this
module's AnythingLLM setup has not been tested with Redis on. Treat this lab as reading the
foundation's injected configuration, not as enabling an AnythingLLM cache.

#### Explore further

- Set `enable_redis = false`: all `REDIS_*` variables disappear. This is the right setting for apps that do not use Redis.
- Point `redis_host` at a Memorystore instance's private IP (`gcloud redis instances list --region="$REGION"`) for a managed Redis.

#### Watch out for

- An app that reads `REDIS_URL` must build it itself once `redis_auth` is set, because the module stops composing a URL rather than embed the password in it.
- Pointing `redis_host` at a non-existent address deploys fine and fails only inside the app. With network segmentation (Lab 6) on, the NetworkPolicy allows egress to the configured Redis host.

#### Revert

```hcl
enable_redis = false
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** Adapt the database connection to an application's expected variable names, understand which DB settings are inert or dangerous, and run a real password rotation.

**You will:** add alias env vars for host/user/name/port/password · confirm `application_database_name`/`user` rename nothing · enable automatic password rotation, trigger it, and confirm the app reconnects.
**Time:** 40 min · **Cost:** small (a rotation Cloud Run Job, a dispatcher service and an Eventarc trigger) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"POSTGRES_15"` | **No** | Cloud SQL database type. AnythingLLM requires PostgreSQL for Prisma ORM. (e.g., 'POSTGRES_15') |
| `application_database_name` | `"anythingllmdb"` | Yes | Name of the database to create within the Cloud SQL instance. (e.g., 'anythingllmdb') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"anythingllmuser"` | Yes | Username of the database user created for AnythingLLM. (e.g., 'anythingllmuser') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database user password. Valid range: 16–64. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions. Only applies when database_type is a PostgreSQL variant. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install. (e.g., ['uuid-ossp', 'vector']) |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins. Only applies when database_type is a MySQL variant. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. |
| `enable_auto_password_rotation` | `false` | Yes | Enables automatic rotation of the database user password via a Kubernetes CronJob. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after password rotation before restarting GKE pods. (e.g., 90) |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**AnythingLLM-specific notes.**

- `database_type` is **live** on this module: the wrapper merges it into the AnythingLLM
  configuration, so it decides what instance the foundation connects to. Leave it at
  `POSTGRES_15`. The image is AnythingLLM's PostgreSQL build and the
  entrypoint builds a `postgresql://` URL, so `MYSQL` or `NONE` produce a pod that cannot start.
  The form marks the field update-safe and offers both; ignore that.
- `application_database_name` and `application_database_user` are **inert**, as their
  descriptions say: the foundation names the database and user after the service and injects
  those as `DB_NAME` and `DB_USER`, which the entrypoint uses.
- `enable_postgres_extensions` is off and `postgres_extensions` is empty by default.
  AnythingLLM stores its vectors in LanceDB on the NFS share, not in PostgreSQL, so it needs no
  extension.
- `enable_mysql_plugins` and `mysql_plugins` do not apply.
- AnythingLLM does not need the `DB_*` aliases; the ones below only show the mechanism.

#### Step 1 — Configure

```hcl
application_database_name      = "labgkedb"          # set to prove it is inert
application_database_user      = "labgkeuser"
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
kubectl logs -n "$NS" "$WL" -c "$APP" --tail=100 | grep -i -E "P1000|P1001|authentication failed" || echo "no Prisma auth errors"
```

Then sign in to AnythingLLM and open a workspace — that reads the database with the new
password (the entrypoint put it into `DATABASE_URL` when the restarted pod started).

```bash
gcloud secrets versions list "$DB_SECRET" --project="$PROJECT" --format="table(name,state)" | head -3
```

#### Explore further

- `database_type = "NONE"` with `enable_cloudsql_volume = true` fails the plan (this module's own check) — read the error, but do not apply a working `NONE`: AnythingLLM cannot run without PostgreSQL.
- `enable_postgres_extensions = true` with `database_type = "MYSQL"` fails the plan.

#### Watch out for

- **Do not change `database_password_length` on a running deployment.** It writes a new secret version while the database keeps the old password, and the old version is destroyed — every connection fails until `db-create` is re-run. Use rotation instead.
- After a rotation, pods keep the password they started with. New DB connections from an unrestarted pod fail once the old password stops working; restart the workload after the sync interval (the step above does this).
- On GKE all DB host variables, including `DB_IP` and the host alias, resolve to `127.0.0.1` (the proxy). On Cloud Run the same alias resolves to the instance's private IP — do not assume they match across platforms.

#### Revert

```hcl
application_database_name     = "anythingllmdb"
application_database_user     = "anythingllmuser"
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
**Time:** 25 min · **Cost:** small (backup bucket storage) · **Prerequisites / external setup:** none. Nothing stages a sample backup for AnythingLLM.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Backup cron schedule in UTC. (e.g., '0 2 * * *' for daily at 2am) |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to import. (e.g., 'backup.sql') |
| `backup_format` | `"sql"` | Yes | Backup file format. (e.g., 'sql', 'auto') |

#### Step 1 — Configure

```hcl
backup_schedule       = "30 4 * * *"   # daily 04:30 UTC
backup_retention_days = 21
```

**What a backup covers.** The export CronJob dumps the **PostgreSQL** database only — users,
workspaces, chats and document records. AnythingLLM's uploaded files, parsed documents and the
LanceDB vector index live on the NFS share (Lab 13) and are **not** in the export. A database
restored without the matching share contents has workspaces that point at documents and vectors
that are not there.

On this module the form shows `backup_file` (a bare file name in `gs://gcs-$SERVICE-backups/`,
default `backup.sql`) and the wrapper passes it on, so `enable_backup_import = true` restores
`gs://gcs-$SERVICE-backups/<backup_file>`. Nothing stages that file for AnythingLLM; see
*Explore further*.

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
- **Restoring (read from the code, not run on this module).** A backup goes only into an **empty** database; on a site that has data the import stops and changes nothing. So make a second deployment with another `application_name` and `deploy_application = false`, and copy the backup file into its backups bucket. Then update that deployment with `deploy_application = true`, `enable_backup_import = true`, `backup_source = "gcs"`, `backup_file = "<file>"` (the file name only) and `backup_format = "auto"`. Check the result, then set `enable_backup_import = false`. Values AnythingLLM encrypted in a dump from another deployment need that deployment's `SIG_KEY`/`SIG_SALT`; copy its NFS share contents as well.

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
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket against the application database. |
| `custom_sql_scripts_bucket` | `""` | Yes | Name of the GCS bucket containing SQL scripts. Required when enable_custom_sql_scripts is true. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket from which SQL scripts are executed. |
| `custom_sql_scripts_use_root` | `false` | Yes | Executes custom SQL scripts as the root database user. |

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

> **Objective:** understand the Gateway API load balancer AnythingLLM already runs behind, move it to your own domain if you have one, and control its static IP.

**You will:** inspect the Gateway, certificate and health check the baseline created · optionally
switch to your own domain · learn what renaming the static
IP does.
**Time:** 30 min · **Cost:** a global external Application Load Balancer and a global static IP —
already part of the baseline · **Prerequisites / external setup:** none for `nip.io`; a domain and
the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes and pods for VPC firewall rules. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Provisions a Kubernetes Ingress resource for the hostnames in application_domains. |
| `application_domains` | `[]` | **No** | Custom domain names for the application Ingress. (e.g., ['anythingllm.example.com']) |
| `reserve_static_ip` | `true` | Yes | Provisions a global static external IP for the load balancer. Recommended for production DNS mapping. |
| `static_ip_name` | `""` | **No** | Name for the static IP address. Leave empty to auto-generate. |

#### Step 1 — Configure

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**These are AnythingLLM's defaults: the baseline already runs behind the Gateway** (Task 1, step 3),
so applying them changes nothing. Use this lab to inspect the Gateway, then either move it to
your own domain (`application_domains = ["ai.example.com"]`, then an `A` record pointing at the
Gateway IP) or, under *Explore further*, switch it off. AnythingLLM needs no URL setting of its
own for this: the module gives it none, and the pages it serves use the address the browser
called.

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
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/ping

curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/ping"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL'          # https://<a-b-c-d>.nip.io
```

An earlier test recorded `/api/ping` answering a literal 200 at the pod IP, which is what this health
check requires. Neither record lists the Gateway objects themselves; the commands above are the
`App_GKE` evidence.

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` shows `ClusterIP`
  with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as
  `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. `NodePort` is not converted
  and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- **Switch the Gateway off** with `enable_custom_domain = false`: the Service becomes a real
  `LoadBalancer` with its own IP and `GKE_SERVICE_URL` follows the new address on the next pod
  start. Browsers then reach AnythingLLM over plain HTTP, so the `AUTH_TOKEN` password crosses the
  network unencrypted — not tested on this module, and not advised.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway
  — new IP, new `nip.io` host, new certificate, and a new public URL for AnythingLLM.

#### Watch out for

- Changing the public address breaks anything that stored the old one: bookmarks, embedded chat
  widgets and API clients you pointed at it.
- `timeout_seconds` (Lab 4) is the Gateway's backend timeout; long document uploads and slow model
  answers need it above the default 300 s.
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
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy (IAP) to require Google identity authentication. Recommended for production AnythingLLM deployments. |
| `iap_authorized_users` | `[]` | Yes | IAP user allowlist. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | IAP group allowlist. (e.g., ['group:devs@example.com']) |
| `iap_oauth_client_id` | `""` | Yes | OAuth 2.0 Client ID for IAP. Required when enable_iap is true. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth 2.0 Client Secret for IAP. Required when enable_iap is true. |
| `iap_support_email` | `""` | Yes | Support email shown on the OAuth consent screen when IAP is enabled. (e.g., 'help@example.com') Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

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

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you reach AnythingLLM's own password page (Task 2, step 4). A user not on the list sees an IAP access-denied page.

#### Explore further

- **IAP also blocks AnythingLLM's embeddable chat widgets and API callers.** Anything that calls AnythingLLM without a Google identity is refused, so IAP suits an internal AnythingLLM used through the browser.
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

`curl` to `https://$HOST/api/ping` returns 200 again. Delete the OAuth client in the Console if you no longer need it.

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor (which activates the Gateway with a `nip.io` certificate even without Lab 19) · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
**Time:** 35 min (rule propagation ~5–10 min) · **Cost:** a Cloud Armor policy (monthly + per-rule charges) and the global load balancer · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Attaches a Cloud Armor security policy to the GKE Ingress backend. |
| `admin_ip_ranges` | `[]` | Yes | Admin CIDR ranges for privileged access. (e.g., ['203.0.113.0/24']) |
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

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/ping"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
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
| `enable_vpc_sc` | `false` | Yes | Enforces VPC Service Controls perimeters around the GCP APIs used by this module. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. (e.g., ['10.0.0.0/16']) |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. |
| `organization_id` | `""` | Yes | GCP Organization ID for the VPC-SC Access Context Manager policy. Auto-discovered when empty. |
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

2. **Do not scale out.** AnythingLLM runs exactly one pod (`min_instance_count = max_instance_count = 1`) because its LanceDB index and files are on one shared folder (Lab 4, Lab 13). The module owns the workload spec and the HPA, so a manual `kubectl scale` is overridden. To free cluster capacity on a lab project, delete the deployment when you are done (Task 6).

3. **Rebuild the image** by changing `application_version` via **Update**; a new image builds from that AnythingLLM release (Lab 3) and the pod is replaced (Recreate, so expect a short gap). Back up first.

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
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=200 | grep -iE 'migration|error' | tail -5   # migration and connection errors
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="yaml(state,databaseVersion,settings.tier)"
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # AnythingLLM server and collector output
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="anythingllm"` for the app only, or `severity>=ERROR` for failures.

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
- **AnythingLLM shows an error after sign-in, or the log shows Prisma `P1000`/`P1001`:** confirm the `cloud-sql-proxy` sidecar is running (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), the `db-create`/`db-init` Jobs succeeded, and `$PREFIX-secrets` exists. With network segmentation on (Lab 6), check the NetworkPolicy's Cloud SQL rule. After a password rotation, restart the pods (Lab 16).
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. A Job that hits `job_active_deadline_seconds` reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (a namespace ResourceQuota, Lab 8), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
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
| Lab 7 | PersistentVolumeClaims (and their disks) if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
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

### AnythingLLM-specific notes for Tasks 3–6

- **Two places hold the data.** PostgreSQL holds users, workspaces and chats; the NFS share at
  `/app/server/storage` holds documents and the LanceDB vectors. A backup of one without the
  other restores workspaces that point at missing documents (Lab 17).
- **Back up before you change `application_version`.** The new release changes the database when it
  starts. Take a database export and a copy of the share first (Lab 3).
- **The four AnythingLLM secrets are not for casual rotation.** `AUTH_TOKEN` is the sign-in
  password, `JWT_SECRET` signs sessions, and `SIG_KEY`/`SIG_SALT` protect values AnythingLLM
  stores (Task 2, step 6).
- **Uploads fail with `ENOENT … hotdir`.** `STORAGE_DIR` is not `/app/server/storage`, or the
  collector was not started from `/app/collector`; check `nfs_mount_path` (Lab 13) and the
  collector lines at the top of the pod log.
- **Documents listed but answers ignore them, after a restart.** The storage folder is not
  persistent — NFS was turned off without a PVC (Lab 13, *Watch out for*) — or you switched
  between NFS and a PVC without copying the folder (Lab 7).
- **Pod Ready but the Gateway serves 503.** The liveness path no longer answers a literal 200 —
  check `liveness_probe` (Lab 10) and the `HealthCheckPolicy`.
- **Pod never Ready.** Read the pod log: a Prisma connection error means the proxy sidecar or the
  `db-init` job; `OOMKilled` means `container_resources` is too small (raise it as in Lab 4).
- **Tear-down.** Deleting the deployment drops the AnythingLLM database. Take an export (Lab 17)
  and copy `/app/server/storage` first if you may need the workspaces again.

---

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose and capabilities. Used for documentation and UI display. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. (e.g., ['Services_GCP']) |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Metadata only. |
| `credit_cost` | `175` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. (e.g., 100) |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `sql_instance_base_name` | `"app-sql"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Base name for the inline Cloud SQL instance created when no existing instance is found. The deployment ID is appended to ensure uniqueness across deployments. (e.g., 'app-sql') |
| `sql_instance_name` | `""` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Name of an existing Cloud SQL instance to use. When set, the deployment targets this instance directly instead of auto-discovering one. Leave empty to auto-discover a Services_GCP-managed instance or use the inline instance created by this deployment. |
| `quota_max_pvcs` | `"5"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Maximum number of PersistentVolumeClaims allowed in the namespace. Leave empty to apply no PVC count quota. Only used when enable_resource_quota is true and workload_type is 'StatefulSet'. (e.g., '5') |
| `quota_max_services` | `"10"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Maximum number of Kubernetes Services allowed in the namespace. Leave empty to apply no service count quota. Only used when enable_resource_quota is true. (e.g., '10') |
| `quota_max_pods` | `"20"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Maximum number of pods allowed in the namespace. Leave empty to apply no pod count quota. Only used when enable_resource_quota is true. (e.g., '20') |
| `gke_cluster_selection_mode` | `"primary"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Strategy used to select the target GKE cluster when gke_cluster_name is not set. Use 'primary' to target the first Services_GCP-managed cluster found (recommended for single-cluster projects), 'round-robin' to distribute deployments evenly across multiple clusters, or 'explicit' to require gke_cluster_name to be set. (e.g., 'explicit', 'round-robin', or 'primary') |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | **Not forwarded by this wrapper — the foundation default applies.** CIDR range for the inline GKE subnet created when a Services_GCP VPC exists but no GKE cluster is present. Must not overlap with other subnets in the VPC. Each App_GKE deployment sharing the same VPC must use a distinct CIDR. (e.g., '10.201.0.0/24') |
| `resource_creator_identity` | see `variables.tf` | Yes | Creator service account for IAM bindings. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `network_name` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Name of the VPC network. Leave empty to auto-discover. Not referenced — setting this variable has no effect on deployment in this application module. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | **Not forwarded by this wrapper — the foundation default `ALWAYS_ALLOW` applies** (Lab 12). |
| `explicit_secret_values` | `{}` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Raw sensitive values to inject directly into Kubernetes Secrets, bypassing Secret Manager data source reads. Not referenced — setting this variable has no effect on deployment in this application module. |
| `scripts_dir` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Path to the directory containing initialisation scripts. Not referenced — setting this variable has no effect on deployment in this application module. |
| `job_execution_wait_timeout` | `900` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
| `prereq_subnet_cidr_override` | `""` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Override for the inline VPC primary subnet CIDR. When empty (default), the foundation derives a unique /24 per deployment from the random deployment ID. Set to the previously-applied value (e.g., '10.200.0.0/24') on existing deployments to avoid resource replacement. |
| `extra_service_ports` | `[]` | Yes | **Not forwarded by this wrapper — the Service has only the main port** (Lab 6). |
| `prereq_gke_master_cidr_override` | `""` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Override for the inline GKE cluster's control-plane private IP range (required by enable_private_nodes -- RAD-managed projects deny external IPs on VM instances, so the cluster's nodes must be private). When empty (default), the foundation derives a unique /28 per deployment from the random deployment ID inside 172.16.0.0/12. Set to the previously-applied value on existing deployments to avoid GKE cluster replacement. |
| `job_active_deadline_seconds` | `3600` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Wall-clock budget for a Kubernetes Job, measured from Job creation. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Rename the app, and see what `application_version` does — and does not — change in the image |
| Lab 4 — Runtime & Scaling | Read why AnythingLLM runs one pod, size it, choose VPA vs HPA, and see a CPU/memory change replace the pod |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod — such as an LLM provider key — and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend & Cluster | Shape the Kubernetes Service, the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking traffic |
| Lab 7 — StatefulSet / PVC | Move AnythingLLM's storage from the NFS share to a per-pod persistent disk and **prove** the knowledge base survives a pod replacement |
| Lab 8 — Resource Quota | Cap the namespace with a ResourceQuota sized so a restart and the module's Jobs still fit |
| Lab 9 — Reliability | See why the module skips the PodDisruptionBudget for AnythingLLM's single pod, and read topology spread on the pod spec |
| Lab 10 — Observability | Read AnythingLLM's `/api/ping` probes, see why the liveness path must return a literal 200 for the Gateway, and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Add your own Jobs alongside (or instead of) `db-init`, a scheduled CronJob, and a sibling service AnythingLLM's pod reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | See where the NFS share sits and why it must stay at `/app/server/storage`, then prove documents and vectors survive a pod replacement |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root app user, and encrypt it with CMEK |
| Lab 15 — Redis Cache | Turn Redis on and see exactly which variables reach AnythingLLM's pod, with and without a password |
| Lab 16 — Database Backend | See which database settings really name AnythingLLM's database, add connection aliases, and run a real password rotation |
| Lab 17 — Backup & Maintenance | Schedule the database export CronJob, run a backup on demand, and see which file a restore actually reads |
| Lab 18 — Custom SQL Scripts | Run your own ordered SQL scripts from a GCS bucket against the AnythingLLM database |
| Lab 19 — Access & Networking | Inspect the Gateway API load balancer AnythingLLM already runs behind, move it to your own domain, and control its static IP |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of AnythingLLM with IAP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
