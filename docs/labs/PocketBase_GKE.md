---
title: "PocketBase on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy PocketBase on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# PocketBase on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/PocketBase_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 30–45 minutes, most of it waiting for the image
build, the first deploy and the Gateway certificate; each feature lab 5–40 minutes; every lab end
to end about 7 hours.

PocketBase is an open-source backend in a single Go binary: an embedded SQLite database, a REST
and realtime API, built-in user authentication, file storage and an admin dashboard. The
**PocketBase on GKE Autopilot** module runs the `ghcr.io/muchobien/pocketbase` image, which starts
`pocketbase serve` on **port 8090** with its data directory at **`/pb_data`**. The module builds a
thin wrapper image with Cloud Build (`FROM ghcr.io/muchobien/pocketbase:<POCKETBASE_VERSION>`; the
default `application_version = "latest"` is turned into the pinned tag `0.22.21`) and runs it as a
single-replica **StatefulSet** on the shared GKE Autopilot cluster, with a 20 GiB persistent disk
(PVC) mounted at `/pb_data` — where PocketBase keeps its SQLite database, uploaded files and
settings. There is **no Cloud SQL database** (`database_type = "NONE"`), no Cloud SQL proxy
sidecar and no initialisation job. Its one Secret Manager secret holds the generated first password
of the administrator `admin@example.com`, which the container creates before the site is public;
every API credential is issued and stored by PocketBase
inside its own database. The app is published through a Gateway with a Google-managed certificate
on a `<a-b-c-d>.nip.io` hostname. It is a thin wrapper: the PocketBase-specific pieces (the
wrapper Dockerfile, port, data path, probes on `/api/health`, and a `gcs-<service>-storage` bucket)
come from the shared PocketBase application configuration, and everything else — networking,
jobs, security and monitoring — comes from the App_GKE foundation.

This lab is about operating the **GKE module and the Google Cloud platform**, not PocketBase's
collections and rules. It is many labs in one: everyone deploys and verifies a baseline, then you
pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  signing in as the PocketBase administrator. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Two groups (database, custom SQL) have
  nothing to act on because there is no Cloud SQL database; their labs explain why and show the
  guards.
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
| Task 1 | 1 | Deploy PocketBase with defaults, sign in as the administrator, and find every resource it created | 30–45 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size the PocketBase pod, see why it must stay at one replica, and learn which runtime settings take effect only at creation | 20 min | Yes (larger pod) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Lock the namespace down with a NetworkPolicy, prove PocketBase still serves through the Gateway, and tune shutdown and rollout timing | 25 min | No | Service mesh needs ASM (not available in RAD-managed projects) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Read the StatefulSet and `/pb_data` disk the baseline already has, and **prove** PocketBase's data survives a pod replacement | 25 min | No (the baseline disk) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota, and see that only the on/off switch is wired on this module | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why a single-replica PocketBase gets no PodDisruptionBudget, and why a second replica is not a spare | 15 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Mount the shared NFS share, prove files survive a restart, and see why PocketBase's SQLite must never live there | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | See that Redis is hardwired off in this wrapper, and why PocketBase has no use for it | 10 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Understand PocketBase's "no Cloud SQL" configuration, and why the foundation's database guards do not fire on this module | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See how the scheduled files backup covers this site without a database, and how to protect `/pb_data` with a snapshot of your own | 15 min | No | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | See why custom SQL scripts are accepted and do nothing on PocketBase, which has no Cloud SQL database | 5 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Read back the Gateway API load balancer PocketBase is published through by default, its `nip.io` certificate and health check, and add your own domain | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of the app with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy PocketBase from the RAD platform, sign in as its administrator, and locate every
  resource it provisions in the cluster and the project.
- Prove that PocketBase's SQLite database lives on its persistent disk and survives a pod
  replacement.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket, secret or policy back.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Artifact Registry,
  and shared service accounts this module depends on). You do not need to deploy
  this yourself first — the platform automatically detects whether it already
  exists in the target project and provisions it before this module if not (see
  Task 1).
- A Google Cloud project with **billing enabled**, and regional `SSD_TOTAL_GB` quota for one
  20 GiB `standard-rwo` disk (or set `stateful_pvc_storage_class = "rad-hdd-rwo"` before the first
  deploy to use HDD, as the baseline run did).
- **gcloud CLI** and **kubectl** installed, plus the `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`); `gcloud auth login` and
  `gcloud auth application-default login` completed.
- **Project Owner** (or equivalent) IAM on the project, so you can read the cluster, Secret
  Manager and Monitoring. `kubectl` needs at least **Kubernetes Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` and `python3` on your workstation.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="pocketbase"         # application_name (Group 3) — change if you chose another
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
export WL="sts/$SERVICE"                   # PocketBase runs as a StatefulSet (the PVC is on by default)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"
```

Run the derived-name block again after Task 1, once the namespace exists. Two more variables come
from the running deployment and are set in Task 1: `HOST` (the public HTTPS hostname) and `URL`.

## How to change settings in the feature labs

- **The Update flow.** Open the deployment from the **Deployments** page, click **Update**, tick **Enable advanced mode** so every group is shown, change only the settings the lab names, then submit. The platform re-plans and applies the module against the same deployment. The HCL snippets in each lab show the values to enter; each line maps to one form field with the same name.
- **Update-safe vs not.** Each lab's settings table has an **Update-safe** column taken from the module's own metadata. A field flagged update-safe can be changed on a running deployment. A field **without** the flag shows a warning before you change it, because the change may destroy or replace a resource (a bucket, the workload, an IP address). When the deployment is set to **Enforce Update Safe**, unflagged fields are read-only — that is the platform protecting a production deployment, not a bug. In a lab project, read the warning, understand what will be replaced, then proceed.
- **Some fields are hidden in RAD-managed projects.** A few settings (VPC-SC, service mesh, `protect_sensitive_environment_variables`) are removed from the form when the project is RAD-managed and are reverted server-side on update. They are still documented below; run those parts in a bring-your-own project.
- **Plan-time validation is part of the lesson.** If a combination is invalid, the update fails at **plan** with an error naming the variables, and nothing is changed. Several labs deliberately show you one.
- **One lab at a time.** Apply one lab, verify it, then **Revert** (or keep it if a later lab says it builds on it). Mixing labs makes it hard to tell which change caused what.
- **Verify by reading back the deployed resource.** Every Verify step reads the live object — `kubectl get … -o jsonpath`, `gcloud … describe`, an env var inside the pod, a `curl` of the endpoint, or a write–restart–read for storage. When the App_GKE Foundation was tested group by group, several settings applied green while changing nothing (they are called out in each lab's *Watch out for*). A green apply is not proof.

---

## Task 1 — Deploy the baseline [Automated]

The baseline is the module's defaults. Group 1 (`project_id`, `tenant_id`, `region`) is the only
group you must set, so it is covered here rather than in its own lab.

What the defaults give you: one PocketBase pod (1 vCPU / 1 GiB limits) and exactly one replica
(`min_instance_count = max_instance_count = 1`); a **StatefulSet** (because
`stateful_pvc_enabled = true` and `workload_type` is left `null`) with a 20 GiB `standard-rwo`
disk at `/pb_data` and pod `fsGroup` 3000; no Cloud SQL database, no Cloud SQL proxy, no NFS and no
Redis (`database_type = "NONE"`, `enable_nfs = false`, `enable_redis = false`); a Gateway with a
reserved global IP, a Google-managed certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname
(`enable_custom_domain = true`); and two buckets, `gcs-<service>-storage` (added by the PocketBase
configuration) and `gcs-<service>-backups` (the foundation's). Because the PVC is on, the
PocketBase configuration does **not** mount the `storage` bucket at `/pb_data` (that would be a
second mount on the same path), so the bucket exists but nothing writes to it.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **PocketBase (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   wrapper image with Cloud Build (`FROM ghcr.io/muchobien/pocketbase:0.22.21`), creates the
   namespace, the buckets and the secret with the first administrator password, then the StatefulSet (whose PVC is created with it) and the Gateway.
   PocketBase creates its SQLite schema itself on first start; there is no setup job. A first
   deploy takes roughly **20–35 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get sts,pods,pvc,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Expect a StatefulSet `$SERVICE` with one pod `$SERVICE-0` (`1/1` — no proxy sidecar), a PVC
   `data-$SERVICE-0` of 20Gi, an HPA, no database jobs, the CronJob `$SERVICE-files-export` (Lab
   17), and a Gateway `${PREFIX}-gateway`.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the PocketBase Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`, so nothing can bypass IAP
   (Lab 20) or Cloud Armor (Lab 21).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `project_id` | *(required)* | **No** | Select an existing project on the RAD platform or enter the project ID of an external GCP project. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** `/api/health` is the path of the startup and liveness probes and of the Gateway
   health check, which needs a literal `200`:

   ```bash
   curl -s "${URL}/api/health"; echo                                            # 200, body contains "API is healthy."
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"                           # 404 — by design, there is no home page
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "${URL}/_/"         # 307 to the admin UI
   ```

   *All three status codes were recorded in the 2026-08-12 baseline; the record does not say whether they were read through the Gateway or the Service.*
   A `404` on `/` is not a fault: never point a probe or an uptime check at `/`.

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour. Meanwhile reach the pod
   > through a port-forward: `kubectl port-forward -n "$NS" svc/"$SERVICE" 8090:80` in one
   > terminal (the Service listens on the foundation's default port 80 and targets container
   > port 8090), then `curl -s http://localhost:8090/api/health` in another.

2. **Check what PocketBase was told.** The PocketBase configuration sets no environment of its
   own, so apart from the foundation's platform variables there should be nothing app-specific:

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c \
     'for v in REDIS_HOST NFS_SERVER_IP DB_HOST DB_NAME DB_USER; do echo "$v=$(printenv $v)"; done'
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.containers[0].args}{"\n"}'
   ```

   Expected: every variable empty (no database, no Redis, no NFS). The container runs the image's
   own default command (`serve --http=0.0.0.0:8090`, with the data directory at `/pb_data`, per the
   module's code comment) — the module sets no `command` or `args`. *Code only: this check was not
   part of the test record.*

3. **Sign in as the administrator.** At its start, before the site is public, the container creates
   the administrator `admin@example.com` with a generated password. The deployment's **Outputs**
   show `admin_password_secret`, the name of the Secret Manager secret that holds it:

   ```bash
   gcloud secrets versions access latest --secret=<admin_password_secret> --project="$PROJECT"
   ```

   Open `$URL/_/` in a browser and sign in with that password. You can then change the e-mail
   address and the password. Create a collection to confirm writes work. If you pin release 0.23 or
   later with `application_version`, PocketBase does not use this password: it prints a secret link
   for the first administrator in the container log
   (`kubectl logs -n "$NS" "$SERVICE-0" -c "$APP"`).

4. **See what the baseline provisioned:**

   ```bash
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # just the PocketBase container
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /pb_data              # the 20G block disk
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls -la /pb_data             # data.db, logs.db, storage/ once the app has started
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Expect `/pb_data` on a block device (not `fuse` and not `nfs`), the two buckets from Task 1
   (nothing mounts them), and one PocketBase secret, the first administrator password. *The single `1/1` pod with zero restarts was
   recorded in the 2026-08-12 baseline; the `df`/`ls` and bucket readings were not, so treat the
   file names above as what to look for rather than measured output.*

---

## Part 2 — Feature labs

### Lab 2 — Deployment Identity (Group 2)

> **Objective:** Send monitoring alerts to named people and apply cost-attribution labels to every resource the module creates.

**You will:** add `support_users` and see the notification channels, default alerts and GKE dashboard appear · add `resource_labels` and confirm they land on an **already existing** namespace, StatefulSet and bucket.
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

Click **Update**. Expect notification channels, two alert policies and a dashboard to be **created**, and labels to be **updated in place** on the namespace, StatefulSet, Service account objects and buckets. Nothing is replaced. ~5 minutes.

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `App_GKE Application - GKE Dashboard (…)`. Google sends a verification email to new notification addresses.

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/api/health" >/dev/null; done`) to see request and CPU panels move.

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

> **Objective:** Change what operators see about the application without disturbing any resource name, and know which identity field must never change.

**You will:** set a display name and description and find where they surface · understand why `application_name` is fixed · see what `application_version` does on this module's wrapper build.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` makes the dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"pocketbase"` | **No** | Application name used in resource naming. Must start with a letter and contain only lowercase letters, numbers, and hyphens (1-20 characters). (e.g., "pocketbase") |
| `application_version` | `"latest"` | Yes | PocketBase Docker image version tag. Use 'latest' for the most recent stable release, or pin to a specific version for reproducible deployments. (e.g., 'latest', 'v1.9.0') |
| `description` | see `variables.tf` | Yes | Brief description of the PocketBase deployment's purpose. Populates the GKE workload description and platform documentation. (e.g., 'PocketBase backend for your app') |
| `application_display_name` | `"PocketBase"` | Yes | Human-readable application name for display purposes. (e.g., "PocketBase") |

**Which description field is live.** On this module the Group 3 field is `description`. It is
passed to the PocketBase configuration, which hands it to the foundation as the application's
description (`App_GKE/modules.tf` reads the configuration's `description` first). The similarly
named `application_description` is a hidden Group 0 field that `PocketBase_GKE/main.tf` never
passes on, so it does nothing (see the Appendix). This review did not trace the description to a
field you can read back on a deployed object, so the Verify step below checks the display name
only.

#### Step 1 — Configure

```hcl
application_display_name = "PocketBase (lab)"                  # shows up in the dashboard title
description              = "PocketBase lab deployment"         # handed to the foundation as the app description
```

#### Step 2 — Apply

**Update**. Only the dashboard is updated in place; no workload change. ~3 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "PocketBase (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

Expected: the dashboard title contains `PocketBase (lab)`; the workload is still `$SERVICE`. *Verified on `App_GKE`; not re-run on PocketBase.*

#### Explore further

- **Version bump:** set `application_version` to an exact tag of `ghcr.io/muchobien/pocketbase`
  (for example a later `0.22.x`). It is passed to the wrapper build as `POCKETBASE_VERSION` (not
  `APP_VERSION`, which the foundation sets itself and would force to `latest`); the module turns
  the default `latest` into the pinned `0.22.21`. Watch **Cloud Build → History** for the build,
  then confirm the new image:
  `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. The pod is
  replaced and PocketBase applies any pending migrations to the SQLite database on `/pb_data` when
  it starts — snapshot the disk first (Lab 17); there is no going back to the old tag with a
  migrated database. *Code only on PocketBase.*

#### Watch out for

- A version bump rebuilds the image — it tests Cloud Build as much as the module. A tag that does not exist fails the build and the workload keeps the previous image.
- A major PocketBase upgrade (for example to `0.23` or later) changed the admin model and the
  first-run flow upstream; read the release notes before crossing it. Not tested on this module.
- PocketBase runs as a single-replica StatefulSet, so a version rollout has a brief outage while the old pod stops and releases the disk before the new one starts.

#### Revert

```hcl
application_display_name = "PocketBase"
description              = "PocketBase — open-source backend in a single file (embedded SQLite, REST API, auth, file storage, admin UI)"
application_version      = "latest"     # only if you bumped it; triggers another build
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size the PocketBase pod, understand why it must stay at one replica, and learn which runtime settings are applied only when the workload is created.

**You will:** read the runtime settings back · lengthen the load-balancer timeout · change the size of the pod and see it replaced · see why a second replica would split PocketBase's data.
**Time:** 20 min · **Cost:** the larger pod is billed for its size until you revert · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Set to true to deploy the application infrastructure. When false, only shared resources (secrets, storage, IAM) are created without deploying the actual GKE workload. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enable Vertical Pod Autoscaling (VPA). When enabled, HPA based on CPU/Memory is disabled to avoid conflicts. VPA automatically optimizes resource requests. (e.g., false) |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas to keep running at all times. For PocketBase, set to at least 1 to avoid cold starts during index loading. Must be less than or equal to max_instance_count. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas allowed to run concurrently. For PocketBase without distributed mode, 1 is typical. Must be greater than or equal to min_instance_count. (e.g., 1, 3) |
| `timeout_seconds` | `300` | Yes | Request timeout in seconds (0-3600). Maximum time a request can take. (e.g., 300) |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod. PocketBase does not use Cloud SQL — this should remain false unless you are running a custom sidecar alongside PocketBase. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the PocketBase container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits and improve pull reliability in production environments. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. (e.g., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Kubernetes Service resource. (e.g., &#123; category = "production", tier = "database" }) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Yes | Cloud SQL Auth Proxy image tag. Not applicable — PocketBase has no Cloud SQL database. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to the PocketBase container. (e.g., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Yes | Memory limit allocated to the PocketBase container. PocketBase is a lightweight single Go binary; 512Mi is comfortable for most workloads. (e.g., '1Gi', '4Gi') |

**Why one replica.** Each StatefulSet replica gets its **own** PVC (`data-$SERVICE-0`,
`data-$SERVICE-1`, …) and therefore its own SQLite database. A second pod would be a second,
empty PocketBase with its own administrator, and the Gateway would send users to either. Keep
`min_instance_count = max_instance_count = 1`.

**Which size fields are live.** On this module the pod is sized by `cpu_limit` and `memory_limit`
(defaults `1000m` / `1Gi`): the wrapper passes them to the PocketBase configuration, which turns
them into the container's limits. `container_resources` is declared (Group 0) but **not** passed
on by `PocketBase_GKE/main.tf`, so it does nothing here. `enable_cloudsql_volume` is forwarded,
but the foundation takes the proxy decision from the PocketBase configuration (always `false`), so
setting it to `true` neither adds a proxy nor fails the plan on this module. *Read from the code
(`PocketBase_GKE/main.tf`, `PocketBase_Common/main.tf`, `App_GKE/modules.tf`) — code only.*

#### Step 1 — Configure

```hcl
timeout_seconds = 600           # LB backend timeout — long uploads and realtime connections
cpu_limit       = "2000m"       # the pod is replaced with this size (see Verify)
memory_limit    = "2Gi"
```

#### Step 2 — Apply

**Update**. The backend timeout is updated on the Gateway policy, and the pod is replaced with the
new size: the old pod stops before the new one starts, so expect a short gap. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1
kubectl get pod "$SERVICE-0" -n "$NS" -o custom-columns=\
"CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 600
```

Expected: the resource columns show the sizes you set (`2` CPU / `2Gi`; Autopilot can round a size
up to one it allows): the pod is replaced with the new size. *The new size is read from the code
(`App_GKE/container_sizes.tf`); the rest is verified on `App_GKE`, Group 4; not re-run on PocketBase.* The baseline's
HPA was recorded in the 2026-08-12 baseline.

#### Explore further

- `enable_vertical_pod_autoscaling = true` (with `min_instance_count = 1`) replaces the HPA with a
  VPA that resizes the pod by recreating it — read its recommendation with
  `kubectl get vpa -n "$NS"` before trusting it. *Code only on PocketBase.*
- The variable descriptions say 512Mi is comfortable for PocketBase; the default is `1Gi`. Measure
  with `kubectl top pod -n "$NS"` before lowering it.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**. The PocketBase configuration leaves requests unset, so they equal the limits.
- `container_port` stays 8090: the Group 0 `container_port` field is not forwarded on this module, and the PocketBase configuration fixes the port.
- Raising `max_instance_count` above 1 is the one runtime change that silently splits your data (see above).

#### Revert

```hcl
timeout_seconds = 300
cpu_limit       = "1000m"
memory_limit    = "1Gi"
```

---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Deliver configuration and secrets to the pod safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** create a Secret Manager secret and inject it as an env var · add plain env vars · watch a value named like a token become a `secretKeyRef` · read the rotation schedule.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Static environment variables for the PocketBase container as key-value pairs. (e.g., &#123; TZ = "UTC" }) |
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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/api/health"   # placeholder replaced with the service URL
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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_GROUP LAB_SELF_URL LAB_API_KEY LAB_API_TOKEN'
# -> 5 / https://<a-b-c-d>.nip.io/api/health / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/api/health
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
```

A pod that is `Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting. PocketBase ignores the `LAB_*` variables; they only demonstrate delivery. PocketBase itself has no secret of its own in Secret Manager (its configuration outputs an empty `secret_ids` map), so this lab's secret is the only one the namespace syncs, and `secret_rotation_period` has no module secret to schedule. PocketBase's real settings — SMTP, OAuth2 providers, S3 storage for files and backups — are entered in the admin UI and stored in its SQLite database, not in env vars. *Verified on `App_GKE`, Group 5; not re-run on PocketBase.*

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

> **Objective:** isolate the PocketBase namespace with a NetworkPolicy and tune shutdown and rollout timing, while keeping the load balancer path working.

**You will:** enable network segmentation; prove PocketBase still serves through the Gateway; tune grace period and rollout timeout.
**Time:** 25 min · **Cost:** none · **Prerequisites / external setup:** service mesh needs Cloud Service Mesh — optional and not required for this lab.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. Requires Cloud Service Mesh or Anthos Service Mesh to be installed on the cluster. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. PocketBase is a public-facing backend-as-a-service with an admin dashboard and REST API (not a raw database workload) — use 'LoadBalancer' for external access, 'ClusterIP' for internal-only, or 'NodePort'. 'ClusterIP' alone does not make the site internal: also set enable_custom_domain to false, and leave enable_cdn and enable_cloud_armor off. (e.g., 'ClusterIP', 'LoadBalancer', or 'NodePort') |
| `workload_type` | `null` | **No** | Kubernetes workload type. Use 'StatefulSet' (recommended for PocketBase) for stable pod identity and orderly restarts, or 'Deployment' for stateless operation with GCS-backed storage. (e.g., 'Deployment' or 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating. Increase to allow PocketBase to flush in-flight writes. Valid range: 0–3600. (e.g., 60) |
| `enable_network_segmentation` | `false` | **No** | Enable Kubernetes NetworkPolicies for micro-segmentation. (e.g., false) |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy into. Leave empty to auto-discover. (e.g., 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Kubernetes namespace for deployment. Leave empty to auto-generate from application_name and tenant_id. (e.g., 'pocketbase-prod'). An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"None"` | Yes | Session affinity mode for the Kubernetes Service. (e.g., 'None' or 'ClientIP') |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes rollout to complete. (e.g., 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Strategy for choosing target GKE cluster. (e.g., 'primary') Not shown in the form: this setting has no effect; the platform finds the cluster by itself. |
| `prereq_subnet_cidr_override` | `""` | **No** | Override for the inline VPC primary subnet CIDR. |
| `prereq_gke_pod_cidr_override` | `""` | **No** | Override for the inline GKE pod secondary range CIDR. |
| `prereq_gke_service_cidr_override` | `""` | **No** | Override for the inline GKE service secondary range CIDR. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 90      # let in-flight writes finish (default 60)
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"
```

#### Step 2 — Apply

Creates one NetworkPolicy; the pod template changes (grace period), so the PocketBase pod is replaced (its data stays on the PVC). 5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# PocketBase still serves through the Gateway; SQLite is in-process, so the policy has
# nothing inside the pod to block
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/api/health"                         # 200
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 90
```

The policy allows traffic inside the namespace, from Google's load-balancer and health-check
ranges, DNS, the Cloud SQL instance's private IP, the NFS server and Redis. PocketBase uses none
of the last three. Its own outbound calls — an SMTP server for verification and password-reset
mail, OAuth2 providers, S3-compatible storage for files or backups — need an egress rule the
policy may not have; send a test email from the admin UI after enabling it. *Code only for that
case.* *Verified on `Odoo_GKE`, Group 6; the
test record (2026-08-12) also reports Group 6 passing on PocketBase, without detail.*

#### Explore further

- Start a throwaway pod in another namespace and try to reach PocketBase directly — it should time out:
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/api/health`.
- Read the egress rules; the Cloud SQL rule is present even though PocketBase has no database.

#### Watch out for

- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app (and recreates the Gateway and its reserved IP). If you ever pin them, pin them to the
  derived values you see today (`$CLUSTER`, `$NS`).
- `deployment_strategy` applies to a Deployment only. PocketBase is a StatefulSet, which replaces its single pod in place (`stateful_update_strategy`, Lab 7): the old pod stops and releases the disk before the new one mounts it. The field's description says it is "not referenced"; since the catalogue-wide fix after the baseline, `PocketBase_GKE/main.tf` does forward it — it is the StatefulSet, not the wrapper, that makes it irrelevant here.
- Turning on `configure_service_mesh` without Cloud Service Mesh behind it fails the apply.
  `enable_multi_cluster_service` is a hidden field this wrapper does not forward.

#### Revert

`enable_network_segmentation = false`, `termination_grace_period_seconds = 60`, `deployment_timeout = 1800`, `session_affinity = "None"`.

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** read the StatefulSet and `/pb_data` disk the baseline already has, and prove PocketBase's data survives a pod replacement.

**You will:** read the StatefulSet, PVC and mount back · write a marker and create a PocketBase collection, delete the pod, and find both again · move future disks to HDD.
**Time:** 25 min · **Cost:** the baseline already pays for one 20 GiB disk (kept until you delete it) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **No** | Enable a Persistent Volume Claim (block PVC) for the StatefulSet. STRONGLY recommended for PocketBase: its embedded SQLite database at /pb_data needs durable block storage (SQLite over GCS FUSE is unreliable for locking). When true without explicit workload_type, automatically resolves to 'StatefulSet'. (e.g., true) |
| `stateful_pvc_size` | `"20Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet. Size the PVC to hold the PocketBase SQLite database plus uploaded files and overhead. (e.g., '10Gi', '20Gi') |
| `stateful_pvc_mount_path` | `"/pb_data"` | **No** | Filesystem path inside the PocketBase container where the per-pod PVC is mounted. Must be PocketBase's data directory. (e.g., '/pb_data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass for the StatefulSet PVCs. 'standard-rwo' (Balanced PD) is the default for GKE Autopilot. Use 'premium-rwo' for higher IOPS. (e.g., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Create a headless service for the StatefulSet to enable stable network identities. (e.g., true) |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created and deleted. 'OrderedReady' is required for safe PocketBase restarts. (e.g., 'OrderedReady' or 'Parallel') |
| `stateful_update_strategy` | `null` | Yes | Update strategy for the StatefulSet. Use 'RollingUpdate' for zero-downtime updates. (e.g., 'RollingUpdate' or 'OnDelete') |
| `stateful_fs_group` | `3000` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. PocketBase runs as UID 1000/GID 2000; fsGroup 3000 (PocketBase Helm chart default) ensures the PVC is group-writable. Set to 0 to leave fsGroup unset. (e.g., 3000) |

**This is PocketBase's storage.** `stateful_pvc_enabled = true` with `workload_type` left `null`
makes the workload a StatefulSet with a 20 GiB disk at `/pb_data`, and PocketBase keeps its SQLite
database, uploaded files and settings there. When the PVC is on, the wrapper tells the PocketBase
configuration not to mount the `gcs-<service>-storage` bucket at the same path
(`enable_gcs_storage_volume = !stateful_pvc_enabled` in `PocketBase_GKE/main.tf`), so there is
exactly one owner of `/pb_data`. That is the right shape for SQLite: it needs the byte-range
locking a real block device gives, which neither GCS Fuse nor NFS provides reliably.

#### Step 1 — Configure

Start with Step 3 to read the baseline back. Then, optionally, add a headless Service and pin the
storage class for any future disk:

```hcl
stateful_headless_service  = true
stateful_pvc_storage_class = "rad-hdd-rwo"    # HDD for NEW disks only; the existing PVC keeps its class
```

Leave `stateful_pvc_enabled`, `stateful_pvc_mount_path` and `stateful_pvc_size` as they are.

#### Step 2 — Apply

**Update** (the form warns: `stateful_headless_service` is not update-safe). A headless Service is
added; the existing PVC is unchanged (no plan diff for its class). ~3 minutes.

#### Step 3 — Verify

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 20Gi standard-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None (after the apply)
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /pb_data   # a real block device, ~20G
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 3000

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /pb_data/lab7-marker.txt'
# ...and in the admin UI ($URL/_/), create a collection called "lab7" and add one record
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /pb_data/lab7-marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/health"                     # 200
curl -s "$URL/api/collections/lab7/records" | head -c 300; echo                  # your record, if the collection's list rule allows it
```

Then sign in to `/_/` again: the administrator and the `lab7` collection are still there. *The
test record (2026-08-12) reports Group 7 passing with the PVC on HDD, but does not describe a
write–restart–read on PocketBase, so persistence here is not measured on this module; the
write–restart–read, headless Service and storage class are verified on `App_GKE`
(Group 7).*

#### Explore further

- Try `stateful_pvc_mount_path = "/mnt/nfs"` together with `enable_nfs = true`: the plan fails —
  *"A container cannot mount two volumes at one path."*
- Set `workload_type = "Deployment"` with the PVC still on: the plan fails rather than silently
  dropping the disk.

#### Watch out for

- **Never set `stateful_pvc_enabled = false` or change `stateful_pvc_mount_path`** on a running
  PocketBase. With the PVC off, the PocketBase configuration mounts the `gcs-<service>-storage`
  bucket at `/pb_data` instead, so PocketBase starts **empty** — a fresh install with a new
  `admin@example.com` — on GCS Fuse, which does not provide the file locking SQLite relies on. The old
  disk is kept but no longer mounted.
- `stateful_pvc_size` is the size of **new** disks. The form allows a larger value later, but
  growing the existing PVC is not something this module does; check `kubectl get pvc` after any
  change.
- `stateful_fs_group` (default `3000`) is applied at the pod level and, like the container
  resources, ignored on later updates (`App_GKE/statefulset.tf` ignores the pod security context):
  changing it later applies green and changes nothing. Its description says PocketBase runs as UID
  1000 / GID 2000 and cites a Helm-chart default; this review did not verify the image's user —
  check with `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- id`.
- The default class `standard-rwo` is SSD-backed and the regional `SSD_TOTAL_GB` quota is small on
  lab projects; scaling to zero **keeps** the PVC. The baseline run used `standard` (HDD), which
  is enough for SQLite.
- `stateful_pod_management_policy` and `stateful_update_strategy` only matter with more than one
  replica or a staged rollout; PocketBase runs one.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a
  provider bug). The change has usually landed: run **Update** again unchanged.

#### Revert

```hcl
stateful_headless_service  = null
stateful_pvc_storage_class = "standard-rwo"
```

Delete the marker if you like: `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- rm /pb_data/lab7-marker.txt`.

---

### Lab 8 — Resource Quota (Group 8)

> **Objective:** Cap the total CPU, memory and object counts the namespace may use, and learn which quota sizes this module lets you set.

**You will:** create a ResourceQuota · read live usage against it · see that the quota sizes come from the foundation, not the form.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Creates a Kubernetes ResourceQuota in the application namespace. |

**Only the switch is live.** `enable_resource_quota` is forwarded to the foundation, but the
quota sizes (`quota_cpu_requests`, `quota_cpu_limits`, `quota_memory_requests`,
`quota_memory_limits`, `quota_max_pods`, `quota_max_services`, `quota_max_pvcs`) are declared in
Group 0 and **not** passed on by `PocketBase_GKE/main.tf`. The quota is therefore created with the
foundation's own defaults — `requests.cpu` 4, `limits.cpu` 4, `requests.memory` 4Gi,
`limits.memory` 8Gi, 20 pods (from `App_GKE/variables.tf`) — whatever you set. Those comfortably
fit one 1 vCPU / 1 GiB PocketBase pod plus a replacement and a few Jobs.

#### Step 1 — Configure

```hcl
enable_resource_quota = true
```

#### Step 2 — Apply

**Update** (the form warns: not update-safe). One ResourceQuota object is created; pods are
unaffected. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl describe resourcequota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Expected: `Used` shows the running PocketBase pod (there is no proxy sidecar) under `Hard`, and the
`Hard` values are the foundation defaults above. *The ResourceQuota itself is verified on
`App_GKE`, Group 8; the test record reports
Group 8 passing on PocketBase but not the values it read.* That the sizes are inert here is read
from the code — *code only*.

#### Explore further

- Set `quota_cpu_requests = "1"` (show the hidden fields if your form allows it) and apply: the
  quota's `Hard` value does not move. That is the unforwarded field, demonstrated.

#### Watch out for

- The quota counts **every** pod in the namespace, including init Jobs, CronJobs and additional services (Lab 11). Size for the peak, not the steady state — here you cannot size it at all, so check the defaults still fit before adding siblings.
- A quota that fits exactly the running set deadlocks rolling updates.

#### Revert

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Reliability (Group 9)

> **Objective:** understand what the reliability settings can and cannot do for a single-replica PocketBase.

**You will:** see that no PodDisruptionBudget exists at one replica · learn why a second replica is not an availability option here · see that the zone-spread fields are not wired on this module.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Yes | Minimum pods available during voluntary disruptions. (e.g., '1') |
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget to limit pod unavailability during voluntary disruptions. |

**Why the usual recipe does not apply.** Reliability on GKE normally means two or more replicas
and a PodDisruptionBudget that lets one be evicted. A second PocketBase replica gets its own PVC
and its own empty SQLite database (Lab 4), so it is not a spare. With `max_instance_count = 1` the
foundation **skips the PDB** even though `enable_pod_disruption_budget = true`, because a budget on
one pod would either allow no evictions (blocking node upgrades) or protect nothing. PocketBase
therefore has a short outage when Autopilot drains its node; the replacement pod is scheduled in
the zone of its disk and mounts the same PVC.

The topology-spread fields (`enable_topology_spread`, `topology_spread_strict`) are declared on
this module in Group 0 and **not** forwarded by `PocketBase_GKE/main.tf`, so they do nothing here
(see the Appendix).

#### Step 1 — Configure

Nothing to change. Read the current state in Step 3.

#### Step 2 — Apply

No apply is needed.

#### Step 3 — Verify

```bash
kubectl get pdb -n "$NS"                                    # No resources found (one replica)
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.topologySpreadConstraints}{"\n"}'   # empty
```

*The PDB skip at one replica is read from the code (`App_GKE/pdb.tf`) — code only. PDB creation
with more than one replica is verified on `App_GKE`,
Group 9; not re-run on PocketBase.*

#### Watch out for

- `pdb_min_available` is read only when a PDB is created, which needs more than one replica.
- A zonal persistent disk pins the pod to the disk's zone; nothing in this group can move it.

#### Revert

Nothing to revert.

---

### Lab 10 — Observability (Group 10)

> **Objective:** Tune the probes that decide when a pod is started, alive and ready, and add synthetic and metric-based monitoring.

**You will:** set probe timings and see them on the live pod · create an uptime check against the default `nip.io` host · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Kubernetes liveness probe. Uses /health (PocketBase's dedicated liveness endpoint). Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Kubernetes startup probe. PocketBase exposes /health. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Monitors service availability. Example: &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration. PocketBase exposes /health once fully ready to serve requests. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration. Uses /health (PocketBase's dedicated liveness endpoint). Do not change to /health — PocketBase marks itself not-ready while loading large collections, which would cause spurious pod restarts. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

#### Step 1 — Configure

**Which probe fields are live on this module.** PocketBase's probes come from `startup_probe` and
`liveness_probe`, which the wrapper passes to the PocketBase configuration and the configuration
hands to the foundation. `liveness_probe` drives the liveness **and** readiness probes, and the
Gateway's `HealthCheckPolicy` mirrors it. `startup_probe_config` and `health_check_config` are
forwarded too, but the foundation takes the probes from the application configuration
(`App_GKE/modules.tf`), so changing them applies green and changes nothing on the pod. The
defaults:

- `startup_probe` — **HTTP** `GET /api/health`, 15 s initial delay, 5 s timeout, every 10 s,
  10 failures allowed (about 2 minutes).
- `liveness_probe` — **HTTP** `GET /api/health`, 30 s initial delay, 5 s timeout, every 30 s,
  3 failures. `/api/health` is public and unauthenticated and returns a literal 200, which is what
  the Gateway health check needs.

The descriptions of all four probe fields say `/health`, and the liveness one says "Do not change
to /health" while describing `/health` — the **defaults are `/api/health`**, and that is the path
to keep (see *Watch out for*).

Add monitoring:

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/health"
  initial_delay_seconds = 10              # a visible change on the pod
  timeout_seconds       = 5
  period_seconds        = 10
  failure_threshold     = 12
}
uptime_check_config = {
  enabled        = true
  path           = "/api/health"  # a literal 200; "/" answers 404 on PocketBase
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

**Update**. The pod template changes (the StatefulSet replaces its pod; the data stays on the PVC), an uptime check and an alert policy are created. ~5–8 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: httpGet /api/health, initialDelaySeconds 30, timeoutSeconds 5, periodSeconds 30, failureThreshold 3
# startup:            httpGet /api/health, initialDelaySeconds 10, periodSeconds 10, failureThreshold 12
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/health

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /api/health   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions. *That the probe pointed at `/api/health` and the derived Gateway health check was correct is recorded in the 2026-08-12 baseline; probe changes, the uptime check and the alert policy are verified on `App_GKE` (Group 10); not re-run on PocketBase.*

#### Explore further

- Change `health_check_config.path` to `/nope` and apply: the pod's probes do not change — read them back as above. That is the inert field, demonstrated.
- Break the liveness probe on purpose (`liveness_probe.path = "/nope"`): PocketBase returns 404, kubelet restarts the container every `failure_threshold × period_seconds`, and `kubectl get pods` shows restarts climbing. Revert promptly.

#### Watch out for

- **Do not follow the descriptions and set a probe to `/health`.** That path is not PocketBase's
  health endpoint (`/api/health` is); a probe that does not return 200 restarts the pod and fails
  the Gateway health check. Likewise never use `/` (404 by design) or `/_/` (307): kubelet
  accepts a redirect, but the Gateway health check needs a literal 200.
- An uptime check is only created when the endpoint has a stable public host: a LoadBalancer Service with `reserve_static_ip = true` (probed as `<ip>.nip.io` over HTTP), a custom domain, or the Gateway with `enable_custom_domain = true`. On an ephemeral IP or a ClusterIP service the check is silently skipped.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error and the default is used. Check spelling.

#### Revert

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/api/health"
  initial_delay_seconds = 15
  timeout_seconds       = 5
  period_seconds        = 10
  failure_threshold     = 10
}
uptime_check_config = { enabled = false, path = "/api/health" }
alert_policies      = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** add an ordered chain of init jobs (PocketBase has none of its own) · add a CronJob and run it on demand · add an `nginx` sibling and call it from inside the app container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes jobs for initialization tasks. PocketBase requires no default initialization; only provide jobs for custom data loading or migration tasks. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | List of CronJobs to deploy alongside PocketBase (e.g., for collection snapshots or maintenance tasks). |
| `additional_services` | `[]` | **No** | List of additional Kubernetes services to deploy alongside PocketBase (e.g., sidecars, helper services). Removing an entry that has a persistent_volume deletes that disk with its data. |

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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'wget -q -S -O /dev/null "$NGINX_URL" 2>&1 | head -1'
# HTTP/1.1 200 OK
```

*Verified on `App_GKE`, Group 11; not re-run on PocketBase.* Adding `additional_services` changes the pod template, so the PocketBase pod is replaced; its data stays on the PVC.

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- PocketBase has **no default initialization job** (its configuration injects none), so nothing needs restating. Jobs run in their own pods and cannot open the SQLite file on `/pb_data` — the disk is `ReadWriteOnce` and already mounted by the PocketBase pod — so a seed Job must use PocketBase's HTTP API instead.
- PocketBase ignores `NGINX_URL`; the sibling only demonstrates the injected URL. The `wget` call assumes the image ships a BusyBox-style `wget` — *not verified on this image*; if it is missing, run the request from a throwaway `curlimages/curl` pod instead.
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

`binauthz_evaluation_mode` is declared on this module but **not forwarded** by
`PocketBase_GKE/main.tf`, so the foundation's default (`ALWAYS_ALLOW`: every image runs) applies whatever you set.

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

*Verified on `App_GKE`, Group 12; not re-run on PocketBase.*

**This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations **and** the cluster checks images. Both are set in `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), and then they count for every pod in the cluster.

#### CI/CD walkthrough (read-only unless you have a repository)

PocketBase is already built from a Dockerfile (the two-line `FROM ghcr.io/muchobien/pocketbase` wrapper in the PocketBase configuration), so a repository holding that Dockerfile is enough for a trigger to build it; every build replaces the pod, and a new PocketBase version migrates the SQLite database on `/pb_data`. With a repository and token you would set:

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

> **Objective:** Mount the shared NFS share, prove files written to it survive a pod replacement, and see why PocketBase's SQLite database must stay off it.

**You will:** turn NFS on at its default path · write, restart, read · confirm PocketBase's own data stays on `/pb_data` · turn NFS off again.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** a Services_GCP NFS server in the project (see below).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod as a shared persistent volume. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**Where the server comes from.** This module defaults `enable_nfs = false` and `enable_redis =
false`, so the platform does not ask Services_GCP for its shared NFS+Redis VM on PocketBase's
account. With `enable_nfs = true` the foundation discovers an existing Services_GCP NFS server. If
Services_GCP is in the project **without** one, the plan fails with *"This application needs a network
file system, but none exists in this project. Update Services_GCP with create_network_filesystem =
true, then deploy again."* —
the app deliberately does not create its own. Only in a project with no Services_GCP network at
all does the foundation build an inline NFS VM (named from `nfs_instance_base_name`, default
`app-nfs`, unless `nfs_instance_name` names an existing one). Check first:
`gcloud compute instances list --project="$PROJECT" --filter="name~nfs"`. *Read from
`App_GKE/validation.tf` and `App_GKE/prerequisites.tf` — code only on PocketBase.*

#### Step 1 — Configure

```hcl
enable_nfs      = true
nfs_mount_path  = "/mnt/nfs"          # the default; a path PocketBase does not use
nfs_volume_name = "lab-nfs-vol"
```

#### Step 2 — Apply

**Update** (the form warns: `enable_nfs` is not update-safe). The pod template changes and the
StatefulSet replaces its pod (the PVC stays). ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /pb_data   <the PVC volume>
# /mnt/nfs   lab-nfs-vol
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /mnt/nfs /pb_data   # NFS (server:/share/<SERVICE>) and the block disk

# Persistence across a pod replacement
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab13-marker > /mnt/nfs/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS" && kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /mnt/nfs/marker.txt   # lab13-marker

# PocketBase does not write here: the share holds only your marker; its data is still on /pb_data
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'ls -A /mnt/nfs; ls /pb_data'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

*Verified on `App_GKE`, Group 13 — mount moved and write–restart–read proven; not re-run on PocketBase.*

#### Explore further

- Set `enable_redis = true` (a hidden Group 0 field) and read the pod env: nothing changes, because
  `PocketBase_GKE/main.tf` hardcodes `enable_redis = false` into the foundation (Lab 15).

#### Watch out for

- **Never point `nfs_mount_path` at `/pb_data`.** SQLite relies on byte-range and shared-memory
  locking that NFS does not provide reliably; a database on NFS can corrupt under concurrent
  access. With the PVC on, the plan refuses the double mount anyway (Lab 7).
- Mount the share where the app **actually writes** if you ever use it for app data — a mount at
  an unused path gives you a healthy, empty share. Only a write–restart–read proves anything.

#### Revert

```hcl
enable_nfs      = false
nfs_mount_path  = "/mnt/nfs"
nfs_volume_name = "nfs-data-volume"
```

The marker file stays on the share (`/share/<SERVICE>`); it is removed when the deployment is deleted.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an application bucket, mount it into the pod with the GCS Fuse CSI driver, write to it as the non-root app user, and encrypt it with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` with ownership mount options · write a file from the pod and find it in the bucket · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | Cloud Storage buckets to create in addition to the PocketBase storage bucket. |
| `gcs_volumes` | `[]` | **No** | GCS FUSE volume mounts via CSI driver. The PocketBase storage bucket is automatically added; use this for additional volumes. |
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
  # mount_options REPLACES the defaults, so restate them; uid/gid make the mount
  # writable by the user that writes to it — read it first (see below)
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=<uid>", "gid=<gid>", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Step 2 — Apply

Before you apply, read the user the test write will run as and put its numbers in place of `<uid>` / `<gid>`: `kubectl exec -n "$NS" "$WL" -c "$APP" -- id`. Not verified for this image.

**Update** (warning: `storage_buckets` and `manage_storage_kms_iam` are not update-safe). A bucket and possibly a KMS key are created, and the pod is recreated with the Fuse sidecar. ~8 minutes.

#### Step 3 — Verify

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

The write must reach the **bucket**, not just succeed in the container — the last command proves it. *Verified on `App_GKE`, Group 14 (as uid 999); not re-run on PocketBase.*

`storage_buckets` defaults to an empty list on this module, so the `assets` entry is the only one you add. The PocketBase configuration's own `storage` bucket is added separately and stays (unmounted while the PVC is on — Task 1). PocketBase never reads `/srv/gcs`: **do not mount a bucket at `/pb_data`** — SQLite needs the block disk, and GCS Fuse provides no file locking. The plan refuses a GCS volume on the PVC's path anyway.

#### Explore further

- Remove the `uid`/`gid`/mode options and write again. The mount is then owned by root and a non-root process typically gets `Permission denied` — the GKE Fuse driver does not default to a writable owner for non-root users. (On a StatefulSet with `stateful_fs_group` set, the fsGroup makes it group-writable instead — that is how it worked in testing.)
- Upload a file from your shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) and list it from the pod after the stat cache expires (60 s).
- Note the backup bucket `gcs-$SERVICE-backups` (Lab 17) is created regardless of `storage_buckets`.

#### Watch out for

- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an entry deletes the bucket **with its contents**.
- `mount_options` replaces the default list — always restate `implicit-dirs` and the cache TTLs.
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a Services_GCP foundation, whose shared registry owns its own policy.
- A GCS mount path must not equal the PVC mount path (plan-time check).
- Your `gcs_volumes` entries are added to the module's own, matched by `name` (`App_GKE/modules.tf`). With the PVC on (the default) the module has none. With `stateful_pvc_enabled = false` it mounts `storage` at `/pb_data`, so do not use that name: with another path, PocketBase would start on the pod's temporary disk.

#### Revert

```hcl
gcs_volumes            = []
storage_buckets        = []                             # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** Read exactly which Redis settings this module exposes, and why none of them reach PocketBase.

**You will:** read the one Group 15 field · see that the Redis switch is hardwired off in the wrapper.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `redis_auth` | `""` | Yes | Redis authentication password. Not applicable to PocketBase. Forwarded to foundation module for compatibility. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**Nothing to inject.** PocketBase has no Redis client — its cache and realtime state are
in-process. `enable_redis`, `redis_host` and `redis_port` are hidden Group 0 fields, and
`PocketBase_GKE/main.tf` passes `enable_redis = false` to the foundation as a constant, so no
`REDIS_*` variable is ever injected whatever you set. `redis_auth` is forwarded, but the
foundation only reads it when Redis is enabled.

#### Step 1 — Configure

```hcl
redis_auth = "lab-redis-password"     # forwarded, but Redis is off
```

#### Step 2 — Apply

**Update**. Expect no change to the pod.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep -c '^REDIS'   # 0
```

*That the Redis variables are injected only with Redis enabled is verified on `App_GKE`, Group 15; that the switch is a constant here is read from `PocketBase_GKE/main.tf` — code only.*

#### Watch out for

- `redis_auth` is marked sensitive and stored in the deployment's state even though nothing uses
  it. Leave it empty.

#### Revert

```hcl
redis_auth = ""
```

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** understand PocketBase's "no Cloud SQL" configuration, and see that on this module the foundation's database guards do not fire — the fields are simply ignored.

**You will:** confirm there is no Cloud SQL database, user or proxy · learn which fields in this group do nothing on PocketBase · see why a database toggle here is accepted and has no effect.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not referenced — PocketBase has no SQL database. Forwarded to foundation for compatibility. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_mysql_plugins` | `false` | Yes | Enable MySQL plugins. Not referenced — PocketBase has no SQL database. (e.g., false) |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. Not referenced — PocketBase has no SQL database. |
| `enable_auto_password_rotation` | `false` | Yes | Enable automated database password rotation. Not applicable — PocketBase has no SQL database. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a database password rotation event. Not applicable — PocketBase has no SQL database. |
| `db_password_env_var_name` | `""` | Yes | Additional env var to expose the database password. Not applicable — PocketBase has no SQL database. |
| `db_name` | `"pocketbasedb"` | Yes | Not referenced — PocketBase has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"pocketbaseuser"` | Yes | Not referenced — PocketBase has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What applies here.** PocketBase keeps its data in an embedded SQLite file on `/pb_data`; the
PocketBase configuration fixes `database_type = "NONE"`. With it the foundation finds no Cloud SQL
instance for this app (discovery searches for a `NONE` engine and matches nothing), and creates
no database, user, password secret, proxy sidecar or database job. So every field in this group
does nothing on PocketBase:

- `db_name` and `db_user` (defaults `pocketbasedb` / `pocketbaseuser`) are module-only fields that
  `PocketBase_GKE/main.tf` forwards as `application_database_name` / `application_database_user`;
  with no database they name nothing.
- `database_password_length` is forwarded, but no password is generated without a database.
- `enable_mysql_plugins`, `mysql_plugins`, `enable_auto_password_rotation` and
  `rotation_propagation_delay_sec` have no database to act on; the `db_*_env_var_name` aliases have
  no connection to alias.

**The guards do not fire on this module.** The foundation refuses some of these toggles at plan time
when its `database_type` input is `"NONE"` (`App_GKE/validation.tf`). `PocketBase_GKE/main.tf` does
not pass `database_type` to the foundation, so that input keeps the foundation's default
`"POSTGRES"` while the effective engine (from the PocketBase configuration) is `NONE`. The result:
`enable_auto_password_rotation = true` (and, in other groups, `enable_cloudsql_volume` and
`enable_custom_sql_scripts`) are **accepted** at plan and then do nothing, because every job they
would create also requires a discovered Cloud SQL instance. *Read from the code — code only; not run
on any module.* On a module that forwards `database_type` (for example Budibase_GKE) the same
toggles fail the plan instead. `enable_backup_import` is not one of them: for a site without a
database it restores the files backup (Lab 17).

#### Step 1 — Configure

Read the state in Step 3; no change is needed. If you want to see the accepted-but-inert
behaviour, submit:

```hcl
enable_auto_password_rotation = true     # accepted here; nothing to rotate
```

#### Step 2 — Apply

**Update**. Expect a plan with no Kubernetes or Cloud SQL changes. *Code only — the outcome has
not been measured on PocketBase.*

#### Step 3 — Verify

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl get jobs,cronjobs -n "$NS"                                                                 # no db-* jobs
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /pb_data                                        # the SQLite files
```

*Verified on Homepage_GKE (2026-11-18 representative run) for the no-database GKE configuration:
no proxy, no jobs and no database. That run also found the foundation still injecting empty or
placeholder `DB_*` variables, so do not be surprised to see them in the pod env. The PocketBase
baseline (2026-08-12) recorded Group 16 as not applicable and a `1/1` pod with no proxy.*

#### Watch out for

- **Do not try to move PocketBase to Cloud SQL.** PocketBase only speaks SQLite; there is no
  setting that points it at Postgres or MySQL, and `database_type` is a hidden field the wrapper
  does not even forward.

#### Revert

```hcl
enable_auto_password_rotation = false
```

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** see how the foundation backs up PocketBase's disk without a database, and how to protect `/pb_data` with a snapshot of your own.

**You will:** find the `files-export` CronJob · set how long its archives are kept · see what an
import does here · snapshot the `/pb_data` disk. **Time:** 15 min · **Cost:** a disk snapshot
(pennies per GB-month) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule for automated backups (e.g., '0 2 * * *' for daily at 2am). Leave empty to disable. |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Enable automatic import of a backup during deployment. (e.g., false) |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_format` | `"tar"` | Yes | Backup file format. (e.g., 'tar') |
| `backup_file` | `"backup.tar"` | Yes | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

**What applies here.** PocketBase has no Cloud SQL database, so the foundation creates no
`db-export` CronJob. In its place it creates the CronJob `$SERVICE-files-export`, on
`backup_schedule`. Each run takes a snapshot of the disk behind `/pb_data` (`data-$SERVICE-0`) while
PocketBase runs, makes a temporary disk from it and starts the job `$SERVICE-files-archive`, which
reads that disk read-only; the job, the temporary disk and the snapshot are removed afterwards. The
result is `backups/backup-<time>.tar.gz` in `gcs-$SERVICE-backups`: every file of the disk as it was
at that moment (`nfs_files/`) and, for every SQLite database, a copy that was opened and checked
(`sqlite_copies/`). The site's buckets are copied into the same bucket (`files/storage/`).

`backup_retention_days` is applied by that job, not by a bucket lifecycle rule: after a new archive
is complete it removes its archives in `backups/` older than that many days and always keeps the
newest three. The copy of the buckets in `files/` is never pruned.

`enable_backup_import = true` restores such an archive into a **new** site: deploy the new site with
`deploy_application = false`, copy the archive (and the folder `files/`) into its backups bucket,
then update with `deploy_application = true`, `enable_backup_import = true` and `backup_file =
"backups/backup-<time>.tar.gz"`. The pod then gets a first step `files-import` that runs before
PocketBase starts, never unpacks over files and does its work once. Do not turn it on for a site
that is in use: the step stops with an error on a disk that already holds files, and the pod does
not start. It reads from the backups bucket only (`backup_source = "gcs"`); `backup_format` is not
read by it, and `backup_uri` is declared on this module's form but never passed to the foundation.

*Read from the foundation's code (the [App_GKE guide](../modules/App_GKE.md), Group 17, describes
it); not run on PocketBase.*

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

**Protecting PocketBase.** Two more layers besides the scheduled backup above:

1. **PocketBase's own backups.** The admin UI (`/_/` → Settings → Backups) can create a zip of
   `pb_data` and store it on the same disk or, if you configure it, in S3-compatible storage.
   *PocketBase product behaviour, not tested here.* A backup kept only on `/pb_data` is lost with
   the disk.
2. **Snapshot the disk** that holds `/pb_data` — database, uploaded files and settings together:

   ```bash
   PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
   DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
   ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
   gcloud compute snapshots create "pocketbase-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
     --source-disk-zone="$ZONE" --project="$PROJECT"
   ```

   A snapshot of a running SQLite database is crash-consistent, not application-consistent; for a
   clean copy, scale the StatefulSet to 0 first and back to 1 afterwards. *Code only.*

#### Watch out for

- The backups bucket is deleted with the deployment, and the scheduled archives with it: copy the
  ones you want to keep somewhere else first.
- Snapshots are **not** deleted with the deployment — delete them yourself (Task 6).

#### Revert

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Custom SQL Scripts (Group 18)

> **Objective:** see that custom SQL scripts need a Cloud SQL database, and that on this module the feature is accepted and silently does nothing.

**You will:** submit the feature and confirm no Job is created.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Enable execution of custom SQL scripts from GCS during initialization. Not applicable to PocketBase (no SQL database). (e.g., false) |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket name containing custom SQL scripts. Not applicable to PocketBase. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix in GCS bucket for SQL scripts. Not applicable to PocketBase. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as database root user. Not applicable to PocketBase. (e.g., false) |

Custom SQL scripts run against the app's Cloud SQL database. PocketBase has none — its SQLite file
is inside the pod, on `/pb_data`. On most no-database modules the plan refuses
`enable_custom_sql_scripts = true`; here the guard cannot fire, because `PocketBase_GKE/main.tf`
does not forward `database_type` (Lab 16), and the Job is never created because no Cloud SQL
instance is discovered.

#### Step 1 — Configure

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Step 2 — Apply

**Update**. Expect the plan to be accepted with no Job. `custom_sql_scripts_use_root` is read only
by that Job. *Code only — not measured on PocketBase.*

#### Step 3 — Verify

```bash
kubectl get jobs -n "$NS"                                                # no custom-sql job
curl -s -o /dev/null -w "%{http_code}\n" "$URL/api/health"               # 200 — PocketBase unaffected
```

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** Understand the Gateway API global load balancer PocketBase is published through by default — its `nip.io` certificate, health check and static IP — and move it to your own domain.

**You will:** read back the Gateway the baseline already created · see its health check mirror PocketBase's liveness probe · add your own domain · learn what renaming the static IP does.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** a global external Application Load Balancer and a global static IP · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes. The 'nfsserver' tag is required when enable_nfs is true. (e.g., ['allow-ingress', 'nfsserver']) Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Enable custom domain configuration via Kubernetes Gateway API with SSL certificates. (e.g., false) |
| `application_domains` | `[]` | **No** | List of custom domains for the application (e.g., ['pocketbase.example.com']). |
| `reserve_static_ip` | `true` | Yes | Reserve a static external IP. Recommended for production. |
| `static_ip_name` | `""` | **No** | Name for the reserved static IP. Leave empty to auto-generate. |
| `gateway_backend_stage` | `"dev"` | Yes | Cloud Deploy stage whose Service the Gateway HTTPRoute targets. Only relevant when enable_cloud_deploy is true. (e.g., 'dev') |

#### Step 1 — Configure

The baseline already has the Gateway on (`enable_custom_domain = true`, `application_domains = []`,
`reserve_static_ip = true`), so start with Step 3 to read it back. To add your own domain:

```hcl
enable_custom_domain = true
application_domains  = ["apps.example.com"]   # your domain
reserve_static_ip    = true
```

#### Step 2 — Apply

**Update**. A Certificate Manager certificate for your domain is added to the Gateway's
certificate map; the Gateway IP does not change. After the apply, create an `A` record for the
domain pointing at the Gateway IP (`$GW_IP`) and browse the new host once DNS resolves. PocketBase
serves whichever host you use. The module stores the address of the site as its Application URL at every
start, and keeps one that you typed in. Links in the emails it sends (verification, password reset) use the **Application URL** set in the admin
UI (`/_/` → Settings), so update it there to the host you intend to keep. *PocketBase product
behaviour, not tested here.*

#### Step 3 — Verify

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours

# The Gateway health check mirrors liveness_probe (not health_check_config)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /api/health

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/health"   # 200
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window. *The baseline run (2026-08-12) used the module's checked-in `config/deploy.tfvars`, which set at that time `enable_custom_domain = false`, so PocketBase's own record covers the L4 LoadBalancer path, not the Gateway. The Gateway, its derived health check, custom domains and static-IP renaming are verified on `App_GKE` (Group 19); not re-run on PocketBase.*

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` now shows `ClusterIP` with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. The old L4 IP is released when you switch the Gateway on, and a new one is assigned if you switch it off again. `NodePort` is not converted and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- **Turn the Gateway off** (`enable_custom_domain = false`): the Gateway, certificate and global IP are deleted, a regional `$SERVICE-lb-ip` is reserved, and the Service becomes an L4 `LoadBalancer` on plain HTTP. Read the new address with `kubectl get svc "$SERVICE" -n "$NS"`. Turn it back on afterwards. This is the configuration the baseline ran with; its record does not describe the L4 path in detail.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate. Verify with `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Set `network_tags = ["lab-tag", "nfsserver"]` and confirm nothing changes (`kubectl get nodes -o wide` shows no new tags, NFS still mounted).

#### Watch out for

- Switching the Gateway on or off changes the public address: on, the regional LB IP is released; off, a new regional IP is reserved. Update DNS records and bookmarks accordingly.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []          # back to the nip.io host
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

If you renamed the static IP, reverting re-addresses the Gateway again (new IP, new `nip.io` host,
new certificate) — re-read `HOST` and `URL` (Task 1, step 4). Remove any DNS record you created.

---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (the baseline default, `enable_custom_domain = true`); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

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
enable_custom_domain    = true                       # Gateway with HTTPS (the default)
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

Open `https://$HOST/_/` in a browser signed in as an authorised user: after the Google sign-in you reach PocketBase's admin login — IAP is a second gate, not a replacement for PocketBase accounts. A user not on the list sees an IAP access-denied page. IAP also keeps strangers away from the sign-in page altogether. *The plan-time guards were verified on `App_GKE` (Group 20) and the 302 to Google sign-in on `Odoo_GKE` (Group 20); not re-run on PocketBase.*

#### Explore further

- Try `enable_cdn = true` with IAP on: the plan fails — *"Cloud CDN and IAP cannot be enabled together."*

#### Watch out for

- IAP protects only the **Gateway** path. With the Gateway on, a `LoadBalancer` Service is created as `ClusterIP`, so there is no second address (see Lab 19 *Explore further*); `service_type = "NodePort"` is not converted and is not behind IAP — don't combine them.
- The IAP accessor role is granted at **project** level, so it also opens other IAP-protected apps in the same project to the same people.
- An empty allowlist is refused at plan time rather than locking everyone out.
- **IAP blocks your API clients too.** PocketBase is a backend: the web and mobile apps that call its REST and realtime API are outside callers without a Google identity, so with IAP on they are refused. IAP suits an admin-only or internal deployment; for a public backend, protect `/_/` with a strong admin password instead and use Cloud Armor (Lab 21).

#### Revert

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

`curl` to `https://$HOST/` returns 200 again. Delete the OAuth client in the Console if you no longer need it.

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor on the Gateway the baseline already has · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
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

**Update** (warning: `enable_cloud_armor` is not update-safe). The policy is created and attached to the existing Gateway backend; the address does not change. ~10 minutes.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/api/health"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
# (the xss/sqli probes use "/", which PocketBase itself answers with a 404 — a 404 means the WAF let it through)
```

*Verified on `Odoo_GKE`, Group 21 — XSS/SQLi 403 after ~7 min; not re-run on PocketBase.*

The OWASP rules can also block legitimate PocketBase requests: the record-list API takes a `filter` query parameter written in a SQL-like syntax (`?filter=(title~'abc' && created>'2024-01-01')`), and API rules entered in the admin UI look similar. If list calls or saving a collection start returning 403, read the load balancer's request log for the rule that fired.

Enable CDN yourself (the module cannot), then confirm:

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Explore further

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/api/health"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`; the XSS probe then returns 200, because priority 100 allows you before the WAF rules.

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- Armor protects only the Gateway. A remaining external L4 IP on the Service (Lab 19 *Explore further*) is not protected.
- CDN caching in front of PocketBase can serve one user's API response to another if a response is cacheable; leave CDN off unless you have checked the cache headers. The realtime API uses long-lived server-sent events, which a CDN does not help.
- A CDN setting you add out-of-band is managed by GKE's Gateway controller, which may reset it when it reconciles the backend — re-check `enableCDN` after later updates.

#### Revert

```hcl
enable_cloud_armor = false
admin_ip_ranges    = []
enable_cdn         = false
```

The policy is detached and deleted. The Gateway stays, because `enable_custom_domain` is still `true`.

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

kubectl rollout restart "$WL" -n "$NS"   # a pod start reads secrets; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

*Verified on `App_GKE`, Group 22; not re-run on PocketBase.*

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

2. **Scale** — for PocketBase, don't: keep `min_instance_count = max_instance_count = 1`, because each extra replica is a separate, empty PocketBase on its own disk (Lab 4). Scale up the one pod instead (`cpu_limit`, `memory_limit` — the pod is replaced with the new size). On other modules you would change `min_instance_count` / `max_instance_count` and click **Update** on the deployment details page — the module owns the workload spec and the HPA, so scaling is a configuration change, not a manual `kubectl scale` (a manual edit is overridden by the HPA or the next apply). The HPA never scales below 1 replica, so `min_instance_count = 0` does not park the app; to free cluster capacity on a lab project, delete the deployment when you are done (Task 6).

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; the wrapper image is rebuilt with Cloud Build and the StatefulSet replaces its pod (a short gap; the data stays on `/pb_data` and PocketBase migrates it on start). Snapshot the disk first (Lab 17).

4. **Restart pods** to pick up rotated secrets or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # your own jobs, and the files-export CronJob
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Check what is using the disk** before it fills (uploaded files and PocketBase's own
   backups both land on `/pb_data`):

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'df -h /pb_data; du -sh /pb_data/* 2>/dev/null'
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # PocketBase server log
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="pocketbase"` for the app only (the container is named after `application_name`), or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

3. **Load-balancer view** — once the Gateway is active (Labs 19–21), **Network services → Load balancing** shows request rate, latency and backend health, and Cloud Armor decisions appear in the load balancer's request logs (`resource.type="http_load_balancer"`, field `jsonPayload.enforcedSecurityPolicy`).

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques, plus the failure modes observed when the App_GKE foundation was tested group by group on a live project, and PocketBase's own.

- **The apply succeeded but there is no workload (no namespace, no pods).** The module discovers the cluster and reads its status by impersonating `resource_creator_identity`; if that impersonation is denied, the status read fails. Older versions treated that as "no cluster" and skipped every Kubernetes resource while reporting success. The module now **fails the plan** with *"Cluster '…' was discovered … but its status could not be read"* and the exact `gcloud … --impersonate-service-account` command to reproduce it. Fix the impersonation grant, or (outside the platform) use the caller identity.
- **Pod not Ready / CrashLoopBackOff:** inspect events and logs:

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory (which reports `OOMKilled`). Check the probe path returns a literal 200 at the pod (Task 2, step 3).
- **Gateway 503 while the pod is Ready:** test `/api/health` at the pod (`kubectl port-forward`, Task 2). The Gateway health check needs a literal 200; if someone set `liveness_probe.path` to `/` (404) or `/_/` (307), or to the `/health` the variable descriptions mention, the Gateway fails it.
- **The create-admin screen is back and the collections are gone:** the pod started with an empty `/pb_data` — the PVC was disabled, re-pointed or replaced, or, with the PVC off, a `gcs_volumes` entry of your own named `storage` replaced the mount (Labs 7 and 14). Check `kubectl get pvc -n "$NS"` and the pod's volume mounts before anything else, and claim `/_/` again only after you know where the data went.
- **`database is locked` or a corrupted `data.db`:** SQLite needs a single writer on a block device. Check that only one pod runs (`max_instance_count = 1`) and that `/pb_data` is the PVC, not GCS Fuse or NFS (`df -h /pb_data`).
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. A Job that hits `job_active_deadline_seconds` reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (Lab 8; raise the quota or use binary memory suffixes), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **No external IP / `<pending>`:** `kubectl describe svc "$SERVICE" -n "$NS"`; an address quota (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) is exhausted — free unused addresses (`gcloud compute addresses list --filter="status=RESERVED"`).
- **Gateway returns 503 / 404 / no TLS:** wait 5–15 minutes after `PROGRAMMED` and up to an hour for the certificate. If it persists, test the health path at the pod — the Gateway health check needs a literal `200`, while kubelet accepts redirects. `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; trust the HTTP response through the LB.
- **A setting "applied" but nothing changed:** check the lab's *Watch out for* — `stateful_fs_group` (create-time only), the quota sizes, topology spread and `container_resources` (not forwarded), `enable_cloudsql_volume` and the database toggles (accepted and ignored, Lab 16), `service_annotations`/`service_labels` (create-time only), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, the registry retention settings (inert on a foundation), and misspelt object keys (dropped silently).
- **StatefulSet update fails with "Missing Resource Identity After Update":** a provider bug. Run **Update** again unchanged; in testing the second run completed both times.
- **Image build or mirror failed:** review **Cloud Build → History**; the workload keeps its previous image.
- **403 / permission errors from the app:** the pod runs as the Kubernetes SA bound by Workload Identity to `gke-sa-<PREFIX>`; each secret the app reads must grant that SA `secretAccessor` (the module does this for secrets it knows about — check with `gcloud secrets get-iam-policy`).

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace (and with it the `/pb_data` disk), Secret Manager secrets, GCS buckets,
Kubernetes Jobs, the Gateway and static IPs, the Cloud Armor policy, and monitoring objects. Resources owned by **Services_GCP**
(the VPC, GKE cluster, NFS server, registry) are managed separately and are
not removed here.

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (and their disks) if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Manual Jobs (`lab-cron-manual`) | Removed with the namespace; delete earlier with `kubectl delete job … -n "$NS"` |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; disabled/unused keys cost little. Destroy key versions in **Security → Key Management** if required |
| Lab 17 | Disk snapshots you took of `/pb_data` | `gcloud compute snapshots list --filter="name~pocketbase-lab"`, then `gcloud compute snapshots delete` |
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

### PocketBase-specific notes for Tasks 3–6

- **`/pb_data` is the deployment.** The SQLite database, uploaded files and settings all live on
  the PVC `data-$SERVICE-0`. Never disable the PVC or change its mount path on a running
  PocketBase (Lab 7), and snapshot it before upgrades (Lab 17).
- **First administrator.** Sign in as `admin@example.com` with the password read by
  `gcloud secrets versions access latest --secret=<admin_password_secret> --project "$PROJECT"`.
  The container creates the account at its start, before the site is public. A site that
  already has users is not changed: on an existing site, check the user list for accounts
  you do not know.
- **The generated password does not sign in:** it is the *first* password. The deployment
  never changes an existing account, and the secret does not follow a password you choose in
  PocketBase.
- **One replica only.** Each StatefulSet replica has its own disk and its own SQLite database
  (Lab 4).
- **Health path.** `/api/health` is public and returns 200; `/` returns 404 by design. Use
  `/api/health` for probes and uptime checks.
- **App settings live in the database.** SMTP, OAuth2 providers, S3 storage and backups are
  configured in the admin UI, not through module variables, so they survive redeploys only as long
  as `/pb_data` does.
- **Tear-down.** Deleting the deployment deletes the namespace — and the `/pb_data` disk with it —
  plus the buckets (`force_destroy`). Download a PocketBase backup or snapshot the disk first.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them. Many are declared only to mirror the foundation: `PocketBase_GKE/main.tf` does not pass them on, so changing them has no effect — those rows say so.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | The description of the module. (e.g., "PocketBase GKE: Deploy the PocketBase open-source backend on GKE Autopilot.") |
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
| `application_description` | `"PocketBase on GKE Autopilot"` | Yes | Brief description of the application's purpose. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_image_source` | `"custom"` | Yes | Determines how the container image is sourced. Use 'prebuilt' to deploy an existing image URI directly, or 'custom' to build the image from source. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_image` | `""` | Yes | Image URI. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_port` | `8090` | Yes | TCP port that the PocketBase container listens on. For PocketBase this is always 8090 (set via PocketBase_Common); this variable is not forwarded to App_GKE and has no effect. |
| `container_resources` | see `variables.tf` | Yes | CPU/Memory limits for the PocketBase container. When set, overrides cpu_limit and memory_limit. Example: &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_build_config` | see `variables.tf` | Yes | Build Config. Not referenced — setting this variable has no effect on deployment in this application module. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Cloud SQL Auth Proxy socket mount path. Not referenced — PocketBase has no Cloud SQL database. |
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
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Not referenced — PocketBase has no SQL database; the database_type is fixed to NONE by PocketBase_Common. **Because this field is not forwarded, the foundation's own `database_type` input stays `"POSTGRES"`, so its plan-time guards for no-database apps do not fire on this module (Lab 16).** |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance. Not referenced — PocketBase has no SQL database. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance. Not referenced — PocketBase has no SQL database. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR range for the inline GKE subnet. Not referenced — setting this variable has no effect on deployment in this application module. |
| `application_database_name` | `"pocketbasedb"` | Yes | Database name for Cloud SQL. Not referenced — PocketBase has no SQL database. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"pocketbaseuser"` | Yes | Database user for Cloud SQL. Not referenced — PocketBase has no SQL database. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `enable_postgres_extensions` | `false` | Yes | Enable PostgreSQL extensions. Not referenced — PocketBase has no SQL database. |
| `postgres_extensions` | `[]` | Yes | PostgreSQL extensions to install. Not referenced — PocketBase has no SQL database. |
| `enable_topology_spread` | `false` | Yes | Adds Kubernetes TopologySpreadConstraints. Not referenced — setting this variable has no effect. |
| `topology_spread_strict` | `false` | Yes | Controls the whenUnsatisfiable behaviour of the topology spread constraint. Not referenced — setting this variable has no effect. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Binary Authorization enforcement mode. Not referenced — setting this variable has no effect on deployment in this application module. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values to inject directly into Kubernetes Secrets, bypassing Secret Manager data source reads. Not referenced — setting this variable has no effect on deployment in this application module. |
| `scripts_dir` | `""` | Yes | Path to initialisation scripts directory. Not referenced — setting this variable has no effect on deployment in this application module. |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `enable_redis` | `false` | Yes | **Not forwarded here: `PocketBase_GKE/main.tf` passes `enable_redis = false` to the foundation as a constant (Lab 15). The platform still reads this default to decide whether to provision the NFS+Redis VM.** Injects `REDIS_HOST`, `REDIS_PORT` and (without a password) `REDIS_URL`. Requires a host: `redis_host`, or NFS (plan-time check). Set `false` for apps that do not use Redis. |
| `redis_host` | `""` | Yes | **Not forwarded on this module.** Redis host; empty = the NFS server's IP (Redis is co-hosted on the Services_GCP NFS VM). |
| `redis_port` | `"6379"` | Yes | **Not forwarded on this module.** Port; validated as a number at plan time. |
| `job_execution_wait_timeout` | `900` | Yes | **Not forwarded on this module; PocketBase has no db-create job.** Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
| `extra_service_ports` | `[]` | Yes | Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod. Mirrors the App_GKE variable to satisfy convention checks; declared but NOT forwarded by this module, so setting it has no effect here. Defaults to an empty list, which renders exactly the Service this module rendered before. |
| `prereq_gke_master_cidr_override` | `""` | **No** | **Not forwarded on this module.** Inline cluster control-plane `/28`. Inline only. |
| `job_active_deadline_seconds` | `3600` | Yes | Wall-clock budget for a Kubernetes Job, measured from JOB CREATION - not from pod start. On Autopilot that distinction matters: the cluster scales to zero, so the first job after an idle period waits for a node to be provisioned and that wait is deducted from this budget before any work begins. It is also a single budget shared across all backoff_limit retries. Declared here to mirror the Foundation; main.tf does not forward it, so App_GKE's own default applies - the same inert pattern as job_execution_wait_timeout. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Size the PocketBase pod, see why it must stay at one replica, and learn which runtime settings take effect only at creation |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend Config | Lock the namespace down with a NetworkPolicy, prove PocketBase still serves through the Gateway, and tune shutdown and rollout timing |
| Lab 7 — StatefulSet / PVC | Read the StatefulSet and `/pb_data` disk the baseline already has, and **prove** PocketBase's data survives a pod replacement |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota, and see that only the on/off switch is wired on this module |
| Lab 9 — Reliability | See why a single-replica PocketBase gets no PodDisruptionBudget, and why a second replica is not a spare |
| Lab 10 — Observability | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Mount the shared NFS share, prove files survive a restart, and see why PocketBase's SQLite must never live there |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it, and encrypt it with CMEK |
| Lab 15 — Redis Cache | See that Redis is hardwired off in this wrapper, and why PocketBase has no use for it |
| Lab 16 — Database Backend | Understand PocketBase's "no Cloud SQL" configuration, and why the foundation's database guards do not fire on this module |
| Lab 17 — Backup & Maintenance | See how the scheduled files backup covers this site without a database, and how to protect `/pb_data` with a snapshot of your own |
| Lab 18 — Custom SQL Scripts | See why custom SQL scripts are accepted and do nothing on PocketBase, which has no Cloud SQL database |
| Lab 19 — Access & Networking | Read back the Gateway API load balancer PocketBase is published through by default, its `nip.io` certificate and health check, and add your own domain |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of the app with IAP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
