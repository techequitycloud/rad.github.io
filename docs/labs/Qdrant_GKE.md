---
title: "Qdrant on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Qdrant on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Qdrant on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Qdrant_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 35–50 minutes, most of it waiting for the image
build; each feature lab 10–40 minutes; every lab end to end about 7–8 hours.

Qdrant is an open-source vector database and similarity-search engine: applications store
embeddings with JSON payloads in *collections* and query them by vector similarity, which makes it
a common back end for retrieval-augmented generation (RAG) and semantic search. The **Qdrant on
GKE Autopilot** module builds a thin image with Cloud Build (`FROM qdrant/qdrant:<version>`, no
other changes) and runs it as a single-replica **StatefulSet** on the shared GKE Autopilot
cluster, serving Qdrant's REST API and web dashboard on port **6333**. gRPC (6334) is deliberately
left off, because no Service exposes it. Qdrant keeps every collection under
**`/qdrant/storage`**, which is a 20 GiB persistent disk (PVC) on the `standard-rwo` (SSD) class —
a real block device. That matters for Qdrant more than for most apps: Qdrant runs a startup
**filesystem check** and logs an error, by name, for both GCS FUSE and NFS (see Lab 7). The module
provisions **no Cloud SQL database, no Redis and no NFS**, and by default **no public address**:
Qdrant has no authentication of its own unless `enable_api_key = true`, so the Service is
`ClusterIP` and there is no Gateway. It is a thin wrapper: the Qdrant-specific pieces (the
Dockerfile, the `QDRANT__STORAGE__STORAGE_PATH` and `QDRANT__SERVICE__HTTP_PORT` settings, the
`/readyz` and `/livez` probes, the optional API key and a `storage` bucket) come from the shared
Qdrant application configuration, and everything else — networking, secrets, jobs, security and
monitoring — comes from the App_GKE foundation.

This lab is about operating the **GKE module and the Google Cloud platform**, not Qdrant's search
features. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults, reach Qdrant through a
  port-forward, create a collection, and prove it lives on the persistent disk. Everyone does
  this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by group
  (Lab 4 = Group 4). Several groups exist only for database-backed apps; on Qdrant those labs
  show why their settings do nothing. After the baseline the labs are independent of each other
  and can be run in any order.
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
| Task 1 | 1 | Deploy Qdrant with defaults, reach it privately, create a collection, and find every resource it created | 35–50 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see, turn on Qdrant's API key and prove it is enforced, and understand which identity fields are immutable | 20 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Understand why Qdrant runs exactly one replica, which sizing fields are live, and see a new size reach the pod | 20 min | No | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | See why Qdrant stays on a ClusterIP Service, expose it on an internal load balancer for Cloud Run callers, and lock the namespace down with a NetworkPolicy | 30 min | Small (internal LB) | Service mesh needs ASM (not available in RAD-managed projects) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Prove Qdrant's collections survive a pod deletion on the default block disk, and read the startup filesystem check | 35 min | Already in the baseline (a 20 GiB SSD disk) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why a single-replica Qdrant gets no PodDisruptionBudget, and what the spread settings do with one pod | 10 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Read Qdrant's `/readyz` and `/livez` probes off the pod, tune them, and add a custom alert (and an uptime check once it is public) | 25 min | Small | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Mount the shared NFS share beside Qdrant's storage, and see why Qdrant itself rejects NFS for its data | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Mount a bucket into the Qdrant pod with GCS Fuse for snapshots, and see why Qdrant rejects GCS FUSE for its data | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | See that the module never injects Redis for Qdrant, so `redis_auth` does nothing | 5 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Understand Qdrant's "no SQL database" configuration and which fields in this group do nothing | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See how the foundation backs up Qdrant's disk without a database, and protect collections with Qdrant snapshots and a disk snapshot | 20 min | Small (a disk snapshot) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | See why custom SQL scripts cannot run on Qdrant, which has no SQL database | 5 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | See the plan refuse a public Gateway without authentication, then publish Qdrant through a `nip.io` HTTPS Gateway with the API key on | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of Qdrant's Gateway with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF (which creates a Gateway, so it needs the API key or IAP), and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Qdrant from the RAD platform, reach it privately, and locate every resource the module
  provisions in the cluster and the project.
- Prove that Qdrant's collections live on a block disk and survive a pod deletion, and read
  Qdrant's own verdict on its storage.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket, secret or policy back — or recognise when a setting
  does nothing on Qdrant.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Artifact Registry,
  and shared service accounts this module depends on). You do not need to deploy
  this yourself first — the platform automatically detects whether it already
  exists in the target project and provisions it before this module if not (see
  Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** and **kubectl** installed, plus the `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`); `gcloud auth login` and
  `gcloud auth application-default login` completed.
- **Project Owner** (or equivalent) IAM on the project, so you can read the cluster, Compute
  disks, Secret Manager and Monitoring. `kubectl` needs at least **Kubernetes Engine Developer**
  (Task 2 uses `kubectl port-forward`).
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` and `python3` on your workstation.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="qdrant"             # application_name (Group 3) — change if you chose another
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
export WL="sts/$SERVICE"                   # Qdrant runs as a StatefulSet (the PVC is on by default)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Run the derived-name block again after Task 1, once the namespace exists. Task 2 adds `URL`, a
local port-forward address; Lab 19 replaces it with a public one.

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

What the defaults give you: one Qdrant pod (1 vCPU / 1 GiB) and exactly one replica
(`min_instance_count = max_instance_count = 1`); a **StatefulSet** (because
`stateful_pvc_enabled = true` and `workload_type` is left empty) with a 20 GiB disk at
`/qdrant/storage` using the `standard-rwo` (SSD) class; an image built by Cloud Build from
`qdrant/qdrant`; no Cloud SQL database and no proxy sidecar; a **`ClusterIP`** Service with **no
Gateway and no static IP**; no API key; a `storage` bucket and a backups bucket; and no NFS and no
Redis.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Qdrant (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default. If a Qdrant already runs on the same tenant in this project, set `application_name` (Group 3) to something else, such as `qdrant-lab`, and update `APP` in your shell variables to match. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

   > **Lab projects:** the default `standard-rwo` class draws on the regional `SSD_TOTAL_GB` quota,
   > which is small on lab projects. Set `stateful_pvc_storage_class = "rad-hdd-rwo"` (Group 7) at
   > deploy time to use an HDD disk instead — still a real block device, which is what Qdrant's
   > filesystem check wants. It cannot be changed on the existing disk later.

2. The platform deploys Services_GCP first if the project does not have it, then builds the Qdrant
   image with Cloud Build and creates the namespace and the StatefulSet, whose PVC is created with
   it. There are no database or initialization jobs. A first deploy takes roughly **20–35
   minutes** when Services_GCP already exists.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources are
   > registered. The platform's create pipeline runs a second, Kubernetes-aware apply
   > automatically; expect two apply phases in the log. If an apply fails with *"Missing Resource
   > Identity After Update"* on the StatefulSet, run **Update** again unchanged.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get sts,pods,pvc,svc,jobs,cronjobs -n "$NS"
   kubectl get gateway -n "$NS"            # No resources found — Qdrant is private by default
   ```

   Expect a StatefulSet `$SERVICE` with one pod `$SERVICE-0` showing `1/1` (Qdrant only — no
   proxy), a PVC `data-$SERVICE-0` of 20Gi, a `ClusterIP` Service `$SERVICE` with no external
   address, and no jobs.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `project_id` | *(required)* | **No** | Select an existing project on the RAD platform or enter the project ID of an external GCP project. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Reach Qdrant privately.** With no public address, use a port-forward (the Service listens on
   port 80 and forwards to Qdrant's 6333). Leave it running in a second terminal:

   ```bash
   kubectl port-forward -n "$NS" svc/"$SERVICE" 6333:80
   ```

   Then, in your working terminal:

   ```bash
   export URL="http://localhost:6333"
   curl -s -o /dev/null -w "readyz %{http_code}\n" "$URL/readyz"     # 200
   curl -s -o /dev/null -w "livez  %{http_code}\n" "$URL/livez"      # 200
   curl -s "$URL/" ; echo                                              # Qdrant's title and version as JSON
   ```

   `/readyz` is the startup probe and `/livez` the liveness probe. The dashboard is at
   `$URL/dashboard` in your browser. *Qdrant serving on the PVC was observed in the 2026-09-10
   test record, through the Gateway that existed then;
   the port-forward path is the current default and was not part of that record.*

2. **Create a collection and add points** — the same shape of test the test record ran:

   ```bash
   curl -s -X PUT "$URL/collections/lab" -H 'Content-Type: application/json' \
     -d '{"vectors":{"size":4,"distance":"Cosine"}}'; echo
   curl -s -X PUT "$URL/collections/lab/points?wait=true" -H 'Content-Type: application/json' \
     -d '{"points":[{"id":1,"vector":[0.1,0.2,0.3,0.4],"payload":{"name":"a"}},
                    {"id":2,"vector":[0.4,0.3,0.2,0.1],"payload":{"name":"b"}},
                    {"id":3,"vector":[0.2,0.2,0.2,0.2],"payload":{"name":"c"}}]}'; echo
   curl -s -X POST "$URL/collections/lab/points/search" -H 'Content-Type: application/json' \
     -d '{"vector":[0.1,0.2,0.3,0.4],"limit":3}'; echo        # note the ids and scores
   ```

3. **Prove the collection is on the disk and survives a pod deletion:**

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /qdrant/storage     # /dev/… ext4, about 20G
   kubectl delete pod "$SERVICE-0" -n "$NS"
   kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
   ```

   Restart the port-forward (it stops when the pod goes), then repeat the search: the same ids and
   the same scores come back, and `curl -s "$URL/collections/lab"` reports `points_count` 3.
   *Measured on Qdrant in the 2026-09-10 test record: `/qdrant/storage` on `/dev/nvme0n2`
   ext4 with Qdrant serving after the move to the PVC; the restart-and-compare test was run on the
   earlier GCS FUSE layout.*

4. **Read Qdrant's verdict on its storage.** Qdrant checks its storage filesystem on every start:

   ```bash
   kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep -i "filesystem check" || echo "no filesystem warning"
   ```

   On the PVC there is no warning. *In the test record the "FUSE filesystems may cause data
   corruption" error appeared on every boot with the old GCS FUSE default and was gone on the
   PVC.*

5. **See what the baseline provisioned:**

   ```bash
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # qdrant only
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'env | grep ^QDRANT__'
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Expected: one container; `QDRANT__STORAGE__STORAGE_PATH=/qdrant/storage` and
   `QDRANT__SERVICE__HTTP_PORT=6333` (no `QDRANT__SERVICE__API_KEY` — the key is off by default);
   and two buckets, `gcs-$SERVICE-backups` and `gcs-$SERVICE-storage`. With the PVC on, nothing
   mounts the `storage` bucket — it is the fallback the module would mount at `/qdrant/storage` if
   you turned the PVC off, which you must not do (Lab 7). *Code only for the variable values.*

---

## Part 2 — Feature labs

### Lab 2 — Deployment Identity (Group 2)

> **Objective:** Send monitoring alerts to named people and apply cost-attribution labels to every resource the module creates.

**You will:** add `support_users` and see the notification channels, default alerts and GKE dashboard appear · add `resource_labels` and confirm they land on an **already existing** namespace, Deployment and bucket.
**Time:** 15 min · **Cost:** none beyond alert/dashboard objects · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users to be granted access the Google Cloud project, monitoring alerts and notifications (e.g., ['admin@example.com', 'ops@example.com']). |
| `resource_labels` | `{}` | Yes | Labels merged into every resource's labels (alongside the module's own `application`, `deployment`, `tenant`, `managed-by`, `module` labels). |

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `Qdrant Vector Database - GKE Dashboard (…)`. Google sends a verification email to new notification addresses.

*Verified on `App_GKE`, Group 2; not re-run on Qdrant.*

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic through your port-forward (`for i in $(seq 50); do curl -s "$URL/readyz" >/dev/null; done`) to see request and CPU panels move.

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

> **Objective:** change what operators see about the application without disturbing any resource name, turn on Qdrant's API key and prove it is enforced, and know which identity field must never change.

**You will:** set a display name and description · enable `enable_api_key` and watch an unauthenticated call get refused · see what `application_version` does on a custom-built image.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** Lab 2's `support_users` makes the dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"qdrant"` | **No** | Application name used in resource naming. Must start with a letter and contain only lowercase letters, numbers, and hyphens (1-20 characters). (e.g., "qdrant") |
| `application_version` | `"latest"` | Yes | Qdrant Docker image version tag. Use 'latest' for the most recent stable release, or pin to a specific version for reproducible deployments. (e.g., 'latest', 'v1.9.0') |
| `enable_api_key` | `false` | **No** | Generate a random API key and store it in Secret Manager. When true, Qdrant is started with QDRANT__SERVICE__API_KEY so that all REST and gRPC calls require the key. Recommended for any deployment accessible outside the pod/namespace. |
| `description` | see `variables.tf` | Yes | Brief description of the Qdrant deployment's purpose. Populates the GKE workload description and platform documentation. (e.g., 'Qdrant Vector Database for AI applications') |
| `application_display_name` | `"Qdrant Vector Database"` | Yes | Human-readable application name for display purposes. (e.g., "Qdrant Vector Database") |

**What applies here.** `enable_api_key` is the only setting in this group that changes Qdrant's
behaviour. When it is on, the Qdrant configuration generates a random 32-character key, stores it
in Secret Manager as `secret-<tenant prefix>-qdrant-api-key`, and the wrapper delivers it to the
pod as `QDRANT__SERVICE__API_KEY`. That name contains `__`, which the GKE Secret Manager sync
rejects, so the wrapper puts the value into the foundation's **native** Kubernetes Secret
`$PREFIX-explicit-secrets` instead of a synced one. Qdrant then requires the key, in an `api-key`
header, on every REST call. It is also the switch the plan-time guards look for before Qdrant can
be published (Lab 19).

#### Step 1 — Configure

```hcl
application_display_name = "Lab Qdrant"              # shows up in the dashboard title
description              = "Qdrant lab deployment"    # the foundation's application description
enable_api_key           = true                       # not update-safe: the pod is replaced
```

#### Step 2 — Apply

**Update** (warning: `enable_api_key` is not update-safe). A secret is created, the explicit
Kubernetes Secret gains the key, the dashboard is renamed and `$SERVICE-0` is replaced. ~5–8
minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Qdrant"
gcloud secrets list --project="$PROJECT" --filter="name~qdrant-api-key" --format="value(name)"
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep API_KEY                                     # QDRANT__SERVICE__API_KEY  <PREFIX>-explicit-secrets

export QKEY=$(kubectl get secret "$PREFIX-explicit-secrets" -n "$NS" \
  -o jsonpath='{.data.QDRANT__SERVICE__API_KEY}' | base64 -d)
# restart the port-forward from Task 2 (the pod was replaced), then:
curl -s -o /dev/null -w "no key:   %{http_code}\n" "$URL/collections"                 # 401
curl -s -o /dev/null -w "with key: %{http_code}\n" -H "api-key: $QKEY" "$URL/collections"   # 200
curl -s -o /dev/null -w "readyz:   %{http_code}\n" "$URL/readyz"                      # still 200
```

*The display name and description are verified on `App_GKE`, Group 3. The API-key path is code only: read from
`Qdrant_GKE/main.tf` and `Qdrant_Common/main.tf`; it has not been run, and the `401` and the
unauthenticated `/readyz` are Qdrant's documented behaviour rather than a measurement here. If
`/readyz` were to require the key, the probes would fail and the pod would never become Ready —
check that first if it does not.*

#### Explore further

- **Version bump:** set `application_version` to a specific Qdrant release (check it exists at
  `qdrant/qdrant` first). The image is **built** by Cloud Build (`FROM qdrant/qdrant:<version>`),
  pushed to Artifact Registry, and the StatefulSet is updated. Qdrant upgrades its storage format
  on start and does not support downgrades, so snapshot first (Lab 17). Confirm with
  `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`.
- **Description:** `description` changes no resource name and nothing inside Qdrant. *Code only.*

#### Watch out for

- Keep the key out of shell history and tickets; anyone holding it has full read/write access to
  every collection. Qdrant's read-only key is not configured by this module.
- Clients of an already-running Qdrant (your RAG app) start failing with `401` the moment the key
  is on, until you give them the key.
- `application_name` is not update-safe: changing it renames the namespace, StatefulSet and disk —
  a new, empty Qdrant.
- The default `application_version = "latest"` follows upstream; pin a tag for a deployment you
  care about.

#### Revert

```hcl
application_display_name = "Qdrant Vector Database"
description              = "<the default shown on the form>"
enable_api_key           = false     # keep it on if you will do Labs 19-21
application_version      = "latest"  # only if you pinned a tag
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** understand why Qdrant runs exactly one replica, which of the sizing fields on its form are live, and see a new size reach the pod.

**You will:** read the replica and resource settings off the live pod · raise `memory_limit` and see the pod replaced with the new size · see the VPA option.
**Time:** 20 min · **Cost:** small (a larger pod while the lab runs) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Set to true to deploy the application infrastructure. When false, only shared resources (secrets, storage, IAM) are created without deploying the actual GKE workload. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enable Vertical Pod Autoscaling (VPA). When enabled, HPA based on CPU/Memory is disabled to avoid conflicts. VPA automatically optimizes resource requests. (e.g., false) |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas to keep running at all times. For Qdrant, set to at least 1 to avoid cold starts during index loading. Must be less than or equal to max_instance_count. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas allowed to run concurrently. For Qdrant without distributed mode, 1 is typical. Must be greater than or equal to min_instance_count. (e.g., 1, 3) |
| `timeout_seconds` | `300` | Yes | Request timeout in seconds (0-3600). Maximum time a request can take. (e.g., 300) |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod. Qdrant does not use Cloud SQL — this should remain false unless you are running a custom sidecar alongside Qdrant. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the Qdrant container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits and improve pull reliability in production environments. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. (e.g., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Kubernetes Service resource. (e.g., &#123; category = "production", tier = "database" }) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Yes | Cloud SQL Auth Proxy image tag. Not applicable — Qdrant has no Cloud SQL database. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to the Qdrant container. (e.g., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Yes | Memory limit allocated to the Qdrant container. Qdrant loads vector indexes into memory; size this based on your collections. (e.g., '1Gi', '4Gi') |

**What applies here.** Qdrant keeps its collections on a per-pod disk and this module does not
configure Qdrant's distributed (cluster) mode, so it must run **one** replica: a second
StatefulSet pod gets its own, empty disk, and clients would see different collections depending on
which pod answered. Keep `min_instance_count = max_instance_count = 1`. The container's size comes
from **`cpu_limit`** and **`memory_limit`**: the wrapper passes them into the Qdrant configuration,
which builds the container's resources from them. The hidden `container_resources` field is not
passed on (its description says so). Qdrant holds its indexes in memory, so `memory_limit` is the
setting to size against your collections. Changing it replaces the pod, so Qdrant is away for the minute or
two in which it loads its collections again. `timeout_seconds` sets the Gateway backend timeout,
which does not exist until you publish Qdrant (Lab 19). `cloud_sql_proxy_version` and
`enable_cloudsql_volume` concern a database Qdrant does not have — leave the proxy off. The image is
always built from the Qdrant configuration's Dockerfile; `container_image_source` is not forwarded
and does nothing.

#### Step 1 — Configure

```hcl
memory_limit = "2Gi"    # the pod is replaced with the new size
```

#### Step 2 — Apply

**Update**. The StatefulSet is changed and its one pod is replaced; Qdrant is briefly unavailable.
~3 minutes.

#### Step 3 — Verify

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o custom-columns=\
"CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
# CPU_LIM 1   MEM_LIM 2Gi
kubectl get hpa -n "$NS"                     # min 1, max 1
```

*Read from the code (`App_GKE/container_sizes.tf`, `Qdrant_GKE/main.tf`, `Qdrant_Common/main.tf`);
not run on Qdrant.*

#### Explore further

- **Prove the plan guard:** set `enable_vertical_pod_autoscaling = true`. With
  `min_instance_count = 1` it applies: `kubectl get vpa -n "$NS"` shows `$SERVICE-vpa` and the HPA
  is removed. Its recommendations (`kubectl describe vpa -n "$NS"`) are a good way to size
  `memory_limit` for your real collections.
- Watch memory as you load data: `kubectl top pod "$SERVICE-0" -n "$NS"`.

#### Watch out for

- **Do not raise `max_instance_count` above 1.** Each extra pod gets its own disk and collections.
- **Size memory before the first deploy.** An OOM-killed Qdrant (`reason: OOMKilled`) restarts and
  reloads its collections; raise `memory_limit` with an update, which replaces the pod.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.

#### Revert

```hcl
memory_limit                    = "1Gi"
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
| `environment_variables` | `{}` | Yes | Static environment variables for the Qdrant container as key-value pairs. (e.g., &#123; QDRANT__LOG_LEVEL = "INFO" }) |
| `secret_environment_variables` | `{}` | Yes | Environment variables from Secret Manager. Map environment variable name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created or updated before proceeding with dependent operations. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Secret rotation schedule. (e.g., '2592000s' for 30 days) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)"      # sentinel replaced with the service URL
  QDRANT__LOG_LEVEL = "DEBUG"             # a real Qdrant setting; "__" is fine in a PLAIN env var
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

```bash
# Values the app sees
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN QDRANT__LOG_LEVEL'
# -> 5 / <the service URL> / lab-secret-value / not-really-secret / DEBUG

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   <the service URL>
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
```

With no Gateway and no external address, the service URL the sentinel resolves to is the in-cluster address rather than a public one (*code only*). A pod that is `1/1 Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting.

*Verified on `App_GKE`, Group 5; not re-run on Qdrant.*

#### Explore further

- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). The Secret Manager → Kubernetes sync rotates about every **120 s**, so within ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` shows `v2`. The **running** process keeps the old value — env vars are read at start — until you restart it: `kubectl rollout restart "$WL" -n "$NS"`.
- Try a name with a double underscore (`LAB__KEY`) and observe the sync rejecting it.

#### Watch out for

- The referenced secret must exist before the update; otherwise the plan or the pod start fails.
- **Qdrant is configured through `QDRANT__SECTION__KEY` variables.** Set them here as plain values (`QDRANT__LOG_LEVEL`, as above). Do **not** override `QDRANT__STORAGE__STORAGE_PATH` or `QDRANT__SERVICE__HTTP_PORT`: the module sets them to match the disk mount and the probes. *Code only.*
- A **secret** with a `__` name cannot go through `secret_environment_variables` — the sync rejects it. That is why the module's own API key uses a native Kubernetes Secret (Lab 3).
- Qdrant reads none of the `LAB_*` values; they demonstrate delivery only.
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

> **Objective:** see why Qdrant stays on a `ClusterIP` Service, expose it on an **internal** load balancer for callers outside the cluster (such as Cloud Run), and isolate the namespace with a NetworkPolicy.

**You will:** call Qdrant from another pod by its cluster DNS name · switch to an internal L4 load balancer and read its private address · watch the plan refuse a public load balancer without a key · enable network segmentation.
**Time:** 30 min · **Cost:** an internal load balancer (forwarding rule) while it exists · **Prerequisites / external setup:** service mesh requires Cloud Service Mesh on the cluster and is not available in RAD-managed projects; the `prereq_*` CIDRs only apply to an inline cluster (not this lab's foundation path).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. Requires Cloud Service Mesh or Anthos Service Mesh to be installed on the cluster. |
| `service_type` | `"ClusterIP"` | **No** | Kubernetes Service type. Keep 'ClusterIP' (default) -- Qdrant is a vector database consumed by other workloads in the cluster, not a browser-facing app, so it is deliberately not exposed externally. Use 'LoadBalancer' only if you explicitly need external API access. |
| `workload_type` | `null` | **No** | Kubernetes workload type. Use 'StatefulSet' (recommended for Qdrant) for stable pod identity and orderly restarts, or 'Deployment' for stateless operation with GCS-backed storage. (e.g., 'Deployment' or 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating. Increase to allow Qdrant to flush in-flight writes. Valid range: 0–3600. (e.g., 60) |
| `enable_network_segmentation` | `false` | **No** | Enable Kubernetes NetworkPolicies for micro-segmentation. (e.g., false) |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy into. Leave empty to auto-discover. (e.g., 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Kubernetes namespace for deployment. Leave empty to auto-generate from application_name and tenant_id. (e.g., 'qdrant-prod'). An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"None"` | Yes | Session affinity mode for the Kubernetes Service. (e.g., 'None' or 'ClientIP') |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes rollout to complete. (e.g., 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Strategy for choosing target GKE cluster. (e.g., 'primary') Not shown in the form: this setting has no effect; the platform finds the cluster by itself. |
| `prereq_subnet_cidr_override` | `""` | **No** | Override for the inline VPC primary subnet CIDR. |
| `prereq_gke_pod_cidr_override` | `""` | **No** | Override for the inline GKE pod secondary range CIDR. |
| `prereq_gke_service_cidr_override` | `""` | **No** | Override for the inline GKE service secondary range CIDR. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

**What applies here.** Qdrant is a back end: your RAG or search application calls it, people
rarely do. The default `service_type = "ClusterIP"` makes it reachable only inside the cluster, at
`http://$SERVICE.$NS.svc.cluster.local` (port 80, forwarded to 6333). A Cloud Run caller cannot
resolve that name, so for one the documented route is an **internal** L4 load balancer: `service_type
= "LoadBalancer"` plus the annotation `networking.gke.io/load-balancer-type = "Internal"`, which
gets a private VPC address reachable over Direct VPC Egress and never from the internet. A
plan-time guard in `Qdrant_GKE/validation.tf` refuses a `LoadBalancer` **without** that annotation
(or any `LoadBalancer` under Cloud Deploy) unless `enable_api_key = true`. The module defaults
`termination_grace_period_seconds` to 60 so Qdrant can flush its write-ahead log on shutdown.
`deployment_strategy` applies only to Deployments; Qdrant is a StatefulSet (its description still
says it is not referenced, but since November 2026 the wrapper forwards it).

#### Step 1 — Configure

First reach Qdrant the way an in-cluster client does:

```bash
kubectl run qd-client -n "$NS" --rm -it --image=curlimages/curl --restart=Never -- \
  curl -s "http://$SERVICE.$NS.svc.cluster.local/collections"
```

Then expose it privately to the VPC and isolate the namespace:

```hcl
service_type        = "LoadBalancer"
service_annotations = { "networking.gke.io/load-balancer-type" = "Internal" }
enable_network_segmentation = true    # default-deny with explicit allow rules
```

Keep `reserve_static_ip = false` (Group 19): the reserved address is external and cannot back an
internal load balancer.

#### Step 2 — Apply

**Update** (warning: `service_type` and `enable_network_segmentation` are not update-safe). The
Service is changed to an internal load balancer and a NetworkPolicy is created. `service_annotations`
is applied when the Service is created; if the Service shows no internal address after the apply,
the annotation did not reach the existing object (Watch out for). ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get svc "$SERVICE" -n "$NS"                     # TYPE LoadBalancer, EXTERNAL-IP 10.x.x.x (private)
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.metadata.annotations}{"\n"}' | tr ',' '\n' | grep load-balancer-type
gcloud compute forwarding-rules list --project="$PROJECT" --filter="loadBalancingScheme=INTERNAL" \
  --format="table(name,IPAddress,loadBalancingScheme)"
kubectl get networkpolicy -n "$NS"                      # <PREFIX>-namespace-isolation
```

*The internal-load-balancer route is a catalogue convention for GKE producers serving Cloud Run
consumers; it was not run on Qdrant. The plan guard is code only (`Qdrant_GKE/validation.tf`). The
NetworkPolicy is verified on `App_GKE` (Group 6).*

#### Explore further

- **Prove the guard:** remove the annotation (`service_annotations = {}`) with `enable_api_key =
  false`. The plan fails: *"A LoadBalancer Service without the networking.gke.io/load-balancer-type =
  Internal annotation … puts Qdrant on the internet unauthenticated."* *Code only.*
- With segmentation on, repeat the `qd-client` call from a pod in **another** namespace
  (`-n default`): it times out. Inside `$NS` it still works.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a GKE Service (the
  foundation ignores later changes). If the internal annotation does not appear on the live
  Service, delete the Service (`kubectl delete svc "$SERVICE" -n "$NS"`) and run **Update** again
  so it is recreated with the annotation.
- A Cloud Run caller must be on the **same VPC** with Direct VPC Egress.
- `gke_cluster_name` and `namespace_name` relocate the app: a new namespace means a new StatefulSet
  and a **new, empty disk**. Pin them only to the values you see today.
- `configure_service_mesh = true` in a RAD-managed project fails with
  `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Revert

```hcl
service_type                = "ClusterIP"
service_annotations         = {}
enable_network_segmentation = false
```

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** prove that Qdrant's collections survive a pod deletion on the per-pod block disk, and understand why that disk — not a bucket or NFS — is the only storage Qdrant accepts without complaint.

**You will:** read the disk, class and fsGroup off the live StatefulSet · repeat the restart-and-search test · read Qdrant's filesystem check · tune the pod management and update policies.
**Time:** 20 min · **Cost:** the baseline's 20 GiB SSD disk (already there) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **No** | Run Qdrant as a StatefulSet with a per-pod block PVC at stateful_pvc_mount_path. Defaults to TRUE: Qdrant is a DATABASE and its own startup filesystem check REJECTS FUSE-backed storage -- 'Filesystem check failed for storage path /qdrant/storage. Details: FUSE filesystems may cause data corruption due to caching issues' (observed on every boot when backed by GCS FUSE). A block PVC gives real POSIX semantics and locking, which gcsfuse does not; this matches the catalogue's handling of every other embedded datastore (Wallos, Grocy, RocketChat). Setting this true automatically sets enable_gcs_storage_volume = false, so the two never double-mount. Set false only to accept the vendor-flagged corruption risk in exchange for bucket-backed storage. |
| `stateful_pvc_size` | `"20Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet. Size the PVC to hold all Qdrant collections plus overhead. (e.g., '20Gi', '50Gi') |
| `stateful_pvc_mount_path` | `"/qdrant/storage"` | **No** | Filesystem path inside the Qdrant container where the per-pod PVC is mounted. (e.g., '/qdrant/storage') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass for the StatefulSet PVCs. 'standard-rwo' (Balanced PD) is the default for GKE Autopilot. Use 'premium-rwo' for higher IOPS. (e.g., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Create a headless service for the StatefulSet to enable stable network identities. (e.g., true) |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created and deleted. 'OrderedReady' is required for safe Qdrant restarts. (e.g., 'OrderedReady' or 'Parallel') |
| `stateful_update_strategy` | `null` | Yes | Update strategy for the StatefulSet. Use 'RollingUpdate' for zero-downtime updates. (e.g., 'RollingUpdate' or 'OnDelete') |
| `stateful_fs_group` | `3000` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Qdrant runs as UID 1000/GID 2000; fsGroup 3000 (Qdrant Helm chart default) ensures the PVC is group-writable. Set to 0 to leave fsGroup unset. (e.g., 3000) |

**What applies here.** Qdrant starts as a StatefulSet: `stateful_pvc_enabled` defaults to `true`
and the disk is mounted at **`/qdrant/storage`**, which is where `QDRANT__STORAGE__STORAGE_PATH`
points. The class defaults to `standard-rwo` (Balanced PD, SSD). **Qdrant checks its own storage
filesystem on start**: on GCS FUSE it logs *"Filesystem check failed for storage path
/qdrant/storage. Details: FUSE filesystems may cause data corruption due to caching issues"*, and
on NFS *"Details: NFS may cause data corruption due to inconsistent file locking"*. It logs those
at ERROR and starts anyway, so a deployment on the wrong storage looks healthy. Both messages were
observed live in the 2026-09-10 test record, and on this block disk neither appears. The pod's
`fsGroup` defaults to `3000`; the upstream image runs as root, so it does not need it. The
`stateful_fs_group` description claims Qdrant runs as UID 1000/GID 2000 from a "Qdrant Helm chart"
— the record found the image running as `0:0`.

#### Step 1 — Configure

The persistence test needs no change. To exercise the settings that are safe on a running
StatefulSet:

```hcl
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
```

#### Step 2 — Apply

**Update**. The StatefulSet is updated in place. ~5 minutes. A StatefulSet update occasionally
fails with *"Missing Resource Identity After Update"* (a provider bug); the change has usually
landed — run **Update** again unchanged.

#### Step 3 — Verify

```bash
kubectl get sts,pvc -n "$NS"                 # sts/$SERVICE 1/1; data-$SERVICE-0 Bound 20Gi
kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.storageClassName}{"\n"}'   # standard-rwo
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'df -h /qdrant/storage; id; ls /qdrant/storage'
# /dev/… ext4 ~20G; uid=0(root); collections/ among the entries
kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep -i "filesystem check" || echo "no filesystem warning"
```

Then repeat Task 2, step 3 (search, delete the pod, search again) and compare ids and scores.

*Measured on Qdrant in the 2026-09-10 test record:
`/qdrant/storage` on `/dev/nvme0n2` ext4 on a 20Gi Bound PVC, the image running as `0:0`, and no
filesystem-check error on the PVC. The StatefulSet write–restart–read itself is verified on
`Odoo_GKE`, Group 7.*

#### Explore further

- Look at the layout: `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls -R /qdrant/storage/collections | head -40`
  — one directory per collection, with segments and a write-ahead log.

#### Watch out for

- **Never turn the PVC off.** With `stateful_pvc_enabled = false` the module mounts the `storage`
  bucket at `/qdrant/storage` through GCS FUSE, Qdrant logs the FUSE error on every start, and the
  switch starts Qdrant on an **empty** bucket — your collections stay behind on the old disk.
- **Never change `stateful_pvc_mount_path`.** Anywhere other than `/qdrant/storage` the disk mounts,
  nothing writes to it, and collections sit on the container layer and vanish on restart.
- `stateful_pvc_storage_class` and `stateful_pvc_size` affect only **new** PVCs. On a lab project
  short of `SSD_TOTAL_GB`, choose `rad-hdd-rwo` (HDD) before the first deploy (Task 1).
- Deleting the deployment does not delete the PVC; see Task 6.

#### Revert

```hcl
stateful_pod_management_policy = null
stateful_update_strategy       = null
```

---

### Lab 8 — Resource Quota (Group 8)

> **Objective:** Cap the total CPU, memory and object counts the namespace may use, sized so normal rollouts still fit.

**You will:** create a ResourceQuota with headroom · read live usage against it · see the plan reject a bare-integer memory value.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Creates a Kubernetes ResourceQuota in the application namespace. |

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

Expected: `Used` shows the single Qdrant pod (there is no proxy sidecar) well under `Hard`.

*Verified on `App_GKE`, Group 8; not re-run on Qdrant.*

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

> **Objective:** see why a single-replica Qdrant gets no PodDisruptionBudget, and what that means during node upgrades.

**You will:** confirm no PDB exists at one replica, whatever the PDB settings say · plan for the short outage a node drain causes.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Yes | Minimum pods available during voluntary disruptions. (e.g., '1') |
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget to limit pod unavailability during voluntary disruptions. |

**What applies here.** `enable_pod_disruption_budget` defaults to `true`, but the module creates
the PDB only when `max_instance_count` is above 1 — a PDB requiring one available pod out of one
would block every node drain and GKE upgrade. Qdrant must run one replica (Lab 4), so it has no
PDB, and a node drain or Autopilot upgrade restarts it with a short outage while it reloads its
collections. That is the right trade for a single-node vector store; clients should retry.

#### Step 1 — Configure

```hcl
pdb_min_available = "2"      # more than max_instance_count = 1
```

#### Step 2 — Apply

**Update**. The plan accepts it: the foundation's check that `pdb_min_available` is below
`max_instance_count` is skipped when `max_instance_count` is 1, because no PDB is created at all.
Nothing changes.

#### Step 3 — Verify

```bash
kubectl get pdb -n "$NS"                       # No resources found
kubectl get sts "$SERVICE" -n "$NS" -o jsonpath='{.spec.replicas}{"\n"}'   # 1
```

*Code only: read from `App_GKE/pdb.tf` and `App_GKE/validation.tf`; the PDB itself is verified on `App_GKE` (Group 9) with two replicas.*

#### Watch out for

- Do not raise the replica count to get a PDB: two Qdrant pods mean two separate sets of collections.
- Plan disruptive maintenance (upgrades, version bumps) for a quiet time; the outage is the pod's
  restart time plus the time Qdrant takes to load its collections, which grows with their size.

#### Revert

```hcl
pdb_min_available = "1"
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** read Qdrant's probes off the pod, tune them, and add a custom alert — and see why an uptime check needs a public endpoint first.

**You will:** test `/readyz` and `/livez` at the pod · read the probes off the StatefulSet · lengthen the startup budget · add an alert policy.
**Time:** 25 min · **Cost:** none to small · **Prerequisites / external setup:** Lab 2's `support_users` if you want alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Kubernetes liveness probe. Uses /livez (Qdrant's dedicated liveness endpoint). Example: &#123; enabled = true, type = "HTTP", path = "/livez", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Kubernetes startup probe. Qdrant exposes /readyz. Example: &#123; enabled = true, type = "HTTP", path = "/readyz", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Monitors service availability. Example: &#123; enabled = true, path = "/readyz", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration. Qdrant exposes /readyz once fully ready to serve requests. Example: &#123; enabled = true, type = "HTTP", path = "/readyz", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration. Uses /livez (Qdrant's dedicated liveness endpoint). Do not change to /readyz — Qdrant marks itself not-ready while loading large collections, which would cause spurious pod restarts. Example: &#123; enabled = true, type = "HTTP", path = "/livez", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**What applies here.** On Qdrant, **`startup_probe` and `liveness_probe` are the live settings**:
the wrapper passes them into the Qdrant configuration, which the foundation reads for the startup
probe and for the liveness/readiness probes, and mirrors into the Gateway's health check when there
is a Gateway. `startup_probe_config` and `health_check_config` are forwarded too, but the
foundation ignores them when the application supplies its own probes. The startup probe calls
**`/readyz`** (Qdrant answers 200 once its collections are loaded) and liveness calls **`/livez`**.
A large collection takes longer to load, so the startup budget is the setting you tune as your
data grows. The uptime check (`uptime_check_config`, path `/readyz`) is created only when the
endpoint is publicly reachable — with the default `ClusterIP` Service there is nothing to check
from outside, so it is skipped.

#### Step 1 — Configure

First measure both paths the way kubelet and a load balancer see them (no redirects followed):

```bash
POD_IP=$(kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.status.podIP}')
kubectl run probe-test -n "$NS" --rm -it --image=curlimages/curl --restart=Never -- \
  sh -c "curl -s -o /dev/null -w 'readyz %{http_code}\n' http://$POD_IP:6333/readyz; curl -s -o /dev/null -w 'livez %{http_code}\n' http://$POD_IP:6333/livez"
```

Then lengthen the startup budget and add an alert:

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/readyz"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 30
}
alert_policies = [{
  name               = "lab-memory-limit"
  metric_type        = "kubernetes.io/container/memory/limit_utilization"   # a GAUGE metric
  comparison         = "COMPARISON_GT"
  threshold_value    = 0.85
  duration_seconds   = 300
  aggregation_period = "60s"
}]
```

The object has no optional fields, so every one must be stated; only `failure_threshold` differs
from the default.

#### Step 2 — Apply

**Update**. The pod template changes (`$SERVICE-0` is replaced) and an alert policy is created.
~5–8 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].startupProbe.failureThreshold}{" "}{.spec.template.spec.containers[0].startupProbe.httpGet.path}{" "}{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{"\n"}'
# 30 /readyz /livez
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-memory-limit" \
  --format="table(displayName,enabled)"
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" --format="value(displayName)"   # empty while private
```

*`/readyz` and `/livez` passing on Qdrant is evidenced by the test record's Ready pod (2026-09-10). The probe wiring, alert policy and uptime-check gating are verified on `App_GKE`
(Group 10); not re-run on Qdrant.*

#### Explore further

- Memory is the resource Qdrant runs out of first; the `lab-memory-limit` alert is the useful one
  for it. Load a few thousand points and watch `kubectl top pod`.
- Once Qdrant is published (Lab 19), set `uptime_check_config = { enabled = true, path = "/readyz" }`
  and the check is created against the `nip.io` host.

#### Watch out for

- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped
  without an error and the default is used.
- `/readyz` proves Qdrant has loaded, not that a particular collection is healthy; check
  `GET /collections/<name>` for `status: green`.

#### Revert

```hcl
startup_probe = {
  enabled = true, type = "HTTP", path = "/readyz"
  initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10
}
alert_policies = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** add an ordered chain of init jobs (Qdrant has no default init job) · add a CronJob and run it on demand · add an `nginx` sibling and call it from inside the app container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes jobs for initialization tasks. Qdrant requires no default initialization; only provide jobs for custom data loading or migration tasks. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | List of CronJobs to deploy alongside Qdrant (e.g., for collection snapshots or maintenance tasks). |
| `additional_services` | `[]` | **No** | List of additional Kubernetes services to deploy alongside Qdrant (e.g., sidecars, helper services). Removing an entry that has a persistent_volume deletes that disk with its data. |

#### Step 1 — Configure

```hcl
initialization_jobs = [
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
kubectl run nginx-test -n "$NS" --rm -it --image=curlimages/curl --restart=Never -- \
  curl -s "http://$SERVICE-nginx:80" | head -c 60; echo
# <!DOCTYPE html>...      (from a debug pod: the Qdrant image's client tooling was not checked)
```

*Verified on `App_GKE`, Group 11; not re-run on Qdrant.*

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Qdrant ships no init jobs (it creates its storage on start), so your list is all there is; nothing needs restating.
- A job cannot share Qdrant's `/qdrant/storage` disk: a `ReadWriteOnce` disk already mounted by the running pod cannot be mounted by a Job pod as well. A job that seeds collections should call the REST API at `http://$SERVICE.$NS.svc.cluster.local` (with the `api-key` header if Lab 3's key is on), with a retry loop — on GKE the job can start before Qdrant is Ready.
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods count towards a ResourceQuota (Lab 8) and are billed like any pod.
- Delete manual test Jobs you create (`kubectl delete job lab-cron-manual -n "$NS"`); the module does not manage them.

#### Revert

```hcl
initialization_jobs = []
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
| `enable_cicd_trigger` | `false` | Yes | Enable automated Cloud Build trigger for CI/CD. (e.g., false) |
| `github_repository_url` | `""` | Yes | GitHub repository URL for automated CI/CD (e.g., 'https://github.com/username/repo'). |
| `github_token` | `""` | Yes | GitHub Personal Access Token (PAT). Required when enable_cicd_trigger is true. |
| `github_app_installation_id` | `""` | Yes | GitHub App installation ID. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Cloud Build trigger configuration for automated CI/CD pipeline. Example: &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Automated build and deployment trigger", substitutions = &#123; } }. |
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

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
# evaluationMode: ALWAYS_ALLOW
gcloud container binauthz attestors list --project="$PROJECT" --format="value(name)"
kubectl get pods -n "$NS"                                      # app (and any sibling) still Running
```

**This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations **and** the cluster checks images. Both are set in `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), and then they count for every pod in the cluster.

*Verified on `App_GKE`, Group 12; not re-run on Qdrant.*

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

> **Objective:** mount the shared NFS share into Qdrant beside its storage, and understand why Qdrant's own data must stay on the block disk.

**You will:** enable NFS at the default `/mnt/nfs` · write–restart–read through it · see why Qdrant rejects NFS for `/qdrant/storage`.
**Time:** 20 min · **Cost:** none if the shared NFS server already exists; otherwise the platform provisions it · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod as a shared persistent volume. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**What applies here.** `enable_nfs` is off by default and Qdrant does not need it. Qdrant's
startup filesystem check names NFS explicitly — *"NFS may cause data corruption due to inconsistent
file locking"*, observed live in the 2026-09-10 test record — so NFS is **not** an alternative
home for collections. A share at `/mnt/nfs` is only useful as a drop location for files such as
exported snapshots. Qdrant does not use Redis, so nothing else depends on NFS here. The
`enable_nfs` description says "Cloud Filestore"; the share is actually the platform's NFS server VM.

#### Step 1 — Configure

```hcl
enable_nfs     = true
nfs_mount_path = "/mnt/nfs"       # never /qdrant/storage: the PVC owns that path
```

#### Step 2 — Apply

**Update**. The pod template gains the NFS volume and `$SERVICE-0` is replaced. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /qdrant/storage and /mnt/nfs
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /mnt/nfs      # an NFS filesystem
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab13-marker > /mnt/nfs/marker.txt && echo WRITE-OK'
kubectl delete pod "$SERVICE-0" -n "$NS" && kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /mnt/nfs/marker.txt   # lab13-marker
kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep -i "filesystem check" || echo "no filesystem warning"   # none: /qdrant/storage is still the disk
```

*The NFS mount and its write–restart–read are verified on `App_GKE`
(Group 13); not re-run on Qdrant. Qdrant's NFS
rejection message is quoted from the 2026-09-10 test record.*

#### Explore further

- Set `nfs_mount_path = "/qdrant/storage"`: the plan fails — the PVC and the NFS share cannot both
  mount that path.

#### Watch out for

- Do **not** move Qdrant's data to NFS by turning the PVC off and pointing NFS at
  `/qdrant/storage`: Qdrant warns about corruption on every start and begins with an empty share.
- `nfs_instance_name` pins a specific NFS VM instead of auto-discovering the Services_GCP one;
  `nfs_volume_name` and `nfs_instance_base_name` only rename things.

#### Revert

```hcl
enable_nfs = false
```

The marker file stays on the share; it is removed when the deployment is deleted.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an application bucket, mount it into the pod with the GCS Fuse CSI driver, write to it as the non-root app user, and encrypt it with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` with ownership mount options · write a file from the pod and find it in the bucket · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | Cloud Storage buckets to create in addition to the Qdrant storage bucket. |
| `gcs_volumes` | `[]` | **No** | GCS FUSE volume mounts via CSI driver. The Qdrant storage bucket is automatically added; use this for additional volumes. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and storage encryption key. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption of container images in Artifact Registry. |
| `max_images_to_retain` | `7` | Yes | Maximum number of recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | Automatically delete untagged container images from Artifact Registry. (e.g., true)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which container images are eligible for deletion. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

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
  # mount_options REPLACES the defaults, so restate them. Qdrant runs as root,
  # so no uid/gid options are needed here.
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s"]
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

*Verified on `App_GKE`, Group 14; not re-run on Qdrant.*

#### Explore further

- A bucket is a reasonable place to **copy** Qdrant snapshots to (Lab 17), and nothing more.
- **Never mount a bucket at `/qdrant/storage`.** Qdrant itself rejects GCS FUSE for its data — the test record caught *"FUSE filesystems may cause data corruption due to caching issues"* on every boot when that was the default. A plan-time check also refuses a second volume on a path the PVC owns.
- The module's own `storage` bucket (`gcs-$SERVICE-storage`) is the one it would mount at `/qdrant/storage` if the PVC were off; leave it unused.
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

> **Objective:** see that the module never injects Redis for Qdrant, so the one Redis field on its form does nothing.

**You will:** confirm there are no `REDIS_*` variables in the pod · learn why `redis_auth` is inert here.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `redis_auth` | `""` | Yes | Redis authentication password. Not applicable to Qdrant. Forwarded to foundation module for compatibility. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**What applies here.** Qdrant does not use Redis. The wrapper passes `enable_redis = false` to
the foundation unconditionally, and the other Redis fields are hidden, so the only one on the form,
`redis_auth`, has nothing to authenticate: setting it changes nothing.

#### Step 1 — Configure

Nothing to change.

#### Step 2 — Apply

None.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep -c '^REDIS_'   # 0
```

*Code only: read from `Qdrant_GKE/main.tf`. The Redis injection itself is verified on `App_GKE`
(Group 15).*

#### Watch out for

- A value in `redis_auth` is stored in the deployment's settings but never reaches a resource.

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** understand Qdrant's "no database" configuration and which fields in this group do nothing.

**You will:** confirm there is no Cloud SQL database, user or proxy · learn why every field in this group is inert on Qdrant · see that the foundation's guards do not protect you here.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not referenced — Qdrant has no SQL database. Forwarded to foundation for compatibility. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_mysql_plugins` | `false` | Yes | Enable MySQL plugins. Not referenced — Qdrant has no SQL database. (e.g., false) |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. Not referenced — Qdrant has no SQL database. |
| `enable_auto_password_rotation` | `false` | Yes | Enable automated database password rotation. Not applicable — Qdrant has no SQL database. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a database password rotation event. Not applicable — Qdrant has no SQL database. |
| `db_password_env_var_name` | `""` | Yes | Additional env var to expose the database password. Not applicable — Qdrant has no SQL database. |
| `db_name` | `"qdrantdb"` | Yes | Not referenced — Qdrant has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"qdrantuser"` | Yes | Not referenced — Qdrant has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What applies here.** Qdrant is itself the database: its collections live on `/qdrant/storage`,
and the Qdrant configuration fixes the foundation's database type to `NONE`. The foundation therefore creates no
Cloud SQL database, no user, no password secret, no proxy sidecar and no database jobs. Every field
in this group — `db_name` (`qdrantdb`), `db_user` (`qdrantuser`), `database_password_length`,
the MySQL plugin pair, rotation and the `db_*_env_var_name` aliases — has nothing to act on. The
wrapper does forward `db_name` and `db_user` to the foundation, but only as names for a database
that is never created.

#### Step 1 — Configure

Nothing to change. Do **not** turn on `enable_auto_password_rotation` (or, in Group 4,
`enable_cloudsql_volume`) to see a plan error: on other "no database" modules the foundation
refuses them at plan time, but on Qdrant those checks do not fire.

#### Step 2 — Apply

None.

#### Step 3 — Verify

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # qdrant only — no cloud-sql-proxy
kubectl get jobs -n "$NS"                                                                        # no db-* jobs
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep -i "$PREFIX" | grep -c db-password   # 0
```

*The "no database" path is verified on Homepage_GKE (2026-11-18 representative
run).* *Code only: `Qdrant_GKE` does not pass `database_type` to the foundation, so the
foundation's plan-time "not NONE" checks compare against its own default and do not fire here.*

#### Watch out for

- The settings are accepted and stored but do nothing. Ignore this group on Qdrant.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** see how the foundation backs up Qdrant's disk without a database, and protect collections with Qdrant snapshots and a disk snapshot instead.

**You will:** find the `files-export` CronJob · set how long its archives are kept · take a Qdrant
collection snapshot · snapshot the disk. **Time:** 15 min · **Cost:** a disk snapshot (pennies per
GB-month) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule for automated backups (e.g., '0 2 * * *' for daily at 2am). Leave empty to disable. |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Enable automatic import of a backup during deployment. (e.g., false) |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_format` | `"tar"` | Yes | Backup file format. (e.g., 'tar') |
| `backup_file` | `"backup.tar"` | Yes | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

**What applies here.** Qdrant has no Cloud SQL database, so the foundation creates no `db-export`
CronJob. In its place it creates the CronJob `$SERVICE-files-export`, on `backup_schedule`. Each run
takes a snapshot of the disk behind `/qdrant/storage` (`data-$SERVICE-0`) while Qdrant runs, makes a
temporary disk from it and starts the job `$SERVICE-files-archive`, which reads that disk read-only;
the job, the temporary disk and the snapshot are removed afterwards. The result is
`backups/backup-<time>.tar.gz` in `gcs-$SERVICE-backups`: every file of the disk as it was at that
moment (`nfs_files/`) and, for every SQLite database, a copy that was opened and checked
(`sqlite_copies/`). Qdrant's collection files are not SQLite: they are in the archive as the
snapshot caught them (crash-consistent). The site's buckets are copied into the same bucket
(`files/storage/`).

`backup_retention_days` is applied by that job, not by a bucket lifecycle rule: after a new archive
is complete it removes its archives in `backups/` older than that many days and always keeps the
newest three. The copy of the buckets in `files/` is never pruned.

`enable_backup_import = true` restores such an archive into a **new** site: deploy the new site with
`deploy_application = false`, copy the archive (and the folder `files/`) into its backups bucket,
then update with `deploy_application = true`, `enable_backup_import = true` and `backup_file =
"backups/backup-<time>.tar.gz"`. The pod then gets a first step `files-import` that runs before
Qdrant starts, never unpacks over files and does its work once. Do not turn it on for a site that is
in use: the step stops with an error on a disk that already holds files, and the pod does not start.
It reads from the backups bucket only (`backup_source = "gcs"`); `backup_format` is not read by it,
and `backup_uri` is declared on this module's form but never passed to the foundation.

*Read from the foundation's code (the [App_GKE guide](../modules/App_GKE.md), Group 17, describes
it); not run on Qdrant.*

#### Step 1 — Configure

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
```

#### Step 2 — Apply

**Update**. Only the backup job's retention setting changes; the workload is not touched. ~2 minutes.

#### Step 3 — Verify

```bash
kubectl get cronjobs -n "$NS"                                                        # $SERVICE-files-export (no …-db-export)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

**Protecting Qdrant.** The scheduled backup above already puts this disk into the backups
bucket; what follows is a second copy at a moment you choose. Qdrant has its own snapshot
API. Through your port-forward (add `-H "api-key: $QKEY"` if Lab 3's key is on):

```bash
curl -s -X POST "$URL/collections/lab/snapshots"; echo            # returns the snapshot name
curl -s "$URL/collections/lab/snapshots"; echo                    # lists it
```

The snapshot is written under `/qdrant/snapshots` *inside the container*, which is **not** on the
disk — it disappears with the pod. Download it (`GET /collections/lab/snapshots/<name>`) and copy
it to `gs://gcs-$SERVICE-backups`, or snapshot the whole disk:

```bash
PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
gcloud compute snapshots create "qdrant-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
  --source-disk-zone="$ZONE" --project="$PROJECT"
gcloud compute snapshots list --project="$PROJECT" --filter="name~qdrant-lab"
```

A disk snapshot of a running Qdrant is crash-consistent; Qdrant recovers from its write-ahead log.
For a clean copy, stop it first (`kubectl scale sts "$SERVICE" -n "$NS" --replicas=0`), snapshot,
then scale back to 1. *Code only: the snapshot API and its default `/qdrant/snapshots` path are
Qdrant's documented behaviour; the module sets no snapshots path, and none of this was run.*

#### Watch out for

- The backups bucket is deleted with the deployment, and the scheduled archives with it: copy the
  ones you want to keep somewhere else first.
- Disk snapshots are **not** deleted with the deployment — delete them yourself (Task 6).
- A manual `kubectl scale` is undone by the next **Update**, which restores one replica.

#### Revert

```hcl
backup_retention_days = 7
```

---

### Lab 18 — Custom SQL Scripts (Group 18)

> **Objective:** see why custom SQL scripts cannot run on Qdrant.

**You will:** learn why every field in this group is inert on Qdrant.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Enable execution of custom SQL scripts from GCS during initialization. Not applicable to Qdrant (no SQL database). (e.g., false) |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket name containing custom SQL scripts. Not applicable to Qdrant. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix in GCS bucket for SQL scripts. Not applicable to Qdrant. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as database root user. Not applicable to Qdrant. (e.g., false) |

**What applies here.** The custom-SQL job runs `.sql` files against the app's Cloud SQL database.
Qdrant has none — it is a vector store, not a SQL database — so the foundation creates no job
whatever these fields say. *Code only: `Qdrant_GKE` does not pass `database_type` to the
foundation, so the foundation's plan-time "not NONE" checks compare against its own default and do
not fire here.*

#### Step 1 — Configure

Nothing to change. To change Qdrant's data, use its REST API or the dashboard's console at
`$URL/dashboard`.

#### Step 2 — Apply

None.

#### Step 3 — Verify

```bash
kubectl get jobs -n "$NS" | grep -c custom-sql      # 0
```

#### Watch out for

- Never edit files under `/qdrant/storage` by hand; go through the API.

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** see the plan refuse to publish an unauthenticated Qdrant, then publish it through a Gateway API global load balancer with a `nip.io` certificate, and optionally your own domain.

**You will:** try to turn the Gateway on without a key and read the refusal · turn it on with the API key · read back the Gateway, certificate and health check · call Qdrant over HTTPS with the key.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** a global external Application Load Balancer and a global static IP · **Prerequisites / external setup:** Lab 3's `enable_api_key = true` (or Lab 20's IAP); a domain and a DNS `A` record only if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes. The 'nfsserver' tag is required when enable_nfs is true. (e.g., ['allow-ingress', 'nfsserver']) Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `false` | **No** | Fronts Qdrant with a public Gateway (nip.io or your domains). Default false: Qdrant has no authentication of its own unless enable_api_key is on, so a public Gateway would let anyone use it. Turning it on requires enable_iap = true or enable_api_key = true (plan-time check). |
| `application_domains` | `[]` | **No** | List of custom domains for the application (e.g., ['qdrant.example.com']). |
| `reserve_static_ip` | `false` | Yes | Reserves a global static EXTERNAL IP for the Service. Default false: the static address is external, so it cannot back an internal LoadBalancer. |
| `static_ip_name` | `""` | **No** | Name for the reserved static IP. Leave empty to auto-generate. |
| `gateway_backend_stage` | `"dev"` | Yes | Cloud Deploy stage whose Service the Gateway HTTPRoute targets. Only relevant when enable_cloud_deploy is true. (e.g., 'dev') |

**What applies here.** Since 2026-11-18 Qdrant is private by default: `enable_custom_domain` and
`reserve_static_ip` are `false` and there is no Gateway. Qdrant has no authentication of its own,
so the plan-time guard `qdrant_not_public` in `Qdrant_GKE/validation.tf` refuses any Gateway —
`enable_custom_domain`, `enable_cdn` or `enable_cloud_armor` — unless `enable_api_key` or
`enable_iap` is `true`. With the Gateway on, the Service becomes `ClusterIP` behind it and the
Gateway's health check mirrors the liveness probe (`/livez`). `network_tags` is computed by the
foundation but no resource reads it, so it changes nothing; despite its description, NFS does not
need the `nfsserver` tag.

#### Step 1 — Configure

First, with `enable_api_key = false`, try:

```hcl
enable_custom_domain = true
```

The plan fails: *"Qdrant has no authentication of its own: a public Gateway
(enable_custom_domain/enable_cdn/enable_cloud_armor) would let anyone use it. Set enable_iap = true
or enable_api_key = true, or keep the default (no Gateway)."* Then publish it with the key:

```hcl
enable_api_key       = true          # if Lab 3 left it off
enable_custom_domain = true
application_domains  = []            # nip.io; or ["qdrant.example.com"] for your own domain
reserve_static_ip    = true
```

If you had the internal load balancer from Lab 6, set `service_type = "ClusterIP"` and
`service_annotations = {}` at the same time.

#### Step 2 — Apply

**Update** (warning: `enable_custom_domain` is not update-safe). A global static IP, a Gateway, an
HTTPRoute, health-check and backend policies and a Certificate Manager certificate are created.
~10 minutes, then certificate issuance. For your own domain, create an `A` record pointing at the
Gateway IP (`$GW_IP`) after the apply.

#### Step 3 — Verify

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /livez
export QKEY=$(kubectl get secret "$PREFIX-explicit-secrets" -n "$NS" -o jsonpath='{.data.QDRANT__SERVICE__API_KEY}' | base64 -d)
curl -s -o /dev/null -w "no key:   %{http_code}\n" "https://$HOST/collections"                  # 401
curl -s -H "api-key: $QKEY" "https://$HOST/collections"; echo                                     # your collections
export URL="https://$HOST"     # later labs can use the public address
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports
`PROGRAMMED`, and the certificate typically takes 10–60 minutes. A Gateway that keeps answering
`503` while the pod is Ready is the health check failing — check that `/livez` returns a literal
200 at the pod (Lab 10). *The guard is code only (`Qdrant_GKE/validation.tf`, plan-tested when it
was added, not applied). The Gateway, `nip.io` certificate, custom domains and static IP are
verified on `App_GKE` (Group 19); a Gateway on Qdrant
served its collections in the 2026-09-10 test record, before the private default.*

#### Explore further

- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the
  Gateway — new IP, new `nip.io` host, new certificate.
- Open `https://$HOST/dashboard`: the web UI asks for the API key.

#### Watch out for

- The key is the only thing between the internet and your vectors. Rotate it by turning
  `enable_api_key` off and on again (a new random key), and update every client.
- Turning the Gateway on or off changes the address clients use; update your RAG app's Qdrant URL.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no
  certificate.
- `gateway_backend_stage` matters only with Cloud Deploy (Lab 12).

#### Revert

```hcl
enable_custom_domain = false
application_domains  = []
reserve_static_ip    = false
static_ip_name       = ""
```

Restart the Task 2 port-forward and set `URL="http://localhost:6333"` again. Delete the global
address if it stays reserved (`gcloud compute addresses list --global`).

---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); `enable_cdn = false`. IAP satisfies the plan-time guard on its own, so the Gateway can be turned on here without the API key. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enable Identity-Aware Proxy (IAP) for authentication via Kubernetes Gateway. Requires enable_custom_domain or enable_cdn to be true. (e.g., false) |
| `iap_authorized_users` | `[]` | Yes | List of user emails authorized to access via IAP (e.g., ['user:alice@example.com']). |
| `iap_authorized_groups` | `[]` | Yes | List of Google Groups authorized to access via IAP (e.g., ['group:engineering@example.com']). |
| `iap_oauth_client_id` | `""` | Yes | OAuth client ID for IAP. Required when enable_iap is true. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth client secret for IAP. Required when enable_iap is true. |

#### Step 1 — External setup (Console)

1. **APIs & Services → OAuth consent screen**: configure it (type *Internal* if your project is in an organisation, else *External*), with your support email.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web application**. Create it, then edit it and add the authorised redirect URI `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (substituting the new client ID).
3. Copy the client ID and secret.

#### Step 2 — Configure

```hcl
enable_custom_domain    = true                       # Gateway with HTTPS (IAP alone satisfies the Qdrant guard)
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
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Open `https://$HOST/dashboard` in a browser signed in as an authorised user: after the Google sign-in you reach Qdrant's web UI (which also asks for the API key if Lab 3's key is on). A user not on the list sees an IAP access-denied page.

*Verified on `App_GKE`, Group 20; not re-run on Qdrant. That IAP alone satisfies `qdrant_not_public` is code only (`Qdrant_GKE/validation.tf`).*

#### Explore further

- Applications that call Qdrant's API through the public address cannot complete a Google sign-in. With IAP on they must reach Qdrant inside the cluster (`http://$SERVICE.$NS.svc.cluster.local`) or send IAP credentials. *Code only.*
- Turning IAP off while the Gateway stays on and `enable_api_key = false` fails the plan — the guard needs one of the two.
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

`curl` to `https://$HOST/readyz` returns 200 again (if the Gateway stays on, keep `enable_api_key = true`). Delete the OAuth client in the Console if you no longer need it.

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor (which activates the Gateway with a `nip.io` certificate even without Lab 19) · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
**Time:** 35 min (rule propagation ~5–10 min) · **Cost:** a Cloud Armor policy (monthly + per-rule charges) and the global load balancer · **Prerequisites / external setup:** Lab 3's `enable_api_key = true` (or IAP) — Cloud Armor creates a Gateway, so the Qdrant guard applies.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Attaches a Cloud Armor security policy to the GKE Ingress backend. Requires enable_custom_domain to be true or service_type to be 'LoadBalancer'. |
| `admin_ip_ranges` | `[]` | Yes | Admin CIDR ranges allowed for privileged access. (e.g., ['203.0.113.0/24']) |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Enable Cloud CDN via GCPBackendPolicy. (e.g., false) |

#### Step 1 — Configure

```hcl
enable_cloud_armor = true
admin_ip_ranges    = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn         = true                   # only if IAP (Lab 20) is OFF
```

#### Step 2 — Apply

**Update** (warning: `enable_cloud_armor` is not update-safe). Armor needs the Gateway, so if Lab 19's Gateway is not on, one is created now and the policy is attached to its backend. ~10 minutes.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/readyz"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/readyz?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/readyz?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
```

Enable CDN yourself (the module cannot), then confirm:

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

*Verified on `App_GKE`, Group 21; not re-run on Qdrant.*

#### Explore further

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/readyz"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`; the XSS probe then returns 200, because priority 100 allows you before the WAF rules.

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- A RAG application bulk-loading vectors through the public address from one IP counts towards the rate-based rule and can be throttled; load in-cluster instead. Large upsert bodies can also trip the WAF's request inspection. *Code only.*
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- Armor protects only the Gateway. If you turn the Gateway off (Lab 19 *Explore further*), the L4 Service IP is not protected.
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
| `enable_vpc_sc` | `false` | Yes | Enable VPC Service Controls perimeter enforcement. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for the VPC-SC network access level. |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. |
| `organization_id` | `""` | Yes | GCP Organization ID for the VPC-SC Access Context Manager policy. |
| `enable_audit_logging` | `false` | **No** | Enable detailed Cloud Audit Logs for all supported GCP services. |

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

*Verified on `App_GKE`, Group 22; not re-run on Qdrant.*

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

2. **Keep one replica.** Qdrant runs single-node on a per-pod disk, so leave `min_instance_count = max_instance_count = 1` (Lab 4). Other modules **scale** by changing `min_instance_count` / `max_instance_count` and clicking **Update** on the deployment details page — the module owns the workload spec and the HPA, so scaling is a configuration change, not a manual `kubectl scale` (a manual edit is overridden by the HPA or the next apply). The HPA never scales below 1 replica, so `min_instance_count = 0` does not park the app; to free cluster capacity on a lab project, delete the deployment when you are done (Task 6).

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; Cloud Build builds a new image from `qdrant/qdrant:<version>` and `$SERVICE-0` is replaced (a short gap while collections reload). Qdrant upgrades its storage on start and cannot be downgraded; snapshot first (Lab 17) and move one minor version at a time.

4. **Restart pods** to pick up rotated secrets or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # the files-export CronJob, and jobs you added (Lab 11)
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Inspect the collections** — through the API, and the disk they live on:

   ```bash
   curl -s "$URL/collections"; echo                     # add -H "api-key: $QKEY" if the key is on
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /qdrant/storage
   ```

   Watch the disk's free space; an update with a larger `stateful_pvc_size` grows it. It cannot shrink.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Qdrant's startup banner, then request logs
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="qdrant"` for the app only, or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → Qdrant Vector Database - GKE Dashboard**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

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

  `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory (which reports `OOMKilled`). Check the probe path returns a literal 200 at the pod (Lab 10, Step 1).
- **Collections disappeared after a restart:** check `kubectl exec … -- df -h /qdrant/storage` shows a block device and `stateful_pvc_mount_path` is `/qdrant/storage` (Lab 7).
- **The new pod sits at `0/1` after a restart or update:** `kubectl describe pod` shows `Multi-Attach error` while the old pod still holds the `ReadWriteOnce` disk. Wait for it to clear.
- **The pod restarts while loading a large collection:** the startup probe ran out before `/readyz` answered — raise `startup_probe.failure_threshold` (Lab 10). A `reason: OOMKilled` restart instead means `memory_limit` is too small (Lab 4).
- **`Filesystem check failed for storage path /qdrant/storage` in the log:** Qdrant is not on the block disk — the PVC was turned off or the mount path changed (Lab 7).
- **The plan fails with "Qdrant has no authentication of its own" or "puts Qdrant on the internet unauthenticated":** the guard in `Qdrant_GKE/validation.tf` — turn on `enable_api_key` (or IAP for a Gateway), or keep Qdrant private (Labs 6, 19).
- **Clients get `401`:** the API key is on and the client is not sending the `api-key` header (Lab 3).
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. A Job that hits `job_active_deadline_seconds` reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (Lab 8; raise the quota or use binary memory suffixes), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **No external IP / `<pending>`:** `kubectl describe svc "$SERVICE" -n "$NS"`; an address quota (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) is exhausted — free unused addresses (`gcloud compute addresses list --filter="status=RESERVED"`).
- **Gateway returns 503 / 404 / no TLS:** wait 5–15 minutes after `PROGRAMMED` and up to an hour for the certificate. If it persists, test the health path at the pod — the Gateway health check needs a literal `200`, while kubelet accepts redirects. `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; trust the HTTP response through the LB.
- **A setting "applied" but nothing changed:** check the lab's *Watch out for* — `stateful_fs_group`, `service_annotations`/`service_labels` (create-time only), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, the registry retention settings (inert on a foundation), and misspelt object keys (dropped silently).
- **StatefulSet update fails with "Missing Resource Identity After Update":** a provider bug. Run **Update** again unchanged.
- **Image build or mirror failed:** review **Cloud Build → History**; the workload keeps its previous image.
- **403 / permission errors from the app:** the pod runs as the Kubernetes SA bound by Workload Identity to `gke-sa-<PREFIX>`; each secret the app reads must grant that SA `secretAccessor` (the module does this for secrets it knows about — check with `gcloud secrets get-iam-policy`).

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace, the StatefulSet, any Secret Manager secrets, GCS buckets, Kubernetes Jobs,
the Gateway and static IPs, the Cloud Armor policy, and monitoring objects. Qdrant has no Cloud
SQL database, so there is no database or user to drop. Resources owned by **Services_GCP**
(the VPC, GKE cluster, shared Cloud SQL, NFS server, registry) are managed separately and are
not removed here.

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (and their disks) if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Manual Job `lab-cron-manual` | Removed with the namespace; delete earlier with `kubectl delete job … -n "$NS"` |
| Lab 17 | Disk snapshots `qdrant-lab-*` | `gcloud compute snapshots delete <name> --project="$PROJECT"` |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; disabled/unused keys cost little. Destroy key versions in **Security → Key Management** if required |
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

**Qdrant-specific teardown notes.** Qdrant's collections exist only on the disk
`data-$SERVICE-0`. Download the collection snapshots you need (Lab 17) or snapshot the disk
before you delete anything, and delete your `qdrant-lab-*` snapshots when you no longer need them.
Point any application that used this Qdrant somewhere else first.


## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | The description of the module. (e.g., "Qdrant GKE: Deploy Qdrant high-performance vector database on GKE Autopilot.") |
| `module_documentation` | see `variables.tf` | **No** | The URL to the module documentation. |
| `module_dependency` | `["Services_GCP"]` | **No** | Specify the names of the modules this module depends on in the order in which they should be deployed. (e.g., ["Services_GCP"]) |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Specify the module services. |
| `credit_cost` | `75` | **No** | Specify the module cost. (e.g., 50) |
| `require_credit_purchases` | `false` | **No** | Set to true to require credit purchases to deploy this module. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Set to true to enable the module to be available to all platform users. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | The Service Account used by terraform to create resources in the destination project. (e.g., "rad-module-creator@PROJECT_ID.iam.gserviceaccount.com") |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_image_source` | `"custom"` | Yes | Determines how the container image is sourced. Use 'prebuilt' to deploy an existing image URI directly, or 'custom' to build the image from source. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_image` | `""` | Yes | Image URI. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_port` | `6333` | Yes | TCP port that the Qdrant container listens on. For Qdrant this is always 6333 (set via Qdrant_Common); this variable is not forwarded to App_GKE and has no effect. |
| `container_resources` | see `variables.tf` | Yes | CPU/Memory limits for the Qdrant container. When set, overrides cpu_limit and memory_limit. Example: &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_build_config` | see `variables.tf` | Yes | Build Config. Not referenced — setting this variable has no effect on deployment in this application module. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Cloud SQL Auth Proxy socket mount path. Not referenced — Qdrant has no Cloud SQL database. |
| `iap_support_email` | `""` | Yes | Support email for IAP OAuth consent screen. Not referenced — setting this variable has no effect on deployment in this application module. |
| `network_name` | `""` | Yes | Name of the VPC network to use. Leave empty to auto-discover. Not referenced — setting this variable has no effect on deployment in this application module. |
| `enable_multi_cluster_service` | `false` | Yes | Enables Multi-Cluster Services (MCS) for the application. Not referenced — setting this variable has no effect. |
| `quota_cpu_requests` | `""` | Yes | Total CPU requests quota for the namespace. Not referenced — setting this variable has no effect. |
| `quota_cpu_limits` | `""` | Yes | Total CPU limits quota for the namespace. Not referenced — setting this variable has no effect. |
| `quota_memory_requests` | `""` | Yes | Total memory requests quota for the namespace (e.g., '4Gi'). Not referenced — setting this variable has no effect. |
| `quota_memory_limits` | `""` | Yes | Total memory limits quota for the namespace (e.g., '8Gi'). Not referenced — setting this variable has no effect. |
| `quota_max_pods` | `""` | Yes | Maximum pods in the namespace. Not referenced — setting this variable has no effect. |
| `quota_max_services` | `""` | Yes | Maximum Services in the namespace. Not referenced — setting this variable has no effect. |
| `quota_max_pvcs` | `""` | Yes | Maximum PVCs in the namespace. Not referenced — setting this variable has no effect. |
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Not referenced — Qdrant has no SQL database; the database_type is fixed to NONE by Qdrant_Common. |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance. Not referenced — Qdrant has no SQL database. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance. Not referenced — Qdrant has no SQL database. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR range for the inline GKE subnet. Not referenced — setting this variable has no effect on deployment in this application module. |
| `application_database_name` | `"qdrantdb"` | Yes | Database name for Cloud SQL. Not referenced — Qdrant has no SQL database. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"qdrantuser"` | Yes | Database user for Cloud SQL. Not referenced — Qdrant has no SQL database. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `enable_postgres_extensions` | `false` | Yes | Enable PostgreSQL extensions. Not referenced — Qdrant has no SQL database. |
| `postgres_extensions` | `[]` | Yes | PostgreSQL extensions to install. Not referenced — Qdrant has no SQL database. |
| `enable_topology_spread` | `false` | Yes | Adds Kubernetes TopologySpreadConstraints. Not referenced — setting this variable has no effect. |
| `topology_spread_strict` | `false` | Yes | Controls the whenUnsatisfiable behaviour of the topology spread constraint. Not referenced — setting this variable has no effect. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Binary Authorization enforcement mode. Not referenced — setting this variable has no effect on deployment in this application module. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values to inject directly into Kubernetes Secrets, bypassing Secret Manager data source reads. Not referenced — setting this variable has no effect on deployment in this application module. |
| `scripts_dir` | `""` | Yes | Path to initialisation scripts directory. Not referenced — setting this variable has no effect on deployment in this application module. |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `enable_redis` | `false` | Yes | Injects `REDIS_HOST`, `REDIS_PORT` and (without a password) `REDIS_URL`. Requires a host: `redis_host`, or NFS (plan-time check). Set `false` for apps that do not use Redis. |
| `redis_host` | `""` | Yes | Redis host; empty = the NFS server's IP (Redis is co-hosted on the Services_GCP NFS VM). |
| `redis_port` | `"6379"` | Yes | Port; validated as a number at plan time. |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
| `extra_service_ports` | `[]` | Yes | Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod. Mirrors the App_GKE variable to satisfy convention checks; declared but NOT forwarded by this module, so setting it has no effect here. Defaults to an empty list, which renders exactly the Service this module rendered before. |
| `prereq_gke_master_cidr_override` | `""` | **No** | Inline cluster control-plane `/28`. Inline only. |
| `job_active_deadline_seconds` | `3600` | Yes | Wall-clock budget for a Kubernetes Job, measured from JOB CREATION - not from pod start. On Autopilot that distinction matters: the cluster scales to zero, so the first job after an idle period waits for a node to be provisioned and that wait is deducted from this budget before any work begins. It is also a single budget shared across all backoff_limit retries. Declared here to mirror the Foundation; main.tf does not forward it, so App_GKE's own default applies - the same inert pattern as job_execution_wait_timeout. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Rename what operators see, turn on Qdrant's API key and prove it is enforced, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Understand why Qdrant runs exactly one replica, which sizing fields are live, and see a new size reach the pod |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend Config | See why Qdrant stays on a ClusterIP Service, expose it on an internal load balancer for Cloud Run callers, and lock the namespace down with a NetworkPolicy |
| Lab 7 — StatefulSet / PVC | Prove Qdrant's collections survive a pod deletion on the default block disk, and read the startup filesystem check |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work |
| Lab 9 — Reliability | See why a single-replica Qdrant gets no PodDisruptionBudget, and what the spread settings do with one pod |
| Lab 10 — Observability | Read Qdrant's `/readyz` and `/livez` probes off the pod, tune them, and add a custom alert (and an uptime check once it is public) |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Mount the shared NFS share beside Qdrant's storage, and see why Qdrant itself rejects NFS for its data |
| Lab 14 — Cloud Storage | Mount a bucket into the Qdrant pod with GCS Fuse for snapshots, and see why Qdrant rejects GCS FUSE for its data |
| Lab 15 — Redis Cache | See that the module never injects Redis for Qdrant, so `redis_auth` does nothing |
| Lab 16 — Database Backend | Understand Qdrant's "no SQL database" configuration and which fields in this group do nothing |
| Lab 17 — Backup & Maintenance | See how the foundation backs up Qdrant's disk without a database, and protect collections with Qdrant snapshots and a disk snapshot |
| Lab 18 — Custom SQL Scripts | See why custom SQL scripts cannot run on Qdrant, which has no SQL database |
| Lab 19 — Access & Networking | See the plan refuse a public Gateway without authentication, then publish Qdrant through a `nip.io` HTTPS Gateway with the API key on |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of Qdrant's Gateway with IAP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF (which creates a Gateway, so it needs the API key or IAP), and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
