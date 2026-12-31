---
title: "Rocket.Chat on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Rocket.Chat on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# RocketChat on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/RocketChat_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the image
build, the first boot and the `nip.io` certificate; each feature lab 5–40 minutes; every lab end to
end about 7–8 hours.

Rocket.Chat is an open-source team communication platform: channels, direct messages, threads,
voice and video calls and omnichannel customer conversations, extensible through an app framework.
The **Rocket.Chat on GKE Autopilot** module runs it as a single-replica **StatefulSet** on the
shared GKE Autopilot cluster, serving the web app and REST API on port **3000**, behind a Gateway
API load balancer with a Google-managed `nip.io` certificate by default. Rocket.Chat needs
MongoDB; this module provisions **no Cloud SQL, no Redis and no NFS**. Instead the custom image —
built `FROM rocketchat/rocket.chat:<version>` (`latest` maps to `6.12.1`) with MongoDB 6.0 and
`mongosh` added — runs an **embedded, single-node MongoDB replica set** (`rs0`) in the same
container. Its entrypoint starts `mongod` on `127.0.0.1` with its data in **`/data/db`**, initiates
the replica set once, waits until the node is PRIMARY, points `MONGO_URL` and `MONGO_OPLOG_URL` at
it, sets `ROOT_URL` from the platform's service URL, and then starts Rocket.Chat.

`/data/db` is a 20 GiB persistent disk (PVC) on the `standard-rwo` (SSD) class — a real block
device. That is the whole reason this app is GKE-only: MongoDB's WiredTiger storage engine needs
real file locking, and on Cloud Run's GCS FUSE volumes the embedded database was corrupted, so the
Cloud Run variant was retired. It is a thin wrapper: the Rocket.Chat-specific pieces (the
Dockerfile and entrypoint, `MONGO_DBPATH`, the first administrator, the `/api/info` probes, a
`storage` bucket, and an optional key) come from the shared Rocket.Chat application configuration,
and everything else — networking, secrets, jobs, security and monitoring — comes from the App_GKE
foundation.

This lab is about operating the **GKE module and the Google Cloud platform**, not Rocket.Chat's
messaging features. It is many labs in one: everyone deploys and verifies a baseline, then you pick
the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults, reach Rocket.Chat over HTTPS,
  sign in as the administrator, and prove the embedded MongoDB lives on the persistent disk. Everyone
  does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by group
  (Lab 4 = Group 4). Several groups exist only for apps backed by Cloud SQL or Redis; on Rocket.Chat
  those labs show why their settings do nothing. After the baseline the labs are independent of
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
| Task 1 | 1 | Deploy Rocket.Chat with defaults, sign in as the administrator over HTTPS, and find every resource it created | 45–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Pin Rocket.Chat's version, rename what operators see, and see why `enable_api_key` does nothing for Rocket.Chat | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size the single Rocket.Chat pod, see why it must stay one replica, choose VPA vs HPA, and resize the running pod | 30 min | Yes (more pods) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Shape the Kubernetes Service (ports, affinity), the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking traffic | 30 min | No | Service mesh needs ASM (not available in RAD-managed projects) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Inspect the persistent disk the embedded MongoDB already runs on, **prove** persistence with a write–restart–read, and learn why the PVC must never be switched off | 35 min | Yes (a 10 GiB disk per pod) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | Keep the app available during node upgrades with a PodDisruptionBudget and spread replicas across zones | 20 min | Yes (a second pod) | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Read Rocket.Chat's `/api/info` probes, see why the start-up budget is long, and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Turn on the shared NFS mount (Rocket.Chat does not use it) and learn why MongoDB must never be moved onto it | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it from the (root) Rocket.Chat container, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | See that this group does nothing: the module never injects Redis | 5 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Understand Rocket.Chat's embedded MongoDB and why every Cloud SQL setting in this group is inert | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See how the disk is backed up without a database, and add a disk snapshot or `mongodump` of your own | 20 min | Small (disk snapshot) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | See why custom SQL scripts cannot run on Rocket.Chat | 5 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Inspect the Gateway API load balancer Rocket.Chat already runs behind, move it to your own domain, and control its static IP | 30 min | Yes (global LB + IP, already in the baseline) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of Rocket.Chat with IAP, and see what that does to its mobile and desktop apps | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Rocket.Chat from the RAD platform, reach it over HTTPS, sign in as its first administrator,
  and locate every resource the module provisions in the cluster and the project.
- Prove that the embedded MongoDB keeps its data on a real block disk across pod replacements.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed Kubernetes object, job, bucket or policy back.
- Recognise the settings this module shows but does not use — including every Cloud SQL and Redis
  setting.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Artifact Registry, and shared
  service accounts this module depends on). You do not need to deploy this yourself first — the
  platform automatically detects whether it already exists in the target project and provisions it
  before this module if not (see Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** and **kubectl** installed, plus the `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`); `gcloud auth login` and
  `gcloud auth application-default login` completed.
- **Project Owner** (or equivalent) IAM on the project, so you can read the cluster, Secret Manager
  and Monitoring. `kubectl` needs at least **Kubernetes Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` on your workstation.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="rocketchat"         # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --region="$REGION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # StatefulSet / Service / bucket prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy)
export WL="sts/$SERVICE"                   # the baseline is a StatefulSet; its pod is $SERVICE-0
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

`NS`, `SERVICE` and `PREFIX` are empty until the first deploy has finished; re-run the block after
Task 1. Task 1 adds `HOST` and `URL` (the public HTTPS address). Several labs below were written for
the foundation's generic form and refer to `LB_IP`; on this module the equivalent is the Gateway
address, so Task 1 also sets `LB_IP` to it.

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

What the defaults give you: one Rocket.Chat pod (1 vCPU / 4 GiB, which also holds MongoDB's cache)
in a StatefulSet `$SERVICE` with `min_instance_count = max_instance_count = 1`; a 20 GiB PVC
`data-$SERVICE-0` on `standard-rwo`, mounted at `/data/db` with `fsGroup` 3000; a headless Service;
a Gateway with a reserved global IP, a Google-managed certificate and a `<ip-with-dashes>.nip.io`
HTTPS hostname (`enable_custom_domain = true`); a `gcs-<service>-storage` bucket that nothing mounts
while the PVC is on; and the foundation's backups bucket. There is no Cloud SQL database, no proxy
sidecar, no database jobs, no Redis and no NFS. One secret holds the first administrator's password. The
PodDisruptionBudget is skipped because `max_instance_count` is 1.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Rocket.Chat (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default. If a Rocket.Chat already runs on the same tenant in this project, set `application_name` (Group 3) to something else, such as `rocketchat-lab`, and update `APP` in your shell variables to match. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   Rocket.Chat image with Cloud Build (the MongoDB packages make this build longer than a plain
   image), creates the namespace, the bucket and the StatefulSet with its PVC, and the Gateway. A
   first deploy takes roughly **25–40 minutes**. On a lab project short of SSD quota, set
   `stateful_pvc_storage_class = "rad-hdd-rwo"` (HDD) before you deploy, as the test record did.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources are
   > registered. The platform's create pipeline runs a second, Kubernetes-aware apply automatically;
   > expect two apply phases in the log. A StatefulSet apply can also fail once with *"Missing
   > Resource Identity After Update"* (a provider bug); run **Update** again unchanged.

3. When the deployment shows success, re-run the shell-variable block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace and find the
   public address:

   ```bash
   kubectl get sts,pods,svc,pvc,hpa,pdb -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   export LB_IP="$GW_IP"                                # what the foundation-generic commands call it
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the Service is created as `ClusterIP`
   even though `service_type` defaults to `LoadBalancer`. A fresh Gateway can return `404`/`502`/`503`
   or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the `nip.io` certificate
   typically takes 10–60 minutes to become `ACTIVE`; wait before diagnosing anything.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `project_id` | *(required)* | **No** | Select an existing project on the RAD platform or enter the project ID of an external GCP project. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm Rocket.Chat is up through the Gateway. `/api/info` is both probes' path and the Gateway
   health check's path; it is public and answers with the server version:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/info"     # expect 200
   curl -s "$URL/api/info"; echo                                  # {"version":"6.12.1",...,"success":true}
   ```

   The 200 through both the Service and the Gateway comes from the test record; the response body was not recorded.

   > Until the Gateway and certificate are ready, reach the pod through a port-forward:
   > `kubectl port-forward -n "$NS" svc/"$SERVICE" 3000:80`, then `curl -s http://localhost:3000/api/info`.

2. Check the embedded MongoDB and the URL Rocket.Chat was given:

   ```bash
   kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep cloud-entrypoint
   # Starting embedded MongoDB (replica set rs0)... / Initiating replica set rs0... (first boot only)
   # MongoDB replica set rs0 is PRIMARY. / Starting Rocket.Chat (ROOT_URL=https://<a-b-c-d>.nip.io, PORT=3000)...
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /data/db          # a real block device, ~20G
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- mongosh --quiet --eval 'rs.status().members[0].stateStr'   # PRIMARY
   ```

   `ROOT_URL` comes from the platform-injected `GKE_SERVICE_URL`, which with the Gateway on is the
   `https://…nip.io` address (`$URL`). Rocket.Chat builds links, e-mails and its OAuth callbacks from
   it. Set `ROOT_URL` yourself in `environment_variables` (Lab 5) only for a domain the module does
   not know about.

3. Check the probe path at the pod, the way kubelet calls it (the image has `curl`; `-w` without
   `-L` does not follow redirects):

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3000/api/info
   # 200
   ```

4. **Sign in as the administrator.** There is no setup wizard: at its first start Rocket.Chat creates
   the administrator `admin` (e-mail `admin@example.com`) with a password the module generated. The
   module gives it to Rocket.Chat as `ADMIN_USERNAME`, `ADMIN_EMAIL` and `ADMIN_PASS`; no job is
   involved. The password is in the secret that the output `admin_password_secret` names:

   ```bash
   gcloud secrets versions access latest --project="$PROJECT" --secret="secret-${PREFIX}-${APP}-admin-password"; echo
   ```

   Open `$URL`, sign in, and change the password and the e-mail address under your account. Then post
   a message in `#general`: it is written to MongoDB on the persistent disk. Rocket.Chat reads the
   `ADMIN_*` values only while no administrator exists, so a restart never resets your password. *The
   sign-in was not captured in a test record.*

5. See what else the baseline created:

   ```bash
   gcloud storage buckets list --project="$PROJECT" --format="value(name)" | grep "$SERVICE"   # storage, backups
   gcloud secrets list --project="$PROJECT" --format="value(name)" | grep "$PREFIX-$APP"       # …-admin-password (and …-api-key with enable_api_key)
   kubectl get jobs,cronjobs -n "$NS"                                                         # no jobs; the CronJob …-files-export (Lab 17)
   ```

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
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/api/info" >/dev/null; done`) to see request and CPU panels move.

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

> **Objective:** version Rocket.Chat deliberately, change what operators see without touching any resource name, and see why `enable_api_key` does nothing for Rocket.Chat.

**You will:** pin `application_version` and watch a new build and rollout · set a display name and
find it on the Monitoring dashboard · turn on `enable_api_key` and see what it really injects.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` makes
the Monitoring dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"rocketchat"` | **No** | Application name used in resource naming. Must start with a letter and contain only lowercase letters, numbers, and hyphens (1-20 characters). (e.g., "rocketchat") |
| `application_version` | `"latest"` | Yes | RocketChat Docker image version tag. Use 'latest' for the most recent stable release, or pin to a specific version for reproducible deployments. (e.g., 'latest', 'v1.9.0') |
| `enable_api_key` | `false` | **No** | Generate a random API key and store it in Secret Manager. When true, RocketChat is started with QDRANT__SERVICE__API_KEY so that all REST and gRPC calls require the key. Recommended for any deployment accessible outside the pod/namespace. |
| `description` | see `variables.tf` | Yes | Brief description of the RocketChat deployment's purpose. Populates the GKE workload description and platform documentation. (e.g., 'RocketChat Vector Database for AI applications') |
| `application_display_name` | `"RocketChat Vector Database"` | Yes | Human-readable application name for display purposes. (e.g., "RocketChat Vector Database") |

**What each setting really does in this module.**

- `application_version` is the `rocketchat/rocket.chat` tag the image is built from (the
  `ROCKETCHAT_VERSION` build argument). `latest` is translated to `6.12.1`, so the default is a
  pinned release, not upstream's moving tag. The MongoDB packages added to the image are always the
  6.0 series, whatever version you pick — check a new Rocket.Chat release's supported MongoDB
  versions before you move.
- `application_display_name` and `description` are live: the Rocket.Chat configuration passes them
  to the foundation, and the display name is the Monitoring dashboard's title. Their defaults
  ("RocketChat Vector Database", "…high-performance similarity search for AI applications") were
  copied from another module and describe another product.
- `enable_api_key` creates a `secret-<PREFIX>-<APP>-api-key` secret and injects it into the pod as
  `QDRANT__SERVICE__API_KEY` — a variable **Rocket.Chat does not read**. It protects nothing. Use
  Rocket.Chat's own personal access tokens (**Profile → Personal Access Tokens**) for API access.

#### Step 1 — Configure

```hcl
application_version      = "<a Rocket.Chat release tag>"   # was "latest" (= 6.12.1)
application_display_name = "Lab Rocket.Chat"
```

#### Step 2 — Apply

**Update**. Cloud Build rebuilds the image, then the StatefulSet replaces its pod (it stops before
the new one starts, so there is a short gap); Rocket.Chat migrates its MongoDB data on first start
of a new release. ~15–20 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
gcloud builds list --project="$PROJECT" --region="$REGION" --limit=3 --format="table(id,status,createTime)"
curl -s "$URL/api/info"; echo                                            # the new version
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Rocket.Chat"
```

Your messages survive: they are in MongoDB on the PVC, which the new pod mounts again. The pods use
`imagePullPolicy: Always` for custom images, so a rebuilt image under a reused tag is still pulled.

#### Explore further

- Set `enable_api_key = true` and apply, then
  `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- printenv QDRANT__SERVICE__API_KEY` prints a
  value, and `curl -s "$URL/api/v1/me"` without a token is still refused by Rocket.Chat itself — the
  key plays no part.

#### Watch out for

- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are embedded in
  every resource name; a change creates a new namespace and a **new, empty PVC** — the old MongoDB
  data is left behind on the old disk.
- Rocket.Chat's data migrations do not run backwards. Take a `mongodump` (Lab 17) before changing
  the version.
- A version bump rebuilds the image; if the build fails the workload keeps the previous image.

#### Revert

```hcl
application_version      = "latest"
application_display_name = "RocketChat Vector Database"
enable_api_key           = false
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Control how many pods run and how big they are, choose between horizontal (HPA) and vertical (VPA) autoscaling, and learn which runtime settings are applied only when the workload is created.

**You will:** see why the pod count stays at one · lengthen the load-balancer timeout · resize the running pod · see the plan refuse VPA with a minimum above 1.
**Time:** 30 min · **Cost:** each extra pod is billed for its requested CPU/memory (Autopilot bills requests) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Set to true to deploy the application infrastructure. When false, only shared resources (secrets, storage, IAM) are created without deploying the actual GKE workload. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enable Vertical Pod Autoscaling (VPA). When enabled, HPA based on CPU/Memory is disabled to avoid conflicts. VPA automatically optimizes resource requests. (e.g., false) |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas to keep running at all times. For RocketChat, set to at least 1 to avoid cold starts during index loading. Must be less than or equal to max_instance_count. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas allowed to run concurrently. For RocketChat without distributed mode, 1 is typical. Must be greater than or equal to min_instance_count. (e.g., 1, 3) |
| `timeout_seconds` | `300` | Yes | Request timeout in seconds (0-3600). Maximum time a request can take. (e.g., 300) |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod. RocketChat does not use Cloud SQL — this should remain false unless you are running a custom sidecar alongside RocketChat. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the RocketChat container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits and improve pull reliability in production environments. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. (e.g., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Kubernetes Service resource. (e.g., &#123; category = "production", tier = "database" }) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Yes | Cloud SQL Auth Proxy image tag. Not applicable — RocketChat has no Cloud SQL database. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to the RocketChat container. (e.g., '1000m', '2000m') |
| `memory_limit` | `"4Gi"` | Yes | Memory limit allocated to the RocketChat container. RocketChat loads vector indexes into memory; size this based on your collections. (e.g., '1Gi', '4Gi') |

**Module-specific notes.**

- `cpu_limit` and `memory_limit` are the live size settings; they reach the pod through the
  Rocket.Chat configuration, and the foundation's `container_resources` (a platform-wiring variable
  here) is ignored. The 4 GiB default is shared by Rocket.Chat **and** MongoDB in one container; do
  not lower it without measuring.
- **Keep one replica.** Each replica of the StatefulSet starts its **own** embedded MongoDB on its
  **own** PVC, so a second pod is a second, empty Rocket.Chat with its own data behind the same
  address — users would see different messages depending on which pod answered. That is why
  `min_instance_count` and `max_instance_count` both default to 1. The step below therefore changes
  only the size and the timeout.
- `timeout_seconds` is the Gateway's backend timeout. Rocket.Chat's browser client keeps a WebSocket
  open; whether a long-lived WebSocket is cut at this timeout was not measured on this module.
- `container_port` is a platform-wiring variable here; Rocket.Chat always listens on 3000.

#### Step 1 — Configure

```hcl
timeout_seconds = 600            # Gateway backend timeout
cpu_limit       = "2000m"        # resizes the pod: it is replaced
memory_limit    = "6Gi"
```

#### Step 2 — Apply

**Update**. The `GCPBackendPolicy` timeout is updated in place and the pod is replaced with the new size (it stops first, so expect a short gap). ~5–10 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 1  MAXPODS 1

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Expected: the backend timeout is 600 and the HPA still pins one pod. The resource columns show the **new** size (`2` CPU / `6Gi`; Autopilot may adjust the numbers a little).

#### Explore further

- **Prove the plan guard:** set `enable_vertical_pod_autoscaling = true` while `min_instance_count = 2`. The update fails at plan with *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Then try `min_instance_count = 1` with VPA on: it applies, `kubectl get vpa -n "$NS"` shows `$SERVICE-vpa`, and `kubectl get hpa -n "$NS"` shows **No resources found**.
- **The disk stays.** A resize replaces the pod but keeps its PVC, so MongoDB's data survives. Do not switch `workload_type`: a Deployment cannot carry the PVC and the plan refuses it.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on the running Service: green apply, no diff, no change.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.
- There is no Cloud SQL connection budget to respect here; the database is in the pod.

#### Revert

```hcl
min_instance_count = 1
max_instance_count = 1
timeout_seconds    = 300
timeout_seconds    = 300
cpu_limit          = "1000m"
memory_limit       = "4Gi"
enable_vertical_pod_autoscaling = false     # if you tried it — this recreates the HPA
```

The HPA scales back to one pod.

---


---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Deliver configuration and secrets to the pod safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** create a Secret Manager secret and inject it as an env var · add plain env vars · watch a value named like a token become a `secretKeyRef` · read the rotation schedule.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Static environment variables for the RocketChat container as key-value pairs. (e.g., &#123; QDRANT__LOG_LEVEL = "INFO" }) |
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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/api/info"   # sentinel replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/api/info / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/api/info
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

Rocket.Chat ignores the `LAB_*` variables; they only show the mechanism. Real Rocket.Chat
settings go in the same maps: `ROOT_URL`, mail settings, and any administration setting as
`OVERWRITE_SETTING_<setting id>`. Some values cannot be overridden here, because the Rocket.Chat
configuration merges its own after yours: `MONGO_DBPATH` (`/data/db`), `ADMIN_USERNAME`, `ADMIN_EMAIL`
and `OVERWRITE_SETTING_Show_Setup_Wizard` (`completed`, so the wizard never opens). `MONGO_URL` is set
by the entrypoint and points at the embedded database whatever you pass.

A pod that is `1/1 Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting.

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

**You will:** switch session affinity · set the grace period and rollout timeout · enable network segmentation and prove Rocket.Chat still serves.
**Time:** 30 min · **Cost:** none · **Prerequisites / external setup:** service mesh requires Cloud Service Mesh on the cluster and is not available in RAD-managed projects; the `prereq_*` CIDRs only apply to an inline cluster (not this lab's foundation path).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. Requires Cloud Service Mesh or Anthos Service Mesh to be installed on the cluster. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. RocketChat is a public-facing team-chat web app (not a database workload) — use 'LoadBalancer' for external access, 'ClusterIP' for internal-only, or 'NodePort'. 'ClusterIP' alone does not make the site internal: also set enable_custom_domain to false, and leave enable_cdn and enable_cloud_armor off. (e.g., 'ClusterIP', 'LoadBalancer', or 'NodePort') |
| `workload_type` | `null` | **No** | Kubernetes workload type. Use 'StatefulSet' (recommended for RocketChat) for stable pod identity and orderly restarts, or 'Deployment' for stateless operation with GCS-backed storage. (e.g., 'Deployment' or 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating. Increase to allow RocketChat to flush in-flight writes. Valid range: 0–3600. (e.g., 60) |
| `enable_network_segmentation` | `false` | **No** | Enable Kubernetes NetworkPolicies for micro-segmentation. (e.g., false) |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy into. Leave empty to auto-discover. (e.g., 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Kubernetes namespace for deployment. Leave empty to auto-generate from application_name and tenant_id. (e.g., 'rocketchat-prod'). An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"None"` | Yes | Session affinity mode for the Kubernetes Service. (e.g., 'None' or 'ClientIP') |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes rollout to complete. (e.g., 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Strategy for choosing target GKE cluster. (e.g., 'primary') Not shown in the form: this setting has no effect; the platform finds the cluster by itself. |
| `prereq_subnet_cidr_override` | `""` | **No** | Override for the inline VPC primary subnet CIDR. |
| `prereq_gke_pod_cidr_override` | `""` | **No** | Override for the inline GKE pod secondary range CIDR. |
| `prereq_gke_service_cidr_override` | `""` | **No** | Override for the inline GKE service secondary range CIDR. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

```hcl
session_affinity                 = "ClientIP"   # pin each client to one pod (one pod here anyway)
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
# http 80->3000/TCP, ClientIP

kubectl get networkpolicy -n "$NS"                                  # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60

kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.terminationGracePeriodSeconds}{" "}{.spec.updateStrategy.type}{"\n"}'   # 45 RollingUpdate (a StatefulSet's field)

# The policy did not cut anything off: external traffic through the Gateway still works
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/info"     # 200
```

MongoDB is inside the pod on `127.0.0.1`, so the policy cannot cut Rocket.Chat off from its
database. Outbound calls Rocket.Chat makes — push-notification gateway, marketplace, cloud
registration, mail — are a different matter; whether the policy allows them was not measured on
this module.

The NetworkPolicy explicitly allows the load balancer and health-check ranges, client traffic on the container port (an L4 load balancer preserves the client IP), DNS, HTTPS to Google APIs, egress to the real Cloud SQL private IP and to the Redis host.

#### Explore further

- `deployment_strategy` applies to a Deployment only. The baseline is a StatefulSet, which replaces its single pod by stopping it first (`stateful_update_strategy`, Lab 7) — the right behaviour for an embedded database that must never have two `mongod` processes on one disk.
- `service_type` has no visible effect while the Gateway is on: the Service is created as `ClusterIP` anyway (Lab 19). Reach it directly with `kubectl port-forward -n "$NS" svc/"$SERVICE" 3000:80`.
- `namespace_name = "lab-shared"` (on a fresh deployment) places the app in a namespace you name; `NS` and `SERVICE` then differ.

#### Watch out for

- Enable segmentation only after mapping the app's real traffic. The module covers DB, Redis, DNS, Google APIs and the LB; anything else (a third-party API on a non-443 port, another namespace) is blocked.
- `configure_service_mesh = true` in a RAD-managed project fails at apply with `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Revert

```hcl
session_affinity                 = "None"
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** see the per-pod block disk the embedded MongoDB runs on, prove it survives a pod replacement, and learn why it must never be switched off.

**You will:** read the StatefulSet, PVC and headless Service the baseline already has · write a
marker and a chat message, delete the pod, and read both back · learn what turning the PVC off
would do.
**Time:** 20 min · **Cost:** none beyond the baseline's 20 GiB disk · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **No** | Enable Persistent Volume Claim for StatefulSet. Defaults TRUE: RocketChat runs an EMBEDDED MongoDB at /data/db, and Mongo on a gcsfuse mount is what got the Cloud Run variant of this app retired. This used to default to null, so out of the box /data/db was a gcsfuse mount and the description recommended a PVC the module did not actually provision. Measured with the old default: Mongo did reach PRIMARY, but Rocket.Chat never finished booting — the startup probe failed 205 times over 47 min and kubelet SIGKILLed the container (exitCode 137, reason "Error", NOT OOMKilled), because gcsfuse is slow for Mongo's many small writes. With a real block PVC the same config reached 1/1 Running with zero restarts and served 200. When true without an explicit workload_type it automatically resolves to StatefulSet. Consider stateful_pvc_storage_class = "rad-hdd-rwo" (HDD): still a real block device, and it avoids the tight regional SSD_TOTAL_GB quota. |
| `stateful_pvc_size` | `"20Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet. Size the PVC to hold all RocketChat collections plus overhead. (e.g., '20Gi', '50Gi') |
| `stateful_pvc_mount_path` | `"/data/db"` | **No** | Filesystem path inside the RocketChat container where the per-pod PVC is mounted. (e.g., '/data/db') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass for the StatefulSet PVCs. 'standard-rwo' (Balanced PD) is the default for GKE Autopilot. Use 'premium-rwo' for higher IOPS. (e.g., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Create a headless service for the StatefulSet to enable stable network identities. (e.g., true) |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created and deleted. 'OrderedReady' is required for safe RocketChat restarts. (e.g., 'OrderedReady' or 'Parallel') |
| `stateful_update_strategy` | `null` | Yes | Update strategy for the StatefulSet. Use 'RollingUpdate' for zero-downtime updates. (e.g., 'RollingUpdate' or 'OnDelete') |
| `stateful_fs_group` | `3000` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. RocketChat runs as UID 1000/GID 2000; fsGroup 3000 (RocketChat Helm chart default) ensures the PVC is group-writable. Set to 0 to leave fsGroup unset. (e.g., 3000) |

**These are Rocket.Chat's defaults: the baseline already runs as a StatefulSet with a PVC.**
`stateful_pvc_enabled = true` with `workload_type` unset resolves to a StatefulSet; the PVC
`data-$SERVICE-0` (20 GiB, `standard-rwo`) is mounted at `/data/db`, MongoDB's data directory, with
`fsGroup` 3000. There is nothing to configure — the lab inspects and proves it.

**Never set `stateful_pvc_enabled = false`.** The Rocket.Chat configuration then mounts the
`gcs-<SERVICE>-storage` bucket at `/data/db` through GCS FUSE instead, which is the configuration
that failed in the test record: MongoDB's small locked writes crawl on FUSE and Rocket.Chat
never finished booting (205 startup-probe failures over 47 minutes). It is also the storage that
corrupted the embedded database on Cloud Run. And the switch itself moves `/data/db` to an empty
bucket, so every message would appear to be gone.

#### Step 1 — Configure

Nothing to change. Optionally, on a lab project short of SSD quota, choose the HDD class **before
the first deploy** — changing it later affects only new PVCs:

```hcl
stateful_pvc_storage_class = "rad-hdd-rwo"   # HDD: keeps SSD_TOTAL_GB quota free
```

#### Step 2 — Apply

None.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; the PVC itself is the test record's.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 20Gi
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 3000
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /data/db          # a real block device

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /data/db/lab7-marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=900s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /data/db/lab7-marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/info"                     # 200: still serving
```

Then open `$URL`: the administrator and the message you posted in Task 2 are still
there, because MongoDB reopened its data on the same disk. On the replacement pod the entrypoint
logs no *Initiating replica set* line — the replica-set configuration was found on the disk.

#### Explore further

- Look at MongoDB's own files: `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /data/db`
  (`WiredTiger*`, `collection-*.wt`, `journal/`). Never edit them by hand.
- Read why a second replica does not help (Lab 4): `min_instance_count = 2` would create
  `$SERVICE-1` with its **own**, empty PVC and its own MongoDB.

#### Watch out for

- `stateful_fs_group` is create-time only on a StatefulSet: changing it later applies green and
  changes nothing. `cpu_limit` and `memory_limit` do reach the running pod (Lab 4).
- Changing `stateful_pvc_storage_class` or `stateful_pvc_size` later affects only new PVCs; the
  existing disk keeps its class and size with no plan diff.
- **PVCs are not deleted with the StatefulSet or the deployment.** That protects your data, and it
  means a leftover disk keeps costing money (Task 6).
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a
  provider bug). Run **Update** again unchanged; it completes. The test record hit this once.

#### Revert

Delete the marker file if you like:
`kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- rm /data/db/lab7-marker.txt`.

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
```

**Only the on/off switch is live on this module.** The quota sizes (`quota_cpu_requests` and the
rest) are platform-wiring variables here and are not passed on, so the quota always uses the
foundation's defaults: 4 CPU requested, 4 CPU limit, `4Gi` memory requested, `8Gi` memory limit, 20
pods, 10 Services, 5 PVCs. Rocket.Chat's single pod sets a 4 GiB memory limit and no separate
request, so its request is also 4 GiB — the whole `requests.memory` allowance. *Read from the code,
not measured.*

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; the running pod is unaffected. ~3 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Expected: `Used` shows the running pod(s) — app plus proxy sidecar — well under `Hard`.

#### Explore further

- Any **additional** pod with a memory request — a Job or CronJob from Lab 11 — is refused with
  `exceeded quota` while Rocket.Chat holds the whole `requests.memory` allowance. Check with
  `kubectl get events -n "$NS" | grep -i quota`.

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

**You will:** run two replicas with a PDB that allows exactly one eviction · learn which PDB values block drains forever · see why Rocket.Chat must go back to one replica.
**Time:** 20 min · **Cost:** a second pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Yes | Minimum pods available during voluntary disruptions. (e.g., '1') |
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget to limit pod unavailability during voluntary disruptions. |

#### Step 1 — Configure

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
```

**On Rocket.Chat this lab is a mechanism exercise only — revert it straight away.** Two replicas
mean two independent Rocket.Chat instances, each with its own embedded MongoDB and PVC (Lab 4).
The topology-spread settings are platform-wiring variables on this module and stay off. The
test record's rotating check of this group passed.

#### Step 2 — Apply

**Update**. A PDB is created (the module skips it while `max_instance_count` is 1) and the HPA scales to 2; `$SERVICE-1` gets its own new PVC. ~5–10 minutes. On a StatefulSet (if you kept Lab 7) you may see the provider's "Missing Resource Identity" error — re-run **Update**.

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
- `pdb_min_available = "1"` on a single replica allows zero disruptions; that is why the module skips the PDB when `max_instance_count` is 1.

#### Revert

```hcl
min_instance_count = 1
max_instance_count = 1
pdb_min_available  = "1"
```

Then delete the second pod's disk, which the scale-down leaves behind:
`kubectl delete pvc "data-$SERVICE-1" -n "$NS"`.

---

### Lab 10 — Observability (Group 10)

> **Objective:** understand Rocket.Chat's probes and why the start-up budget is long, then add synthetic and metric-based monitoring.

**You will:** read the live probes and the Gateway health check · see which probe variables are
live on this module · create an uptime check against the `nip.io` host · add a custom alert
policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Kubernetes liveness probe. Uses /api/info (RocketChat's dedicated liveness endpoint). Example: &#123; enabled = true, type = "HTTP", path = "/api/info", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Kubernetes startup probe. RocketChat exposes /api/info. Example: &#123; enabled = true, type = "HTTP", path = "/api/info", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Monitors service availability. Example: &#123; enabled = true, path = "/api/info", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration. RocketChat exposes /api/info once fully ready to serve requests. Example: &#123; enabled = true, type = "HTTP", path = "/api/info", initial_delay_seconds = 60, timeout_seconds = 5, period_seconds = 15, failure_threshold = 40 }. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration. Uses /api/info (RocketChat's dedicated liveness endpoint). Do not change to /api/info — RocketChat marks itself not-ready while loading large collections, which would cause spurious pod restarts. Example: &#123; enabled = true, type = "HTTP", path = "/api/info", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Which probe settings are live.** `startup_probe` and `liveness_probe` reach the pod through the
Rocket.Chat configuration. `startup_probe_config` and `health_check_config` are **not used** on
this module. `liveness_probe` drives kubelet's liveness *and* readiness probes and, because the
foundation mirrors it into the Gateway's `HealthCheckPolicy`, the load balancer health check as
well; that check needs a **literal 200**. Both defaults probe `/api/info`, which the test
record found HEALTHY behind the Gateway:

- `startup_probe`: HTTP `/api/info`, initial delay 60 s, 5 s timeout, every 10 s, 40 failures —
  about 7½ minutes for MongoDB to start and Rocket.Chat to boot before the container is killed.
- `liveness_probe`: HTTP `/api/info`, initial delay 30 s, 5 s timeout, every 30 s, 3 failures.

`exitCode 137` with reason `Error` and a climbing startup-probe failure count is a **probe kill** —
the signature of the FUSE incident in the test record — not out-of-memory. The
description of `liveness_probe` says "Do not change to /api/info" although its path *is* `/api/info`;
go by the values above.

#### Step 1 — Configure

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/api/info"     # answers 200
  check_interval = "60s"           # note the field name: check_interval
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
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe.httpGet.path}{"  "}{.spec.template.spec.containers[0].startupProbe.failureThreshold}{"\n"}'
# /api/info  40
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'
# requestPath /api/info

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/info   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions.

#### Explore further

- Edit `health_check_config` and apply: the pod's probes and the `HealthCheckPolicy` do not change
  — confirming which variable is live.
- Do **not** experiment by breaking the liveness probe on this module: every restart stops MongoDB
  without a clean shutdown (Task 5) and replays its journal on the next start.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host: a LoadBalancer Service with `reserve_static_ip = true` (probed as `<ip>.nip.io` over HTTP), a custom domain, or the Gateway with `enable_custom_domain = true`. On an ephemeral IP or a ClusterIP service the check is silently skipped.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error and the default is used. Check spelling.
- **Do not shorten the startup probe.** A slow first boot (image pull, MongoDB start, Rocket.Chat's
  own migrations after an upgrade) is normal; a budget that is too short turns it into a restart
  loop.
- `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; the HTTP response
  through the Gateway is the signal.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/api/info" }
alert_policies      = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** add an ordered chain of init Jobs (Rocket.Chat has none of its own) · add a CronJob and run it on demand · add an `nginx` sibling and call it from inside the app container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes jobs for initialization tasks. RocketChat requires no default initialization; only provide jobs for custom data loading or migration tasks. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | List of CronJobs to deploy alongside RocketChat (e.g., for collection snapshots or maintenance tasks). |
| `additional_services` | `[]` | **No** | List of additional Kubernetes services to deploy alongside RocketChat (e.g., sidecars, helper services). Removing an entry that has a persistent_volume deletes that disk with its data. |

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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'curl -s -o /dev/null -w "%{http_code}\n" "$NGINX_URL"'
# 200
```

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Rocket.Chat ships no init jobs, so your list is the whole list.
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods count towards a ResourceQuota (Lab 8) and are billed like any pod. Rocket.Chat itself makes no use of `NGINX_URL`; it only shows the mechanism.
- Jobs and sibling pods cannot reach the embedded MongoDB: it listens on `127.0.0.1` inside the
  Rocket.Chat pod only. Talk to Rocket.Chat through its REST API instead.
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
enable_binary_authorization = true            # evaluation mode stays ALWAYS_ALLOW: not exposed on this module
```

#### Step 2 — Apply

**Update** (the form warns: not update-safe). Expect the attestor, note and KMS signing key to be created or reused, and the image to be signed. The project policy stays as it is. ~5–8 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$REGION" --project="$PROJECT" \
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

> **Objective:** mount the shared NFS share into the pod, prove files on it survive a pod replacement, and understand why MongoDB must stay off it.

**You will:** turn NFS on at a path of your choosing · write, replace the pod, read back · learn why
the share is no place for `/data/db`.
**Time:** 20 min · **Cost:** none (the share belongs to Services_GCP) · **Prerequisites / external setup:** the Services_GCP NFS server.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod as a shared persistent volume. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**Rocket.Chat does not use the share.** Its data is in the embedded MongoDB on the PVC (Lab 7), and
the Rocket.Chat configuration writes nothing under `nfs_mount_path`; `enable_nfs` defaults to
`false`. Turning it on only gives the pod a shared directory — the marker file below is yours.
Redis is never injected on this module (Lab 15), so the share does not carry a Redis broker either.

**Never point `stateful_pvc_mount_path` or `MONGO_DBPATH` at the NFS share.** MongoDB's WiredTiger
engine depends on file locking that network storage does not provide reliably — the same class of
failure that retired the Cloud Run variant on GCS FUSE.

#### Step 1 — Configure

```hcl
enable_nfs     = true
nfs_mount_path = "/srv/shared"        # any path except /data/db; Rocket.Chat does not read it
```

#### Step 2 — Apply

**Update** (warning: `enable_nfs` is not update-safe). The StatefulSet's pod template gains the NFS
volume and the pod is replaced. ~5–10 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /srv/shared /data/db     # NFS share + the block PVC
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=900s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /srv/shared/marker.txt     # lab13-marker
```

#### Explore further

- Try `nfs_mount_path = "/data/db"`: the plan fails — *"A container cannot mount two volumes at one path."*

#### Watch out for

- The share is shared by every app in the tenant that mounts it; keep application data on the PVC.

#### Revert

```hcl
enable_nfs     = false
nfs_mount_path = "/mnt/nfs"
```

The marker file stays on the share after the mount is removed.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an application bucket, mount it into the pod with the GCS Fuse CSI driver, write to it from the Rocket.Chat container, and encrypt it with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` · write a file from the pod and find it in the bucket · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | Cloud Storage buckets to create in addition to the RocketChat storage bucket. |
| `gcs_volumes` | `[]` | **No** | GCS FUSE volume mounts via CSI driver. The RocketChat storage bucket is automatically added; use this for additional volumes. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring and storage encryption key. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption of container images in Artifact Registry. |
| `max_images_to_retain` | `7` | Yes | Maximum number of recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | Automatically delete untagged container images from Artifact Registry. (e.g., true)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which container images are eligible for deletion. Set to 0 to disable. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

**Rocket.Chat does not read or write these buckets.** The Rocket.Chat configuration always creates
a `gcs-<SERVICE>-storage` bucket, but mounts it (at `/data/db`) only when the PVC is switched off —
which you must not do (Lab 7) — so with the defaults it sits empty. File uploads in Rocket.Chat go
to its default store (GridFS, inside MongoDB on the PVC) unless you configure Rocket.Chat's own
Google Cloud Storage file-upload setting in its administration UI; that path was not exercised on
this module. Buckets and mounts you add here are for your own use. The custom image switches to
`root` to install MongoDB and never switches back, so the Rocket.Chat container runs as root.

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
  # mount_options REPLACES the defaults, so restate them. This image runs as root
  # (see below), so no uid/gid options are needed to write
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s"]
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

- Run `id` in the container (`kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- id`): `uid=0(root)`, which is why the write works without uid/gid options. On an image that runs as a non-root user the GKE Fuse driver does not default to a writable owner.
- Upload a file from your shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) and list it from the pod after the stat cache expires (60 s).
- Note the backup bucket `gcs-$SERVICE-backups` (Lab 17) is created regardless of `storage_buckets`.

#### Watch out for

- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an entry deletes the bucket **with its contents**.
- Your `gcs_volumes` entries are added to the module's own volumes, matched by `name`; only an entry with the same name replaces one of them.
- `mount_options` replaces the default list — always restate `implicit-dirs` and the cache TTLs.
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a Services_GCP foundation, whose shared registry owns its own policy.
- A GCS mount path must not equal the PVC mount path (plan-time check).

#### Revert

```hcl
gcs_volumes            = []
storage_buckets        = []        # the default; DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** see that the module never injects Redis for Rocket.Chat, so this group does nothing.

**You will:** confirm there are no `REDIS_*` variables in the pod · learn why `redis_auth` is inert here.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `redis_auth` | `""` | Yes | Redis authentication password. Not applicable to RocketChat. Forwarded to foundation module for compatibility. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**What applies here.** Rocket.Chat keeps everything in MongoDB and does not use Redis. The wrapper
passes `enable_redis = false` to the foundation unconditionally, and `enable_redis`, `redis_host`
and `redis_port` are platform-wiring variables on this module, so the only field left on the form,
`redis_auth`, has nothing to authenticate: setting it changes nothing.

#### Step 1 — Configure

Nothing to change.

#### Step 2 — Apply

None.

#### Step 3 — Verify

*Code only: the pin is read from `RocketChat_GKE/main.tf`. The Redis injection itself is verified on `App_GKE`.*

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep -c '^REDIS_'   # 0
```

#### Watch out for

- A value in `redis_auth` is stored in the deployment's settings but never reaches a resource.

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** understand Rocket.Chat's embedded MongoDB and why every Cloud SQL setting in this group does nothing.

**You will:** confirm there is no Cloud SQL database, user or proxy · learn why every field in this
group is inert on Rocket.Chat · see that the foundation's guards do not protect you here.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not referenced — RocketChat has no SQL database. Forwarded to foundation for compatibility. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_mysql_plugins` | `false` | Yes | Enable MySQL plugins. Not referenced — RocketChat has no SQL database. (e.g., false) |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. Not referenced — RocketChat has no SQL database. |
| `enable_auto_password_rotation` | `false` | Yes | Enable automated database password rotation. Not applicable — RocketChat has no SQL database. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a database password rotation event. Not applicable — RocketChat has no SQL database. |
| `db_password_env_var_name` | `""` | Yes | Additional env var to expose the database password. Not applicable — RocketChat has no SQL database. |
| `db_name` | `"rocketchatdb"` | Yes | Not referenced — RocketChat has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"rocketchatuser"` | Yes | Not referenced — RocketChat has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What applies here.** Rocket.Chat's database is the embedded MongoDB in its own container, and the
Rocket.Chat configuration sets the foundation's database type to `NONE`. The foundation therefore
creates no Cloud SQL database, no user, no password secret, no proxy sidecar and no database jobs.
Every field in this group — `db_name` (`rocketchatdb`), `db_user` (`rocketchatuser`),
`database_password_length`, the MySQL plugin pair, rotation and the `db_*_env_var_name` aliases —
has nothing to act on. The wrapper forwards `db_name` and `db_user` to the foundation, but only as
names for a database that is never created.

#### Step 1 — Configure

Nothing to change. Do **not** turn on `enable_auto_password_rotation` (or, in Group 4,
`enable_cloudsql_volume`) to see a plan error: on other "no database" modules the foundation refuses
them at plan time, but this wrapper does not pass `database_type` to the foundation, so those checks
compare against the foundation's own default (`POSTGRES`) and do not fire. `enable_cloudsql_volume
= true` would add a Cloud SQL proxy sidecar with no database to connect to.

#### Step 2 — Apply

None.

#### Step 3 — Verify

*The "no database" path is verified on Homepage_GKE (2026-11-18 representative run).*

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # rocketchat only — no cloud-sql-proxy
kubectl get jobs -n "$NS"                                                                          # no db-* jobs
gcloud secrets list --project="$PROJECT" --format="value(name)" | grep -i "$PREFIX" | grep -c db-password   # 0
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- mongosh --quiet --eval 'db.getMongo().getDBNames()'   # includes rocketchat
```

#### Watch out for

- The settings are accepted and stored but do nothing. Ignore this group on Rocket.Chat.
- The embedded MongoDB has no password and listens on `127.0.0.1` only; it is reachable from inside
  the Rocket.Chat container and nowhere else.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** see how the foundation backs up Rocket.Chat without a Cloud SQL database (a scheduled archive of its disk), and add a `mongodump` or a disk snapshot of your own.

**You will:** confirm the `files-export` CronJob · set how long its archives are kept · snapshot
the disk · see how to take a `mongodump`.
**Time:** 20 min · **Cost:** a disk snapshot (pennies per GB-month) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule for automated backups (e.g., '0 2 * * *' for daily at 2am). Leave empty to disable. |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Enable automatic import of a backup during deployment. (e.g., false) |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_format` | `"tar"` | Yes | Backup file format. (e.g., 'tar') |
| `backup_file` | `"backup.tar"` | Yes | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

**What applies here.** Rocket.Chat has no Cloud SQL database, so the foundation creates no
`db-export` CronJob. A site without one gets the CronJob `$SERVICE-files-export` instead, on
`backup_schedule`. Its pod takes a snapshot of the disk `data-$SERVICE-0`, makes a temporary disk
from it and starts the job `$SERVICE-files-archive`, which reads that disk read-only and writes
`backups/backup-<time>.tar.gz` to `gcs-$SERVICE-backups`; snapshot, temporary disk and job are
removed afterwards, and the running application is not touched. The archive holds the files of
`/data/db` as they were at the moment of the snapshot, as after a power cut: MongoDB's data files,
not a dump made by MongoDB. The `storage` bucket is copied to `files/storage/`.
`backup_retention_days` is applied by that job: after a new archive is complete it removes its own
archives older than the value and keeps the newest three. It is not a bucket lifecycle rule.

`enable_backup_import = true` restores such an archive, and only into a **new** site: deploy it
with `deploy_application = false`, copy the archive (and `files/`) into its backups bucket, then
set `deploy_application = true`, `enable_backup_import = true` and
`backup_file = "backups/backup-<time>.tar.gz"`. The pod gets a first step `files-import` that runs
before the application, never unpacks over files and does its work once. Do not enable it on a
running site: the step stops with an error when the disk already holds files, and the pod does not
start. *(Code only: read from `App_GKE/files_backup.tf`; neither the backup nor a restore of
MongoDB's files was run on this module.)*

#### Step 1 — Configure

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
```

#### Step 2 — Apply

**Update**. Only the backup job's retention setting changes; the workload is not touched. ~2 minutes.

#### Step 3 — Verify

*Read from the foundation's code; this step was not run on this module.*

```bash
kubectl get cronjobs -n "$NS"                                                        # …-files-export, no …-db-export
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

**A copy of your own.** Apart from the scheduled backup, you can snapshot the PVC's disk yourself,
which needs nothing extra:

```bash
PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
gcloud compute snapshots create "rocketchat-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
  --source-disk-zone="$ZONE" --project="$PROJECT"
gcloud compute snapshots list --project="$PROJECT" --filter="name~rocketchat-lab"
```

A disk snapshot of a running MongoDB is crash-consistent; MongoDB recovers from its journal. For a
clean copy, stop it first (`kubectl scale sts "$SERVICE" -n "$NS" --replicas=0`), snapshot, then
scale back to 1. *Code only: none of this was run on this module.*

#### Explore further

- **A logical dump.** The Dockerfile installs `mongodb-org-server` and `mongodb-mongosh` only, so
  `mongodump` is not in the image. `kubectl port-forward` connects to the pod's own loopback, so
  from a workstation with the MongoDB database tools installed you can run
  `kubectl port-forward -n "$NS" pod/"$SERVICE-0" 27017:27017` and, in another shell,
  `mongodump --uri="mongodb://127.0.0.1:27017/rocketchat?directConnection=true" --archive=rocketchat.archive --gzip`,
  then copy the archive to `gs://gcs-$SERVICE-backups/`. *Not run on this module.*

#### Watch out for

- The backups bucket is deleted with the deployment, and the archives in it with it. Copy one
  elsewhere if you want to keep it.
- Disk snapshots are **not** deleted with the deployment — delete them yourself (Task 6).
- A manual `kubectl scale` is undone by the next **Update**, which restores one replica.

#### Revert

```hcl
backup_retention_days = 7
```

---

### Lab 18 — Custom SQL Scripts (Group 18)

> **Objective:** see why custom SQL scripts cannot run on Rocket.Chat.

**You will:** learn why every field in this group is inert on Rocket.Chat.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Enable execution of custom SQL scripts from GCS during initialization. Not applicable to RocketChat (no SQL database). (e.g., false) |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket name containing custom SQL scripts. Not applicable to RocketChat. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix in GCS bucket for SQL scripts. Not applicable to RocketChat. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as database root user. Not applicable to RocketChat. (e.g., false) |

**What applies here.** The custom-SQL job runs `.sql` files against the app's Cloud SQL database.
Rocket.Chat has none — its MongoDB is not a SQL database — so the foundation creates no job whatever
these fields say. Do not enable it to see an error: the foundation's "not NONE" guard does not fire
on this module (Lab 16). *(Code only.)*

#### Step 1 — Configure

Nothing to change. To change Rocket.Chat's data, use its administration UI or REST API.

#### Step 2 — Apply

None.

#### Step 3 — Verify

*The "no database" path is verified on Homepage_GKE (2026-11-18 representative run).*

```bash
kubectl get jobs -n "$NS" | grep -c custom-sql      # 0
```

#### Watch out for

- Never edit files under `/data/db` by hand; go through Rocket.Chat.

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** understand the Gateway API load balancer Rocket.Chat already runs behind, move it to your own domain if you have one, and control its static IP.

**You will:** inspect the Gateway, certificate and health check the baseline created · optionally
switch to your own domain and point Rocket.Chat's `ROOT_URL` at it · learn what renaming the static
IP does.
**Time:** 30 min · **Cost:** a global external Application Load Balancer and a global static IP —
already part of the baseline · **Prerequisites / external setup:** none for `nip.io`; a domain and
the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes. The 'nfsserver' tag is required when enable_nfs is true. (e.g., ['allow-ingress', 'nfsserver']) Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Enable custom domain configuration via Kubernetes Gateway API with SSL certificates. (e.g., false) |
| `application_domains` | `[]` | **No** | List of custom domains for the application (e.g., ['rocketchat.example.com']). |
| `reserve_static_ip` | `true` | Yes | Reserve a static external IP. Recommended for production. |
| `static_ip_name` | `""` | **No** | Name for the reserved static IP. Leave empty to auto-generate. |
| `gateway_backend_stage` | `"dev"` | Yes | Cloud Deploy stage whose Service the Gateway HTTPRoute targets. Only relevant when enable_cloud_deploy is true. (e.g., 'dev') |

#### Step 1 — Configure

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

**These are Rocket.Chat's defaults: the baseline already runs behind the Gateway** (Task 1, step 3),
so applying them changes nothing. Use this lab to inspect the Gateway, then either move it to your
own domain (`application_domains = ["chat.example.com"]`, then an `A` record pointing at the Gateway
IP) or, under *Explore further*, switch it off. With a domain set, the platform's service URL — and
so Rocket.Chat's `ROOT_URL` — becomes `https://chat.example.com` on the next pod start.

#### Step 2 — Apply

Only if you set a domain: **Update** (warning: `enable_custom_domain` is not update-safe). The
Gateway `$PREFIX-gateway`, HTTPRoute, `HealthCheckPolicy`, `GCPBackendPolicy` and global IP
`$SERVICE-gateway-ip` already exist; a certificate for your domain is added and the pod restarts.
~10 minutes, then up to an hour for the certificate.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE

# The Gateway health check mirrors liveness_probe (Lab 10)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/info

curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/info"   # 200
kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" | grep "Starting Rocket.Chat"   # ROOT_URL=https://<a-b-c-d>.nip.io
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window. The test record saw exactly this: a 503 after the StatefulSet was recreated, which cleared once the backend went HEALTHY.

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` shows `ClusterIP`
  with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as
  `ClusterIP`, so nothing reaches the pod around IAP or Cloud Armor. `NodePort` is not converted
  and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- **Switch the Gateway off** with `enable_custom_domain = false`: the Service becomes a real
  `LoadBalancer` with its own plain-HTTP IP, and `ROOT_URL` follows the new `http://<ip>` address on
  the next pod start. Rocket.Chat then serves passwords over HTTP; keep the Gateway.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway
  — new IP, new `nip.io` host, new certificate, and a new `ROOT_URL`.

#### Watch out for

- Changing the public address moves `ROOT_URL` with it. Rocket.Chat's mobile and desktop apps, invitation links and any OAuth or webhook integrations configured with the old address must be updated by hand. Rocket.Chat also stores a **Site URL** setting of its own; check **Administration → Settings → General** after a move.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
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

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you reach Rocket.Chat's own login page. A user not on the list sees an IAP access-denied page.

#### Explore further

- **IAP blocks Rocket.Chat's mobile and desktop apps, incoming webhooks and push callbacks**, which cannot complete a Google browser sign-in. IAP suits a browser-only, internal Rocket.Chat. *Not measured on this module.*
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

`curl` to `https://$HOST/api/info` returns 200 again. Delete the OAuth client in the Console if you no longer need it.

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor (which activates the Gateway with a `nip.io` certificate even without Lab 19) · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
**Time:** 35 min (rule propagation ~5–10 min) · **Cost:** a Cloud Armor policy (monthly + per-rule charges) and the global load balancer · **Prerequisites / external setup:** none.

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

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/info"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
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

The policy is detached and deleted. The Gateway stays, because `enable_custom_domain` is on in the baseline.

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

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$URL/api/info" >/dev/null     # generate some traffic, or wait a few minutes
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

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; a new image builds and the StatefulSet replaces its pod (it stops first, so expect a short gap).

4. **Restart pods** to pick up rotated secrets or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # init jobs, files-export, your cron jobs
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Look inside the embedded MongoDB** — it is reachable only from inside the container:

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- mongosh --quiet --eval 'rs.status().members[0].stateStr'   # PRIMARY
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- mongosh --quiet rocketchat --eval 'db.stats().dataSize'
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /data/db                                              # disk headroom
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$SERVICE-0" -c "$APP" --tail=50      # entrypoint and Rocket.Chat output
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- tail -20 /tmp/mongod.log   # MongoDB's own log (not in Cloud Logging)
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="rocketchat"` for the app only, or `severity>=ERROR` for failures.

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
- **Rocket.Chat never becomes Ready:** read the entrypoint lines in the pod log (Task 2, step 2). Stuck before *rs0 is PRIMARY* means MongoDB did not start — read `/tmp/mongod.log` (Task 4) and check `/data/db` is the block PVC (`df -h /data/db`), not a FUSE mount. Past it, Rocket.Chat itself is booting; the startup probe allows about 7½ minutes.
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. A Job that hits `job_active_deadline_seconds` reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (Lab 8; Rocket.Chat's pod uses the whole default memory-request allowance), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **No external IP / `<pending>`:** `kubectl describe svc "$SERVICE" -n "$NS"`; an address quota (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) is exhausted — free unused addresses (`gcloud compute addresses list --filter="status=RESERVED"`).
- **Gateway returns 503 / 404 / no TLS:** wait 5–15 minutes after `PROGRAMMED` and up to an hour for the certificate. If it persists, test the health path at the pod — the Gateway health check needs a literal `200`, while kubelet accepts redirects. `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; trust the HTTP response through the LB.
- **A setting "applied" but nothing changed:** check the lab's *Watch out for* — `enable_api_key`, every Redis and Cloud SQL setting (Labs 15–18), `stateful_fs_group`, `service_annotations`/`service_labels` (create-time only), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, the registry retention settings (inert on a foundation), and misspelt object keys (dropped silently).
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

### Rocket.Chat-specific notes for Tasks 3–6

- **Day 2 — keep exactly one replica.** Each replica is an independent Rocket.Chat with its own
  MongoDB and disk (Lab 4). There is no supported way to scale this module out.
- **Day 2 — watch the disk.** All messages and, by default, all uploaded files (GridFS) live on the
  20 GiB PVC. Check `df -h /data/db` (Task 3, step 6); a full disk stops MongoDB. Growing the PVC
  is a Kubernetes operation on the existing claim — `stateful_pvc_size` affects only new PVCs.
- **Day 2 — back up before every upgrade.** Take a disk snapshot (Lab 17) before changing
  `application_version`; Rocket.Chat's data migrations do not run backwards.
- **Troubleshoot — `exitCode 137` and a climbing startup-probe failure count.** A probe kill, not
  out-of-memory: MongoDB or Rocket.Chat is too slow to start. The test record saw exactly this
  when `/data/db` was on GCS FUSE; confirm `stateful_pvc_enabled = true`.
- **Troubleshoot — every restart is an unclean MongoDB shutdown.** The entrypoint starts `mongod`
  in the background and then replaces itself with Rocket.Chat, so on pod termination nothing stops
  MongoDB cleanly; it is killed with the container and replays its journal on the next start. Expect
  `mongod.log` to show recovery after each restart. *Read from the entrypoint, not measured.*
- **Troubleshoot — the administrator's password does not work.** The secret holds the *first* password.
  A site made before the module created the administrator keeps the one its first visitor made in the
  setup wizard; `admin` is only made while no administrator exists.
- **Troubleshoot — links or logins point at the wrong host.** `ROOT_URL` comes from the service URL
  at pod start (Lab 19); restart the pod after an address change and check Rocket.Chat's own Site
  URL setting.
- **Tear-down.** Deleting the deployment deletes the namespace, but **PVCs and disk snapshots
  outlive it**: `kubectl get pvc -A | grep "$SERVICE"` before the delete, and
  `gcloud compute disks list --filter="name~pvc"` / `gcloud compute snapshots list --filter="name~rocketchat-lab"`
  after it. Deleting the disk deletes every message permanently.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | The description of the module. (e.g., "RocketChat GKE: Deploy RocketChat high-performance vector database on GKE Autopilot.") |
| `module_documentation` | see `variables.tf` | **No** | The URL to the module documentation. |
| `module_dependency` | `["Services_GCP"]` | **No** | Specify the names of the modules this module depends on in the order in which they should be deployed. (e.g., ["Services_GCP"]) |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Specify the module services. |
| `credit_cost` | `110` | **No** | Specify the module cost. (e.g., 50) |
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
| `container_port` | `3000` | Yes | TCP port that the RocketChat container listens on. For RocketChat this is always 6333 (set via RocketChat_Common); this variable is not forwarded to App_GKE and has no effect. |
| `container_resources` | see `variables.tf` | Yes | CPU/Memory limits for the RocketChat container. When set, overrides cpu_limit and memory_limit. Example: &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_build_config` | see `variables.tf` | Yes | Build Config. Not referenced — setting this variable has no effect on deployment in this application module. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Cloud SQL Auth Proxy socket mount path. Not referenced — RocketChat has no Cloud SQL database. |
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
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Not referenced — RocketChat has no SQL database; the database_type is fixed to NONE by RocketChat_Common. |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance. Not referenced — RocketChat has no SQL database. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance. Not referenced — RocketChat has no SQL database. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR range for the inline GKE subnet. Not referenced — setting this variable has no effect on deployment in this application module. |
| `application_database_name` | `"rocketchatdb"` | Yes | Database name for Cloud SQL. Not referenced — RocketChat has no SQL database. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"rocketchatuser"` | Yes | Database user for Cloud SQL. Not referenced — RocketChat has no SQL database. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `enable_postgres_extensions` | `false` | Yes | Enable PostgreSQL extensions. Not referenced — RocketChat has no SQL database. |
| `postgres_extensions` | `[]` | Yes | PostgreSQL extensions to install. Not referenced — RocketChat has no SQL database. |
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
| Lab 3 — Application Identity | Pin Rocket.Chat's version, rename what operators see, and see why `enable_api_key` does nothing for Rocket.Chat |
| Lab 4 — Runtime & Scaling | Size the single Rocket.Chat pod, see why it must stay one replica, choose VPA vs HPA, and resize the running pod |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend Config | Shape the Kubernetes Service (ports, affinity), the rollout strategy and grace period, and lock the namespace down with a NetworkPolicy without breaking traffic |
| Lab 7 — StatefulSet / PVC | Inspect the persistent disk the embedded MongoDB already runs on, **prove** persistence with a write–restart–read, and learn why the PVC must never be switched off |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work |
| Lab 9 — Reliability | Keep the app available during node upgrades with a PodDisruptionBudget and spread replicas across zones |
| Lab 10 — Observability | Read Rocket.Chat's `/api/info` probes, see why the start-up budget is long, and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Turn on the shared NFS mount (Rocket.Chat does not use it) and learn why MongoDB must never be moved onto it |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it from the (root) Rocket.Chat container, and encrypt it with CMEK |
| Lab 15 — Redis Cache | See that this group does nothing: the module never injects Redis |
| Lab 16 — Database Backend | Understand Rocket.Chat's embedded MongoDB and why every Cloud SQL setting in this group is inert |
| Lab 17 — Backup & Maintenance | See how the disk is backed up without a database, and add a disk snapshot or `mongodump` of your own |
| Lab 18 — Custom SQL Scripts | See why custom SQL scripts cannot run on Rocket.Chat |
| Lab 19 — Access & Networking | Inspect the Gateway API load balancer Rocket.Chat already runs behind, move it to your own domain, and control its static IP |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of Rocket.Chat with IAP, and see what that does to its mobile and desktop apps |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
