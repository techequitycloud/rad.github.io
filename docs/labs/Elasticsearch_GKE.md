---
title: "Elasticsearch on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Elasticsearch on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Elasticsearch on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Elasticsearch_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 30–45 minutes, most of it the first deploy; each
feature lab 10–40 minutes; every lab end to end about 7 hours.

Elasticsearch is a search and analytics engine with a JSON HTTP API. In this catalogue it is
mainly a **producer**: other modules — RAGFlow, Zammad — use it as their search back end and are
pointed at it through this module's outputs. The **Elasticsearch on GKE Autopilot** module runs
the official prebuilt image (`docker.elastic.co/elasticsearch/elasticsearch:<application_version>`,
default `8.13.4`; the value `latest`, which Elastic's registry does not publish, is mapped to
`8.11.3`), mirrored into Artifact Registry, as a **single node** on the shared GKE Autopilot
cluster: one pod, 2 vCPU / 4 GiB, a 512 MiB JVM heap, HTTP on port **9200**. The module configures
Elasticsearch entirely through environment variables — `discovery.type=single-node`,
`cluster.name` (default `ragflow`), `ES_JAVA_OPTS`, `xpack.security.enabled`, and
`node.store.allow_mmap=false`, because Autopilot does not allow the privileged init container that
would raise `vm.max_map_count`. There is no Cloud SQL database, no Redis, no init job, no image
build and no browser UI (no Kibana).

Three defaults decide how this baseline behaves, and they are worth knowing before you deploy:

- **Inside your network only.** The Service is a `LoadBalancer` with the annotation
  `networking.gke.io/load-balancer-type = "Internal"`: it gets an address inside the VPC and none
  outside it. There is no Gateway, no certificate and no reserved IP (`enable_custom_domain` and
  `reserve_static_ip` default to `false`).
- **Persistent.** `stateful_pvc_enabled` defaults to `true`, so the workload is a **StatefulSet**
  with a 30 GiB disk at `/usr/share/elasticsearch/data`; indices survive a pod replacement (Lab 7).
- **No authentication.** `enable_xpack_security` defaults to `false`, so whoever is in the VPC and
  reaches the address can read, change and delete every index. Lab 4 turns authentication on; the
  module's checked-in `config/deploy.tfvars` does the same.

The plan refuses any public address without authentication: `enable_custom_domain`, `enable_cdn`,
`enable_cloud_armor`, a `LoadBalancer` without the `Internal` annotation, and any `LoadBalancer`
under `enable_cloud_deploy` each need `enable_xpack_security = true`.

This lab is about operating the **GKE module and the Google Cloud platform**, not Elasticsearch's
query language. It is many labs in one: everyone deploys and verifies a baseline, then you pick
the feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults, check the cluster's health
  and find the endpoint a consumer would use. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). After the baseline they are independent of each other and can be run
  in any order. Each states its objective, time, cost and prerequisites, then walks you through
  configure → apply → verify → explore → revert. Two groups (database, custom SQL) have nothing to
  act on because there is no SQL database; their labs explain why and show the guards.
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
| Task 1 | 1 | Deploy Elasticsearch with defaults, check cluster health, and find every resource and output it created | 30–45 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Change the display name and the image version, and understand which identity fields are immutable | 15 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Turn on X-Pack authentication and read the generated `elastic` password, size the JVM heap against the plan-time 50 % rule, and see why it stays one node | 30 min | No | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Override Elasticsearch settings through environment variables, inject Secret Manager secrets, and watch credential-looking values get moved into a Kubernetes Secret | 20 min | Negligible | None (you create one secret) |
| [Lab 6](#lab-6--gke-backend--cluster-group-6) | 6 | Lock the namespace down with a NetworkPolicy, see it cut off consumers in other namespaces, and tune shutdown and rollout timing | 25 min | No | Service mesh / multi-cluster need platform features (optional) |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | Inspect the persistent disk Elasticsearch runs on and **prove** an index survives a pod replacement | 20 min | No (the 30 GiB disk is in the baseline) | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized so Jobs and the backup still fit | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why a single-node Elasticsearch gets no PodDisruptionBudget, and add zone-spread constraints | 15 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Read the TCP probes that drive the pod, add a custom alert, and see why an uptime check has nothing to probe on an internal address | 20 min | No | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Run ordered initialization Jobs that create an index over the in-cluster endpoint, a scheduled health CronJob and a sibling service | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | Mount the shared NFS share, prove files survive a restart, and see why Elasticsearch's data must not go there | 20 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket, mount it into the pod with GCS Fuse as the Elasticsearch user, and encrypt it with CMEK | 30 min | Small (bucket, KMS key) | None |
| [Lab 16](#lab-16--database-backend-group-16) | 16 | Understand Elasticsearch's "no database" configuration and the plan-time guards that keep it consistent | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See how the data disk is backed up without a database, and how to protect indices with snapshots of your own | 15 min | No | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | See why custom SQL scripts are refused on Elasticsearch, which has no SQL database | 5 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Read back the internal load balancer, pick the endpoint form each consumer can use, then publish the API through a Gateway with authentication on | 40 min | Yes (global LB + IP, while the Gateway is on) | Own domain optional (DNS record) |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Require Google sign-in in front of the API with IAP, and see why API consumers cannot pass it | 30 min | Yes (global LB + IP, while the Gateway is on) | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do | 35 min | Yes (Armor policy, LB) | None |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

## Objectives

By the end of this lab you will be able to:

- Deploy Elasticsearch from the RAD platform, check its cluster health, and locate every
  resource and output it provisions in the cluster and the project.
- Turn on authentication, and prove an index survives a pod replacement.
- Choose the endpoint form a consumer on GKE or on Cloud Run can actually reach.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job, bucket, secret or policy back.
- Operate, observe, troubleshoot and tear down the deployment.

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Artifact Registry, and shared
  service accounts this module depends on). You do not need to deploy this yourself first — the
  platform automatically detects whether it already exists in the target project and provisions
  it before this module if not (see Task 1).
- A Google Cloud project with **billing enabled** and regional `SSD_TOTAL_GB` quota for one
  30 GiB disk.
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
export APP="elasticsearch"      # application_name (Group 3) — change if you chose another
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
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d (Gateway, NetworkPolicy, Secrets)
export WL="sts/$SERVICE"                   # a StatefulSet by default; its pod is $SERVICE-0
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX"

# Your workstation is outside the VPC, so the labs reach the API through a port-forward.
# It ends when the pod is replaced: run es_forward again after every update that replaces the pod.
export URL="http://localhost:9200"
es_forward() {
  pkill -f "port-forward -n $NS" 2>/dev/null
  kubectl port-forward -n "$NS" "svc/$SERVICE" 9200:9200 >/dev/null 2>&1 &
  sleep 3
}
# curl signed in as elastic, for when security is on (Lab 4 sets PW). The password goes in on
# standard input, so it does not show in the process list.
es() { printf 'user = "elastic:%s"\n' "$PW" | curl -s -K - "$@"; }
```

Run the derived-name block again after Task 1, once the namespace exists. `HOST`, the public HTTPS
hostname, exists only while a Gateway is on; Labs 19–21 set it.
Inside the cluster Elasticsearch is always `http://$SERVICE.$NS.svc.cluster.local:9200`.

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

What the defaults give you: one Elasticsearch pod (2 vCPU / 4 GiB, JVM heap 512 MiB) and exactly
one replica (`min_instance_count = max_instance_count = 1`, enforced by a plan-time check because
the node runs `discovery.type=single-node`); a **StatefulSet** with a **30 GiB persistent disk**; no
database, no Cloud SQL proxy, no NFS and no Redis (`database_type = "NONE"`, `enable_nfs = false`,
`enable_redis = false`); **X-Pack security off**, so no password and no secret; an **internal**
`LoadBalancer` Service on port 9200, with no Gateway, certificate or reserved IP; one bucket,
`gcs-<service>-backups`; and a daily backup of the disk into it (Lab 17).

> **Anyone in the VPC who reaches the address can read and change every index.** Before you put real
> data in, apply Lab 4 (security) — or deploy with `enable_xpack_security = true` from the start.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Elasticsearch (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then mirrors
   `docker.elastic.co/elasticsearch/elasticsearch:8.13.4` into Artifact Registry (there is no
   Cloud Build build), creates the namespace, the StatefulSet with its disk and the Service. Elasticsearch needs
   a while to start the JVM, so the startup probe allows up to about ten minutes. A first deploy
   takes roughly **20–35 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE` and `PREFIX` are populated, then list what is in the namespace:

   ```bash
   kubectl get deploy,sts,pods,pvc,svc,hpa,jobs,cronjobs -n "$NS"
   kubectl get gateway -n "$NS"                         # No resources found
   ```

   Expect a StatefulSet `$SERVICE` with one pod `$SERVICE-0` (`1/1` — no proxy sidecar), a PVC
   `data-$SERVICE-0` (`Bound`, 30Gi), a `LoadBalancer` Service on port 9200 whose `EXTERNAL-IP` is a
   private address, a headless Service `$SERVICE-headless`, no jobs, and one CronJob,
   `$SERVICE-files-export` (Lab 17).

4. Find the address, and open a way in from your workstation:

   ```bash
   kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}{"\n"}'   # an address inside the VPC
   es_forward
   curl -s -o /dev/null -w "%{http_code}\n" "$URL/"                                              # 200
   ```

   Only machines in the VPC reach that address; your laptop and Cloud Shell do not, so the labs use
   `$URL` (`http://localhost:9200`) through the port-forward. Lab 19 reads the address back from
   inside the network, and shows how to publish the API through a Gateway.

Group 1 settings (shown on the form, set at deploy time):

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `region` | `"us-central1"` | **No** | GCP region for resource deployment. (e.g., 'us-central1') |
| `project_id` | *(required)* | **No** | The GCP project ID where resources deploy. (e.g., 'my-project-123') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Health.** With security off the API answers without credentials:

   ```bash
   curl -s "${URL}/"; echo                                        # name, cluster_name "ragflow", version.number 8.13.4
   curl -s "${URL}/_cluster/health?pretty"                        # "status" : "green", "number_of_nodes" : 1
   ```

   *Port 9200 answering 200 and `_cluster/health` reporting **green** with one node were observed
   in the 2026-08-12 baseline.* A single node holds no
   replicas, so an index created with `number_of_replicas` above 0 turns the cluster **yellow** —
   expected on one node, not a fault.

   > If `curl` cannot connect, the port-forward has ended (it does when the pod is replaced or the
   > connection drops): run `es_forward` again.

2. **Check what Elasticsearch was told:**

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c \
     'env | grep -E "^(discovery\.type|cluster\.name|http\.port|path\.data|ES_JAVA_OPTS|xpack\.security\.enabled|node\.store\.allow_mmap)="; env | cut -d= -f1 | grep -E "^(ELASTIC_PASSWORD|DB_HOST|REDIS_HOST)$"'
   ```

   Expected: `discovery.type=single-node`, `cluster.name=ragflow`, `http.port=9200`,
   `path.data=/usr/share/elasticsearch/data`, `ES_JAVA_OPTS=-Xms512m -Xmx512m`,
   `xpack.security.enabled=false`, `node.store.allow_mmap=false`, and none of `ELASTIC_PASSWORD`,
   `DB_HOST` or `REDIS_HOST`. *These values are set in the module's configuration; not read back
   from a pod in any recorded run.*

3. **Index and read a document** — the smallest proof the node accepts writes:

   ```bash
   curl -s -X PUT "${URL}/lab" -H 'Content-Type: application/json' -d '{"settings":{"number_of_replicas":0}}'; echo   # no replicas: stays green
   curl -s -X PUT "${URL}/lab/_doc/1?refresh=true" -H 'Content-Type: application/json' -d '{"msg":"hello"}'; echo
   curl -s "${URL}/lab/_doc/1"; echo                                # "found":true, "_source":{"msg":"hello"}
   ```

   These are standard Elasticsearch API calls; *not run on this module in the recorded baseline.*

4. **See what the baseline provisioned, and where the data lives:**

   ```bash
   kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /usr/share/elasticsearch/data   # the persistent disk, ~30G
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"   # …-backups only
   gcloud secrets list --project="$PROJECT" --filter="name~elastic-password" --format="value(name)"     # none (security off)
   ```

   The data directory is a persistent disk, so step 3's `lab` index survives a pod replacement:

   ```bash
   kubectl delete pod "$SERVICE-0" -n "$NS"
   kubectl rollout status "$WL" -n "$NS" --timeout=900s
   es_forward
   curl -s "${URL}/lab/_doc/1"; echo                                # still "found":true
   ```

   *Code only on this module;* Lab 7 looks at the disk in detail.

5. **The outputs a consumer uses.** On the deployment page, **Outputs** shows:

   - `api_url` — `http://<internal-ip>`, **without** the port: add `:9200`. (With a Gateway it is
     the public HTTPS address, Lab 19.)
   - `elasticsearch_endpoint` — meant to be passed to a consumer as `elasticsearch_hosts`. After the
     first deployment it can still show the name inside the cluster; update the deployment once and it
     shows `http://<internal-ip>:9200`. With a Gateway it is not usable:
     it then holds the Gateway's address, which does not listen on 9200 (Lab 19).
   - `elasticsearch_username` (`elastic`) and `elasticsearch_password_secret_id` (empty until
     security is on, Lab 4).

   A consumer in the **same cluster** (RAGFlow_GKE, Zammad_GKE) should use the in-cluster name
   `http://$SERVICE.$NS.svc.cluster.local:9200`; that is what the RAGFlow rounds did. A Cloud Run
   consumer cannot resolve that name and needs the internal IP address (Lab 19).

---

## Part 2 — Feature labs

### Lab 2 — Deployment Identity (Group 2)

> **Objective:** Send monitoring alerts to named people and apply cost-attribution labels to every resource the module creates.

**You will:** add `support_users` and see the notification channels, default alerts and GKE dashboard appear · add `resource_labels` and confirm they land on an **already existing** namespace, StatefulSet and bucket.
**Time:** 15 min · **Cost:** none beyond alert/dashboard objects · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `support_users` | `[]` | Yes | Email addresses of users to be granted access to the project and monitoring alerts. |
| `resource_labels` | `{}` | Yes | Key-value labels applied to all resources created by this module. |

#### Step 1 — Configure

```hcl
support_users = ["<your-email>"]          # receives alert notifications
resource_labels = {
  env       = "lab"                       # overrides the default env = "dev"
  cost-team = "platform"                  # any lowercase key/value pair
}
```

#### Step 2 — Apply

Click **Update**. Expect notification channels, two alert policies and a dashboard to be **created**, and labels to be **updated in place** on the namespace, StatefulSet, Service account objects and buckets. The labels are on the pod too, so the pod is replaced; its disk stays. ~5–10 minutes.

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
- Open the dashboard in **Monitoring → Dashboards** and generate traffic (`es_forward`, then `for i in $(seq 50); do curl -s "$URL/_cluster/health" >/dev/null; done`) to see request and CPU panels move.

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

> **Objective:** change what operators see and the image version, without disturbing any resource name, and know which identity field must never change.

**You will:** set a display name and find where it surfaces · read the cluster name · understand why `application_name` is fixed · see what `application_version` does on a prebuilt image.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` makes the dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"elasticsearch"` | **No** | Internal identifier for the application. Must be lowercase, start with a letter, no spaces. (e.g., 'elasticsearch') |
| `application_display_name` | `"Elasticsearch"` | Yes | Human-readable name for the application. |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. |
| `application_version` | `"8.13.4"` | Yes | [Elasticsearch] Version tag used as the container image tag. Increment to trigger a new image pull and rollout. (e.g., '8.13.4') |
| `cluster_name` | `"ragflow"` | **No** | [Elasticsearch] Sets the cluster.name property inside Elasticsearch. Use a descriptive name tied to the use case. (e.g., 'ragflow', 'search-cluster') Set it at the first deployment only: once indices exist, Elasticsearch rejects the data on the disk under another name. |

#### Step 1 — Configure

```hcl
application_display_name = "Elasticsearch (lab)"     # shows up in the dashboard title
```

#### Step 2 — Apply

**Update**. The dashboard is updated in place; the workload is not changed. ~3 minutes.

#### Step 3 — Verify

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Elasticsearch (lab)"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
es_forward
curl -s "${URL}/" | grep cluster_name                              # "cluster_name" : "ragflow"
```

*Display name and dashboard verified on `App_GKE`;
`cluster_name` is read from the module code, not re-run.*

#### Explore further

- **Version bump:** set `application_version` to another exact tag from Elastic's registry
  (`docker.elastic.co/elasticsearch/elasticsearch`). The image is mirrored again — no build —
  and the pod is replaced: `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`.
  `latest` does not exist in Elastic's registry, so the module maps it to `8.11.3`, which is
  *older* than the `8.13.4` default.
- `application_description` is forwarded to the foundation; it does not reach Elasticsearch.

#### Watch out for

- **Set `cluster_name` at the first deployment only.** Do not change it once indices exist: the
  Configuration Guide warns that Elasticsearch then rejects the data on the disk.
- **Upgrades are one-way.** Elasticsearch upgrades the data directory on the disk in place and a
  newer data format cannot be opened by an older version. Snapshot the disk first (Lab 17).
- Elasticsearch 9.x enables security by default and changes what an unauthenticated probe or
  client sees; the module's TCP probes keep working, but a consumer without credentials stops.
  *Not tested.*
- Consumers such as RAGFlow need a version they support; the `latest` → `8.11.3` mapping exists
  for RAGFlow's sake.

#### Revert

```hcl
application_display_name = "Elasticsearch"
application_version      = "8.13.4"     # only if you changed it
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** turn on Elasticsearch authentication and read the generated password, size the JVM heap within the plan-time rule, and understand why the node stays single.

**You will:** enable X-Pack security and call the API with and without the `elastic` password · change the heap · see the plan refuse a second replica and an oversized heap.
**Time:** 30 min · **Cost:** none beyond the baseline · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Kubernetes workload is deployed. Set false to provision infra only. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enables Vertical Pod Autoscaling (VPA). |
| `container_image_source` | `"prebuilt"` | **No** | Determines how the container image is sourced. Elasticsearch always uses 'prebuilt'. |
| `min_instance_count` | `1` | Yes | Minimum number of Elasticsearch pod replicas. For single-node mode keep this at 1. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Maximum number of Elasticsearch pod replicas. For single-node mode keep this at 1. (e.g., 1) |
| `container_image` | `""` | Yes | Override image URI. Leave empty to use the official Elasticsearch image. |
| `container_port` | `9200` | Yes | [Elasticsearch] HTTP port — sets both the Kubernetes Service port and the ES http.port setting. (e.g., 9200) |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds the load balancer waits for a backend pod response. Acts only while a Gateway is on (Labs 19–21). (e.g., 300) |
| `container_protocol` | `"http1"` | Yes | HTTP protocol version used by the Kubernetes Service backend. (e.g., 'http1') |
| `enable_image_mirroring` | `true` | **No** | Mirrors the container image from its source registry into Artifact Registry before deployment. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Not used for Elasticsearch. |
| `service_annotations` | `{ "networking.gke.io/load-balancer-type" = "Internal" }` | Yes | Annotations on the Kubernetes Service. The default makes the LoadBalancer internal: an address reachable from the VPC only. Removing the annotation makes the Service public, which requires `enable_xpack_security = true` (plan-time check). Read only when the Service is created. |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Kubernetes Service resource. |
| `cpu_limit` | `"2000m"` | Yes | [Elasticsearch] CPU limit for the Elasticsearch container. Must be sufficient for the configured JVM heap. (e.g., '2000m') |
| `memory_limit` | `"4Gi"` | Yes | [Elasticsearch] Memory limit for the Elasticsearch container. Must be at least 2× the es_java_heap value. (e.g., '4Gi') |
| `es_java_heap` | `"512m"` | Yes | [Elasticsearch] JVM heap size (sets both -Xms and -Xmx). Should be no more than half of memory_limit. (e.g., '1g', '2g') |
| `enable_xpack_security` | `false` | **No** | [Elasticsearch] Enables X-Pack security (TLS + authentication). When false, the cluster is accessible without credentials. Recommended false for initial setup; enable for production after configuring certificates. |

**Why one node.** The module sets `discovery.type=single-node`, and a plan-time check refuses any
`max_instance_count` other than `1`. A second pod would be a second, separate one-node cluster
with its own data, and the Service would send each request to either.

**How the sizing fields work.** `cpu_limit` and `memory_limit` become the container's limits and
`es_java_heap` becomes `ES_JAVA_OPTS=-Xms… -Xmx…`. A plan-time check requires the heap to be no
more than **half** of `memory_limit`: Lucene's file cache and the JVM's own overhead live in the
other half. A change to any of the three reaches the running workload: the pod is replaced with the
new size.

#### Step 1 — Configure

```hcl
enable_xpack_security = true      # authentication on; a password is generated
es_java_heap          = "1g"      # 1 GiB ≤ half of the 4Gi memory limit
```

#### Step 2 — Apply

**Update**. A random 28-character password is generated and stored in Secret Manager as
`secret-<tenant><hash>-elasticsearch-elastic-password`, synced into the namespace and injected as
`ELASTIC_PASSWORD`; the pod is replaced with the new heap. `enable_xpack_security` is not
update-safe — expect the warning. ~5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $ES_JAVA_OPTS; env | grep ^xpack.security.enabled='
#   -Xms1g -Xmx1g / xpack.security.enabled=true

SECRET=$(gcloud secrets list --project="$PROJECT" --filter="name~elasticsearch-elastic-password" --format="value(name.basename())" --limit=1)
PW=$(gcloud secrets versions access latest --secret="$SECRET" --project="$PROJECT")
es_forward                                                                         # the pod was replaced
curl -s -o /dev/null -w "%{http_code}\n" "${URL}/_cluster/health"                  # 401 without credentials
es "${URL}/_cluster/health?pretty" | grep status                                   # green; es sends the password in $PW
```

The deployment's **Outputs** now show `elasticsearch_password_secret_id` — the name consumers
reference. *The secret delivery path is the foundation's, verified on `App_GKE`, Group 5; X-Pack on this module is read from the
code and the checked-in `config/deploy.tfvars` (which sets it to `true`); the 401/200 pair was
not recorded.*

#### Explore further

- Submit `es_java_heap = "3g"` with `memory_limit = "4Gi"`: the plan fails with *"es_java_heap (3g)
  must be no more than half of memory_limit (4Gi)…"*. Nothing changes.
- Submit `max_instance_count = 2`: the plan fails with *"max_instance_count must be 1 for
  single-node Elasticsearch…"*.
- Read the pod's limits: `kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.containers[0].resources}'`
  — 2 CPU / 4Gi, as normalised by Autopilot. Set `memory_limit = "6Gi"`, update, and read them again.
  *Code only (`App_GKE/container_sizes.tf`).*

#### Watch out for

- **Raise `memory_limit` with the heap.** The check compares the two form values; a heap close to the
  pod's memory ends in an out-of-memory kill. The pod is replaced on every size change, so
  Elasticsearch is away for a minute or more.
- X-Pack here means **authentication only**: the module forces
  `xpack.security.http.ssl.enabled=false`, so Elasticsearch itself speaks plain HTTP, and consumers
  in the VPC send the password unencrypted. (A Gateway, Lab 19, terminates HTTPS in front of it.)
  The field's description mentions TLS and certificates; neither is configured.
- The module's own comment describes the password as set on the first start of an **empty** data
  directory. This lab turns security on over a disk that already holds data, which was not tested. If
  the password is refused, deploy a new site with `enable_xpack_security = true` from the start.
- While security is on, use `es` instead of `curl -s` in the other labs.
- Turning security **off** again opens the API to everyone in the VPC; consumers wired with the
  password keep working (Elasticsearch ignores credentials it does not check). The plan refuses it
  while anything public is on (Labs 19–21).
- `container_image_source` must stay `prebuilt` (there is no Dockerfile), `container_port` must
  stay 9200 (it also sets `http.port`), and `cloudsql_volume_mount_path` and `container_protocol`
  have nothing to act on.

#### Revert

```hcl
enable_xpack_security = false     # removes the secret; the API is open inside the VPC again
es_java_heap          = "512m"
memory_limit          = "4Gi"     # only if you changed it
```

---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Deliver configuration and secrets to the pod safely — plain values as env vars, Secret Manager secrets through the GKE Secret Manager sync, and credential-looking plain values moved out of the pod spec automatically.

**You will:** create a Secret Manager secret and inject it as an env var · add plain env vars · watch a value named like a token become a `secretKeyRef` · read the rotation schedule.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | [Elasticsearch] Extra environment variables merged into the ES container. Values here override the module's built-in ES defaults (cluster.name, http.port, ES_JAVA_OPTS, etc.). |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. |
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
  LAB_SELF_URL  = "$(GKE_SERVICE_URL):9200/_cluster/health"   # placeholder replaced with the service URL, which has no port
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
  "action.destructive_requires_name" = "true"   # an Elasticsearch setting: dotted names are read as settings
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
# -> 5 / http://<internal-ip>:9200/_cluster/health / lab-secret-value / not-really-secret

# How each one is delivered in the pod spec
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}{"\t"}{.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}' \
  | grep -E "^LAB_"
# LAB_GROUP      5
# LAB_SELF_URL   http://<internal-ip>:9200/_cluster/health
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)

kubectl get secret "$PREFIX-secrets" -n "$NS" -o jsonpath='{.data}' | tr ',' '\n' | grep -o '"LAB_API_KEY"'
gcloud secrets get-iam-policy lab-gke-api-key --project="$PROJECT" \
  --format="table(bindings.role,bindings.members)"                    # gke-sa-... has secretAccessor
# The Elasticsearch setting reached the node (use es instead of curl -s if security is on, Lab 4)
es_forward
curl -s "${URL}/_cluster/settings?include_defaults=true&filter_path=**.destructive_requires_name"; echo
gcloud secrets describe lab-gke-api-key --project="$PROJECT" --format="yaml(rotation)"
```

A pod that is `Running` is itself evidence here: an unresolvable `secretKeyRef` keeps a pod from starting. Elasticsearch ignores the `LAB_*` variables; they only demonstrate delivery. **Your entries win over the module's own Elasticsearch settings** (`cluster.name`, `http.port`, `ES_JAVA_OPTS`, `discovery.type`, …), so a typo here can stop the node starting — and overriding `ES_JAVA_OPTS` bypasses the heap check of Lab 4. *Delivery verified on `App_GKE`, Group 5; the Elasticsearch setting is not re-run on this module.*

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

> **Objective:** isolate the Elasticsearch namespace with a NetworkPolicy, see what that does to consumers in other namespaces, and tune shutdown and rollout timing.

**You will:** enable network segmentation; prove Elasticsearch still serves inside its own namespace; see a pod in another namespace cut off; tune grace period and rollout timeout.
**Time:** 25 min · **Cost:** none · **Prerequisites / external setup:** Multi-Cluster Services needs a registered fleet; service mesh needs Cloud Service Mesh — both optional and not required for this lab.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Yes | Enables Multi-Cluster Services (MCS) by creating a ServiceExport. Not shown in the form: this setting has no effect; the app runs in one cluster. |
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. |
| `service_type` | `"LoadBalancer"` | **No** | Kubernetes Service type. Use 'LoadBalancer' for cross-namespace access from RAGFlow. (e.g., 'ClusterIP', 'LoadBalancer') |
| `workload_type` | `null` | **No** | Workload Type. Left `null`, it follows `stateful_pvc_enabled`: a StatefulSet by default. `"Deployment"` with the disk on is refused at plan time. |
| `termination_grace_period_seconds` | `120` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating. Elasticsearch needs time to flush segments. (e.g., 120) |
| `enable_network_segmentation` | `false` | **No** | Creates Kubernetes NetworkPolicy resources to restrict ingress and egress traffic. |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster. Leave empty to auto-discover. |
| `namespace_name` | `""` | **No** | Kubernetes namespace for Elasticsearch. Leave empty to auto-generate. An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"None"` | Yes | Session affinity mode for the Kubernetes Service. |
| `preserve_client_ip` | `false` | **No** | Shows Elasticsearch the caller's own address when the Service is a plain LoadBalancer; without it, it sees the address of a cluster machine. Switching it on interrupts the service for about two minutes. |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the StatefulSet rollout to complete. Elasticsearch startup can be slow. (e.g., 1800) |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

#### Step 1 — Configure

```hcl
enable_network_segmentation      = true    # default-deny with explicit allow rules
termination_grace_period_seconds = 180     # more time to flush segments on shutdown (default 120)
deployment_timeout               = 2400    # first boots and big images take time
session_affinity                 = "ClientIP"
service_type                     = "LoadBalancer"          # the default: internal, see service_annotations in Lab 4
```

#### Step 2 — Apply

Creates one NetworkPolicy; the pod template changes (grace period), so the Elasticsearch pod is replaced; its indices stay on the disk. 5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get networkpolicy -n "$NS"
kubectl describe networkpolicy "${PREFIX}-namespace-isolation" -n "$NS" | sed -n '/Allowing egress/,$p' | head -40

# Elasticsearch still serves pods in its own namespace. (A port-forward would not test the policy.)
kubectl run np-in -n "$NS" --rm -it --image=curlimages/curl --restart=Never -- \
  curl -m 5 -s -o /dev/null -w '%{http_code}\n' "http://$SERVICE:9200/"              # 200 (401 with security on)
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{.items[0].spec.terminationGracePeriodSeconds}{"\n"}'  # 180
```

The policy allows traffic inside the namespace, from Google's load-balancer and health-check
ranges and, because the Service is a `LoadBalancer`, from any address to port 9200. So callers that
use the internal address from elsewhere in the VPC, such as a Cloud Run consumer, still get
through. On Autopilot an address rule does not match pods, and **no rule admits other
namespaces** — and every consumer on GKE (RAGFlow_GKE, Zammad_GKE) runs in its own namespace, so
segmentation cuts them off from Elasticsearch. Leave it off while anything on the cluster consumes
this deployment, or add your own policy that admits the consumers' namespaces. It is not a
replacement for authentication (Lab 4). *Verified on `Odoo_GKE`, Group 6; the consumer effect is read from the
policy, not re-run.*

#### Explore further

- Start a throwaway pod in another namespace and reach Elasticsearch the way a consumer would — it should time out (`000`), where before the update it returned `200`:
  `kubectl run np-test -n default --rm -it --image=curlimages/curl --restart=Never -- curl -m 5 -s -o /dev/null -w '%{http_code}\n' http://${SERVICE}.${NS}.svc.cluster.local:9200/`.
- Read the egress rules: DNS, HTTPS, the namespace itself and the metadata server. There is no rule for Cloud SQL, NFS or Redis, because this deployment uses none of them.

#### Watch out for

- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app (and starts it with a new, empty disk). If you ever pin them, pin them to the
  derived values you see today (`$CLUSTER`, `$NS`).
- `deployment_strategy` has nothing to act on here: it applies to a Deployment, and the default workload is a StatefulSet, which replaces its single pod in place (`stateful_update_strategy`).
- Turning on `configure_service_mesh` or `enable_multi_cluster_service` without the platform
  feature behind it fails the apply or does nothing useful.

#### Revert

`enable_network_segmentation = false`, `termination_grace_period_seconds = 120`, `deployment_timeout = 1800`, `session_affinity = "None"`.

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** inspect the persistent disk that holds Elasticsearch's data directory and prove an index survives a pod replacement.

**You will:** read the StatefulSet, its 30 GiB disk at `/usr/share/elasticsearch/data` and the pod's `fsGroup` · write, replace the pod, and read back · see the plan refuse a Deployment with a disk.
**Time:** 20 min · **Cost:** none beyond the baseline, which includes the disk · **Prerequisites / external setup:** regional `SSD_TOTAL_GB` quota for 30 GiB.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `true` | **No** | Persists `/usr/share/elasticsearch/data` on a persistent disk (the workload becomes a StatefulSet). Without it the indices live on the pod's own disk and are lost on every restart. Set `false` only for a throwaway test cluster. |
| `stateful_pvc_size` | `"30Gi"` | Yes | Storage size for the Elasticsearch data PVC. Size depends on index volume. (e.g., '30Gi') |
| `stateful_pvc_mount_path` | `"/usr/share/elasticsearch/data"` | **No** | Mount path for the Elasticsearch data volume. Must match the ES path.data setting. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass for the PVC. 'standard-rwo' is the GKE Autopilot default. (e.g., 'standard-rwo', 'premium-rwo') |
| `stateful_headless_service` | `null` | **No** | Creates a headless Kubernetes Service for stable pod DNS entries. `null` creates it for a StatefulSet. |
| `stateful_pod_management_policy` | `null` | Yes | Controls pod creation/deletion order in the StatefulSet. |
| `stateful_update_strategy` | `null` | Yes | StatefulSet update strategy. |

**Why this lab matters for Elasticsearch.** The indices are the only thing this deployment holds, so
everything depends on this disk. The parts fit together: `stateful_pvc_enabled = true` makes the
workload a StatefulSet (`workload_type`, Group 6, stays `null` and follows it), the mount path
matches `path.data`, and the module always sets the pod's `fsGroup` to 1000 (the `elasticsearch`
user) so the disk is writable.

#### Step 1 — Configure

Nothing to change: these are the defaults.

```hcl
workload_type        = null               # Group 6 — follows stateful_pvc_enabled
stateful_pvc_enabled = true
stateful_pvc_size    = "30Gi"             # for a real deployment, size it for your indices at the first deploy
```

#### Step 2 — Apply

Nothing to apply; the disk was created with the baseline.

#### Step 3 — Verify

```bash
kubectl get sts,pvc -n "$NS"                      # sts/$SERVICE 1/1; pvc data-$SERVICE-0 Bound 30Gi standard-rwo
kubectl exec -n "$NS" "$SERVICE-0" -c "$APP" -- df -h /usr/share/elasticsearch/data   # a real block device, ~30G
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.spec.securityContext.fsGroup}{"\n"}'   # 1000

# Persistence: write to the lab index from Task 2, replace the pod, read back (use es instead of curl -s if security is on)
es_forward
curl -s -X PUT "${URL}/lab/_doc/7?refresh=true" -H 'Content-Type: application/json' -d '{"msg":"before"}'; echo
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.metadata.uid}{"\n"}'
kubectl delete pod "$SERVICE-0" -n "$NS"
kubectl rollout status "$WL" -n "$NS" --timeout=900s
kubectl get pod "$SERVICE-0" -n "$NS" -o jsonpath='{.metadata.uid}{"\n"}'   # another uid: a new pod
es_forward
curl -s "${URL}/lab/_doc/7"; echo                 # "found":true, "_source":{"msg":"before"}
```

*StatefulSet creation, the PVC and a write–restart–read across a pod replacement verified on
`App_GKE` (Group 7); not re-run on Elasticsearch,
whose recorded baseline does not say whether the disk was on.*

#### Explore further

- Submit `workload_type = "Deployment"`: the plan fails with
  *"stateful_pvc_enabled requires a StatefulSet; leave workload_type unset (inferred) or set it to 'StatefulSet'…"*.
- Read `kubectl get svc "$SERVICE-headless" -n "$NS"` (cluster IP `None`) — stable per-pod DNS,
  created with every StatefulSet, useful only for multi-node clusters.
- Try `enable_nfs = true` with `nfs_mount_path = "/usr/share/elasticsearch/data"`: the plan fails
  — *"A container cannot mount two volumes at one path."*

#### Watch out for

- **Never set `stateful_pvc_enabled = false`, set `workload_type = "Deployment"` or change
  `stateful_pvc_mount_path`** once real indices are on the disk: the new pod starts empty. The
  old PVC is kept but no longer mounted.
- `stateful_pvc_size` is the size of **new** disks; growing the existing PVC is not something this
  module does.
- The default class `standard-rwo` is SSD-backed and the regional `SSD_TOTAL_GB` quota is small on
  lab projects; `stateful_pvc_storage_class = "rad-hdd-rwo"` (HDD) is cheaper and slower. It applies
  to new disks only.
- A StatefulSet update occasionally fails with *"Missing Resource Identity After Update"* (a
  provider bug). The change has usually landed: run **Update** again unchanged.
- `stateful_pod_management_policy` and `stateful_update_strategy` only matter with more than one
  replica; this node runs one.

#### Revert

Nothing to revert: the settings are the defaults. To remove the test document:
`curl -s -X DELETE "${URL}/lab/_doc/7"`.

---

### Lab 8 — Resource Quota (Group 8)

> **Objective:** Cap the total CPU, memory and object counts the namespace may use, sized so Jobs and the backup still fit.

**You will:** create a ResourceQuota with headroom · read live usage against it · see the plan reject a bare-integer memory value.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Creates a Kubernetes ResourceQuota in the namespace. |
| `quota_cpu_requests` | `""` | Yes | Total CPU requests allowed in the namespace. |
| `quota_cpu_limits` | `""` | Yes | Total CPU limits allowed in the namespace. |
| `quota_memory_requests` | `""` | Yes | Total memory requests allowed in the namespace. |
| `quota_memory_limits` | `""` | Yes | Total memory limits allowed in the namespace. |

#### Step 1 — Configure

```hcl
enable_resource_quota = true
quota_cpu_requests    = "4"       # >= 2x what the app + jobs request,
quota_cpu_limits      = "8"       # so Jobs and the backup can still be admitted
quota_memory_requests = "8Gi"     # binary suffix: "8Gi", never "8"
quota_memory_limits   = "16Gi"
```

This module does not declare `quota_max_pods`, `quota_max_services` or `quota_max_pvcs`, so the
foundation's own defaults apply to those counts.

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; pods are unaffected. ~3 minutes.

#### Step 3 — Verify

```bash
kubectl describe resourcequota app-quota -n "$NS"
# Used vs Hard for requests.cpu, requests.memory, limits.*, pods, services, persistentvolumeclaims
```

Expected: `Used` shows the running Elasticsearch pod (there is no proxy sidecar) under `Hard`. Size the quota for **two** pods' worth of requests (4 vCPU / 8 GiB at the defaults) so the backup's pods (Lab 17), Jobs and sibling services can always be admitted beside it. *Verified on `App_GKE`, Group 8; not re-run on Elasticsearch.*

#### Explore further

- Set `quota_memory_requests = "8"`: the plan fails on variable validation before anything changes.
- Squeeze the quota below what the pod requests (`quota_cpu_requests = "1"`) and run `kubectl rollout restart "$WL" -n "$NS"`. The running pod is stopped and its replacement is refused (`kubectl get events -n "$NS" | grep -i quota` shows `exceeded quota`): Elasticsearch is down until you raise the quota again. Its disk is not touched.

#### Watch out for

- The quota counts **every** pod in the namespace, including init Jobs, the backup CronJob, and additional services (Lab 11). Size for the peak, not the steady state.
- A quota that fits exactly the running set refuses every Job and the nightly backup. The StatefulSet itself needs no spare room: it stops the old pod before it starts the new one.

#### Revert

```hcl
enable_resource_quota = false
```

---

### Lab 9 — Reliability (Group 9)

> **Objective:** understand what the reliability settings can and cannot do for a single-node Elasticsearch.

**You will:** see that no PodDisruptionBudget exists at one replica · add topology spread constraints and read them on the pod spec · learn why a second replica is not an availability option here.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget. Recommended for production Elasticsearch. |
| `pdb_min_available` | `"1"` | Yes | Minimum pods available during disruptions. For single-node ES, use '1'. |
| `enable_topology_spread` | `false` | Yes | Adds TopologySpreadConstraints to the pod spec. |
| `topology_spread_strict` | `false` | Yes | Controls the whenUnsatisfiable behaviour of topology spread. |

**Why the usual recipe does not apply.** Reliability on GKE normally means two or more replicas
and a PodDisruptionBudget that lets one be evicted. This module runs `discovery.type=single-node`
and refuses a second replica at plan time (Lab 4); a real multi-node cluster needs a different
discovery configuration this module does not provide. With `max_instance_count = 1` the module
**skips the PDB** even though `enable_pod_disruption_budget = true`, because a budget on one pod
would either allow no evictions (blocking node upgrades) or protect nothing. Elasticsearch
therefore has an outage — a JVM start of a minute or more — whenever Autopilot drains its node;
the replacement pod is scheduled in the disk's zone and mounts the same PVC (Lab 7).

#### Step 1 — Configure

```hcl
enable_topology_spread = true
topology_spread_strict = false   # safe with one replica
```

#### Step 2 — Apply

**Update**. The pod template gains the spread constraints, so the pod is replaced; the indices stay
on the disk. You may see the provider's "Missing Resource Identity" error — re-run **Update**.
~5–10 minutes.

#### Step 3 — Verify

```bash
kubectl get pdb -n "$NS"                                    # No resources found (one replica)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
# topology.kubernetes.io/zone  ScheduleAnyway
# kubernetes.io/hostname       ScheduleAnyway
```

*Verified on `App_GKE`, Group 9 — spread constraints; not re-run on Elasticsearch.* The PDB skip at one replica is read from the code (`App_GKE/pdb.tf`) — *code only*. With one pod the constraints have nothing to spread; they matter only if you ever run more.

#### Watch out for

- `pdb_min_available` is read only when a PDB is created, which needs more than one replica.
- A zonal persistent disk pins the pod to the disk's zone; topology spread cannot move it.

#### Revert

```hcl
enable_topology_spread = false
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** read the TCP probes that decide when Elasticsearch is started, alive and ready, add metric-based monitoring, and know what an uptime check needs.

**You will:** read the probes on the live objects · add a custom alert policy · ask for an uptime check on `_cluster/health` and see why none is created for an internal address.
**Time:** 20 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alerts to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Liveness probe config. Elasticsearch exposes /_cluster/health for health checks. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup probe config. Elasticsearch needs generous time for initial shard recovery. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check config. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |

#### Step 1 — Configure

**The probes are fixed by the Elasticsearch configuration, not by this form.** The module defines
both probes itself, as **TCP** checks on port 9200, so they work whether or not X-Pack security
is on (an HTTP probe would get `401` once security is enabled):

- startup — TCP 9200, 30 s initial delay, every 10 s, 5 s timeout, **60 failures** allowed (about
  ten minutes, for node provisioning, image pull and the JVM start).
- liveness — TCP 9200, 60 s initial delay, every 30 s, 5 s timeout, 3 failures. The foundation
  uses it for readiness too. While a Gateway is on (Lab 19), its `HealthCheckPolicy` mirrors it, so
  the load balancer health check is a TCP check as well.

`startup_probe_config` and `health_check_config` are declared and forwarded but the foundation
does not read them while the application configuration supplies probes; this module has no
`liveness_probe` or `startup_probe` variable, so the probes cannot be changed from the form.

What you can add is monitoring:

```hcl
uptime_check_config = {
  enabled        = true
  path           = "/_cluster/health"   # needs a public address: not created on the defaults
  check_interval = "60s"                # note the field name: check_interval
  timeout        = "10s"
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

**Update**. The alert policy is created. The uptime check is skipped without an error, because the Service is internal; the workload is not changed. ~3–5 minutes.

#### Step 3 — Verify

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].livenessProbe}{"\n"}{.spec.template.spec.containers[0].readinessProbe}{"\n"}{.spec.template.spec.containers[0].startupProbe}{"\n"}'
# liveness/readiness: tcpSocket 9200, initialDelaySeconds 60, periodSeconds 30, failureThreshold 3
# startup:            tcpSocket 9200, initialDelaySeconds 30, periodSeconds 10, failureThreshold 60
gcloud monitoring uptime list-configs --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,monitoredResource.labels.host,httpCheck.path,period)"
# empty: Google's probes come from outside and cannot reach an address inside the VPC
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-memory-limit" \
  --format="table(displayName,enabled)"
```

*The TCP probe values are read from the module's configuration; the alert policy is verified on
`App_GKE` (Group 10); not re-run on Elasticsearch.
That the uptime check is skipped is read from the code (`App_GKE/monitoring.tf`) — code only.*

#### Explore further

- Change `health_check_config.path` and apply: the pod's probes do not change — read them back as above. That is the inert field, demonstrated.
- A TCP probe says only that the port is open. `_cluster/health` says whether the node is serving: run `es_forward`, then compare `curl -s "$URL/_cluster/health"` with the probe status after you create an index with replicas (yellow, still "healthy" to the probe).

#### Watch out for

- An uptime check is only created when the endpoint has a stable public host: a Gateway (`enable_custom_domain`, `enable_cdn` or `enable_cloud_armor`), or a public LoadBalancer Service with `reserve_static_ip = true` or a domain. All of these need `enable_xpack_security = true` here.
- With security on (Lab 4) the check gets `401` and reports the service down; the uptime check has no field for credentials. So it is of little use on this module: watch `_cluster/health` from inside instead, for example with the CronJob of Lab 11.
- Keys not declared on the object (for example `period` instead of `check_interval`) are dropped without an error and the default is used. Check spelling.

#### Revert

```hcl
uptime_check_config = { enabled = false, path = "/_cluster/health" }
alert_policies      = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** Run one-off setup Jobs in a controlled order, a scheduled CronJob, and a sibling service that the app reaches by an injected URL.

**You will:** add an ordered chain of init jobs, the second of which creates an index over the in-cluster endpoint (Elasticsearch has none of its own) · add a CronJob that reads cluster health and run it on demand · add an `nginx` sibling and call it from inside the Elasticsearch container.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Init Jobs. Kubernetes Jobs run before the Elasticsearch pod. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | Scheduled cluster tasks. |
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
    # <SERVICE> is the literal service name (echo $SERVICE); the job runs in the same namespace.
    # Retry: on GKE the job's pod is scheduled at once, whether or not Elasticsearch is up yet.
    args            = ["for i in $(seq 30); do curl -sf -o /dev/null http://<SERVICE>:9200/lab11 || curl -sf -X PUT http://<SERVICE>:9200/lab11 && exit 0; sleep 10; done; exit 1"]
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
  args     = ["curl -s http://<SERVICE>:9200/_cluster/health"]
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
kubectl logs -n "$NS" job/lab-cron-manual                                # {"cluster_name":…,"status":"yellow",…}: lab11 asks for a replica
es_forward                                                               # the pod was replaced
curl -s "${URL}/_cat/indices/lab11?v"                                    # the index the dependent job created

kubectl get deploy,svc -n "$NS" | grep nginx                             # <SERVICE>-nginx
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo $NGINX_URL'         # http://<SERVICE>-nginx:80
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'curl -s -o /dev/null -w "%{http_code}\n" "$NGINX_URL"'
# 200
```

*Job ordering, the CronJob and the sibling service verified on `App_GKE`, Group 11; not re-run on Elasticsearch.* Adding `additional_services` changes the pod template, so the Elasticsearch pod is replaced; its indices, `lab11` included, stay on the disk.

#### Explore further

- Remove `execute_on_apply = true` from `lab-base` and re-run (change its `args` so the Job is re-created). Both Jobs now start in the same second: `depends_on_jobs` orders job **creation**; only `execute_on_apply = true` makes Terraform wait for **completion**.
- Chains are supported four levels deep (base → dependent → chained → deep). A fifth level or a cycle fails the plan naming the unplaced jobs.
- Set `suspend = true` on the CronJob and confirm `kubectl get cronjob` shows `SUSPEND True`.

#### Watch out for

- Elasticsearch has **no default initialization job**, so nothing needs restating. With security on (Lab 4) the jobs need the password: inject it with `secret_env_vars` on the job and hand it to `curl` on standard input, not as an argument: `printf 'user = "elastic:%s"' "$ELASTIC_PASSWORD" | curl -K - …`.
- Elasticsearch ignores `NGINX_URL`; the sibling only demonstrates the injected URL. The `curl` call relies on the Elasticsearch image shipping `curl` — *not verified on this image*.
- A network policy (Lab 6) still allows traffic inside the namespace, so these jobs keep working with segmentation on.
- Jobs are re-created only when their definition or mounted script changes; an unchanged apply leaves completed Jobs alone.
- Sibling pods count towards a ResourceQuota (Lab 8) and are billed like any pod.
- Delete manual test Jobs you create (`kubectl delete job lab-cron-manual -n "$NS"`); the module does not manage them.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []
```

The `lab11` index stays on the disk and keeps the cluster yellow: delete it with
`es_forward; curl -s -X DELETE "${URL}/lab11"`.

---

### Lab 12 — CI/CD (Group 12)

> **Objective:** Switch Binary Authorization on for this app, see what it does and does not do, and understand how the GitHub-triggered Cloud Build pipeline and the Cloud Deploy promotion pipeline are configured.

**You will:** enable Binary Authorization and read back the cluster setting and the project policy · see that the default policy blocks nothing · walk through the CI/CD and Cloud Deploy settings.
**Time:** 20 min for Binary Authorization; +40 min for CI/CD if you have a repo · **Cost:** none for BinAuthz; Cloud Build minutes for CI/CD · **Prerequisites / external setup:** **[External setup required for CI/CD]** a GitHub repository containing a Dockerfile, plus a GitHub Personal Access Token (`repo`, `admin:repo_hook`) or a Cloud Build GitHub App installation. Binary Authorization needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cicd_trigger` | `false` | Yes | Enables a Cloud Build trigger for automated deployments. |
| `github_repository_url` | `""` | Yes | Full HTTPS URL of the GitHub repository for Cloud Build. |
| `github_token` | `""` | Yes | GitHub Personal Access Token for Cloud Build. |
| `github_app_installation_id` | `""` | Yes | Installation ID of the Cloud Build GitHub App. |
| `cicd_trigger_config` | see `variables.tf` | Yes | Advanced Trigger Config. |
| `enable_cloud_deploy` | `false` | **No** | Switches CI/CD to a managed Google Cloud Deploy pipeline. |
| `cloud_deploy_stages` | see `variables.tf` | **No** | Cloud Deploy pipeline stages. Removing a stage from the list deletes the database and the buckets of that stage. |
| `enable_binary_authorization` | `false` | **No** | Signs the container image for Binary Authorization. This blocks nothing by itself: the default policy (ALWAYS_ALLOW) lets every image run. Images are refused only when the cluster checks them and the project's policy requires attestations. Both are set in Services_GCP (enable_binary_authorization, binauthz_evaluation_mode). |

#### Step 1 — Configure

```hcl
enable_binary_authorization = true
```

`binauthz_evaluation_mode` is declared on this module but **not forwarded** by
`Elasticsearch_GKE/main.tf`, so the foundation's default (`ALWAYS_ALLOW`: every image runs) applies whatever you set.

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

*Verified on `App_GKE`, Group 12; not re-run on Elasticsearch.*

**This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations **and** the cluster checks images. Both are set in `Services_GCP` (`binauthz_evaluation_mode`, `enable_binary_authorization`), and then they count for every pod in the cluster.

#### CI/CD walkthrough (read-only unless you have a repository)

Elasticsearch has **no Dockerfile**: the module always uses the prebuilt image (`container_image_source = "prebuilt"`) and only mirrors it. A CI/CD trigger needs a repository with a Dockerfile to build, so on this module it would build your own image — set `container_image_source = "custom"` and supply that Dockerfile, which takes you outside what this module was designed for. *Code only.* With a repository and token you would set:

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Verify with `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`, push a commit, and watch **Cloud Build → History** build and roll out a new image (`kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}'`). Adding `enable_cloud_deploy = true` creates a delivery pipeline (`gcloud deploy delivery-pipelines list --region="$REGION" --project="$PROJECT"`) and one namespace per stage; promotions to `prod` wait for approval. On this module `enable_cloud_deploy` with the default `service_type = "LoadBalancer"` also needs `enable_xpack_security = true` (Lab 4), or the plan refuses it.

#### Explore further

- A stricter policy (`REQUIRE_ATTESTATION`) is set in `Services_GCP`, not here. It counts for the whole project and refuses every image that has not been signed by each attestor in the policy, rollbacks included.

#### Watch out for

- The Binary Authorization policy is a **project-wide singleton**: tightening it affects every workload in every namespace of the project, not just this app.
- Cloud Deploy without the CI/CD trigger is refused at plan time — releases come only from the pipeline.
- Under Cloud Deploy the base-namespace Service is not created; workloads run in per-stage namespaces, each with a new, empty disk; the indices of the baseline do not move there.

#### Revert

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — NFS Storage (Group 13)

> **Objective:** Mount the shared NFS share, prove files written to it survive a pod replacement, and see why Elasticsearch's data must not go there.

**You will:** turn NFS on at a new path · write, restart, read · confirm Elasticsearch's indices are not on the share · turn NFS off again.
**Time:** 20 min · **Cost:** none (shared NFS server) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS). Not required for Elasticsearch — use stateful_pvc instead. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Kubernetes volume name for the mount. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

#### Step 1 — Configure

```hcl
enable_nfs                  = true
nfs_mount_path              = "/srv/shared"        # where this app should write shared files
nfs_volume_name             = "lab-nfs-vol"
```

(`job_active_deadline_seconds` is declared on this module but not forwarded by
`Elasticsearch_GKE/main.tf`, so the foundation's default Job deadline applies whatever you set.)

#### Step 2 — Apply

**Update**. The pod template changes and the pod is replaced (the indices stay on the PVC). ~5 minutes.

#### Step 3 — Verify

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[0].volumeMounts[*]}{.mountPath}{"\t"}{.name}{"\n"}{end}'
# /srv/shared   lab-nfs-vol
kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /srv/shared        # an NFS filesystem (server:/share/<SERVICE>)

# Persistence across a pod replacement
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo lab13-marker > /srv/shared/marker.txt'
kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
kubectl exec -n "$NS" "$WL" -c "$APP" -- cat /srv/shared/marker.txt   # lab13-marker

# Elasticsearch does not write here: the share holds only your marker
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'ls -A /srv/shared; du -sh /usr/share/elasticsearch/data'
# Redis is forced off on this module, so REDIS_HOST stays empty
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'echo NFS=$NFS_SERVER_IP REDIS=$REDIS_HOST'
gcloud compute instances list --project="$PROJECT" --filter="name~nfs" --format="table(name,status,networkInterfaces[0].networkIP)"
```

*Verified on `App_GKE`, Group 13 — mount moved and write–restart–read proven; not re-run on Elasticsearch.*

#### Explore further

- NFS does not change how the pod is replaced: the workload stays a StatefulSet with `RollingUpdate` — check `kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.updateStrategy.type}'`.

#### Watch out for

- **Do not put Elasticsearch's data directory on NFS.** Elasticsearch relies on file locking and fast local I/O; use the per-pod disk (Lab 7). The share is for files *you* want shared, such as snapshot repositories or dictionaries — and Elasticsearch reads them only if you configure it to (`path.repo`, through Lab 5). *Not tested.*
- Lock-based stores (SQLite, LevelDB, bbolt, LMDB) misbehave on NFS; use a per-pod disk (Lab 7) for those.

#### Revert

```hcl
enable_nfs                  = false
nfs_mount_path              = "/mnt/nfs"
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
| `create_cloud_storage` | `false` | **No** | Controls whether the module provisions GCS buckets. Not required for Elasticsearch. |
| `storage_buckets` | `[]` | **No** | Cloud Storage bucket configurations. |
| `gcs_volumes` | `[]` | **No** | GCS Fuse Volumes. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring for storage encryption. |
| `enable_artifact_registry_cmek` | `false` | **No** | Enables CMEK encryption for Artifact Registry. |
| `max_images_to_retain` | `7` | Yes | Image retention guard — only for a module-created registry; no effect on the shared Services_GCP registry. |
| `delete_untagged_images` | `true` | Yes | Same scope as above. |
| `image_retention_days` | `30` | Yes | Same scope as above. |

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

The write must reach the **bucket**, not just succeed in the container — the last command proves it. *Verified on `App_GKE`, Group 14 (as uid 999); not re-run on Elasticsearch.*

Elasticsearch has no bucket of its own (`storage_buckets` defaults to `[]`, and the Elasticsearch configuration adds none). It never reads `/srv/gcs` unless you point a setting at it: **do not mount a bucket at `/usr/share/elasticsearch/data`** — GCS Fuse provides no file locking and the plan refuses a GCS mount at the PVC path anyway.

#### Explore further

- Remove the `uid`/`gid`/mode options and write again. The mount is then owned by root and a non-root process typically gets `Permission denied` — the GKE Fuse driver does not default to a writable owner for non-root users. (The module's fsGroup 1000 may make it group-writable instead.)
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
storage_buckets        = []     # DELETES gs://gcs-<SERVICE>-assets and its objects
create_cloud_storage   = false
manage_storage_kms_iam = false
```

KMS keyrings and keys cannot be deleted in GCP; the key stays (unused) in the project.

---

### Lab 16 — Database Backend (Group 16)

> **Objective:** understand Elasticsearch's "no database" configuration and the guards that keep it consistent.

**You will:** confirm there is no Cloud SQL database, user or proxy · see the plan refuse password rotation · learn which fields in this group do nothing on Elasticsearch.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_database_name` | `"none"` | Yes | Not used for Elasticsearch. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"none"` | Yes | Not used for Elasticsearch. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Not used for Elasticsearch. WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Not used for Elasticsearch. |
| `postgres_extensions` | `[]` | Yes | Not used for Elasticsearch. |
| `enable_mysql_plugins` | `false` | Yes | Not used for Elasticsearch. |
| `mysql_plugins` | `[]` | Yes | Not used for Elasticsearch. |
| `enable_auto_password_rotation` | `false` | Yes | Enables automatic rotation of secrets. Not applicable when database_type is NONE. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a password rotation before restarting pods. |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What applies here.** `Elasticsearch_GKE/main.tf` passes `database_type = "NONE"` and
`enable_cloudsql_volume = false` to the foundation as fixed values — Elasticsearch is its own
store. With them the foundation creates no database, no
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

(`enable_cloudsql_volume` is a hidden group-0 field here, and `main.tf` passes `false` whatever it
holds.)

#### Step 2 — Apply

**Update**. The plan fails with *"enable_auto_password_rotation = true requires database_type to be set to a valid database engine (not "NONE")."*; nothing changes.

#### Step 3 — Verify

```bash
kubectl get pod -n "$NS" -l app="$APP" -o jsonpath='{range .items[0].spec.containers[*]}{.name}{"\n"}{end}'   # no cloud-sql-proxy
kubectl exec -n "$NS" "$WL" -c "$APP" -- sh -c 'printenv | grep -c -E "^DB_(HOST|NAME|USER|PASSWORD)="'   # 0
kubectl get jobs,cronjobs -n "$NS"                                                                 # no db-* jobs
```

*The guards are in the foundation's validation (`App_GKE/validation.tf`); the "no database"
configuration on GKE has not been tested. Group 16
passed on Elasticsearch in the 2026-08-12 baseline, with a
`1/1` pod.*

#### Watch out for

- `database_type` (group 0) has no effect here: `main.tf` passes `"NONE"` whatever it holds.
- `application_database_name` and `application_database_user` default to the literal `"none"`
  and are forwarded, but nothing creates a database for them.

#### Revert

```hcl
enable_auto_password_rotation = false
```

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** see how the foundation backs up Elasticsearch without a Cloud SQL database (a scheduled archive of its data disk), and how to protect its indices yourself.

**You will:** read the `files-export` CronJob · set how long its archives are kept · read what an import does here · snapshot the data disk.
**Time:** 15 min · **Cost:** a disk snapshot (pennies per GB-month) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Backup cron schedule. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files. |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job. Not applicable for Elasticsearch. |
| `backup_source` | `"gcs"` | Yes | Source for backup import. |
| `backup_uri` | `""` | **No** | Not used. The import reads `backup_file`, a file name in the backups bucket. |
| `backup_format` | `"sql"` | Yes | Backup file format. |
| `backup_include_buckets` | `true` | Yes | Also copies the files in the module's own buckets (Lab 14) into the backups bucket. Nothing to copy while `storage_buckets` is empty. |

**What applies here.** With `database_type = "NONE"` the foundation finds no Cloud SQL instance
and creates no `db-export` CronJob. What a site without a database gets depends on whether it has
a disk of its own (`stateful_pvc_enabled`, `true` by default, Lab 7):

- **With the data disk (the default):** the CronJob `$SERVICE-files-export` runs on `backup_schedule`. Its pod
  takes a snapshot of the disk `data-$SERVICE-0`, makes a temporary disk from it and starts the job
  `$SERVICE-files-archive`, which reads that disk read-only and writes
  `backups/backup-<time>.tar.gz` to `gcs-$SERVICE-backups`; snapshot, temporary disk and job are
  removed afterwards, and the running node is not touched. The archive holds the files of the data
  directory as they were at the moment of the snapshot, as after a power cut. It is not an
  Elasticsearch snapshot. `backup_retention_days` is applied by that job: after a new archive is
  complete it removes its own archives older than the value and keeps the newest three.
  `enable_backup_import = true` restores such an archive into a **new** site (deploy it with
  `deploy_application = false`, copy the archive into its backups bucket, then set
  `deploy_application = true`, `enable_backup_import = true` and
  `backup_file = "backups/backup-<time>.tar.gz"`): the pod gets a first step `files-import` that
  runs before Elasticsearch, never unpacks over files and does its work once.
- **Without a disk** (`stateful_pvc_enabled = false`): there is nothing to back up and no job, `backup_schedule` and
  `backup_retention_days` change nothing, and `enable_backup_import = true` is refused at plan
  time.

`backup_retention_days` is not a bucket lifecycle rule. **`backup_uri` is declared on this module
but never passed to the foundation** — it is inert whatever you enter. *Read from the
foundation's code (`App_GKE/files_backup.tf`, `validation.tf`); neither the backup nor a restore
was run on Elasticsearch.*

#### Step 1 — Configure

```hcl
backup_retention_days = 21          # how long the backup job keeps its archives
```

#### Step 2 — Apply

**Update**. Only the backup job's retention setting changes; the workload is not touched. ~2 minutes.

#### Step 3 — Verify

```bash
kubectl get cronjobs -n "$NS"                                                        # no …-db-export; …-files-export, SCHEDULE 0 2 * * *
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(lifecycle_config)"   # one rule: Delete, age 2, prefix unfinished-backups/ (not backup_retention_days)
```

Do not try `enable_backup_import = true` on this running site: it has a data disk, so the plan
passes and the restore step is added. On a site **without** a disk the plan refuses it:
*"enable_backup_import = true, but this site has no database, no disk of its own, no shared disk
and no bucket of its own: there is nothing to restore into."*
*The guard is in the foundation's validation (`App_GKE/validation.tf`); read from the code, not
re-run on Elasticsearch with this message.*

**Protecting Elasticsearch yourself.** Two more layers beside the scheduled archive.

1. **Elasticsearch snapshots** to a repository (a shared filesystem registered under
   `path.repo`, or a GCS repository with credentials). The module configures neither; you would add
   the settings through Lab 5 and register the repository with the `_snapshot` API. *Elasticsearch
   product behaviour, not tested here.*
2. **Snapshot the disk** that holds `/usr/share/elasticsearch/data`:

   ```bash
   PV=$(kubectl get pvc "data-$SERVICE-0" -n "$NS" -o jsonpath='{.spec.volumeName}')
   DISK=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $NF}')
   ZONE=$(kubectl get pv "$PV" -o jsonpath='{.spec.csi.volumeHandle}' | awk -F/ '{print $4}')
   gcloud compute snapshots create "es-lab-$(date +%Y%m%d)" --source-disk="$DISK" \
     --source-disk-zone="$ZONE" --project="$PROJECT"
   ```

   A snapshot of a running node is crash-consistent, not application-consistent; for a clean copy,
   flush first (`es_forward`, then `curl -X POST "$URL/_flush"`) or scale the StatefulSet to 0 and back to 1. *Code only.*

#### Watch out for

- The backups bucket is deleted with the deployment, and the archives in it with it. Copy one
  elsewhere if you want to keep it.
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
| `enable_custom_sql_scripts` | `false` | **No** | Not used for Elasticsearch. |
| `custom_sql_scripts_bucket` | `""` | Yes | Not used for Elasticsearch. |
| `custom_sql_scripts_path` | `""` | Yes | Not used for Elasticsearch. |
| `custom_sql_scripts_use_root` | `false` | Yes | Not used for Elasticsearch. |

Custom SQL scripts run against the app's Cloud SQL database. Elasticsearch has none, and its own
SQL interface is not what this feature targets.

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

The deployment's last operation shows the plan failure, and Elasticsearch still serves (`es_forward`,
then `curl -s -o /dev/null -w "%{http_code}\n" "$URL/"` → 200). *The guard is in the foundation's
validation; the 2026-08-12 test records group 18 as not
applicable by design.*

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** read back the internal load balancer Elasticsearch is published on by default, choose the endpoint form each consumer can reach, then publish the API through a Gateway with authentication on.

**You will:** read the internal address and reach it from inside the VPC · learn which form a GKE and a Cloud Run consumer need · see the plan refuse a public address without authentication · switch the Gateway on and read its certificate and its TCP health check · see why `elasticsearch_endpoint` is unusable behind the Gateway.
**Time:** 40 min · **Cost:** none for the internal load balancer beyond the baseline; while the Gateway is on, a global external Application Load Balancer and a global static IP · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes and pods. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `false` | **No** | Fronts Elasticsearch with a public Gateway (nip.io or your domain). Requires `enable_xpack_security = true` (plan-time check). |
| `application_domains` | `[]` | **No** | Custom domain names for the Gateway. |
| `reserve_static_ip` | `false` | Yes | Reserves a static **external** IP address for the Service. Not usable with the default internal LoadBalancer. |
| `static_ip_name` | `""` | **No** | Name for the static IP address. Leave empty to auto-generate. |

**The three ways in.** Elasticsearch is consumed by other services, not browsers, so what matters
is which address a consumer can reach:

| Configuration | Service | `elasticsearch_endpoint` | Who can use it |
|---|---|---|---|
| Default | L4 **internal** `LoadBalancer`, an address inside the VPC on 9200 | `http://<internal IP>:9200` | GKE consumers and Cloud Run consumers on the same VPC (Direct VPC egress); nobody outside |
| `enable_custom_domain = true` with `enable_xpack_security = true` | `ClusterIP` behind a global Gateway on 443 (`https://<a-b-c-d>.nip.io`; port 80 only redirects) | `http://<Gateway IP>:9200` — **nothing listens there** | Anyone with the password via `api_url` (no port 9200); no consumer via the output |
| Any | — | — | GKE consumers in the same cluster can always use `http://<SERVICE>.<NS>.svc.cluster.local:9200` |

The output takes the Gateway's global address whenever a Gateway exists, and the Gateway only
listens on 80 and 443 — so with a Gateway the output names a port the address does not serve.
*Read from the code (`Elasticsearch_GKE/outputs.tf`, `App_GKE/main.tf`, `App_GKE/gateway.tf`);
the 2026-08-12 baseline recorded the output and the live address disagreeing and wired consumers
to the DNS name instead.*

#### Step 1 — Configure

Read the internal address first (Step 3, first block). Then publish the API. Try it first **without**
`enable_xpack_security`: the plan fails with *"This configuration would expose Elasticsearch on the
internet without authentication…"* and nothing changes. Then:

```hcl
enable_xpack_security = true        # Group 4 — required for any public address
enable_custom_domain  = true        # a Gateway with HTTPS; the Service becomes ClusterIP
```

#### Step 2 — Apply

**Update**. A global IP, a Google-managed certificate and the Gateway are created; the Service
becomes `ClusterIP`, so the **internal address goes away** and consumers wired to it lose
Elasticsearch. The pod is replaced (security). Neither field is update-safe. ~10–20 minutes, and up
to an hour for the certificate.

#### Step 3 — Verify

```bash
# Before the change: an internal L4 load balancer on 9200
kubectl get svc "$SERVICE" -n "$NS" -o wide                 # TYPE LoadBalancer, EXTERNAL-IP a private address, PORT 9200
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.metadata.annotations.networking\.gke\.io/load-balancer-type}{"\n"}'   # Internal
ILB=$(kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
kubectl run es-test -n default --rm -it --image=curlimages/curl --restart=Never -- \
  curl -s -o /dev/null -w '%{http_code}\n' "http://$ILB:9200/"       # 200 (401 with security on) — from inside the VPC
curl -s -m 5 -o /dev/null -w "%{http_code}\n" "http://$ILB:9200/"    # 000 from your workstation — not public

# After the change: the Gateway, its health check and its certificate
kubectl get gateway,httproute,healthcheckpolicy,gcpbackendpolicy -n "$NS"
kubectl get healthcheckpolicy "$PREFIX-health-check-policy" -n "$NS" -o jsonpath='{.spec.default.config}{"\n"}'   # type TCP
gcloud certificate-manager certificates list --project="$PROJECT" --filter="name~$SERVICE" \
  --format="table(name,managed.domains,managed.state)"
export GW_IP=$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}')
export HOST="$(echo "$GW_IP" | tr . -).nip.io"              # the dashed form is the one the certificate covers
PW=$(gcloud secrets versions access latest --secret="secret-$PREFIX-$APP-elastic-password" --project="$PROJECT")
curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/"   # 401 without credentials
es "https://$HOST/_cluster/health?pretty" | grep status     # an answer: signed in
```

Before the change, read the deployment's **Outputs** too: `elasticsearch_endpoint` should be
`http://$ILB:9200`. If the address was not yet assigned when the outputs were computed, the output
falls back to the in-cluster DNS form; run **Update** once more and re-read it. After the change it
names the Gateway's address, and `api_url` is `https://$HOST`. *Code only: the internal form is the
module's default, and both branches of the output are read from the foundation code. Not re-run on
Elasticsearch.*

#### Explore further

- Point a consumer at it: RAGFlow_GKE in the same cluster with
  `elasticsearch_hosts = "http://<SERVICE>.<NS>.svc.cluster.local:9200"`, or RAGFlow_CloudRun with
  the internal address (Gateway off). Pass `elasticsearch_password_secret_id` too when security is on.
- **Own domain on the Gateway:** with the Gateway and security on, `application_domains = ["search.example.com"]`
  replaces the `nip.io` name with a certificate for yours; create an `A` record at the Gateway IP. That serves
  HTTPS on 443 — fine for people with `curl`, not a fix for the output's port. *Verified on
  `App_GKE` (Group 19).*
- With the Gateway on, `timeout_seconds = 600` (Group 4) gives long searches more time:
  `kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.timeoutSec}{"\n"}'` shows `600`.
- Set `network_tags = ["lab-tag", "nfsserver"]` and confirm nothing changes: the value is computed
  into a local that nothing reads (`kubectl get nodes -o wide` shows no new tags).

#### Watch out for

- **`reserve_static_ip = true` with the Internal annotation does not work**: the reserved address
  is external, and an internal load balancer cannot take it. Leave it `false`.
- `service_annotations` is read only when the Service is created. Changing it on a running
  deployment applies green and leaves the load balancer as it is.
- An ephemeral internal address can change if the Service is re-created or the Gateway is switched on
  and off; consumers wired to the IP then point at nothing. The in-cluster DNS name never changes.
- Switching the Gateway on or off changes every address — update consumers.

#### Revert

```hcl
enable_custom_domain  = false
enable_xpack_security = false      # or keep it on: recommended for real data
reserve_static_ip     = false
timeout_seconds       = 300
application_domains   = []
network_tags          = ["nfsserver"]
```

The Gateway, its certificate and its global IP are deleted, and the Service is an internal
`LoadBalancer` again, possibly with another address: read it back as in Step 3.

---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** Require a Google sign-in, limited to named users or groups, before anyone reaches the app.

**You will:** create an OAuth client · switch on the Gateway, with security, and IAP on its backend · see an anonymous request redirected to Google sign-in and an authorised browser session succeed · see why API consumers cannot pass it.
**Time:** 30 min · **Cost:** a global load balancer and IP while the Gateway is on · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only — programmatic creation is deprecated); a Gateway, which is public and so needs `enable_xpack_security = true` (Step 2 sets both); `enable_cdn = false`. You can read this lab without the external setup — Step 2's plan-time guards fire without it.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy (IAP). Not recommended for Elasticsearch — use network policy instead. |
| `iap_authorized_users` | `[]` | Yes | IAP User Allowlist. |
| `iap_authorized_groups` | `[]` | Yes | IAP Group Allowlist. |
| `iap_oauth_client_id` | `""` | Yes | OAuth 2.0 Client ID for IAP. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth 2.0 Client Secret for IAP. |
| `iap_support_email` | `""` | Yes | Support email address for the OAuth consent screen. Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

#### Step 1 — External setup (Console)

1. **APIs & Services → OAuth consent screen**: configure it (type *Internal* if your project is in an organisation, else *External*), with your support email.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web application**. Create it, then edit it and add the authorised redirect URI `https://iap.googleapis.com/v1/oauth/clientIds/<CLIENT_ID>:handleRedirect` (substituting the new client ID).
3. Copy the client ID and secret.

#### Step 2 — Configure

```hcl
enable_xpack_security   = true                       # required for any public address (Lab 4)
enable_custom_domain    = true                       # Gateway with HTTPS
enable_cdn              = false                      # IAP and CDN are mutually exclusive
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_authorized_groups   = []
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
```

Try it first **without** the client ID/secret: the plan fails with *"When enable_iap is true, both iap_oauth_client_id and iap_oauth_client_secret must be provided. Without credentials, IAP is silently disabled and the application is exposed without authentication."* A companion check refuses IAP without at least one authorised user or group. Then fill them in and **Update**. ~10–20 minutes, and up to an hour for a new certificate.

#### Step 3 — Verify

```bash
kubectl get gcpbackendpolicy "$PREFIX-backend-policy" -n "$NS" -o jsonpath='{.spec.default.iap}{"\n"}'   # enabled: true, clientID ...
gcloud projects get-iam-policy "$PROJECT" --flatten="bindings[].members" \
  --filter="bindings.role=roles/iap.httpsResourceAccessor" --format="value(bindings.members)"
export HOST="$(kubectl get gateway "$PREFIX-gateway" -n "$NS" -o jsonpath='{.status.addresses[0].value}' | tr . -).nip.io"
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" "https://$HOST/"
# 302 https://accounts.google.com/...      (anonymous request -> Google sign-in)
```

Open `https://$HOST/_cluster/health` in a browser signed in as an authorised user: after the Google sign-in Elasticsearch asks for its own user name and password (`elastic`, Lab 4), then shows the JSON (*code only*). A user not on the list sees an IAP access-denied page, and an anonymous `curl` gets a `302` to Google sign-in. *The plan-time guards were verified on `App_GKE` (Group 20) and the 302 to Google sign-in on `Odoo_GKE` (Group 20); not re-run on Elasticsearch.*

#### Explore further

- Try `enable_cdn = true` with IAP on: the plan fails — *"Cloud CDN and IAP cannot be enabled together."*

#### Watch out for

- IAP protects only the **Gateway** path. With the Gateway on, the `LoadBalancer` Service becomes `ClusterIP`, so there is no second address (Lab 19); `service_type = "NodePort"` is not converted and is not behind IAP — don't combine them.
- The IAP accessor role is granted at **project** level, so it also opens other IAP-protected apps in the same project to the same people.
- An empty allowlist is refused at plan time rather than locking everyone out.
- **IAP and Elasticsearch rarely fit.** Its callers are programs (RAGFlow, Zammad, scripts) that cannot complete a browser sign-in, which is why the field's own description advises against it. IAP covers only the Gateway: in-cluster consumers using the DNS name bypass it, and with the Gateway off (the default) there is nothing for IAP to attach to.

#### Revert

```hcl
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
enable_custom_domain    = false
enable_xpack_security   = false     # or keep it on: recommended for real data
```

The Gateway is deleted and the Service is internal again (Lab 19). Delete the OAuth client in the Console if you no longer need it.

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** Put a Cloud Armor WAF in front of the app that blocks common attacks and rate-limits clients, and see precisely what `enable_cdn` does on GKE.

**You will:** enable Cloud Armor, which brings a Gateway with it, with security on · find the policy attached to the Gateway's backend service · watch SQLi/XSS probes turn from 401 to 403 · enable CDN out-of-band.
**Time:** 35 min (rule propagation ~5–10 min; a new certificate can take longer) · **Cost:** a Cloud Armor policy (monthly + per-rule charges) and the global load balancer · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Attaches a Cloud Armor security policy to the Gateway backend, and switches the Gateway on. Requires `enable_xpack_security = true`. |
| `admin_ip_ranges` | `[]` | Yes | Admin CIDR ranges allowed for privileged access. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN. Not applicable for Elasticsearch. On GKE it only switches the Gateway on, and so requires `enable_xpack_security = true`. |

#### Step 1 — Configure

```hcl
enable_xpack_security = true                   # required for any public address (Lab 4)
enable_cloud_armor    = true                   # also creates the Gateway
admin_ip_ranges       = ["203.0.113.0/24"]     # documentation range; use your office CIDR in real life
enable_cdn            = true                   # only if IAP (Lab 20) is OFF
```

#### Step 2 — Apply

**Update** (warning: `enable_cloud_armor` and `enable_xpack_security` are not update-safe). The policy, a global IP, a certificate and the Gateway are created, and the Service becomes `ClusterIP` (Lab 19). ~10–20 minutes, and up to an hour for the certificate.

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
PW=$(gcloud secrets versions access latest --secret="secret-$PREFIX-$APP-elastic-password" --project="$PROJECT")
es -o /dev/null -w "normal: %{http_code}\n" "https://$HOST/_cluster/health"
curl -s -o /dev/null -w "xss:    %{http_code}\n" "https://$HOST/?q=%3Cscript%3Ealert(1)%3C/script%3E"
curl -s -o /dev/null -w "sqli:   %{http_code}\n" "https://$HOST/?id=1%27%20OR%20%271%27=%271"
# normal 200; xss 403; sqli 403  (allow ~5-10 minutes after the apply for the rules to take effect)
# (the probes send no password: a 401 comes from Elasticsearch and means the WAF let them through)
```

*Verified on `Odoo_GKE`, Group 21 — XSS/SQLi 403 after ~7 min; not re-run on Elasticsearch.*

The OWASP rules inspect request bodies, and Elasticsearch query DSL can look like an attack (scripts, wildcards). If searches through the Gateway start returning 403, read the load balancer's request log for the rule that fired. In-cluster consumers using the DNS name do not pass through Cloud Armor at all.

Enable CDN yourself (the module cannot), then confirm:

```bash
gcloud compute backend-services update "$BS" --global --project="$PROJECT" --enable-cdn
gcloud compute backend-services describe "$BS" --global --project="$PROJECT" --format="value(enableCDN)"   # True
```

#### Explore further

- Send 600 requests in under a minute (`for i in $(seq 600); do curl -s -o /dev/null -w "%{http_code}\n" "https://$HOST/_cluster/health"; done | sort | uniq -c`) — once the rate-based rule trips, responses switch from `401` (no password) to `429`.
- Add your own public IP (`curl -s https://ifconfig.me`) as `admin_ip_ranges = ["<your-ip>/32"]`; the XSS probe then returns 401 from Elasticsearch instead of 403, because priority 100 allows you before the WAF rules.

#### Watch out for

- Rules take **5–10 minutes** to propagate; an immediate 401 on an attack probe is not a failure.
- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- Armor protects only the Gateway. Consumers inside the cluster do not pass through it.
- CDN caching in front of a search API can serve stale or another caller's results if a response is cacheable; leave CDN off.
- A CDN setting you add out-of-band is managed by GKE's Gateway controller, which may reset it when it reconciles the backend — re-check `enableCDN` after later updates.

#### Revert

```hcl
enable_cloud_armor    = false
admin_ip_ranges       = []
enable_cdn            = false
enable_xpack_security = false     # or keep it on: recommended for real data
```

The policy is detached and deleted, and the Gateway goes with it, because nothing else asks for one. The Service is internal again (Lab 19).

---

### Lab 22 — VPC Service Controls & Audit Logging (Group 22)

> **Objective:** Turn on detailed Cloud Audit Logs for the project, and understand how the module builds — or honestly declines to build — a VPC Service Controls perimeter.

**You will:** enable data-access audit logs and read them back · request a VPC-SC perimeter in dry-run and read the module's own report of whether it was created.
**Time:** 15 min · **Cost:** increased Cloud Logging volume · **Prerequisites / external setup:** **[External setup required for VPC-SC]** the project must belong to an **organisation**, the deployer needs Access Context Manager admin at organisation scope, `admin_ip_ranges` must be non-empty, and a folder-nested project needs `organization_id`. In a RAD-managed project the VPC-SC fields are hidden. Audit logging needs nothing external.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_vpc_sc` | `false` | Yes | Enforces VPC Service Controls perimeters. |
| `vpc_cidr_ranges` | `[]` | Yes | VPC subnet CIDR ranges for VPC-SC network access level. |
| `vpc_sc_dry_run` | `true` | Yes | When true, VPC-SC violations are logged but not blocked. |
| `organization_id` | `""` | Yes | GCP Organization ID for the VPC-SC Access Context Manager policy. |
| `enable_audit_logging` | `false` | **No** | Enables detailed Cloud Audit Logs. |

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

*Verified on `App_GKE`, Group 22; not re-run on Elasticsearch.*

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

2. **Scale** — for this module, don't: the plan refuses anything but `max_instance_count = 1`, because the node runs `discovery.type=single-node` (Lab 4). Scale **up** instead (more memory and a larger heap, Lab 4). On other modules you would change `min_instance_count` / `max_instance_count` and click **Update** on the deployment details page — the module owns the workload spec and the HPA, so scaling is a configuration change, not a manual `kubectl scale` (a manual edit is overridden by the HPA or the next apply). The HPA never scales below 1 replica, so `min_instance_count = 0` does not park the app; to free cluster capacity on a lab project, delete the deployment when you are done (Task 6).

3. **Update the application version** by changing `application_version` via **Update** on the deployment details page; the new tag is mirrored and the pod is replaced (a gap of a minute or more while the JVM starts). The data directory on the disk is upgraded in place and cannot be opened by the older version afterwards — snapshot first (Lab 17). Check your consumers support the new version.

4. **Restart pods** to pick up rotated secrets or a re-pushed image:

   ```bash
   kubectl rollout restart "$WL" -n "$NS" && kubectl rollout status "$WL" -n "$NS" --timeout=300s
   ```

5. **Manage secrets, storage and jobs:**

   ```bash
   kubectl get secrets -n "$NS"
   gcloud secrets list --project="$PROJECT" --filter="name~$SERVICE"
   kubectl get jobs,cronjobs -n "$NS"                       # your own jobs, and …-files-export (Lab 17)
   gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"
   ```

6. **Check what is using the disk** before it fills — Elasticsearch stops allocating shards at
   its disk watermarks (85 % / 90 %) and makes indices read-only at 95 %:

   ```bash
   es_forward                                               # with security on, use es instead of curl -s (Lab 4)
   curl -s "${URL}/_cat/allocation?v"; curl -s "${URL}/_cat/indices?v&s=store.size:desc" | head
   kubectl exec -n "$NS" "$WL" -c "$APP" -- df -h /usr/share/elasticsearch/data
   ```

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — from `kubectl` or the Logs Explorer:

   ```bash
   kubectl logs -n "$NS" "$WL" -c "$APP" --tail=50            # JSON log lines from the Elasticsearch node
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `resource.labels.container_name="elasticsearch"` for the app only, or `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → App_GKE Application - GKE Dashboard**, and review **Alerting → Policies** (CPU and memory utilisation, plus your Lab 10 alert) and **Uptime checks** (empty on an internal address, Lab 10). The **Kubernetes Engine → Workloads** page shows CPU, memory and restart counts per pod.

3. **Load-balancer view** — by default **Network services → Load balancing** lists only the internal L4 load balancer. While a Gateway is on (Labs 19–21) it also shows request rate, latency and backend health, and Cloud Armor decisions appear in the load balancer's request logs (`resource.type="http_load_balancer"`, field `jsonPayload.enforcedSecurityPolicy`).

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques, plus the failure modes observed when the App_GKE foundation was tested group by group on a live project, and Elasticsearch's own.

- **The apply succeeded but there is no workload (no namespace, no pods).** The module discovers the cluster and reads its status by impersonating `resource_creator_identity`; if that impersonation is denied, the status read fails. Older versions treated that as "no cluster" and skipped every Kubernetes resource while reporting success. The module now **fails the plan** with *"Cluster '…' was discovered … but its status could not be read"* and the exact `gcloud … --impersonate-service-account` command to reproduce it. Fix the impersonation grant, or (outside the platform) use the caller identity.
- **Pod not Ready / CrashLoopBackOff:** inspect events and logs:

  ```bash
  kubectl describe pod -n "$NS" <pod>          # Events: scheduling, probe, mount, image errors
  kubectl logs -n "$NS" <pod> -c "$APP" --previous
  ```

  `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory (which reports `OOMKilled`). An `OOMKilled` Elasticsearch usually has a heap too close to the memory limit (Lab 4). Bootstrap-check failures are printed in the log before the node exits.
- **A consumer cannot connect:** check which address it was given. The `elasticsearch_endpoint` output names an address inside the VPC, which nothing outside it can reach, and behind a Gateway it names port 9200, which does not listen there (Lab 19); a Cloud Run consumer cannot resolve `*.svc.cluster.local`; network segmentation (Lab 6) blocks other namespaces; and with security on, the consumer needs the password secret.
- **`curl` to `$URL` cannot connect:** the port-forward ended when the pod was replaced; run `es_forward` again.
- **Indices are gone after a restart:** the data disk is not in use — `stateful_pvc_enabled = false`, `workload_type` or the mount path was changed (Lab 7). `kubectl get pvc -n "$NS"` shows whether the old PVC is still there.
- **`401` everywhere after Lab 4:** security is on; use `es` (Lab 4). The uptime check cannot send credentials (Lab 10).
- **Cluster yellow:** an index asks for replicas a single node cannot place; set `number_of_replicas` to 0 on that index.
- **Init job failed or never ran:** `kubectl get jobs -n "$NS"` and `kubectl logs -n "$NS" job/<name> --all-containers`. A Job that hits `job_active_deadline_seconds` reports `DeadlineExceeded` — on a cold Autopilot cluster, node provisioning counts against the budget. A dependency chain deeper than four levels fails the plan rather than silently not running.
- **Pending pod:** `kubectl describe pod` events show the reason — `exceeded quota` (Lab 8; raise the quota or use binary memory suffixes), `Insufficient cpu/memory` while Autopilot adds a node (wait), or `FailedScaleUp` (project CPU quota — scale down other apps). A PVC `Pending` on SSD often means the regional `SSD_TOTAL_GB` quota is exhausted; use `stateful_pvc_storage_class = "rad-hdd-rwo"`.
- **No external IP / `<pending>`:** `kubectl describe svc "$SERVICE" -n "$NS"`; the events give the reason. The default internal address comes from the VPC subnet. For a public address, an address quota (`IN_USE_ADDRESSES`, `STATIC_ADDRESSES`) may be exhausted — free unused addresses (`gcloud compute addresses list --filter="status=RESERVED"`).
- **Gateway (Labs 19–21) returns 503 / 404 / no TLS:** wait 5–15 minutes after `PROGRAMMED` and up to an hour for the certificate. The health check on this module is TCP on 9200, so a pod that listens is healthy to it. `gcloud compute backend-services get-health` showing `EMPTY` is uninformative; trust the HTTP response through the LB.
- **A setting "applied" but nothing changed:** check the lab's *Watch out for* — `stateful_fs_group`, `service_annotations`/`service_labels` (create-time only), `network_tags`, `application_database_name`/`user`, `cloud_armor_policy_name`, the registry retention settings (inert on a foundation), and misspelt object keys (dropped silently).
- **StatefulSet update fails with "Missing Resource Identity After Update":** a provider bug. Run **Update** again unchanged; in testing the second run completed both times.
- **Image mirror failed (`manifest unknown`):** the tag does not exist in Elastic's registry; there is no `latest`. The workload keeps its previous image.
- **403 / permission errors from the app:** the pod runs as the Kubernetes SA bound by Workload Identity to `gke-sa-<PREFIX>`; each secret the app reads must grant that SA `secretAccessor` (the module does this for secrets it knows about — check with `gcloud secrets get-iam-policy`).

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the Kubernetes workload
and namespace (and with it the data disk), Secret Manager secrets, GCS buckets,
Kubernetes Jobs, any Gateway, static IP and Cloud Armor policy from Labs 19–21, and monitoring objects. Resources owned by **Services_GCP**
(the VPC, GKE cluster, NFS server, registry) are managed separately and are
not removed here.

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 7 / Lab 9 | PersistentVolumeClaims (and their disks) if you turned the data disk off or changed the namespace before deleting | `kubectl get pvc -A \| grep "$SERVICE"`; delete them, then check `gcloud compute disks list --filter="name~pvc"` |
| Lab 11 | Manual Jobs (`lab-cron-manual`) | Removed with the namespace; delete earlier with `kubectl delete job … -n "$NS"` |
| Lab 14 | KMS keyring and `storage-key` (GCP never deletes keys) | Nothing to do; disabled/unused keys cost little. Destroy key versions in **Security → Key Management** if required |
| Lab 17 | Disk snapshots you took of the data disk | `gcloud compute snapshots list --filter="name~es-lab"`, then `gcloud compute snapshots delete` |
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

### Elasticsearch-specific notes for Tasks 3–6

- **Know your three defaults.** Out of the box the API is internal to the VPC, persistent and
  unauthenticated. Turn on security (Lab 4) before anything depends on this deployment; any public
  address needs it.
- **Wire consumers deliberately.** Same cluster: the in-cluster DNS name. Cloud Run: the internal
  load balancer's address. Never the `elasticsearch_endpoint` output while a Gateway is on (Lab 19).
  Keep this deployment running while its consumers are; it is their search store.
- **One node only.** `discovery.type=single-node`; indices with replicas show yellow.
- **Probes are TCP.** They prove the port is open, not that the cluster is green — watch
  `_cluster/health` (Lab 10).
- **Tear-down.** Deleting the deployment deletes the namespace — and the data disk with it — plus
  the password secret. Consumers lose their search back end; delete or re-point them first.

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them. Many are declared only to mirror the foundation: `Elasticsearch_GKE/main.tf` does not pass them on, so changing them has no effect — those rows say so.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | **No** | The description of the module. |
| `module_documentation` | see `variables.tf` | **No** | The URL to the module documentation. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. Elasticsearch_GKE is itself a shared dependency of 40+ other modules (see e.g. RAGFlow_CloudRun), so when this map is unioned with a dependent module's own requires_services during multi-hop chaining, this module's needs must be counted too — not just the leaf module's. |
| `module_services` | see `variables.tf` | **No** | Specify the module services. |
| `credit_cost` | `110` | **No** | Number of platform credits consumed when this module is deployed. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. |
| `require_services_gcp_module` | `true` | **No** | Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. **Not passed on by this wrapper — no effect here.** |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | Enforcement mode for the Binary Authorization policy. Use 'ALWAYS_ALLOW' (default) for initial setup, 'REQUIRE_ATTESTATION' to enforce signed images, or 'ALWAYS_DENY' for lockdown. Only used when enable_binary_authorization is true and Services_GCP has not pre-configured the policy. Not referenced — setting this variable has no effect on deployment in this application module. |
| `stateful_fs_group` | `0` | Yes | Pod `fsGroup`: Kubernetes makes the volume group-writable for this GID and adds it to every container's groups, so a non-root app can write. **Not passed on — `main.tf` always sets fsGroup `1000` (the elasticsearch user).** |
| `resource_creator_identity` | see `variables.tf` | Yes | Creator SA. IAM bindings. |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts (discovery scripts, image mirroring, NFS setup, etc.). Required for cross-project deployments where the Terraform runner does not have direct project permissions. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `backup_file` | `"backup.sql"` | Yes | A bare **filename** in the backup bucket — the module builds the `gs://` URI itself. |
| `container_build_config` | see `variables.tf` | Yes | Cloud Build settings: `dockerfile_path`, `dockerfile_content`, `context_path`, `build_args`, `artifact_repo_name`, `base_image`. **Not passed on — the image is always prebuilt; there is nothing to build.** |
| `container_resources` | see `variables.tf` | Yes | Limits plus optional `cpu_request`, `mem_request` (note: `mem_request`, not `memory_request`), `ephemeral_storage_limit`, `ephemeral_storage_request`. Requests default to the limits. **Not passed on — size the pod with `cpu_limit` and `memory_limit` (Lab 4).** |
| `database_type` | `"POSTGRES"` | **No** | `POSTGRES`, `MYSQL`, a pinned version such as `POSTGRES_17`, or `NONE`. `NONE` also requires `enable_cloudsql_volume = false` (plan-time check). Changing the engine later points the app at a different, empty database. **Not passed on — `main.tf` passes `"NONE"` to the foundation whatever this holds.** |
| `enable_cloudsql_volume` | `true` | Yes | Adds the Cloud SQL Auth Proxy sidecar; the app reaches the DB on `127.0.0.1`. Must be `false` when `database_type = "NONE"` (plan-time check). **Not passed on — `main.tf` passes `false`.** |
| `enable_redis` | `false` | Yes | Injects `REDIS_HOST`, `REDIS_PORT` and (without a password) `REDIS_URL`. Requires a host: `redis_host`, or NFS (plan-time check). Set `false` for apps that do not use Redis. **Not passed on — `main.tf` passes `false`; Redis is off on this module.** |
| `job_execution_wait_timeout` | `900` | Yes | Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. **Not passed on by this wrapper — no effect here.** |
| `network_name` | `""` | Yes | VPC to use; required only when several Services_GCP networks exist. **Not passed on by this wrapper — no effect here.** |
| `prereq_subnet_cidr_override` | `""` | **No** | Inline VPC subnet override. Inline only. **Not passed on by this wrapper — no effect here.** |
| `redis_auth` | `""` | Yes | Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |
| `redis_host` | `""` | Yes | Redis host; empty = the NFS server's IP (Redis is co-hosted on the Services_GCP NFS VM). **Not passed on — `main.tf` passes `""`.** |
| `redis_port` | `"6379"` | Yes | Port; validated as a number at plan time. **Not passed on — `main.tf` passes `"6379"`.** |
| `sql_instance_base_name` | `"app-sql"` | Yes | Base name for an inline instance (standalone only). **Not passed on by this wrapper — no effect here.** |
| `sql_instance_name` | `""` | **No** | Use a specific Cloud SQL instance instead of discovering the Services_GCP one. **Not passed on by this wrapper — no effect here.** |
| `extra_service_ports` | `[]` | Yes | Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod. Mirrors the App_GKE variable to satisfy convention checks; declared but NOT forwarded by this module, so setting it has no effect here. Defaults to an empty list, which renders exactly the Service this module rendered before. |
| `prereq_gke_master_cidr_override` | `""` | **No** | Inline cluster control-plane `/28`. Inline only. **Not passed on by this wrapper — no effect here.** |
| `job_active_deadline_seconds` | `3600` | Yes | Wall-clock budget for a Kubernetes Job, measured from JOB CREATION - not from pod start. On Autopilot that distinction matters: the cluster scales to zero, so the first job after an idle period waits for a node to be provisioned and that wait is deducted from this budget before any work begins. It is also a single budget shared across all backoff_limit retries. Declared here to mirror the Foundation; main.tf does not forward it, so App_GKE's own default applies - the same inert pattern as job_execution_wait_timeout. **Not passed on by this wrapper — no effect here.** |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Change the display name and the image version, and understand which identity fields are immutable |
| Lab 4 — Runtime & Scaling | Turn on X-Pack authentication and read the generated `elastic` password, size the JVM heap against the plan-time 50 % rule, and see why it stays one node |
| Lab 5 — Environment Variables & Secrets | Override Elasticsearch settings through environment variables, inject Secret Manager secrets, and watch credential-looking values get moved into a Kubernetes Secret |
| Lab 6 — GKE Backend & Cluster | Lock the namespace down with a NetworkPolicy, see it cut off consumers in other namespaces, and tune shutdown and rollout timing |
| Lab 7 — StatefulSet / PVC | Inspect the persistent disk Elasticsearch runs on and **prove** an index survives a pod replacement |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized so Jobs and the backup still fit |
| Lab 9 — Reliability | See why a single-node Elasticsearch gets no PodDisruptionBudget, and add zone-spread constraints |
| Lab 10 — Observability | Read the TCP probes that drive the pod, add a custom alert, and see why an uptime check has nothing to probe on an internal address |
| Lab 11 — Workload Automation | Run ordered initialization Jobs that create an index over the in-cluster endpoint, a scheduled health CronJob and a sibling service |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | Mount the shared NFS share, prove files survive a restart, and see why Elasticsearch's data must not go there |
| Lab 14 — Cloud Storage | Provision a bucket, mount it into the pod with GCS Fuse as the Elasticsearch user, and encrypt it with CMEK |
| Lab 16 — Database Backend | Understand Elasticsearch's "no database" configuration and the plan-time guards that keep it consistent |
| Lab 17 — Backup & Maintenance | See how the data disk is backed up without a database, and how to protect indices with snapshots of your own |
| Lab 18 — Custom SQL Scripts | See why custom SQL scripts are refused on Elasticsearch, which has no SQL database |
| Lab 19 — Access & Networking | Read back the internal load balancer, pick the endpoint form each consumer can use, then publish the API through a Gateway with authentication on |
| Lab 20 — Identity-Aware Proxy | Require Google sign-in in front of the API with IAP, and see why API consumers cannot pass it |
| Lab 21 — Cloud Armor & CDN | Attach a Cloud Armor WAF that blocks SQLi/XSS and rate-limits, and see what `enable_cdn` does and does not do |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
