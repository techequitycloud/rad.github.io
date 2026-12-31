---
title: "Ollama on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Ollama on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Ollama on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Ollama_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 45–60 minutes, most of it waiting for the first
deploy (Autopilot provisions a node for an 8 vCPU pod) and for a model to download; each feature lab
10–40 minutes; every lab end to end about 7–8 hours.

Ollama is an open-source server that runs large language models (Llama, Mistral, Gemma, Qwen,
Phi and others) and serves them through a REST API on port 11434 (`/api/generate`, `/api/chat`,
`/api/tags`, `/api/pull`, `/api/version`). It has **no browser UI and no authentication of its
own**: anyone who can reach the port can pull models and run inference. The **Ollama on GKE
Autopilot** module runs it as a Kubernetes Deployment (CPU only) on the shared GKE Autopilot
cluster, from the upstream `ollama/ollama` image, which it **mirrors** into Artifact Registry at the
tag `application_version` (default `latest`) — there is no image build. Model weights live in a
Cloud Storage bucket, `<tenant-prefix>-models`, mounted with the GCS Fuse CSI driver at `/mnt/gcs`;
the module sets `OLLAMA_MODELS=/mnt/gcs/ollama/models`, `OLLAMA_HOST=0.0.0.0:11434` and
`OLLAMA_KEEP_ALIVE=24h`. There is no database, no Cloud SQL proxy, no Redis (switched off in the
wrapper) and no application secret.

**It is private by default.** The Kubernetes Service is a `LoadBalancer` carrying the annotation
`networking.gke.io/load-balancer-type: Internal`, so it gets an **internal** (RFC 1918) address in
the VPC, reachable from GKE pods, VMs and Cloud Run services on Direct VPC egress, and never from
the internet. There is no Gateway (`enable_custom_domain = false`) and no reserved external IP
(`reserve_static_ip = false`), and a plan-time guard **refuses** a public Gateway without IAP and a
`LoadBalancer` without the Internal annotation. When you set `default_model`, the module adds a
one-shot `model-pull` job that downloads that model into the bucket. It is a thin wrapper: the
Ollama-specific pieces (image, port, mount, environment, probes, the `model-pull` job and its script)
come from the shared Ollama application configuration, and everything else — networking, jobs,
security and monitoring — comes from the App_GKE foundation.

This lab is about operating the **GKE module and the Google Cloud platform**, not about choosing or
prompting models. It is many labs in one: everyone deploys and verifies a baseline, then you pick
the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it from inside the
  cluster and the VPC, including pulling a small model and running one inference. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). This module groups its settings differently from the App_GKE
  foundation, so several labs combine topics; each lab's title says what it covers. After the
  baseline they are independent of each other and can be run in any order. Each states its
  objective, time, cost and prerequisites, then walks you through configure → apply → verify →
  explore → revert. The database-related groups have nothing to act on because there is no
  database; their labs explain why and show the guards.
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
| Task 1 | 1 | Deploy Ollama with defaults, reach it from inside the cluster and the VPC, pull a small model and run one inference, and find every resource it created | 45–60 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see, pin `application_version` to an exact Ollama release, and understand which identity fields are immutable | 15 min | No | None |
| [Lab 4](#lab-4--runtime-scaling--service-exposure-group-4) | 4 | Size the pod for the model you serve, scale it with the HPA, and read back how the internal load balancer exposes it | 30 min | Yes (more or bigger pods) | None |
| [Lab 5](#lab-5--access-iap-gateway-cloud-armor--vpc-sc-group-5) | 5 | See the guard that keeps the unauthenticated API off the internet, and what a Gateway with IAP would take; turn on audit logging and request a VPC-SC perimeter | 30–40 min | Yes (only if you create a Gateway) | IAP: OAuth consent screen + OAuth client; VPC-SC: a GCP organisation |
| [Lab 6](#lab-6--environment-variables-secrets--service-port-group-6) | 6 | Inject plain and Secret Manager environment variables, tune Ollama through its own variables, and change the port callers use | 25 min | No | Create one secret (shown) |
| [Lab 7](#lab-7--backup--maintenance-group-7) | 7 | See why no backup job runs by default, what a schedule would copy, and how to protect the model store yourself | 10 min | No | None |
| [Lab 8](#lab-8--cicd-binary-authorization--quota-values-group-8) | 8 | Turn on Binary Authorization for the cluster; understand CI/CD for a module with no build; set the ResourceQuota values Lab 16 enforces | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 9](#lab-9--jobs-additional-services--custom-sql-group-9) | 9 | Add a job of your own that pulls a model, add a CronJob, spread pods across zones, and see why custom SQL is refused | 30 min | Low (job pods) | None |
| [Lab 11](#lab-11--cloud-storage-group-11) | 11 | Read back the models bucket and its GCS Fuse mount, prove a model survives a pod replacement, and learn why adding a GCS volume drops the models mount | 25 min | Small | CMEK options: a KMS key ring (auto-created) |
| [Lab 12](#lab-12--database-backend-group-12) | 12 | Understand Ollama's "no database" configuration and the plan-time guards that keep it consistent | 10 min | No | None |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | See why the NFS volume name has nothing to act on in a module that keeps NFS off | 5 min | No | None |
| [Lab 14](#lab-14--observability-group-14) | 14 | Read and tune Ollama's probes, see why the uptime check cannot exist on an internal service, and add a custom alert | 20 min | Small | None |
| [Lab 16](#lab-16--cluster-namespace--reliability-group-16) | 16 | Choose the cluster and namespace, add a PodDisruptionBudget, a NetworkPolicy and a ResourceQuota, and see which DB aliases do nothing | 30 min | No | Service mesh needs ASM (not available in RAD-managed projects) |
| [Lab 17](#lab-17--statefulset--pvc-group-17) | 17 | Keep models on a per-pod persistent disk instead of GCS, and **prove** where Ollama really writes | 35 min | Yes (a disk per pod) | None |
| [Lab 19](#lab-19--module-settings-group-19) | 19 | Pull a model during the apply with `default_model`, size the job's timeout, and prove the model reached the bucket | 20–40 min | Small (bucket storage, job pod) | None (the model downloads from the Ollama registry) |

## Objectives

By the end of this lab you will be able to:

- Deploy Ollama from the RAD platform, reach its private API from inside the cluster and the VPC,
  and locate every resource it provisions in the cluster and the project.
- Pull a model into the GCS-backed model store and prove it survives a pod replacement.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket or policy back.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Artifact Registry,
  and shared service accounts this module depends on). You do not need to deploy
  this yourself first — the platform automatically detects whether it already
  exists in the target project and provisions it before this module if not (see
  Task 1).
- A Google Cloud project with **billing enabled**, and regional CPU quota for an 8 vCPU / 16 GiB
  pod (Lab 4 explains why the pod requests its full limit).
- **gcloud CLI** and **kubectl** installed, plus the `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`); `gcloud auth login` and
  `gcloud auth application-default login` completed.
- **Project Owner** (or equivalent) IAM on the project. `kubectl` needs at least **Kubernetes
  Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="ollama"             # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --location="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character tenant hash
# the namespace has the same name unless you set namespace_name, and the models
# bucket is named after the TENANT prefix (tenant_id + the same hash).
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # Deployment / Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d
export MODELS_BUCKET="${PREFIX}-models"
export WL="deploy/$SERVICE"                # a Deployment (Lab 17 switches to a StatefulSet)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  Bucket=$MODELS_BUCKET"

# Run one shell command in a throwaway curl pod inside the namespace
in_cluster() {
  kubectl run "lab-curl-$RANDOM" -n "$NS" --rm -i --restart=Never --quiet \
    --image=curlimages/curl:8.10.1 --command -- sh -c "$1"
}
```

Run the derived-name block again after Task 1, once the namespace exists. Two more variables come
from the running deployment and are set in Task 1: `ILB_IP` (the internal load balancer address)
and `API` (the in-cluster base URL). *The `in_cluster` helper is this guide's own; on Autopilot the
first run can take a minute while a node is found for the pod.*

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

What the defaults give you: a **Deployment** of `ollama/ollama:latest` mirrored into Artifact
Registry, with limits of 8 vCPU / 16 GiB, an HPA from 1 to 3 pods, no Cloud SQL proxy sidecar
(`enable_cloudsql_volume = false`), the bucket `<tenant-prefix>-models` mounted read-write at
`/mnt/gcs` through the GCS Fuse CSI driver, and a Service of type `LoadBalancer` with the
`networking.gke.io/load-balancer-type: Internal` annotation, listening on port **80**
(`service_port`) and forwarding to the container's 11434. No Gateway, no reserved IP, no NFS, no
Redis, no database and no secrets; **no model** (`default_model = ""`, so no `model-pull` job).

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Ollama (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then mirrors the
   Ollama image (no Cloud Build build), creates the models bucket, the namespace, the Deployment,
   the HPA and the internal Service. A first deploy into a project that already has Services_GCP
   takes roughly **15–25 minutes**; the image is large, and Autopilot has to provision a node big
   enough for the pod.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get deploy,pods,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.spec.type} {.metadata.annotations}{"\n"}'
   gcloud storage buckets list --project="$PROJECT" --filter="name~${PREFIX}" --format="value(name)"
   ```

   Expect a Deployment `$SERVICE` with one pod (`1/1` — no sidecar), an HPA `1/3`, no jobs, a
   Service of type `LoadBalancer` whose annotations include
   `networking.gke.io/load-balancer-type: Internal`, and the models bucket plus the foundation's own
   buckets (for example `gcs-$SERVICE-backups`, which nothing writes to by default).

4. Find the addresses callers use:

   ```bash
   export ILB_IP=$(kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
   export API="http://$SERVICE.$NS.svc.cluster.local"     # port 80, the Service port
   echo "internal LB: http://$ILB_IP   in-cluster: $API"
   ```

   `ILB_IP` should be a private address from the cluster's subnet (for example `10.x.x.x`). The
   deployment's **Outputs** show `api_url`, which is `http://<that address>` once the load balancer
   has one, and otherwise the in-cluster DNS name. *Plan-verified only: a plan confirmed the
   default plans an internal `LoadBalancer`; the baseline ran a `ClusterIP` Service. That
   App_GKE merges `service_annotations` last, so the Internal annotation wins, is foundation
   behaviour recorded in the project's conventions, not measured on this module.*

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | GCP project ID into which all module resources are deployed. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g. 'us-west2'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health and version, through the Service.** `/` is the path of the startup and liveness
   probes; Ollama answers it with the plain text `Ollama is running`:

   ```bash
   in_cluster "curl -sS $API/; echo; curl -sS $API/api/version; echo; curl -sS $API/api/tags"
   ```

   Expect `Ollama is running`, `{"version":"…"}` and `{"models":[]}` — no model yet. *`/api/version`
   (pinned `0.3.14`) and `/api/tags` were observed in the 2026-09-14 baseline; in-cluster DNS calls to an Ollama service were verified
   on N8N_AI_GKE (2026-11-18 representative run).* From your workstation, use a port-forward
   instead: `kubectl port-forward -n "$NS" "svc/$SERVICE" 11434:80`, then
   `curl -s http://localhost:11434/api/version`.

2. **From elsewhere in the VPC.** Any VM, GKE pod or Cloud Run service on Direct VPC egress in the
   same VPC and region can call `http://$ILB_IP/`. Nothing on the internet can: the address is
   private. *Code only on this module (see Task 1, step 4).* For a Cloud Run caller, the default
   `PRIVATE_RANGES_ONLY` egress is enough, because the address is RFC 1918.

3. **There is no first-run sign-in.** Ollama has no accounts, no admin password and no secret in
   Secret Manager. Anything that can reach the Service can use it — which is why its private
   address, and the guard in Lab 5, are the security boundary.

4. **Pull a small model and run one inference.** The `ollama` CLI in the pod talks to the local
   server, which writes into `OLLAMA_MODELS` on the GCS-backed mount:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- ollama pull qwen2.5:0.5b
   in_cluster "curl -sS $API/api/generate -d '{\"model\":\"qwen2.5:0.5b\",\"prompt\":\"Reply with the single word OK\",\"stream\":false}'"
   gcloud storage ls -r "gs://$MODELS_BUCKET/ollama/models/" | head
   ```

   Expect the pull to finish with `success`, then a JSON object with a `response` field and
   `"done":true`, and `blobs/` and `manifests/` objects in the bucket. The first generation on CPU
   can take tens of seconds while the model loads. *A real `POST /api/generate` with this model
   returning 200 and `"done_reason":"stop"` was observed on this GKE variant in the 2026-09-14
   baseline.*

5. **See what the baseline provisioned:**

   ```bash
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # just ollama
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'env | grep ^OLLAMA_; df -h /mnt/gcs'
   kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.containers[0].resources}{"\n"}'
   ```

   Expect `OLLAMA_MODELS=/mnt/gcs/ollama/models`, `OLLAMA_HOST=0.0.0.0:11434`,
   `OLLAMA_KEEP_ALIVE=24h`, a `gcsfuse` filesystem on `/mnt/gcs`, and resources whose
   **requests equal the limits** (8 CPU / 16Gi) — see Lab 4. *The mirrored-image path and the
   absence of a proxy sidecar with no database were verified on Homepage_GKE (2026-11-18
   representative run).*

---

## Part 2 — Feature labs

### Lab 2 — Deployment Identity (Group 2)

> **Objective:** Send monitoring alerts to named people and apply cost-attribution labels to every resource the module creates.

**You will:** add `support_users` and see the notification channels, default alerts and GKE dashboard appear · add `resource_labels` and confirm they land on an **already existing** namespace, Deployment and bucket.
**Time:** 15 min · **Cost:** none beyond alert/dashboard objects · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses granted IAM access and monitoring alert recipients. (e.g., ['admin@example.com']) |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources. (e.g., &#123; env = "prod", team = "ai" }) |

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

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard whose title contains `Ollama LLM Server` (the display name). Google sends a verification email to new notification addresses. *Verified on `App_GKE`, Group 2; not re-run on Ollama.* The labels also land on the models bucket: `gcloud storage buckets describe "gs://$MODELS_BUCKET" --format="yaml(labels)"`.

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`in_cluster "for i in \$(seq 50); do curl -s $API/api/tags >/dev/null; done"`) to see the CPU panels move; a generation (Task 2) moves them far more.

#### Watch out for

- Labels must be lowercase keys/values (GCP label rules). An invalid label fails the apply on the first GCP resource that rejects it.
- `support_users` is for alerting only. It grants nothing on the Ollama API, which has no users; access is controlled by the Service's private address (Lab 4) and, if you add a Gateway, IAP (Lab 5).

#### Revert

```hcl
support_users   = []
resource_labels = {}
```

Reverting deletes the channels, alerts and dashboard (unless another monitoring feature — an uptime check or `alert_policies` — keeps monitoring switched on).

---

### Lab 3 — Application Identity (Group 3)

> **Objective:** Change what operators see about the application without disturbing any resource name, and know which identity field must never change.

**You will:** set a display name and description and find where they surface · understand why `application_name` is fixed · pin `application_version` and see the new mirrored image roll out.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` makes the dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"ollama"` | **No** | Internal identifier for the application. Used as base name for Kubernetes resources and GCS bucket. (e.g., 'ollama', 'ollama-shared') |
| `application_display_name` | `"Ollama LLM Server"` | Yes | Human-readable name shown in the platform UI. (e.g., 'Ollama LLM Server') |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. |
| `application_version` | `"latest"` | Yes | Ollama Docker image tag. (e.g., 'latest', '0.3.12') |

#### Step 1 — Configure

```hcl
application_display_name = "Ollama (lab)"                      # shows up in the dashboard title
application_description  = "Ollama lab deployment"             # recorded as the workload description
```

#### Step 2 — Apply

**Update**. Only the dashboard is updated in place; no workload change. ~3 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Ollama (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

*Verified on `App_GKE`, Group 3; not re-run on Ollama.*

#### Explore further

- **Version pin:** set `application_version = "0.3.14"` (or any exact tag from Docker Hub's `ollama/ollama` page). The module mirrors `ollama/ollama:<tag>` into Artifact Registry — a Cloud Build copy step, not a build — and rolls the Deployment. Confirm with `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'` and `in_cluster "curl -sS $API/api/version"`. Mirrored images get `imagePullPolicy: Always`, so a re-mirrored `latest` is pulled again on the next pod start. *A mirror of `0.3.14` with no build step and `/api/version` reporting `0.3.14` were observed in the 2026-09-14 baseline.*

#### Watch out for

- A tag that does not exist fails the mirror step, and the workload keeps the previous image.
- The baseline uses a **RollingUpdate** (no NFS): the new pod must be scheduled and Ready before the old one goes, so for a moment two 8 vCPU pods run.
- **Never change `application_name` (or `tenant_id`) after the first deploy.** Both are in every resource name; a change creates a new namespace, workload and models bucket and orphans or destroys the old ones — including every pulled model.
- The models bucket is named after the **tenant** prefix, not the service name: two Ollama deployments with different `application_name`s in one tenant would both claim `<tenant-prefix>-models`.

#### Revert

```hcl
application_display_name = "Ollama LLM Server"
application_description  = "Ollama — standalone open-source LLM inference server on GKE. Serves models via REST API on port 11434. Model weights persist to GCS."
application_version      = "latest"     # only if you pinned it; triggers another mirror
```

---

### Lab 4 — Runtime, Scaling & Service Exposure (Group 4)

> **Objective:** size the Ollama pod for the model you serve, scale it with the HPA, and read back
> exactly how the Service exposes it.

**You will:** read the effective requests and limits · raise the HPA ceiling and watch a second pod
share the same model store · read the internal load balancer back · see which runtime fields are
create-time only or inert here.
**Time:** 30 min · **Cost:** each extra pod is billed for its requested CPU and memory (Autopilot
bills requests) — 8 vCPU / 16 GiB per pod by default · **Prerequisites / external setup:** a model
pulled (Task 2).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Kubernetes Deployment is created. Set false to provision storage and IAM without deploying the container. |
| `workload_type` | `null` | **No** | Kubernetes workload type. Use 'Deployment' for stateless (GCS-backed) Ollama. Use 'StatefulSet' only if local PVC storage is preferred over GCS. |
| `container_resources` | see `variables.tf` | Yes | Container CPU and memory limits. For 3B models: cpu_limit='4', memory_limit='8Gi'. For 7B models: cpu_limit='8', memory_limit='16Gi'. Example: &#123; cpu_limit = '8', memory_limit = '16Gi', cpu_request = '4', mem_request = '8Gi' }. |
| `min_instance_count` | `1` | Yes | Minimum pod replicas. Set to 1 to keep a warm instance. (e.g., 1) |
| `max_instance_count` | `3` | Yes | Maximum pod replicas for HPA. (e.g., 3) |
| `timeout_seconds` | `300` | Yes | Kubernetes pod termination grace period seconds. Increase for long inference requests. (e.g., 300) |
| `termination_grace_period_seconds` | `60` | Yes | Seconds Kubernetes waits for the pod to terminate gracefully before force-killing. (e.g., 60) |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. 'LoadBalancer' (default) gives Ollama an address inside the VPC, because of the default service_annotations. 'ClusterIP' limits access to the cluster. |
| `session_affinity` | `"None"` | Yes | Session affinity mode for the Kubernetes Service. Use 'ClientIP' to route all requests from the same client IP to the same pod. Use 'None' to distribute requests across all pods. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enable VPA to automatically adjust CPU/memory requests. Recommended for GKE Autopilot. |
| `container_image` | `"ollama/ollama"` | Yes | Full URI of the container image when container_image_source is 'prebuilt'. Defaults to 'ollama/ollama'. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version. Use 'http1' for standard HTTP/1.1. |
| `service_annotations` | see `variables.tf` | Yes | Annotations on the Kubernetes Service. The default makes the LoadBalancer INTERNAL: an RFC1918 address reachable from the VPC (workloads on GKE, or on Cloud Run over Direct VPC egress) and never from the internet. Ollama has no authentication of its own, so a public LoadBalancer is refused at plan time. |
| `service_labels` | `{}` | Yes | Custom labels applied to the Kubernetes service. |
| `enable_cloudsql_volume` | `false` | Yes | Inject a Cloud SQL Auth Proxy sidecar. Not needed for Ollama (no database). |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Cloud SQL Auth Proxy socket mount path. Required by App_GKE interface even when database is disabled. |
| `container_port` | `11434` | Yes | Port the container listens on; the Service targets it. **Inert here:** the port, 11434, comes from the Ollama configuration. |
| `cloud_sql_proxy_version` | `"2-alpine"` | Yes | Tag of the proxy sidecar image (mirrored into Artifact Registry). |

**How the sizing reaches the pod.** The wrapper passes only `container_resources.cpu_limit` and
`memory_limit` to the Ollama configuration, which hands the foundation limits **with no requests**.
`cpu_request` and `mem_request` in this variable are dropped, whatever the description's example
says, and Kubernetes then sets each missing request equal to its limit — so the default pod
**requests** 8 vCPU / 16 GiB, not the 4 / 8 GiB the default object lists, and Autopilot bills the
request (*code only — read from `Ollama_GKE/main.tf` and `Ollama_Common/main.tf`; the command below
shows it*). Changing the limits replaces the pod with the new size.

**How callers reach it.** `service_type = "LoadBalancer"` plus the default `service_annotations`
(`networking.gke.io/load-balancer-type: Internal`) gives an **internal** passthrough load balancer
with a private address in the VPC, on `service_port` (80, Group 6) → container port 11434.
`ClusterIP` would keep it to in-cluster callers only. A `LoadBalancer` **without** the Internal
annotation would be public, and Lab 5's guard refuses it at plan. `NodePort` is accepted but
reaches nothing outside the cluster's nodes. `session_affinity = "ClientIP"` pins a caller to one
pod, which keeps a loaded model warm for that caller when the HPA runs several pods.
`timeout_seconds` (default 300) is the **Gateway** backend timeout — despite its description it is
not a pod grace period, and with no Gateway it does nothing; `termination_grace_period_seconds` is
the pod's grace period.

#### Step 1 — Configure

```hcl
min_instance_count               = 1
max_instance_count               = 2          # HPA ceiling: a second pod can start under load
session_affinity                 = "ClientIP" # keep each caller on one pod
termination_grace_period_seconds = 120        # let an in-flight generation finish on shutdown
service_labels                   = { tier = "inference" }
```

#### Step 2 — Apply

**Update**. The HPA and Service are updated in place, and the grace-period change rolls the pod.
~5 minutes.

#### Step 3 — Verify

```bash
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 1  MAXPODS 2
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.spec.type} {.spec.sessionAffinity} {.spec.ports[0].port}->{.spec.ports[0].targetPort} {.metadata.annotations.networking\.gke\.io/load-balancer-type} {.metadata.labels.tier}{"\n"}'
# LoadBalancer ClientIP 80->11434 Internal inference
kubectl get pod -n "$NS" -l app="$APP" -o custom-columns=\
"NAME:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory,CPU_LIM:.spec.containers[0].resources.limits.cpu,MEM_LIM:.spec.containers[0].resources.limits.memory,GRACE:.spec.terminationGracePeriodSeconds"
gcloud compute forwarding-rules list --project="$PROJECT" \
  --format="table(name,IPAddress,loadBalancingScheme,ports)" | grep -i INTERNAL
```

Expected: the HPA at `1/2`; the Service as shown; requests equal to limits; grace `120`; and one
`INTERNAL` forwarding rule whose address is `$ILB_IP`. *HPA and resources verified on `App_GKE`, Group 4. The internal
forwarding rule is plan-verified only on this module.*

**Load a second pod.** Under CPU load the HPA can add a pod. The new pod mounts the **same**
bucket, so it lists the same models without pulling them:

```bash
kubectl scale "$WL" -n "$NS" --replicas=2     # or wait for load; the HPA owns the count afterwards
kubectl get pods -n "$NS" -l app="$APP"
for p in $(kubectl get pods -n "$NS" -l app="$APP" -o name); do kubectl exec -n "$NS" "$p" -c "$APP" -- ollama list; done
```

*Code only on this module.* Each pod loads its own copy of a model into memory on first use.

#### Explore further

- **Prove the plan guard:** set `service_annotations = {}` and submit. The plan fails with *"A
  LoadBalancer Service without the networking.gke.io/load-balancer-type = Internal annotation … puts
  Ollama on the internet unauthenticated."* Nothing is changed. *The refusal was verified by plan.*
- `service_type = "ClusterIP"` removes the internal load balancer; only pods in the cluster can
  call `$API` then. *Code only.*
- `enable_vertical_pod_autoscaling = true` (with `min_instance_count = 1`) replaces the HPA with a
  VPA that resizes the pod by recreating it — useful to find a smaller request for a small model.
  *Code only on Ollama.*

#### Watch out for

- **Memory must hold the model.** A model larger than the free memory fails to load or the pod is
  OOM-killed (`reason: OOMKilled`). A pod killed with `137` and `reason: Error` is a probe kill,
  not OOM.
- An 8 vCPU / 16 GiB pod needs a large Autopilot node; in a quota-tight project it may stay
  `Pending` with `FailedScaleUp`. Lower the limits (for a 3B model, 4 / 8 GiB) before raising
  `max_instance_count`.
- The internal load balancer is **regional**. Callers in other regions of the VPC need global
  access (`networking.gke.io/internal-load-balancer-allow-global-access: "true"` in
  `service_annotations`, keeping the Internal key). *Code only.*
- `container_image` is `ollama/ollama`; changing it to another image is possible but untested,
  since the probes, port and environment assume Ollama.
- `enable_cloudsql_volume = true` is refused at plan: there is no database. `cloudsql_volume_mount_path`,
  `cloud_sql_proxy_version` and `container_protocol` have nothing to act on.

#### Revert

```hcl
min_instance_count               = 1
max_instance_count               = 3
session_affinity                 = "None"
termination_grace_period_seconds = 60
service_labels                   = {}
```

---

### Lab 5 — Access: IAP, Gateway, Cloud Armor & VPC-SC (Group 5)

> **Objective:** understand the guard that keeps Ollama's unauthenticated API off the internet,
> and what it takes to publish it safely behind a Gateway with Identity-Aware Proxy.

**You will:** watch the plan refuse a public Gateway · (optionally) publish Ollama on a `nip.io`
HTTPS Gateway with IAP and see anonymous calls redirected to Google sign-in · switch on audit
logging · see what VPC Service Controls needs.
**Time:** 10 min for the guard; 40 min more for the IAP Gateway (certificate issuance is most of
it) · **Cost:** none for the guard; a global external Application Load Balancer and a global IP for
the Gateway · **Prerequisites / external setup:** for IAP, an OAuth consent screen and an OAuth 2.0
client (Console only); for VPC-SC, a GCP organisation.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enable Identity-Aware Proxy for Google identity authentication. |
| `iap_authorized_users` | `[]` | Yes | Users granted access through IAP. (e.g., ['user:alice@example.com']) |
| `iap_authorized_groups` | `[]` | Yes | Google Groups granted access through IAP. (e.g., ['group:ai-team@example.com']) |
| `iap_oauth_client_id` | `""` | Yes | OAuth 2.0 client ID for IAP. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth 2.0 client secret for IAP. |
| `iap_support_email` | `""` | Yes | Support email address shown on the IAP consent screen. Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |
| `enable_cloud_armor` | `false` | **No** | Enable Cloud Armor WAF. |
| `cloud_armor_policy_name` | `""` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `application_domains` | `[]` | **No** | Custom domain names to associate with the load balancer. |
| `enable_custom_domain` | `false` | **No** | Fronts Ollama with a public Gateway (nip.io or your domains). Default false: Ollama has no authentication of its own, so a public Gateway would let anyone use it. Turning it on requires enable_iap = true (plan-time check). |
| `enable_cdn` | `false` | Yes | Enable Cloud CDN on the load balancer. |
| `reserve_static_ip` | `false` | Yes | Reserves a global static EXTERNAL IP for the Service. Default false: the static address is external, so it cannot back an internal LoadBalancer. |
| `static_ip_name` | `""` | **No** | Name of the reserved static IP. Leave empty to auto-generate. |
| `enable_vpc_sc` | `false` | Yes | Enable VPC Service Controls perimeter enforcement. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for VPC-SC network access level. |
| `vpc_sc_dry_run` | `true` | Yes | Log VPC-SC violations without blocking. Set false to enforce. |
| `organization_id` | `""` | Yes | GCP Organization ID for VPC-SC Access Context Manager policy. |
| `enable_audit_logging` | `false` | **No** | Enable detailed Cloud Audit Logs. |
| `admin_ip_ranges` | `[]` | Yes | IP CIDR ranges permitted for administrative access. |

**The guard.** `Ollama_GKE/validation.tf` holds two plan-time checks  (verified
by plan only):

1. Any setting that creates a Gateway — `enable_custom_domain`, `enable_cdn` or
   `enable_cloud_armor` — is refused unless `enable_iap = true`: *"Ollama has no authentication of
   its own: a public Gateway (enable_custom_domain/enable_cdn/enable_cloud_armor) would let anyone
   use it. Set enable_iap = true, or keep the default (no Gateway)."*
2. Without a Gateway, `service_type = "LoadBalancer"` is refused unless `service_annotations`
   carries `networking.gke.io/load-balancer-type = "Internal"`, and refused outright with
   `enable_cloud_deploy = true` (Lab 8), because that path renders its own Service manifest.

A refused plan changes nothing. `enable_iap` on its own does nothing: IAP attaches only to a
Gateway backend.

#### Step 1 — See the guard

```hcl
enable_custom_domain = true      # a Gateway, without IAP
```

**Update**. The plan fails with the first message above; the deployment is unchanged. Revert the
field before continuing. *Refusal verified by plan.*

#### Step 2 — (Optional) Publish behind IAP

External setup in the Console:

1. **APIs & Services → OAuth consent screen**: configure it (type *Internal* if your project is in
   an organisation, else *External*), with your support email.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web
   application**. Create it, then edit it and add the authorised redirect URI
   `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (substituting the new
   client ID).
3. Copy the client ID and secret.

```hcl
enable_custom_domain    = true                       # Gateway + nip.io HTTPS certificate
application_domains     = []                         # empty -> <a-b-c-d>.nip.io
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-admin-email>"]
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
iap_support_email       = "<your-admin-email>"
```

**Update** (`enable_custom_domain` is not update-safe). Expect a Gateway `$PREFIX-gateway`, an
HTTPRoute `$PREFIX-route`, a `HealthCheckPolicy` and a `GCPBackendPolicy` in the namespace, a
global IP and Certificate Manager objects `$SERVICE-cert-nipio` / `$SERVICE-cert-map`. While the
Gateway is active, the `LoadBalancer` Service is created as `ClusterIP`, so the internal load
balancer and `ILB_IP` go away — in-VPC callers lose their address (re-read Task 1, step 4 after
reverting).

#### Step 3 — Verify

```bash
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="${GW_IP//./-}.nip.io"
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'  # requestPath /
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"        # PROVISIONING -> ACTIVE
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/api/tags"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

In a browser signed in as an authorised user, `https://$HOST/` shows `Ollama is running`. *IAP on
the Gateway, the `nip.io` certificate and the health-check policy mirroring the liveness probe were
verified on `App_GKE`, Groups 19–20; not re-run on
Ollama.* A fresh Gateway can return `404`/`502` for 5–15 minutes after `PROGRAMMED`, and the
certificate can take 10–60 minutes.

#### Explore further

- **API clients behind IAP** must send an OIDC identity token for the OAuth client
  (`Authorization: Bearer <token>`); ordinary Ollama and OpenAI-compatible clients do not, so IAP
  suits people and service accounts you control, not arbitrary tools. *Code only.*
- `enable_cloud_armor = true` (with IAP) creates and attaches a `$SERVICE-waf-policy`, which also
  enforces `admin_ip_ranges` as an allowlist. *Verified on `App_GKE`, Group 20.*
- `enable_audit_logging = true` turns on data-access audit logs; read them under **Logging → Logs
  Explorer** with `logName:"cloudaudit.googleapis.com%2Fdata_access"`. It records Google API calls,
  not Ollama requests.
- **VPC Service Controls** (`enable_vpc_sc`, `vpc_cidr_ranges`, `vpc_sc_dry_run`,
  `organization_id`) need an organisation and are hidden in RAD-managed projects; in dry-run they
  only log violations. *Verified on `App_GKE`; not re-run on Ollama.*

#### Watch out for

- The IAP accessor role is granted at **project** level, so it also opens other IAP-protected apps
  in the same project to the same people. An empty allowlist is refused at plan time.
- `reserve_static_ip = true` reserves an **external** address. Without a Gateway it would back the
  `LoadBalancer` Service — which must stay internal — so leave it `false` unless you use the
  Gateway. *Code only.*
- `cloud_armor_policy_name` is not applied; the module always creates its own policy.
- Turning the Gateway on and off changes every caller's address. Do it in a lab project, not under
  a client application that has the internal address configured.

#### Revert

```hcl
enable_custom_domain    = false
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
enable_cloud_armor      = false
enable_audit_logging    = false
```

The Gateway, certificate and global IP are deleted and the internal `LoadBalancer` returns with a
new private address — re-read `ILB_IP` (Task 1, step 4). Delete the OAuth client in the Console if
you no longer need it.

---

### Lab 6 — Environment Variables, Secrets & Service Port (Group 6)

> **Objective:** tune Ollama through its own environment variables, inject a secret, change the
> port callers use, and choose the cluster and rollout strategy.

**You will:** set `OLLAMA_NUM_PARALLEL` and `OLLAMA_MAX_LOADED_MODELS` and read them back in the
pod · inject a Secret Manager value · move the Service to port 11434 so callers use Ollama's usual
port · see which strategy the rollout uses.
**Time:** 25 min · **Cost:** none · **Prerequisites / external setup:** create one secret (shown).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Additional environment variables injected into the container. OLLAMA_MODELS, OLLAMA_HOST, and OLLAMA_KEEP_ALIVE are set automatically. (e.g., &#123; OLLAMA_NUM_PARALLEL = "2" }) |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. (e.g., &#123; API_KEY = "ollama-api-key" }) |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_propagation_delay` | `30` | Yes | Seconds to wait after secret creation before proceeding. Valid range: 0–300. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Rotation period for secrets in Secret Manager. (e.g., '2592000s') |
| `enable_auto_password_rotation` | `false` | Yes | Deploy automated password rotation. Not applicable for Ollama. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after password rotation before restarting pods. (e.g., 90) |
| `service_port` | `80` | Yes | Port exposed on the Kubernetes Service (the port clients connect to). Defaults to 80 for standard HTTP applications. Set to match the application's native port when clients must connect on that specific port. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | `primary`, `round-robin`, or `explicit` (requires `gke_cluster_name`; plan-time check). Not shown in the form: this setting has no effect; the platform finds the cluster by itself. |
| `enable_multi_cluster_service` | `false` | Yes | Intended to enable Multi-Cluster Services (MCS) by creating a Kubernetes ServiceExport for the application namespace, allowing the service to be discovered and consumed by other GKE clusters registered in the same GKE Fleet. Requires the GKE Hub Multi-Cluster Services feature to be enabled on the cluster. Not shown in the form: this setting has no effect; the app runs in one cluster. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | Inline-cluster subnet. Inline clusters only; never change after creation. |
| `prereq_subnet_cidr_override` | `""` | **No** | Inline VPC subnet override. Inline only. |
| `prereq_gke_pod_cidr_override` | `""` | **No** | Inline cluster pod range override. Inline only. |
| `prereq_gke_service_cidr_override` | `""` | **No** | Override for the inline GKE cluster's service secondary range CIDR. When empty (default), the foundation derives a unique /20 per deployment from the random deployment ID. Set to the previously-applied value (e.g., '10.8.0.0/20') on existing deployments to avoid GKE cluster replacement. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

**What reaches the container.** `environment_variables` is merged into the Ollama configuration's
own variables, so an entry with the same name **replaces** `OLLAMA_MODELS`, `OLLAMA_HOST` or
`OLLAMA_KEEP_ALIVE` — move `OLLAMA_MODELS` and models are written off the GCS mount. Ollama reads
many more `OLLAMA_*` variables (parallel requests, models kept loaded, context length, request
origins); the module does not set them, so Ollama's own defaults apply. `secret_environment_variables`
maps an environment variable to a Secret Manager secret, synced into the namespace. Ollama itself
needs no secret; the mechanism is there for sidecars or your own jobs. `enable_auto_password_rotation`
has no database password to rotate here. `deployment_strategy` **is** passed to the foundation and
applied, although its description ends by saying it is not referenced; left `null`, it resolves to
`RollingUpdate` because NFS is off.

#### Step 1 — Configure

```bash
printf 'lab-value' | gcloud secrets create lab-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  OLLAMA_NUM_PARALLEL      = "2"     # concurrent requests per loaded model
  OLLAMA_MAX_LOADED_MODELS = "1"     # keep one model in memory at a time
}
secret_environment_variables = { LAB_API_KEY = "lab-api-key" }
service_port                 = 11434 # callers use Ollama's usual port
```

#### Step 2 — Apply

**Update**. The pod template changes, so the Deployment rolls; the Service port changes in place.
~5 minutes.

#### Step 3 — Verify

```bash
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'env | grep -E "^OLLAMA_|^LAB_API_KEY" | sed "s/=.*KEY=.*/=<set>/"'
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.spec.ports[0].port}->{.spec.ports[0].targetPort}{"\n"}'   # 11434->11434
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"\n"}'                                          # RollingUpdate
export API="http://$SERVICE.$NS.svc.cluster.local:11434"
in_cluster "curl -sS $API/api/version"
```

Expect the two new `OLLAMA_*` values alongside the three the module sets, `LAB_API_KEY` present,
the Service on `11434`, and the version answering on the new port. *Plain and secret environment
variables and `service_port` verified on `App_GKE`,
Group 6; not re-run on Ollama.* The internal load balancer follows the Service port, so in-VPC
callers now use `http://$ILB_IP:11434`.

#### Explore further

- Load two models in turn with `OLLAMA_MAX_LOADED_MODELS = "1"` and watch `ollama ps` in the pod
  show only one resident. *Code only.*
- `gke_cluster_selection_mode = "explicit"` with `gke_cluster_name` targets a named cluster when
  Services_GCP created several; `explicit` without a name is refused at plan.
- `deployment_strategy = "Recreate"` stops the old pod before starting the new one, which avoids
  briefly running two 8 vCPU pods during a rollout at the cost of a short outage.

#### Watch out for

- Keep `service_port` and every client's URL in step: changing it breaks every caller configured
  with the old port. The `ollama_cluster_url` output always says `:11434`, which is right **only**
  when `service_port = 11434`; with the default 80 it points at a port the Service does not expose.
- `protect_sensitive_environment_variables = true` moves any `environment_variables` entry whose
  name looks like a credential (`…_API_KEY`, `…_TOKEN`, …) into a Kubernetes Secret. The container
  still sees it; `kubectl describe` no longer prints it.
- `enable_multi_cluster_service` and the `prereq_*` CIDRs apply only to fleets and inline
  clusters respectively; nothing here uses them.

#### Revert

```hcl
environment_variables        = {}
secret_environment_variables = {}
service_port                 = 80
```

Reset `API` to `http://$SERVICE.$NS.svc.cluster.local`. Keep or delete the secret (Task 6).

---

### Lab 7 — Backup & Maintenance (Group 7)

> **Objective:** see why no backup job runs here by default and what a schedule would copy, and
> protect the thing that does hold Ollama's state — the model store.

**You will:** confirm there is no backup CronJob · read what a schedule and an import would do ·
copy the models bucket to an archive bucket and learn how to restore it.
**Time:** 10 min · **Cost:** storage for the copy · **Prerequisites / external setup:** a bucket of
your own to hold the copy, if you make one.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_fs_group` | `0` | Yes | Pod `fsGroup`: Kubernetes makes the volume group-writable for this GID and adds it to every container's groups, so a non-root app can write. |
| `backup_schedule` | `""` | Yes | Cron expression for the backup job. Empty by default: no job. With a schedule, the CronJob `$SERVICE-files-export` copies the models bucket into the backups bucket (see below). |
| `backup_retention_days` | `7` | Yes | Days the backup job keeps its archives. Nothing to remove here: a site with only a bucket has no archive. |
| `enable_backup_import` | `false` | **No** | Restores the copy of the models bucket from the backups bucket, once, before Ollama starts. For a new site only (see below). |
| `backup_source` | `"gcs"` | Yes | Source system for backup import. |
| `backup_format` | `"sql"` | Yes | Format of the backup file. |

**What applies here.** With `database_type = "NONE"` there is no `db-export` CronJob. A site
without a database gets a backup of its files instead, the CronJob `$SERVICE-files-export`, but
only with a schedule: `backup_schedule` is empty on this module, so by default no job is created.
If you set one, the job copies the models bucket into `files/models/` of `gcs-$SERVICE-backups`
(one copy, brought up to date by every run, in which nothing is ever deleted), which about doubles
the storage of the models. There is no archive, so `backup_retention_days` has nothing to remove.
`enable_backup_import = true` is no longer refused at plan: the pod gets a first step,
`files-import`, that copies `files/models/` back into the models bucket, only if that bucket is
empty, and once. It is for a **new** site (deployed with `deploy_application = false`, then the
folder `files/` copied into its backups bucket); on a site whose bucket holds models the step stops
with an error and the new pod does not start. *Read from the foundation's code
(`App_GKE/files_backup.tf`, `import-files-backup.sh`); not run on Ollama.* Ollama's only state is
the model store in `$MODELS_BUCKET`, and every model in it can be pulled again from the registry,
so for most deployments re-pulling **is** the restore. `stateful_fs_group` matters only with the
persistent disk of Lab 17.

#### Step 1 — Check

```bash
kubectl get cronjobs -n "$NS"                              # none: backup_schedule is empty
gcloud storage du -s "gs://$MODELS_BUCKET"                 # what a copy would cost
```

#### Step 2 — Copy the model store (optional)

```bash
gcloud storage cp -r "gs://$MODELS_BUCKET/ollama" "gs://<your-archive-bucket>/ollama-$(date +%Y%m%d)/"
```

To restore, copy the tree back into `gs://$MODELS_BUCKET/ollama/` and restart the pod
(`kubectl rollout restart "$WL" -n "$NS"`); Ollama re-reads its manifests on start. *Code only.*

#### Watch out for

- The models bucket is created with `force_destroy = true`: deleting the deployment deletes every
  model in it. Copy anything you cannot re-pull (for example a model you created with
  `ollama create`) before Task 6.
- The foundation still creates its `gcs-$SERVICE-backups` bucket; nothing writes to it while
  `backup_schedule` is empty.

#### Revert

Nothing to revert. Delete the archive copy when you no longer need it (Task 6).

---

### Lab 8 — CI/CD, Binary Authorization & Quota Values (Group 8)

> **Objective:** switch Binary Authorization on for this app, understand what CI/CD means for a module that builds nothing, and set the ResourceQuota values that Lab 16 enforces.

**You will:** enable Binary Authorization and read back the cluster setting and the project policy · see that the default policy blocks nothing · walk through the CI/CD and Cloud Deploy settings.
**Time:** 20 min for Binary Authorization; +40 min for CI/CD if you have a repo · **Cost:** none for BinAuthz; Cloud Build minutes for CI/CD · **Prerequisites / external setup:** **[External setup required for CI/CD]** a GitHub repository containing a Dockerfile, plus a GitHub Personal Access Token (`repo`, `admin:repo_hook`) or a Cloud Build GitHub App installation. Binary Authorization needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Enable a Cloud Build trigger for automated builds on GitHub pushes. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository. (e.g., 'https://github.com/my-org/my-repo') |
| `github_token` | `""` | Yes | GitHub Personal Access Token for Cloud Build authentication. |
| `github_app_installation_id` | `""` | Yes | Cloud Build GitHub App installation ID. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced Cloud Build trigger configuration. |
| `enable_cloud_deploy` | `false` | **No** | Switch CI/CD to a managed Cloud Deploy pipeline. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Ordered promotion stages for the Cloud Deploy pipeline. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image for Binary Authorization. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the cluster checks them and the project's policy requires attestations. Both are set in Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |
| `quota_cpu_requests` | `"4"` | Yes | Total CPU requests across all pods (empty = no limit). |
| `quota_cpu_limits` | `"4"` | Yes | Total CPU limits; ≥ requests. |
| `quota_memory_requests` | `"4Gi"` | Yes | Total memory requests. **Binary suffix required** — a bare integer means bytes and is rejected at plan time. |
| `quota_memory_limits` | `"8Gi"` | Yes | Total memory limits; ≥ requests. Binary suffix required. |
| `quota_max_pods` | `"20"` | Yes | Max pods (includes Job and CronJob pods). |
| `quota_max_services` | `"10"` | Yes | Max Services. |
| `quota_max_pvcs` | `"5"` | Yes | Max PVCs. |

#### Step 1 — Configure

```hcl
enable_binary_authorization = true
binauthz_evaluation_mode    = "ALWAYS_ALLOW"   # every image runs; nothing is blocked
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

*Binary Authorization verified on `App_GKE`,
Group 8; not re-run on Ollama.* `binauthz_evaluation_mode` sits in Group 12 on this module's form.

#### CI/CD on a module with no build

The wrapper hard-wires `container_image_source = "prebuilt"`: the image is mirrored from Docker
Hub, never built. A Cloud Build trigger (`enable_cicd_trigger`) would build **your** repository's
Dockerfile and roll the Deployment to that image — which only makes sense if you maintain your own
Ollama image (for example with models baked in). *Code only on Ollama; the trigger itself was
verified on `App_GKE`.* `enable_cloud_deploy = true` is refused at plan while the Service is a
`LoadBalancer` (Lab 5's guard), because the Cloud Deploy path renders its own Service manifest
without the Internal annotation; use `service_type = "ClusterIP"` if you need it.

#### The quota values

`quota_cpu_requests`, `quota_cpu_limits`, `quota_memory_requests`, `quota_memory_limits`,
`quota_max_pods`, `quota_max_services` and `quota_max_pvcs` are the ceilings of the namespace
ResourceQuota. They do nothing until `enable_resource_quota = true` (Group 16, Lab 16). **Their
defaults are too small for this module:** the default pod requests 8 vCPU / 16 GiB (Lab 4), above
the default 4 CPU / 4 GiB requests and 4 CPU / 8 GiB limits, so enabling the quota at its defaults
would stop the pod being created. Size them at least twice one pod — a rolling update briefly runs
two — plus the `model-pull` job if you use it:

```hcl
quota_cpu_requests    = "20"
quota_cpu_limits      = "20"
quota_memory_requests = "40Gi"
quota_memory_limits   = "40Gi"
```

Memory values need a binary suffix; a bare number is bytes and is refused at plan.

#### Explore further

- A policy that requires attestations (`REQUIRE_ATTESTATION`, set in `Services_GCP`) refuses every image that has not been signed by each attestor in the policy, rollbacks included. `Services_GCP` has an attestor of its own, so this app's image is refused until that one has signed it too. Only try this in a throwaway project, and check `kubectl get events -n "$NS"` for `image policy webhook` denials.

#### Watch out for

- The Binary Authorization policy is a **project-wide singleton**: tightening it affects every workload in every namespace of the project, not just this app.
- Cloud Deploy without the CI/CD trigger is refused at plan time — releases come only from the pipeline.
- Under Cloud Deploy the base-namespace Service is not created; workloads run in per-stage namespaces, and callers would need new addresses.

#### Revert

```hcl
binauthz_evaluation_mode    = "ALWAYS_ALLOW"
enable_binary_authorization = false
```

---

### Lab 9 — Jobs, Additional Services & Custom SQL (Group 9)

> **Objective:** replace the automatic model pull with your own initialisation job, add a
> scheduled job, spread pods across zones, and see why custom SQL is refused.

**You will:** run a `lab-pull` Job that pulls two models into the GCS store · add a `lab-refresh`
CronJob · turn on topology spread · watch the plan refuse custom SQL scripts.
**Time:** 30 min · **Cost:** low (job pods while they run) · **Prerequisites / external setup:**
none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Run custom SQL scripts from GCS. Not applicable for Ollama. |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket containing SQL scripts. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix within the GCS bucket for SQL scripts. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute SQL scripts as root database user. |
| `initialization_jobs` | `[]` | Yes | Kubernetes jobs to execute once during deployment. Jobs you add run alongside the built-in ones; a job with the same name replaces the built-in one. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | Recurring scheduled tasks deployed as Kubernetes CronJobs. |
| `additional_services` | `[]` | **No** | Additional containers deployed alongside Ollama as separate Kubernetes Deployments with ClusterIP services. (e.g., Qdrant vector database). Removing an entry that has a persistent_volume deletes that disk with its data. |
| `enable_topology_spread` | `false` | Yes | Adds zone and node `topologySpreadConstraints` to the pod spec. |
| `topology_spread_strict` | `false` | Yes | `true` = `DoNotSchedule` (pods can stay Pending); `false` = `ScheduleAnyway`. |

**How jobs work here.** Your own `initialization_jobs` run next to the Ollama configuration's
`model-pull` job (Lab 19); only a job that is itself named `model-pull` replaces it. Each job becomes a Kubernetes Job
`$SERVICE-<name>` in the namespace, running the Ollama image unless you give `image`; a job sees the
models bucket only if it lists `ollama-models` in `mount_gcs_volumes`. As the variable's description
says, on GKE `execute_on_apply` controls whether the apply **waits** for a job, not whether it runs:
the pod is scheduled either way. `needs_db` defaults to `true` but there is no database, so no
Cloud SQL proxy is attached. `cron_jobs` become Kubernetes CronJobs. `additional_services` adds
separate Deployments with ClusterIP Services (for example a vector database beside Ollama).
**Custom SQL** needs a database: `enable_custom_sql_scripts = true` is refused at plan with
*"enable_custom_sql_scripts = true requires database_type to be set to a valid database engine (not
"NONE")."*

#### Step 1 — Configure

```hcl
initialization_jobs = [{
  name              = "lab-pull"
  description       = "Pull two models into the GCS model store"
  command           = ["/bin/sh", "-c"]
  args              = ["ollama serve & P=$!; until ollama list >/dev/null 2>&1; do sleep 2; done; ollama pull qwen2.5:0.5b && ollama pull all-minilm; S=$?; kill $P; exit $S"]
  env_vars          = { OLLAMA_MODELS = "/mnt/gcs/ollama/models", OLLAMA_HOST = "127.0.0.1:11434" }
  mount_gcs_volumes = ["ollama-models"]
  cpu_limit         = "2000m"
  memory_limit      = "4Gi"
  timeout_seconds   = 1800
  needs_db          = false
  needs_secrets     = false
  execute_on_apply  = true      # the apply waits for it
}]
cron_jobs = [{
  name              = "lab-refresh"
  schedule          = "0 3 * * *"     # 03:00 UTC daily: re-pull to pick up updated tags
  command           = ["/bin/sh", "-c"]
  args              = ["ollama serve & P=$!; until ollama list >/dev/null 2>&1; do sleep 2; done; ollama pull qwen2.5:0.5b; S=$?; kill $P; exit $S"]
  env_vars          = { OLLAMA_MODELS = "/mnt/gcs/ollama/models", OLLAMA_HOST = "127.0.0.1:11434" }
  mount_gcs_volumes = ["ollama-models"]
  memory_limit      = "2Gi"
  timeout_seconds   = 1800
}]
enable_topology_spread = true
topology_spread_strict = false    # ScheduleAnyway: never leaves a pod Pending
```

The job scripts use `/bin/sh` (dash in this image) and wait with `ollama list`, because the image
has no `curl` — the two mistakes that broke the module's own job before the 2026-09-14 fix.

#### Step 2 — Apply

**Update**. Creates and waits for `$SERVICE-lab-pull`, creates the CronJob `$SERVICE-lab-refresh`,
and rolls the Deployment with the spread constraints. ~5–10 minutes, most of it the download.

#### Step 3 — Verify

```bash
kubectl get jobs,cronjobs -n "$NS"                                     # lab-pull 1/1, lab-refresh 0 3 * * *
kubectl logs -n "$NS" job/"$SERVICE"-lab-pull --all-containers | tail -5
in_cluster "curl -sS $API/api/tags"                                    # qwen2.5:0.5b and all-minilm
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.topologySpreadConstraints}{"\n"}'
kubectl create job --from=cronjob/"$SERVICE"-lab-refresh lab-refresh-now -n "$NS"   # run the CronJob once now
```

*Initialisation jobs, CronJobs, GCS volume mounts on jobs and topology spread verified on `App_GKE`, Group 9; not re-run on Ollama. Module-supplied
`additional_services` verified on N8N_AI_GKE (2026-11-18 representative run).*

#### Explore further

- Set `enable_custom_sql_scripts = true` and submit: the plan fails with the message above and
  nothing changes.
- Add a Qdrant vector store as an `additional_services` entry and call it from the namespace at
  `http://$SERVICE-<name>:<port>`. *Code only on Ollama.*

#### Watch out for

- `model-pull` exists only while `default_model` is set; your `lab-pull` job does not change that.
- A job without `ollama-models` in `mount_gcs_volumes` pulls into its own ephemeral disk, which
  disappears when the pod ends.
- A job pod is sized separately from the Ollama pod; the `initialization_jobs` defaults
  (4 vCPU / 16 GiB) are large — set `cpu_limit`/`memory_limit` explicitly.

#### Revert

```hcl
initialization_jobs    = []
cron_jobs              = []
enable_topology_spread = false
```

Removing a CronJob deletes it; the models it pulled stay in the bucket.

---

### Lab 11 — Cloud Storage (Group 11)

> **Objective:** read back the models bucket and its GCS Fuse mount, prove a pulled model
> survives a pod replacement, and add a bucket of your own without losing the model store.

**You will:** inspect the models bucket and the pod's `/mnt/gcs` mount · replace the pod and list
the models again · add an `assets` bucket and mount it beside the models mount.
**Time:** 25 min · **Cost:** small (bucket storage; a KMS key version if you try CMEK) ·
**Prerequisites / external setup:** a model pulled (Task 2).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Provision GCS buckets defined in storage_buckets. The models bucket is always created. |
| `storage_buckets` | `[]` | **No** | Additional GCS buckets to provision beyond the Ollama models bucket. |
| `enable_nfs` | `false` | **No** | Provision and mount a shared network folder (NFS). Not required for Ollama (uses GCS). |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path where the NFS volume is mounted. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |
| `gcs_volumes` | `[]` | **No** | Additional GCS buckets to mount as filesystem volumes. The Ollama models bucket is always appended. |
| `manage_storage_kms_iam` | `false` | **No** | Create a CMEK KMS key for GCS encryption. |
| `enable_artifact_registry_cmek` | `false` | **No** | Enable CMEK encryption for Artifact Registry. |

**The model store.** The Ollama configuration declares one bucket, `<tenant-prefix>-models`
(`$MODELS_BUCKET`, `force_destroy = true`, `public_access_prevention = "inherited"`), and one GCS
Fuse volume, `ollama-models`, that mounts it read-write at `/mnt/gcs` with the foundation's default
mount option `implicit-dirs`. `OLLAMA_MODELS` points at `/mnt/gcs/ollama/models`. The bucket is
created only while `create_cloud_storage = true`, although its description says it is always
created — set `false` and the pod still mounts a bucket by name that the module no longer creates.
`enable_nfs` is live (passed to the foundation) but off; Ollama does not need it, and NFS would
also make the rollout `Recreate`. `nfs_mount_path`, `nfs_instance_name` and
`nfs_instance_base_name` matter only with NFS on.

#### Step 1 — Read back and prove persistence

```bash
gcloud storage buckets describe "gs://$MODELS_BUCKET" --format="yaml(name,location,iamConfiguration.publicAccessPrevention)"
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.volumes[*]}{.name} {.csi.driver} {.csi.volumeAttributes.bucketName}{"\n"}{end}'
kubectl exec -n "$NS" "$WL" -c "$APP" -- ollama list
kubectl delete pod -n "$NS" -l app="$APP"          # the Deployment starts a fresh pod
kubectl rollout status "$WL" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$WL" -c "$APP" -- ollama list   # the same models, not pulled again
```

Expect `ollama-models gcsfuse.csi.storage.gke.io <tenant-prefix>-models`, and the model you pulled
in Task 2 listed both before and after the replacement. *GCS Fuse volumes and a write–restart–read
were verified on `App_GKE` and `Odoo_GKE`, Group 11; on this module the 2026-09-14 baseline
recorded a model pulled by a job into the bucket and then listed by the server, which only works
through the shared bucket.*

#### Step 2 — Configure an extra bucket and mount

```hcl
storage_buckets = [{
  name_suffix        = "assets"        # -> gs://gcs-<SERVICE>-assets
  versioning_enabled = true
}]
gcs_volumes = [
  {
    name       = "assets"
    mount_path = "/srv/assets"
  },
]
```

**Update** (`storage_buckets` is not update-safe). A bucket is created and the pod is replaced.

#### Step 3 — Verify

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" --format="yaml(versioning)"
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo hello-gcs > /srv/assets/probe.txt && echo WRITE-OK; df -h /mnt/gcs /srv/assets'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"          # hello-gcs
kubectl exec -n "$NS" "$WL" -c "$APP" -- ollama list            # models still there
```

#### Explore further

- **Why the models mount stays:** your `gcs_volumes` entries are added to the module's own. The name
  `ollama-models` belongs to the module: an entry of yours with that name is ignored, so use another
  name. *Code only — read from `Ollama_GKE/main.tf` and `App_GKE/modules.tf`.*
- `manage_storage_kms_iam = true` puts the module's buckets under a customer-managed key.
  *Verified on `App_GKE`, Group 11.*

#### Watch out for

- `storage_buckets` defaults to `force_destroy = true`: removing an entry deletes the bucket with
  its contents. A `storage_buckets` entry with `name_suffix = "models"` would replace the module's
  models bucket definition.
- A `gcs_volumes` `mount_options` list replaces the defaults; restate `implicit-dirs`.
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a
  Services_GCP foundation, whose shared registry owns its own policy.
- The models bucket is named from the tenant prefix, so it is shared by every Ollama deployment of
  any `application_name` in the same tenant.

#### Revert

```hcl
gcs_volumes            = []
storage_buckets        = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
manage_storage_kms_iam = false
```

The models mount comes from the Ollama configuration and stays.

---

### Lab 12 — Database Backend (Group 12)

> **Objective:** understand Ollama's "no database" configuration and the plan-time guards that
> keep it consistent.

**You will:** confirm nothing database-related exists · watch the plan refuse the database-only
features · find where `binauthz_evaluation_mode` lives.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the generated database password. Not used by Ollama. Valid range: 16–64. WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Install PostgreSQL extensions. Not applicable for Ollama. |
| `postgres_extensions` | `[]` | Yes | List of PostgreSQL extensions to install. Not applicable for Ollama. |
| `enable_mysql_plugins` | `false` | Yes | Install MySQL plugins. Not applicable for Ollama. |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. Not applicable for Ollama. |
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Set to 'NONE' for Ollama — no database is provisioned. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for the Binary Authorization policy. Use 'ALWAYS_ALLOW' (default) for initial setup, 'REQUIRE_ATTESTATION' to enforce signed images, or 'ALWAYS_DENY' for lockdown. Only used when enable_binary_authorization is true. |

**What applies here.** The database engine comes from the Ollama configuration, which sets
`database_type = "NONE"`; the form offers only `NONE`, and the foundation takes the engine from the
module configuration rather than from this field. So there is no Cloud SQL database, user,
password secret, `db-create` job or Cloud SQL proxy, and `database_password_length`,
`enable_postgres_extensions`, `postgres_extensions`, `enable_mysql_plugins` and `mysql_plugins` have
nothing to act on. The foundation's plan-time rules refuse the database-only features while the
engine is `NONE`: `enable_cloudsql_volume`, `enable_custom_sql_scripts` (Lab 9) and
`enable_auto_password_rotation` (Lab 6). `enable_backup_import` is not refused: on a site without
a database it restores the files backup (Lab 7).
`binauthz_evaluation_mode` is the Binary Authorization mode used in Lab 8; it only matters with
`enable_binary_authorization = true`.

#### Step 1 — Check

```bash
kubectl get jobs -n "$NS"                                                    # no $SERVICE-db-create
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.containers[*].name}{"\n"}'   # no cloud-sql-proxy
gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"      # nothing for a DB password
```

#### Step 2 — See a guard

```hcl
enable_auto_password_rotation = true
```

**Update**. The plan fails with *"enable_auto_password_rotation = true requires database_type to be
set to a valid database engine (not "NONE")."* Nothing is changed; revert the field.

*Verified on Homepage_GKE (2026-11-18 representative run), which also runs with no database; the
guards are foundation plan checks.*

#### Watch out for

- The Ollama API stores nothing relational; there is no database to back up, migrate or rotate.
  The model store (Lab 11) is the only state.

---

### Lab 13 — NFS Storage (Group 13)

> **Objective:** see why the NFS volume name has nothing to act on in a module that keeps NFS off.

**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Kubernetes volume name for the mount. |

`nfs_volume_name` names the Kubernetes volume for the NFS mount. It is passed to the foundation, but
NFS is off (`enable_nfs = false`, Lab 11), so there is no NFS volume to name. Ollama keeps its
models in GCS and needs no shared filesystem, and NFS would switch the inferred rollout to
`Recreate`. If you do turn NFS on for a sidecar or job, mount it somewhere other than `/mnt/gcs`,
and do not point `OLLAMA_MODELS` at it without proving persistence with a write–restart–read.
*NFS mounts were verified on `App_GKE`, Group 13;
not re-run on Ollama.*

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.volumes[*]}{.name}{"\n"}{end}'   # no nfs-data-volume
```

---

### Lab 14 — Observability (Group 14)

> **Objective:** read and tune the probes that decide when the Ollama pod is started, alive and
> ready, see why an uptime check cannot exist on a private service, and add a metric alert.

**You will:** read the live probes · lengthen the startup probe for a slow node · add a custom
alert policy · confirm the uptime check is not created.
**Time:** 20 min · **Cost:** small · **Prerequisites / external setup:** Lab 2's `support_users`
if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `max_images_to_retain` | `7` | Yes | Image retention guard — only for a module-created registry; no effect on the shared Services_GCP registry. |
| `delete_untagged_images` | `true` | Yes | Same scope as above. |
| `image_retention_days` | `30` | Yes | Same scope as above. |
| `startup_probe_config` | see `variables.tf` | Yes | GKE startup probe. Ollama needs a longer initial delay when loading a model from GCS. |
| `health_check_config` | see `variables.tf` | Yes | GKE liveness probe configuration. |
| `uptime_check_config` | see `variables.tf` | **No** | Google Cloud Monitoring uptime check configuration. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Startup probe forwarded to Ollama_Common config. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe forwarded to Ollama_Common config. |

**Which probe variables are live.** `startup_probe` and `liveness_probe` are handed to the Ollama
configuration, and the foundation builds the pod's startup, liveness **and readiness** probes from
them — the liveness one also drives the Gateway health check if you add a Gateway (Lab 5). Both
default to HTTP `GET /` on port 11434, which Ollama answers with `Ollama is running` as soon as the
server is up: startup 30 s initial delay, 15 s period, 20 failures (up to about 5½ minutes);
liveness 60 s delay, 30 s period, 3 failures. `startup_probe_config` and `health_check_config` are
passed on but the foundation does not read them. The image-retention settings apply only to a
registry the module creates, not to the shared Services_GCP registry.

#### Step 1 — Configure

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"
  initial_delay_seconds = 30
  timeout_seconds       = 5
  period_seconds        = 15
  failure_threshold     = 40      # up to ~10 min, for a slow node or image pull
}
alert_policies = [{
  name               = "lab-memory-limit"
  metric_type        = "kubernetes.io/container/memory/limit_utilization"   # a GAUGE metric
  comparison         = "COMPARISON_GT"
  threshold_value    = 0.9
  duration_seconds   = 300
  aggregation_period = "60s"
}]
```

#### Step 2 — Apply

**Update**. The pod template changes (a rollout) and an alert policy is created. ~5–8 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].startupProbe}{"\n"}{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}'
# startup: httpGet / port 11434, failureThreshold 40; liveness/readiness: httpGet /, period 30
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-memory-limit" \
  --format="table(displayName,enabled)"
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE"   # nothing
in_cluster "curl -s -o /dev/null -w '%{http_code}\n' $API/"                                  # 200
```

*Probes built from `liveness_probe`/`startup_probe`, and custom alert policies, verified on
`App_GKE`, Group 14; not re-run on Ollama.* The
last command calls the probe path the way kubelet does, without following redirects; it must be a
literal 200 for a Gateway health check.

#### Explore further

- **No uptime check here.** `uptime_check_config` creates a check only for a publicly reachable
  host — a Gateway, a custom domain, or an external `LoadBalancer`. Ollama's internal address is
  none of these, so setting `enabled = true` creates nothing (*code only*). Watch the alert above,
  pod restarts and the HPA instead.
- Break the liveness probe on purpose (`path = "/nope"`): Ollama returns 404, kubelet restarts the
  container every `failure_threshold × period_seconds`, and `kubectl get pods` shows restarts
  climbing. Revert promptly.

#### Watch out for

- Generation is CPU-bound: a long request can make a probe time out if the pod is saturated.
  Keep the liveness `timeout_seconds` generous rather than shortening it.
- Keys not declared on an object variable are dropped without an error. Check spelling.

#### Revert

```hcl
startup_probe = {
  enabled               = true
  type                  = "HTTP"
  path                  = "/"
  initial_delay_seconds = 30
  timeout_seconds       = 5
  period_seconds        = 15
  failure_threshold     = 20
}
alert_policies = []
```

---

### Lab 16 — Cluster, Namespace & Reliability (Group 16)

> **Objective:** choose where Ollama runs, keep it available through node maintenance, fence the
> namespace, and cap what it may consume.

**You will:** read back the PodDisruptionBudget · switch on network segmentation and prove callers
still get through · enable a ResourceQuota sized for an 8 vCPU pod · see which settings in this
group do nothing here.
**Time:** 30 min · **Cost:** none · **Prerequisites / external setup:** service mesh needs Cloud
Service Mesh on the cluster and is not available in RAD-managed projects.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `gke_cluster_name` | `""` | **No** | Name of an existing GKE Autopilot cluster. Leave empty to use the Services_GCP-managed cluster. |
| `namespace_name` | `""` | **No** | Kubernetes namespace for the Ollama deployment. Leave empty to auto-generate from the application name. (e.g., 'ai-services'). An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `enable_pod_disruption_budget` | `true` | Yes | Create a PodDisruptionBudget to maintain availability during node upgrades. |
| `pdb_min_available` | `1` | Yes | Minimum pods that must remain available during voluntary disruptions. (e.g., 1) |
| `enable_network_segmentation` | `false` | **No** | Apply Kubernetes NetworkPolicies to restrict pod-to-pod traffic. |
| `configure_service_mesh` | `false` | **No** | Configure Anthos Service Mesh (Istio) for traffic management and mTLS. |
| `network_tags` | `[]` | Yes | GCP network tags applied to GKE nodes for firewall rule matching. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `deployment_timeout` | `1800` | Yes | Seconds to wait for the Kubernetes Deployment to become ready. (e.g., 600) |
| `enable_resource_quota` | `false` | **No** | Apply Kubernetes ResourceQuota to the namespace. |
| `sql_instance_name` | `""` | **No** | Use a specific Cloud SQL instance instead of discovering the Services_GCP one. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for an inline instance (standalone only). |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What applies here.** `gke_cluster_name` and `namespace_name` choose the cluster and namespace (set
them only on a **new** deployment; changing them later moves everything). The PodDisruptionBudget
is on by default with `pdb_min_available = 1`. `enable_network_segmentation` adds a NetworkPolicy:
it admits traffic from the same namespace, Google's load-balancer and health-check ranges, and —
because the Service is a `LoadBalancer`, which preserves client addresses — any source on the
container port; it allows egress to DNS, to HTTPS anywhere (so model pulls still work) and to pods.
`enable_resource_quota` enforces the `quota_*` values set in Lab 8. `deployment_timeout` (1800 s
here) is how long the apply waits for the Deployment to become ready — generous because the first
node for an 8 vCPU pod takes a while. `network_tags` reaches nothing on the cluster (the foundation
computes it and never applies it). `sql_instance_name`, `sql_instance_base_name` and the five
`db_*_env_var_name` aliases have no database to point at.

#### Step 1 — Configure

```hcl
enable_network_segmentation = true
enable_resource_quota       = true
quota_cpu_requests          = "20"     # from Lab 8: at least two 8 vCPU pods plus a job
quota_cpu_limits            = "20"
quota_memory_requests       = "40Gi"
quota_memory_limits         = "40Gi"
```

#### Step 2 — Apply

**Update** (both toggles warn: not update-safe). A NetworkPolicy and a ResourceQuota are created.
~5 minutes.

#### Step 3 — Verify

```bash
kubectl get pdb -n "$NS"                                           # MIN AVAILABLE 1
kubectl get networkpolicy,resourcequota -n "$NS"
kubectl describe resourcequota -n "$NS" | head -20                 # used vs hard
in_cluster "curl -sS $API/api/version"                             # same-namespace caller still works
kubectl run "lab-other-$RANDOM" -n default --rm -i --restart=Never --quiet \
  --image=curlimages/curl:8.10.1 --command -- curl -sS "$API/api/version"   # another namespace still works
kubectl exec -n "$NS" "$WL" -c "$APP" -- ollama pull all-minilm    # egress to the model registry still works
```

*NetworkPolicy, PodDisruptionBudget and ResourceQuota verified on `App_GKE`, Group 16; not re-run on Ollama.* That callers
from other namespaces still get through follows from the policy's `LoadBalancer` rule and is
*code only* here.

#### Explore further

- Set `quota_cpu_requests = "4"` (the default) with the quota on: the next pod cannot be admitted,
  because one Ollama pod requests 8. `kubectl get events -n "$NS"` shows `exceeded quota`. Revert
  promptly.
- With `max_instance_count = 2` (Lab 4) and `pdb_min_available = 1`, a node drain moves one pod at
  a time.

#### Watch out for

- **Size the quota for a rollout.** A rolling update briefly runs two pods; a quota that fits one
  pod deadlocks the update.
- A NetworkPolicy blocks egress that is not DNS, HTTPS or in-cluster. A sidecar that calls a
  service on another port would be cut off.
- `configure_service_mesh = true` in a RAD-managed project fails at apply with
  `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Revert

```hcl
enable_network_segmentation = false
enable_resource_quota       = false
```

---

### Lab 17 — StatefulSet / PVC (Group 17)

> **Objective:** keep models on a per-pod persistent disk instead of GCS, and **prove** where
> Ollama really writes.

**You will:** convert the Deployment to a StatefulSet with a PVC · point `OLLAMA_MODELS` at it ·
pull a model, replace the pod, and list it again from the disk.
**Time:** 35 min · **Cost:** one persistent disk per replica (kept until you delete it) ·
**Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Provision a PersistentVolumeClaim for local model storage. Not required when using GCS Fuse. |
| `stateful_pvc_size` | `"50Gi"` | Yes | PVC size. Only used when stateful_pvc_enabled = true. (e.g., '50Gi') |
| `stateful_pvc_mount_path` | `"/mnt/data"` | **No** | Filesystem path for the PVC inside the container. (e.g., '/mnt/data') |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass for the PVC. (e.g., 'standard-rwo') |
| `stateful_headless_service` | `null` | **No** | Create a headless service for the StatefulSet. |
| `stateful_pod_management_policy` | `null` | Yes | StatefulSet pod management policy. Use 'Parallel' for faster scale operations. |
| `stateful_update_strategy` | `null` | Yes | StatefulSet update strategy. (e.g., 'RollingUpdate') |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

**What the PVC does — and does not do — on its own.** `stateful_pvc_enabled = true` switches the
workload to a StatefulSet (with `workload_type` left `null`) and mounts a disk at
`stateful_pvc_mount_path` (default `/mnt/data`). But `OLLAMA_MODELS` still points at
`/mnt/gcs/ollama/models` on the GCS mount, so **with the PVC alone, Ollama never writes to it** —
the disk is provisioned, mounted and empty, although the variable's description presents it as
model storage. You must also move `OLLAMA_MODELS` onto the disk (*code only — read from
`Ollama_Common/main.tf`*). A local disk loads models faster than GCS Fuse, but each replica has its
own copy and its own downloads. `backup_file` names the archive a restore reads (Lab 7); with the
disk of this lab that is `backups/backup-<time>.tar.gz`, written by the backup job when a schedule
is set.

#### Step 1 — Configure

```hcl
stateful_pvc_enabled       = true
stateful_pvc_size          = "50Gi"
stateful_pvc_mount_path    = "/mnt/data"
stateful_pvc_storage_class = "rad-hdd-rwo"        # HDD: keeps the small SSD_TOTAL_GB quota free
environment_variables      = { OLLAMA_MODELS = "/mnt/data/models" }   # make Ollama use the disk
```

#### Step 2 — Apply

The form warns: `stateful_pvc_enabled` is not update-safe. The Deployment `$SERVICE` is
**destroyed** and a StatefulSet `$SERVICE` is created, so expect a short outage. ~10 minutes. Then:

```bash
export WL="sts/$SERVICE"
```

#### Step 3 — Verify

```bash
kubectl get sts,pvc -n "$NS"                                          # sts/$SERVICE 1/1; a Bound 50Gi rad-hdd-rwo PVC
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- sh -c 'echo $OLLAMA_MODELS; df -h /mnt/data /mnt/gcs'
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ollama pull qwen2.5:0.5b
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- du -sh /mnt/data/models           # the model is on the disk
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=600s
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- ollama list                       # still listed
```

*StatefulSet conversion and a PVC write–restart–read verified on `App_GKE`, Group 17; not re-run on Ollama.* Models pulled
earlier into GCS are **not** visible now — they are still in `$MODELS_BUCKET`, on a path Ollama no
longer reads.

#### Explore further

- Skip the `environment_variables` line and repeat: `du` shows the disk empty and the models in the
  bucket — the configuration that looks persistent but does nothing.
- Raise `min_instance_count` to 2: a second pod `$SERVICE-1` gets its **own** PVC and has none of
  the first pod's models until it pulls them.

#### Watch out for

- `stateful_pvc_mount_path` must not equal `/mnt/gcs` (two volumes at one path are refused at plan).
- Changing `stateful_pvc_storage_class` later affects only new PVCs.
- Scaling to zero **keeps** PVCs and their quota.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a
  provider bug). The change has usually landed: run **Update** again unchanged.

#### Revert

```hcl
stateful_pvc_enabled       = null
stateful_pvc_size          = "50Gi"
stateful_pvc_mount_path    = "/mnt/data"
stateful_pvc_storage_class = "standard-rwo"
environment_variables      = {}
```

The StatefulSet is replaced by a Deployment (`export WL="deploy/$SERVICE"`) and Ollama reads the
GCS store again. **PVCs are not deleted with the StatefulSet** — remove them to stop paying:
`kubectl delete pvc -n "$NS" --all` (only if nothing else in the namespace uses one).

---

### Lab 19 — Module settings (Group 19)

> **Objective:** pull a model during the apply with `default_model`, give the job enough time, and
> prove the model reached the bucket and the server.

**You will:** set `default_model` and watch the `model-pull` Job run during the apply · read its
log and the bucket back · run one inference against the pulled model.
**Time:** 20–40 min, depending on the model size · **Cost:** small (bucket storage; the job pod
while it downloads) · **Prerequisites / external setup:** none — the job downloads from the Ollama
model registry over the internet.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `default_model` | `""` | Yes | Ollama model to pull on first deployment. Stored in GCS. Leave empty to skip auto-pull. (e.g., 'llama3.2:3b', 'mistral', 'phi3:mini') |
| `model_pull_timeout_seconds` | `3600` | Yes | Timeout in seconds for the model-pull init job. Large models can take 20–30 minutes. Valid range: 300–7200. (e.g., 3600) |
| `network_name` | `""` | Yes | VPC to use; required only when several Services_GCP networks exist. |
| `gateway_backend_stage` | `"dev"` | Yes | Cloud Deploy stage whose Service the Gateway HTTPRoute targets. Only one stage is served by the Gateway at a time. Default 'dev' is the stage Terraform always provisions on first apply, so the Gateway has a backend immediately. Switch to 'staging' or 'prod' once Cloud Deploy has promoted to that stage. Ignored when enable_cloud_deploy is false. (e.g., 'dev', 'staging', 'prod') |

**What these settings do.** With `default_model` non-empty (and `initialization_jobs` empty — a
custom list replaces this job, Lab 9), the Ollama configuration adds a Kubernetes Job
`$SERVICE-model-pull` with `execute_on_apply = true`, so the apply **waits** for it, for up to
`model_pull_timeout_seconds` (300–7200, checked at plan time), and fails if it does not complete.
The job runs the module's `model-pull.sh` in the Ollama image: it starts `ollama serve` in the
background, waits until `ollama list` answers, runs `ollama pull <default_model>` into
`/mnt/gcs/ollama/models` on the `ollama-models` mount, and stops the server. It is sized like the
pod (`container_resources` limits) and retried up to three times. `network_name` selects the VPC
only when several Services_GCP networks exist. `gateway_backend_stage` matters only with Cloud
Deploy and a Gateway, neither of which this module uses by default.

#### Step 1 — Configure

```hcl
default_model              = "qwen2.5:0.5b"   # about 400 MB — quick to pull on CPU
model_pull_timeout_seconds = 1200
```

#### Step 2 — Apply

**Update**. Creates `$SERVICE-model-pull` and waits for it. A small model takes a minute or two
once the pod has a node; a 7B model several minutes or more.

#### Step 3 — Verify

```bash
kubectl get job "$SERVICE-model-pull" -n "$NS"                   # COMPLETIONS 1/1
kubectl logs -n "$NS" job/"$SERVICE"-model-pull --all-containers \
  | grep -E "Ollama is ready|Pulling model|Pull complete|Done|ERROR"
gcloud storage ls "gs://$MODELS_BUCKET/ollama/models/manifests/registry.ollama.ai/library/"
in_cluster "curl -sS $API/api/tags; echo; curl -sS $API/api/generate -d '{\"model\":\"qwen2.5:0.5b\",\"prompt\":\"Say OK\",\"stream\":false}'"
```

Expect the Job `1/1`; `Ollama is ready (attempt N)`, `Pulling model: qwen2.5:0.5b`,
`Pull complete. Stopping server...` and `Done.` in the log; a `qwen2.5` manifest directory in the
bucket; and the model in `/api/tags` with a generation answering. *Verified on this GKE variant in
the 2026-09-14 baseline: the job `Complete 1/1` in 48 s,
`/api/tags` listing `qwen2.5:0.5b`, and `POST /api/generate` returning 200 with
`"done_reason":"stop"`.*

#### Explore further

- Pull a model larger than the pod's memory: the **pull** succeeds (it only downloads), but a
  generation fails or the pod is OOM-killed. Pulling and serving are sized separately in your head,
  even though the job and the pod share one size here.
- Set `model_pull_timeout_seconds = 300` with a multi-gigabyte model: the apply stops waiting after
  five minutes and fails, while the Job may keep running in the cluster. *Code only.*

#### Watch out for

- **The job is re-created whenever its definition changes** — a new `default_model`, timeout or
  size. Re-pulling a model already in the store is fast (only missing layers download).
- `default_model` pulls **one** model. For several, use `initialization_jobs` (Lab 9).
- With the default 8 vCPU / 16 GiB the job pod needs as large a node as the server pod; on a
  quota-tight project it can wait for capacity, which counts against the timeout.
- Before the round-171 fix this job failed every time (dash rejected `set -o pipefail`, and the
  image has no `curl`). If you copy the script into your own job, keep it POSIX `sh` and probe
  readiness with `ollama list`.

#### Revert

```hcl
default_model              = ""
model_pull_timeout_seconds = 3600
```

The Job is removed; the pulled model stays in the bucket (delete it with `/api/delete`, Task 3).

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workload** — controller, pods, autoscaler, disruption budget and volumes:

   ```bash
   kubectl get deploy,sts,pods,hpa,pdb,pvc,svc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory; high memory while a model is loaded
   ```

2. **Scale and size** by changing `min_instance_count` / `max_instance_count` and the resources and
   clicking **Update** — the module owns the workload spec and the HPA, so a manual `kubectl scale`
   is overridden. See Lab 4 for why each pod requests its full limit.

3. **Update Ollama** by changing `application_version` via **Update**; the new tag is mirrored
   (no build) and the pod is replaced against the same model store. See Lab 3.

4. **Manage models** from inside the cluster or the VPC:

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- ollama list                       # list
   kubectl exec -n "$NS" "$WL" -c "$APP" -- ollama pull <name:tag>            # add
   kubectl exec -n "$NS" "$WL" -c "$APP" -- ollama rm <name:tag>              # remove
   gcloud storage du -s "gs://$MODELS_BUCKET"                                 # store size
   ```

   Or let the module pull one model during the apply (`default_model`, Lab 19).

5. **Point your applications at it.** Callers in the cluster use
   `http://<service>.<namespace>.svc.cluster.local` on `service_port` (80 by default); callers
   elsewhere in the VPC use the `api_url` output, `http://<internal-ip>`. Add `/v1` for Ollama's
   OpenAI-compatible API. The `ollama_cluster_url` output appends `:11434`, which is correct only if
   you set `service_port = 11434` (Lab 6).

6. **Restart pods** after changing a secret or to pick up a re-mirrored `latest`:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=900s
   ```

7. **Free shared capacity.** An 8 vCPU pod holds a large share of the project's CPU quota. When you
   are not using it, park it with `kubectl scale "$WL" -n "$NS" --replicas=0` and bring it back with
   `--replicas=1`. A parked pod costs nothing; the models stay in the bucket. Note that the next
   **Update** does not necessarily restore the replica count — scale it back yourself.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50      # one [GIN] line per API request, plus model loads
   kubectl logs -n "$NS" job/"$SERVICE"-model-pull --all-containers   # if default_model is set
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   resource.labels.container_name="ollama"
   ```

2. **Monitoring** — with `support_users` set (Lab 2), open the GKE dashboard named after the
   display name, and review **Alerting → Policies** (CPU and memory utilisation, plus any
   `alert_policies`). Memory stays high while a model is loaded (`OLLAMA_KEEP_ALIVE=24h`). There is
   no uptime check on the private Service (Lab 14).

3. **Load balancer view** — **Network services → Load balancing** lists the internal passthrough
   load balancer with its backend health.

---

## Task 5 — Troubleshoot & debug [Manual]

- **A caller gets a timeout or connection refused:** it is outside the VPC (the address is
  private), in another region without global access (Lab 4), or using port 11434 against the
  default `service_port = 80`. Test from inside first: `in_cluster "curl -sS $API/api/version"`.
- **The plan is refused with "puts Ollama on the internet unauthenticated" or "would let anyone use
  it":** that is the guard in `validation.tf` (Lab 5). Keep the Internal annotation, use
  `ClusterIP`, or add IAP with a Gateway.
- **Pod `Pending`:** `kubectl describe pod` events show the reason — `Insufficient cpu/memory`
  while Autopilot finds a node for an 8 vCPU / 16 GiB pod (wait), `FailedScaleUp` (CPU quota —
  lower the limits, Lab 4), or `exceeded quota` (Lab 16).
- **Pod not Ready / restarting:**

  ```bash
  kubectl describe pod -n "$NS" <pod>
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `reason: OOMKilled` means the model does not fit in memory; `exitCode 137` with `reason: Error` is
  a probe kill. The probes call `GET /` on 11434, which Ollama answers as soon as it starts.
- **`ollama list` empty after a restart:** check the pod still mounts `/mnt/gcs`
  (`kubectl exec … df -h /mnt/gcs`). An `OLLAMA_MODELS` override moves the store (Labs 6, 17).
- **`model-pull` failed or the apply timed out waiting for it:**
  `kubectl logs -n "$NS" job/"$SERVICE"-model-pull --all-containers`.
  `ERROR: Ollama failed to start after 30 attempts` means the local server never answered; a
  registry error usually means a misspelt model name or tag; a timeout means raise
  `model_pull_timeout_seconds`.
- **Very slow first answer:** the model is loading from GCS into memory. Later requests are faster
  while the model stays loaded.
- **Image mirror failed:** a non-existent `application_version` tag; read **Cloud Build → History**.
- **StatefulSet update fails with "Missing Resource Identity After Update":** a provider bug. Run
  **Update** again unchanged.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). Delete removes everything the module created — the namespace and workload, the internal load balancer, Jobs, the buckets **including the models bucket and every model in it** (`force_destroy = true`), any Gateway, certificate and static IP, and monitoring objects. Resources owned by **Services_GCP** (the VPC, GKE cluster, registry) are managed separately and are not removed here.

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 6 | Secret `lab-api-key` (created outside the module) | `gcloud secrets delete lab-api-key --project="$PROJECT"` |
| Lab 7 | A copy of the model store in your archive bucket | `gcloud storage rm -r "gs://<your-archive-bucket>/ollama-…"` |
| Lab 17 | PersistentVolumeClaims (and their disks) if you reverted the StatefulSet before deleting | `kubectl get pvc -A`; delete them, then check `gcloud compute disks list` |
| Lab 11 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; unused keys cost little |
| Lab 5 | OAuth client and consent screen; DNS records for your own domain | **APIs & Services → Credentials**; your DNS provider |
| Lab 8 | Binary Authorization attestor, note and signing key; project policy | Shared with other apps — leave unless the project is yours alone |

After deletion, confirm:

```bash
kubectl get ns "$NS"                                                                    # NotFound
gcloud storage buckets list --project="$PROJECT" --filter="name~${PREFIX}" --format="value(name)"   # no models bucket
gcloud compute forwarding-rules list --project="$PROJECT" | grep -i internal            # no leftover rule for this Service
```

If another Ollama or app deployment shares the tenant, check before deleting: the models bucket is
tenant-scoped (Lab 11).

---

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them. The wrapper hard-wires
`container_image_source = "prebuilt"`, `enable_image_mirroring = true` and Redis off, so the
image, mirroring, build and Redis rows below are **inert** whatever their descriptions say; so are
`backup_uri`, `application_database_*`, `explicit_secret_values`, `scripts_dir`,
`job_execution_wait_timeout`, `extra_service_ports`, `prereq_gke_master_cidr_override` and
`job_active_deadline_seconds`, which are declared but not passed to the foundation.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | Describes the module's purpose. |
| `module_documentation` | see `variables.tf` | **No** | URL to the module documentation. |
| `module_dependency` | `["Services_GCP"]` | **No** | Modules that must be deployed before this one. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | GCP services enabled or consumed by this module. |
| `credit_cost` | `300` | **No** | Platform credits consumed when this module is deployed. |
| `require_credit_purchases` | `false` | **No** | Enforce a credit balance check before deployment. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Service account email used by Terraform to create resources. (e.g., `rad-module-creator@<your-project-id>.iam.gserviceaccount.com`) |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts (discovery scripts, image mirroring, NFS setup, etc.). Required for cross-project deployments where the Terraform runner does not have direct project permissions. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `enable_image_mirroring` | `true` | Yes | **Inert.** The wrapper always mirrors. |
| `container_image_source` | `"prebuilt"` | Yes | **Inert.** The wrapper always passes `prebuilt`. |
| `container_build_config` | see `variables.tf` | Yes | **Inert** (no build). |
| `backup_uri` | `""` | **No** | Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `application_database_name` | `"gkeappdb"` | Yes | **Inert.** No database. |
| `application_database_user` | `"gkeappuser"` | Yes | **Inert.** No database. |
| `enable_redis` | `false` | Yes | **Inert.** The wrapper passes `false`. |
| `redis_host` | `""` | Yes | **Inert** (Redis is hard-wired off). |
| `redis_port` | `"6379"` | Yes | **Inert** (Redis is hard-wired off). |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |
| `explicit_secret_values` | `{}` | Yes | Raw secret values provided directly by a wrapper module. Keys must match entries in secret_environment_variables. When provided, the module skips the plan-time Secret Manager data source lookup for these keys, allowing the first apply to succeed before the secrets exist in Secret Manager. Leave empty when deploying standalone. |
| `scripts_dir` | `""` | Yes | Path to the directory containing initialisation and utility scripts. Defaults to the module's built-in scripts directory when left blank. Override when providing custom scripts from a wrapper module. |
| `job_execution_wait_timeout` | `900` | Yes | **Inert** (not passed on). On GKE the `model-pull` wait is bounded by `model_pull_timeout_seconds` (Lab 19). |
| `extra_service_ports` | `[]` | Yes | **Inert** (not passed on). |
| `prereq_gke_master_cidr_override` | `""` | **No** | Inline cluster control-plane `/28`. Inline only. |
| `job_active_deadline_seconds` | `3600` | Yes | **Inert** (not passed on). |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Rename what operators see, pin `application_version` to an exact Ollama release, and understand which identity fields are immutable |
| Lab 4 — Runtime, Scaling & Service Exposure | Size the pod for the model you serve, scale it with the HPA, and read back how the internal load balancer exposes it |
| Lab 5 — Access: IAP, Gateway, Cloud Armor & VPC-SC | See the guard that keeps the unauthenticated API off the internet, and what a Gateway with IAP would take; turn on audit logging and request a VPC-SC perimeter |
| Lab 6 — Environment Variables, Secrets & Service Port | Inject plain and Secret Manager environment variables, tune Ollama through its own variables, and change the port callers use |
| Lab 7 — Backup & Maintenance | See why no backup job runs by default, what a schedule would copy, and how to protect the model store yourself |
| Lab 8 — CI/CD, Binary Authorization & Quota Values | Turn on Binary Authorization for the cluster; understand CI/CD for a module with no build; set the ResourceQuota values Lab 16 enforces |
| Lab 9 — Jobs, Additional Services & Custom SQL | Add a job of your own that pulls a model, add a CronJob, spread pods across zones, and see why custom SQL is refused |
| Lab 11 — Cloud Storage | Read back the models bucket and its GCS Fuse mount, prove a model survives a pod replacement, and learn why adding a GCS volume drops the models mount |
| Lab 12 — Database Backend | Understand Ollama's "no database" configuration and the plan-time guards that keep it consistent |
| Lab 13 — NFS Storage | See why the NFS volume name has nothing to act on in a module that keeps NFS off |
| Lab 14 — Observability | Read and tune Ollama's probes, see why the uptime check cannot exist on an internal service, and add a custom alert |
| Lab 16 — Cluster, Namespace & Reliability | Choose the cluster and namespace, add a PodDisruptionBudget, a NetworkPolicy and a ResourceQuota, and see which DB aliases do nothing |
| Lab 17 — StatefulSet / PVC | Keep models on a per-pod persistent disk instead of GCS, and **prove** where Ollama really writes |
| Lab 19 — Module settings | Pull a model during the apply with `default_model`, size the job's timeout, and prove the model reached the bucket |
