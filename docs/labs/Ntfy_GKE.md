---
title: "Ntfy on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Ntfy on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Ntfy on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Ntfy_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 30–45 minutes, most of it waiting for the image
build, the first deploy and the Gateway certificate; each feature lab 5–40 minutes; every lab
after the baseline is optional and independent.

[ntfy](https://ntfy.sh) is an open-source publish/subscribe notification server: a script or
service sends a message with a plain HTTP `PUT`/`POST` to a *topic*, and phones, browsers and
other scripts subscribed to that topic receive it. This module deploys it on **GKE Autopilot**
from the shared Services_GCP platform: a thin wrapper image built with Cloud Build
(`FROM binwiederhier/ntfy:<version>`, `latest` pinned to `v2.39.0`) whose start script runs
`ntfy serve` on port **80**. ntfy needs **no database** (`database_type = "NONE"`): it keeps its
message cache in a local SQLite file, `/var/cache/ntfy/cache.db`, which is on a
disk of its own by default (Lab 7) or on the shared disk (Lab 13). The module
creates no secrets and no application buckets, and ntfy starts **open**: anyone who can reach
the URL can publish and subscribe until you configure ntfy's own access control.

This lab is about operating the **GKE module and the Google Cloud platform**, not about ntfy's
client apps. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it with a
  publish-and-poll round trip. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. On ntfy's form some groups mix settings other
  modules split (Group 6 holds environment variables and the Kubernetes backend; Group 7 the
  StatefulSet and the backup schedule; Group 9 the PDB and custom SQL); each lab says so. Groups
  16 and 17 have nothing to act on because there is no database; their labs explain why and show
  the guards. This module has no Group 18 or Group 20 on its form: custom SQL is in Lab 9 and
  IAP is Lab 5.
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
| Task 1 | 1 | Deploy ntfy with defaults, publish a message and read it back, and find every resource it created | 30–45 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see (dashboard, descriptions) without touching resource names, and understand which identity fields are immutable | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size the ntfy pod, see why it should stay at one replica, and learn which runtime settings take effect only at creation | 30 min | Yes (more pods, briefly) | None |
| [Lab 5](#lab-5--identity-aware-proxy-group-5) | 5 | Require Google sign-in in front of the app with IAP | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Inject ntfy configuration and Secret Manager secrets, shape the Kubernetes Service, and isolate the namespace with a NetworkPolicy while ntfy still serves | 35 min | No | None (you create one secret) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Move ntfy's message cache onto a per-pod persistent disk with a StatefulSet and **prove** persistence with a publish–restart–poll; move the backup schedule | 35 min | Yes (a 10 GiB disk) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why a single-replica ntfy gets no PodDisruptionBudget, what a PDB does with two pods, and why custom SQL is refused | 20 min | Yes (a second pod, briefly) | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Put ntfy's message cache on the shared NFS share and prove a message survives a pod replacement | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | Read exactly which Redis variables the module would inject, and why ntfy does not use them | 15 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Understand ntfy's "no database" configuration and the plan-time guards that keep it consistent | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See why the database backup has nothing to back up here, and how to protect ntfy's message cache instead | 15 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Read back the Gateway API load balancer ntfy is published through by default, its `nip.io` certificate and health check, and add your own domain | 40 min | Yes (global LB + IP) | Own domain optional (DNS record) |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy ntfy from the RAD platform, publish a message and read it back, and locate every
  resource it provisions in the cluster and the project.
- Choose where ntfy's message cache lives — ephemeral, NFS or a per-pod disk — and prove the
  choice with a publish–restart–poll.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket, secret or policy back.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, NFS server, Artifact Registry, and
  shared service accounts this module depends on). You do not need to deploy this yourself
  first — the platform automatically detects whether it already exists in the target project and
  provisions it before this module if not (see Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** and **kubectl** installed, plus the `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`); `gcloud auth login` and
  `gcloud auth application-default login` completed.
- **Project Owner** (or equivalent) IAM on the project, so you can read the cluster, Secret
  Manager and Monitoring. `kubectl` needs at least **Kubernetes Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` on your workstation.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="ntfy"               # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --location="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # Deployment / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, PDB, NetworkPolicy, secrets)
export WL="deploy/$SERVICE"                # ntfy runs as a Deployment by default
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

> **One setting to change for this lab: `stateful_pvc_enabled = false`.** The module keeps messages on a disk by default.
> The lab starts without it, so that Lab 7 can show the difference. On a site you use, leave it on.

The baseline is the module's defaults. Group 1 (`project_id`, `tenant_id`, `region`) is the only
group you must set, so it is covered here rather than in its own lab.

What the defaults give you: one ntfy pod (`1000m` CPU / `512Mi` limits) and exactly one replica
(`min_instance_count = max_instance_count = 1`); a **Deployment** (`workload_type =
"Deployment"`) with the RollingUpdate strategy, because nothing is mounted; the message cache
`/var/cache/ntfy/cache.db` on the pod's **ephemeral** disk (`enable_nfs = false`, no PVC); no
database, no Cloud SQL proxy and no Redis; a Gateway with a reserved global IP, a
Google-managed certificate and a `<ip-with-dashes>.nip.io` HTTPS hostname
(`enable_custom_domain = true`); no secrets; and one bucket, `gcs-<service>-backups`, that the
foundation always creates. `storage_buckets` is empty, so there are no application buckets.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Ntfy (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   wrapper image with Cloud Build, creates the namespace and the backups bucket, then the
   Deployment and the Gateway. ntfy creates its cache file on first start; there is no setup
   job. A first deploy takes roughly **15–30 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources are
   > registered. The platform's create pipeline runs a second, Kubernetes-aware apply
   > automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get deploy,pods,pvc,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
   ```

   Expect a Deployment `$SERVICE` with one pod (`1/1` — no proxy sidecar), no PVC, no jobs or
   CronJobs, and a Gateway `${PREFIX}-gateway`.

4. Find the public address. The deployment's **Outputs** show `service_url`; you can also derive
   it from the Gateway's address:

   ```bash
   GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}')
   export HOST="$(echo "$GW_IP" | tr . -).nip.io"     # the dashed form is the one the certificate covers
   export URL="https://${HOST}"
   echo "$URL"
   ```

   The Gateway is the only public entry point: with it on, the ntfy Service is created as
   `ClusterIP` even though `service_type` defaults to `LoadBalancer`, so nothing can bypass IAP
   (Lab 5) or Cloud Armor (Lab 21).

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). |
| `project_id` | *(required)* | **No** | The GCP project ID where resources deploy. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** `/v1/health` is the path of the startup, liveness and readiness probes and of the
   Gateway health check, which needs a literal `200`:

   ```bash
   curl -s "${URL}/v1/health"; echo                  # {"healthy":true}
   ```

   > A brand-new Google-managed certificate and Gateway can take **5–15 minutes** after the deploy
   > finishes before HTTPS answers, and the certificate up to an hour. Meanwhile reach the pod
   > through a port-forward: `kubectl port-forward -n "$NS" svc/"$SERVICE" 8080:80`, then
   > `curl -s http://localhost:8080/v1/health`.

2. **Publish and read back.** There is no sign-in: the baseline ntfy is open. Publish a message
   to a topic of your choice, then poll the topic for cached messages:

   ```bash
   export TOPIC="lab-$(date +%s)"                   # topics are public names — pick an unguessable one
   curl -s -d "hello from the lab" "${URL}/${TOPIC}"; echo        # the message as JSON, with an id
   curl -s "${URL}/${TOPIC}/json?poll=1"                          # the same message, from the cache
   ```

   Open `$URL` in a browser for ntfy's web app and subscribe to the topic to watch messages
   arrive live (`curl -s "${URL}/${TOPIC}/json"` streams them on the command line; Ctrl-C to
   stop).

   *`/v1/health` 200 and a publish followed by a cached poll were recorded on this module in the
   2026-09-10 baseline. That record gives no response
   bodies, so the comments above describe ntfy's documented responses, not captured output.*

3. **Where the cache is.** On the baseline it is on the container's own disk:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $NTFY_CACHE_FILE; df -h /var/cache/ntfy'
   # /var/cache/ntfy/cache.db   overlay ... /     (ephemeral)
   ```

   So every message cached so far disappears when the pod is replaced. Labs 7 and 13 make it
   durable.

4. **Open access.** Anyone who learns the URL and a topic name can read and write it. Before you
   use this deployment for anything real, configure ntfy's own users and access control (an
   auth file plus `NTFY_AUTH_DEFAULT_ACCESS`, see ntfy's documentation) on durable storage, or
   put IAP (Lab 5) in front — which also blocks phone apps that cannot sign in to Google. *Not
   tested here.*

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `Ntfy - GKE Dashboard (…)`. Google sends a verification email to new notification addresses.

*Verified on `App_GKE`, Group 2; not re-run on ntfy.*

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$URL/v1/health" >/dev/null; done`) to see request and CPU panels move.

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
| `application_name` | `"ntfy"` | **No** | Internal identifier for the application. (e.g., 'ntfy', 'ntfy-analytics') |
| `application_display_name` | `"Ntfy"` | Yes | Human-readable name for the application. (e.g., 'Ntfy', 'Ntfy Analytics') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. (e.g., 'Ntfy on GKE') |
| `application_version` | `"latest"` | Yes | Version tag applied to the container image. Use a 'v'-prefixed tag (e.g., 'latest', 'v2.39.0'). |

#### Step 1 — Configure

```hcl
application_display_name = "Lab ntfy"                          # shows up in the dashboard title
application_description  = "ntfy lab deployment"               # documentation only
```

#### Step 2 — Apply

**Update**. Only the dashboard is updated in place; no workload change. ~3 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab ntfy"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Verified on `App_GKE`, Group 3; not re-run on ntfy.*

#### Explore further

- **Version bump:** set `application_version = "v2.39.0"` (ntfy tags start with `v`; `latest` is pinned to this release, so the image is the same but the tag changes). *Code only on ntfy*. Watch **Cloud Build → History** for a new build, then confirm the new tag: `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. The pods use `imagePullPolicy: Always` for custom images, so a rebuilt image under a reused tag is still pulled.

#### Watch out for

- A version bump rebuilds the image — it tests Cloud Build as much as the module. If the build fails the workload keeps the previous image.
- The baseline uses RollingUpdate (nothing is mounted), so a rollout briefly runs two ntfy pods; with the cache on the ephemeral disk, messages cached on the old pod are lost with it. With NFS (Lab 13) the strategy becomes **Recreate**.

#### Revert

```hcl
application_display_name = "Ntfy"
application_description  = "Ntfy push notification server on GKE Autopilot"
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
| `container_image_source` | `"custom"` | **No** | Determines how the container image is sourced. Use 'custom' (default) to build a wrapper image via Cloud Build, or 'prebuilt' to deploy the official Ntfy image directly. |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas. Sets the HPA minReplicas field. (e.g., 1, 2) |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas allowed. Sets the HPA maxReplicas field. (e.g., 10, 20) |
| `container_image` | `""` | Yes | Image URI deployed to GKE. (e.g., 'us-docker.pkg.dev/cloudrun/container/hello') |
| `container_port` | `80` | Yes | TCP port that the application listens on inside the container. Ntfy defaults to 80. |
| `container_resources` | see `variables.tf` | Yes | CPU/Mem limits for the Ntfy container. Example: &#123; cpu_limit = "1000m", memory_limit = "512Mi", cpu_request = null, mem_request = null }. |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds the load balancer waits for a backend pod response. Valid range: 0–3600. (e.g., 300) |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Use 'http1' for HTTP/1.1 or 'h2c' for HTTP/2. |
| `container_build_config` | see `variables.tf` | Yes | Build Config. Dockerfile/Context for custom builds. Example: &#123; enabled = true, dockerfile_path = "Dockerfile", dockerfile_content = null, context_path = ".", build_args = &#123;}, artifact_repo_name = null }. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image from its source registry into Artifact Registry before deployment. Recommended to avoid registry rate limits. |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod for secure Unix socket connections to Cloud SQL. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Filesystem path inside the container where the Cloud SQL Auth Proxy Unix socket is mounted. (e.g., '/cloudsql') |
| `service_annotations` | `{}` | Yes | Custom annotations applied to the Kubernetes Service resource. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes Service resource. |
| `workload_type` | `"Deployment"` | **No** | Kubernetes workload controller type. Use 'Deployment' for stateless workloads (default for Ntfy). |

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

**Update**. The HPA is updated in place and scales the Deployment to 2 pods within a minute or two. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 2  MAXPODS 5  REPLICAS 2
kubectl get pods -n "$NS" -l app="$APP"                               # two pods, 2/2 Running

# The size of the running pods
kubectl get pods -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory"
```

Expected: the HPA shows `2/5` and two pods run. Now see why ntfy should not: publish a few messages and poll — each pod has its **own** SQLite cache and its own subscribers, so a poll answered by the other pod misses messages, and a live subscriber connected to one pod never sees a message published through the other:

```bash
for i in 1 2 3 4 5 6; do curl -s -o /dev/null -d "m$i" "$URL/$TOPIC"; done
for i in 1 2 3; do curl -s "$URL/$TOPIC/json?poll=1" | grep -c '"m[0-9]"'; done   # the counts differ between polls
```

*Code only — ntfy has no cross-pod message bus; not measured on this module.* The resource columns show the sizes you set (Autopilot can round a size up to one it allows): the pods are replaced with the new size. *Read from the code (`App_GKE/container_sizes.tf`); the linked record is older.*

*Verified on `App_GKE`, Group 4; not re-run on ntfy.* *The GKE test record lists Group 4 as passing on Ntfy_GKE.*

#### Explore further

- **Prove the plan guard:** set `enable_vertical_pod_autoscaling = true` while `min_instance_count = 2`. The update fails at plan with *"enable_vertical_pod_autoscaling = true removes the HorizontalPodAutoscaler … min_instance_count = 2 would be SILENTLY IGNORED"*. Then try `min_instance_count = 1` with VPA on: it applies, `kubectl get vpa -n "$NS"` shows `$SERVICE-vpa`, and `kubectl get hpa -n "$NS"` shows **No resources found**.
- **Prebuilt image:** `container_image_source = "prebuilt"` with an empty `container_image` fails the plan — try it to see the message. A real prebuilt image must listen on `container_port` and answer the probe path, or the rollout never becomes Ready.

#### Watch out for

- `service_annotations` and `service_labels` are **create-time only** on a running deployment: green apply, no diff, no change.
- On Autopilot you pay for **requests**. Leaving requests unset makes them equal to the limits.
- **Keep ntfy at one replica** (`min_instance_count = max_instance_count = 1`). ntfy has no shared message bus, so more pods split topics and subscribers between them; `session_affinity = "ClientIP"` (Lab 6) only pins a client, it does not join the pods' caches.

- `container_resources` sets the limits through the ntfy configuration; a change replaces the pods, as above.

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

**`workload_type`** (Group 4 on ntfy's form) defaults to `"Deployment"`. It is set explicitly, so
turning on the per-pod disk in Lab 7 also needs `workload_type = "StatefulSet"` — with
`stateful_pvc_enabled = true` alone the plan fails, naming both settings. Lab 7 sets both.

---

### Lab 5 — Identity-Aware Proxy (Group 5)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (it is, in the baseline); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy (IAP) to require Google identity authentication before users can access Ntfy. |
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

Open `https://$HOST/` in a browser signed in as an authorised user: after sign-in you see ntfy's web app. A user not on the list sees an IAP access-denied page. *The plan-time guards were verified on `App_GKE` (Group 20) and the 302 to Google sign-in on `Odoo_GKE` (Group 20); not re-run on ntfy.*

#### Explore further

- **IAP blocks the clients ntfy exists for.** `curl -d … "$URL/$TOPIC"` from a script and the ntfy phone apps cannot complete a Google sign-in, so with IAP on they get the 302 instead of delivering or receiving messages. IAP suits a private web-app-only ntfy; for scripts and phones use ntfy's own access control (Task 2) instead. *Code only.*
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

`curl -s "$URL/v1/health"` returns `{"healthy":true}` again. Delete the OAuth client in the Console if you no longer need it.

---


---

### Lab 6 — GKE Backend & Cluster (Group 6)

> **Objective:** inject configuration and Secret Manager secrets into ntfy, shape the Kubernetes Service, and isolate the namespace with a NetworkPolicy while ntfy still serves.

**You will:** add plain and secret environment variables and see how each is delivered · watch a credential-looking plain value get moved into a Kubernetes Secret · enable network segmentation and prove ntfy still answers · tune the grace period and rollout timeout.
**Time:** 35 min · **Cost:** none · **Prerequisites / external setup:** none (you create one secret). Multi-Cluster Services needs a registered fleet and service mesh needs Cloud Service Mesh — both optional and not used here.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Plain-text environment variables injected into the pod at runtime. Use for non-sensitive Ntfy configuration (e.g., &#123; DISABLE_TELEMETRY = "1" }). |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. Map of environment variable name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets managed by Secret Manager. Specified as a duration in seconds with an 's' suffix. Set to null to disable rotation notifications. (e.g., '2592000s' for 30 days) |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created before proceeding. Valid range: 0–300. (e.g., 30) |
| `gke_cluster_name` | `""` | **No** | Name of the target GKE Autopilot cluster. Leave empty to auto-discover a Services_GCP-managed cluster. |
| `namespace_name` | `""` | **No** | Kubernetes namespace in which the Ntfy workload is deployed. Leave empty to auto-generate from application_name and tenant_id. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. (e.g., 'ClusterIP', 'NodePort', 'LoadBalancer') |
| `session_affinity` | `"None"` | Yes | Kubernetes Service session affinity. Use 'None' for stateless or 'ClientIP' to pin requests to the same pod. |
| `enable_multi_cluster_service` | `false` | Yes | Registers the service with GKE Multi Cluster Services for cross-cluster routing. Not shown in the form: this setting has no effect; the app runs in one cluster. |
| `configure_service_mesh` | `false` | **No** | Injects Anthos Service Mesh (Istio) sidecar proxies into the pod. |
| `termination_grace_period_seconds` | `30` | Yes | Seconds Kubernetes waits for the pod to terminate before force-killing. (e.g., 30) |
| `deployment_timeout` | `1800` | Yes | Maximum seconds to wait for the GKE deployment to reach a healthy state before reporting failure. (e.g., 600) |
| `network_tags` | `[]` | Yes | GCE network tags applied to GKE nodes in the cluster. Used for firewall rules. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_network_segmentation` | `false` | **No** | Applies Kubernetes NetworkPolicy rules to restrict pod-to-pod traffic within the namespace. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

On ntfy's form this group mixes two things other modules split: the environment and secret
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
  NTFY_CACHE_DURATION = "24h"                 # an ntfy setting: keep messages a day (default 12h)
  LAB_SELF_URL        = "$(GKE_SERVICE_URL)"  # sentinel replaced with the service URL
  LAB_API_TOKEN       = "not-really-secret"   # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"             # env name -> Secret Manager secret name
}                                            # single underscores: the sync rejects "__"
secret_propagation_delay         = 45
enable_network_segmentation      = true       # default-deny with explicit allow rules
termination_grace_period_seconds = 60         # let open subscriber streams close
deployment_timeout               = 2400
```

Do **not** override `NTFY_LISTEN_HTTP` or `NTFY_CACHE_FILE`: the port must match `container_port`
(80) and the probes, and the cache path must match the volume you mount in Lab 7 or 13. Your
values are merged over the module's, so they would win.

#### Step 2 — Apply

**Update** (warning: `enable_network_segmentation` is not update-safe). The secret is added to the
SecretSync, one NetworkPolicy is created, and the pod template changes, so the pod is replaced
(and, with the cache on the ephemeral disk, its cached messages with it). 5–10 minutes.

#### Step 3 — Verify

```bash
# How each variable is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^(LAB_|NTFY_)"
# NTFY_CACHE_DURATION  24h
# LAB_SELF_URL         https://<a-b-c-d>.nip.io
# LAB_API_KEY          <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN        <PREFIX>-explicit-secrets   (moved out of plain text)
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv LAB_API_KEY'   # lab-secret-value

# The NetworkPolicy, and ntfy still serving through it
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40
curl -s "$URL/v1/health"; echo                               # {"healthy":true}
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'   # 60
```

A pod that is `1/1 Running` is itself evidence: an unresolvable `secretKeyRef` keeps a pod from
starting. ntfy ignores the `LAB_*` variables; they only demonstrate delivery.
*Secret delivery verified on `App_GKE` (Group 5); the
NetworkPolicy on `Odoo_GKE` (Group 6); not re-run
on ntfy. The GKE test record lists Group 6 as passing on
Ntfy_GKE, with no further detail.*

#### Explore further

- Start a throwaway pod in another namespace and try to reach ntfy directly — it should time
  out: `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local/v1/health`.
- Add a new version to the secret (`printf 'v2' | gcloud secrets versions add lab-gke-api-key --data-file=- --project="$PROJECT"`):
  the Kubernetes Secret follows in about two minutes, but the running process keeps the old
  value until `kubectl rollout restart "$WL" -n "$NS"`.

#### Watch out for

- ntfy's web push and upstream forwarding make **outbound** HTTPS calls; the NetworkPolicy allows
  HTTPS egress, so they keep working. Check the egress rules before relying on any other
  outbound port.
- `secret_rotation_period` only schedules Secret Manager rotation **notifications**; it rotates
  nothing.
- `deployment_strategy`'s description says it is never referenced, but `main.tf` passes it to
  the foundation: `"RollingUpdate"` or `"Recreate"` does take effect on the Deployment. Leave it
  `null` so the module picks Recreate when NFS is mounted.
- `network_tags` is computed by the foundation but no resource reads it, so it changes nothing.
- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app. Pin them only to the values you see today (`$CLUSTER`, `$NS`).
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

> **Objective:** move ntfy's message cache onto a per-pod persistent disk by switching the workload to a StatefulSet, prove a message survives a pod replacement, and move the backup schedule that sits in this group on ntfy's form.

**You will:** convert the Deployment to a StatefulSet with a 10 GiB HDD PVC at `/var/cache/ntfy` · publish, delete the pod, and poll the message back · find the `files-export` CronJob that the disk brings.
**Time:** 35 min · **Cost:** one 10 GiB standard persistent disk (kept until you delete it) · **Prerequisites / external setup:** Task 2's `TOPIC`.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron expression for automated database backup job. Leave empty to disable. (e.g., '0 2 * * *' for daily at 02:00 UTC) |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7, 30) |
| `stateful_pvc_enabled` | `true` | **No** | Enables PersistentVolumeClaim templates in the StatefulSet spec (block PVC, not gcsfuse). Ntfy runs stateless with an ephemeral SQLite cache by default; set true (with stateful_pvc_mount_path = /var/cache/ntfy) only for durable message history across restarts. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet. Only used when stateful_pvc_enabled is true. (e.g., '20Gi') |
| `stateful_pvc_mount_path` | `"/var/cache/ntfy"` | **No** | Filesystem path inside each pod container where the per-pod PVC is mounted. For Ntfy this is the SQLite cache dir (matches NTFY_CACHE_FILE). (e.g., '/var/cache/ntfy') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass used to provision the StatefulSet PVCs. (e.g., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Creates a headless Kubernetes Service alongside the StatefulSet. |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created, updated, and deleted in the StatefulSet. (e.g., 'OrderedReady' or 'Parallel') |
| `stateful_update_strategy` | `null` | Yes | Update Strategy for StatefulSet. 'RollingUpdate' vs 'OnDelete'. |
| `stateful_fs_group` | `0` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. Set to 0 to leave fsGroup unset. |

**What applies here.** `stateful_pvc_mount_path` already defaults to `/var/cache/ntfy`, the
directory of `NTFY_CACHE_FILE`, so the disk lands exactly where ntfy writes. The
module then uses a StatefulSet by itself. `backup_schedule` sits
in this group on ntfy's form. ntfy has no database, so there is no database export CronJob; with
the disk of this lab the foundation creates the CronJob `$SERVICE-files-export` on that schedule
instead. Its pod takes a snapshot of the disk, makes a temporary disk from it, and the job
`$SERVICE-files-archive` writes `backups/backup-<time>.tar.gz` (the files, and a checked copy of
`cache.db`) to `gcs-$SERVICE-backups`; all three are removed afterwards. After a new archive is
complete the job removes its own archives older than `backup_retention_days` and keeps the newest
three. *Read from the foundation's code (`App_GKE/files_backup.tf`); not run on ntfy.*
Do **not** combine this lab with NFS (Lab 13): both mount `/var/cache/ntfy`, and two volumes on
one path are rejected by Kubernetes.

#### Step 1 — Configure

```hcl
stateful_pvc_enabled           = true
stateful_pvc_size              = "10Gi"
stateful_pvc_mount_path        = "/var/cache/ntfy" # the default: NTFY_CACHE_FILE's directory
stateful_pvc_storage_class     = "rad-hdd-rwo"        # HDD: keeps the tight SSD_TOTAL_GB quota free
stateful_headless_service      = true
stateful_pod_management_policy = "OrderedReady"
stateful_update_strategy       = "RollingUpdate"
stateful_fs_group              = 0                 # ntfy runs as root in this image (USER root)
backup_retention_days          = 21                # how long the backup job keeps its archives
```

#### Step 2 — Apply

**Update** (warning: `workload_type`, `stateful_pvc_enabled` and `stateful_headless_service` are
not update-safe). The Deployment is **replaced** by a StatefulSet with a PVC and a headless
Service; messages cached on the old pod are lost in the switch. ~8 minutes.

#### Step 3 — Verify

```bash
export WL="sts/$SERVICE"
kubectl get sts,pvc -n "$NS"                        # sts/$SERVICE 1/1; data-$SERVICE-0 Bound 10Gi rad-hdd-rwo
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /var/cache/ntfy   # a block device, not overlay
kubectl get cronjobs -n "$NS"                       # $SERVICE-files-export (with the disk of this lab)
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)

# Persistence: publish, replace the pod, poll the message back
curl -s -o /dev/null -d "before-restart" "$URL/$TOPIC"
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
curl -s "$URL/$TOPIC/json?poll=1" | grep before-restart          # still there
```

*The GKE test record lists Group 7 as passing on
Ntfy_GKE, with no further detail. The StatefulSet conversion and write–restart–read are verified
on `App_GKE` (Group 7); the publish–restart–poll on
a durable cache was measured on this module with NFS (Lab 13) and with the disk of this lab.*

#### Explore further

- Messages expire from the cache after ntfy's cache duration (12 hours by default) whatever the
  storage; set `NTFY_CACHE_DURATION` (Lab 6) to keep them longer.

#### Watch out for

- The default `stateful_pvc_storage_class` is `standard-rwo` (SSD), which draws the regional
  `SSD_TOTAL_GB` quota; the lab overrides it to `rad-hdd-rwo`.
- Changing `stateful_pvc_storage_class` or `stateful_pvc_size` later affects only **new** PVCs;
  the existing disk keeps its class and size with no plan diff.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a
  provider bug). The change has usually landed: run **Update** again unchanged.
- `stateful_fs_group` is create-time only on a StatefulSet.

#### Revert

```hcl
workload_type                  = "Deployment"
stateful_pvc_enabled           = false
stateful_pvc_storage_class     = "standard-rwo"
stateful_headless_service      = null
stateful_pod_management_policy = null
stateful_update_strategy       = null
backup_retention_days          = 7
```

The StatefulSet is replaced by a Deployment (`export WL="deploy/$SERVICE"`). **PVCs are not
deleted with the StatefulSet** — remove the disk to stop paying:
`kubectl delete pvc "data-$SERVICE-0" -n "$NS"`.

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
```

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; pods are unaffected. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.cpu, limits.memory
```

Expected: `Used` shows the single ntfy pod well under `Hard`. ntfy's form has no pod, Service or PVC count limits.

*Verified on `App_GKE`, Group 8; not re-run on ntfy.* *The GKE test record lists Group 8 as passing on Ntfy_GKE (an `app-quota` with `requests.cpu` 1 of 8 used).*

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

> **Objective:** see why a single-replica ntfy gets no PodDisruptionBudget, what a PDB and topology spread do once there are two pods, and why the custom SQL settings in this group are refused.

**You will:** read back the absent PDB · run two replicas briefly and see the PDB and spread constraints appear · submit custom SQL scripts and read the plan-time refusal.
**Time:** 20 min · **Cost:** a second pod, briefly · **Prerequisites / external setup:** none.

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

On ntfy's form this group also holds the four custom-SQL settings (Part B).

#### Step 1 — Configure

At the default single replica the module **skips** the PDB, because `pdb_min_available = "1"`
on one pod would allow zero disruptions and block node upgrades. To see one, run two replicas
briefly (Lab 4 explains why ntfy should not stay that way):

```hcl
min_instance_count           = 2      # Group 4
max_instance_count           = 2
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
enable_topology_spread       = true
topology_spread_strict       = false
```

#### Step 2 — Apply

**Update**. The PDB is created, the pod template gains the spread constraints (a rollout), and
the HPA scales to 2. ~5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
```

*Verified on `App_GKE`, Group 9; not re-run on ntfy.*

#### Part B — Custom SQL scripts

Custom SQL scripts run against the app's Cloud SQL database; ntfy has none. Submit:

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "<any-bucket>"
custom_sql_scripts_path   = "sql"
```

The plan fails: *"enable_custom_sql_scripts = true requires database_type to be set to a valid
database engine (not "NONE")."* Nothing is changed; `custom_sql_scripts_use_root` is read only by
that job. *The "no database" guards were verified on Homepage_GKE (2026-11-18 representative run);
not re-run on ntfy.*

#### Watch out for

- A PDB whose minimum equals the replica count blocks every drain and GKE upgrade. Keep a margin.
- `pdb_min_available = "50%"` on one replica rounds up to one pod and allows no evictions.

#### Revert

```hcl
min_instance_count        = 1
max_instance_count        = 1
enable_topology_spread    = false
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** Tune the probes that decide when a pod is started, alive and ready, and add synthetic and metric-based monitoring.

**You will:** set probe timings and see them on the live pod · create an uptime check against the default `nip.io` host · add a custom alert policy.
**Time:** 25 min · **Cost:** small (uptime check executions) · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Liveness Probe config. Ntfy exposes /v1/health for health checks. Example: &#123; enabled = true, type = "HTTP", path = "/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup Probe config. Example: &#123; enabled = true, type = "HTTP", path = "/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime Check config. Example: &#123; enabled = true, path = "/v1/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |

**Which variables are live.** On ntfy the wrapper maps `startup_probe_config` to the startup
probe and `health_check_config` to the liveness probe (`ntfy.tf`); the foundation derives the
readiness probe and the Gateway health check from the liveness probe. So both fields on this
form take effect — unlike modules where they are inert.

#### Step 1 — Configure

```hcl
startup_probe_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/v1/health"
  initial_delay_seconds = 5
  timeout_seconds       = 4
  period_seconds        = 8
  failure_threshold     = 12      # up to ~100 s for a slow start
}
health_check_config = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/v1/health"   # must return a literal 200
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

*Verified on `App_GKE`, Group 10; not re-run on ntfy.*

#### Explore further

- Change `uptime_check_config.path` to `/v1/health` (the module default) and compare: it proves the server answers, while `/` proves the web app is served.
- Break the liveness probe on purpose (`path = "/nope"`): the app returns 404, kubelet restarts the container every `failure_threshold × period_seconds`, and `kubectl get pods` shows restarts climbing. Revert promptly.

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host: a LoadBalancer Service with `reserve_static_ip = true` (probed as `<ip>.nip.io` over HTTP), a custom domain, or the Gateway with `enable_custom_domain = true`. On an ephemeral IP or a ClusterIP service the check is silently skipped.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error and the default is used. Check spelling.
- A probe path that returns 3xx or 204 keeps kubelet happy but fails the Gateway health check (which needs a literal 200) once you reach Lab 19.

#### Revert

```hcl
startup_probe_config = { enabled = true, path = "/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 10, failure_threshold = 30 }
health_check_config  = { enabled = true, path = "/v1/health", initial_delay_seconds = 30, timeout_seconds = 10, period_seconds = 30, failure_threshold = 3 }
uptime_check_config  = { enabled = false, path = "/v1/health" }
alert_policies       = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** add an ordered chain of init Jobs (ntfy has none by default) · add a CronJob and run it on demand · add an `nginx` sibling and call it from inside the app container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Init Jobs. Kubernetes Jobs to run before app starts. Ntfy initialises its schema automatically at startup; this list is used for the db-init job that pre-creates the database and user. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | Scheduled cluster tasks. (e.g., '0 2 * * *') |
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
  },
  {
    name            = "lab-dependent"
    image           = "curlimages/curl:8.11.1"
    command         = ["sh", "-c"]
    args            = ["echo dependent start"]
    depends_on_jobs = ["lab-base"]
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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'wget -qO- "$NGINX_URL" | head -c 60'
# <!DOCTYPE html>...
```

*Verified on `App_GKE`, Group 11; not re-run on ntfy.* ntfy's own use for a CronJob would be a script that publishes to a topic on a schedule (`curl -d … http://$SERVICE/<topic>` from inside the namespace).

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- ntfy has no default init jobs. The ntfy configuration passes each job's fields through a fixed list, which leaves out `needs_db` and `needs_secrets`: setting them has no effect here.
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

`binauthz_evaluation_mode` is declared on this module but **not passed to the foundation**, so the foundation's default `ALWAYS_ALLOW` always applies here.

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

*Verified on `App_GKE`, Group 12; not re-run on ntfy.*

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

> **Objective:** put ntfy's message cache on the shared NFS share and prove a message published before a pod replacement survives it.

**You will:** turn NFS on at the module's default path `/var/cache/ntfy` · check the cache file is on the share · publish, restart, poll.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** Task 2's `TOPIC`; Lab 7 reverted (both labs mount `/var/cache/ntfy`).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod. |
| `nfs_mount_path` | `"/var/cache/ntfy"` | **No** | Filesystem path inside the container where the NFS volume is mounted. Defaults to '/var/cache/ntfy', the directory holding NTFY_CACHE_FILE (cache.db) -- NOT a generic '/mnt/nfs'. ntfy keeps its message history in that SQLite file, so mounting the share anywhere else leaves the cache on the container's ephemeral overlay and enable_nfs has no effect at all: verified by following the module's own durability advice with the old default, which mounted an EMPTY share at /mnt/nfs while cache.db stayed on the overlay. NFS (unlike gcsfuse) provides the POSIX locking SQLite needs, and both variants pin min=max=1, so there is a single writer. Only used when enable_nfs is true. (e.g., '/var/cache/ntfy') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. The deployment ID is appended to ensure uniqueness. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

`nfs_mount_path` defaults to `/var/cache/ntfy`, the directory of `NTFY_CACHE_FILE`, so turning
NFS on is the whole change. The share is the app-scoped directory `/share/<SERVICE>` on the
Services_GCP NFS server. NFS gives SQLite the POSIX locking it needs (GCS Fuse would not), and
ntfy runs a single writer (one replica, and the Recreate strategy that NFS selects).

#### Step 1 — Configure

```hcl
enable_nfs     = true
nfs_mount_path = "/var/cache/ntfy"   # the default — NTFY_CACHE_FILE's directory
```

#### Step 2 — Apply

**Update** (warning: `enable_nfs` is not update-safe). The pod template changes and the pod is
recreated; the rollout strategy becomes **Recreate**. Messages cached on the old pod's disk are
lost in the switch. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'   # Recreate
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'df -h /var/cache/ntfy; ls -l /var/cache/ntfy'
# <nfs-ip>:/share/<SERVICE>  nfs4 ...   and cache.db on it

# Persistence across a pod replacement
curl -s -o /dev/null -d "before-restart" "$URL/$TOPIC"
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
curl -s "$URL/$TOPIC/json?poll=1" | grep before-restart          # still there
```

*Measured on Ntfy_GKE in the 2026-09-10 test record:
before that round's fix the mount sat at `/mnt/nfs` (an empty share) while `/var/cache/ntfy` was
`overlay`; after it, `/var/cache/ntfy` was the NFS share, `cache.db` lived on it, and a message
published before a pod replacement survived it.*

#### Explore further

- With `enable_nfs = true`, `NFS_SERVER_IP` is injected. `REDIS_HOST` stays empty because
  `enable_redis` is `false`; NFS carries only the cache here.
- Set `nfs_mount_path` to any other path and repeat the test: the share mounts and stays empty,
  the cache stays on `overlay`, and the message is gone after the restart — the failure the
  baseline fixed. Do not try it on a deployment whose messages you keep.

#### Watch out for

- Mount the share where the app **actually writes**. A mount at the wrong path gives you a healthy,
  empty share while the data stays on the pod's ephemeral disk — only a publish–restart–poll
  proves it.
- Keep one replica: two ntfy pods writing one SQLite file over NFS is outside what ntfy supports.
- `job_active_deadline_seconds` is declared on this module but not passed to the foundation, so
  the foundation's default applies to every Job.

#### Revert

```hcl
enable_nfs = false
```

The pod returns to the ephemeral cache (and RollingUpdate). The share directory is removed when
the deployment is deleted.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an application bucket, mount it into the pod with the GCS Fuse CSI driver, write to it as the non-root app user, and encrypt it with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` with ownership mount options · write a file from the pod and find it in the bucket · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | Cloud Storage bucket configurations. Ntfy does not require file storage; leave as default unless you need additional buckets. |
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
  # mount_options REPLACES the defaults, so restate them. ntfy runs as root in this
  # image (USER root), so no uid/gid options are needed to write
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
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'id; ls -ld /srv/gcs; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

The write must reach the **bucket**, not just succeed in the container — the last command proves it.

*Verified on `App_GKE`, Group 14 (as a non-root uid with uid/gid options); not re-run on ntfy.*

#### Explore further

- For an app that runs as a non-root user, the mount needs `uid=`/`gid=` options (or an fsGroup on a StatefulSet): the GKE Fuse driver does not default to a writable owner for non-root users. ntfy does not need them.
- **Do not put ntfy's cache on this bucket.** SQLite needs file locking that GCS Fuse cannot provide; use NFS (Lab 13) or a disk (Lab 7). A bucket suits ntfy attachments only if you configure an attachment directory yourself (`NTFY_ATTACHMENT_CACHE_DIR`, with `NTFY_BASE_URL`); the module configures neither. *Not tested.*
- Upload a file from your shell (`gcloud storage cp README.md "gs://gcs-$SERVICE-assets/"`) and list it from the pod after the stat cache expires (60 s).
- Note the backup bucket `gcs-$SERVICE-backups` (Lab 17) is created regardless of `storage_buckets`; it is the only bucket the baseline has.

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


---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** read exactly which Redis variables the module would inject, and see that ntfy does not use them.

**You will:** turn Redis on with NFS as its host and read the injected variables · turn it off again.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none (ntfy does not use Redis, so this lab inspects the injected configuration).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_redis` | `false` | Yes | Injects `REDIS_HOST`, `REDIS_PORT` and (without a password) `REDIS_URL`. Requires a host: `redis_host`, or NFS (plan-time check). Set `false` for apps that do not use Redis. |
| `redis_host` | `""` | Yes | Redis host; empty = the NFS server's IP (Redis is co-hosted on the Services_GCP NFS VM). |
| `redis_port` | `"6379"` | Yes | Port; validated as a number at plan time. |

ntfy has no Redis support: its cache is the SQLite file. The module only injects `REDIS_*`
environment variables, which nothing in ntfy reads. `redis_auth` is declared on this module but
hidden (Group 0) and not passed to the foundation, so the password variant cannot be exercised
here.

#### Step 1 — Configure

```hcl
enable_redis = true
enable_nfs   = true          # Group 13 — the default Redis host is the NFS server
redis_port   = "6379"
```

With `enable_redis = true`, `enable_nfs = false` and no `redis_host`, the plan fails: there would
be no Redis host.

#### Step 2 — Apply

**Update**. The pod template gains the variables (and the NFS mount, Lab 13) and the pod is
recreated. ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{"\n"}{end}' | grep -E 'REDIS|NFS_SERVER'
# NFS_SERVER_IP  10.x.x.x
# REDIS_HOST     10.x.x.x       (the same address)
# REDIS_PORT     6379
# REDIS_URL      redis://10.x.x.x:6379
```

*Verified on `App_GKE`, Group 15; not re-run on ntfy.*

#### Watch out for

- Redis on for an app that does not use it costs nothing directly but turns NFS into a
  dependency; leave it off on ntfy.

#### Revert

```hcl
enable_redis = false
enable_nfs   = false         # unless you are keeping Lab 13
```

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** understand ntfy's "no database" configuration and the guards that keep it consistent.

**You will:** confirm there is no Cloud SQL database, user or proxy · see the plan refuse rotation and the proxy · learn which fields in this group do nothing on ntfy.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_type` | `"NONE"` | **No** | Database engine. Ntfy has no external database (message cache is local SQLite), so this defaults to NONE. (e.g., 'NONE') |
| `application_database_name` | `"ntfy"` | Yes | Name of the database to create within the Cloud SQL instance. (e.g., 'ntfy') NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"ntfy"` | Yes | Username of the database user created for the application. (e.g., 'ntfy') NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Length in characters of the randomly generated database user password. Valid range: 16–64 characters. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Enables installation of PostgreSQL extensions listed in postgres_extensions. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install in the application database. (e.g., ['uuid-ossp', 'pg_trgm']) |
| `enable_mysql_plugins` | `false` | Yes | Enables installation of MySQL plugins. Not applicable to Ntfy (PostgreSQL only). |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins. Not applicable to Ntfy (PostgreSQL only). |
| `enable_auto_password_rotation` | `false` | Yes | Enables automatic rotation of the database user password. |
| `rotation_propagation_delay_sec` | `90` | Yes | Time in seconds to wait after a new database password is written to Secret Manager before restarting GKE pods. (e.g., 90) |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What applies here.** `database_type = "NONE"` is the ntfy default and should stay so: ntfy keeps
its messages in a SQLite file it manages itself. With it the foundation creates no database, no
user, no password secret, no proxy sidecar and no database jobs. So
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
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv | grep -c -E "^DB_(HOST|NAME|USER|PASSWORD)="'   # 0
kubectl get jobs,cronjobs -n "$NS"                                                                       # no db-* jobs
```

*The "no database" configuration on GKE was verified on Homepage_GKE (2026-11-18 representative run); the guard is in the foundation's validation (`App_GKE/validation.tf`); not re-run on ntfy.* *Group 16 was recorded "N/A (NONE)" for Ntfy_GKE in the GKE test record.*

#### Watch out for

- **Do not change `database_type`.** A Cloud SQL engine would create a database ntfy never reads,
  add a proxy sidecar and database jobs, and enable rotation and backups for nothing.

#### Revert

```hcl
enable_auto_password_rotation = false
enable_cloudsql_volume        = false
```

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** see why the foundation's database backup has nothing to back up on ntfy, and how to keep a copy of the message cache instead.

**You will:** confirm there is no export CronJob · see the plan refuse an import · copy `cache.db` off the pod.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job during deployment. |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to import. |
| `backup_format` | `"sql"` | Yes | Backup file format. (e.g., 'sql', 'tar', 'gz', 'auto') |

**What applies here.** The export CronJob and the import work on a Cloud SQL database or, for a site
without one, on a disk of its own, the shared disk or its buckets. With `database_type = "NONE"` the
foundation finds no instance and creates no `db-export` or `files-export` CronJob, so
`backup_schedule` (Lab 7) changes nothing and `backup_retention_days` (Lab 7) has nothing to act
on: it is the age after which a backup job removes its own archives, not a bucket lifecycle rule.
`enable_backup_import = true` is refused at plan time; `backup_source`, `backup_file` and
`backup_format` are only read by an import. All of this is the baseline: with the disk of Lab 7 (or
NFS, Lab 13) the site has a `files-export` CronJob, and an import is the restore of its archive
into a **new** site.

#### Step 1 — Configure

On the baseline, submit `enable_backup_import = true` and read the plan error:
*"enable_backup_import = true, but this site has no
database, no disk of its own, no shared disk and no bucket of its own: there is nothing to restore
into."* Nothing is changed.

#### Step 2 — Apply

Nothing to apply.

#### Step 3 — Verify

```bash
kubectl get cronjobs -n "$NS"                                                        # no …-db-export, no …-files-export
gcloud storage ls "gs://gcs-$SERVICE-backups/"                                       # empty
```

*Read from the foundation's code (`App_GKE/files_backup.tf`, `validation.tf` rule 6); not run on ntfy.*

**Protecting ntfy's messages.** ntfy's cache is short-lived by design (12 hours by default); most
deployments do not back it up. If you keep it longer (Lab 6) on durable storage (Lab 7 or 13), the
`files-export` CronJob archives it on `backup_schedule`; to take a copy yourself, copy the SQLite
file while ntfy is running:

```bash
POD=$(kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].metadata.name}')
kubectl exec -n "$NS" "$POD" -c "$APP" -- cat /var/cache/ntfy/cache.db > ntfy-cache.db
gcloud storage cp ntfy-cache.db "gs://gcs-$SERVICE-backups/"
```

A copy taken mid-write can be inconsistent; for a clean copy, take it after a quiet period.
If you configure ntfy users (an auth file), keep that file on durable storage and copy it the
same way. *Code only.*

#### Watch out for

- The backups bucket is deleted with the deployment (`force_destroy`), and so is the NFS
  directory. Keep a copy outside the project if it matters.

#### Revert

```hcl
enable_backup_import = false
```

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** Understand the Gateway API global load balancer ntfy is published through by default — its `nip.io` certificate, health check and static IP — and move it to your own domain.

**You will:** read back the Gateway the baseline already created · see its health check mirror ntfy's liveness probe · add your own domain · learn what renaming the static IP does.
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
application_domains  = ["ntfy.example.com"]   # your domain
reserve_static_ip    = true
```

#### Step 2 — Apply

**Update**. A Certificate Manager certificate for your domain is added to the Gateway's certificate map; the Gateway IP does not change. After the apply, create an `A` record for the domain pointing at the Gateway IP (`$GW_IP`). The baseline Gateway consists of a global IP `$SERVICE-gateway-ip`, a Gateway `$PREFIX-gateway`, an HTTPRoute `$PREFIX-route`, a `HealthCheckPolicy`, a `GCPBackendPolicy`, and Certificate Manager objects `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. ntfy derives topic URLs in its web app from the browser's address, so it serves whichever host you use; `NTFY_BASE_URL` is not set by the module (it matters only for attachments and web push, which the baseline does not configure).

#### Step 3 — Verify

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
echo "https://$HOST"

gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # ACTIVE for the nip.io name; PROVISIONING -> ACTIVE for yours

# The Gateway health check mirrors health_check_config
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # requestPath /v1/health

# Once the certificate is ACTIVE (and edge propagation has finished):
curl -s "https://$HOST/v1/health"; echo        # {"healthy":true}
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $GKE_SERVICE_URL $DOMAIN'   # https://<a-b-c-d>.nip.io <a-b-c-d>.nip.io
```

A fresh Gateway can return `404`/`502` or refuse TLS for 5–15 minutes after it reports `PROGRAMMED`, and the certificate typically takes 10–60 minutes. Do not diagnose the module during that window. *The Gateway objects, custom domains and static-IP renaming are verified on `App_GKE` (Group 19); not re-run on ntfy. The GKE test record notes a transient `000` while the Gateway waited for an address under the project's address quota, while the plain LoadBalancer path served 200.*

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
network_tags         = []
```

If you renamed the static IP, reverting re-addresses the Gateway again (new IP, new `nip.io` host, new certificate) — re-read `HOST` and `URL` (Task 1, step 4). Remove any DNS record you created.

---


---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor on the Gateway the baseline already has · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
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

**Update** (warning: `enable_cloud_armor` is not update-safe). The policy is created and attached to the Gateway's backend; the Gateway and its address do not change. ~10 minutes.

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

*Verified on `Odoo_GKE`, Group 21; not re-run on ntfy.* — XSS/SQLi 403 after ~7 min. ntfy also applies its own per-visitor request limits; behind the load balancer it may see every client as the same visitor unless `NTFY_BEHIND_PROXY` is set, which the module does not set. A burst test can therefore get `429` from ntfy itself — read the response body to tell it from Armor's `403`/`429`. *Not tested.*

#### Explore further

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/v1/health"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`; the XSS probe then returns 200, because priority 100 allows you before the WAF rules.

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 200 on an attack probe is not a failure.
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- Armor protects only the Gateway. A remaining external L4 IP on the Service (Lab 19 *Explore further*) is not protected.
- CDN caching in front of ntfy can serve a stale poll response or break streaming subscriptions; leave CDN off.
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

kubectl rollout restart "$WL" -n "$NS"   # a new pod start generates audit entries, or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

If you also requested VPC-SC, the apply log contains a warning when the perimeter is skipped, and the platform's outputs report `vpc_sc_enabled = false` with no perimeter name — the module states what happened rather than what you asked for. Where it is created: `gcloud access-context-manager perimeters list --policy=<policy-id>` and dry-run violations under `protoPayload.metadata.@type="type.googleapis.com/google.cloud.audit.VpcServiceControlAuditMetadata"`.

*Verified on `App_GKE`, Group 22; not re-run on ntfy.*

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

2. **Scale** — for ntfy, don't: keep `min_instance_count = max_instance_count = 1`, because each pod has its own cache and subscribers (Lab 4). On other modules you would change `min_instance_count` / `max_instance_count` and click **Update** on the deployment details page — the module owns the workload spec and the HPA, so scaling is a configuration change, not a manual `kubectl scale` (a manual edit is overridden by the HPA or the next apply). The HPA never scales below 1 replica, so `min_instance_count = 0` does not park the app; to free cluster capacity on a lab project, delete the deployment when you are done (Task 6).

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; the wrapper image is rebuilt with Cloud Build and the pod is replaced. ntfy tags start with `v` (for example `v2.39.0`); `latest` is pinned to `v2.39.0` by the module. Messages on an ephemeral cache are lost in the replacement.

4. **Restart pods** to pick up rotated secrets or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # your own jobs only; ntfy has none
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Check the cache** — size and location:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $NTFY_CACHE_FILE; ls -l /var/cache/ntfy; df -h /var/cache/ntfy'
   ```

7. **Turn on access control** before real use: ntfy reads its user database from
   `NTFY_AUTH_FILE` and the default permission from `NTFY_AUTH_DEFAULT_ACCESS`
   (`deny-all` for a private server). Put the auth file on durable storage (Lab 7 or 13), add the
   variables in Lab 6, then create users inside the pod with `ntfy user add`. *ntfy product
   behaviour, not tested here.*

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # the start script prints Listen and Cache, then ntfy's own log
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="ntfy"` for the app only, or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → Ntfy - GKE Dashboard**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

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
- **Messages disappear after a restart or a deploy:** the cache is on the pod's ephemeral disk —
  the baseline. Check `df -h /var/cache/ntfy` inside the pod; use Lab 7 or Lab 13 to make it
  durable. Messages also expire after the cache duration (12 hours by default).
- **A subscriber misses messages, or polls return different results:** more than one replica is
  running (Lab 4). Return to one.
- **The start log shows `WARN: cache dir … is not writable … falling back to /tmp/ntfy`:** the
  mounted volume is not writable, so the cache went to ephemeral `/tmp`. Check the volume's
  ownership and mount options.
- **Scripts or phones get a 302 to Google:** IAP is on (Lab 5); it blocks non-browser clients.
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
and namespace, the backups bucket, Kubernetes Jobs, the Gateway and static IPs, the Cloud Armor
policy, monitoring objects, and the deployment's directory on the NFS share if you enabled it.
Resources owned by **Services_GCP** (the VPC, GKE cluster, NFS server, registry) are managed
separately and are not removed here.

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 6 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (and their disks) if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Manual Jobs (`lab-cron-manual`) | Removed with the namespace; delete earlier with `kubectl delete job … -n "$NS"` |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; disabled/unused keys cost little. Destroy key versions in **Security → Key Management** if required |
| Lab 17 | `ntfy-cache.db` on your workstation | Delete it when you no longer need it |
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

### ntfy-specific notes for Tasks 3–6

- **The cache is the data.** Every message ntfy holds is in `/var/cache/ntfy/cache.db`. On the
  baseline that is ephemeral; Lab 7 (disk) or Lab 13 (NFS) makes it durable — never both.
- **ntfy is open by default.** Anyone with the URL and a topic name can publish and subscribe
  until you configure ntfy's access control (Task 3, step 7).
- **One replica only.** Each pod has its own cache and subscribers (Lab 4).
- **Health path.** `/v1/health` answers `{"healthy":true}` without credentials; use it for probes
  and uptime checks.
- **Tear-down.** Deleting the deployment deletes the namespace, any PVC-backed disk only if you
  remove it (Lab 7), the NFS directory and the backups bucket.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose and capabilities. Used for documentation and UI display. |
| `module_documentation` | see `variables.tf` | **No** | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. Metadata only. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | Lists the GCP services enabled or consumed by this module. Metadata only. |
| `credit_cost` | `40` | **No** | Number of platform credits consumed when this module is deployed. Metadata only. |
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
| Lab 4 — Runtime & Scaling | Size the ntfy pod, see why it should stay at one replica, and learn which runtime settings take effect only at creation |
| Lab 5 — Identity-Aware Proxy | Require Google sign-in in front of the app with IAP |
| Lab 6 — GKE Backend & Cluster | Inject ntfy configuration and Secret Manager secrets, shape the Kubernetes Service, and isolate the namespace with a NetworkPolicy while ntfy still serves |
| Lab 7 — StatefulSet / PVC | Move ntfy's message cache onto a per-pod persistent disk with a StatefulSet and **prove** persistence with a publish–restart–poll; move the backup schedule |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work |
| Lab 9 — Reliability | See why a single-replica ntfy gets no PodDisruptionBudget, what a PDB does with two pods, and why custom SQL is refused |
| Lab 10 — Observability | Tune startup/liveness/readiness probes (which also drive the Gateway health check), and add an uptime check and a custom alert |
| Lab 11 — Workload Automation | Run ordered initialization Jobs, a scheduled CronJob and a sibling service the app reaches by injected URL |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Put ntfy's message cache on the shared NFS share and prove a message survives a pod replacement |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it, and encrypt it with CMEK |
| Lab 15 — Redis Cache | Read exactly which Redis variables the module would inject, and why ntfy does not use them |
| Lab 16 — Database Backend | Understand ntfy's "no database" configuration and the plan-time guards that keep it consistent |
| Lab 17 — Backup & Maintenance | See why the database backup has nothing to back up here, and how to protect ntfy's message cache instead |
| Lab 19 — Access & Networking | Read back the Gateway API load balancer ntfy is published through by default, its `nip.io` certificate and health check, and add your own domain |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
