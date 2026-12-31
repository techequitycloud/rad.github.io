---
title: "DokuWiki on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy DokuWiki on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# DokuWiki on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/DokuWiki_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 40–55 minutes, most of it waiting for the first
deploy and the Gateway certificate; each feature lab 5–40 minutes; every lab end to end about
7–8 hours.

DokuWiki is an open-source wiki that needs **no database**: every page is a text file, and edit
safety rests on lock files written next to the pages. The **DokuWiki on GKE Autopilot** module runs
it as a single-pod **StatefulSet** on port 8080 (Apache) behind the Gateway API global load
balancer, with a 10 GiB block persistent disk mounted at `/storage`, which is where the image keeps
the wiki. It is a thin wrapper: the DokuWiki-specific pieces come from the shared DokuWiki
application configuration — a thin image built `FROM dokuwiki/dokuwiki` (the `latest` default
resolves to the pinned release `2024-02-06b`) whose entrypoint makes sure `/storage` exists,
creates the administrator of a new wiki and then hands over to the image's own entrypoint. There is
one secret (the administrator password); there are no setup jobs, no Cloud SQL, no NFS
and no Redis. Everything else — networking, jobs, backups, security and monitoring — comes from the
App_GKE foundation.

This lab is about operating the **GKE module and the Google Cloud platform**, not DokuWiki itself.
It is many labs in one: everyone deploys and verifies a baseline, then you pick the feature labs you
care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including
  the first sign-in. Everyone does this.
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
| Task 1 | 1 | Deploy DokuWiki with defaults, sign in as `admin`, and find every resource it created | 35–50 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size the DokuWiki pod, see why it must stay at one replica, and learn which runtime settings take effect only at creation | 20 min | Yes (larger pod) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Lock the namespace down with a NetworkPolicy, prove DokuWiki still serves through the Gateway, and tune shutdown and rollout timing | 25 min | No | Service mesh / multi-cluster need platform features (optional) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Read the StatefulSet and `/storage` disk the baseline already has, and **prove** the wiki survives a pod replacement | 25 min | No (the baseline disk) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why a single-replica DokuWiki gets no PodDisruptionBudget, and add zone-spread constraints | 15 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Mount the shared NFS share, prove files survive a restart, and see why the wiki stays on its disk | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Read exactly which Redis variables the module would inject, and why DokuWiki leaves Redis off | 15 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Understand DokuWiki's "no database" configuration and the plan-time guards that keep it consistent | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See the scheduled backup of the `/storage` disk, set how long archives are kept, and keep copies of your own | 15 min | Small (a disk snapshot) | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | See why custom SQL scripts are refused on DokuWiki, which has no SQL database | 5 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Read back the Gateway API load balancer DokuWiki is published through by default, its `nip.io` certificate and health check, and add your own domain | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of the app with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy DokuWiki on GKE from the RAD platform, sign in as its administrator, and locate every
  resource it provisions in the cluster and the project.
- Prove that the wiki lives on its persistent disk and survives a pod replacement, and explain why
  it must run as exactly one replica.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the live Kubernetes object, Google Cloud resource, or the pod's own view back.
- Recognise the settings this module shows but does not use.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Artifact Registry, and shared
  service accounts this module depends on). You do not need to deploy this yourself first — the
  platform automatically detects whether it already exists in the target project and provisions
  it before this module if not (see Task 1).
- A Google Cloud project with **billing enabled**, and regional `SSD_TOTAL_GB` quota for one
  10 GiB disk.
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
export APP="dokuwiki"           # application_name (Group 3) — change if you chose another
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
export WL="sts/$SERVICE"                   # DokuWiki runs as a StatefulSet (the PVC is on by default)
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
- **Verify by reading back the deployed resource.** Every Verify step reads the live object — `kubectl get … -o jsonpath`, `gcloud … describe`, an env var inside the pod, a `curl` of the endpoint, or a write–restart–read for storage. When this module was tested group by group, several settings applied green while changing nothing (they are called out in each lab's *Watch out for*). A green apply is not proof.

---

## Task 1 — Deploy the baseline [Automated]

The baseline is the module's defaults. Group 1 (`project_id`, `tenant_id`, `region`) is the only
group you must set, so it is covered here rather than in its own lab.

What the defaults give you: one DokuWiki pod (0.5 vCPU / 512 MiB limits) and exactly one replica
(the configuration pins the minimum to 1 and `max_instance_count` is 1, so the autoscaler never adds a
pod); a **StatefulSet** (because `stateful_pvc_enabled = true`) with a 10 GiB `standard-rwo`
disk at `/storage`; no database, no Cloud SQL proxy, no NFS and no Redis
(`database_type = "NONE"`, `enable_nfs = false`, `enable_redis = false`); a Gateway with a
reserved global IP, a Google-managed certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname
(`enable_custom_domain = true`); and one bucket, `gcs-<service>-backups`, which the foundation
always creates (`create_cloud_storage = false`, so nothing else).

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **DokuWiki (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. If a DokuWiki already runs on the same tenant in this project, set `application_name` (Group 3) to something else, such as `dokuwiki-lab`, and update `APP` in your shell variables to match. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   wrapper image with Cloud Build (`FROM dokuwiki/dokuwiki:2024-02-06b`), creates the namespace,
   then the StatefulSet (whose PVC is created with it) and the Gateway. DokuWiki seeds `/storage`
   itself on first start; there is no setup job. A first deploy takes roughly **20–35 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources are
   > registered. The platform's create pipeline runs a second, Kubernetes-aware apply
   > automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get sts,pods,pvc,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Expect a StatefulSet `$SERVICE` with one pod `$SERVICE-0` (`1/1` — no proxy sidecar), a PVC
   `data-$SERVICE-0` of 10Gi, an HPA with 1 to 1 pods, no jobs, the CronJob `$SERVICE-files-export` (Lab 17), and a
   Gateway `${PREFIX}-gateway`.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the DokuWiki Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |
| `project_id` | *(required)* | **No** | The GCP project ID where resources deploy. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** `/` is the path of the startup, liveness and readiness probes and of the Gateway
   health check, which needs a literal `200`:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"      # 200
   ```

   *A page served 200 through the load balancer (6 of 6 requests) was observed in the 2026-09-10 baseline.*

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour. Meanwhile reach the pod
   > through a port-forward: `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, then
   > `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8080/`.

2. **Sign in as the administrator.** The module created the user `admin` before the wiki was
   reachable, so `/install.php` is not needed. Read the generated password (the secret's name
   is also the deployment output `admin_password_secret`):

   ```bash
   ADMIN_SECRET=$(gcloud secrets list --project="$PROJECT" \
     --filter="name~dokuwiki AND name~admin-password" --format="value(name.basename())" --limit=1)
   gcloud secrets versions access latest --secret="$ADMIN_SECRET" --project="$PROJECT"
   ```

   Open `$URL` in a browser, choose **Log In**, sign in as `admin` with this password, and
   change it in the user profile. The account is written to `/storage`; the secret keeps the old
   value. Everybody may read the wiki, signed-in users may write, and visitors cannot register
   themselves.

3. **See what the baseline provisioned:**

   ```bash
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # just the DokuWiki container
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- id                    # uid=0(root)
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /storage         # the 10G block disk
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /storage/data/pages # the wiki's pages
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"
   ```

   Expect `uid=0(root)` (measured in the 2026-09-10 baseline), the PVC mounted at `/storage`, the seeded pages,
   and only the backups bucket.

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
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources. (e.g., &#123; environment = "dev", team = "platform" }) |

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `GKE Application - GKE Dashboard (…)` (the DokuWiki configuration sets no display name, so the foundation's fallback is used; see Lab 3). Google sends a verification email to new notification addresses.

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/" >/dev/null; done`) to see request and CPU panels move.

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

**You will:** see that the display name and description change nothing on this module · understand why `application_name` is fixed · see what `application_version` does on a custom build.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` makes the dashboard exist, which is where a display name would show.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"dokuwiki"` | **No** | Internal identifier for the application. Used in Kubernetes deployment names, Artifact Registry, and Secret Manager. (e.g., 'dokuwiki') |
| `application_display_name` | `"DokuWiki"` | Yes | Human-readable name for the application. Shown in the platform UI and monitoring dashboards. (e.g., 'DokuWiki') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'DokuWiki flat-file wiki on GKE') |
| `application_version` | `"latest"` | Yes | DokuWiki image tag for deployment tracking. 'latest' resolves to a pinned known-good dokuwiki-web tag at build time. (e.g., 'latest', 'v1.11.86') |

#### Step 1 — Configure

**These two fields are inert on DokuWiki.** The foundation takes the display name and description
from the application configuration, not from these form fields, and the DokuWiki configuration
sets neither. So the dashboard is titled with the foundation's fallback, `GKE Application`, whatever
you enter here. Read from the code (`App_GKE/modules.tf`); the descriptions on the form do not say
so.

```hcl
application_display_name = "Lab DokuWiki"                      # accepted, but changes nothing
application_description  = "DokuWiki lab deployment"           # accepted, but changes nothing
```

#### Step 2 — Apply

**Update**. Expect no change to the dashboard or the workload. ~3 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "GKE Dashboard"
# GKE Application - GKE Dashboard (…) — "Lab DokuWiki" does not appear
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Code only:* this outcome is read from the code and was not run on DokuWiki. On `App_GKE`, whose
own configuration does pass a display name, the title follows the field.

#### Explore further

- **Version bump:** set `application_version` to a dated `dokuwiki/dokuwiki` release tag (the default `latest` builds `2024-02-06b`). It is passed to the build as `DOKUWIKI_VERSION`, so it really selects the release, and a tag that does not exist fails Cloud Build. Copy `/storage` first (Task 3). Watch **Cloud Build → History** for a new build, then confirm the new tag: `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. The pods use `imagePullPolicy: Always` for custom images, so a rebuilt image under a reused tag is still pulled.

#### Watch out for

- A version bump rebuilds the image — it tests Cloud Build as much as the module. If the build fails the workload keeps the previous image.
- DokuWiki is a StatefulSet, so a version rollout has a brief outage while the old pod stops and releases the disk before the new one starts.

#### Revert

```hcl
application_display_name = "DokuWiki"
application_description  = "DokuWiki flat-file wiki on GKE"
application_version      = "latest"     # only if you bumped it; triggers another build
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size the DokuWiki pod, understand why it must stay at one replica, and learn which runtime settings are applied only when the workload is created.

**You will:** read the runtime settings back · lengthen the load-balancer timeout · change the size of the pod and see it replaced · see why a second replica would fork the wiki.
**Time:** 20 min · **Cost:** the larger pod is billed for its size until you revert · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Kubernetes workload is deployed. Set to false for infrastructure-only provisioning. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enables Vertical Pod Autoscaling (VPA) to automatically adjust CPU and memory requests. Recommended for GKE Autopilot to reduce cost. |
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. DokuWiki ships as a thin CUSTOM build (FROM dokuwiki/dokuwiki) so the release tag can be pinned via the app-specific DOKUWIKI_VERSION build ARG; keep 'custom'. |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas. Must be at least 1 for GKE. |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas. MUST remain 1: DokuWiki is a flat-file wiki whose edit safety depends on .lock files, and stateful_pvc_enabled gives every StatefulSet replica its OWN PVC via volumeClaimTemplates. Raising this creates an HPA targeting the StatefulSet, and each new replica starts with an EMPTY /storage that the upstream entrypoint seeds with default content -- producing several independent wikis behind one Service. Measured at replicas=2: a page created on pod-0 was absent from pod-1, and the same URL through the LoadBalancer returned the page 2 times out of 6 and 'This topic does not exist' the other 4. |
| `container_image` | `""` | Yes | Container image URI. Leave blank to use the default DokuWiki image. (e.g., 'us-docker.pkg.dev/my-project/my-repo/dokuwiki:latest') |
| `container_port` | `8080` | Yes | TCP port that DokuWiki (Apache) listens on inside the container. The dokuwiki/dokuwiki image serves on 8080. |
| `container_resources` | see `variables.tf` | Yes | CPU and memory resource limits for the DokuWiki container. DokuWiki is lightweight; 500m CPU and 512Mi memory is sufficient for moderate traffic. |
| `timeout_seconds` | `60` | Yes | Maximum seconds the load balancer waits for a backend pod response. Valid range: 0–3600. (e.g., 60) |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Use 'http1' or 'h2c'. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image from its source registry into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits. |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar. DokuWiki does not use a database — leave false. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path for the Cloud SQL Auth Proxy Unix socket. Not used by DokuWiki. |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |

**Why one replica.** Each StatefulSet replica gets its **own** PVC (`data-$SERVICE-0`,
`data-$SERVICE-1`, …), and a new replica starts with an empty `/storage` that the image seeds with
a default wiki. Measured in the 2026-09-10 baseline: with two replicas a page created on
pod 0 was missing on pod 1, and through the load balancer 2 of 6 requests found it. An edit that
lands on the other pod forks the page. Keep `max_instance_count = 1`. Above 1 the foundation
lets the HorizontalPodAutoscaler add the second replica on its own.

**What this wrapper passes on.** `container_resources.cpu_limit` and `.memory_limit` go to the
DokuWiki configuration, which sets the pod's limits; the request fields in the same object are
dropped (the configuration sets them to null, so they equal the limits). `min_instance_count` is
shown on the form but **does nothing**: the wrapper pins the minimum to 1. `timeout_seconds`,
`enable_vertical_pod_autoscaling`, `container_image_source` and `container_image` reach the
foundation. `container_port` must stay 8080 (Apache in the image), and `enable_cloudsql_volume` must
stay false — there is no database for the proxy.

#### Step 1 — Configure

```hcl
timeout_seconds    = 300        # Gateway backend timeout — long page saves and media uploads
container_resources = {
  cpu_limit    = "1000m"        # the pod is replaced with this size (see Verify)
  memory_limit = "1Gi"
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
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'   # 300
```

Expected: the resource columns show the sizes you set (`1` CPU / `1Gi`; Autopilot can round a size
up to one it allows): the pod is replaced with the new size. *The new size is read from the code
(`App_GKE/container_sizes.tf`); the rest is verified on `App_GKE`, Group 4; not re-run on DokuWiki.*
*Read from the code: the foundation now creates the HPA with a maximum of 1 as well.*

#### Explore further

- `enable_vertical_pod_autoscaling = true` replaces the HPA with a VPA that resizes the pod
  by recreating it — read its recommendation with `kubectl get vpa -n "$NS"` before trusting it.
  *Code only on DokuWiki.*
- `container_image_source = "prebuilt"` with `container_image = "dokuwiki/dokuwiki:<tag>"` would
  skip the wrapper build and its entrypoint. The stock image does not create the administrator: on a
  new wiki `/install.php` is open until you complete it. This was not tested.

#### Watch out for

- **Never raise `max_instance_count` above 1** — see *Why one replica*.
- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- DokuWiki is light; 512 MiB is ample for a small wiki. Large media uploads and search indexing are
  what push it up.

#### Revert

```hcl
timeout_seconds     = 60
container_resources = { cpu_limit = "500m", memory_limit = "512Mi" }
```

---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Deliver configuration and secrets to the pod safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** create a Secret Manager secret and inject it as an env var · add plain env vars · watch a value named like a token become a `secretKeyRef` · read the rotation schedule.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Additional static environment variables injected into the DokuWiki container. DokuWiki needs none by default (its settings are in the /storage data dir); use this for any extra dokuwiki/dokuwiki image overrides. (e.g., &#123; PHP_MEMORY_LIMIT = "256M" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of env var name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_rotation_period` | `"2592000s"` | Yes | Secret rotation schedule. (e.g., '2592000s' for 30 days) |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after a secret is created before proceeding. (e.g., 30) |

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/doku.php"   # sentinel replaced with the service URL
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
# -> 5 / https://<a-b-c-d>.nip.io/doku.php / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   https://<a-b-c-d>.nip.io/doku.php
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe "$DB_SECRET" --project="$PROJECT" --format="yaml(rotation)"
```

A pod that is `2/2 Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting.

#### Explore further

- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`). The Secret Manager → Kubernetes sync rotates about every **120 s**, so within ~1–2 minutes `kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data.LAB_API_KEY}' | base64 -d` shows `v2`. The **running** process keeps the old value — env vars are read at start — until you restart it: `kubectl rollout restart "$WL" -n "$NS"`.
- Try a name with a double underscore (`LAB__KEY`) and observe the sync rejecting it.
- DokuWiki takes its settings from files under `/storage`, edited in its admin pages, not from environment variables. The variables here reach the container, but DokuWiki does not read them unless a plugin does. `DOKUWIKI_DATA_DIR` is read by the wrapper entrypoint only to create the directory; do not set it — the disk is mounted at `/storage`.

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

> **Objective:** isolate the DokuWiki namespace with a NetworkPolicy and tune shutdown and rollout timing, while keeping the load balancer path working.

**You will:** enable network segmentation; prove DokuWiki still serves through the Gateway; tune grace period and rollout timeout.
**Time:** 25 min · **Cost:** none · **Prerequisites / external setup:** Multi-Cluster Services needs a registered fleet; service mesh needs Cloud Service Mesh — both optional and not required for this lab.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Yes | Enables Multi-Cluster Services by creating a ServiceExport. Requires the GKE Hub MCS feature. Not shown in the form: this setting has no effect; the app runs in one cluster. |
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. Requires Cloud Service Mesh or Anthos Service Mesh. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. (e.g., 'ClusterIP', 'LoadBalancer', or 'NodePort') |
| `workload_type` | `null` | **No** | Kubernetes workload type. DokuWiki is stateful (flat-file data on a block PVC); leave null so stateful_pvc_enabled = true auto-selects 'StatefulSet'. |
| `termination_grace_period_seconds` | `30` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating the container. Valid range: 0–3600. |
| `enable_network_segmentation` | `false` | **No** | Creates Kubernetes NetworkPolicy resources to restrict inter-pod traffic. Recommended for hardened deployments. |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy into. Leave empty to auto-discover. |
| `namespace_name` | `""` | **No** | Kubernetes namespace for the application resources. Leave empty to auto-generate. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"None"` | Yes | Session affinity mode for the Kubernetes Service. DokuWiki is stateless; use 'None' for even load distribution. |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes Deployment rollout to complete. |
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

Creates one NetworkPolicy; the pod template changes (grace period), so the StatefulSet replaces
its pod (the wiki stays on the PVC). 5–10 minutes.

#### Step 3 — Verify

*Verified on `Odoo_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# DokuWiki has no backend to reach, so the Gateway path is the whole test
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/"                                  # 200
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 60
```

DokuWiki makes outbound calls only for its extension manager and update check; the policy's egress
rules may not allow them. *Code only for that case.*

The policy allows traffic inside the namespace, from Google's load-balancer and health-check
ranges, DNS, the Cloud SQL instance's private IP, the NFS server and Redis.

#### Explore further

- Start a throwaway pod in another namespace and try to reach DokuWiki directly — it should time out:
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/`.
- Read the egress rules and note the Cloud SQL rule targets the instance's real private IP.

#### Watch out for

- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app (and recreates the Gateway and its reserved IP). If you ever pin them, pin them to the
  derived values you see today (`$CLUSTER`, `$NS`).
- `deployment_strategy` applies to a Deployment only (its description says it is not referenced; it is forwarded, but has nothing to act on here). DokuWiki is a StatefulSet, which replaces its single pod in place: the old pod stops and releases the disk before the new one mounts it. The inferred `Recreate` avoids exactly that; override it only if you accept the overlap. Check the result with `kubectl get deploy "$SERVICE" -n "$NS" -o jsonpath='{.spec.strategy.type}'`.
- Turning on `configure_service_mesh` or `enable_multi_cluster_service` without the platform
  feature behind it fails the apply or does nothing useful.

#### Revert

`enable_network_segmentation = false`, `termination_grace_period_seconds = 30`, `deployment_timeout = 1800`.

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** read the StatefulSet and `/storage` disk the baseline already has, and prove the wiki survives a pod replacement.

**You will:** read the StatefulSet, PVC and mount back · write a marker and a wiki page, delete the pod, and find both again · move future disks to HDD.
**Time:** 25 min · **Cost:** the baseline already pays for one 10 GiB disk (kept until you delete it) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **No** | Enables PVC templates in the StatefulSet so DokuWiki's flat-file data dir (/storage) is backed by a durable block PersistentVolumeClaim. DokuWiki is stateful (all wiki content lives on disk), so this defaults to true; setting it true auto-selects workload_type = 'StatefulSet'. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each StatefulSet PVC backing DokuWiki's /storage data dir. Only used when stateful_pvc_enabled is true. (e.g., '10Gi') |
| `stateful_pvc_mount_path` | `"/storage"` | **No** | Filesystem path for the per-pod PVC. Must be DokuWiki's data dir so wiki content persists across pod restarts. Only used when stateful_pvc_enabled is true. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass for StatefulSet PVCs. (e.g., 'standard-rwo') |
| `stateful_headless_service` | `null` | **No** | Creates a headless Kubernetes Service for the StatefulSet. Leave null to use module defaults. |
| `stateful_pod_management_policy` | `null` | Yes | Pod management policy for StatefulSet ('OrderedReady' or 'Parallel'). |
| `stateful_update_strategy` | `null` | Yes | Update strategy for StatefulSet ('RollingUpdate' or 'OnDelete'). |
| `stateful_fs_group` | `0` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Set to 0 to leave unset. |

**This is DokuWiki's storage.** `stateful_pvc_enabled = true` with `workload_type` left `null`
makes the workload a StatefulSet with a 10 GiB disk at `/storage`, and DokuWiki keeps its pages,
media, users and configuration there. A block disk suits it: the lock files that keep two edits of
one page apart work properly on it. Nothing else in the module holds wiki data. The pod runs as
root, so `stateful_fs_group = 0` (unset) does not stop it writing.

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
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 10Gi standard-rwo
kubectl get svc "$SERVICE-headless" -n "$NS" -o jsonpath='{.spec.clusterIP}{"\n"}'   # None (after the apply)
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /storage   # a real block device, ~10G

# Persistence: write, replace the pod, read back
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo lab7-marker > /storage/lab7-marker.txt'
# ...and in the browser, create and save a page called "lab7"
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- cat /storage/lab7-marker.txt   # lab7-marker
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ls /storage/data/pages          # lab7.txt among them
curl -s -o /dev/null -w "%{http_code}\n" "$URL/doku.php?id=lab7"               # 200
```

*Verified on `App_GKE`, Group 7 — persistence proven by write–restart–read, and the headless Service; not re-run on DokuWiki.* *A page written on the
disk and served from it was observed on DokuWiki in the 2026-09-10 baseline.*

#### Explore further

- Set `workload_type = "Deployment"` with the PVC still on: the plan fails rather than silently
  dropping the disk.
- Try `stateful_pvc_mount_path = "/mnt/nfs"` together with `enable_nfs = true`: the plan fails —
  a container cannot mount two volumes at one path.

#### Watch out for

- **Never set `stateful_pvc_enabled = false` or change `stateful_pvc_mount_path`** on a running
  DokuWiki: the new pod has an empty `/storage`, which the image seeds as a fresh wiki with
  only the user `admin` and the generated password. The old disk is kept but no longer mounted.
- `stateful_pvc_size` is the size of **new** disks; growing the existing PVC is not something this
  module does. Check `kubectl get pvc` after any change.
- `stateful_fs_group` is create-time only on a StatefulSet: changing it later applies green and changes nothing.
- The default class is SSD-backed and the regional `SSD_TOTAL_GB` quota is small on lab projects;
  scaling to zero **keeps** the PVC.
- `stateful_pod_management_policy` and `stateful_update_strategy` only matter with more than one
  replica; DokuWiki runs one.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a
  provider bug). The change has usually landed: run **Update** again unchanged.

#### Revert

```hcl
stateful_headless_service  = null
stateful_pvc_storage_class = "standard-rwo"
```

Delete the marker if you like: `kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- rm /storage/lab7-marker.txt`.

---

### Lab 8 — Resource Quota (Group 8)

> **Objective:** Cap the total CPU, memory and object counts the namespace may use, sized so normal rollouts still fit.

**You will:** create a ResourceQuota with headroom · read live usage against it · see the plan reject a bare-integer memory value.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Creates a Kubernetes ResourceQuota in the namespace to limit total resource consumption. |
| `quota_cpu_requests` | `""` | Yes | Total CPU requests allowed across all pods in the namespace. Leave empty for no quota. (e.g., '4', '4000m') |
| `quota_cpu_limits` | `""` | Yes | Total CPU limits allowed across all pods. Leave empty for no quota. (e.g., '8', '8000m') |
| `quota_memory_requests` | `""` | Yes | Total memory requests allowed across all pods. Leave empty for no quota. Must use binary unit suffix (e.g., '4Gi', '8192Mi'). |
| `quota_memory_limits` | `""` | Yes | Total memory limits allowed across all pods. Leave empty for no quota. Must use binary unit suffix (e.g., '8Gi', '16384Mi'). |

#### Step 1 — Configure

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + sidecar + jobs request,
quota_cpu_limits      = "8"       # so a surge pod or a Job can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
```

`quota_max_pods`, `quota_max_services` and `quota_max_pvcs` are group 0 in this module and are not
passed on, so the quota caps only CPU and memory.

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; pods are unaffected. ~3 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.cpu, limits.memory
```

Expected: `Used` shows the running pod(s) — app plus proxy sidecar — well under `Hard`.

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

> **Objective:** understand what the reliability settings can and cannot do for a single-replica DokuWiki.

**You will:** see that no PodDisruptionBudget exists at one replica · add topology spread constraints and read them on the pod spec · learn why a second replica is not an availability option here.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Yes | Creates a PodDisruptionBudget to limit simultaneous pod unavailability during voluntary disruptions. |
| `pdb_min_available` | `"1"` | Yes | Minimum pods that must remain available during voluntary disruptions. (e.g., '1', '50%') |
| `enable_topology_spread` | `false` | Yes | Adds TopologySpreadConstraints to distribute pods evenly across zones. Recommended for production with min_instance_count > 1. |
| `topology_spread_strict` | `false` | Yes | When true, uses 'DoNotSchedule' if spread constraint cannot be satisfied. Only used when enable_topology_spread is true. |

**Why the usual recipe does not apply.** Reliability on GKE normally means two or more replicas
and a PodDisruptionBudget that lets one be evicted. A second DokuWiki replica gets its own disk and
its own wiki (Lab 4), so it is not a spare. With `max_instance_count = 1` the module **skips the
PDB** even though `enable_pod_disruption_budget = true`, because a budget on one pod would either
allow no evictions (blocking node upgrades) or protect nothing. DokuWiki therefore has a short
outage when Autopilot drains its node; the replacement pod is scheduled in the zone of its disk and
mounts the same PVC.

#### Step 1 — Configure

```hcl
enable_topology_spread = true
topology_spread_strict = false   # safe with one replica
```

#### Step 2 — Apply

**Update**. The pod template gains the spread constraints, so the StatefulSet replaces its pod (the
wiki stays on the PVC). You may see the provider's "Missing Resource Identity" error — re-run
**Update**. ~5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get pdb -n "$NS"                                    # No resources found (one replica)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

*Verified on `App_GKE`, Group 9 — spread constraints; not re-run on DokuWiki.* The PDB skip at one replica is read from the code (`App_GKE/pdb.tf`) — *code only*. With one pod the constraints have nothing to spread.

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
| `health_check_config` | see `variables.tf` | Yes | Liveness probe configuration. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup probe configuration. Example: &#123; enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Example: &#123; enabled = false, path = "/", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Startup probe passed to DokuWiki_Common. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe passed to DokuWiki_Common. |

**Which probe settings are live here.** The wrapper passes `startup_probe` and `liveness_probe` to
the DokuWiki configuration, and the foundation reads the probes from there: `liveness_probe` drives
the liveness probe, the readiness probe and the Gateway's HealthCheckPolicy; `startup_probe` drives
the startup probe. `health_check_config` and `startup_probe_config` are forwarded too but are not
read, so editing them changes nothing. Both live probes default to HTTP `/` on port 8080 (startup:
10 s delay, 6 failures 10 s apart; liveness: 15 s delay, every 30 s).

#### Step 1 — Configure

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/doku.php"
  initial_delay_seconds = 5
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 12      # up to ~100 s for a slow start
}
liveness_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/doku.php"   # must return a literal 200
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

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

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

#### Explore further

- `/doku.php` and `/` render the same start page; both prove Apache, PHP and the files on `/storage` together. A path DokuWiki does not know still returns its "page does not exist" view, so check the status code, not just that something answered.
- Edit `health_check_config.path` instead of `liveness_probe` and re-read the pod spec: nothing changes, which is how to recognise an inert setting.
- Break the liveness probe on purpose (`path = "/nope"`): the app returns 404, kubelet restarts the container every `failure_threshold × period_seconds`, and `kubectl get pods` shows restarts climbing. Revert promptly.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host: a LoadBalancer Service with `reserve_static_ip = true` (probed as `<ip>.nip.io` over HTTP), a custom domain, or the Gateway with `enable_custom_domain = true`. On an ephemeral IP or a ClusterIP service the check is silently skipped.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error and the default is used. Check spelling.
- A probe path that returns 3xx or 204 keeps kubelet happy but fails the Gateway health check (which needs a literal 200) once you reach Lab 19.

#### Revert

```hcl
startup_probe        = { enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 10, timeout_seconds = 5, period_seconds = 10, failure_threshold = 6 }
liveness_probe       = { enabled = true, type = "HTTP", path = "/", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }
uptime_check_config  = { enabled = false, path = "/" }
alert_policies       = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** run an ordered chain of init jobs · add a CronJob and run it on demand · add an `nginx` sibling and call it from inside the app container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes Jobs to run before the application. DokuWiki requires no initialisation jobs. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | Scheduled cluster tasks. (e.g., for periodic cache management) |
| `additional_services` | `[]` | **No** | Sidecar or helper GKE services. Removing an entry that has a persistent_volume deletes that disk with its data. |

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

**Update**. New Jobs, a CronJob, a Deployment + Service for `nginx`, and a rollout of the app (it gains `NGINX_URL`; the StatefulSet replaces its pod). The apply waits ~45 s for `lab-base`. ~8 minutes.

DokuWiki has no initialization jobs of its own, so there is nothing to restate, and with no
database no job gets a Cloud SQL proxy.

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
kubectl exec -n "$NS" "$WL" -c "$APP" -- php -r \
  'echo substr(file_get_contents(getenv("NGINX_URL")), 0, 60), "\n";'
# <!DOCTYPE html>...
```

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- A sibling pod is a separate Deployment; it cannot see the wiki's disk.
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
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger for automated builds and deployments. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository. Required when enable_cicd_trigger is true. |
| `github_token` | `""` | Yes | GitHub Personal Access Token. Required when enable_cicd_trigger is true. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. Alternative to github_token. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced Trigger Config. Example: &#123; branch_pattern = "^main$", included_files = [], ignored_files = [], trigger_name = null, description = "Build trigger", substitutions = &#123;} }. |
| `enable_cloud_deploy` | `false` | **No** | Switches CI/CD to a managed Google Cloud Deploy pipeline. Requires enable_cicd_trigger = true. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Cloud Deploy promotion pipeline stages. Removing a stage from the list deletes the database and the buckets of that stage. |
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

> **Objective:** Mount the shared NFS share, prove files written to it survive a pod replacement, and see why the wiki itself stays on its disk.

**You will:** turn NFS on at a new path · write, restart, read · confirm the wiki's own data stays on `/storage` · turn NFS off again.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS). DokuWiki is stateless and does not require NFS. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path for NFS mount inside the container. Only used when enable_nfs is true. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for inline NFS GCE VM when no existing server is found. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

`enable_nfs` defaults to `false` here. Its description calls DokuWiki *stateless*; it is not — the
wiki is on the `/storage` disk (Lab 7). NFS is simply not where DokuWiki's data goes on GKE.
`job_active_deadline_seconds` is group 0 in this module and is not passed on.

#### Step 1 — Configure

```hcl
enable_nfs      = true
nfs_mount_path  = "/srv/shared"        # anywhere except /storage
nfs_volume_name = "lab-nfs-vol"
```

#### Step 2 — Apply

**Update**. The pod template changes and the StatefulSet replaces its pod (the PVC stays). ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol   (and /storage   data)
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl delete pod "$SERVICE-0" -n "$NS" && kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# DokuWiki does not write here: the share holds only your marker; the wiki is still on /storage
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls -A /srv/shared; du -sh /storage'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

*Verified on `App_GKE`, Group 13 — mount moved and write–restart–read proven; not re-run on DokuWiki.*

#### Explore further

- Set `enable_redis = true` with no `redis_host` while NFS is on: `REDIS_HOST` becomes the NFS
  server's IP, because that VM also runs Redis (Lab 15).

#### Watch out for

- **Do not mount NFS at `/storage`.** With the PVC there the plan fails (one path, one volume);
  with the PVC off the wiki would run on NFS, whose locking DokuWiki's lock files cannot rely on.
- Lock-based stores (SQLite, LevelDB, bbolt, LMDB) misbehave on NFS; DokuWiki's search index is
  plain files, but its edit locks are the reason it belongs on the block disk.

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
| `create_cloud_storage` | `false` | **No** | Controls whether the module provisions GCS buckets. DokuWiki is stateless and typically requires no persistent storage. |
| `storage_buckets` | `[]` | **No** | Cloud Storage bucket configurations. Only used when create_cloud_storage is true. |
| `gcs_volumes` | `[]` | **No** | GCS Fuse volumes to mount inside the container. |
| `manage_storage_kms_iam` | `false` | **No** | Creates CMEK KMS keyring and grants GCS service account encrypter/decrypter role. |
| `enable_artifact_registry_cmek` | `false` | **No** | Creates an Artifact Registry KMS key and enables CMEK encryption of container images. |
| `max_images_to_retain` | `7` | Yes | Maximum number of container images to keep in Artifact Registry. Set to 0 to disable. |
| `delete_untagged_images` | `true` | Yes | Automatically deletes untagged images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Days after which images are eligible for deletion from Artifact Registry. Set to 0 to disable.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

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
  # mount_options REPLACES the defaults, so restate them. DokuWiki runs as root
  # (uid=0, measured), so no uid/gid options are needed.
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

- On a non-root image the GKE Fuse driver does not default to a writable owner; you would add `uid=<n>`, `gid=<n>`, `file-mode=0664`, `dir-mode=0775`. DokuWiki here runs as root, so the write succeeds without them.
- **Do not move the wiki onto the bucket** (`mount_path = "/storage"`): the plan refuses a GCS mount on the PVC path, and object storage cannot honour DokuWiki's lock files.
- Upload a file from your shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) and list it from the pod after the stat cache expires (60 s).
- Note the backup bucket `gcs-$SERVICE-backups` (Lab 17) is created regardless of `create_cloud_storage` and `storage_buckets`.
- `create_cloud_storage` defaults to `false` on this module (its description calls DokuWiki stateless; the wiki is on the disk). The foundation creates the buckets in `storage_buckets` only when it is `true`.

#### Watch out for

- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an entry deletes the bucket **with its contents**.
- `mount_options` replaces the default list — always restate `implicit-dirs` and the cache TTLs.
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a Services_GCP foundation, whose shared registry owns its own policy.
- A GCS mount path must not equal the PVC mount path (plan-time check).

#### Revert

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
create_cloud_storage   = false
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** Point the app at a Redis server and understand exactly which variables the module injects, with and without a password.

**You will:** change the Redis port · set `redis_auth` and see `REDIS_URL` disappear and `REDIS_AUTH` appear as a secret.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none. DokuWiki does not use Redis, so this lab inspects the injected configuration only. (The `enable_redis` description's mention of rate limiting and bot detection is copied from another module; DokuWiki has no such feature.)

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Enables Redis for DokuWiki rate limiting and bot detection. Recommended for public-facing deployments. When true and no redis_host is provided, defaults to 127.0.0.1 (sidecar). |
| `redis_host` | `""` | Yes | Hostname or IP address of the Redis server. Leave blank to default to 127.0.0.1 when enable_redis is true. (e.g., '10.0.0.5') |
| `redis_port` | `"6379"` | Yes | TCP port on which the Redis server is listening. (e.g., '6379') |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if Redis does not require authentication. Treated as sensitive. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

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

In the baseline Redis is off and no `REDIS_*` variable is present. Turning it on with no `redis_host` makes `REDIS_HOST` the NFS server's IP, so it also needs `enable_nfs = true` (Lab 13), or the plan fails. *Not tested on this module.*

#### Explore further

- Set `enable_redis = false`: all `REDIS_*` variables disappear. This is the right setting for DokuWiki.
- Point `redis_host` at a Memorystore instance's private IP (`gcloud redis instances list --region="$REGION"`) for a managed Redis.

#### Watch out for

- An app that reads `REDIS_URL` must build it itself once `redis_auth` is set, because the module stops composing a URL rather than embed the password in it.
- Pointing `redis_host` at a non-existent address deploys fine and fails only inside the app. With network segmentation (Lab 6) on, the NetworkPolicy allows egress to the configured Redis host.

#### Revert

```hcl
enable_redis = false
redis_host   = ""
redis_port   = "6379"
redis_auth   = ""
```

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** understand DokuWiki's "no database" configuration and the guards that keep it consistent.

**You will:** confirm there is no Cloud SQL database, user or proxy · see the plan refuse rotation and the proxy · learn which fields in this group do nothing on DokuWiki.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Cloud SQL database type. DokuWiki does not use a database — this must remain 'NONE'. |
| `application_database_name` | `"dokuwikidb"` | Yes | Database name. Not applicable to DokuWiki. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"dokuwikiuser"` | Yes | Database user. Not applicable to DokuWiki. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not used by DokuWiki. Valid range: 16–64. WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Enables PostgreSQL extensions. Not applicable to DokuWiki. |
| `postgres_extensions` | `[]` | Yes | PostgreSQL extensions to install. Not applicable to DokuWiki. |
| `enable_mysql_plugins` | `false` | Yes | Enables MySQL plugins. Not applicable to DokuWiki. |
| `mysql_plugins` | `[]` | Yes | MySQL plugins to install. Not applicable to DokuWiki. |
| `enable_auto_password_rotation` | `false` | Yes | Enables automatic rotation of secrets. Not applicable to DokuWiki's session key. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a secret rotation before restarting pods. (e.g., 90) |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What applies here.** `database_type = "NONE"` is the DokuWiki default and must stay so: the
wiki is files on `/storage`. With it the foundation creates no database, no user, no password
secret, no proxy sidecar and no database jobs. So `application_database_name`,
`application_database_user` and `database_password_length` change nothing; the
`postgres_extensions` and `mysql_plugins` pairs have no database to act on; the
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

*Verified on Homepage_GKE (2026-11-18 representative run)*, which runs the same foundation with `database_type = "NONE"`; the guards are in
`App_GKE/validation.tf`. Not re-run on DokuWiki.

#### Watch out for

- **Do not change `database_type`.** A Cloud SQL engine would create a database DokuWiki never
  reads, add a proxy sidecar and database jobs, and turn on a nightly export of an empty database.

#### Revert

```hcl
enable_auto_password_rotation = false
enable_cloudsql_volume        = false
```

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** see how the foundation backs up DokuWiki's `/storage` disk without a database, and how a backup is restored.

**You will:** find the `files-export` CronJob · set how long archives are kept · take a backup · copy and snapshot the wiki.
**Time:** 15 min · **Cost:** a disk snapshot (pennies per GB-month) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for the backup job (`$SERVICE-files-export` on DokuWiki). Empty: no scheduled backup. |
| `backup_retention_days` | `7` | Yes | Days to retain backup files in the GCS backup bucket. |
| `enable_backup_import` | `false` | **No** | Restores a backup during deployment (into a new site; see *Restore* below). |
| `backup_source` | `"gcs"` | Yes | Backup source type. Must stay `gcs` on DokuWiki. |
| `backup_format` | `"sql"` | Yes | Backup file format. Not read by the restore of a site without a database. |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`, a file name in the backups bucket. |

**What applies here.** DokuWiki has no Cloud SQL database, so the foundation creates no `db-export`
CronJob. A site that keeps its data on a disk of its own gets the CronJob `$SERVICE-files-export`
instead, on `backup_schedule`. Each run takes a snapshot of the disk `data-$SERVICE-0` while
DokuWiki runs, makes a temporary disk from it, lets the job `$SERVICE-files-archive` read that disk
read-only, and removes all three again. The running application is not touched. The result is
`backups/backup-<time>.tar.gz` in `gcs-$SERVICE-backups`: every file of the disk as it was at
that moment (`nfs_files/`) and a checked copy of every SQLite database (`sqlite_copies/`).
At the defaults DokuWiki has no bucket of its own, so there is nothing else to copy.
`backup_retention_days` is how long the job keeps its archives: after a new one is complete it
removes those older than that many days, and always keeps the newest three. It is not a bucket
lifecycle rule. `enable_backup_import` restores such an archive into a **new** site (see
*Restore* below); `backup_source` must stay `"gcs"`, `backup_file` names the archive, and
`backup_format` is not read by this restore. `backup_uri`
is not passed on by the wrapper and does nothing.

#### Step 1 — Configure

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
```

#### Step 2 — Apply

**Update**. Only the backup job's retention setting changes; the workload is not touched. ~2 minutes.

#### Step 3 — Verify

*Read from the foundation's code (`App_GKE/files_backup.tf` and its scripts); not run on DokuWiki. The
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
runs before DokuWiki starts: it unpacks the archive onto the new disk, puts the checked database
copies in place and copies the buckets back. It never unpacks over files and does its work once.
Only from the backups bucket, not from Google Drive. **Do not set `enable_backup_import = true` on
this running site:** its disk already holds files, so the step ends with an error and the pod
does not start.

**Copies of your own.** The scheduled backups are deleted with the deployment. Two ways to keep a
copy of `/storage`, the whole wiki, yourself:

1. **Copy it** to the backups bucket (or your workstation):

   ```bash
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- tar czf /tmp/wiki.tgz -C /storage .
   kubectl cp "$NS/$SERVICE-0:/tmp/wiki.tgz" ./wiki.tgz -c "$APP"
   gcloud storage cp ./wiki.tgz "gs://gcs-$SERVICE-backups/wiki-$(date +%Y%m%d).tgz"
   ```

   Nothing removes such a copy: the backup job removes only its own archives in `backups/`.
   *Code only.*

2. **Snapshot the disk:**

   ```bash
   PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
   DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
   ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
   gcloud compute snapshots create "dokuwiki-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
     --source-disk-zone="$ZONE" --project="$PROJECT"
   ```

   *Code only.*

#### Watch out for

- The backups bucket is deleted with the deployment, together with the scheduled backups and any
  copies you put there. Keep a copy elsewhere for anything you must retain.
- Snapshots are **not** deleted with the deployment — delete them yourself (Task 6).

#### Revert

```hcl
backup_retention_days = 7
enable_backup_import  = false
```

Remove your copy if you like: `gcloud storage rm "gs://gcs-$SERVICE-backups/wiki-*.tgz"`.

---

### Lab 18 — Custom SQL Scripts (Group 18)

> **Objective:** see that custom SQL scripts need a database, and that the module refuses them rather than silently doing nothing.

**You will:** submit the feature and read the plan-time refusal.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Runs custom SQL scripts from a GCS bucket. Not applicable to DokuWiki (no database). |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket for SQL scripts. Not applicable to DokuWiki. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix for SQL scripts in the GCS bucket. Not applicable to DokuWiki. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as root database user. Not applicable to DokuWiki. |

Custom SQL scripts run against the app's Cloud SQL database. DokuWiki has none.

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

The deployment's last operation shows the plan failure, and DokuWiki still serves
(`curl -s -o /dev/null -w "%{http_code}\n" "$URL/"` → 200). *Verified on Homepage_GKE (2026-11-18 representative run)* — the
guard is in the foundation's validation; not re-run on DokuWiki.

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** Serve the app over HTTPS through the Gateway API global load balancer — with a zero-config `nip.io` certificate or your own domain — and control its static IP.

**You will:** activate the Gateway with `enable_custom_domain = true` and no domain · watch the managed certificate become ACTIVE and browse `https://<a-b-c-d>.nip.io` · see the Gateway health check mirror your liveness probe · learn what renaming the static IP does.
**Time:** 40 min (certificate issuance is most of it) · **Cost:** a global external Application Load Balancer and a global static IP · **Prerequisites / external setup:** none for `nip.io`; a domain and the ability to create a DNS `A` record if you use your own.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes and pods for VPC firewall rule targeting. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `true` | **No** | Provisions a Kubernetes Ingress for custom domain routing. Required for custom SSL termination. |
| `application_domains` | `[]` | **No** | Custom domain names for the application Ingress. Only used when enable_custom_domain is true. (e.g., ['search.example.com']) |
| `reserve_static_ip` | `true` | Yes | Provisions a global static external IP for the load balancer. Recommended for stable DNS mapping. |
| `static_ip_name` | `""` | **No** | Name for the static IP address resource. Leave empty to auto-generate. |

#### Step 1 — Configure

```hcl
enable_custom_domain = true      # Gateway + managed certificate
application_domains  = []        # empty -> zero-config <a-b-c-d>.nip.io host
reserve_static_ip    = true
```

These are DokuWiki's defaults, so on a baseline deployment there is nothing to apply. To use your own domain, set `application_domains = ["wiki.example.com"]` and, after the apply, create an `A` record for it pointing at the Gateway IP. DokuWiki builds its links from the request it receives, so nothing in the wiki needs changing (DokuWiki behaviour, not tested here).

#### Step 2 — Apply

**Update** (warning: `enable_custom_domain` is not update-safe). Expect a global IP `$SERVICE-gateway-ip`, a Gateway `$PREFIX-gateway`, an HTTPRoute `$PREFIX-route`, a `HealthCheckPolicy`, a `GCPBackendPolicy`, and Certificate Manager objects `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. The regional `$SERVICE-lb-ip` is **released** (the Gateway now owns the stable address). ~10 minutes, then up to an hour for the certificate.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE

# The Gateway health check mirrors liveness_probe
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"   # 200
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL $DOMAIN'   # https://<a-b-c-d>.nip.io <a-b-c-d>.nip.io
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window.

#### Explore further

- **Confirm there is no second door.** `kubectl get svc "$SERVICE" -n "$NS"` now shows `ClusterIP` with `EXTERNAL-IP <none>`: while the Gateway is active, a `LoadBalancer` setting is created as `ClusterIP`, so nothing reaches the pods around IAP or Cloud Armor. The old L4 IP is released when you switch the Gateway on, and a new one is assigned if you switch it off again. `NodePort` is not converted and its node ports are not behind the Gateway — avoid it with IAP or Cloud Armor.
- With the Gateway active, add `uptime_check_config = { enabled = true, path = "/" }` (Lab 10): the check now probes `https://<a-b-c-d>.nip.io`.
- **Static IP rename (not update-safe):** `static_ip_name = "lab-gke-ip"` re-addresses the Gateway — new IP, new `nip.io` host, new certificate. Verify with `gcloud compute addresses list --filter="name=lab-gke-ip"`.
- Set `network_tags = ["lab-tag", "nfsserver"]` and confirm nothing changes (`kubectl get nodes -o wide` shows no new tags, NFS still mounted).

#### Watch out for

- Switching the Gateway on or off changes the public address: on, the regional LB IP is released; off, a new regional IP is reserved. Update DNS records and bookmarks accordingly.
- Use the **dashed** `nip.io` form (`1-2-3-4.nip.io`); the dotted form resolves too but has no certificate.
- A Google-managed certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.

#### Revert

```hcl
enable_custom_domain = true
application_domains  = []
static_ip_name       = ""
network_tags         = ["nfsserver"]
```

This is the module default, so the Gateway stays. Setting `enable_custom_domain = false` instead would delete the Gateway, certificate and global IP and expose DokuWiki on a regional L4 address over plain HTTP. Remove any DNS record you created.

---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (Lab 19's `enable_custom_domain = true`, or Lab 21's `enable_cloud_armor = true`); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy to require Google identity authentication before accessing DokuWiki. Recommended for internal deployments. |
| `iap_authorized_users` | `[]` | Yes | IAP User Allowlist. Grants access to users via IAP. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | IAP Group Allowlist. Grants access to groups via IAP. (e.g., ['group:devs@example.com']) |
| `iap_oauth_client_id` | `""` | Yes | OAuth 2.0 Client ID for IAP backend service. Required when enable_iap is true. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth 2.0 Client Secret for IAP. Required when enable_iap is true. |
| `iap_support_email` | `""` | Yes | Support email address displayed on the OAuth consent screen. Required when enable_iap is true. Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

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

Open `https://$HOST/` in a browser signed in as an authorised user: after the Google sign-in you reach the wiki's start page. A user not on the list sees an IAP access-denied page.

#### Explore further

- IAP sits in front of DokuWiki's own accounts; it does not sign people in to DokuWiki. It is the simplest way to keep the wiki private to your organisation.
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

`curl` to `https://$HOST/` returns 200 again. Delete the OAuth client in the Console if you no longer need it.

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor (which activates the Gateway with a `nip.io` certificate even without Lab 19) · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
**Time:** 35 min (rule propagation ~5–10 min) · **Cost:** a Cloud Armor policy (monthly + per-rule charges) and the global load balancer · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Attaches a Cloud Armor security policy to the GKE Ingress backend for WAF and DDoS protection. |
| `admin_ip_ranges` | `[]` | Yes | Admin CIDR ranges permitted for privileged access. (e.g., ['203.0.113.0/24']) |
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

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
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

The policy is detached and deleted. The Gateway stays, because `enable_custom_domain = true` is the module default.

---

### Lab 22 — VPC Service Controls & Audit Logging (Group 22)

> **Objective:** Turn on detailed Cloud Audit Logs for the project, and understand how the module builds — or honestly declines to build — a VPC Service Controls perimeter.

**You will:** enable data-access audit logs and read them back · request a VPC-SC perimeter in dry-run and read the module's own report of whether it was created.
**Time:** 15 min · **Cost:** increased Cloud Logging volume · **Prerequisites / external setup:** **[External setup required for VPC-SC]** the project must belong to an **organisation**, the deployer needs Access Context Manager admin at organisation scope, `admin_ip_ranges` must be non-empty, and a folder-nested project needs `organization_id`. In a RAD-managed project the VPC-SC fields are hidden. Audit logging needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Enforces VPC Service Controls perimeter enforcement for this deployment. |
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

curl -s "$URL/" >/dev/null     # generate some traffic, then wait a few minutes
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

2. **Do not scale out.** DokuWiki runs exactly one replica (Lab 4); scale **up** instead, by raising `container_resources`, which replaces the pod. Do not `kubectl scale` the StatefulSet either — a second replica gets its own empty disk. To free cluster capacity on a lab project, delete the deployment when you are done (Task 6).

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; a new image builds and the StatefulSet replaces its pod, so expect a short gap.

4. **Restart pods** to pick up rotated secrets or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # none by default; your Lab 11 jobs if you kept them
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
   kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- du -sh /storage    # DokuWiki has no database; its state is this disk
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # Apache access and error log
   kubectl logs -n "$NS" "$WL" -c cloud-sql-proxy --tail=20     # proxy connections
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="dokuwiki"` for the app only, or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → GKE Application - GKE Dashboard**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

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

  `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory (which reports `OOMKilled`). Check the probe path returns a literal 200 at the pod (Task 2, step 1).
- **Pages show errors writing to `data/`:** confirm `/storage` is the PVC (`df -h /storage`) and not full (`kubectl get pod … -o jsonpath='{.status.containerStatuses[*].name}'`), the `db-create`/`db-init` Jobs succeeded, and `$PREFIX-secrets` exists. With network segmentation on (Lab 6), check the NetworkPolicy's Cloud SQL rule. After a password rotation, restart the pods (Lab 16).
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
| Lab 4 / Lab 7 | A second replica's PVC (`data-$SERVICE-1`) if one was ever created | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Manual Job `lab-cron-manual` | Removed with the namespace; delete earlier with `kubectl delete job … -n "$NS"` |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; disabled/unused keys cost little. Destroy key versions in **Security → Key Management** if required |
| Lab 17 | Disk snapshots and any local `wiki.tgz` copy | `gcloud compute snapshots list --project="$PROJECT" --filter="name~dokuwiki-lab"`; delete the ones you made |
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

### DokuWiki-specific notes for Tasks 3–6

- **Backups.** The whole wiki — pages, media, users, configuration — is `/storage`. The scheduled
  backup archives it (Lab 17); copy or snapshot it yourself before any upgrade. There is no
  database to export.
- **Upgrades.** Set `application_version` to a dated DokuWiki release tag (Lab 3). DokuWiki has no
  migration step; the new release reads the same files. The StatefulSet replaces its pod, so expect
  a short gap.
- **Never scale out.** Keep `max_instance_count = 1`. If two pods ever ran, each had its own disk:
  delete the extra pod's PVC (`data-$SERVICE-1`) only after copying any pages created there.
- **A fresh, empty wiki after a change.** `stateful_pvc_enabled` or `stateful_pvc_mount_path` was
  changed, or the PVC was deleted. The old PVC is kept unless deleted; `kubectl get pvc` shows it.
  A fresh wiki has only the user `admin` with the generated password (Task 2).
- **Pod Pending after a node drain.** The disk is zonal; the pod can only run in its disk's zone.
  `kubectl describe pod` shows the reason (often capacity in that zone); it resolves when Autopilot
  adds a node there.
- **Tear-down.** Deleting the deployment deletes the namespace, and a PVC is deleted with its
  namespace — the wiki goes with it. Copy `/storage` first if you want to keep it, and afterwards
  check `gcloud compute disks list` for a leftover disk and your snapshots.


## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | The description of the module. |
| `module_documentation` | see `variables.tf` | **No** | The URL to the module documentation. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Specify the module services. |
| `credit_cost` | `40` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. Metadata only. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. Metadata only. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `container_build_config` | see `variables.tf` | Yes | Dockerfile/Context for custom builds. Not referenced — setting this variable has no effect on deployment in this application module. |
| `resource_creator_identity` | see `variables.tf` | Yes | Creator SA email used for IAM bindings. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts. Leave empty to use the runner's own credentials. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Strategy for choosing target cluster. Not referenced — setting this variable has no effect on deployment in this application module. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Binary Authorization enforcement mode. Not referenced — setting this variable has no effect on deployment in this application module. |
| `explicit_secret_values` | `{}` | Yes | Raw sensitive values to inject directly into Kubernetes Secrets. Not referenced — setting this variable has no effect on deployment in this application module. |
| `scripts_dir` | `""` | Yes | Path to the directory containing scripts. Defaults to the module's built-in scripts directory when blank. Not referenced — setting this variable has no effect on deployment in this application module. |
| `ingress_settings` | `"all"` | Yes | Ingress settings. Not referenced in GKE — setting this variable has no effect on deployment in this application module. |
| `vpc_egress_setting` | `"PRIVATE_RANGES_ONLY"` | Yes | VPC egress setting. Not referenced in GKE — setting this variable has no effect on deployment in this application module. |
| `display_name` | `"DokuWiki"` | Yes | Human-readable name for the DokuWiki deployment. Not referenced — setting this variable has no effect on deployment in this application module. |
| `description` | see `variables.tf` | Yes | Brief description of the DokuWiki deployment. |
| `network_name` | `""` | Yes | Name of the VPC network to use. Leave empty to auto-discover. Not referenced — setting this variable has no effect on deployment in this application module. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR for the inline GKE subnet when a VPC exists but no GKE cluster is present. Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_pods` | `""` | Yes | Maximum pods allowed in the namespace. Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_services` | `""` | Yes | Maximum Kubernetes Services allowed in the namespace. Not referenced — setting this variable has no effect on deployment in this application module. |
| `quota_max_pvcs` | `""` | Yes | Maximum PVCs allowed in the namespace. Not referenced — setting this variable has no effect on deployment in this application module. |
| `backup_file` | `"backup.sql"` | Yes | A path in the backup bucket — the module builds the `gs://` URI itself. For a restore: `backups/backup-<time>.tar.gz` (Lab 17). |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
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
| Lab 3 — Application Identity | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Size the DokuWiki pod, see why it must stay at one replica, and learn which runtime settings take effect only at creation |
| Lab 5 — Environment Variables & Secrets | Inject plain configuration and Secret Manager secrets into the pod, and watch credential-looking values get moved into a Kubernetes Secret automatically |
| Lab 6 — GKE Backend & Cluster | Lock the namespace down with a NetworkPolicy, prove DokuWiki still serves through the Gateway, and tune shutdown and rollout timing |
| Lab 7 — StatefulSet / PVC | Read the StatefulSet and `/storage` disk the baseline already has, and **prove** the wiki survives a pod replacement |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work |
| Lab 9 — Reliability | See why a single-replica DokuWiki gets no PodDisruptionBudget, and add zone-spread constraints |
| Lab 10 — Observability | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Mount the shared NFS share, prove files survive a restart, and see why the wiki stays on its disk |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it, and encrypt it with CMEK |
| Lab 15 — Redis Cache | Read exactly which Redis variables the module would inject, and why DokuWiki leaves Redis off |
| Lab 16 — Database Backend | Understand DokuWiki's "no database" configuration and the plan-time guards that keep it consistent |
| Lab 17 — Backup & Maintenance | See the scheduled backup of the `/storage` disk, set how long archives are kept, and keep copies of your own |
| Lab 18 — Custom SQL Scripts | See why custom SQL scripts are refused on DokuWiki, which has no SQL database |
| Lab 19 — Access & Networking | Read back the Gateway API load balancer DokuWiki is published through by default, its `nip.io` certificate and health check, and add your own domain |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of the app with IAP |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
