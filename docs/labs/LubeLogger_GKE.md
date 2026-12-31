---
title: "LubeLogger on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy LubeLogger on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# LubeLogger on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/LubeLogger_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the image
build, the first deploy and the Gateway certificate; each feature lab 5–40 minutes; every lab
end to end about 7–8 hours.

LubeLogger is a self-hosted, open-source vehicle maintenance and fuel-mileage tracker written in
ASP.NET Core. It keeps everything — its embedded **LiteDB** database file, uploaded photos, receipts
and documents, and its own configuration — under one data directory, **`/App/data`**. The
**LubeLogger on GKE Autopilot** module builds a thin wrapper image with Cloud Build (`FROM
ghcr.io/hargata/lubelogger:<application_version>`, default `latest`, which means release `v1.7.5`; the wrapper only creates
`/root/.aspnet/DataProtection-Keys` and keeps the image's own `./CarCareTracker` command) and runs
it as a single-replica **StatefulSet** on the shared GKE Autopilot cluster, listening on port
**8080**, with a 20 GiB persistent disk (PVC) mounted at `/App/data`. A small Cloud Storage bucket
(`dpkeys`) is mounted with GCS Fuse at `/root/.aspnet/DataProtection-Keys`, where ASP.NET Core keeps
the keys that sign login cookies, so sessions survive a pod replacement. There is **no Cloud SQL
database** (`database_type = "NONE"`), no Cloud SQL proxy sidecar, no Redis and no initialization
job. It is published through a Gateway with a Google-managed certificate on a `<a-b-c-d>.nip.io`
hostname. It is a thin wrapper: the LubeLogger-specific pieces (the wrapper Dockerfile, `EnableAuth
= "true"`, the port, the `/Login` probes and the `storage` and `dpkeys` buckets) come from the
shared LubeLogger application configuration, and everything else — networking, storage, jobs,
security and monitoring — comes from the App_GKE foundation. The administrator exists from the
start.

This lab is about operating the **GKE module and the Google Cloud platform**, not LubeLogger's
vehicle-tracking features. It is many labs in one: everyone deploys and verifies a baseline, then
you pick the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  signing in as the first administrator. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Two groups (database, custom SQL) have
  nothing to act on because there is no SQL database; their labs explain why and show the guards.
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
| Task 1 | 1 | Deploy LubeLogger with defaults, sign in as `siteadmin`, and find every resource it created | 45–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size the LubeLogger pod, see why it must stay at one replica, and learn which runtime settings take effect only at creation | 20 min | Yes (larger pod) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Lock the namespace down with a NetworkPolicy, prove LubeLogger still serves through the Gateway, and tune shutdown and rollout timing | 25 min | No | Service mesh / multi-cluster need platform features (optional) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Read the StatefulSet and `/App/data` disk the baseline already has, and **prove** LubeLogger's data survives a pod replacement | 25 min | No (the baseline disk) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Turn on the namespace ResourceQuota and see that its limits are the foundation's defaults, because the quota sizes are not forwarded | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why a single-replica LubeLogger gets no PodDisruptionBudget and why the zone-spread settings do nothing here | 15 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Mount the shared NFS share, prove files survive a restart, and see why LubeLogger never writes there | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it from the app container, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | See that LubeLogger uses no Redis and that the Redis field on its form does nothing | 5 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Understand LubeLogger's "no database" configuration, and see that the database fields apply green and change nothing | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See how the scheduled files backup covers this site without a database, and how to protect `/App/data` with a disk snapshot of your own as well | 15 min | No | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | See why custom SQL scripts cannot run on LubeLogger, which has no SQL database | 5 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Read back the Gateway API load balancer LubeLogger is published through by default, its `nip.io` certificate and health check, and add your own domain | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of the app with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy LubeLogger from the RAD platform, sign in, and locate every
  resource it provisions in the cluster and the project.
- Prove that LubeLogger's data lives on its persistent disk and survives a pod replacement.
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
export APP="lubelogger"         # application_name (Group 3) — change if you chose another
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
export WL="sts/$SERVICE"                   # LubeLogger runs as a StatefulSet (the PVC is on by default)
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

What the defaults give you: one LubeLogger pod (`1000m` CPU / `1Gi` memory limits) and exactly one
replica (`min_instance_count = max_instance_count = 1`); a **StatefulSet** (because
`stateful_pvc_enabled = true` and `workload_type` is left unset) with a 20 GiB `standard-rwo` disk
at `/App/data`; the `dpkeys` bucket mounted with GCS Fuse at
`/root/.aspnet/DataProtection-Keys`; no database, no Cloud SQL proxy, no NFS and no Redis
(`database_type = "NONE"`, `enable_cloudsql_volume = false`, `enable_nfs = false`, and the wrapper
passes `enable_redis = false` to the foundation); a Gateway with a reserved global IP, a
Google-managed certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname
(`enable_custom_domain = true`); and buckets `gcs-<service>-storage` and `gcs-<service>-dpkeys`
(added by the LubeLogger configuration) and `gcs-<service>-backups` (created by the foundation for
every app). The `storage` bucket is created but **not mounted** on GKE: with the PVC on, the wrapper
drops its `/App/data` mount so the two do not collide. The administrator's
password is in the Secret Manager secret ending in `-admin-password`.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **LubeLogger (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   wrapper image with Cloud Build (`FROM ghcr.io/hargata/lubelogger:v1.7.5`), creates the
   namespace and the buckets, then the StatefulSet (whose PVC is created with it) and the Gateway.
   LubeLogger creates its LiteDB file and its `config`, `documents`, `images`, `temp`, `themes`
   and `translations` folders under `/App/data` itself on first start; there is no setup job.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources are
   > registered. The platform's create pipeline runs a second, Kubernetes-aware apply
   > automatically; expect two apply phases in the log. The 2026-08-12 baseline also hit the
   > Kubernetes provider's "missing resource identity" error on the StatefulSet, which a retry
   > cleared.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get sts,pods,pvc,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Expect a StatefulSet `$SERVICE` with one pod `$SERVICE-0` (no proxy sidecar), a PVC
   `data-$SERVICE-0` of 20Gi, no jobs, the CronJob `$SERVICE-files-export` (Lab 17), and a Gateway
   `${PREFIX}-gateway`.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the LubeLogger Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`, so nothing can bypass IAP
   (Lab 20) or Cloud Armor (Lab 21).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `project_id` | *(required)* | **No** | Select an existing project on the RAD platform or enter the project ID of an external GCP project. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** `/Login` is the path of the startup and liveness probes and therefore of the
   Gateway health check, which needs a literal `200`. It is LubeLogger's public sign-in page; the
   app root is sign-in-gated and redirects:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/Login"                     # 200
   curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "${URL}/"           # 302 to the sign-in page
   ```

   *The root's 302 is the final result recorded by the 2026-08-12 baseline; the `/Login` 200 and `/` 302 pair is what the LubeLogger
   configuration's README reports from the running image. The record does not say whether it went
   through the Gateway.* Do not point a probe at `/`: kubelet would accept the 302, but the Gateway
   health check would not.

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour. Meanwhile reach the pod
   > through a port-forward: `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, then
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/Login`.

2. **Check what LubeLogger was told:**

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c \
     'for v in EnableAuth ASPNETCORE_HTTP_PORTS REDIS_HOST NFS_SERVER_IP DB_HOST; do echo "$v=$(printenv $v)"; done'
   ```

   Expected: `EnableAuth=true` (set by the module; LubeLogger's own default is `false`, an open
   instance with no sign-in at all), and `ASPNETCORE_HTTP_PORTS=8080` from the image. `REDIS_HOST`
   and `NFS_SERVER_IP` are empty. The foundation may still inject empty or placeholder `DB_*`
   variables even with no database, as seen on Homepage; LubeLogger reads
   none of them. *Code only on LubeLogger.*

3. **Sign in** as `siteadmin` (the input `admin_username`) with the generated password, then change it in LubeLogger:

   ```bash
   gcloud secrets versions access latest --project "$PROJECT" \
     --secret="$(gcloud secrets list --project "$PROJECT" --filter="name~lubelogger.*-admin-password" --format="value(name.basename())" --limit=1)"
   ```

   Strangers cannot create an account.

4. **See what the baseline provisioned:**

   ```bash
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # just the LubeLogger container
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /App/data /root/.aspnet/DataProtection-Keys
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /App/data                # config, documents, images, …
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   gcloud storage ls "gs://gcs-$SERVICE-dpkeys/"                              # key-*.xml once LubeLogger has started
   ```

   Expect `/App/data` on the 20G block disk and the keys path on a `gcsfuse` filesystem; the three
   buckets listed in Task 1, of which only `dpkeys` is mounted; and no LubeLogger secret in
   Secret Manager. *Code only: the record does not include a `df` or bucket listing.* The key file
   name is ASP.NET Core's convention, not something this module sets.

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `App_GKE Application - GKE Dashboard (…)`. Google sends a verification email to new notification addresses. *Verified on `App_GKE`, Group 2; not re-run on LubeLogger.*

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/Login" >/dev/null; done`) to see request and CPU panels move.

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
| `application_name` | `"lubelogger"` | **No** | Application name used in resource naming. Must start with a letter and contain only lowercase letters, numbers, and hyphens (1-20 characters). (e.g., "lubelogger") |
| `application_version` | `"latest"` | Yes | LubeLogger release to run, as an exact tag of its image. 'latest' means the tested release 'v1.7.5', so a site does not change on its own. To move to a newer release, take a backup, set the exact tag of that release and apply. |
| `description` | see `variables.tf` | Yes | Brief description of the LubeLogger deployment's purpose. Populates the GKE workload description and platform documentation. (e.g., 'LubeLogger backend for your app') |
| `application_display_name` | `"LubeLogger"` | Yes | Human-readable application name for display purposes. (e.g., "LubeLogger") |

#### Step 1 — Configure

```hcl
application_display_name = "LubeLogger (lab)"            # shows up in the dashboard title
description              = "LubeLogger lab deployment"   # documentation only (see below)
```

#### Step 2 — Apply

**Update**. Only the dashboard is updated in place; no workload change. ~3 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "LubeLogger (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

Expected: the dashboard title contains `LubeLogger (lab)`; the workload is still `$SERVICE`. *Verified on `App_GKE`; not re-run on LubeLogger.*

**`description` changes nothing you can read back.** On this module the description field is
`description` (the appendix's `application_description` is not forwarded). It travels through the
LubeLogger configuration into the foundation's application description, which App_GKE computes
and then never uses — no Kubernetes object, label or dashboard carries it, despite the form text
saying it "populates the GKE workload description". Treat it as a note for operators. *Code only.*

#### Explore further

- **Version pin:** set `application_version` to an exact tag from the `ghcr.io/hargata/lubelogger` package page. It is passed to the wrapper build as `LUBELOGGER_VERSION` (not `APP_VERSION`, which the foundation sets itself), so the tag you choose is the tag you get. Watch **Cloud Build → History** for the build, then confirm the new image: `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. The pod is replaced and the new version opens the existing LiteDB file on `/App/data`; snapshot the disk first (Lab 17), because there is no supported way back to an older version once a newer one has written to it.

#### Watch out for

- A version change rebuilds the image — it tests Cloud Build as much as the module. A tag that does not exist fails the build and the workload keeps the previous image.
- The default `latest` means the tested release `v1.7.5`, so a rebuild does not change the version. To upgrade, set the exact tag of the newer release.
- LubeLogger runs as a single-replica StatefulSet, so a version rollout has a brief outage while the old pod stops and releases the disk before the new one starts.

#### Revert

```hcl
application_display_name = "LubeLogger"
description              = "LubeLogger — self-hosted vehicle maintenance and fuel-mileage tracker (ASP.NET Core, embedded LiteDB database)"
application_version      = "latest"     # only if you changed it; triggers another build
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size the LubeLogger pod, understand why it must stay at one replica, and learn which runtime settings are applied only when the workload is created.

**You will:** read the runtime settings back · lengthen the load-balancer timeout · change the size of the pod and see it replaced · see why a second replica would split LubeLogger's data.
**Time:** 20 min · **Cost:** the larger pod is billed for its size until you revert · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Set to true to deploy the application infrastructure. When false, only shared resources (secrets, storage, IAM) are created without deploying the actual GKE workload. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enable Vertical Pod Autoscaling (VPA). When enabled, HPA based on CPU/Memory is disabled to avoid conflicts. VPA automatically optimizes resource requests. (e.g., false) |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas to keep running at all times. For LubeLogger, set to at least 1 to avoid cold starts. Must be less than or equal to max_instance_count. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas allowed to run concurrently. For LubeLogger without distributed mode, 1 is typical. Must be greater than or equal to min_instance_count. (e.g., 1, 3) |
| `timeout_seconds` | `300` | Yes | Request timeout in seconds (0-3600). Maximum time a request can take. (e.g., 300) |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod. LubeLogger does not use Cloud SQL — this should remain false unless you are running a custom sidecar alongside LubeLogger. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the LubeLogger container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits and improve pull reliability in production environments. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. (e.g., &#123; "cloud.google.com/neg" = "&#123;\\"ingress\\": true}" }) |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Kubernetes Service resource. (e.g., &#123; category = "production", tier = "database" }) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Yes | Cloud SQL Auth Proxy image tag. Not applicable — LubeLogger has no Cloud SQL database. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to the LubeLogger container. (e.g., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Yes | Memory limit allocated to the LubeLogger container. LubeLogger is a lightweight ASP.NET Core application; 1Gi is comfortable for most workloads. (e.g., '1Gi', '4Gi') |

**Why one replica.** Each StatefulSet replica gets its **own** PVC (`data-$SERVICE-0`,
`data-$SERVICE-1`, …) and therefore its own LiteDB file. A second pod would be a second, empty
LubeLogger with its own accounts, and the Gateway would send users to either. Keep
`min_instance_count = max_instance_count = 1`. Nothing in the module enforces this: the only
plan-time check is `min_instance_count <= max_instance_count`.

#### Step 1 — Configure

```hcl
timeout_seconds = 600           # LB backend timeout — large document and receipt uploads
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
(`App_GKE/container_sizes.tf`); the rest is verified on `App_GKE`, Group 4; not re-run on LubeLogger.*

**The LubeLogger sizing.** `cpu_limit` and `memory_limit` are the module's own sizing fields: the
wrapper passes them to the LubeLogger configuration, which turns them into the container's limits
(`1000m` / `1Gi` by default — one ASP.NET Core process with an embedded database). The appendix's
`container_resources` looks like an override but the wrapper never passes it on, so it is inert.
A new `cpu_limit` or `memory_limit` replaces the pod. *Code only on LubeLogger.*

#### Explore further

- `deploy_application = false` (not update-safe) removes the workload but keeps the buckets and,
  because a StatefulSet's PVC outlives it, normally the disk too. *Code only.*
- `enable_vertical_pod_autoscaling = true` (with `min_instance_count = 1`) replaces the HPA with a
  VPA that resizes the pod by recreating it — read its recommendation with
  `kubectl get vpa -n "$NS"` before trusting it. *Code only on LubeLogger.*
- `container_image_source` and `container_image` appear in the appendix but are not forwarded: the
  LubeLogger configuration fixes the image source to the custom wrapper build, because without
  the pre-created `/root/.aspnet` directory the Data Protection key mount has nowhere to go.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.
- LubeLogger listens on 8080, fixed by the LubeLogger configuration; the appendix's
  `container_port` is not forwarded. `enable_cloudsql_volume` is forwarded, but the foundation
  takes the proxy setting from the LubeLogger configuration (`false`), so `true` applies green and
  adds no proxy. `cloud_sql_proxy_version` has nothing to act on.
- `enable_image_mirroring` describes Docker Hub rate limits, but LubeLogger's image is a custom
  build from GHCR; it is not update-safe, so leave it at its default.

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
| `environment_variables` | `{}` | Yes | Static environment variables for the LubeLogger container as key-value pairs. (e.g., &#123; TZ = "UTC" }) |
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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/Login"   # placeholder replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/Login / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/Login
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
```

A pod that is `Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting. LubeLogger ignores the `LAB_*` variables; they only demonstrate delivery. The module creates one secret for LubeLogger, the first administrator password; change that password in LubeLogger, not by rotating the secret. **Do not set `EnableAuth = "false"`** in `environment_variables`: your value wins the merge and turns sign-in off, leaving the instance open to anyone who reaches the URL. *Verified on `App_GKE`, Group 5; not re-run on LubeLogger.*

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

> **Objective:** isolate the LubeLogger namespace with a NetworkPolicy and tune shutdown and rollout timing, while keeping the load balancer path working.

**You will:** enable network segmentation; prove LubeLogger still serves through the Gateway; tune grace period and rollout timeout.
**Time:** 25 min · **Cost:** none · **Prerequisites / external setup:** service mesh needs Cloud Service Mesh — optional, not available in RAD-managed projects, and not required for this lab; the `prereq_*` CIDR overrides only apply to an inline cluster.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. Requires Cloud Service Mesh or Anthos Service Mesh to be installed on the cluster. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. LubeLogger is a public-facing web application with a REST API (not a raw database workload) — use 'LoadBalancer' for external access, 'ClusterIP' for internal-only, or 'NodePort'. 'ClusterIP' alone does not make the site internal: also set enable_custom_domain to false, and leave enable_cdn and enable_cloud_armor off. (e.g., 'ClusterIP', 'LoadBalancer', or 'NodePort') |
| `workload_type` | `null` | **No** | Kubernetes workload type. Use 'StatefulSet' (recommended for LubeLogger) for stable pod identity and orderly restarts, or 'Deployment' for stateless operation with GCS-backed storage. (e.g., 'Deployment' or 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating. Increase to allow LubeLogger to flush in-flight writes. Valid range: 0–3600. (e.g., 60) |
| `enable_network_segmentation` | `false` | **No** | Enable Kubernetes NetworkPolicies for micro-segmentation. (e.g., false) |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy into. Leave empty to auto-discover. (e.g., 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Kubernetes namespace for deployment. Leave empty to auto-generate from application_name and tenant_id. (e.g., 'lubelogger-prod'). An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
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
termination_grace_period_seconds = 60      # let in-flight requests finish
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"
```

#### Step 2 — Apply

Creates one NetworkPolicy; the pod template changes (grace period), so the LubeLogger pod is replaced (its data stays on the PVC). 5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# LubeLogger still serves through the Gateway, and the dpkeys mount still works
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/Login"                              # 200
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /root/.aspnet/DataProtection-Keys   # key file(s) still listed
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

The policy allows traffic inside the namespace, from Google's load-balancer and health-check
ranges, DNS, HTTPS to Google APIs (which the GCS Fuse mount of the `dpkeys` bucket uses), the
Cloud SQL instance's private IP, the NFS server and Redis. LubeLogger uses none of the last three.
Anything LubeLogger itself calls out to — for example a mail server you configure in its
settings for reminder emails — needs an egress rule the policy may not have; test it after
enabling segmentation. *Code only for that case.* *Verified on `Odoo_GKE`, Group 6; not re-run on LubeLogger.*

#### Explore further

- Start a throwaway pod in another namespace and try to reach LubeLogger directly — it should time out:
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/Login`.
- Read the egress rules; the Cloud SQL rule is present even though LubeLogger has no database.

#### Watch out for

- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app (and recreates the Gateway and its reserved IP). If you ever pin them, pin them to the
  derived values you see today (`$CLUSTER`, `$NS`).
- `deployment_strategy` applies to a Deployment only. LubeLogger is a StatefulSet, which replaces its single pod in place (`stateful_update_strategy`, Lab 7): the old pod stops and releases the disk before the new one mounts it.
- Turning on `configure_service_mesh` without Cloud Service Mesh on the cluster fails the apply
  (in a RAD-managed project with `RESOURCE_USAGE_RESTRICTION_VIOLATED`). The appendix's
  `enable_multi_cluster_service` is not forwarded and does nothing.
- `deployment_strategy`'s form text says "Not referenced"; the wrapper does forward it, but it only
  shapes a Deployment, so on the default StatefulSet it has no effect either way.

#### Revert

```hcl
enable_network_segmentation      = false
termination_grace_period_seconds = 60
deployment_timeout               = 1800
session_affinity                 = "None"
```

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** read the StatefulSet and `/App/data` disk the baseline already has, and prove LubeLogger's data survives a pod replacement.

**You will:** read the StatefulSet, PVC and mount back · write a marker and add a vehicle, delete the pod, and find both again · move future disks to HDD.
**Time:** 25 min · **Cost:** the baseline already pays for one 20 GiB disk (kept until you delete it) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **No** | Enable a Persistent Volume Claim (block PVC) for the StatefulSet. STRONGLY recommended for LubeLogger: its embedded LiteDB database at /App/data needs durable block storage (LiteDB over GCS FUSE is unreliable for locking). When true without explicit workload_type, automatically resolves to 'StatefulSet'. (e.g., true) |
| `stateful_pvc_size` | `"20Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet. Size the PVC to hold the LubeLogger LiteDB database plus uploaded documents/receipts and overhead. (e.g., '10Gi', '20Gi') |
| `stateful_pvc_mount_path` | `"/App/data"` | **No** | Filesystem path inside the LubeLogger container where the per-pod PVC is mounted. Must be LubeLogger's data directory. (e.g., '/App/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass for the StatefulSet PVCs. 'standard-rwo' (Balanced PD) is the default for GKE Autopilot. Use 'premium-rwo' for higher IOPS. (e.g., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Create a headless service for the StatefulSet to enable stable network identities. (e.g., true) |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created and deleted. 'OrderedReady' is required for safe LubeLogger restarts. (e.g., 'OrderedReady' or 'Parallel') |
| `stateful_update_strategy` | `null` | Yes | Update strategy for the StatefulSet. Use 'RollingUpdate' for zero-downtime updates. (e.g., 'RollingUpdate' or 'OnDelete') |
| `stateful_fs_group` | `0` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. LubeLogger's official image runs its process as root (no USER directive), so it can write to the PVC regardless of fsGroup — this is left unset (0) by default. Set to a non-zero value only if you run the container under a restricted securityContext that drops root privileges. (e.g., 0) |

**This is LubeLogger's storage.** `stateful_pvc_enabled = true` with `workload_type` left `null`
makes the workload a StatefulSet with a 20 GiB disk at `/App/data`, where LubeLogger keeps its
LiteDB database file, uploaded documents, images and its own configuration. The wrapper ties the
two storage paths together: with the PVC on it drops the LubeLogger configuration's `storage`
bucket mount at the same path, so the disk is the only thing mounted there. The one other piece of
state — the login-cookie signing keys — lives in the `dpkeys` bucket (Lab 14), not on this disk.
LiteDB locks its file, which is why the module's own description steers you away from GCS Fuse for
`/App/data`.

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
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /App/data  # a real block device, ~20G

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /App/data/lab7-marker.txt'
# ...and in the browser, add a vehicle called "lab7"
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /App/data/lab7-marker.txt   # lab7-marker
curl -s -o /dev/null -w "%{http_code}\n" "$URL/Login"                          # 200
```

Then sign in again: the password you set in LubeLogger is still accepted, and the `lab7`
vehicle is still there. Staying signed in across the replacement (rather than being sent back to
`/Login`) is the `dpkeys` bucket at work. *StatefulSet + PVC persistence was verified on `Odoo_GKE`, and the headless Service and storage-class
change on `App_GKE` (Group 7). The 2026-08-12
LubeLogger baseline ran as a StatefulSet but did not record a write–restart–read.*

#### Explore further

- Try `enable_nfs = true` with `nfs_mount_path = "/App/data"`: the plan fails — *"A container
  cannot mount two volumes at one path."* (Group 13 fields.)
- Set `workload_type = "Deployment"` with the PVC still on: the plan fails rather than silently
  dropping the disk.

#### Watch out for

- **Never change `stateful_pvc_mount_path`** on a running LubeLogger: the disk moves away from
  `/App/data`, LubeLogger starts with an empty data directory — a fresh, unclaimed instance — and
  the old disk is kept but no longer read.
- **`stateful_pvc_enabled = false` is not a quiet switch to Cloud Storage.** The wrapper then puts
  the `storage` bucket back at `/App/data` (GCS Fuse), but the workload stays a StatefulSet unless
  you also set `workload_type`, and the new mount starts empty. LiteDB on GCS Fuse is what the
  module's own description warns against. *Code only.*
- `stateful_pvc_size` is the size of **new** disks. The form allows a larger value later, but
  growing the existing PVC is not something this module does; check `kubectl get pvc` after any
  change.
- `stateful_fs_group` (default `0`, unset — the image runs as root, so it can write the disk anyway)
  is create-time only on a StatefulSet: changing it later
  applies green and changes nothing.
- The default class is SSD-backed and the regional `SSD_TOTAL_GB` quota is small on lab projects;
  scaling to zero **keeps** the PVC.
- `stateful_pod_management_policy` and `stateful_update_strategy` only matter with more than one
  replica or a staged rollout; LubeLogger runs one.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a
  provider bug). The change has usually landed: run **Update** again unchanged. It hit both applies
  of the 2026-08-12 LubeLogger baseline, and a retry converged each time.

#### Revert

```hcl
stateful_headless_service  = null
stateful_pvc_storage_class = "standard-rwo"
```

Delete the marker if you like: `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- rm /App/data/lab7-marker.txt`.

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

That is the only quota field this module forwards. All seven `quota_*` sizing fields
(`quota_cpu_requests`, `quota_cpu_limits`, `quota_memory_requests`, `quota_memory_limits`,
`quota_max_pods`, `quota_max_services`, `quota_max_pvcs`) are declared in the appendix as "Not
referenced": `LubeLogger_GKE/main.tf` does not pass them on, so the quota is always created with
the foundation's defaults — `requests.cpu 4`, `limits.cpu 4`, `requests.memory 4Gi`,
`limits.memory 8Gi`, `pods 20`, `services 10`, `persistentvolumeclaims 5` — whatever you type.

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; pods are unaffected. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Expected: `Used` shows the running LubeLogger pod (there is no proxy sidecar) under the
foundation's `Hard` values above. At the default `1000m` / `1Gi` those leave room for well over
two LubeLogger pods, so a replacement pod is always admitted. *Verified on `App_GKE`, Group 8; not re-run on LubeLogger.*

#### Explore further

- Set `quota_memory_requests = "8Gi"` and apply: `kubectl describe resourcequota app-quota -n "$NS"` still shows `4Gi`. That is the unforwarded field, demonstrated.
- If you need different limits, this module cannot set them; a quota you edit with `kubectl` is reset on the next apply.

#### Watch out for

- The quota counts **every** pod in the namespace, including any init Jobs, CronJobs and additional services you add (Lab 11), and caps PVCs at 5 — relevant only if you raise the replica count, which you should not (Lab 4).

#### Revert

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Reliability (Group 9)

> **Objective:** understand what the reliability settings can and cannot do for a single-replica LubeLogger.

**You will:** see that no PodDisruptionBudget exists at one replica · read the code rule that decides it · learn why a second replica is not an availability option here.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Yes | Minimum pods available during voluntary disruptions. (e.g., '1') |
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget to limit pod unavailability during voluntary disruptions. |

**Why the usual recipe does not apply.** Reliability on GKE normally means two or more replicas
and a PodDisruptionBudget that lets one be evicted. A second LubeLogger replica gets its own PVC and
its own empty LiteDB file (Lab 4), so it is not a spare. With `max_instance_count = 1` the module
**skips the PDB** even though `enable_pod_disruption_budget = true` (`App_GKE/pdb.tf` creates it
only when `max_instance_count > 1`), because a budget on one pod would either allow no evictions
(blocking node upgrades) or protect nothing. LubeLogger therefore has a short outage when Autopilot
drains its node; the replacement pod is scheduled in the zone of its disk and mounts the same PVC.
The topology-spread fields (`enable_topology_spread`, `topology_spread_strict`) are declared in the
appendix but this wrapper does not forward them, so there is nothing to spread with either.

#### Step 1 — Configure

Nothing to change for a single replica. Read the current state instead (Step 3).

#### Step 2 — Apply

None.

#### Step 3 — Verify

```bash
kubectl get pdb -n "$NS"                                    # No resources found (one replica)
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.replicas}{"\n"}'   # 1
```

*The PDB skip at one replica is read from the code (`App_GKE/pdb.tf`) — code only; PDB creation
with more replicas was verified on `App_GKE`,
Group 9.*

#### Watch out for

- `pdb_min_available` is read only when a PDB is created, which needs more than one replica.
- A zonal persistent disk pins the pod to the disk's zone; if that zone cannot schedule the pod,
  LubeLogger stays down until it can.
- Setting `enable_topology_spread = true` applies green and changes nothing on this module.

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
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Kubernetes liveness probe. Uses /Login (LubeLogger's public, unauthenticated page — the app root / is [Authorize]-gated). Example: &#123; enabled = true, type = "HTTP", path = "/Login", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Kubernetes startup probe. Uses /Login (LubeLogger's public, unauthenticated page). Example: &#123; enabled = true, type = "HTTP", path = "/Login", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Monitors service availability. Example: &#123; enabled = true, path = "/Login", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration. Uses /Login — LubeLogger's public, unauthenticated page — once fully ready to serve requests (the app root / is [Authorize]-gated and would fail an unauthenticated probe). Example: &#123; enabled = true, type = "HTTP", path = "/Login", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration. Uses /Login (LubeLogger's public, unauthenticated page). Do not change to / — it is [Authorize]-gated and would fail the probe even on a healthy container. Example: &#123; enabled = true, type = "HTTP", path = "/Login", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

#### Step 1 — Configure

**Which probe fields are live on this module.** LubeLogger's probes come from `startup_probe` and
`liveness_probe`, which the LubeLogger application configuration hands to the foundation.
`liveness_probe` drives the liveness **and** readiness probes, and the Gateway's
`HealthCheckPolicy` mirrors it. `startup_probe_config` and `health_check_config` are declared and
forwarded but the foundation does not read them while the application configuration supplies
probes, so changing them applies green and changes nothing on the pod. The defaults:

- `startup_probe` — **HTTP** `GET /Login`, 15 s initial delay, 5 s timeout, every 10 s, 10 failures
  allowed (a little under two minutes). LubeLogger has no first-boot migration to wait for.
- `liveness_probe` — **HTTP** `GET /Login`, 30 s initial delay, 5 s timeout, every 30 s,
  3 failures. `/Login` is the public sign-in page and returns a literal 200, which is what the
  Gateway health check needs; `/` is sign-in-gated and returns 302.

Add monitoring:

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/Login"      # public, a literal 200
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
# liveness/readiness: httpGet /Login, initialDelaySeconds 30, timeoutSeconds 5, periodSeconds 30, failureThreshold 3
# startup:            httpGet /Login, initialDelaySeconds 15, timeoutSeconds 5, periodSeconds 10, failureThreshold 10
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /Login

gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# <SERVICE>-uptime-check   <a-b-c-d>.nip.io   /Login   60s
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

After a few minutes, **Monitoring → Uptime checks** shows the check passing from several regions. *The probe values are read from the LubeLogger configuration (code only on GKE); the HealthCheckPolicy mirroring the liveness probe, the uptime check and the alert policy were verified on `App_GKE` (Group 10).*

#### Explore further

- Change `health_check_config.path` to `/nope` and apply: the pod's probes do not change — read them back as above. That is the inert field, demonstrated.
- Break the liveness probe on purpose (`liveness_probe.path = "/nope"`): LubeLogger returns 404, kubelet restarts the container every `failure_threshold × period_seconds`, and `kubectl get pods` shows restarts climbing. Revert promptly.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host: a LoadBalancer Service with `reserve_static_ip = true` (probed as `<ip>.nip.io` over HTTP), a custom domain, or the Gateway with `enable_custom_domain = true`. On an ephemeral IP or a ClusterIP service the check is silently skipped.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error and the default is used. Check spelling.
- A probe path that returns 3xx or 204 keeps kubelet happy but fails the Gateway health check (which needs a literal 200). LubeLogger's `/` returns 302, so never set `liveness_probe.path = "/"` — the pod would stay Ready while the Gateway served 503.
- An uptime check makes sense here because the pod never scales to zero (`min_instance_count = 1`).

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/Login" }
alert_policies      = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** add an ordered chain of init jobs (LubeLogger has none of its own) · add a CronJob and run it on demand · add an `nginx` sibling and call it from inside the app container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes jobs for initialization tasks. LubeLogger requires no default initialization; only provide jobs for custom data loading or migration tasks. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | List of CronJobs to deploy alongside LubeLogger (e.g., for collection snapshots or maintenance tasks). |
| `additional_services` | `[]` | **No** | List of additional Kubernetes services to deploy alongside LubeLogger (e.g., sidecars, helper services). Removing an entry that has a persistent_volume deletes that disk with its data. |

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
NGINX_URL=$(kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- printenv NGINX_URL)
kubectl run lab-curl -n "$NS" --rm -it --image=curlimages/curl --restart=Never -- \
  curl -s -o /dev/null -w "%{http_code}\n" "$NGINX_URL"
# 200
```

The LubeLogger image is a .NET runtime image and is not known to ship `curl`, so the call is made
from a throwaway `curlimages/curl` pod in the same namespace.

*Verified on `App_GKE`, Group 11; not re-run on LubeLogger.* Adding `additional_services` changes the pod template, so the LubeLogger pod is replaced; its data stays on the PVC.

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- LubeLogger has **no default initialization job**, so nothing needs restating. Jobs run in their own pods and **cannot** see `/App/data`: the disk is a `ReadWriteOnce` volume owned by the LubeLogger pod, so a job meant to load or export LubeLogger data has to go through LubeLogger's web interface instead.
- LubeLogger ignores `NGINX_URL`; the sibling only demonstrates the injected URL.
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
`LubeLogger_GKE/main.tf`, so the foundation's default (`ALWAYS_ALLOW`: every image runs) applies whatever you set.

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

*Verified on `App_GKE`, Group 12; not re-run on LubeLogger.*

**This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations **and** the cluster checks images. Both are set in `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), and then they count for every pod in the cluster.

#### CI/CD walkthrough (read-only unless you have a repository)

LubeLogger is already built from a Dockerfile (the short wrapper in the LubeLogger configuration), so a repository holding that Dockerfile is enough for a trigger to build it; every build replaces the pod, and the new image opens the existing data on `/App/data`. With a repository and token you would set:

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

> **Objective:** Mount the shared NFS share, prove files written to it survive a pod replacement, and see why LubeLogger itself never writes there.

**You will:** turn NFS on at a new path · write, restart, read · confirm LubeLogger's own data stays on `/App/data` · turn NFS off again.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod as a shared persistent volume. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

#### Step 1 — Configure

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
```

(`job_active_deadline_seconds` is declared on this module but not forwarded by
`LubeLogger_GKE/main.tf`, so the foundation's default Job deadline applies whatever you set.)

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

# LubeLogger does not write here: the share holds only your marker; its data is still on /App/data
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls -A /srv/shared; du -sh /App/data'
# NFS is not carrying Redis for LubeLogger: the wrapper hardwires enable_redis = false
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'   # REDIS empty
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

*Verified on `App_GKE`, Group 13 — mount moved and write–restart–read proven. The 2026-08-12 LubeLogger test records Group 13 as passed on this module without listing what it checked.*

#### Explore further

- On modules that use Redis, equal `NFS_SERVER_IP` and `REDIS_HOST` values mean NFS is load-bearing even if the share is empty. LubeLogger is not one of them, so an empty share here really is unused.
- `nfs_instance_name` pins a specific NFS VM; leave it empty to use the one Services_GCP provides.

#### Watch out for

- Mount the share where the app **actually writes**. For LubeLogger that is `/App/data`, which belongs on the block disk (Lab 7): LiteDB locks its database file, and lock-based stores (SQLite, LevelDB, bbolt, LMDB, LiteDB) misbehave on NFS. Mounting NFS at `/App/data` is refused at plan time anyway while the PVC is on.
- A mount at the wrong path gives you a healthy, empty share while the data stays elsewhere — only a write–restart–read proves where data lands.

#### Revert

```hcl
enable_nfs      = false
nfs_mount_path  = "/mnt/nfs"
nfs_volume_name = "nfs-data-volume"
```

The marker file stays on the share (`/share/<SERVICE>`); it is removed when the deployment is deleted.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an application bucket, mount it into the pod with the GCS Fuse CSI driver, write to it from the app container, and encrypt it with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` with ownership mount options · write a file from the pod and find it in the bucket · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | Cloud Storage buckets to create in addition to the LubeLogger storage bucket. |
| `gcs_volumes` | `[]` | **No** | GCS FUSE volume mounts via CSI driver. The LubeLogger storage bucket is automatically added; use this for additional volumes. |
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
  # mount_options REPLACES the defaults, so restate them. LubeLogger runs as root,
  # so uid/gid 0 match the process that writes; a non-root app needs its own uid.
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "uid=0", "gid=0", "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Step 2 — Apply

Before you apply, confirm the user the test write will run as: `kubectl exec -n "$NS" "$WL" -c "$APP" -- id` should print `uid=0(root)` — the LubeLogger image declares no `USER`, according to the LubeLogger_GKE README. If it prints anything else, use those numbers instead.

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

The write must reach the **bucket**, not just succeed in the container — the last command proves it. *Verified on `App_GKE`, Group 14 (as uid 999); not re-run on LubeLogger.*

`storage_buckets` defaults to `[]` on this module, so the list above only adds `assets`; the LubeLogger configuration's own `storage` and `dpkeys` buckets are added separately and stay. LubeLogger never reads `/srv/gcs`: **do not mount a bucket at `/App/data`** — LiteDB needs the block disk, and GCS Fuse provides no file locking. **Do not remove or rename the `dpkeys` bucket**: it is mounted at `/root/.aspnet/DataProtection-Keys` on every pod with no `mount_options`, which works only because LubeLogger runs as root, and losing its contents signs every user out (not fatal — they sign in again).

#### Explore further

- Read the `dpkeys` mount the module adds for you: `kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.volumes[*]}{.name}{"\t"}{.csi.volumeAttributes.bucketName}{"\n"}{end}'` shows a `dpkeys` volume backed by `gcs-$SERVICE-dpkeys`, and no volume for `gcs-$SERVICE-storage` while the PVC is on.
- On a non-root image, removing the `uid`/`gid` options leaves the mount owned by root and the app gets `Permission denied` — the GKE Fuse driver does not default to a writable owner for non-root users. LubeLogger, running as root, would not show this.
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

> **Objective:** see that LubeLogger has no Redis connection to configure, and that the one Redis field on its form does nothing.

**You will:** read the pod's environment for `REDIS_*` variables · learn why `redis_auth` and the appendix's Redis fields are inert on this module.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `redis_auth` | `""` | Yes | Redis authentication password. Not applicable to LubeLogger. Forwarded to foundation module for compatibility. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

**What applies here.** LubeLogger keeps everything in its embedded LiteDB file and uses no cache
server. `LubeLogger_GKE/main.tf` passes `enable_redis = false` to the foundation as a fixed value,
so the foundation injects no `REDIS_HOST`, `REDIS_PORT`, `REDIS_URL` or `REDIS_AUTH`, and the
NetworkPolicy (Lab 6) adds no Redis egress rule. `redis_auth` is forwarded, but the foundation reads
it only when `enable_redis` is true, so it changes nothing; the appendix's `enable_redis`,
`redis_host` and `redis_port` are not forwarded at all.

#### Step 1 — Configure

Nothing to configure. Read the current state instead (Step 3).

#### Step 2 — Apply

None.

#### Step 3 — Verify

```bash
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'printenv | grep -c "^REDIS_"'   # 0
```

*Code only on LubeLogger. The 2026-08-12 test records Group 15 as passed on this module without saying what it checked; the foundation's Redis
injection itself was verified on `App_GKE`,
Group 15.*

#### Watch out for

- Setting `enable_redis = true` in the appendix applies green and injects nothing, because the
  wrapper overrides it. That is intended: LubeLogger would not read the variables anyway.

#### Revert

Nothing to revert.

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** understand LubeLogger's "no database" configuration, and see that the database fields on its form apply green and change nothing.

**You will:** confirm there is no Cloud SQL database, user, proxy or job · learn why the foundation's "no database" guards do not fire on this module · learn which fields in this group do nothing on LubeLogger.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not referenced — LubeLogger has no SQL database. Forwarded to foundation for compatibility. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_mysql_plugins` | `false` | Yes | Enable MySQL plugins. Not referenced — LubeLogger has no SQL database. (e.g., false) |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. Not referenced — LubeLogger has no SQL database. |
| `enable_auto_password_rotation` | `false` | Yes | Enable automated database password rotation. Not applicable — LubeLogger has no SQL database. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a database password rotation event. Not applicable — LubeLogger has no SQL database. |
| `db_password_env_var_name` | `""` | Yes | Additional env var to expose the database password. Not applicable — LubeLogger has no SQL database. |
| `db_name` | `"lubeloggerdb"` | Yes | Not referenced — LubeLogger has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"lubeloggeruser"` | Yes | Not referenced — LubeLogger has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What applies here.** LubeLogger keeps its data in an embedded LiteDB file on `/App/data`
(Lab 7), so the LubeLogger configuration sets `database_type = "NONE"`. With it the foundation
discovers no Cloud SQL instance for the app and creates no database, no user, no password secret,
no proxy sidecar and no database jobs. Every field in this group therefore has nothing to act on:
`db_name` and `db_user` are forwarded as the foundation's database name and user but nothing is
created with them; `database_password_length` has no password to size; the `mysql_plugins` pair
and the `db_*_env_var_name` aliases have no database or connection; and
`enable_auto_password_rotation` (with `rotation_propagation_delay_sec`) is switched on only when a
database instance is found.

**Why nothing is refused at plan time.** The foundation has plan-time guards that reject
`enable_cloudsql_volume`, `enable_auto_password_rotation` and `enable_custom_sql_scripts` "when
`database_type` is `NONE`". They test the foundation's own `database_type` input, which this wrapper
does not forward — the appendix's `database_type` is documentation only — so the guards see the
foundation default `POSTGRES` and pass. The features are still switched off further down, because
each one also needs a discovered Cloud SQL instance and an instance search for `NONE` finds none.
The result is a green apply that changes nothing, not a plan error. `enable_backup_import` is not
among them: for a site without a database it restores the files backup (Lab 17). *Code only.*

#### Step 1 — Configure

Optional — to see the green no-op for yourself:

```hcl
enable_auto_password_rotation = true     # applies, creates nothing: no instance is discovered
```

#### Step 2 — Apply

**Update**. The apply succeeds; no rotation job, Pub/Sub topic or Eventarc trigger appears.

#### Step 3 — Verify

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl get jobs,cronjobs -n "$NS"                                                                 # no db-* jobs
gcloud run jobs list --project="$PROJECT" --region="$REGION" --format="value(name)" | grep -c rotat   # 0
```

*The "no database" configuration on GKE was verified on Homepage_GKE (2026-11-18 representative
run): no proxy, jobs or database. The guard behaviour described above is read from
`App_GKE/validation.tf` and the wrapper's `main.tf` — code only.*

#### Watch out for

- **Do not try to give LubeLogger a database through this form.** LubeLogger can use an external
  PostgreSQL instead of LiteDB (through its own `POSTGRES_CONNECTION` setting), but this module
  does not wire that: `database_type` is fixed to `NONE` by the LubeLogger configuration and the
  form's `database_type` is not forwarded.
- `db_name`/`db_user` look meaningful and are inert here.

#### Revert

```hcl
enable_auto_password_rotation = false
```

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** see how the foundation backs up LubeLogger's disk without a database, and how to protect `/App/data` with a snapshot of your own.

**You will:** find the `files-export` CronJob · set how long its archives are kept · snapshot the
`/App/data` disk. **Time:** 15 min · **Cost:** a disk snapshot (pennies per GB-month) ·
**Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule for automated backups (e.g., '0 2 * * *' for daily at 2am). Leave empty to disable. |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Enable automatic import of a backup during deployment. (e.g., false) |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_format` | `"tar"` | Yes | Backup file format. (e.g., 'tar') |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`, a file name in the backups bucket. |

**What applies here.** LubeLogger has no Cloud SQL database, so the foundation creates no
`db-export` CronJob. In its place it creates the CronJob `$SERVICE-files-export`, on
`backup_schedule`. Each run takes a snapshot of the disk behind `/App/data` (`data-$SERVICE-0`)
while LubeLogger runs, makes a temporary disk from it and starts the job `$SERVICE-files-archive`,
which reads that disk read-only; the job, the temporary disk and the snapshot are removed
afterwards. The result is `backups/backup-<time>.tar.gz` in `gcs-$SERVICE-backups`: every file of
the disk as it was at that moment (`nfs_files/`) and, for every SQLite database, a copy that was
opened and checked (`sqlite_copies/`). The LiteDB file is not SQLite: it is in the archive as the
snapshot caught it (crash-consistent). The site's buckets are copied into the same bucket
(`files/storage/` and `files/dpkeys/`).

`backup_retention_days` is applied by that job, not by a bucket lifecycle rule: after a new archive
is complete it removes its archives in `backups/` older than that many days and always keeps the
newest three. The copy of the buckets in `files/` is never pruned.

`enable_backup_import = true` restores such an archive into a **new** site: deploy the new site with
`deploy_application = false`, copy the archive (and the folder `files/`) into its backups bucket,
then update with `deploy_application = true`, `enable_backup_import = true` and `backup_file =
"backups/backup-<time>.tar.gz"`. The pod then gets a first step `files-import` that runs before
LubeLogger starts, never unpacks over files and does its work once. Do not turn it on for a site
that is in use: the step stops with an error on a disk that already holds files, and the pod does
not start. It reads from the backups bucket only (`backup_source = "gcs"`); `backup_format` is not
read by it, and `backup_uri` is declared on this module's form but never passed to the foundation.

*Read from the foundation's code (the [App_GKE guide](../modules/App_GKE.md), Group 17, describes
it); not run on LubeLogger.*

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

**Protecting LubeLogger.** The scheduled backup above already puts this disk into the backups
bucket; what follows is a second copy at a moment you choose. The whole application state — LiteDB
file, documents, images and LubeLogger's own configuration — is on one disk, so **snapshot the
disk** that holds `/App/data`:

```bash
PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
gcloud compute snapshots create "lubelogger-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
  --source-disk-zone="$ZONE" --project="$PROJECT"
```

A snapshot of a running LiteDB file is crash-consistent, not application-consistent; for a clean
copy, scale the StatefulSet to 0 first (`kubectl scale "$WL" -n "$NS" --replicas=0`) and back to 1
afterwards. LubeLogger also has its own backup download in its settings page, which produces a
file you keep on your workstation. *Both are code only / product behaviour, not tested here.* The
`dpkeys` bucket is not on the disk; losing it only signs users out.

#### Watch out for

- The backups bucket is deleted with the deployment, and the scheduled archives with it: copy the
  ones you want to keep somewhere else first.
- Snapshots are **not** deleted with the deployment — delete them yourself (Task 6).

#### Revert

```hcl
backup_retention_days = 7
```

---

### Lab 18 — Custom SQL Scripts (Group 18)

> **Objective:** see that custom SQL scripts need a SQL database, which LubeLogger does not have.

**You will:** read why the feature cannot run here, and optionally watch it apply green and do nothing.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Enable execution of custom SQL scripts from GCS during initialization. Not applicable to LubeLogger (no SQL database). (e.g., false) |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket name containing custom SQL scripts. Not applicable to LubeLogger. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix in GCS bucket for SQL scripts. Not applicable to LubeLogger. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as database root user. Not applicable to LubeLogger. (e.g., false) |

Custom SQL scripts run against the app's Cloud SQL database. LubeLogger has none — its LiteDB
database is a file on its own disk and is not reachable with SQL from a job.

#### Step 1 — Configure

Optional:

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

#### Step 2 — Apply

**Update**. The plan is **not** refused on this module (Lab 16 explains why), but the scripts job
needs a discovered Cloud SQL instance and is never created. The bucket read grant may still be
added to the bucket you name. *Code only.*

#### Step 3 — Verify

```bash
kubectl get jobs -n "$NS" | grep -c custom-sql                     # 0
curl -s -o /dev/null -w "%{http_code}\n" "$URL/Login"             # 200 — LubeLogger unaffected
```

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** Understand the Gateway API global load balancer LubeLogger is published through by default — its `nip.io` certificate, health check and static IP — and move it to your own domain.

**You will:** read back the Gateway the baseline already created · see its health check mirror LubeLogger's liveness probe · add your own domain · learn what renaming the static IP does.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** a global external Application Load Balancer and a global static IP · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes. The 'nfsserver' tag is required when enable_nfs is true. (e.g., ['allow-ingress', 'nfsserver']) Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Enable custom domain configuration via Kubernetes Gateway API with SSL certificates. (e.g., false) |
| `application_domains` | `[]` | **No** | List of custom domains for the application (e.g., ['lubelogger.example.com']). |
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
domain pointing at the Gateway IP (`$GW_IP`) and browse the new host once DNS resolves. LubeLogger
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

# The Gateway health check mirrors liveness_probe (not health_check_config)
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /Login

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/Login"   # 200
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window. *The Gateway, `nip.io` certificate, custom domains and static-IP renaming are verified on `App_GKE` (Group 19); the `/Login` request path is read from the LubeLogger configuration (code only on GKE). The 2026-08-12 LubeLogger baseline recorded a final 302 on the app root without saying whether it went through the Gateway.*

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` now shows `ClusterIP` with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. The old L4 IP is released when you switch the Gateway on, and a new one is assigned if you switch it off again. `NodePort` is not converted and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- **Turn the Gateway off** (`enable_custom_domain = false`): the Gateway, certificate and global IP are deleted, a regional `$SERVICE-lb-ip` is reserved, and the Service becomes an L4 `LoadBalancer` on plain HTTP. Read the new address with `kubectl get svc "$SERVICE" -n "$NS"`. Turn it back on afterwards. *Code only on LubeLogger.*
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate. Verify with `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Set `network_tags = ["lab-tag", "nfsserver"]` and confirm nothing changes: the foundation merges `network_tags` into a value nothing reads, so no node or pod gets a new tag.

#### Watch out for

- Switching the Gateway on or off changes the public address: on, the regional LB IP is released; off, a new regional IP is reserved. Update DNS records and bookmarks accordingly.
- LubeLogger builds its links from the request, and this module sets no public-URL variable for it, so a host change needs nothing on the LubeLogger side. Sessions are cookie-scoped to the host, so you sign in again on a new host.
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
```

`iap_support_email` is declared on this module (appendix) but not forwarded, so it is left out
here. Try it first **without** the client ID/secret: the plan fails with *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* — and a companion check refuses an empty allowlist. Then fill them in and **Update**. ~5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Open `https://$HOST/Login` in a browser signed in as an authorised user: after the Google sign-in you reach LubeLogger's own sign-in page — IAP is a second gate, not a replacement for LubeLogger accounts. A user not on the list sees an IAP access-denied page. *The plan-time guards were verified on `App_GKE` (Group 20) and the 302 to Google sign-in on `Odoo_GKE` (Group 20); not re-run on LubeLogger.*

#### Explore further

- Try `enable_cdn = true` with IAP on: the plan fails — *"Cloud CDN and IAP cannot be enabled together."*

#### Watch out for

- IAP protects only the **Gateway** path. With the Gateway on, a `LoadBalancer` Service is created as `ClusterIP`, so there is no second address (see Lab 19 *Explore further*); `service_type = "NodePort"` is not converted and is not behind IAP — don't combine them.
- The IAP accessor role is granted at **project** level, so it also opens other IAP-protected apps in the same project to the same people.
- An empty allowlist is refused at plan time rather than locking everyone out.
- LubeLogger's own API and any shared links are behind IAP too; callers without a Google identity on the list are refused.

#### Revert

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/Login"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
# (the probes use "/", which LubeLogger itself answers with a 302 — a 302 means the WAF let it through)
```

*Verified on `Odoo_GKE`, Group 21 — XSS/SQLi 403 after ~7 min; not re-run on LubeLogger.*

The OWASP rules can also block legitimate requests whose form fields look like code or SQL (a note containing quotes and `OR`, for example). If saving a record starts returning 403, read the load balancer's request log for the rule that fired.

Enable CDN yourself (the module cannot), then confirm:

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Explore further

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/Login"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`; the XSS probe then returns 200, because priority 100 allows you before the WAF rules.

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- Armor protects only the Gateway. A remaining external L4 IP on the Service (Lab 19 *Explore further*) is not protected.
- CDN caching in front of LubeLogger can serve one user's response to another if a response is cacheable; leave CDN off unless you have checked the cache headers.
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

*Verified on `App_GKE`, Group 22; not re-run on LubeLogger.*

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

2. **Scale** — for LubeLogger, don't: keep `min_instance_count = max_instance_count = 1`, because each extra replica is a separate, empty LubeLogger on its own disk (Lab 4). On other modules you would change `min_instance_count` / `max_instance_count` and click **Update** on the deployment details page — the module owns the workload spec and the HPA, so scaling is a configuration change, not a manual `kubectl scale` (a manual edit is overridden by the HPA or the next apply). The HPA never scales below 1 replica, so `min_instance_count = 0` does not park the app; to free cluster capacity on a lab project, delete the deployment when you are done (Task 6).

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; the wrapper image is rebuilt with Cloud Build and the StatefulSet replaces its pod (a short gap; the data stays on `/App/data` and the new version opens it in place). Snapshot the disk first (Lab 17). The default `application_version = "latest"` means the tested release `v1.7.5`, so a rebuild does not pull a newer LubeLogger; to upgrade, set the exact tag of the newer release.

4. **Restart pods** to pick up rotated secrets or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"     # none of LubeLogger's own
   kubectl get jobs,cronjobs -n "$NS"                       # your own jobs, and the files-export CronJob
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Check what is using the disk** before it fills (uploaded receipts and photos accumulate
   under `documents` and `images`):

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'df -h /App/data; du -sh /App/data/* 2>/dev/null'
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # ASP.NET Core startup and request log
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="lubelogger"` for the app only, or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

3. **Load-balancer view** — once the Gateway is active (Labs 19–21), **Network services → Load balancing** shows request rate, latency and backend health, and Cloud Armor decisions appear in the load balancer's request logs (`resource.type="http_load_balancer"`, field `jsonPayload.enforcedSecurityPolicy`).

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques, plus the failure modes observed when the App_GKE foundation was tested group by group on a live project, and LubeLogger's own.

- **The apply succeeded but there is no workload (no namespace, no pods).** The module discovers the cluster and reads its status by impersonating `resource_creator_identity`; if that impersonation is denied, the status read fails. Older versions treated that as "no cluster" and skipped every Kubernetes resource while reporting success. The module now **fails the plan** with *"Cluster '…' was discovered … but its status could not be read"* and the exact `gcloud … --impersonate-service-account` command to reproduce it. Fix the impersonation grant, or (outside the platform) use the caller identity.
- **Pod not Ready / CrashLoopBackOff:** inspect events and logs:

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory (which reports `OOMKilled`). Check the probe path returns a literal 200 at the pod (Task 2, step 3).
- **Gateway 503 while the pod is Ready:** test `/Login` at the pod (`kubectl port-forward`, Task 2). The Gateway health check needs a literal 200; if someone set `liveness_probe.path = "/"`, the 302 passes kubelet and fails the Gateway.
- **Your vehicles are gone and only `siteadmin` with the password from Secret Manager works:** the pod started with an empty `/App/data` — the PVC was disabled, re-pointed or replaced (Lab 7). Check `kubectl get pvc -n "$NS"` and the mount path before anything else.
- **Everyone is signed out after a restart:** the `dpkeys` bucket mount is missing or was emptied, so ASP.NET Core generated new cookie-signing keys. Check `gcloud storage ls "gs://gcs-$SERVICE-dpkeys/"` and the pod's volumes (Lab 14). Data is unaffected.
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. A Job that hits `job_active_deadline_seconds` reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (Lab 8; raise the quota or use binary memory suffixes), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **No external IP / `<pending>`:** `kubectl describe svc "$SERVICE" -n "$NS"`; an address quota (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) is exhausted — free unused addresses (`gcloud compute addresses list --filter="status=RESERVED"`).
- **Gateway returns 503 / 404 / no TLS:** wait 5–15 minutes after `PROGRAMMED` and up to an hour for the certificate. If it persists, test the health path at the pod — the Gateway health check needs a literal `200`, while kubelet accepts redirects. `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; trust the HTTP response through the LB.
- **A setting "applied" but nothing changed:** check the lab's *Watch out for* — `stateful_fs_group`, `service_annotations`/`service_labels` (create-time only), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, the registry retention settings (inert on a foundation), and misspelt object keys (dropped silently).
- **StatefulSet update fails with "Missing Resource Identity After Update":** a provider bug. Run **Update** again unchanged; in testing the second run completed both times.
- **Image build or mirror failed:** review **Cloud Build → History**; the workload keeps its previous image.
- **403 / permission errors from the app:** the pod runs as the Kubernetes SA bound by Workload Identity to `gke-sa-<PREFIX>`; a secret you add (Lab 5) or a bucket you mount (Lab 14) must grant that SA access (the module does this for the secrets and buckets it knows about — check with `gcloud secrets get-iam-policy` / `gcloud storage buckets get-iam-policy`).

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace (and with it the `/App/data` disk), Secret Manager secrets, GCS buckets,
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
| Lab 17 | Disk snapshots you took of `/App/data` | `gcloud compute snapshots list --filter="name~lubelogger-lab"`, then `gcloud compute snapshots delete` |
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

### LubeLogger-specific notes for Tasks 3–6

- **`/App/data` is the deployment.** The LiteDB file, uploaded documents and images, and
  LubeLogger's own settings all live on the PVC `data-$SERVICE-0`. Never disable the PVC or change
  its mount path on a running LubeLogger (Lab 7), and snapshot it before upgrades (Lab 17).
- **One secret.** Secret Manager holds the first administrator password; change it in LubeLogger.
  The only other key material is the ASP.NET Core data-protection keys in the `dpkeys` bucket; losing them signs
  everyone out but loses no data.
- **One replica only.** Each StatefulSet replica would have its own disk and its own LiteDB file,
  and nothing in the module stops `max_instance_count > 1` (Lab 4).
- **Health path.** `/Login` is public and returns 200; `/` redirects (302). Use `/Login` for probes
  and uptime checks.
- **Tear-down.** Deleting the deployment deletes the namespace — and the `/App/data` disk with
  it — plus the buckets (`force_destroy`). Snapshot the disk first if you want to keep anything.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | The description of the module. (e.g., "LubeLogger GKE: Deploy the LubeLogger open-source backend on GKE Autopilot.") |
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
| `application_description` | `"LubeLogger on GKE Autopilot"` | Yes | Brief description of the application's purpose. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_image_source` | `"custom"` | Yes | Determines how the container image is sourced. Use 'prebuilt' to deploy an existing image URI directly, or 'custom' to build the image from source. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_image` | `""` | Yes | Image URI. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_port` | `8080` | Yes | TCP port that the LubeLogger container listens on. For LubeLogger this is always 8080 (set via LubeLogger_Common); this variable is not forwarded to App_GKE and has no effect. |
| `container_resources` | see `variables.tf` | Yes | CPU/Memory limits for the LubeLogger container. When set, overrides cpu_limit and memory_limit. Example: &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_build_config` | see `variables.tf` | Yes | Build Config. Not referenced — setting this variable has no effect on deployment in this application module. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Cloud SQL Auth Proxy socket mount path. Not referenced — LubeLogger has no Cloud SQL database. |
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
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Not referenced — LubeLogger has no SQL database; the database_type is fixed to NONE by LubeLogger_Common. |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance. Not referenced — LubeLogger has no SQL database. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance. Not referenced — LubeLogger has no SQL database. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR range for the inline GKE subnet. Not referenced — setting this variable has no effect on deployment in this application module. |
| `application_database_name` | `"lubeloggerdb"` | Yes | Database name for Cloud SQL. Not referenced — LubeLogger has no SQL database. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"lubeloggeruser"` | Yes | Database user for Cloud SQL. Not referenced — LubeLogger has no SQL database. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `enable_postgres_extensions` | `false` | Yes | Enable PostgreSQL extensions. Not referenced — LubeLogger has no SQL database. |
| `postgres_extensions` | `[]` | Yes | PostgreSQL extensions to install. Not referenced — LubeLogger has no SQL database. |
| `enable_topology_spread` | `false` | Yes | Adds Kubernetes TopologySpreadConstraints. Not referenced — setting this variable has no effect. |
| `topology_spread_strict` | `false` | Yes | Controls the whenUnsatisfiable behaviour of the topology spread constraint. Not referenced — setting this variable has no effect. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Binary Authorization enforcement mode. Not referenced — setting this variable has no effect on deployment in this application module. |
| `backup_file` | `"backup.tar"` | Yes | Path of the files backup to restore, in this deployment's backups bucket (for example `backups/backup-<time>.tar.gz`). Read only when `enable_backup_import` is true (Lab 17). |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values to inject directly into Kubernetes Secrets, bypassing Secret Manager data source reads. Not referenced — setting this variable has no effect on deployment in this application module. |
| `scripts_dir` | `""` | Yes | Path to initialisation scripts directory. Not referenced — setting this variable has no effect on deployment in this application module. |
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
| Lab 3 — Application Identity | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Size the LubeLogger pod, see why it must stay at one replica, and learn which runtime settings take effect only at creation |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend Config | Lock the namespace down with a NetworkPolicy, prove LubeLogger still serves through the Gateway, and tune shutdown and rollout timing |
| Lab 7 — StatefulSet / PVC | Read the StatefulSet and `/App/data` disk the baseline already has, and **prove** LubeLogger's data survives a pod replacement |
| Lab 8 — Resource Quota | Turn on the namespace ResourceQuota and see that its limits are the foundation's defaults, because the quota sizes are not forwarded |
| Lab 9 — Reliability | See why a single-replica LubeLogger gets no PodDisruptionBudget and why the zone-spread settings do nothing here |
| Lab 10 — Observability | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Mount the shared NFS share, prove files survive a restart, and see why LubeLogger never writes there |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it from the app container, and encrypt it with CMEK |
| Lab 15 — Redis Cache | See that LubeLogger uses no Redis and that the Redis field on its form does nothing |
| Lab 16 — Database Backend | Understand LubeLogger's "no database" configuration, and see that the database fields apply green and change nothing |
| Lab 17 — Backup & Maintenance | See how the scheduled files backup covers this site without a database, and how to protect `/App/data` with a disk snapshot of your own as well |
| Lab 18 — Custom SQL Scripts | See why custom SQL scripts cannot run on LubeLogger, which has no SQL database |
| Lab 19 — Access & Networking | Read back the Gateway API load balancer LubeLogger is published through by default, its `nip.io` certificate and health check, and add your own domain |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of the app with IAP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
