---
title: "VictoriaMetrics on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy VictoriaMetrics on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# VictoriaMetrics on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/VictoriaMetrics_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 30–40 minutes, most of it waiting for the first
deploy; each feature lab 5–35 minutes; every lab end to end about 6 hours.

VictoriaMetrics is a fast, Prometheus-compatible time-series database: it ingests metrics over the
Prometheus remote-write, import and other protocols, and answers PromQL/MetricsQL queries (Grafana
uses it as a Prometheus data source). The **VictoriaMetrics on GKE Autopilot** module deploys the
single-node server as a one-replica **StatefulSet** on the shared GKE Autopilot cluster. It is a
thin wrapper: the VictoriaMetrics-specific pieces come from the shared VictoriaMetrics application
configuration —

- a custom image built from `victoriametrics/victoria-metrics` (`v1.148.0` whenever
  `application_version` is `latest`). VictoriaMetrics takes its configuration only from
  command-line flags, so the image's entrypoint fixes them:
  `-storageDataPath=/victoria-metrics-data`, `-httpListenAddr=:8428` and `-retentionPeriod=12`
  (twelve months);
- port **8428** for everything — ingestion, queries, `/health` and its own `/metrics`;
- **no database, no secrets and no init jobs**, and Redis pinned off.

**Where the data lives.** The time-series database is on a **20 GiB block PVC** (`rad-hdd-rwo`, an
HDD persistent disk) mounted at `/victoria-metrics-data` — the same path the entrypoint hard-codes.
That is the storage the repository's locking rules call for: VictoriaMetrics keeps a lock file and
memory-mapped files in its data directory for the life of the process, which network storage (GCS
FUSE, NFS) does not support reliably. With one replica and a StatefulSet, the old pod has stopped
and released the disk before the new one starts.

**It is private by default.** VictoriaMetrics has no authentication of its own: anyone who can
reach port 8428 can write, query and delete series. The module therefore exposes it on an
**internal** LoadBalancer (an RFC1918 address reachable from the VPC — other GKE workloads, or
Cloud Run over Direct VPC egress — never from the internet), reserves no public IP and creates no
Gateway. Its own plan-time guards refuse a public Gateway without IAP and a LoadBalancer without
the `Internal` annotation. You reach it from your workstation with `kubectl port-forward`.

This lab is about operating the **GKE module and the Google Cloud platform**, not about building
dashboards. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it, including a
  write–query round trip. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Three groups (Redis, database, custom SQL) have
  nothing to act on for VictoriaMetrics; their labs are short and say so.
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
| Task 1 | 1 | Deploy VictoriaMetrics with defaults, reach it privately, write a sample and query it back, and find every resource it created | 30–40 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Pin `application_version`, rename what operators see, and see which identity field changes nothing | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size VictoriaMetrics' CPU and memory, see why it stays at one replica, and keep its LoadBalancer internal | 30 min | Yes (more pods) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Deliver plain and secret environment variables to the pod — and see why VictoriaMetrics, which reads only flags, ignores them | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Choose the Service type and workload controller safely, and isolate the namespace with a NetworkPolicy | 30 min | No | Service mesh needs ASM (not available in RAD-managed projects) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Inspect the block disk the time-series database lives on and **prove** data survives a pod replacement | 30 min | Already in the baseline (20 GiB disk) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See the PodDisruptionBudget and spread settings, and why a second VictoriaMetrics replica is a second, separate database | 20 min | Yes (a second pod) | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Read VictoriaMetrics' probes (`liveness_probe` is the live one), and add a metric-based alert | 25 min | Small (uptime check) | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Add a scheduled CronJob that checks VictoriaMetrics from inside the cluster, plus an ordered Job chain | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Mount the shared NFS share — and see why the time-series database must never move onto it | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root app user, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 15](#lab-15--redis-cache-group-15) | 15 | See that Redis is pinned off for VictoriaMetrics and what the remaining field does | 5 min | No | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | See that VictoriaMetrics has no SQL database and which fields in this group therefore do nothing | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See how the disk is backed up without a database, and take a disk snapshot of your own | 20 min | A disk snapshot | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | See that custom SQL scripts have no database to run against | 5 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Understand why there is no public address, and what turning on the Gateway requires | 20 min | Only if you enable the Gateway | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Put VictoriaMetrics behind a Gateway with Google sign-in — the only public exposure the module allows | 30 min | Small | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | See that Cloud Armor and CDN also require IAP here, and what the WAF adds in front of it | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy VictoriaMetrics on GKE Autopilot from the RAD platform and find every resource the module
  created.
- Reach a private, unauthenticated service safely with `kubectl port-forward`, write a metric and
  query it back.
- Explain where the time-series data lives — a block PVC at `/victoria-metrics-data` — and prove it
  survives a pod replacement.
- Explain why the module refuses a public endpoint without IAP, and expose it with IAP if you need
  to.
- Change any group of settings with **Update**, verify the change on the live Kubernetes and Google
  Cloud objects, and revert it — and recognise the settings that change nothing here.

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
export APP="victoriametrics"             # application_name (Group 3) — change if you chose another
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
export WL="sts/$SERVICE"                   # the baseline is a StatefulSet (Lab 7)
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --limit=1)
export DB_SECRET=$(gcloud secrets list --project="$PROJECT" \
  --filter="name~cloudsql.*-$SERVICE$" --format="value(name)" --limit=1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"
```

`NS`, `SERVICE` and `PREFIX` are empty until the first deploy has finished; re-run the block after
Task 1. This module has no database: `INSTANCE` and `DB_SECRET` (which may pick up another
app's instance or secret in a shared project) are not used anywhere below.
Task 1 starts a port-forward and sets `VM=http://localhost:8428`, the address every lab below uses;
several labs written for the foundation's generic form refer to `LB_IP`, which on this module is
the **internal** LoadBalancer address, reachable only from inside the VPC.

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

What the defaults give you: one VictoriaMetrics pod (1 vCPU / 1 GiB) in a **StatefulSet** — the
default `workload_type = null` resolves to a StatefulSet because `stateful_pvc_enabled = true` —
with a 20 GiB `rad-hdd-rwo` (HDD) PVC at `/victoria-metrics-data` and `fsGroup 3000`; a Service of type
`LoadBalancer` annotated `networking.gke.io/load-balancer-type: Internal`; no Gateway, no reserved
IP, no Cloud SQL proxy, no database, no secrets of its own, and no init jobs. The foundation still
creates its `gcs-<service>-backups` bucket. Because `max_instance_count = 1`, the HPA pins one
replica and no PodDisruptionBudget is created.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **VictoriaMetrics (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id` and leave everything else at its default. Click **Deploy Module**, review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then builds the
   VictoriaMetrics image with Cloud Build, creates the namespace and the backup bucket, then the
   StatefulSet and its PVC and the internal LoadBalancer. A first deploy takes roughly
   **15–25 minutes**.

3. When the deployment shows success, re-run the shell-variable block from **Prerequisites**, then
   list what is in the namespace and open a private tunnel to the pod:

   ```bash
   kubectl get sts,pods,svc,hpa,pvc -n "$NS"
   export LB_IP=$(kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
   echo "Internal address: $LB_IP"            # RFC1918: reachable from the VPC only

   kubectl port-forward -n "$NS" "pod/$SERVICE-0" 8428:8428 >/dev/null 2>&1 &
   export VM="http://localhost:8428"
   ```

   The Service listens on port 80 and forwards to 8428, so clients inside the VPC use
   `http://$LB_IP/` (or `http://$SERVICE.$NS.svc.cluster.local/` inside the cluster); the tunnel
   goes straight to the pod's 8428. Restart the `port-forward` whenever the pod is replaced.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment (e.g., 'us-central1'). Used as fallback when network discovery cannot determine the region from existing VPC subnets. |
| `project_id` | *(required)* | **No** | Select an existing project on the RAD platform or enter the project ID of an external GCP project. For a project of your own on RAD, run the set-up script RAD shows you: it gives the deploying account the roles it needs, never Owner. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. Confirm VictoriaMetrics is up:

   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" "$VM/health"     # 200
   kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.metadata.annotations}{"\n"}'
   # contains networking.gke.io/load-balancer-type: Internal
   ```

   The 2026-08-12 run recorded the Service answering 200 and the pod `1/1` with no restarts. It
   used a public address; the internal one is the current default and was not applied in a
   recorded run.

2. **Write a sample and query it back.** There is no sign-in: VictoriaMetrics accepts anything
   that reaches it. Use its Prometheus text-format import endpoint, then flush so the sample is
   searchable at once:

   ```bash
   curl -s -X POST "$VM/api/v1/import/prometheus" --data-binary 'lab_marker{lab="task2"} 42'
   curl -s "$VM/internal/force_flush"
   curl -s "$VM/api/v1/query?query=lab_marker"; echo
   # a JSON result containing "lab_marker" and the value "42"
   ```

   These are VictoriaMetrics' documented single-node endpoints; this round trip was not recorded
   for this lab.

3. Check where the data is written and how the process was started:

   ```bash
   kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.containers[0].volumeMounts}{"\n"}'   # /victoria-metrics-data
   kubectl get pvc -n "$NS"                                                                       # Bound 20Gi rad-hdd-rwo
   curl -s "$VM/metrics" | grep -E '^vm_(free_disk_space_bytes|data_size_bytes)' | head -5
   curl -s "$VM/flags" | grep -E 'storageDataPath|retentionPeriod|httpListenAddr'
   ```

   `/flags` lists the flags the running server was given — the three fixed by the entrypoint.

4. **Connect a client from inside the VPC.** A Prometheus server, `vmagent` or Grafana in the same
   VPC writes to `http://$LB_IP/api/v1/write` and queries `http://$LB_IP/` as a Prometheus data
   source; a Cloud Run service reaches the same address over Direct VPC egress. Anything in the VPC
   that can reach `$LB_IP` can also delete data (`/api/v1/admin/tsdb/delete_series`) — keep the
   network small, or put IAP in front (Lab 20).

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

*Verified on `Homepage_GKE` (2026-11-18 representative run)*, which calls the same Foundation code; this step was not re-run on this module.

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
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`for i in $(seq 50); do curl -s "$VM/health" >/dev/null; done`) to see request and CPU panels move.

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
| `application_name` | `"victoriametrics"` | **No** | Application name used in resource naming. Must start with a letter and contain only lowercase letters, numbers, and hyphens (1-20 characters). (e.g., "victoriametrics") |
| `application_version` | `"latest"` | Yes | VictoriaMetrics Docker image version tag. Use 'latest' for the most recent stable release, or pin to a specific version for reproducible deployments. (e.g., 'latest', 'v1.9.0') |
| `description` | see `variables.tf` | Yes | Brief description of the VictoriaMetrics deployment's purpose. Populates the GKE workload description and platform documentation. (e.g., 'VictoriaMetrics time-series metrics store') |
| `application_display_name` | `"VictoriaMetrics"` | Yes | Human-readable application name for display purposes. (e.g., "VictoriaMetrics") |

#### Step 1 — Configure

```hcl
application_display_name = "Lab Metrics Store"                  # shows up in the dashboard title
description              = "VictoriaMetrics lab deployment"     # see the note below — changes nothing
```

**`description` on this module.** Its text says it "populates the GKE workload description". It
does not: the value reaches the foundation's application description, which no resource reads, so
nothing in the cluster or the project changes.

#### Step 2 — Apply

**Update**. Only the dashboard is updated in place; no workload change. ~3 minutes.

#### Step 3 — Verify

*Verified on `Homepage_GKE` (2026-11-18 representative run)*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Metrics Store"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Explore further

- **Version bump:** set `application_version` to a VictoriaMetrics release tag such as `v1.148.0` (the one `latest` already builds); the tag becomes the image's `VM_VERSION` build argument, so it must be a tag VictoriaMetrics published, with the leading `v`. The description's example `v1.9.0` is a very old release. Watch **Cloud Build → History** for a new build, then confirm the new tag: `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`. The pods use `imagePullPolicy: Always` for custom images, so a rebuilt image under a reused tag is still pulled.

#### Watch out for

- A version bump rebuilds the image — it tests Cloud Build as much as the module. If the build fails the workload keeps the previous image.
- The baseline is a one-replica StatefulSet, so a version rollout stops the old pod before the new one starts: ingestion pauses for that gap, and clients such as `vmagent` buffer and retry.

#### Revert

```hcl
application_display_name = "VictoriaMetrics"
description              = "VictoriaMetrics — a fast, Prometheus-compatible time-series database for metrics storage"
application_version      = "latest"     # only if you bumped it; triggers another build
```

---


---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** size VictoriaMetrics' CPU and memory, understand why it stays at one replica, and
> see which runtime settings are applied only when the workload is created.

**You will:** read the pod's resources · change `memory_limit` and see the pod replaced · read the
internal LoadBalancer annotation · see the plan refuse a public
LoadBalancer.
**Time:** 25 min · **Cost:** the larger pod is billed for its size until you revert · **Prerequisites / external
setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Set to true to deploy the application infrastructure. When false, only shared resources (secrets, storage, IAM) are created without deploying the actual GKE workload. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enable Vertical Pod Autoscaling (VPA). When enabled, HPA based on CPU/Memory is disabled to avoid conflicts. VPA automatically optimizes resource requests. (e.g., false) |
| `min_instance_count` | `1` | Yes | Minimum number of pod replicas to keep running at all times. For VictoriaMetrics, set to at least 1 to avoid cold starts during index loading. Must be less than or equal to max_instance_count. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Maximum number of pod replicas allowed to run concurrently. For VictoriaMetrics without distributed mode, 1 is typical. Must be greater than or equal to min_instance_count. (e.g., 1, 3) |
| `timeout_seconds` | `300` | Yes | Request timeout in seconds (0-3600). Maximum time a request can take. (e.g., 300) |
| `enable_cloudsql_volume` | `false` | Yes | Injects a Cloud SQL Auth Proxy sidecar container into the GKE pod. VictoriaMetrics does not use Cloud SQL — this should remain false unless you are running a custom sidecar alongside VictoriaMetrics. |
| `enable_image_mirroring` | `true` | **No** | Mirrors the VictoriaMetrics container image into Artifact Registry before deployment. Recommended to avoid Docker Hub rate limits and improve pull reliability in production environments. |
| `service_annotations` | see `variables.tf` | Yes | Annotations on the Kubernetes Service. The default makes the LoadBalancer INTERNAL: an RFC1918 address reachable from the VPC (workloads on GKE, or on Cloud Run over Direct VPC egress) and never from the internet. VictoriaMetrics has no authentication of its own, so a public LoadBalancer is refused at plan time. |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Kubernetes Service resource. (e.g., &#123; category = "production", tier = "database" }) |
| `cloud_sql_proxy_version` | `"2-alpine"` | Yes | Cloud SQL Auth Proxy image tag. Not applicable — VictoriaMetrics has no Cloud SQL database. |
| `cpu_limit` | `"1000m"` | Yes | CPU limit allocated to the VictoriaMetrics container. (e.g., '1000m', '2000m') |
| `memory_limit` | `"1Gi"` | Yes | Memory limit allocated to the VictoriaMetrics container. VictoriaMetrics benefits from OS page-cache headroom for query speed; keep its own usage under ~50% of available memory. ~1GB RAM per 1M active time series is the upstream scaling guideline. (e.g., '1Gi', '4Gi') |

**What the settings here really do.** `cpu_limit` and `memory_limit` size the container (the
group-0 `container_resources` object is declared but not passed on — use these two).
`min_instance_count` / `max_instance_count` drive the HPA, and both default to `1` — keep them
there: each StatefulSet replica gets its **own** PVC, so a second replica is a second, empty
database behind the same Service, and writes and queries would be split between them.
`service_annotations` carries the `Internal` load-balancer annotation — removing it is refused at
plan time (Step 1). `enable_cloudsql_volume` and `cloud_sql_proxy_version` have no database to act
on; keep the volume off. `enable_image_mirroring` mirrors the upstream base image into Artifact
Registry.

#### Step 1 — Configure

```hcl
memory_limit = "2Gi"     # upstream guidance: about 1 GiB per million active series
cpu_limit    = "1000m"
```

Then, separately, try the guard — submit this and read the plan error:

```hcl
service_annotations = {}   # drop the Internal annotation
```

#### Step 2 — Apply

**Update**. The first change replaces the pod with the new size: the old pod stops before the new one starts, so expect a short gap. The second fails at plan with *"A LoadBalancer Service
without the networking.gke.io/load-balancer-type = Internal annotation … puts VictoriaMetrics on
the internet unauthenticated."* and changes nothing.

#### Step 3 — Verify

*The new size is read from the code (`App_GKE/container_sizes.tf`); the annotation guard was
plan-tested when it was added (2026-11-18). Not re-run for this lab.*

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.containers[0].resources}{"\n"}'
# limits: cpu 1, memory 2Gi (Autopilot can round a size up to one it allows)
kubectl get hpa "$SERVICE" -n "$NS"                                   # MINPODS 1  MAXPODS 1
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.metadata.annotations}{"\n"}'
```

#### Explore further

- `curl -s "$VM/metrics" | grep -E '^process_resident_memory_bytes|^vm_cache_size_bytes'` shows how
  much of the limit VictoriaMetrics uses; upstream recommends keeping its own usage under about half
  the memory, leaving the rest to the page cache.

#### Watch out for

- A `cpu_limit`/`memory_limit` change replaces the pod: metrics are not collected during the short gap.
- Do not raise `max_instance_count` above 1 — see the note above.
- `enable_vertical_pod_autoscaling = true` removes the HPA; with one replica that is allowed, but it
  is not tested on this module.

#### Revert

```hcl
memory_limit = "1Gi"
cpu_limit    = "1000m"
service_annotations = { "networking.gke.io/load-balancer-type" = "Internal" }
```

---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Deliver configuration and secrets to the pod safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** create a Secret Manager secret and inject it as an env var · add plain env vars · watch a value named like a token become a `secretKeyRef` · read the rotation schedule.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Static environment variables for the VictoriaMetrics container as key-value pairs. (e.g., &#123; QDRANT__LOG_LEVEL = "INFO" }) |
| `secret_environment_variables` | `{}` | Yes | Environment variables from Secret Manager. Map environment variable name to Secret Manager secret name. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created or updated before proceeding with dependent operations. (e.g., 30) |
| `secret_rotation_period` | `"2592000s"` | Yes | Secret rotation schedule. (e.g., '2592000s' for 30 days) |

**VictoriaMetrics does not read environment variables.** It is configured only by command-line
flags, and the image's entrypoint passes a fixed set (`-storageDataPath`, `-httpListenAddr`,
`-retentionPeriod`) without `-envflag.enable`, the switch that would let it read flags from the
environment. This lab therefore shows the foundation's delivery mechanism — the variables reach the
pod spec — but VictoriaMetrics itself ignores them. The description's example, `QDRANT__LOG_LEVEL`,
belongs to a different product. Changing retention or any other flag needs a change to the image's
entrypoint, which is not on the form.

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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL)/health"   # sentinel replaced with the service URL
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

*Verified on `Homepage_GKE` (2026-11-18 representative run)*, which calls the same Foundation code; this step was not re-run on this module.

```bash
# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   <the service URL>/health
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
gcloud secrets describe lab-gke-api-key --project="$PROJECT" --format="yaml(rotation)"
```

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

> **Objective:** choose the Service type and workload controller safely for an unauthenticated
> database, and isolate the namespace with a NetworkPolicy without cutting off real traffic.

**You will:** see which Service types the module accepts · set the grace period and session
affinity · enable network segmentation and prove VictoriaMetrics still serves inside the
namespace.
**Time:** 25 min · **Cost:** none · **Prerequisites / external setup:** service mesh requires Cloud
Service Mesh on the cluster and is not available in RAD-managed projects; the `prereq_*` CIDRs only
apply to an inline cluster.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. Requires Cloud Service Mesh or Anthos Service Mesh to be installed on the cluster. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. Use 'ClusterIP' for internal cluster access (recommended for database workloads), 'LoadBalancer' for external access, or 'NodePort'. (e.g., 'ClusterIP', 'LoadBalancer', or 'NodePort') |
| `workload_type` | `null` | **No** | Kubernetes workload type. Use 'StatefulSet' (recommended for VictoriaMetrics) for stable pod identity and orderly restarts, or 'Deployment' for stateless operation with GCS-backed storage. (e.g., 'Deployment' or 'StatefulSet') |
| `termination_grace_period_seconds` | `60` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating. Increase to allow VictoriaMetrics to flush in-flight writes. Valid range: 0–3600. (e.g., 60) |
| `enable_network_segmentation` | `false` | **No** | Enable Kubernetes NetworkPolicies for micro-segmentation. (e.g., false) |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster to deploy into. Leave empty to auto-discover. (e.g., 'gke-cluster-1') |
| `namespace_name` | `""` | **No** | Kubernetes namespace for deployment. Leave empty to auto-generate from application_name and tenant_id. (e.g., 'victoriametrics-prod'). An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"None"` | Yes | Session affinity mode for the Kubernetes Service. (e.g., 'None' or 'ClientIP') |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Kubernetes rollout to complete. (e.g., 1800) |
| `gke_cluster_selection_mode` | `"primary"` | Yes | Strategy for choosing target GKE cluster. (e.g., 'primary') Not shown in the form: this setting has no effect; the platform finds the cluster by itself. |
| `prereq_subnet_cidr_override` | `""` | **No** | Override for the inline VPC primary subnet CIDR. |
| `prereq_gke_pod_cidr_override` | `""` | **No** | Override for the inline GKE pod secondary range CIDR. |
| `prereq_gke_service_cidr_override` | `""` | **No** | Override for the inline GKE service secondary range CIDR. |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

**Service type and controller on this module.**

- `service_type`: `LoadBalancer` (default) is safe only with the `Internal` annotation (Lab 4);
  `ClusterIP` removes the VPC address and leaves only in-cluster access and `port-forward`.
  `NodePort` is not covered by the module's guard — avoid it: it opens a port on every node.
- `workload_type`: leave it `null`. With the PVC on it resolves to `StatefulSet`, which stops the
  old pod before starting the new one, so VictoriaMetrics' data-directory lock is always released.
  `"Deployment"` with the PVC on fails the plan. The description's suggestion of a Deployment with
  "GCS-backed storage" is not a working configuration (Lab 7).
- `deployment_strategy` affects only a Deployment, so it does nothing on the baseline; the wrapper
  does pass it to the foundation although its description says "Not referenced".
- `extra_service_ports` is declared on this module but not passed on (it does not appear on the
  form).

#### Step 1 — Configure

```hcl
session_affinity                 = "None"
termination_grace_period_seconds = 90     # let VictoriaMetrics flush to disk on shutdown
deployment_timeout               = 1800
enable_network_segmentation      = true
```

#### Step 2 — Apply

**Update**. A NetworkPolicy is created and the pod template change (grace period) restarts the pod —
restart your `port-forward` afterwards. ~5 minutes.

#### Step 3 — Verify

*Verified on `Homepage_GKE` (2026-11-18 representative run)*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get networkpolicy -n "$NS"                                   # <PREFIX>-namespace-isolation
kubectl describe networkpolicy "$PREFIX-namespace-isolation" -n "$NS" | head -60
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.terminationGracePeriodSeconds}{"\n"}'   # 90

# Same-namespace clients still reach it
kubectl run vm-np -n "$NS" --rm -i --restart=Never --image=curlimages/curl:8.11.1 -- \
  curl -s -o /dev/null -w '%{http_code}\n' "http://$SERVICE/health"                  # 200
```

#### Explore further

- Repeat the last command with `-n default` (and the full name
  `http://$SERVICE.$NS.svc.cluster.local/health`): with segmentation on it should time out.
  **That includes Prometheus or Grafana in other namespaces** — map your real clients first.
- Set `service_type = "ClusterIP"`: the internal address disappears; `port-forward` still works.

#### Watch out for

- Enable segmentation only after mapping who writes to and queries VictoriaMetrics. The policy
  allows traffic inside the namespace and from Google's load-balancer and health-check ranges.
  Whether it admits a VPC client of the internal LoadBalancer was not tested.
- `configure_service_mesh = true` in a RAD-managed project fails at apply with
  `RESOURCE_USAGE_RESTRICTION_VIOLATED`.

#### Revert

```hcl
termination_grace_period_seconds = 60
enable_network_segmentation      = false
```

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** understand the block disk the time-series database lives on, and prove the data
> survives a pod replacement.

**You will:** inspect the StatefulSet, PVC and `fsGroup` the baseline created · write a sample,
replace the pod, and query the sample back · see why the PVC path and the GCS fallback must not be
touched.
**Time:** 30 min · **Cost:** the 20 GiB disk is already part of the baseline · **Prerequisites /
external setup:** the port-forward from Task 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **No** | Enable a Persistent Volume Claim for the StatefulSet. REQUIRED for VictoriaMetrics — its mmap'd local-disk data files are not GCS FUSE compatible; this must stay true for VictoriaMetrics to function at all. When true without explicit workload_type, automatically resolves to 'StatefulSet'. (e.g., true) |
| `stateful_pvc_size` | `"20Gi"` | Yes | Storage size for each PVC provisioned by the StatefulSet. Size the PVC to hold the full retention window of ingested time-series data plus merge overhead (~20% free space recommended). (e.g., '20Gi', '50Gi') |
| `stateful_pvc_mount_path` | `"/victoria-metrics-data"` | **No** | Filesystem path inside the VictoriaMetrics container where the per-pod PVC is mounted. (e.g., '/victoriametrics/storage') |
| `stateful_pvc_storage_class` | `"rad-hdd-rwo"` | **No** | Kubernetes StorageClass for the StatefulSet PVCs. Defaults to 'rad-hdd-rwo' (HDD pd-standard; a class the module makes, because a disk of GKE's own 'standard' class cannot take the snapshot the backup needs): VictoriaMetrics tolerates low IOPS, and HDD draws from the much larger DISKS_TOTAL_GB quota instead of the tight SSD_TOTAL_GB quota. Use 'standard-rwo' (Balanced PD) or 'premium-rwo' for higher IOPS. The class of a site's disk is fixed when the site is made. (e.g., 'rad-hdd-rwo', 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Create a headless service for the StatefulSet to enable stable network identities. (e.g., true) |
| `stateful_pod_management_policy` | `null` | Yes | Controls the order in which pods are created and deleted. 'OrderedReady' is required for safe VictoriaMetrics restarts. (e.g., 'OrderedReady' or 'Parallel') |
| `stateful_update_strategy` | `null` | Yes | Update strategy for the StatefulSet. Use 'RollingUpdate' for zero-downtime updates. (e.g., 'RollingUpdate' or 'OnDelete') |
| `stateful_fs_group` | `3000` | Yes | GID set as the pod-level fsGroup in the StatefulSet security context. VictoriaMetrics runs as UID 1000/GID 2000; fsGroup 3000 (VictoriaMetrics Helm chart default) ensures the PVC is group-writable. Set to 0 to leave fsGroup unset. (e.g., 3000) |

**Why a block disk.** VictoriaMetrics keeps a lock file and memory-mapped parts in its data
directory for the whole life of the process. The repository's locking rules put that kind of state
on a block PVC, never on GCS FUSE or NFS; the `stateful_pvc_enabled` description says the same
("REQUIRED … must stay true"). The defaults follow them: a 20 GiB `rad-hdd-rwo` (HDD) disk at
`/victoria-metrics-data`, with `fsGroup 3000` so the disk is group-writable.

**Three settings in this group can break that silently.**

- `stateful_pvc_mount_path` is not update-safe: the entrypoint **hard-codes**
  `-storageDataPath=/victoria-metrics-data`. Mount the disk anywhere else and VictoriaMetrics keeps
  writing to `/victoria-metrics-data` on the pod's ephemeral disk — healthy, and empty after every
  restart. Leave it at the default.
- `stateful_pvc_enabled = false` switches the configuration to a GCS FUSE volume at the same path,
  which is exactly the storage VictoriaMetrics cannot use. The module also creates no bucket for
  that volume (its storage-bucket list is empty), so the mount has nothing to point at. Not tested;
  do not use it.
- `stateful_pvc_storage_class`: the default is `rad-hdd-rwo` (HDD, `pd-standard`). Do not set
  `standard`: such a disk cannot take the backup's snapshot. HDD is the cheaper choice and draws
  the larger `DISKS_TOTAL_GB` quota; a change affects only new PVCs.

`stateful_pvc_size` should hold the full **12-month** retention window plus about 20% free space for
merges. Retention is fixed by the image; it is not a variable.

#### Step 1 — Configure

Nothing to change — these are the baseline values:

```hcl
stateful_pvc_enabled       = true
stateful_pvc_size          = "20Gi"
stateful_pvc_mount_path    = "/victoria-metrics-data"   # must match the entrypoint's -storageDataPath
stateful_pvc_storage_class = "rad-hdd-rwo"
stateful_fs_group          = 3000
```

#### Step 2 — Apply

Nothing to apply. Go straight to Verify.

#### Step 3 — Verify

*Verified on `Homepage_GKE` (2026-11-18 representative run)*, which calls the same Foundation code,
for the StatefulSet and PVC wiring. The write–replace–read below was not run on this module.

```bash
kubectl get sts,pvc -n "$NS"                     # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 20Gi rad-hdd-rwo
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 3000

# Write, replace the pod, read back
curl -s -X POST "$VM/api/v1/import/prometheus" --data-binary 'lab_marker{lab="7"} 7'
curl -s "$VM/internal/force_flush"
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl wait --for=condition=Ready pod/"$SERVICE-0" -n "$NS" --timeout=300s
kubectl port-forward -n "$NS" "pod/$SERVICE-0" 8428:8428 >/dev/null 2>&1 &
sleep 3
curl -s "$VM/api/v1/query?query=lab_marker" | grep -o '"lab":"7"'            # "lab":"7"
```

A sample that comes back after the pod was replaced was read from the PVC, not from memory.

#### Explore further

- `curl -s "$VM/metrics" | grep -E '^vm_free_disk_space_bytes'` — the free space VictoriaMetrics
  sees on the PVC. It stops accepting writes when that runs low, so watch it (Lab 10).
- `kubectl get pv "$(kubectl get pvc data-$SERVICE-0 -n "$NS" -o jsonpath='{.spec.volumeName}')" -o jsonpath='{.spec.csi.volumeHandle}{"\n"}'`
  names the persistent disk behind the claim (Lab 17 snapshots it).

#### Watch out for

- A larger `stateful_pvc_size` grows the existing disk during the next update. A disk cannot shrink:
  a smaller size stops in the plan.
- `stateful_fs_group` is create-time only on a StatefulSet.
- Deleting the deployment (Task 6) deletes the PVC and every sample in it.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a
  provider bug). Run **Update** again unchanged.

#### Revert

Nothing to revert.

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

*Verified on `Homepage_GKE` (2026-11-18 representative run)*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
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

> **Objective:** Keep the app serving through voluntary disruptions such as Autopilot node upgrades, and spread replicas across failure domains.

**You will:** run two replicas with a PDB that allows exactly one eviction · add topology spread constraints and see them on the pod spec · learn which PDB values block drains forever.
**Time:** 20 min · **Cost:** a second pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `pdb_min_available` | `"1"` | Yes | Minimum pods available during voluntary disruptions. (e.g., '1') |
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget to limit pod unavailability during voluntary disruptions. |

**For VictoriaMetrics specifically**, two replicas are two StatefulSet pods with **separate** disks
— two independent databases behind one Service, each receiving about half the writes and answering
queries from its own half. This lab scales to two only to show the PDB and spread settings; revert
straight away and delete the second disk. A highly available VictoriaMetrics is the cluster
version, which this module does not deploy.

#### Step 1 — Configure

```hcl
min_instance_count           = 2      # Group 4: two replicas so one can be evicted
max_instance_count           = 5
enable_pod_disruption_budget = true
pdb_min_available            = "1"    # 1 of 2 must stay up -> 1 disruption allowed
enable_topology_spread       = true
topology_spread_strict       = false  # safe with few replicas/zones
```

#### Step 2 — Apply

**Update**. The PDB is updated, the pod template gains the spread constraints (a rollout), and the HPA scales to 2. ~5–10 minutes. On a StatefulSet (if you kept Lab 7) you may see the provider's "Missing Resource Identity" error — re-run **Update**.

#### Step 3 — Verify

*Verified on `Homepage_GKE` (2026-11-18 representative run)*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get pdb "$PREFIX-pdb" -n "$NS"                     # MIN AVAILABLE 1  ALLOWED DISRUPTIONS 1
kubectl get pods -n "$NS" -l app="$APP" -o wide            # two pods; note the NODE column
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

#### Explore further

- Set `pdb_min_available = "50%"` with `min_instance_count = 1`: `ALLOWED DISRUPTIONS` is `0` — 50% of one replica rounds up to one, so a single pod can never be evicted voluntarily.
- Set `pdb_min_available = "5"` with `max_instance_count = 5`: the plan fails — a PDB requiring every replica would block node drains permanently.
- `topology_spread_strict = true` with two replicas usually still schedules on Autopilot; with more replicas than zones, watch for `FailedScheduling` events.

#### Watch out for

- A PDB whose minimum equals the replica count blocks every drain and GKE upgrade. Keep a margin.
- `pdb_min_available = "1"` on a single replica allows zero disruptions; that is why the module skips the PDB when `max_instance_count` is 1.

#### Revert

```hcl
min_instance_count     = 1
max_instance_count     = 1
pdb_min_available      = "1"
enable_topology_spread = false
```

Delete the second pod's disk: `kubectl delete pvc data-$SERVICE-1 -n "$NS"`.

---

### Lab 10 — Observability (Group 10)

> **Objective:** understand which probe settings are live on VictoriaMetrics, and add metric-based
> monitoring that does not depend on a public endpoint.

**You will:** read the live probes · see which variables drive them · add an alert policy · see
why no uptime check is created on a private service.
**Time:** 20 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` if
you want the alert to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Configuration for the Kubernetes liveness probe. Uses /health (VictoriaMetrics's dedicated liveness endpoint). Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |
| `startup_probe_config` | see `variables.tf` | Yes | Configuration for the Kubernetes startup probe. VictoriaMetrics exposes /health. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check configuration. Monitors service availability. Example: &#123; enabled = true, path = "/health", check_interval = "60s", timeout = "10s" }. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |
| `startup_probe` | see `variables.tf` | Yes | Startup probe configuration. VictoriaMetrics exposes /health once fully ready to serve requests. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 15, timeout_seconds = 5, period_seconds = 10, failure_threshold = 10 }. |
| `liveness_probe` | see `variables.tf` | Yes | Liveness probe configuration. VictoriaMetrics has a single /health endpoint shared by startup and liveness checks — there is no separate readiness-only path. Example: &#123; enabled = true, type = "HTTP", path = "/health", initial_delay_seconds = 30, timeout_seconds = 5, period_seconds = 30, failure_threshold = 3 }. |

**Which probe settings are live.** `startup_probe` and `liveness_probe` reach the pod through
the VictoriaMetrics configuration: both are HTTP `/health` on 8428 — the startup probe allows 10 ×
10 seconds after 15, the liveness probe checks every 30 seconds after 30. `liveness_probe` also drives
the readiness probe and, if you ever enable the Gateway (Lab 20), its health check — which needs a
literal 200; `/health` answers `200 OK`. `startup_probe_config` and `health_check_config` hold the
same paths but are **not used** on this module. The 2026-08-12 run set the probes to `/health` for
exactly that literal-200 reason.

**`uptime_check_config` has nothing to check by default.** An uptime check needs a public host; the
internal LoadBalancer has none, so the foundation skips it.

#### Step 1 — Configure

```hcl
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

**Update**. An alert policy is created; the pod is not changed. ~3 minutes.

#### Step 3 — Verify

*Verified on `Homepage_GKE` (2026-11-18 representative run)*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.containers[0].livenessProbe.httpGet.path}{"  "}{.spec.containers[0].readinessProbe.httpGet.path}{"  "}{.spec.containers[0].startupProbe.httpGet.path}{"\n"}'
# /health  /health  /health
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE"   # none
```

#### Explore further

- VictoriaMetrics reports on itself at `$VM/metrics` (ingestion rate, active series, free disk).
  Scrape it with `vmagent` or Prometheus into VictoriaMetrics itself, and alert on
  `vm_free_disk_space_bytes` — running out of disk stops ingestion.
- Edit `health_check_config` and apply: the pod's probes do not change — confirming which variable
  is live.

#### Watch out for

- **Do not point `liveness_probe` at a path that redirects or answers 204**: the pod stays Ready
  and only the Gateway (if enabled) fails.
- Enabling `uptime_check_config` changes nothing while the service is private.

#### Revert

```hcl
alert_policies = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** run your own Jobs in a controlled order and a scheduled CronJob that checks
> VictoriaMetrics from inside the cluster.

**You will:** add an ordered two-Job chain · add a CronJob that queries `/health` and run it on
demand · add an `nginx` sibling and read the URL the foundation injects.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes jobs for initialization tasks. VictoriaMetrics requires no default initialization; only provide jobs for custom data loading or migration tasks. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | List of CronJobs to deploy alongside VictoriaMetrics (e.g., for retention/compaction maintenance tasks). |
| `additional_services` | `[]` | **No** | List of additional Kubernetes services to deploy alongside VictoriaMetrics (e.g., sidecars, helper services). Removing an entry that has a persistent_volume deletes that disk with its data. |

VictoriaMetrics needs no initialization job and the default list is empty, so there is nothing to
restate. Neither job below touches a database: set `needs_db = false` so no Cloud SQL proxy is
attached. The 2026-08-12 run created a real, suspended CronJob on this module.

#### Step 1 — Configure

```hcl
initialization_jobs = [
  {
    name             = "lab-base"
    image            = "curlimages/curl:8.11.1"
    command          = ["sh", "-c"]
    args             = ["echo base start; sleep 45; echo base done"]
    execute_on_apply = true           # Terraform WAITS for it -> dependents start after it COMPLETES
    needs_db         = false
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
  name     = "lab-vm-check"
  schedule = "0 3 * * *"              # daily 03:00 UTC
  image    = "curlimages/curl:8.11.1"
  command  = ["sh", "-c"]
  args     = ["curl -fsS http://<service-name>/health"]   # paste the value of $SERVICE
}]
additional_services = [{
  name  = "nginx"                     # -> Service <SERVICE>-nginx, env NGINX_URL
  image = "nginx:alpine"
  port  = 80
}]
```

#### Step 2 — Apply

**Update**. New Jobs, a CronJob, a Deployment + Service for `nginx`, and a restart of
VictoriaMetrics (it gains `NGINX_URL`). The apply waits ~45 s for `lab-base`. ~8 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
# <SERVICE>-lab-dependent START is after <SERVICE>-lab-base DONE

kubectl get cronjob "$SERVICE-lab-vm-check" -n "$NS"
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-vm-check -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                               # the /health response

kubectl get deploy,svc -n "$NS" | grep nginx                            # <SERVICE>-nginx
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}={.value}{"\n"}{end}' | grep NGINX_URL
```

The CronJob runs in VictoriaMetrics' namespace, so the bare Service name resolves; the Service
listens on port 80. Replace `<service-name>` with the output of `echo $SERVICE` before you submit.

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is
  re-created): both Jobs now start in the same second — `depends_on_jobs` orders job **creation**;
  only `execute_on_apply = true` makes Terraform wait for **completion**.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- VictoriaMetrics makes no use of `NGINX_URL`; the sibling only shows the mechanism.
- Sibling pods are billed like any pod.
- Delete manual test Jobs you create (`kubectl delete job lab-cron-manual -n "$NS"`).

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

*Verified on `Homepage_GKE` (2026-11-18 representative run)*, which calls the same Foundation code; this step was not re-run on this module.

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

> **Objective:** Mount the shared NFS share where the app writes, prove files survive a pod replacement, and recognise that the NFS VM also provides Redis.

**You will:** move the mount to a new path and volume name · write, restart, read · compare `NFS_SERVER_IP` with `REDIS_HOST` · set the Job deadline.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS) and mounts it into the GKE pod as a shared persistent volume. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. (e.g., '/mnt/nfs') |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. (e.g., 'nfs-data-volume') |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM to use. Leave empty to auto-discover. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. (e.g., 'app-nfs') Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**Never move the time-series database onto this share.** VictoriaMetrics' lock file and
memory-mapped parts need a block device (Lab 7); NFS is the storage class the repository's locking
rules exclude. VictoriaMetrics does not use the share for anything, so this lab only shows the
mechanism. The image's own tools are not needed: the lab reads the mount from the pod spec and
writes through a throwaway pod.

#### Step 1 — Configure

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
job_active_deadline_seconds = 1800
```

#### Step 2 — Apply

**Update**. The pod template changes and the StatefulSet replaces its pod — restart your `port-forward`. ~5 minutes.

#### Step 3 — Verify

*Verified on `Homepage_GKE` (2026-11-18 representative run)*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared               lab-nfs-vol
# /victoria-metrics-data    (the PVC — unchanged)
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].env[*]}{.name}={.value}{"\n"}{end}' | grep NFS_SERVER_IP
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

#### Explore further

- Confirm the time-series data did not move: `curl -s "$VM/flags" | grep storageDataPath` still shows `/victoria-metrics-data`, the PVC.

#### Watch out for

- Mount the share where the app **actually writes**. A mount at the wrong path gives you a healthy, empty share while the data stays on the pod's ephemeral disk — only a write–restart–read proves it.
- Lock-based stores (SQLite, LevelDB, bbolt, LMDB) misbehave on NFS; use a per-pod disk (Lab 7) for those.

#### Revert

```hcl
enable_nfs                  = false
nfs_mount_path              = "/mnt/nfs"
nfs_volume_name             = "nfs-data-volume"
job_active_deadline_seconds = 3600
```

The marker file stays on the share (`/share/<SERVICE>`); it is removed when the deployment is deleted.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an application bucket, mount it into the pod with the GCS Fuse CSI driver, write to it as the non-root app user, and encrypt it with a customer-managed key.

**You will:** create an `assets` bucket with versioning · mount it at `/srv/gcs` with ownership mount options · write a file from the pod and find it in the bucket · enable CMEK on the buckets.
**Time:** 30 min · **Cost:** small (bucket storage, one KMS key version) · **Prerequisites / external setup:** none.

**VictoriaMetrics itself needs no bucket, and must not keep its data on one.** The `storage_buckets` and `gcs_volumes` descriptions say a "VictoriaMetrics storage bucket" is added automatically; none is — the module's bucket list is empty, and the only bucket the baseline has is the foundation's `gcs-<service>-backups`. This lab shows the GCS Fuse mechanism with a bucket you add, mounted somewhere VictoriaMetrics does not write.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `true` | **No** | Controls whether the module provisions GCS buckets defined in storage_buckets. |
| `storage_buckets` | `[]` | **No** | Cloud Storage buckets to create in addition to the VictoriaMetrics storage bucket. |
| `gcs_volumes` | `[]` | **No** | GCS FUSE volume mounts via CSI driver. The VictoriaMetrics storage bucket is automatically added; use this for additional volumes. |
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
  # mount_options REPLACES the defaults, so restate them
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "file-mode=0664", "dir-mode=0775"]
}]
manage_storage_kms_iam = true          # CMEK on the module's buckets
```

#### Step 2 — Apply

**Update** (warning: `storage_buckets` and `manage_storage_kms_iam` are not update-safe). A bucket and possibly a KMS key are created, and the pod is recreated with the Fuse sidecar. ~8 minutes.

#### Step 3 — Verify

*Verified on `Homepage_GKE` (2026-11-18 representative run)*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud storage buckets describe "gs://gcs-$SERVICE-assets" \
  --format="yaml(versioning,default_kms_key,iamConfiguration.publicAccessPrevention)"
# versioning enabled, a default_kms_key ending /cryptoKeys/storage-key, enforced

kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
gcloud storage cp - "gs://gcs-$SERVICE-assets/probe.txt" <<< "hello-gcs"
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].volumeMounts[*]}{.mountPath}{"\n"}{end}'   # includes /srv/gcs
```

VictoriaMetrics never reads the mount, so this lab proves only that the bucket is provisioned, encrypted and mounted. Writing through the mount from inside the container was not tested on this module.

#### Explore further

- **Never mount a bucket at `/victoria-metrics-data`.** A GCS mount there would replace the PVC as VictoriaMetrics' data directory — the storage it cannot use. The plan refuses a GCS mount path equal to the PVC path.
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


---

### Lab 15 — Redis Cache (Group 15)

> **Objective:** see that Redis is pinned off for VictoriaMetrics, and what the one remaining field
> does.

**You will:** confirm no Redis variables reach the pod · read why `redis_auth` changes nothing.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `redis_auth` | `""` | Yes | Redis authentication password. Not applicable to VictoriaMetrics. Forwarded to foundation module for compatibility. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |

VictoriaMetrics does not use Redis, and the wrapper passes `enable_redis = false` to the foundation
unconditionally — the `enable_redis` and `redis_host`/`redis_port` fields are not even on the
form. The only field left, `redis_auth`, is forwarded "for compatibility"; with Redis off the
foundation injects nothing from it.

#### Step 1 — Configure

Nothing to configure.

#### Step 2 — Apply

Nothing to apply.

#### Step 3 — Verify

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep -c REDIS   # 0
```

*Code only: `enable_redis = false` is hard-set in the wrapper's call to the foundation.*

#### Revert

Nothing to revert.

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** understand VictoriaMetrics' "no database" configuration and which fields in this
> group therefore do nothing.

**You will:** confirm there is no Cloud SQL database, user, password secret or proxy · learn why
the fields here are inert.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `database_password_length` | `32` | **No** | Length of the randomly generated database password. Not referenced — VictoriaMetrics has no SQL database. Forwarded to foundation for compatibility. (e.g., 32) WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_mysql_plugins` | `false` | Yes | Enable MySQL plugins. Not referenced — VictoriaMetrics has no SQL database. (e.g., false) |
| `mysql_plugins` | `[]` | Yes | List of MySQL plugins to install. Not referenced — VictoriaMetrics has no SQL database. |
| `enable_auto_password_rotation` | `false` | Yes | Enable automated database password rotation. Not applicable — VictoriaMetrics has no SQL database. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a database password rotation event. Not applicable — VictoriaMetrics has no SQL database. |
| `db_password_env_var_name` | `""` | Yes | Additional env var to expose the database password. Not applicable — VictoriaMetrics has no SQL database. |
| `db_name` | `"victoriametricsdb"` | Yes | Not referenced — VictoriaMetrics has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_user` | `"victoriametricsuser"` | Yes | Not referenced — VictoriaMetrics has no SQL database. Forwarded to the foundation module for compatibility. Not shown in the form: this setting has no effect. Where the app has a database, it and its user are named after the deployment. |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What applies here.** VictoriaMetrics is its own time-series store; the VictoriaMetrics
configuration fixes `database_type = "NONE"`, and the group-0 `database_type` field is not passed
on. With no database the foundation creates no database, user, password secret, proxy sidecar or
database jobs. So `db_name` and `db_user` (described as "Not referenced") change nothing,
`database_password_length` has no password to size, the `mysql_plugins` pair has no MySQL, the
`db_*_env_var_name` aliases have no connection to alias, and `rotation_propagation_delay_sec` is
read only by rotation. **Leave `enable_auto_password_rotation` off**: the foundation's "no
database" guards check a `database_type` input this wrapper never sets, so this module does not
get their plan-time refusal, and what rotation would do here is untested.

#### Step 1 — Configure

Nothing to configure.

#### Step 2 — Apply

Nothing to apply.

#### Step 3 — Verify

```bash
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{range .spec.containers[0].env[*]}{.name}{"\n"}{end}' | grep -c -E '^DB_'   # 0
kubectl get jobs,cronjobs -n "$NS"                                                                # no db-* jobs
```

*The 2026-08-12 run on this module recorded Group 16 as
"PARTIAL: VictoriaMetrics is its own TSDB and uses no Cloud SQL", with the pod `1/1` — no proxy.*

#### Revert

Nothing to revert.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** see how the foundation backs up a site that has no database (a scheduled archive
> of its disk), and take a disk snapshot of your own as well.

**You will:** confirm the `files-export` CronJob · set how long its archives are kept · snapshot
the PVC.
**Time:** 20 min · **Cost:** a disk snapshot (pennies per GB-month) · **Prerequisites / external
setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Cron schedule for automated backups (e.g., '0 2 * * *' for daily at 2am). Leave empty to disable. |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files in the GCS backup bucket. (e.g., 7) |
| `enable_backup_import` | `false` | **No** | Enable automatic import of a backup during deployment. (e.g., false) |
| `backup_source` | `"gcs"` | Yes | Leave at `gcs`: on GKE the import reads the backups bucket only. `gdrive` is refused at plan time. |
| `backup_format` | `"tar"` | Yes | Backup file format. (e.g., 'tar') |
| `backup_file` | `"backup.tar"` | Yes | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

**What applies here.** VictoriaMetrics has no Cloud SQL database, so the foundation creates no
`db-export` CronJob. A site without a database gets the CronJob `$SERVICE-files-export` instead,
on `backup_schedule`. Its pod takes a snapshot of the disk `data-$SERVICE-0`, makes a temporary
disk from it and starts the job `$SERVICE-files-archive`, which reads that disk read-only and
writes `backups/backup-<time>.tar.gz` to `gcs-$SERVICE-backups` (every file of the disk, under
`nfs_files/`). Snapshot, temporary disk and job are removed afterwards; the running application is
not touched. The files are as they were at the moment of the snapshot, as after a power cut.
`backup_retention_days` is applied by that job: after a new archive is complete it removes its own
archives older than the value and keeps the newest three. It is not a bucket lifecycle rule.

`enable_backup_import = true` restores such an archive, and only into a **new** site: deploy it
with `deploy_application = false`, copy the archive into its backups bucket, then set
`deploy_application = true`, `enable_backup_import = true` and
`backup_file = "backups/backup-<time>.tar.gz"`. The pod gets a first step `files-import` that runs
before the application, never unpacks over files and does its work once. `backup_source` must stay
`"gcs"`. **Do not enable it on a running site**: the step stops with an error when the disk already
holds files or the file is not such an archive, and the pod does not start. *Read from the
foundation's code (`App_GKE/files_backup.tf`); not run on this module.*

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

**A snapshot of your own.** Apart from the scheduled backup, you can snapshot the disk behind
`/victoria-metrics-data` yourself:

```bash
PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
gcloud compute snapshots create "victoriametrics-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
  --source-disk-zone="$ZONE" --project="$PROJECT"
```

A snapshot of a running VictoriaMetrics is crash-consistent. VictoriaMetrics also offers instant
snapshots (`$VM/snapshot/create`) and the separate `vmbackup` tool for consistent copies to object
storage; neither is part of this module. *Code only; not tested.*

#### Watch out for

- The backups bucket is deleted with the deployment, and the archives in it with it. Copy one
  elsewhere if you want to keep it.
- Snapshots are **not** deleted with the deployment — delete them yourself (Task 6).

#### Revert

```hcl
backup_retention_days = 7
```

---

### Lab 18 — Custom SQL Scripts (Group 18)

> **Objective:** see that custom SQL scripts have no database to run against on this module.

**You will:** read why the feature does nothing here.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Enable execution of custom SQL scripts from GCS during initialization. Not applicable to VictoriaMetrics (no SQL database). (e.g., false) |
| `custom_sql_scripts_bucket` | `""` | Yes | GCS bucket name containing custom SQL scripts. Not applicable to VictoriaMetrics. |
| `custom_sql_scripts_path` | `""` | Yes | Path prefix in GCS bucket for SQL scripts. Not applicable to VictoriaMetrics. |
| `custom_sql_scripts_use_root` | `false` | Yes | Execute custom SQL scripts as database root user. Not applicable to VictoriaMetrics. (e.g., false) |

Custom SQL scripts run against the app's Cloud SQL database. VictoriaMetrics has none, and it does
not speak SQL. Leave `enable_custom_sql_scripts` off: as in Lab 16, the foundation's "requires a
database" guard checks an input this wrapper never sets, so it would not stop you, and the outcome
is untested. `custom_sql_scripts_bucket`, `custom_sql_scripts_path` and `custom_sql_scripts_use_root`
are read only by that job.

#### Step 1 — Configure

Nothing to configure.

#### Revert

Nothing to revert.

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** understand why VictoriaMetrics has no public address, and what turning on the
> Gateway requires.

**You will:** read the networking defaults · submit a Gateway without IAP and read the refusal ·
learn what `reserve_static_ip` and `network_tags` do here.
**Time:** 20 min · **Cost:** none, unless you go on to Lab 20 · **Prerequisites / external
setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes. The 'nfsserver' tag is required when enable_nfs is true. (e.g., ['allow-ingress', 'nfsserver']) Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `false` | **No** | Fronts VictoriaMetrics with a public Gateway (nip.io or your domains). Default false: VictoriaMetrics has no authentication of its own, so a public Gateway would let anyone use it. Turning it on requires enable_iap = true (plan-time check). |
| `application_domains` | `[]` | **No** | List of custom domains for the application (e.g., ['victoriametrics.example.com']). |
| `reserve_static_ip` | `false` | Yes | Reserves a global static EXTERNAL IP for the Service. Default false: the static address is external, so it cannot back an internal LoadBalancer. |
| `static_ip_name` | `""` | **No** | Name for the reserved static IP. Leave empty to auto-generate. |
| `gateway_backend_stage` | `"dev"` | Yes | Cloud Deploy stage whose Service the Gateway HTTPRoute targets. Only relevant when enable_cloud_deploy is true. (e.g., 'dev') |

**The defaults keep it private.** `enable_custom_domain = false` (no Gateway, no `nip.io`
certificate), `reserve_static_ip = false` (the reserved address would be external, which cannot back
an internal LoadBalancer), and no `application_domains`. Any public Gateway — a custom domain,
Cloud Armor or CDN — is refused unless `enable_iap = true` (Lab 20). `network_tags` (default
`["nfsserver"]`) is not applied to Autopilot nodes and changes nothing. `gateway_backend_stage`
matters only with Cloud Deploy.

#### Step 1 — Configure

Submit this and read the plan error:

```hcl
enable_custom_domain = true
```

#### Step 2 — Apply

**Update**. The plan fails with *"VictoriaMetrics has no authentication of its own: a public Gateway
(enable_custom_domain/enable_cdn/enable_cloud_armor) would let anyone use it. Set enable_iap = true,
or keep the default (no Gateway)."* Nothing is changed.

#### Step 3 — Verify

*Plan-tested on this module when the guard was added (2026-11-18); not re-run for this lab.*

```bash
kubectl get gateway -n "$NS"                                       # No resources found
gcloud compute addresses list --project="$PROJECT" --filter="name~$SERVICE"   # none reserved
kubectl get svc "$SERVICE" -n "$NS" -o wide                        # LoadBalancer with an RFC1918 EXTERNAL-IP
```

#### Watch out for

- A Gateway is the **only** sanctioned public route, and only with IAP. Do not work around the
  guard with `service_type = "NodePort"`.
- The internal address is ephemeral; if a client needs a fixed address, point it at the Service's
  DNS name inside the cluster, or record the address after each re-creation.

#### Revert

```hcl
enable_custom_domain = false
```

---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · enable IAP on the Gateway backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed.
**Time:** 30 min · **Cost:** small · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); the Gateway active (Lab 19's `enable_custom_domain = true`, or Lab 21's `enable_cloud_armor = true`); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

**On this module IAP is what makes a Gateway allowed at all** (Lab 19). Note what it suits: IAP challenges for a Google sign-in, so a person in a browser (VictoriaMetrics' built-in `vmui` at `/vmui`) passes, but machine clients — `vmagent`, Prometheus remote-write, Grafana's data source — cannot complete that sign-in. Keep those on the internal address.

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

Set `HOST` from the Gateway first (`GW_IP=$(kubectl get gateway -n "$NS" -o jsonpath='{.items[0].status.addresses[0].value}'); export HOST="$(echo "$GW_IP" | tr . -).nip.io"`). Open `https://$HOST/vmui` in a browser signed in as an authorised user: after sign-in you reach VictoriaMetrics' query UI. A user not on the list sees an IAP access-denied page.

#### Explore further

- `curl -s "https://$HOST/whoami"` from an authorised browser session shows `X-Goog-Iap-Jwt-Assertion` among the header **names** — the signed identity assertion an app can verify.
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


---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor (which activates the Gateway with a `nip.io` certificate even without Lab 19) · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 200 to 403 · enable CDN out-of-band.
**Time:** 35 min (rule propagation ~5–10 min) · **Cost:** a Cloud Armor policy (monthly + per-rule charges) and the global load balancer · **Prerequisites / external setup:** none.

**On this module Cloud Armor and CDN also require IAP**: either one creates a public Gateway, which the module refuses without `enable_iap = true` (Lab 19). Run this lab on top of Lab 20. CDN has nothing useful to cache on a query API.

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
curl -s -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/"     # with IAP on, anonymous requests answer 302 to Google sign-in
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

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/health"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch to `429`.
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

The policy is detached and deleted. Revert Lab 20 as well to remove the Gateway and return to the private baseline.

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

*Verified on `Homepage_GKE` (2026-11-18 representative run)*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
# allServices, secretmanager.googleapis.com, cloudkms.googleapis.com with DATA_READ / DATA_WRITE / ADMIN_READ

curl -s "$VM/health" >/dev/null     # generate a secret read on the next pod start, or wait a few minutes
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
   kubectl get sts,pods,hpa,pvc -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers            # live CPU/memory per container
   ```

2. **Scale** by changing `min_instance_count` / `max_instance_count` and clicking **Update** on the deployment details page — the module owns the workload spec and the HPA, so scaling is a configuration change, not a manual `kubectl scale` (a manual edit is overridden by the HPA or the next apply). The HPA never scales below 1 replica, so `min_instance_count = 0` does not park the app; to free cluster capacity on a lab project, delete the deployment when you are done (Task 6).

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; a new image builds and the StatefulSet replaces its single pod (expect a short ingestion gap; restart your `port-forward`).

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

6. **Check storage headroom** — VictoriaMetrics stops accepting writes when its disk runs low:

   ```bash
   curl -s "$VM/metrics" | grep -E '^vm_(free_disk_space_bytes|data_size_bytes)'
   kubectl get pvc -n "$NS"
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # VictoriaMetrics' own log
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="victoriametrics"` for the app only, or `severity>=ERROR` for failures.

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
- **Clients cannot write or query:** VictoriaMetrics is private — check the client is in the VPC and uses `http://$LB_IP/` (port 80), or inside the cluster the Service name. With network segmentation on (Lab 6), clients in other namespaces are blocked.
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. A Job that hits `job_active_deadline_seconds` reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (Lab 8; raise the quota or use binary memory suffixes), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **No internal IP / `<pending>`:** `kubectl describe svc "$SERVICE" -n "$NS"` events show why the internal load balancer was not created (subnet or quota). `port-forward` still works meanwhile.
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
| Lab 7 / Lab 9 | PersistentVolumeClaims (and their disks) if you reverted the StatefulSet before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 / Lab 17 | Manual Jobs (`lab-cron-manual`, `lab-export-now`) | Removed with the namespace; delete earlier with `kubectl delete job … -n "$NS"` |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; disabled/unused keys cost little. Destroy key versions in **Security → Key Management** if required |
| Lab 17 | Disk snapshot `victoriametrics-lab-<date>` | `gcloud compute snapshots delete victoriametrics-lab-<date> --project="$PROJECT"` |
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

### VictoriaMetrics-specific notes for Tasks 3–6

- **Upgrading.** Pin `application_version` to a release tag with its leading `v` (Lab 3). The
  single-node on-disk format is upgraded in place by newer releases; take a disk snapshot first
  (Lab 17).
- **Data disappears after a restart.** VictoriaMetrics wrote to its ephemeral disk: check that the
  PVC is bound and mounted at exactly `/victoria-metrics-data` (Lab 7) and that `$VM/flags` shows the
  same `storageDataPath`.
- **New pod fails to start while the old one is terminating.** VictoriaMetrics holds a lock on its
  data directory for the life of the process; the StatefulSet stops the old pod first, so this
  should not happen unless the workload was changed to a Deployment.
- **Disk full.** Ingestion stops when free space runs out. Raise `stateful_pvc_size` on a fresh
  deployment, or reduce retention by changing the image entrypoint (`-retentionPeriod`), which is
  not on the form.
- **Tear-down.** Deleting the deployment deletes the PVC and every sample in it. Snapshot the disk
  first (Lab 17) if you may need the data; snapshots are not deleted with the deployment.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | The description of the module. (e.g., "VictoriaMetrics GKE: Deploy VictoriaMetrics, a fast Prometheus-compatible time-series database, on GKE Autopilot.") |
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
| `container_port` | `8428` | Yes | TCP port that the VictoriaMetrics container listens on. For VictoriaMetrics this is always 8428 (set via VictoriaMetrics_Common); this variable is not forwarded to App_GKE and has no effect. |
| `container_resources` | see `variables.tf` | Yes | CPU/Memory limits for the VictoriaMetrics container. When set, overrides cpu_limit and memory_limit. Example: &#123; cpu_limit = "1000m", memory_limit = "1Gi" }. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Not referenced — setting this variable has no effect on deployment in this application module. |
| `container_build_config` | see `variables.tf` | Yes | Build Config. Not referenced — setting this variable has no effect on deployment in this application module. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Cloud SQL Auth Proxy socket mount path. Not referenced — VictoriaMetrics has no Cloud SQL database. |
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
| `database_type` | `"NONE"` | **No** | Cloud SQL database engine. Not referenced — VictoriaMetrics has no SQL database; the database_type is fixed to NONE by VictoriaMetrics_Common. |
| `sql_instance_name` | `""` | **No** | Name of an existing Cloud SQL instance. Not referenced — VictoriaMetrics has no SQL database. |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for the inline Cloud SQL instance. Not referenced — VictoriaMetrics has no SQL database. |
| `prereq_gke_subnet_cidr` | `"10.201.0.0/24"` | **No** | CIDR range for the inline GKE subnet. Not referenced — setting this variable has no effect on deployment in this application module. |
| `application_database_name` | `"victoriametricsdb"` | Yes | Database name for Cloud SQL. Not referenced — VictoriaMetrics has no SQL database. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"victoriametricsuser"` | Yes | Database user for Cloud SQL. Not referenced — VictoriaMetrics has no SQL database. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `enable_postgres_extensions` | `false` | Yes | Enable PostgreSQL extensions. Not referenced — VictoriaMetrics has no SQL database. |
| `postgres_extensions` | `[]` | Yes | PostgreSQL extensions to install. Not referenced — VictoriaMetrics has no SQL database. |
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
| Lab 3 — Application Identity | Pin `application_version`, rename what operators see, and see which identity field changes nothing |
| Lab 4 — Runtime & Scaling | Size VictoriaMetrics' CPU and memory, see why it stays at one replica, and keep its LoadBalancer internal |
| Lab 5 — Environment Variables & Secrets | Deliver plain and secret environment variables to the pod — and see why VictoriaMetrics, which reads only flags, ignores them |
| Lab 6 — GKE Backend Config | Choose the Service type and workload controller safely, and isolate the namespace with a NetworkPolicy |
| Lab 7 — StatefulSet / PVC | Inspect the block disk the time-series database lives on and **prove** data survives a pod replacement |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so rolling updates still work |
| Lab 9 — Reliability | See the PodDisruptionBudget and spread settings, and why a second VictoriaMetrics replica is a second, separate database |
| Lab 10 — Observability | Read VictoriaMetrics' probes (`liveness_probe` is the live one), and add a metric-based alert |
| Lab 11 — Workload Automation | Add a scheduled CronJob that checks VictoriaMetrics from inside the cluster, plus an ordered Job chain |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Mount the shared NFS share — and see why the time-series database must never move onto it |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse, write to it as the non-root app user, and encrypt it with CMEK |
| Lab 15 — Redis Cache | See that Redis is pinned off for VictoriaMetrics and what the remaining field does |
| Lab 16 — Database Backend | See that VictoriaMetrics has no SQL database and which fields in this group therefore do nothing |
| Lab 17 — Backup & Maintenance | See how the disk is backed up without a database, and take a disk snapshot of your own |
| Lab 18 — Custom SQL Scripts | See that custom SQL scripts have no database to run against |
| Lab 19 — Access & Networking | Understand why there is no public address, and what turning on the Gateway requires |
| Lab 20 — Identity-Aware Proxy | Put VictoriaMetrics behind a Gateway with Google sign-in — the only public exposure the module allows |
| Lab 21 — Cloud Armor & CDN | See that Cloud Armor and CDN also require IAP here, and what the WAF adds in front of it |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
