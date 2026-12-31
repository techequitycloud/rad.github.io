---
title: "Budibase on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Budibase on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Budibase on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Budibase_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the image
build, the first deploy and the Gateway certificate; each feature lab 10–40 minutes; every lab
end to end about 7–8 hours.

Budibase is an open-source low-code platform for building internal tools, forms and portals on
top of your data. The **Budibase on GKE Autopilot** module runs the all-in-one `budibase/budibase`
image, which bundles CouchDB, MinIO, Redis and the Budibase server, worker and nginx proxy in
**one container** serving HTTP on port 80. The module builds a thin wrapper image with Cloud Build
(`FROM budibase/budibase:<application_version>`, default `3.39.29`; it only pins the tag) and runs
it as a single-replica **StatefulSet** on the shared GKE Autopilot cluster, with a 20 GiB
persistent disk (PVC) mounted at **`/data`** — where CouchDB keeps its databases
(`/data/couch/dbs`) and MinIO its objects (`/data/minio`). There is **no Cloud SQL database**
(`database_type = "NONE"`) and no Cloud SQL proxy sidecar. It is published through a Gateway with
a Google-managed certificate on a `<a-b-c-d>.nip.io` hostname. It is a thin wrapper: the
Budibase-specific pieces (the wrapper Dockerfile, seven generated internal credentials in Secret
Manager — `INTERNAL_API_KEY`, `JWT_SECRET`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`,
`API_ENCRYPTION_KEY`, `REDIS_PASSWORD`, `COUCH_DB_PASSWORD` — the generated password of the first administrator, and
the environment
`BUDIBASE_ENVIRONMENT=PRODUCTION`, `SELF_HOSTED=1`, `COUCH_DB_USER`, `LOG_LEVEL`) come from the
shared Budibase application configuration, and everything else — networking, secrets, jobs,
security and monitoring — comes from the App_GKE foundation.

This lab is about operating the **GKE module and the Google Cloud platform**, not Budibase's
app-building features. It is many labs in one: everyone deploys and verifies a baseline, then you
pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  signing in as the first Budibase administrator. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Two groups (database, custom SQL) have
  nothing to act on because there is no database; their labs explain why and show the guards.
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
| Task 1 | 1 | Deploy Budibase with defaults, sign in as the administrator, and find every resource it created | 45–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size the Budibase pod, see why it must stay at one replica, and learn which runtime settings take effect only at creation | 20 min | Yes (larger pod) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Lock the namespace down with a NetworkPolicy, prove Budibase still serves through the Gateway, and tune shutdown and rollout timing | 25 min | No | Service mesh / multi-cluster need platform features (optional) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Read the StatefulSet and `/data` disk the baseline already has, and **prove** Budibase's data survives a pod replacement | 25 min | No (the baseline disk) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why a single-replica Budibase gets no PodDisruptionBudget, and add zone-spread constraints | 15 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Mount the shared NFS share, prove files survive a restart, and see why Budibase never writes there | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root app user, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Read exactly which Redis variables the module would inject, and why Budibase keeps its own bundled Redis | 15 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Understand Budibase's "no database" configuration and the plan-time guards that keep it consistent | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See the scheduled backup of the `/data` disk, set how long archives are kept, and export your Budibase apps as well | 15 min | No | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | See why custom SQL scripts are refused on Budibase, which has no SQL database | 5 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Read back the Gateway API load balancer Budibase is published through by default, its `nip.io` certificate and health check, and add your own domain | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of the app with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Budibase from the RAD platform, sign in as its administrator, and locate every
  resource it provisions in the cluster and the project.
- Prove that Budibase's data lives on its persistent disk and survives a pod replacement.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket, secret or policy back.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Artifact Registry, and shared
  service accounts this module depends on). You do not need to deploy this yourself first — the
  platform automatically detects whether it already exists in the target project and provisions
  it before this module if not (see Task 1).
- A Google Cloud project with **billing enabled**, and regional `SSD_TOTAL_GB` quota for one
  20 GiB disk.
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
export APP="budibase"           # application_name (Group 3) — change if you chose another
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
export WL="sts/$SERVICE"                   # Budibase runs as a StatefulSet (the PVC is on by default)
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

What the defaults give you: one Budibase pod (2 vCPU / 4 GiB) and exactly one replica
(`min_instance_count = max_instance_count = 1`); a **StatefulSet** (because
`stateful_pvc_enabled = true`) with a 20 GiB `standard-rwo` disk at `/data`; no database, no Cloud
SQL proxy, no NFS and no Redis from the platform (`database_type = "NONE"`, `enable_nfs = false`,
`enable_redis = false`); a Gateway with a reserved global IP, a Google-managed certificate and a
`<ip-with-dashes>.nip.io` HTTPS hostname (`enable_custom_domain = true`); the seven internal
credentials and the administrator's password in Secret Manager, synced into the namespace; and buckets `gcs-<service>-data`,
`gcs-<service>-storage` (added by the Budibase configuration) and `gcs-<service>-backups`.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Budibase (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   wrapper image with Cloud Build (`FROM budibase/budibase:3.39.29`), creates the secrets, the
   namespace, the Kubernetes Secrets synced from Secret Manager and the buckets, then the
   StatefulSet (whose PVC is created with it) and the Gateway. Budibase initialises its bundled
   CouchDB and MinIO itself on first start; there is no setup job. A first deploy takes roughly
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

   Expect a StatefulSet `$SERVICE` with one pod `$SERVICE-0` (`1/1` — no proxy sidecar), a PVC
   `data-$SERVICE-0` of 20Gi, no database jobs, the CronJob `$SERVICE-files-export` (Lab 17), and a Gateway
   `${PREFIX}-gateway`.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the Budibase Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`, so nothing can bypass IAP
   (Lab 20) or Cloud Armor (Lab 21).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |
| `project_id` | *(required)* | **No** | The GCP project ID where resources deploy. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** `/builder` is the path of the liveness and readiness probes and of the Gateway
   health check, which needs a literal `200`:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/builder"                    # 200
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "${URL}/"           # 301 …/builder
   curl -s "${URL}/api/system/status"; echo                                     # {"health":{"passing":true},…}
   ```

   *All three were observed through the Gateway in the 2026-09-11 baseline.* `/api/system/status` is answered by
   the worker process, not the server, so it shows the worker is up; `/builder` shows the server
   is.

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour. Meanwhile reach the pod
   > through a port-forward: `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, then
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/builder`.

2. **Check what Budibase was told** (names only for secrets):

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c \
     'for v in BUDIBASE_ENVIRONMENT SELF_HOSTED COUCH_DB_USER LOG_LEVEL REDIS_HOST NFS_SERVER_IP DB_HOST; do echo "$v=$(printenv $v)"; done; printenv | cut -d= -f1 | grep -E "^(INTERNAL_API_KEY|JWT_SECRET|MINIO_ACCESS_KEY|MINIO_SECRET_KEY|API_ENCRYPTION_KEY|REDIS_PASSWORD|COUCH_DB_PASSWORD)$"'
   ```

   Expected: `BUDIBASE_ENVIRONMENT=PRODUCTION`, `SELF_HOSTED=1`, a `COUCH_DB_USER` and
   `LOG_LEVEL`; `REDIS_HOST`, `NFS_SERVER_IP` and `DB_HOST` empty; and the seven credential names
   present. *`REDIS_HOST` unset with Redis running inside the pod was observed in the 2026-09-11 baseline.*

3. **Sign in as the administrator.** Budibase already created the account, so nobody else can claim
   the site. Read the password (the secret's name is also the deployment output
   `admin_password_secret`):

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~budibase AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Open `$URL/builder` in a browser, sign in with the email in `admin_email` (default
   `admin@example.com`) and this password, change the password, then create an app to confirm
   writes work.

4. **See what the baseline provisioned:**

   ```bash
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # just the Budibase container
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /data                 # the 20G block disk
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /data                    # couch, minio, …
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud secrets list --project="$PROJECT" --filter="name~budibase" --format="value(name)"
   ```

   Expect the three buckets listed in Task 1 (nothing mounts them) and eight
   `secret-<tenant><hash>-budibase-…` secrets (seven credentials and `…-admin-password`). *`/data` as an ext4 block PVC holding
   `/data/couch/dbs` and `/data/minio` was observed in the 2026-09-11 baseline.*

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
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources. (e.g., &#123; environment = "dev", team = "support" }) |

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `App_GKE Application - GKE Dashboard (…)`. Google sends a verification email to new notification addresses.

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/builder" >/dev/null; done`) to see request and CPU panels move.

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

**You will:** set a display name and description and find where they surface · understand why `application_name` is fixed · see what `application_version` does on a custom build.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` makes the dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"budibase"` | **No** | Internal identifier for the application. Must be lowercase. (e.g., 'budibase') |
| `application_display_name` | `"Budibase"` | Yes | Human-readable name for the application. (e.g., 'Budibase Low-code Platform') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application. (e.g., 'Budibase low-code platform on GKE Autopilot') |
| `application_version` | `"3.39.29"` | Yes | Budibase release to run, as an exact tag of its image. 'latest' means the tested release 'v4.6.0', so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. |
| `admin_email` | `"admin@example.com"` | **No** | Sign-in email of the first administrator, created with a generated password (Secret Manager, output `admin_password_secret`). Only used while the site has no user yet. (e.g., 'admin@example.com') |

#### Step 1 — Configure

```hcl
application_display_name = "Budibase (lab)"                    # shows up in the dashboard title
application_description  = "Budibase lab deployment"           # recorded as the workload description
```

#### Step 2 — Apply

**Update**. Only the dashboard is updated in place; no workload change. ~3 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Budibase (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

Expected: the dashboard title contains `Budibase (lab)`; the workload is still `$SERVICE`. *Verified on `App_GKE`; not re-run on Budibase.*

#### Explore further

- **Version bump:** set `application_version` to an exact tag from Docker Hub's `budibase/budibase` page. It is passed to the wrapper build as `BUDIBASE_VERSION` (not `APP_VERSION`, which the foundation sets itself), so the tag you choose is the tag you get. Watch **Cloud Build → History** for the build, then confirm the new image: `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. The pod is replaced and Budibase upgrades the data on `/data` in place — export your apps first (Lab 17); there is no going back to the old tag with the upgraded data.

#### Watch out for

- A version bump rebuilds the image — it tests Cloud Build as much as the module. A tag that does not exist fails the build and the workload keeps the previous image.
- Budibase runs as a single-replica StatefulSet, so a version rollout has a brief outage while the old pod stops and releases the disk before the new one starts.

#### Revert

```hcl
application_display_name = "Budibase"
application_description  = "Budibase Open-source Low-code Platform on GKE Autopilot"
application_version      = "3.39.29"     # only if you bumped it; triggers another build
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size the Budibase pod, understand why it must stay at one replica, and learn which runtime settings are applied only when the workload is created.

**You will:** read the runtime settings back · lengthen the load-balancer timeout · change the size of the pod and see it replaced · see why a second replica would split Budibase's data.
**Time:** 20 min · **Cost:** the larger pod is billed for its size until you revert · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Kubernetes workload is deployed. Set to false to provision infrastructure only. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enables Vertical Pod Autoscaling for automatic CPU/memory request adjustment. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. 'prebuilt' or 'custom'. |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas. Budibase runs as a single-instance StatefulSet (one PVC on /data holds all state), so keep at 1. |
| `container_image` | `""` | Yes | Image URI deployed to GKE. Leave blank to use the built or default image. |
| `container_port` | `80` | Yes | TCP port Budibase listens on inside the container. The all-in-one image's nginx proxy serves the whole app on port 80 — the container_port and K8s probes MUST be 80. |
| `container_resources` | see `variables.tf` | Yes | CPU/Memory limits and requests for the Budibase container. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds for a backend pod response. (e.g., 300) |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version for the Kubernetes Service backend. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image from its source registry into Artifact Registry. Always true for Budibase (Docker Hub image). |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar for PostgreSQL connections. Budibase bundles its own CouchDB and uses no external SQL database, so this defaults false. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Path for the Cloud SQL Auth Proxy Unix socket. (e.g., '/cloudsql') |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |

**Why one replica.** Each StatefulSet replica gets its **own** PVC (`data-$SERVICE-0`,
`data-$SERVICE-1`, …) and therefore its own CouchDB and MinIO. A second pod would be a second,
empty Budibase, and the Gateway would send users to either. Keep
`min_instance_count = max_instance_count = 1`.

#### Step 1 — Configure

```hcl
timeout_seconds    = 600        # LB backend timeout — long builder requests and imports
container_resources = {
  cpu_limit    = "3000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "6Gi"
  cpu_request  = "1000m"
  mem_request  = "4Gi"          # mem_request — a misspelt key is silently dropped
}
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

Expected: the resource columns show the sizes you set (`3` CPU / `6Gi` limits, `1` CPU / `4Gi`
requests; Autopilot can round a size up to one it allows): the pod is replaced with the new size.
*The new size is read from the code (`App_GKE/container_sizes.tf`); the rest is verified on
`App_GKE`, Group 4; not re-run on Budibase.*

**The Budibase sizing.** The Budibase configuration sets 2 vCPU / 4 GiB through
`container_resources`; five processes (CouchDB, MinIO, Redis, server, worker, behind nginx) share
it. Do not go below 4 GiB without measuring: an out-of-memory kill restarts every one of them.

#### Explore further

- `enable_vertical_pod_autoscaling = true` (with `min_instance_count = 1`) replaces the HPA with a
  VPA that resizes the pod by recreating it — read its recommendation with
  `kubectl get vpa -n "$NS"` before trusting it. *Code only on Budibase.*
- `container_image_source = "prebuilt"` with `container_image = "budibase/budibase:<tag>"` would
  skip the wrapper build and mirror the upstream image (*code only*).

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.
- `container_port` must stay 80 (the bundled nginx), and `enable_cloudsql_volume = true` is refused
  at plan time: there is no database for the proxy. `cloudsql_volume_mount_path` and
  `container_protocol` have nothing to act on.

#### Revert

```hcl
timeout_seconds     = 300
container_resources = { cpu_limit = "2000m", memory_limit = "4Gi" }
```

---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Deliver configuration and secrets to the pod safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** create a Secret Manager secret and inject it as an env var · add plain env vars · watch a value named like a token become a `secretKeyRef` · read the rotation schedule.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Static environment variables injected into the Budibase container. (e.g., &#123; NGINX_SERVER_NAME = "_" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager references injected as environment variables. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_rotation_period` | `"2592000s"` | Yes | Secret rotation schedule. (e.g., '2592000s' for 30 days) |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created or updated. (e.g., 30) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/builder"   # placeholder replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/builder / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/builder
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
JWT_SECRET_ID=$(gcloud secrets list --project="$PROJECT" --filter="name~budibase-jwt-secret" --format="value(name.basename())" --limit=1)
gcloud secrets describe "$JWT_SECRET_ID" --project="$PROJECT" --format="yaml(rotation)"
```

A pod that is `Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting. Budibase ignores the `LAB_*` variables; they only demonstrate delivery. **Do not override or rotate the seven internal credentials** — Budibase keys its stored data with them, and a new value makes existing data on `/data` unreadable. *Verified on `App_GKE`, Group 5; not re-run on Budibase.*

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

> **Objective:** isolate the Budibase namespace with a NetworkPolicy and tune shutdown and rollout timing, while keeping the load balancer path working.

**You will:** enable network segmentation; prove Budibase still serves through the Gateway; tune grace period and rollout timeout.
**Time:** 25 min · **Cost:** none · **Prerequisites / external setup:** Multi-Cluster Services needs a registered fleet; service mesh needs Cloud Service Mesh — both optional and not required for this lab.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Yes | Enables Multi-Cluster Services (MCS) for the application. Not shown in the form: this setting has no effect; the app runs in one cluster. |
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. |
| `workload_type` | `null` | **No** | Kubernetes workload type. (e.g., 'Deployment' or 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Yes | Seconds Kubernetes waits after sending SIGTERM before forcibly terminating the container. (e.g., 60) |
| `enable_network_segmentation` | `false` | **No** | Creates Kubernetes NetworkPolicy resources to restrict traffic between pods. |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster. Leave empty to auto-discover. |
| `namespace_name` | `""` | **No** | Kubernetes namespace for the application. Leave empty to auto-generate. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"ClientIP"` | Yes | Session affinity mode for the Kubernetes Service. |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes rollout to complete. (e.g., 1800) |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"
```

#### Step 2 — Apply

Creates one NetworkPolicy; the pod template changes (grace period), so the Budibase pod is replaced (its data stays on the PVC). 5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# Budibase still serves through the Gateway; its bundled services talk over localhost, so
# the policy has nothing inside the pod to block
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/builder"                            # 200
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

The policy allows traffic inside the namespace, from Google's load-balancer and health-check
ranges, DNS, the Cloud SQL instance's private IP, the NFS server and Redis. Budibase uses none
of the last three; its outbound calls to your data sources (REST APIs, external databases) need
an egress rule the policy may not have — test a data source after enabling it. *Code only for
that case.* *Verified on `Odoo_GKE`, Group 6; not re-run on Budibase.*

#### Explore further

- Start a throwaway pod in another namespace and try to reach Budibase directly — it should time out:
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/builder`.
- Read the egress rules; the Cloud SQL rule is present even though Budibase has no database.

#### Watch out for

- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app (and recreates the Gateway and its reserved IP). If you ever pin them, pin them to the
  derived values you see today (`$CLUSTER`, `$NS`).
- `deployment_strategy` applies to a Deployment only. Budibase is a StatefulSet, which replaces its single pod in place (`stateful_update_strategy`, Lab 7): the old pod stops and releases the disk before the new one mounts it.
- Turning on `configure_service_mesh` or `enable_multi_cluster_service` without the platform
  feature behind it fails the apply or does nothing useful.

#### Revert

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** read the StatefulSet and `/data` disk the baseline already has, and prove Budibase's data survives a pod replacement.

**You will:** read the StatefulSet, PVC and mount back · write a marker and create a Budibase app, delete the pod, and find both again · move future disks to HDD.
**Time:** 25 min · **Cost:** the baseline already pays for one 20 GiB disk (kept until you delete it) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **No** | Enables PVC templates in the StatefulSet spec. Budibase keeps ALL state (bundled CouchDB documents + MinIO objects) on /data, so this MUST be true — a block PVC mounted at /data (see stateful_pvc_mount_path). Setting true auto-resolves the workload to a StatefulSet. |
| `stateful_pvc_size` | `"20Gi"` | Yes | Storage size for each StatefulSet PVC. Budibase's CouchDB + MinIO object store grow with app data/attachments, so size generously. (e.g., '20Gi') |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Path inside the pod where the per-pod PVC is mounted. (e.g., '/var/lib/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | StorageClass for the StatefulSet PVCs. (e.g., 'standard-rwo') |
| `stateful_headless_service` | `null` | **No** | Creates a headless Kubernetes Service for stable DNS entries. Defaults to the module's built-in logic when null. |
| `stateful_pod_management_policy` | `null` | Yes | Controls pod creation order in the StatefulSet. Defaults to 'OrderedReady' when null. |
| `stateful_update_strategy` | `null` | Yes | Update strategy for the StatefulSet. Defaults to the module's built-in logic when null. |
| `stateful_fs_group` | `0` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Set to 0 to leave unset. |

**This is Budibase's storage.** `stateful_pvc_enabled = true` with `workload_type` left `null`
makes the workload a StatefulSet with a 20 GiB disk at `/data`, and CouchDB (`/data/couch/dbs`)
and MinIO (`/data/minio`) keep everything there. Nothing else in the module holds Budibase data.

#### Step 1 — Configure

Start with Step 3 to read the baseline back. Then, optionally, add a headless Service and pin the
storage class for any future disk:

```hcl
stateful_headless_service  = true
stateful_pvc_storage_class = "rad-hdd-rwo"    # HDD for NEW disks only; the existing PVC keeps its class
```

Leave `stateful_pvc_enabled`, `stateful_pvc_mount_path` and `stateful_pvc_size` as they are.

#### Step 2 — Apply

**Update**. A headless Service is added; the existing PVC is unchanged (no plan diff for its
class). ~3 minutes.

#### Step 3 — Verify

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 20Gi standard-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None (after the apply)
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /data      # a real block device, ~20G

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /data/lab7-marker.txt'
# ...and in the browser, create an app called "lab7" in the Budibase builder
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /data/lab7-marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/builder"                     # 200
```

Then sign in again: the administrator and the `lab7` app are still there. *A write–restart–read
across a pod replacement was proven on Budibase in the 2026-09-11 baseline: the marker read back byte-identical,
CouchDB kept its databases and MinIO its objects. The headless Service and storage-class change are
verified on `App_GKE` (Group 7).*

#### Explore further

- Try `stateful_pvc_mount_path = "/opt/budibase/storage"` together with `enable_nfs = true`: the
  plan fails — *"A container cannot mount two volumes at one path."*
- Set `workload_type = "Deployment"` with the PVC still on: the plan fails rather than silently
  dropping the disk.

#### Watch out for

- **Never set `stateful_pvc_enabled = false` or change `stateful_pvc_mount_path`** on a running
  Budibase: the new pod has an empty `/data`, which is a fresh Budibase. The old disk is kept but
  no longer mounted.
- `stateful_pvc_size` is the size of **new** disks. The form allows a larger value later, but
  growing the existing PVC is not something this module does; check `kubectl get pvc` after any
  change.
- `stateful_fs_group` (default `0`, unset) is create-time only on a StatefulSet: changing it later
  applies green and changes nothing.
- The default class is SSD-backed and the regional `SSD_TOTAL_GB` quota is small on lab projects;
  scaling to zero **keeps** the PVC.
- `stateful_pod_management_policy` and `stateful_update_strategy` only matter with more than one
  replica or a staged rollout; Budibase runs one.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a
  provider bug). The change has usually landed: run **Update** again unchanged. It hit Budibase in
  the 2026-09-11 baseline, and a plain re-apply converged.

#### Revert

```hcl
stateful_headless_service  = null
stateful_pvc_storage_class = "standard-rwo"
```

Delete the marker if you like: `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- rm /data/lab7-marker.txt`.

---

### Lab 8 — Resource Quota (Group 8)

> **Objective:** Cap the total CPU, memory and object counts the namespace may use, sized so normal rollouts still fit.

**You will:** create a ResourceQuota with headroom · read live usage against it · see the plan reject a bare-integer memory value.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Creates a Kubernetes ResourceQuota in the application namespace. |
| `quota_cpu_requests` | `""` | Yes | Total CPU requests allowed across all pods in the namespace. |
| `quota_cpu_limits` | `""` | Yes | Total CPU limits allowed across all pods in the namespace. |
| `quota_memory_requests` | `""` | Yes | Total memory requests allowed across all pods (must use binary suffix e.g. '4Gi'). |
| `quota_memory_limits` | `""` | Yes | Total memory limits allowed across all pods (must use binary suffix e.g. '8Gi'). |

#### Step 1 — Configure

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
```

`quota_max_pods`, `quota_max_services` and `quota_max_pvcs` are declared on this module but **not
forwarded** by `Budibase_GKE/main.tf`, so the foundation's own defaults apply to those counts
whatever you set.

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; pods are unaffected. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Expected: `Used` shows the running Budibase pod (there is no proxy sidecar) under `Hard`. Size the quota for **two** pods' worth of requests (4 vCPU / 8 GiB at the defaults) so a replacement pod can always be admitted. *Verified on `App_GKE`, Group 8; not re-run on Budibase.*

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

> **Objective:** understand what the reliability settings can and cannot do for a single-replica Budibase.

**You will:** see that no PodDisruptionBudget exists at one replica · add topology spread constraints and read them on the pod spec · learn why a second replica is not an availability option here.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget to limit simultaneous pod unavailability. |
| `pdb_min_available` | `"1"` | Yes | Minimum pods available during voluntary disruptions. (e.g., '1', '50%') |
| `enable_topology_spread` | `false` | Yes | Adds TopologySpreadConstraints to distribute pods evenly across zones. |
| `topology_spread_strict` | `false` | Yes | When true, uses 'DoNotSchedule' whenUnsatisfiable. |

**Why the usual recipe does not apply.** Reliability on GKE normally means two or more replicas
and a PodDisruptionBudget that lets one be evicted. A second Budibase replica gets its own PVC and
its own empty CouchDB (Lab 4), so it is not a spare. With `max_instance_count = 1` the module
**skips the PDB** even though `enable_pod_disruption_budget = true`, because a budget on one pod
would either allow no evictions (blocking node upgrades) or protect nothing. Budibase therefore
has a short outage when Autopilot drains its node; the replacement pod is scheduled in the
zone of its disk and mounts the same PVC.

#### Step 1 — Configure

```hcl
enable_topology_spread = true
topology_spread_strict = false   # safe with one replica
```

#### Step 2 — Apply

**Update**. The pod template gains the spread constraints, so the StatefulSet replaces its pod (the
data stays on the PVC). You may see the provider's "Missing Resource Identity" error — re-run
**Update**. ~5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get pdb -n "$NS"                                    # No resources found (one replica)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

*Verified on `App_GKE`, Group 9 — spread constraints; not re-run on Budibase.* The PDB skip at one replica is read from the code (`App_GKE/pdb.tf`) — *code only*. With one pod the constraints have nothing to spread; they matter only if you ever run more.

#### Watch out for

- `pdb_min_available` is read only when a PDB is created, which needs more than one replica.
- A zonal persistent disk pins the pod to the disk's zone; topology spread cannot move it.

#### Revert

```hcl
enable_topology_spread = false
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** Tune the probes that decide when a pod is started, alive and ready, and add synthetic and metric-based monitoring.

**You will:** set probe timings and see them on the live pod · create an uptime check against the default `nip.io` host · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Liveness probe configuration. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup probe configuration. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Kubernetes startup probe configuration for Budibase. |
| `liveness_probe` | see `variables.tf` | Yes | Kubernetes liveness probe configuration for Budibase.  App_GKE mirrors this probe into the Gateway HealthCheckPolicy, and the GCP Backend Service requires a LITERAL 200 while kubelet accepts any 2xx/3xx. Measured at the pod IP: / -> 301 (to /builder), /api/health -> 404, /health -> 200, /api/system/status -> 200, /builder -> 200. Probing / left the Gateway serving 503 indefinitely behind a Ready pod. /builder is chosen over the purpose-built /health deliberately: the bundled nginx proxies /health and /api/system/* to the WORKER on 127.0.0.1:4002, while /, /builder and /app -- all real user traffic -- go to the SERVER on 127.0.0.1:4001. A check on /health would therefore return 200 from a live worker even if the server were dead, and the Gateway would keep routing users to a pod that cannot serve a page. The health check must exercise the upstream that real requests hit. |

#### Step 1 — Configure

**Which probe fields are live on this module.** Budibase's probes come from `startup_probe` and
`liveness_probe`, which the Budibase application configuration hands to the foundation.
`liveness_probe` drives the liveness **and** readiness probes, and the Gateway's
`HealthCheckPolicy` mirrors it. `startup_probe_config` and `health_check_config` are declared and
forwarded but the foundation does not read them while the application configuration supplies
probes, so changing them applies green and changes nothing on the pod. The Budibase configuration
also defines a `readiness_probe` that nothing reads. The defaults:

- `startup_probe` — **HTTP** `GET /`, 60 s initial delay, 10 s timeout, every 15 s, 30 failures
  allowed (about 8 minutes). `/` answers 301, which kubelet accepts.
- `liveness_probe` — **HTTP** `GET /builder`, 60 s initial delay, 5 s timeout, every 30 s,
  3 failures. `/builder` returns a literal 200 from the Budibase **server** process, which is what
  the Gateway health check needs.

Add monitoring:

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/builder"    # the server process; a literal 200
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
# liveness/readiness: httpGet /builder, initialDelaySeconds 60, timeoutSeconds 5, periodSeconds 30, failureThreshold 3
# startup:            httpGet /,        initialDelaySeconds 60, periodSeconds 15, failureThreshold 30
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /builder

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /builder   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions. *The `/builder` probe and Gateway health check were verified on Budibase in the 2026-09-11 baseline; the uptime check and alert policy on `App_GKE` (Group 10).*

#### Explore further

- Change `health_check_config.path` to `/nope` and apply: the pod's probes do not change — read them back as above. That is the inert field, demonstrated.
- Compare `/health` and `/builder` at the pod: both return 200, but `/health` is proxied to the worker on port 4002 and `/builder` to the server on 4001. A check on `/health` would stay green while the server was down.
- Break the liveness probe on purpose (`liveness_probe.path = "/nope"`): Budibase returns 404, kubelet restarts the container every `failure_threshold × period_seconds`, and `kubectl get pods` shows restarts climbing. Revert promptly.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host: a LoadBalancer Service with `reserve_static_ip = true` (probed as `<ip>.nip.io` over HTTP), a custom domain, or the Gateway with `enable_custom_domain = true`. On an ephemeral IP or a ClusterIP service the check is silently skipped.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error and the default is used. Check spelling.
- A probe path that returns 3xx or 204 keeps kubelet happy but fails the Gateway health check (which needs a literal 200). Budibase's `/` returns 301 — exactly the defect fixed in the baseline round — so never set `liveness_probe.path = "/"`.
- `/api/health` does not exist on Budibase (404).

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/" }
alert_policies      = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** add an ordered chain of init jobs (Budibase has none of its own) · add a CronJob and run it on demand · add an `nginx` sibling and call it from inside the app container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes Jobs to run before the application starts. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | Scheduled cluster tasks. |
| `additional_services` | `[]` | **No** | Sidecar or helper GKE services deployed alongside Budibase. Removing an entry that has a persistent_volume deletes that disk with its data. |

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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- node -e \
  "fetch(process.env.NGINX_URL).then(r => console.log(r.status))"
# 200
```

*Verified on `App_GKE`, Group 11; not re-run on Budibase.* Adding `additional_services` changes the pod template, so the Budibase pod is replaced; its data stays on the PVC.

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Budibase has **no default initialization job**, so nothing needs restating; jobs run in their own pods and cannot reach the CouchDB inside the Budibase pod except through its HTTP endpoints.
- Budibase ignores `NGINX_URL`; the sibling only demonstrates the injected URL. The `node -e` call assumes the image's Node.js has `fetch` (Node 18+) — *not verified on this image*.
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
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger for automatic deployment from GitHub. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository. |
| `github_token` | `""` | Yes | GitHub Personal Access Token for Cloud Build authentication. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced Trigger Config — branches, files, etc. |
| `enable_cloud_deploy` | `false` | **No** | Switches CI/CD to a managed Cloud Deploy pipeline. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Cloud Deploy promotion pipeline stages. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image for Binary Authorization. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the cluster checks them and the project's policy requires attestations. Both are set in Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Step 1 — Configure

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` is declared on this module but **not forwarded** by
`Budibase_GKE/main.tf`, so the foundation's default (`ALWAYS_ALLOW`: every image runs) applies whatever you set.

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

*Verified on `App_GKE`, Group 12; not re-run on Budibase.*

**This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations **and** the cluster checks images. Both are set in `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), and then they count for every pod in the cluster.

#### CI/CD walkthrough (read-only unless you have a repository)

Budibase is already built from a Dockerfile (the one-line wrapper in the Budibase configuration), so a repository holding that Dockerfile is enough for a trigger to build it; every build replaces the pod and upgrades the data on `/data`. With a repository and token you would set:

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

> **Objective:** Mount the shared NFS share, prove files written to it survive a pod replacement, and see why Budibase itself never writes there.

**You will:** turn NFS on at a new path · write, restart, read · confirm Budibase's own data stays on `/data` · turn NFS off again.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) for Budibase attachment storage.  DEFAULTED FALSE: the budibase/budibase all-in-one image keeps ALL state under /data, which stateful_pvc_enabled already covers with a real block device. Measured live with enable_nfs = true: the share mounted correctly at /opt/budibase/storage (nfs4, 9.8G) and held ZERO files, while /data held 1693 files / 49M -- MinIO runs as 'minio server /data/minio' and CouchDB's effective config is database_dir = /data/couch/dbs. No env var references /opt/budibase/storage at all. Checked against the rule that an empty share can still be load-bearing when the NFS VM co-hosts Redis: it is NOT here -- REDIS_HOST is unset and redis-server runs in-pod on 6379, so nothing depends on the NFS VM. The CloudRun sibling already defaults this false. |
| `nfs_mount_path` | `"/opt/budibase/storage"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/opt/budibase/storage') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

#### Step 1 — Configure

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
```

(`job_active_deadline_seconds` is declared on this module but not forwarded by
`Budibase_GKE/main.tf`, so the foundation's default Job deadline applies whatever you set.)

#### Step 2 — Apply

**Update**. The pod template changes and the StatefulSet replaces its pod (the PVC stays). ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# Budibase does not write here: the share holds only your marker; its data is still on /data
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls -A /srv/shared; du -sh /data'
# NFS is not carrying Redis for Budibase: REDIS_HOST stays empty (Redis is bundled in the pod)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

*Verified on `App_GKE`, Group 13 — mount moved and write–restart–read proven; not re-run on Budibase.* *That the default Budibase share (`/opt/budibase/storage`) held zero files while `/data` held all the data, and that `REDIS_HOST` was unset, was measured on Budibase in the 2026-09-11 baseline; that is why `enable_nfs` now defaults to `false`.*

#### Explore further

- Set `enable_nfs = false` while `enable_redis = true` and no `redis_host`: the plan fails, because the default Redis host **is** the NFS server. Equal `NFS_SERVER_IP` and `REDIS_HOST` values mean NFS is load-bearing even if the share is empty.
- With `enable_nfs = false` (and Redis off or pointed elsewhere) the inferred strategy becomes `RollingUpdate` — check `.spec.strategy.type`.

#### Watch out for

- Mount the share where the app **actually writes**. For Budibase that is `/data`, which belongs on the block disk (Lab 7): CouchDB and MinIO must not run on NFS. A mount at the wrong path gives you a healthy, empty share while the data stays on the pod's ephemeral disk — only a write–restart–read proves it.
- Lock-based stores (SQLite, LevelDB, bbolt, LMDB) misbehave on NFS; use a per-pod disk (Lab 7) for those.

#### Revert

```hcl
enable_nfs                  = false
nfs_mount_path              = "/opt/budibase/storage"
nfs_volume_name             = "nfs-data-volume"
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
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets. |
| `storage_buckets` | see `variables.tf` | **No** | Cloud Storage bucket configurations. |
| `gcs_volumes` | `[]` | **No** | GCS Fuse volumes mounted via CSI into the container. |
| `manage_storage_kms_iam` | `false` | **No** | When true, enables CMEK encryption on storage buckets. |
| `enable_artifact_registry_cmek` | `false` | **No** | When true, enables CMEK encryption on the Artifact Registry repository. |
| `max_images_to_retain` | `7` | Yes | Maximum container images to keep in Artifact Registry. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | Automatically deletes untagged images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which images are eligible for deletion from Artifact Registry. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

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

The write must reach the **bucket**, not just succeed in the container — the last command proves it. *Verified on `App_GKE`, Group 14 (as uid 999); not re-run on Budibase.*

The `storage_buckets` list above **replaces** the default `data` bucket entry; restate `{ name_suffix = "data" }` if you want to keep it. The Budibase configuration's own `storage` bucket is added separately and stays. Budibase never reads `/srv/gcs`: **do not mount a bucket at `/data`** — CouchDB and MinIO need the block disk, and GCS Fuse provides no file locking.

#### Explore further

- Remove the `uid`/`gid`/mode options and write again. The mount is then owned by root and a non-root process typically gets `Permission denied` — the GKE Fuse driver does not default to a writable owner for non-root users. (On a StatefulSet with `stateful_fs_group` set, the fsGroup makes it group-writable instead — that is how it worked in testing.)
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
storage_buckets        = [{ name_suffix = "data" }]   # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** Read exactly which Redis variables the module injects, with and without a password, and why Budibase keeps its own bundled Redis.

**You will:** change the Redis port · set `redis_auth` and see `REDIS_URL` disappear and `REDIS_AUTH` appear as a secret.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** Redis is **off** by default for Budibase and should stay off; run this lab only to read the variables, and revert straight away. **Note:** with `enable_nfs = false` (the Budibase default) and no `redis_host`, `enable_redis = true` is refused at plan, because the default Redis host is the NFS server — set `enable_nfs = true` (Lab 13) for the duration of the lab.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Enables Redis. Budibase bundles its own internal Redis inside the all-in-one image and does not consume this toggle; leave false. |
| `redis_host` | `""` | Yes | Hostname or IP of the Redis server. Leave blank to use the NFS server IP. |
| `redis_port` | `"6379"` | Yes | TCP port for the Redis server. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if not required. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

#### Step 1 — Configure

```hcl
enable_nfs   = true                        # the default Redis host is the NFS server
enable_redis = true                        # off by default for Budibase
redis_port   = "6380"                      # visible change in the pod env
redis_auth   = "lab-redis-password"        # switches REDIS_URL -> REDIS_AUTH secret
```

#### Step 2 — Apply

**Update**. The explicit-secrets Secret is updated and the pod rolls. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' | grep REDIS
# REDIS_HOST  10.x.x.x
# REDIS_PORT  6380
# REDIS_AUTH  <PREFIX>-explicit-secrets
# (no REDIS_URL)
```

With `enable_redis = true` and no password, `REDIS_URL=redis://<nfs-ip>:<port>` is present and `REDIS_AUTH` absent; the Budibase baseline has none of these. *Verified on `App_GKE`, Group 15; not re-run on Budibase.*

**Does Budibase use it?** Budibase runs its own `redis-server` inside the pod, protected by the
generated `REDIS_PASSWORD`, and its services find it through their own settings. Whether the
injected `REDIS_URL` / `REDIS_HOST` would redirect them to the NFS server's Redis — which has
neither Budibase's password nor its data — is *untested*. That is why the module keeps
`enable_redis = false`. *`REDIS_HOST` unset with `redis-server` running in-pod was observed in the 2026-09-11 baseline.*

#### Explore further

- Set `enable_redis = false`: all `REDIS_*` variables disappear. That is Budibase's default.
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

> **Objective:** understand Budibase's "no database" configuration and the guards that keep it consistent.

**You will:** confirm there is no Cloud SQL database, user or proxy · see the plan refuse rotation and the proxy · learn which fields in this group do nothing on Budibase.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Budibase bundles its own CouchDB inside the all-in-one image, so it provisions NO external managed database. |
| `application_database_name` | `"budibase"` | Yes | PostgreSQL database name for Budibase. (e.g., 'budibase') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"budibase"` | Yes | PostgreSQL user for Budibase. (e.g., 'budibase') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Valid range: 16-64. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions after provisioning. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install. |
| `enable_mysql_plugins` | `false` | Yes | Enables MySQL plugins. Not used by Budibase (PostgreSQL only). |
| `mysql_plugins` | `[]` | Yes | MySQL plugins. Not used by Budibase. |
| `enable_auto_password_rotation` | `false` | Yes | Enables automatic rotation of the database user password. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after password rotation before restarting GKE pods. (e.g., 90) |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |

**What applies here.** `database_type = "NONE"` is the Budibase default and must stay so:
Budibase's CouchDB is inside the pod, on `/data`. With it the foundation creates no database, no
user, no password secret for the app, no proxy sidecar and no database jobs. So
`application_database_name`, `application_database_user` and `database_password_length` change
nothing; the `postgres_extensions` and `mysql_plugins` pairs have no database to act on; the
`db_*_env_var_name` aliases have no connection to alias; and `rotation_propagation_delay_sec` is
only read by rotation.

#### Step 1 — Configure

Submit, one at a time, each of these and read the plan error:

```hcl
enable_auto_password_rotation = true     # refused: needs a database engine
```

```hcl
enable_cloudsql_volume = true            # Group 4 field; refused: no instance for the proxy
```

#### Step 2 — Apply

**Update**. Each fails at plan with a message naming `database_type` `"NONE"`; nothing changes.

#### Step 3 — Verify

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'printenv | grep -c -E "^DB_(HOST|NAME|USER|PASSWORD)="'   # 0
kubectl get jobs,cronjobs -n "$NS"                                                                 # no db-* jobs
```

*The guards are in the foundation's validation (`App_GKE/validation.tf`); the "no database"
configuration on GKE has not been tested. Budibase's own run (the 2026-09-11 baseline) showed a
`1/1` pod with no proxy.*

#### Watch out for

- **Do not change `database_type`.** A Cloud SQL engine would create a database Budibase never
  reads, add a proxy sidecar and database jobs, and enable rotation and backups for nothing.

#### Revert

```hcl
enable_auto_password_rotation = false
enable_cloudsql_volume        = false
```

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** see how the foundation backs up Budibase's `/data` disk without a Cloud SQL database, how a backup is restored, and how to export your Budibase apps as well.

**You will:** find the `files-export` CronJob · set how long archives are kept · take a backup · snapshot the `/data` disk.
**Time:** 15 min · **Cost:** a disk snapshot (pennies per GB-month) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule for automated backups. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Days to retain backup files. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Restores a backup during deployment (into a new site; see *Restore* below). |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_format` | `"sql"` | Yes | Backup file format. |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`, a file name in the backups bucket. |

**What applies here.** Budibase has no Cloud SQL database, so the foundation creates no `db-export`
CronJob. A site that keeps its data on a disk of its own gets the CronJob `$SERVICE-files-export`
instead, on `backup_schedule`. Each run takes a snapshot of the disk `data-$SERVICE-0` while
Budibase runs, makes a temporary disk from it, lets the job `$SERVICE-files-archive` read that disk
read-only, and removes all three again. The running application is not touched. The result is
`backups/backup-<time>.tar.gz` in `gcs-$SERVICE-backups`: every file of the disk as it was at
that moment (`nfs_files/`) and a checked copy of every SQLite database (`sqlite_copies/`).
Budibase's CouchDB and MinIO keep their data as files under `/data`; the archive holds those files
as they were at the moment of the snapshot, as after a power cut. It is not an export made by
CouchDB: only SQLite databases get a checked copy.
The bucket `gcs-$SERVICE-storage` is copied to `files/` in the backups bucket.
`backup_retention_days` is how long the job keeps its archives: after a new one is complete it
removes those older than that many days, and always keeps the newest three. It is not a bucket
lifecycle rule. `enable_backup_import` restores such an archive into a **new** site (see
*Restore* below); `backup_source` must stay `"gcs"`, `backup_file` names the archive, and
`backup_format` is not read by this restore. **`backup_uri` is declared on this module's form but
never passed to the foundation** — it is inert whatever you enter.

#### Step 1 — Configure

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
```

#### Step 2 — Apply

**Update**. Only the backup job's retention setting changes; the workload is not touched. ~2 minutes.

#### Step 3 — Verify

*Read from the foundation's code (`App_GKE/files_backup.tf` and its scripts); not run on Budibase. The
foundation's guide describes it in full: [App_GKE](../modules/App_GKE.md), Group 17.*

```bash
kubectl get cronjobs -n "$NS"                                                        # $SERVICE-files-export
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Take a backup now (not while a scheduled run is in progress) and find the archive
kubectl create job lab-files-now --from=cronjob/"$SERVICE"-files-export -n "$NS"
kubectl wait --for=condition=complete job/lab-files-now -n "$NS" --timeout=900s
gcloud storage ls -l "gs://gcs-$SERVICE-backups/backups/"                            # backup-<time>.tar.gz
```

The new retention shows at a later run: once a new archive is complete, archives older than 21
days are removed and the newest three stay.

**Restore** is into a **new** site, never into this one. Deploy the new site with
`deploy_application = false`, copy the archive (and the folder `files/`, if there is one) into its
backups bucket, then update it with `deploy_application = true`, `enable_backup_import = true` and
`backup_file = "backups/backup-<time>.tar.gz"`. The pod gets a first step, `files-import`, that
runs before Budibase starts: it unpacks the archive onto the new disk, puts the checked database
copies in place and copies the buckets back. It never unpacks over files and does its work once.
Only from the backups bucket, not from Google Drive. **Do not set `enable_backup_import = true` on
this running site:** its disk already holds files, so the step ends with an error and the pod
does not start.

**Two more layers**, besides the scheduled backup:

1. **Export apps** from the builder (each app's menu → export) to a file on your workstation; you
   can import it into any Budibase. *Budibase product behaviour, not tested here.*
2. **Snapshot the disk** that holds `/data` — users, apps, data and files together:

   ```bash
   PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
   DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
   ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
   gcloud compute snapshots create "budibase-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
     --source-disk-zone="$ZONE" --project="$PROJECT"
   ```

   A snapshot of a running CouchDB is crash-consistent, not application-consistent; for a clean
   copy, scale the StatefulSet to 0 first and back to 1 afterwards. *Code only.*

#### Watch out for

- The backups bucket is deleted with the deployment, and the scheduled backups with it. Copy an
  archive somewhere else for anything you must keep.
- Snapshots are **not** deleted with the deployment — delete them yourself (Task 6).

#### Revert

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

---

### Lab 18 — Custom SQL Scripts (Group 18)

> **Objective:** see that custom SQL scripts need a database, and that the module refuses them rather than silently doing nothing.

**You will:** submit the feature and read the plan-time refusal.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket. |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing custom SQL scripts. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix for SQL scripts in the GCS bucket. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as the root database user. |

Custom SQL scripts run against the app's Cloud SQL database. Budibase has none — its CouchDB is
inside the pod and does not speak SQL.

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

The deployment's last operation shows the plan failure, and Budibase still serves
(`curl -s -o /dev/null -w "%{http_code}\n" "$URL/builder"` → 200). *The guard is in the
foundation's validation; "no database" on GKE has not been tested.*

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** Understand the Gateway API global load balancer Budibase is published through by default — its `nip.io` certificate, health check and static IP — and move it to your own domain.

**You will:** read back the Gateway the baseline already created · see its health check mirror Budibase's liveness probe · add your own domain · learn what renaming the static IP does.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** a global external Application Load Balancer and a global static IP · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes and pods. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Provisions a Kubernetes Ingress for custom domain routing. |
| `application_domains` | `[]` | **No** | Custom domain names for the Ingress. |
| `reserve_static_ip` | `true` | Yes | Provisions a global static external IP for the load balancer. |
| `static_ip_name` | `""` | **No** | Name for the static IP address. Leave empty to auto-generate. |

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
domain pointing at the Gateway IP (`$GW_IP`) and browse the new host once DNS resolves. Budibase
is not given a public-URL setting by this module, so it serves whichever host you use; sign in on
the host you intend to keep.

#### Step 3 — Verify

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours

# The Gateway health check mirrors health_check_config
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /builder

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/builder"   # 200
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window. *The Gateway answering 200 on `/builder` with `requestPath /builder` was observed on Budibase in the 2026-09-11 baseline; custom domains and static-IP renaming are verified on `App_GKE` (Group 19).*

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` now shows `ClusterIP` with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. The old L4 IP is released when you switch the Gateway on, and a new one is assigned if you switch it off again. `NodePort` is not converted and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- **Turn the Gateway off** (`enable_custom_domain = false`): the Gateway, certificate and global IP are deleted, a regional `$SERVICE-lb-ip` is reserved, and the Service becomes an L4 `LoadBalancer` on plain HTTP. Read the new address with `kubectl get svc "$SERVICE" -n "$NS"`. Turn it back on afterwards. *Code only on Budibase.*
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
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy for Google identity authentication. |
| `iap_authorized_users` | `[]` | Yes | Users granted access through IAP. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. |
| `iap_oauth_client_id` | `""` | Yes | OAuth 2.0 Client ID for IAP backend service. Required when enable_iap is true. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth 2.0 Client Secret for IAP. Required when enable_iap is true. |
| `iap_support_email` | `""` | Yes | Support email displayed on the OAuth consent screen for IAP. Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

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

Open `https://$HOST/builder` in a browser signed in as an authorised user: after the Google sign-in you reach Budibase's own login — IAP is a second gate, not a replacement for Budibase accounts. A user not on the list sees an IAP access-denied page. *The plan-time guards were verified on `App_GKE` (Group 20) and the 302 to Google sign-in on `Odoo_GKE` (Group 20); not re-run on Budibase.*

#### Explore further

- Try `enable_cdn = true` with IAP on: the plan fails — *"Cloud CDN and IAP cannot be enabled together."*

#### Watch out for

- IAP protects only the **Gateway** path. With the Gateway on, a `LoadBalancer` Service is created as `ClusterIP`, so there is no second address (see Lab 19 *Explore further*); `service_type = "NodePort"` is not converted and is not behind IAP — don't combine them.
- The IAP accessor role is granted at **project** level, so it also opens other IAP-protected apps in the same project to the same people.
- An empty allowlist is refused at plan time rather than locking everyone out.
- Published Budibase apps and webhooks that outside callers use are behind IAP too; callers without a Google identity on the list are refused.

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
| `enable_cloud_armor` | `false` | **No** | Attaches a Cloud Armor security policy to the GKE Ingress backend. |
| `admin_ip_ranges` | `[]` | Yes | IP CIDR ranges allowed for administrative access. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN on the GKE Ingress backend. |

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/builder"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
# (the probes use "/", which Budibase itself answers with a 301 — a 301 means the WAF let it through)
```

*Verified on `Odoo_GKE`, Group 21 — XSS/SQLi 403 after ~7 min; not re-run on Budibase.*

The OWASP rules can also block legitimate builder requests that carry code or SQL-like text (a query, a JavaScript binding). If saving in the builder starts returning 403, read the load balancer's request log for the rule that fired.

Enable CDN yourself (the module cannot), then confirm:

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Explore further

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/builder"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`; the XSS probe then returns 200, because priority 100 allows you before the WAF rules.

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- Armor protects only the Gateway. A remaining external L4 IP on the Service (Lab 19 *Explore further*) is not protected.
- CDN caching in front of Budibase can serve one user's response to another if a response is cacheable; leave CDN off unless you have checked the cache headers.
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
| `enable_vpc_sc` | `false` | Yes | Enforces VPC Service Controls perimeters. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for VPC-SC access level. |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. |
| `organization_id` | `""` | Yes | GCP Organization ID for VPC-SC Access Context Manager policy. |
| `enable_audit_logging` | `false` | **No** | Enables detailed Cloud Audit Logs for all GCP services. |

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

*Verified on `App_GKE`, Group 22; not re-run on Budibase.*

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

2. **Scale** — for Budibase, don't: keep `min_instance_count = max_instance_count = 1`, because each extra replica is a separate, empty Budibase on its own disk (Lab 4). On other modules you would change `min_instance_count` / `max_instance_count` and click **Update** on the deployment details page — the module owns the workload spec and the HPA, so scaling is a configuration change, not a manual `kubectl scale` (a manual edit is overridden by the HPA or the next apply). The HPA never scales below 1 replica, so `min_instance_count = 0` does not park the app; to free cluster capacity on a lab project, delete the deployment when you are done (Task 6).

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; the wrapper image is rebuilt with Cloud Build and the StatefulSet replaces its pod (a short gap; the data stays on `/data` and is upgraded in place). Export your apps first (Lab 17).

4. **Restart pods** to pick up rotated secrets or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # your own jobs only; Budibase has none
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Check what is using the disk** before it fills (CouchDB compacts, but MinIO keeps every
   uploaded file):

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'df -h /data; du -sh /data/* 2>/dev/null'
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # pm2: CouchDB, MinIO, Redis, server, worker, nginx
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="budibase"` for the app only, or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

3. **Load-balancer view** — once the Gateway is active (Labs 19–21), **Network services → Load balancing** shows request rate, latency and backend health, and Cloud Armor decisions appear in the load balancer's request logs (`resource.type="http_load_balancer"`, field `jsonPayload.enforcedSecurityPolicy`).

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques, plus the failure modes observed when the App_GKE foundation was tested group by group on a live project, and Budibase's own.

- **The apply succeeded but there is no workload (no namespace, no pods).** The module discovers the cluster and reads its status by impersonating `resource_creator_identity`; if that impersonation is denied, the status read fails. Older versions treated that as "no cluster" and skipped every Kubernetes resource while reporting success. The module now **fails the plan** with *"Cluster '…' was discovered … but its status could not be read"* and the exact `gcloud … --impersonate-service-account` command to reproduce it. Fix the impersonation grant, or (outside the platform) use the caller identity.
- **Pod not Ready / CrashLoopBackOff:** inspect events and logs:

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory (which reports `OOMKilled`). Check the probe path returns a literal 200 at the pod (Task 2, step 3).
- **Gateway 503 while the pod is Ready:** test `/builder` at the pod (`kubectl port-forward`, Task 2). The Gateway health check needs a literal 200; if someone set `liveness_probe.path = "/"`, the 301 passes kubelet and fails the Gateway — the defect fixed in the baseline round.
- **The apps and other users are gone:** the pod started with an empty `/data` — the PVC was disabled, re-pointed or replaced (Lab 7). Check `kubectl get pvc -n "$NS"` and the mount path before anything else.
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
and namespace (and with it the `/data` disk), Secret Manager secrets, GCS buckets,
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
| Lab 17 | Disk snapshots you took of `/data` | `gcloud compute snapshots list --filter="name~budibase-lab"`, then `gcloud compute snapshots delete` |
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

### Budibase-specific notes for Tasks 3–6

- **`/data` is the deployment.** Users, apps, data and files all live on the PVC
  `data-$SERVICE-0`. Never disable the PVC or change its mount path on a running Budibase (Lab 7),
  and snapshot it before upgrades (Lab 17).
- **Never rotate the internal credentials.** `INTERNAL_API_KEY`, `JWT_SECRET`, the MinIO keys,
  `API_ENCRYPTION_KEY`, `REDIS_PASSWORD` and `COUCH_DB_PASSWORD` are generated once
  (`secret-<tenant><hash>-budibase-…`); a new value makes the data on `/data` unreadable.
- **First administrator.** Budibase creates `admin_email` with the password from Secret Manager when
  it starts without a user. A password changed later in Budibase is not written back.
- **One replica only.** Each StatefulSet replica has its own disk and its own CouchDB (Lab 4).
- **Health paths.** `/builder` reaches the server process users depend on; `/health` and
  `/api/system/status` reach the worker. Use `/builder` for probes and uptime checks.
- **Tear-down.** Deleting the deployment deletes the namespace — and the `/data` disk with it —
  plus the buckets (`force_destroy`) and secrets. Export apps or snapshot the disk first.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them. Many are declared only to mirror the foundation: `Budibase_GKE/main.tf` does not pass them on, so changing them has no effect — those rows say so.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. |
| `module_documentation` | see `variables.tf` | **No** | URL to the module documentation. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Specify the module services. |
| `credit_cost` | `110` | **No** | Number of platform credits consumed when this module is deployed. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. |
| `require_services_gcp_module` | `true` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `container_build_config` | see `variables.tf` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Dockerfile/Context for custom builds. Not referenced — controlled by the Common module. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used to create resources. |
| `impersonation_service_account` | `""` | Yes | Service account to impersonate when calling GCP APIs from shell scripts. |
| `network_name` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Name of the VPC network. Leave empty to auto-discover. Not referenced in this module. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Strategy for choosing target cluster. Not referenced in this module. |
| `quota_max_pods` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Maximum pods allowed in the namespace. Not referenced in this module. |
| `quota_max_services` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Maximum Kubernetes Services in the namespace. Not referenced in this module. |
| `quota_max_pvcs` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Maximum PVCs in the namespace. Not referenced in this module. |
| `sql_instance_name` | `""` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Name of an existing Cloud SQL instance. Leave empty to auto-discover. Not referenced in this module. |
| `sql_instance_base_name` | `"app-sql"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Base name for the inline Cloud SQL instance. Not referenced in this module. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | **Not forwarded by this wrapper — the foundation default applies.** CIDR for the inline GKE subnet. Not referenced in this module. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Enforcement mode for Binary Authorization. Not referenced in this module. |
| `backup_file` | `"backup.sql"` | Yes | Path of the archive in the backups bucket for a restore (`backups/backup-<time>.tar.gz`). Read when `enable_backup_import = true`: `main.tf` forwards it to the foundation (Lab 17). |
| `explicit_secret_values` | `{}` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Raw sensitive values to inject directly into Kubernetes Secrets. Not referenced in this module. |
| `scripts_dir` | `""` | Yes | **Not forwarded; this wrapper passes the Budibase configuration's own scripts directory instead.** Path to the scripts directory. Derived from module.budibase_app.path and forwarded to the foundation module. |
| `elasticsearch_url` | `""` | Yes | **Inert: declared but never read by this module or the foundation** (no Elasticsearch variable reaches Budibase). Elasticsearch HTTP endpoint for Budibase full-text search. Set to the elasticsearch_endpoint output from Elasticsearch_GKE (e.g., 'http://10.0.0.20:9200'). Leave empty to disable Elasticsearch. |
| `elasticsearch_username` | `""` | Yes | **Inert: declared but never read by this module or the foundation** (no Elasticsearch variable reaches Budibase). Username for Elasticsearch authentication. Leave empty when xpack.security.enabled is false. |
| `ingress_settings` | `"all"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Ingress settings. Not referenced — GKE ingress is handled by enable_custom_domain. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** VPC egress setting. Not referenced in GKE modules. |
| `display_name` | `"Budibase"` | Yes | **Not forwarded; the foundation and the Budibase configuration receive `application_display_name` (Lab 3) instead.** Human-readable display name. Not referenced in this GKE module. |
| `description` | see `variables.tf` | Yes | **Not forwarded; the workload description comes from `application_description` (Lab 3) instead.** Application description. Not referenced in this GKE module. |
| `elasticsearch_password_secret` | `""` | Yes | **Inert: declared but never read by this module or the foundation** (no Elasticsearch variable reaches Budibase). Secret Manager secret ID holding the Elasticsearch password (output as elasticsearch_password_secret_id by the Elasticsearch module). When set, injected as ELASTICSEARCH_PASSWORD and the foundation grants the workload SA secretAccessor. Leave empty for an unauthenticated cluster. |
| `cloud_sql_proxy_version` | `"2-alpine"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Tag of the proxy sidecar image (mirrored into Artifact Registry). |
| `gateway_backend_stage` | `"dev"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Cloud Deploy stage whose Service the Gateway HTTPRoute targets. Only one stage is served by the Gateway at a time. Default 'dev' is the stage Terraform always provisions on first apply. Ignored when enable_cloud_deploy is false. (e.g., 'dev', 'staging', 'prod') |
| `job_execution_wait_timeout` | `900` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
| `prereq_subnet_cidr_override` | `""` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Inline VPC subnet override. Inline only. |
| `prereq_gke_pod_cidr_override` | `""` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Inline cluster pod range override. Inline only. |
| `prereq_gke_service_cidr_override` | `""` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Inline cluster service range override. Inline only; the three overrides must be set together (plan-time check). |
| `service_port` | `80` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Port exposed on the Kubernetes Service (the port clients connect to). Defaults to 80 for standard HTTP applications. Set to match the application's native port when clients must connect on that specific port. |
| `extra_service_ports` | `[]` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod. Mirrors the App_GKE variable to satisfy convention checks; declared but NOT forwarded by this module, so setting it has no effect here. Defaults to an empty list, which renders exactly the Service this module rendered before. |
| `prereq_gke_master_cidr_override` | `""` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Inline cluster control-plane `/28`. Inline only. |
| `job_active_deadline_seconds` | `3600` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Wall-clock budget for a Kubernetes Job, measured from JOB CREATION - not from pod start. On Autopilot that distinction matters: the cluster scales to zero, so the first job after an idle period waits for a node to be provisioned and that wait is deducted from this budget before any work begins. It is also a single budget shared across all backoff_limit retries. Declared here to mirror the Foundation; main.tf does not forward it, so App_GKE's own default applies - the same inert pattern as job_execution_wait_timeout. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Size the Budibase pod, see why it must stay at one replica, and learn which runtime settings take effect only at creation |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend & Cluster | Lock the namespace down with a NetworkPolicy, prove Budibase still serves through the Gateway, and tune shutdown and rollout timing |
| Lab 7 — StatefulSet / PVC | Read the StatefulSet and `/data` disk the baseline already has, and **prove** Budibase's data survives a pod replacement |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work |
| Lab 9 — Reliability | See why a single-replica Budibase gets no PodDisruptionBudget, and add zone-spread constraints |
| Lab 10 — Observability | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Mount the shared NFS share, prove files survive a restart, and see why Budibase never writes there |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root app user, and encrypt it with CMEK |
| Lab 15 — Redis Cache | Read exactly which Redis variables the module would inject, and why Budibase keeps its own bundled Redis |
| Lab 16 — Database Backend | Understand Budibase's "no database" configuration and the plan-time guards that keep it consistent |
| Lab 17 — Backup & Maintenance | See the scheduled backup of the `/data` disk, set how long archives are kept, and export your Budibase apps as well |
| Lab 18 — Custom SQL Scripts | See why custom SQL scripts are refused on Budibase, which has no SQL database |
| Lab 19 — Access & Networking | Read back the Gateway API load balancer Budibase is published through by default, its `nip.io` certificate and health check, and add your own domain |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of the app with IAP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
