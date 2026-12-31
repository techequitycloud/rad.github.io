---
title: "Temporal on GKE Autopilot \u2014 Lab Guide"
description: "Hands-on lab: deploy Temporal on GKE Autopilot in your own Google Cloud project — guided setup, verification, operations, observability, and teardown."
---

# Temporal on GKE Autopilot — Lab Guide

📖 **[Configuration Guide](https://docs.radmodules.dev/docs/modules/Temporal_GKE)**

## Overview

**Estimated time:** core path (Tasks 1–2) about 30–45 minutes, most of it waiting for the first
deploy and the schema set-up; each feature lab 10–30 minutes; every lab end to end about 6–7
hours.

Temporal is an open-source durable-execution platform: you write workflows as ordinary code in an
SDK, and the Temporal server persists every step so that workflows survive crashes, retries and
long waits. Your own **workers** run the code; the server stores history, schedules tasks and
answers the SDKs over **gRPC on port 7233**. Temporal has **no authentication of its own**: any
client that reaches port 7233 can start, signal, query and terminate workflows and read their
payloads, and the Web UI has no login.

The **Temporal on GKE Autopilot** module deploys the official all-in-one image
`temporalio/auto-setup` (prebuilt, mirrored into Artifact Registry, `application_version = "1.25.0"`
by default) as a single-replica **Deployment** that runs the frontend, history, matching and
worker services in one container (`SERVICES = frontend,history,matching,worker`). On first start
the image's own set-up script creates the schemas; no init job is used. Persistence is
**PostgreSQL on the shared Services_GCP Cloud SQL instance**, but not through the foundation's
usual database path: the module sets the foundation's `database_type` to `NONE` and instead
creates a database user, a main database and a `_visibility` database itself (with a generated
32-character password stored in Secret Manager as `POSTGRES_PWD`). The server connects **directly
to the instance's private IP on 5432 with TLS** — there is no Cloud SQL Auth Proxy sidecar.

A second workload, the **Temporal Web UI** (`temporalio/ui:2.34.0`, port 8080), is deployed as
`<service>-ui` and told to reach the frontend at `<service>:7233` inside the namespace. Both the
frontend Service and the UI Service are **`ClusterIP`**: by default nothing about this deployment
is reachable from outside the cluster. You open the UI with `kubectl port-forward`, and workers
reach the frontend inside the cluster or, if you choose, over an internal (VPC-only) load
balancer. The module refuses at plan time to publish Temporal publicly without IAP (Lab 19).
Everything else — namespace, secrets, jobs, security and monitoring — comes from the App_GKE
foundation.

This lab is about operating the **GKE module and the Google Cloud platform**, not about writing
workflows. It is many labs in one: everyone deploys and verifies a baseline, then you pick the
feature labs you care about from the menu below.

### How this lab is organised

- **Part 1 — Core (Tasks 1–2).** Deploy a baseline with the defaults and verify it: the server
  and UI pods, the databases, and the UI reaching the frontend. Everyone does this.
- **Part 2 — Feature labs.** One lab per variable group on the deployment form, numbered by
  group (Lab 4 = Group 4). On this module Group 5 holds environment variables and secrets,
  Group 15 holds Temporal's own database and visibility settings, Group 16 the foundation's
  database configuration, Group 18 custom SQL and Group 20 IAP. After the baseline the labs are
  independent of each other and can be run in any order. Each states its objective, time, cost
  and prerequisites, then walks you through configure → apply → verify → explore → revert. Several
  groups are deliberately inert on Temporal (the foundation's database, NFS, probes); their labs
  explain why.
- **Part 3 — Operate, observe, troubleshoot, tear down (Tasks 3–6).**

### What was tested, and how

This lab was put together from tests of the shared Foundation code and earlier deployments of this
catalogue. Not every step was run again on this module. Each *Verify* step says what it rests on:

- *Verified on* another module: the step was run there, and this module uses the same Foundation
  code.
- *Code only*: the step describes what the code does and has not been run.

---

### Lab menu

| Lab | Group | Objective (what you will be able to do) | Time | Adds cost? | External setup |
|---|---|---|---|---|---|
| Task 1 | 1 | Deploy Temporal with defaults, open the Web UI through a port-forward, and find every resource it created, including its two databases | 30–45 min | Baseline | None |
| [Lab 2](#lab-2--deployment-identity-group-2) | 2 | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear | 15 min | No (alert/dashboard only) | None |
| [Lab 3](#lab-3--application-identity-group-3) | 3 | Rename what operators see without touching resource names, and understand what a Temporal version change involves | 10 min | No | None |
| [Lab 4](#lab-4--runtime--scaling-group-4) | 4 | Size the all-in-one server through the fields that are live here, and see why it stays at one replica | 20 min | Yes (a bigger pod) | None |
| [Lab 5](#lab-5--environment-variables--secrets-group-5) | 5 | Pass the server extra settings and a Secret Manager secret, and see which built-in variables you must not override | 20 min | Negligible (one secret) | None |
| [Lab 6](#lab-6--gke-backend-config-group-6) | 6 | Tune the Service and rollout settings, and see why network segmentation cuts Temporal off from its database | 25 min | No | None |
| [Lab 7](#lab-7--statefulset--pvc-group-7) | 7 | See why Temporal needs no per-pod disk, and what the StatefulSet settings would add | 10 min | No | None |
| [Lab 8](#lab-8--resource-quota-group-8) | 8 | Cap what the namespace may consume with a ResourceQuota sized for the server, the UI and a rollout | 15 min | No | None |
| [Lab 9](#lab-9--reliability-group-9) | 9 | See why one replica gets no PodDisruptionBudget, and what the spread settings add | 15 min | No | None |
| [Lab 10](#lab-10--observability-group-10) | 10 | Read the fixed TCP probes, see why the probe fields on the form are inert, and add a custom alert | 20 min | No | None |
| [Lab 11](#lab-11--workload-automation-group-11) | 11 | Pin the Web UI version, run ordered Jobs and a CronJob, and add a sibling next to the UI | 30 min | Small (one extra pod) | None |
| [Lab 12](#lab-12--cicd-group-12) | 12 | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline | 20 min (BinAuthz) | No | **CI/CD and Cloud Deploy need a GitHub repo + token** |
| [Lab 13](#lab-13--nfs-storage-group-13) | 13 | See that the NFS settings have nothing to store for Temporal | 5 min | No | None |
| [Lab 14](#lab-14--cloud-storage-group-14) | 14 | Provision a bucket and mount it into the pod with GCS Fuse, and see what Temporal does with it | 25 min | Small (bucket) | None |
| [Lab 15](#lab-15--database-backend-group-15) | 15 | Read back Temporal's own databases, user and history-shard count, and learn which of these fields can never change | 20 min | No | Elasticsearch optional |
| [Lab 16](#lab-16--database-configuration-group-16) | 16 | See why the foundation's rotation and env-alias fields do nothing on Temporal | 10 min | No | None |
| [Lab 17](#lab-17--backup--maintenance-group-17) | 17 | See why the foundation's backup has nothing to act on here, and how to back up Temporal's databases | 15 min | No | None |
| [Lab 18](#lab-18--custom-sql-scripts-group-18) | 18 | See the plan refuse custom SQL scripts on a module whose foundation database is `NONE` | 5 min | No | None |
| [Lab 19](#lab-19--access--networking-group-19) | 19 | Choose how workers reach the frontend — in-cluster or an internal load balancer — and see the plan refuse a public one | 30 min | Small (internal LB) | None |
| [Lab 20](#lab-20--identity-aware-proxy-group-20) | 20 | Read through putting the frontend behind a Gateway with IAP, the only public option the module allows | 15 min (read-through) | Yes if applied | **OAuth consent screen + OAuth client** |
| [Lab 21](#lab-21--cloud-armor--cdn-group-21) | 21 | See why Cloud Armor and CDN require IAP on this module, and what they would protect | 10 min | Yes if applied | **IAP (Lab 20)** |
| [Lab 22](#lab-22--vpc-service-controls--audit-logging-group-22) | 22 | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run | 15 min | Yes (log volume) | **VPC-SC needs an organisation** |

---

## Objectives

By the end of this lab you will be able to:

- Deploy Temporal from the RAD platform, open its Web UI through a port-forward, and locate every
  resource it provisions in the cluster, in Cloud SQL and in the project.
- Explain how the server reaches PostgreSQL (direct private IP with TLS, no proxy) and how the UI
  reaches the frontend (`<service>:7233` inside the namespace).
- Expose the frontend to workers safely — in-cluster or over an internal load balancer — and
  recognise the configurations the module refuses.
- Change any group of settings on a running deployment, and prove each change took effect by
  reading the deployed workload, job or policy back.
- Recognise the settings this module shows but does not use.
- Operate, observe, troubleshoot and tear down the deployment.

---

## Prerequisites

- **Services_GCP** (provides the VPC, GKE Autopilot cluster, Cloud SQL PostgreSQL instance,
  Artifact Registry, and shared service accounts this module depends on). You do not need to
  deploy this yourself first — the platform automatically detects whether it already exists in
  the target project and provisions it before this module if not (see Task 1).
- A Google Cloud project with **billing enabled**.
- **gcloud CLI** and **kubectl** installed, plus the `gke-gcloud-auth-plugin`
  (`gcloud components install gke-gcloud-auth-plugin`); `gcloud auth login` and
  `gcloud auth application-default login` completed.
- **Project Owner** (or equivalent) IAM on the project, so you can read the cluster, Cloud SQL,
  Secret Manager and Monitoring. `kubectl` needs at least **Kubernetes Engine Developer**.
- **Bringing your own project?** Before the first deploy into it, RAD asks you to run one set-up script: choose **Copy for Cloud Shell**, paste it into Cloud Shell as a project Owner, and type `yes` when it asks. The script proves that you control the project and gives RAD's deployment service account the roles it needs, never **Owner**. A project RAD creates for you needs neither.
- **Advanced mode for later changes.** The create form asks only for the first page of inputs (and, in a project RAD creates for you, little more than the tenant name and region). Every other input — including every setting in the feature labs below — is changed afterwards with **Update** on the deployment's page after ticking **Enable advanced mode**, which is open to every account while builds are included in the price (on a lab environment, only an administrator can use it). Updates never carry a module fee.
- **RAD platform access** with permission to deploy modules into the project.
- `curl` and `python3` on your workstation. The `temporal` CLI on your workstation is optional
  (Task 2).

Set these shell variables once; every task and lab below reuses them:

```bash
export PROJECT="<your-project-id>"
export REGION="us-central1"     # the region you deploy into
export APP="temporal"           # application_name (Group 3) — change if you chose another
export TENANT="demo"            # tenant_id (Group 1)

# Connect to the GKE cluster provided by Services_GCP
export CLUSTER=$(gcloud container clusters list --project="$PROJECT" --format="value(name)" --limit=1)
export LOCATION=$(gcloud container clusters list --project="$PROJECT" --format="value(location)" --limit=1)
gcloud container clusters get-credentials "$CLUSTER" --location="$LOCATION" --project="$PROJECT"

# Derived names. The module names everything after the SERVICE NAME:
#   service_name = application_name + tenant_id + an 8-character hash
# and, unless you set namespace_name, the namespace has the same name.
export NS=$(kubectl get ns -o name | cut -d/ -f2 | grep -E "^${APP}${TENANT}[0-9a-f]{8}$" | head -1)
export SERVICE="$NS"                       # Deployment / frontend Service / job prefix
export PREFIX="${SERVICE#${APP}}"          # tenant prefix, e.g. demo1a2b3c4d — also the DB user and DB name
export WL="deploy/$SERVICE"                # the Temporal server runs as a Deployment
export UI="$SERVICE-ui"                    # the Web UI Deployment and Service
# If the project has several database servers, this takes the first: compare it with
# the site's output database_instance_name.
export INSTANCE=$(gcloud sql instances list --project="$PROJECT" --format="value(name)" --filter="databaseVersion~POSTGRES" | head -1)
echo "Cluster=$CLUSTER  Namespace=$NS  Service=$SERVICE  TenantPrefix=$PREFIX  SQL=$INSTANCE"

# Two helpers used below:
# podenv    - the environment the Temporal container was given, read from the pod spec
podenv() { kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}={.value}{.valueFrom.secretKeyRef.name}{"\n"}{end}'; }
# incluster - run curl from a throwaway pod inside the namespace
incluster() { kubectl run "lab-curl-$RANDOM" -n "$NS" --rm -i --restart=Never --quiet \
  --image=curlimages/curl -- "$@"; }
```

Run the derived-name block again after Task 1, once the namespace exists. If several Cloud SQL
instances exist, set `INSTANCE` to the Services_GCP PostgreSQL one.

---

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

What the defaults give you: one Temporal server pod (2 vCPU / 4 GiB limits) and exactly one
replica (`min_instance_count = max_instance_count = 1`, so the HPA stays at 1 pod); a **Deployment**
with the **RollingUpdate** strategy; a `ClusterIP` Service `$SERVICE` on **7233**, advertised as
HTTP/2 cleartext (`container_protocol = "h2c"`); TCP startup and liveness probes on 7233; the Web
UI as a second Deployment and `ClusterIP` Service `<service>-ui` on 8080; on the shared Cloud SQL
instance a user `<prefix>` and two databases, `<prefix>` and `<prefix>_visibility`; the database
password in Secret Manager and in a Kubernetes Secret; no Gateway, no external IP, no NFS, no
Redis, no proxy sidecar and no init job; and a backups bucket `gcs-<service>-backups`.

1. Open **Solutions → Solution Catalog → RAD modules** in the RAD platform top navigation, open **Temporal (GKE)** from the **Platform Modules** list, and choose **Configuration Form** under *How would you like to configure this deployment?* (the form opens on the **Conversational Assistant** if you hold purchased credits or are a partner or administrator). Set `project_id`, keep every other default, and click **Deploy Module**. Review the estimated cost in the **Deployment Confirmation** dialog and click **Submit** (if the dialog adds a confirmation step, such as verifying a project you bring, complete it and click **Confirm**). The deployment status page opens with real-time logs.

2. The platform deploys Services_GCP first if the project does not have it, then creates the
   database user, the two databases and the password secret, mirrors the two images into
   Artifact Registry (there is no build), and creates the namespace, the secret sync, the server
   and the UI. On its first start the server runs its schema set-up against both databases before
   it starts serving; the startup probe allows 5 minutes for that. A first deploy takes roughly
   **15–30 minutes**.

   > On a brand-new cluster the first apply can finish before Kubernetes custom resources (such as
   > the Secret Manager sync) are registered. The platform's create pipeline runs a second,
   > Kubernetes-aware apply automatically; expect two apply phases in the log.

3. When the deployment shows success, re-run the derived-name block from **Prerequisites** so
   `NS`, `SERVICE`, `PREFIX` and `UI` are populated, then list what is in the namespace:

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb,jobs,cronjobs -n "$NS"
   ```

   Expect two Deployments, `$SERVICE` and `$UI`, each with one `1/1` pod; two `ClusterIP`
   Services (`$SERVICE` on 7233, `$UI` on 8080); an HPA with 1 to 1 pods, no PodDisruptionBudget (one replica), no
   jobs or CronJobs, and no Gateway.

4. There is no public address. The deployment's **Outputs** show a `service_url` that is the
   in-cluster name; workers in the cluster use `$SERVICE.$NS.svc.cluster.local:7233`. Lab 19
   shows the internal-load-balancer option for workers outside the cluster.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `project_id` | *(required)* | **No** | The GCP project ID where resources are deployed. (e.g., 'my-project-123') |
| `region` | `"us-central1"` | **No** | GCP region for resource deployment. Leave empty to auto-discover from Services_GCP. (e.g., 'us-central1') |
| `tenant_id` | `"demo"` | **No** | Tenant identifier used in resource naming. Shared by every module deployed to the same tenant in this project — reuse it to share that tenant's cloud resources, or change it to create a separate namespace. Must be 1-7 lowercase alphanumeric characters, no hyphens (e.g. prod, dev, t1) -- the cap is set by GCP's 30-character service-account ID limit. |

## Task 2 — Access & verify the baseline [Manual]

1. **Server health.** The probes are TCP on 7233 — there is no HTTP health endpoint on the
   frontend. A `1/1 Ready` pod with 0 restarts means the startup probe passed, which happens only
   after the schema set-up has finished and the frontend is listening:

   ```bash
   kubectl get pods -n "$NS" -o wide
   kubectl logs -n "$NS" "$WL" --tail=200 | grep -i -E "schema|error" | tail -20
   ```

   *The 2026-08-12 record observed `1/1 Running` with 0 restarts.*

2. **Check how the server reaches PostgreSQL:**

   ```bash
   podenv | grep -E "^(DB|DB_PORT|POSTGRES_SEEDS|POSTGRES_USER|POSTGRES_PWD|DBNAME|VISIBILITY_DBNAME|NUM_HISTORY_SHARDS|SERVICES|SQL_TLS_ENABLED|PGSSLMODE)="
   # DB=postgres12  DB_PORT=5432  POSTGRES_SEEDS=<the Cloud SQL private IP>
   # POSTGRES_USER=<PREFIX>  DBNAME=<PREFIX>  VISIBILITY_DBNAME=<PREFIX>_visibility
   # POSTGRES_PWD=<PREFIX>-secrets ... (a secretKeyRef: the value is in a Kubernetes Secret)
   # NUM_HISTORY_SHARDS=4  SERVICES=frontend,history,matching,worker  SQL_TLS_ENABLED=true  PGSSLMODE=require
   gcloud sql instances describe "$INSTANCE" --project="$PROJECT" --format="value(ipAddresses[].ipAddress)"
   gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep "$PREFIX"
   gcloud sql users list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep "$PREFIX"
   ```

   `POSTGRES_SEEDS` equals the instance's private IP, and both databases and the user exist. A
   secret-backed variable has an **empty** `.value` in the pod spec — read `valueFrom` before
   concluding it is missing.

3. **Open the Web UI** and prove it reaches the frontend:

   ```bash
   kubectl port-forward -n "$NS" svc/"$UI" 8080:8080
   # in a second terminal:
   curl -s http://localhost:8080/api/v1/namespaces | python3 -m json.tool | head -30
   ```

   The API returns the registered Temporal namespaces as JSON (the set-up script registers a
   `default` namespace). That one request travels UI → frontend gRPC on `$SERVICE:7233` → Cloud
   SQL, so it proves the whole chain. Then open `http://localhost:8080` in a browser. *The
   2026-07-30 solution campaign verified Temporal exactly this way; the 2026-08-12 record saw the
   UI answer 200 on 8080.* The UI has no login: anyone who can port-forward into the namespace can
   read workflow payloads and terminate workflows.

4. **Optional — talk to the frontend with the `temporal` CLI.** With the CLI installed locally:

   ```bash
   kubectl port-forward -n "$NS" svc/"$SERVICE" 7233:7233
   # in a second terminal:
   temporal operator namespace list --address localhost:7233
   ```

   *Not exercised in the reused records.* This is the same address an SDK worker uses; inside the
   cluster it is `$SERVICE.$NS.svc.cluster.local:7233`.

5. **See what the baseline provisioned:**

   ```bash
   gcloud secrets list --project="$PROJECT" --filter="name~${PREFIX}-${APP}" --format="value(name)"
   # secret-<PREFIX>-temporal-temporal-db-password
   gcloud storage buckets list --project="$PROJECT" --filter="name~${SERVICE}" --format="value(name)"   # gcs-<SERVICE>-backups
   kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[*].name}{"\n"}'          # one container: no proxy sidecar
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

Click **Update**. Expect notification channels, two alert policies and a dashboard to be **created**, and labels to be **updated in place** on the namespace, Deployment, Service account objects and buckets. Nothing is replaced. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get ns "$NS" --show-labels | tr ',' '\n' | grep -E "env=|cost-team="
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.labels}{"\n"}'          # contains cost-team: platform
gcloud storage buckets describe "gs://gcs-$SERVICE-backups" --format="yaml(labels)"

gcloud beta monitoring channels list --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,type,labels.email_address)"
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~$SERVICE" \
  --format="table(displayName,enabled)"                                      # cpu- and memory-utilization-alert
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "GKE Dashboard"
```

Expected: both labels present on all three; a channel `$SERVICE-notification-0` with your address; `$SERVICE-cpu-utilization-alert` and `$SERVICE-memory-utilization-alert`; a dashboard `App_GKE Application - GKE Dashboard (…)`. Google sends a verification email to new notification addresses.

The Cloud SQL databases and user are created by this module's own resources, which do not take
labels; the database **password secret** does carry `resource_labels`.

#### Explore further

- Add a second address and confirm a second channel `…-notification-1` appears.

#### Watch out for

- Labels must be lowercase keys/values (GCP label rules). An invalid label fails the apply on the first GCP resource that rejects it.
- `support_users` is for alerting only. It grants nothing in Temporal, which has no users.

#### Revert

```hcl
support_users   = []
resource_labels = {}
```

Reverting deletes the channels, alerts and dashboard (unless another monitoring feature keeps monitoring switched on).

---

### Lab 3 — Application Identity (Group 3)

> **Objective:** Change what operators see about the application without disturbing any resource name, and understand what changing the Temporal version involves.

**You will:** set a display name and description and find where they surface · understand why `application_name` is fixed · read what an `application_version` change does to the schema.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` makes the dashboard exist, which is where the display name shows.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_name` | `"temporal"` | **No** | Internal identifier for the application. Used in resource names and labels. Must be lowercase, start with a letter, no spaces. (e.g., 'temporal') |
| `application_display_name` | `"Temporal"` | Yes | Human-readable name for the application. |
| `application_description` | see `variables.tf` | Yes | Brief description of the application's purpose. |
| `application_version` | `"1.25.0"` | Yes | [Temporal] Server and admin-tools image tag. Determines the version of the Temporal server and the schema migration tool. Pin to a specific version; schema migrations must be run before upgrading. (e.g., '1.25.0') |

#### Step 1 — Configure

```hcl
application_display_name = "Lab Temporal"                    # shows up in the dashboard title
application_description  = "Lab Temporal server"             # documentation only
```

`application_name` names the namespace, the Deployment, the Services and the password secret.
Changing it on a running deployment creates a second Temporal beside the first — and, because the
database user and database names are derived from the **tenant** prefix rather than the service
name, the new deployment would try to create the **same** user and databases as the old one (see
Lab 15).

#### Step 2 — Apply

**Update**. Only the dashboard is updated in place; no workload change. ~3 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud monitoring dashboards list --project="$PROJECT" --format="value(displayName)" | grep "Lab Temporal"
kubectl get "$WL" -n "$NS" -o jsonpath='{.metadata.name}{"\n"}'     # still $SERVICE — names did not move
```

#### Explore further

- **Version change:** `application_version` selects the `temporalio/auto-setup` tag. A new tag is
  mirrored (no build) and the pod is replaced; on start, the set-up script brings both schemas up
  to the new version before the server serves. Read the Temporal release notes first: upgrades
  are supported one minor version at a time, and a schema moved forward cannot be moved back.
  Back up the two databases first (Lab 17). *Code only on Temporal.*

#### Watch out for

- The description says the tag applies to the *"Server and admin-tools image"*. Only the server
  image (`temporalio/auto-setup`) uses it; no admin-tools image is deployed. The UI has its own
  version field (Lab 11).
- The module's checked-in `config/deploy.tfvars` sets `application_version = "latest"`. Avoid
  that on anything you keep: `latest` can move the schema forward on any re-mirror.

#### Revert

```hcl
application_display_name = "Temporal"
application_description  = "<the value you had>"
```

---

### Lab 4 — Runtime & Scaling (Group 4)

> **Objective:** Size the all-in-one Temporal server through the fields that are live on this module, and see why it stays at one replica.

**You will:** resize the server with `cpu_limit`/`memory_limit` · read why `container_resources` is not the field to use · understand `container_protocol` · read why the server stays at one replica.
**Time:** 20 min · **Cost:** a bigger pod is billed for its larger requests · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `deploy_application` | `true` | **No** | Controls whether the Kubernetes workload is deployed. Set false to provision infrastructure (Cloud SQL databases, secrets, namespace) without deploying the Temporal server pods. |
| `enable_vertical_pod_autoscaling` | `false` | **No** | Enables Vertical Pod Autoscaling (VPA) for the Temporal server deployment. |
| `container_image_source` | `"prebuilt"` | **No** | Determines how the container image is sourced. Temporal always uses 'prebuilt'. |
| `min_instance_count` | `1` | Yes | Minimum number of Temporal server pod replicas. All Temporal services run in a single all-in-one pod. (e.g., 1) |
| `max_instance_count` | `1` | Yes | Maximum number of Temporal server pod replicas. (e.g., 1) |
| `container_image` | `""` | Yes | Override image URI. Leave empty to use the official Temporal all-in-one image (temporalio/auto-setup). |
| `timeout_seconds` | `300` | Yes | Maximum duration in seconds the load balancer waits for a backend pod response. (e.g., 300) |
| `container_protocol` | `"h2c"` | Yes | HTTP protocol version used by the Kubernetes Service backend. Temporal gRPC typically uses h2c (HTTP/2 cleartext). (e.g., 'h2c') |
| `enable_image_mirroring` | `true` | **No** | Mirrors the Temporal server image from Docker Hub into Artifact Registry before deployment. Recommended — enables Binary Authorization attestation and avoids Docker Hub rate limits. |
| `cloudsql_volume_mount_path` | `"/cloudsql"` | Yes | Not used for Temporal — Cloud SQL is accessed via private IP without the proxy sidecar. |
| `service_annotations` | see `variables.tf` | Yes | Annotations on the Kubernetes Service. The default makes a LoadBalancer INTERNAL: an RFC1918 address reachable from the VPC (workers on GKE, or on Cloud Run over Direct VPC egress) and never from the internet. Temporal has no authentication of its own, so a public LoadBalancer is refused at plan time. |
| `service_labels` | `{}` | Yes | Custom labels applied specifically to the Kubernetes Service resource. |
| `cpu_limit` | `"2000m"` | Yes | [Temporal] CPU limit for the Temporal all-in-one server container. All four Temporal services share this allocation. (e.g., '2000m') |
| `memory_limit` | `"4Gi"` | Yes | [Temporal] Memory limit for the Temporal all-in-one server container. All four Temporal services share this allocation. (e.g., '4Gi') |

**Which size fields are live.** `cpu_limit` and `memory_limit` (default 2 vCPU / 4 GiB, shared by
all four Temporal services in the one container) are passed into the Temporal configuration and
reach the pod. The hidden `container_resources` field (Appendix) is not passed on by this module
at all. A changed size replaces the pod.

**`container_protocol = "h2c"`** marks the frontend Service port as HTTP/2 cleartext
(`appProtocol: kubernetes.io/h2c`). It matters only to a Google load balancer in front of the
Service (the Gateway in Lab 20); gRPC clients inside the cluster connect to 7233 directly either
way. Do not set `http1` if you plan to use the Gateway — gRPC needs HTTP/2.

**Why one replica.** All four Temporal services run in one container, and the set-up script runs
on every start. Scaling the all-in-one image to more than one replica was never tested here;
production Temporal clusters run the services as separate deployments, which this module does not
provide. Keep `min_instance_count = max_instance_count = 1`. On GKE there is no scale-to-zero, so
timers and scheduled workflows keep firing.

**`container_image_source`** is `prebuilt` and `container_build_config` has nothing to build — the
module ships no Dockerfile. `cloudsql_volume_mount_path` is inert: there is no proxy.

#### Step 1 — Configure

```hcl
cpu_limit    = "2000m"
memory_limit = "6Gi"          # the pod is replaced with this size (see Verify)
timeout_seconds = 600         # only used by a Gateway (Lab 20)
```

#### Step 2 — Apply

**Update**. The pod is replaced with the new size. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get hpa -n "$NS"                                              # MINPODS 1  MAXPODS 1: the pod is never doubled
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].resources}{"\n"}'
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.spec.ports[0].port}{"  "}{.spec.ports[0].appProtocol}{"\n"}'   # 7233  kubernetes.io/h2c
```

Expected: the Deployment shows the size you set (`2` CPU / `6Gi`; Autopilot can round a size up to
one it allows), and the pod is replaced with it. The databases keep all state. *Read from the code
(`App_GKE/container_sizes.tf`); the linked record is older.*

#### Explore further

- `enable_vertical_pod_autoscaling = true` (with `min_instance_count = 1`) adds a VPA that resizes
  the pod by recreating it — read its recommendation with `kubectl get vpa -n "$NS"` before
  trusting it. *Code only on Temporal.*

#### Watch out for

- **Autopilot bills requests**, and with no requests set they equal the limits: 2 vCPU / 4 GiB is
  a substantial pod. On a small lab project the UI pod has sat `Pending` for CPU until other apps
  were scaled down (2026-07-30 record).
- `service_annotations` (the Internal load-balancer annotation, Lab 19) and `service_labels` are
  create-time only on the Service.

#### Revert

```hcl
memory_limit    = "4Gi"
timeout_seconds = 300
```

---

### Lab 5 — Environment Variables & Secrets (Group 5)

> **Objective:** Pass the Temporal server extra settings and a Secret Manager secret, and learn which built-in variables must not be overridden.

**You will:** add a plain env var and a Secret Manager reference · watch a token-named value move into a Kubernetes Secret · read the list of variables the module already sets.
**Time:** 20 min · **Cost:** negligible (one secret) · **Prerequisites / external setup:** none — you create the secret in Step 1.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `environment_variables` | `{}` | Yes | Extra environment variables merged into the Temporal server container. Override built-in defaults (DB, POSTGRES_SEEDS, SERVICES, etc.) with caution. |
| `secret_environment_variables` | `{}` | Yes | Secret Manager secret references injected as environment variables. |
| `protect_sensitive_environment_variables` | `true` | Yes | Moves any `environment_variables` entry whose name ends in `PASSWORD`, `PASS`, `SECRET`, `TOKEN`, `API_KEY`, `PRIVATE_KEY`, `ACCESS_KEY`, `CLIENT_SECRET`, `CREDENTIALS`… into the Kubernetes Secret `<PREFIX>-explicit-secrets`, injected under the same name. |
| `secret_rotation_period` | `"2592000s"` | Yes | Secret rotation schedule. (e.g., '2592000s' for 30 days) |
| `secret_propagation_delay` | `30` | Yes | Time in seconds to wait after a secret is created before proceeding. (e.g., 30) |

**What the module already sets.** The server's database and topology come from environment
variables the module sets: `DB`, `DB_PORT`, `POSTGRES_SEEDS`, `POSTGRES_USER`, `POSTGRES_PWD`,
`DBNAME`, `VISIBILITY_DBNAME`, `NUM_HISTORY_SHARDS`, `SERVICES`, and the TLS settings
`PGSSLMODE`, `SQL_TLS_ENABLED`, `SQL_TLS_DISABLE_HOST_VERIFICATION`, `POSTGRES_TLS_ENABLED` and
`POSTGRES_TLS_DISABLE_HOST_VERIFICATION`. The TLS settings are what let the server and its set-up
tool connect to a Cloud SQL instance that only accepts encrypted connections. Override any of
them only if you know exactly why; dropping TLS, for example, leaves the pod waiting for the
database forever.

#### Step 1 — Configure

```bash
printf 'lab-secret-value' | gcloud secrets create lab-gke-api-key --project="$PROJECT" \
  --replication-policy=user-managed --locations="$REGION" --data-file=-
```

```hcl
environment_variables = {
  LAB_MODE      = "demo"                    # plain value
  LAB_API_TOKEN = "not-really-secret"       # name ends in _TOKEN -> moved to a Secret
}
secret_environment_variables = {
  LAB_API_KEY = "lab-gke-api-key"           # env name -> Secret Manager secret name
}
```

#### Step 2 — Apply

**Update**. The Secrets are updated and the server pod is replaced (a short gap for workers). ~5
minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
podenv | grep -E "^LAB_"
# LAB_MODE       demo
# LAB_API_KEY    <PREFIX>-secrets            (synced from Secret Manager)
# LAB_API_TOKEN  <PREFIX>-explicit-secrets   (moved out of plain text)
```

#### Watch out for

- These variables reach the **server** only, not the Web UI. UI settings belong in its own
  definition, which the module fixes.
- `secret_rotation_period` only schedules notifications. The database password has its own
  secret, which nothing rotates (Lab 16).

#### Revert

```hcl
environment_variables        = {}
secret_environment_variables = {}
```

Then delete the lab secret: `gcloud secrets delete lab-gke-api-key --project="$PROJECT" --quiet`.

---

### Lab 6 — GKE Backend Config (Group 6)

> **Objective:** Tune the Service, rollout and shutdown settings, and see why network segmentation cuts Temporal off from its database.

**You will:** change the shutdown grace period and rollout timeout · read what `service_type` and `workload_type` do here · learn why `enable_network_segmentation` must stay off.
**Time:** 25 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_multi_cluster_service` | `false` | Yes | Enables Multi-Cluster Services (MCS) by creating a ServiceExport. Not shown in the form: this setting has no effect; the app runs in one cluster. |
| `configure_service_mesh` | `false` | **No** | Enables Istio service mesh injection for the application namespace. |
| `service_type` | `"ClusterIP"` | **No** | Kubernetes Service type. Use 'ClusterIP' for cluster-internal SDK workers. Use 'LoadBalancer' to expose the gRPC frontend externally. (e.g., 'ClusterIP', 'LoadBalancer') |
| `workload_type` | `null` | **No** | Workload type. Temporal server is stateless — use 'Deployment'. StatefulSet is only needed if attaching a PVC. |
| `termination_grace_period_seconds` | `30` | Yes | Seconds Kubernetes waits after SIGTERM before forcibly terminating the Temporal server pod. (e.g., 30) |
| `enable_network_segmentation` | `false` | **No** | Creates Kubernetes NetworkPolicy resources to restrict ingress and egress traffic. |
| `gke_cluster_name` | `""` | **No** | Name of the GKE cluster. Leave empty to auto-discover from Services_GCP. |
| `gke_cluster_selection_mode` | `"primary"` | Yes | `primary`, `round-robin`, or `explicit` (requires `gke_cluster_name`; plan-time check). Not shown in the form: this setting has no effect; the platform finds the cluster by itself. |
| `namespace_name` | `""` | **No** | Kubernetes namespace for Temporal. Leave empty to auto-generate. (e.g., 'temporal'). An installed site keeps its namespace: an update that changes it is refused, because it would delete the site with its disks. To move, make a new deployment and restore a backup into it. |
| `session_affinity` | `"None"` | Yes | Session affinity mode for the Kubernetes Service. |
| `deployment_timeout` | `1800` | Yes | Maximum seconds Terraform waits for the Temporal server Deployment rollout to complete. (e.g., 600) |
| `prereq_subnet_cidr_override` | `""` | **No** | Inline VPC subnet override. Inline only. |
| `prereq_gke_pod_cidr_override` | `""` | **No** | Inline cluster pod range override. Inline only. |
| `prereq_gke_service_cidr_override` | `""` | **No** | Inline cluster service range override. Inline only; the three overrides must be set together (plan-time check). |
| `deployment_strategy` | `null` | **No** | Kubernetes Deployment update strategy: 'RollingUpdate' (zero-downtime, two Pods briefly overlap) or 'Recreate' (stop the old Pod fully before starting the new one). Leave null to infer: Recreate for NFS-backed apps, RollingUpdate otherwise. Not referenced — setting this variable has no effect on deployment in this application module. |

**`service_type`** defaults to `ClusterIP`; Lab 19 covers the internal `LoadBalancer` option.
**`workload_type`** defaults to `null`, which the foundation resolves to `Deployment`.
`deployment_strategy` is passed to the foundation even though its description says *"Not
referenced"*; left `null` the foundation infers `RollingUpdate`, so during an update a new
server pod starts its set-up while the old one still serves. *Not tested with two pods
overlapping.*

**Why network segmentation breaks Temporal.** `enable_network_segmentation = true` creates a
default-deny NetworkPolicy whose egress rules allow DNS, HTTPS (443), the metadata server, the
Cloud SQL **proxy** ports (the loopback and 3307), NFS and Redis. Temporal connects to Cloud SQL
**directly on 5432**, which none of those rules allow (`App_GKE/network_policy.tf`). The server
would lose its database on the next pod start, while the UI kept talking to it inside the
namespace. *Read from the code; not exercised in a test.* Leave it off; isolate Temporal with
the `ClusterIP` default instead. (The IAP field's description recommends network policy for
Temporal; on this module that advice does not work.)

#### Step 1 — Configure

```hcl
termination_grace_period_seconds = 60       # let in-flight tasks finish on shutdown
deployment_timeout               = 2400     # first starts run the schema set-up
```

#### Step 2 — Apply

**Update**. The server pod is replaced. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.strategy.type}{"  "}{.spec.template.spec.terminationGracePeriodSeconds}{"\n"}'   # RollingUpdate  60
kubectl get networkpolicy -n "$NS"                                   # No resources found
```

#### Explore further

- `session_affinity = "ClientIP"` pins each client to one pod; with one replica it changes
  nothing.

#### Watch out for

- `gke_cluster_name` and `namespace_name` are not update-safe: changing them relocates the
  app. If you ever pin them, pin them to the derived values you see today (`$CLUSTER`, `$NS`).
- `configure_service_mesh` and `enable_multi_cluster_service` need a mesh or a fleet; neither is
  used here.

#### Revert

```hcl
termination_grace_period_seconds = 30
deployment_timeout               = 1800
```

---

### Lab 7 — StatefulSet / PVC (Group 7)

> **Objective:** see why Temporal needs no per-pod disk, and what the StatefulSet settings would add.

**You will:** confirm the server keeps no state on its own filesystem · read what a PVC would mount.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `stateful_pvc_enabled` | `null` | **No** | Enables PVC templates in the StatefulSet. Not required for Temporal — server state lives in Cloud SQL. |
| `stateful_pvc_size` | `"10Gi"` | Yes | Storage size for the StatefulSet PVC. |
| `stateful_pvc_mount_path` | `"/data"` | **No** | Mount path for the StatefulSet PVC volume. |
| `stateful_pvc_storage_class` | `"standard-rwo"` | **No** | Kubernetes StorageClass for the PVC. 'standard-rwo' is the GKE Autopilot default. |
| `stateful_headless_service` | `null` | **No** | Creates a headless Kubernetes Service for stable pod DNS entries. |
| `stateful_pod_management_policy` | `null` | Yes | Controls pod creation/deletion order in the StatefulSet. |
| `stateful_update_strategy` | `null` | Yes | StatefulSet update strategy. |

**What applies here.** Temporal keeps all state in its two PostgreSQL databases. A StatefulSet
with a PVC (`workload_type = "StatefulSet"`, `stateful_pvc_enabled = true`) would mount an empty
disk at `stateful_pvc_mount_path` (`/data`), where Temporal writes nothing.

#### Step 1 — Configure

Nothing to change.

#### Step 2 — Apply

None.

#### Step 3 — Verify

*Verified on `Homepage_GKE` (2026-11-18 representative run)*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.kind}{"  "}{.spec.template.spec.volumes}{"\n"}'
kubectl get pvc -n "$NS"                                     # No resources found
```

#### Watch out for

- `stateful_pvc_enabled = true` with `workload_type = "Deployment"` fails the plan.
- A PVC is billed until deleted, even after the StatefulSet is gone.

#### Revert

Nothing to revert.

---

### Lab 8 — Resource Quota (Group 8)

> **Objective:** Cap the total CPU, memory and object counts the namespace may use, sized for the server, the UI and a rollout.

**You will:** create a ResourceQuota with headroom · read live usage against it · see the plan reject a bare-integer memory value.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_resource_quota` | `false` | **No** | Creates a Kubernetes ResourceQuota in the namespace. |
| `quota_cpu_requests` | `""` | Yes | Total CPU requests allowed in the namespace. |
| `quota_cpu_limits` | `""` | Yes | Total CPU limits allowed in the namespace. |
| `quota_memory_requests` | `""` | Yes | Total memory requests allowed in the namespace. Must use binary unit suffix (e.g., '8Gi', '4096Mi'). |
| `quota_memory_limits` | `""` | Yes | Total memory limits allowed in the namespace. Must use binary unit suffix (e.g., '8Gi', '4096Mi'). |
| `quota_max_pods` | `"20"` | Yes | Max pods (includes Job and CronJob pods). |
| `quota_max_services` | `"10"` | Yes | Max Services. |
| `quota_max_pvcs` | `"5"` | Yes | Maximum number of PersistentVolumeClaims allowed in the namespace. Leave empty to apply no PVC count quota. Only used when enable_resource_quota is true. (e.g., '5') |

This module also puts the object-count limits on the form (`quota_max_pods`, `quota_max_services`,
`quota_max_pvcs`).

#### Step 1 — Configure

```hcl
enable_resource_quota = true
quota_cpu_requests    = "6"       # server (2) + UI + room for a RollingUpdate surge of the server
quota_cpu_limits      = "8"
quota_memory_requests = "12Gi"    # binary suffix: "12Gi", never "12"
quota_memory_limits   = "16Gi"
```

#### Step 2 — Apply

**Update**. One ResourceQuota object is created; pods are unaffected. ~3 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl describe resourcequota app-quota -n "$NS"
```

Expected: `Used` shows the server and UI pods, well under `Hard`.

#### Explore further

- Set `quota_memory_requests = "8"`: the plan fails on variable validation before anything changes.

#### Watch out for

- The quota counts **every** pod in the namespace, including the UI and any Jobs. A quota sized
  for exactly the running pods blocks the next server rollout, because the new pod starts before
  the old one stops.

#### Revert

```hcl
enable_resource_quota = false
quota_cpu_requests    = ""
quota_cpu_limits      = ""
quota_memory_requests = ""
quota_memory_limits   = ""
```

---

### Lab 9 — Reliability (Group 9)

> **Objective:** see what keeps a single-replica Temporal available through voluntary disruptions, and what the spread settings add.

**You will:** confirm there is no PodDisruptionBudget at one replica · add topology spread constraints and read them on the pod spec.
**Time:** 15 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_pod_disruption_budget` | `true` | Yes | Creates a Kubernetes PodDisruptionBudget. Recommended for production Temporal deployments. |
| `pdb_min_available` | `"1"` | Yes | Minimum pods available during disruptions. (e.g., '1') |
| `enable_topology_spread` | `false` | Yes | Adds TopologySpreadConstraints to the pod spec. |
| `topology_spread_strict` | `false` | Yes | Controls the whenUnsatisfiable behaviour of topology spread. |

**What applies here.** The foundation creates a PodDisruptionBudget only when
`max_instance_count` is above 1 (`App_GKE/pdb.tf`), and the server stays at one replica (Lab 4),
so `enable_pod_disruption_budget` and `pdb_min_available` have nothing to act on. A node upgrade
evicts the pod and the Deployment starts it again against the same databases; workflows resume
where they stopped, and workers retry their connections. `enable_topology_spread` and
`topology_spread_strict` add constraints to the pod template, but with one pod there is nothing
to spread.

#### Step 1 — Configure

```hcl
enable_topology_spread = true
topology_spread_strict = false    # never strict with one replica
```

#### Step 2 — Apply

**Update**. The pod template gains the constraints, so the server pod is replaced. ~5 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`* (Group 9), which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get pdb -n "$NS"                                    # No resources found (one replica)
kubectl get "$WL" -n "$NS" -o jsonpath='{range .spec.template.spec.topologySpreadConstraints[*]}{.topologyKey}{"  "}{.whenUnsatisfiable}{"\n"}{end}'
```

#### Watch out for

- Raising replicas to get a PDB is not supported on this all-in-one image (Lab 4).

#### Revert

```hcl
enable_topology_spread = false
```

---

### Lab 10 — Observability (Group 10)

> **Objective:** read the probes that decide when the server is started and alive, understand why the probe fields on the form do not change them, and add metric-based monitoring.

**You will:** read the TCP probes on the live pod · see that `health_check_config` and `startup_probe_config` are inert here · add a custom alert policy · read why the uptime check has nothing to check.
**Time:** 20 min · **Cost:** none · **Prerequisites / external setup:** Lab 2's `support_users` if you want the alert to notify someone.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `health_check_config` | see `variables.tf` | Yes | Liveness probe config. Temporal Frontend exposes gRPC on port 7233 — TCP probes are recommended over HTTP. |
| `startup_probe_config` | see `variables.tf` | Yes | Startup probe config. Temporal requires time to complete schema checks on startup. |
| `uptime_check_config` | see `variables.tf` | **No** | Uptime check config. |
| `alert_policies` | `[]` | Yes | Custom alerts: `name`, `metric_type`, `comparison`, `threshold_value`, `duration_seconds`, `aggregation_period`, `per_series_aligner` (default `ALIGN_MEAN`; use `ALIGN_RATE` for counters). |

**The probes are fixed in the Temporal configuration.** `temporal.tf` sets the startup probe
(TCP 7233, 30 s initial delay, 10 attempts 30 s apart — 5 minutes for the first schema set-up)
and the liveness probe (TCP 7233, 60 s delay, every 60 s, 3 failures) directly, and the
foundation reads its probes from that configuration. **`health_check_config` and
`startup_probe_config` are passed to the foundation but never used** — changing them changes
nothing. TCP is the right choice: the frontend speaks gRPC, so an HTTP probe would fail.

**The uptime check** probes a public URL. With the defaults there is none (no Gateway, no
external IP), so `uptime_check_config` creates nothing. Watch Temporal through the alert below
and through the logs instead.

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

**Update**. An alert policy is created; the pod is not replaced. ~3 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].startupProbe}{"\n"}{.spec.template.spec.containers[0].livenessProbe}{"\n"}'
# tcpSocket port 7233 on both; periodSeconds 30 / 60
gcloud alpha monitoring policies list --project="$PROJECT" --filter="displayName~lab-cpu-limit" \
  --format="table(displayName,enabled)"
```

#### Explore further

- Change `health_check_config.period_seconds` and apply: the live probe keeps `periodSeconds: 60`.
  That is the inert behaviour this lab describes.
- The UI has its own HTTP startup probe on `/` (set by the module); read it with
  `kubectl get deploy "$UI" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].startupProbe}'`.

#### Watch out for

- If a first start takes longer than 5 minutes (a slow Cloud SQL instance, many shards), the
  startup probe kills the pod mid-set-up and the next start resumes. There is no form field to
  lengthen it.
- Keys not declared on the `alert_policies` object are dropped without an error.

#### Revert

```hcl
alert_policies = []
```

---

### Lab 11 — Workload Automation (Group 11)

> **Objective:** control the Web UI the module adds, run one-off Jobs in order and a scheduled CronJob, and add a sibling service next to the UI.

**You will:** pin the UI version · add an ordered chain of Jobs (Temporal has none by default) · add a CronJob and run it on demand · add an `nginx` sibling and see that the UI is kept.
**Time:** 30 min · **Cost:** one small extra pod · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `initialization_jobs` | `[]` | Yes | Kubernetes Jobs run before the Temporal server. There is no built-in schema-init job — anything the server needs before it starts must be supplied here. IMPORTANT on GKE: depends_on_jobs orders job CREATION, not job COMPLETION. execute_on_apply also controls whether Terraform WAITS for the job (wait_for_completion), and it defaults to false here, so a dependent job is created as soon as its predecessor's Job object exists rather than after that job succeeds -- both pods then run concurrently. Measured: a base job sleeping 45s and its dependent both showed active=1 at the same second. Set execute_on_apply = true on the PREDECESSOR when the dependent genuinely needs it finished, or give the dependent a bounded retry loop. On Cloud Run this does not apply -- there init jobs complete before the Service is created. |
| `cron_jobs` | `[]` | Yes | Scheduled cluster tasks. |
| `deploy_temporal_ui` | `true` | Yes | Deploy the Temporal Web UI (temporalio/ui) alongside the server. The auto-setup server image does NOT include the UI. The UI has no login and can read workflow payloads and terminate workflows, so it is cluster-internal (ClusterIP): open it with kubectl -n &lt;namespace> port-forward svc/&lt;service>-ui 8080:8080. |
| `temporal_ui_version` | `"2.34.0"` | Yes | Image tag for the Temporal Web UI (temporalio/ui). |
| `additional_services` | `[]` | **No** | Sidecar or helper GKE services. Merged with the auto-deployed Temporal Web UI (controlled by deploy_temporal_ui). Removing an entry that has a persistent_volume deletes that disk with its data. |

**The Web UI is a module-supplied sibling.** `main.tf` sends the foundation
`concat(<the UI>, var.additional_services)`, so whatever you add is appended and the UI is kept
while `deploy_temporal_ui = true`. The foundation names each sibling's Deployment and Service
`<SERVICE>-<name>` — hence `$UI` = `<SERVICE>-ui`. The UI is given
`TEMPORAL_ADDRESS = <SERVICE>:7233` (the frontend Service in the same namespace) and is `ClusterIP` because the module
marks it internal. Pick a `name` other than `ui` for your own siblings.

#### Step 1 — Configure

```hcl
temporal_ui_version = "2.34.0"        # the default; set another temporalio/ui tag to change it
initialization_jobs = [
  {                                   # Temporal has no default job, so nothing needs restating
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

**Update**. New Jobs, a CronJob, a Deployment + Service for `nginx`, and a rollout of the server (it gains `NGINX_URL`). The apply waits ~45 s for `lab-base`. ~8 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`* for Jobs and CronJobs, and on `N8N_AI` (2026-11-18 representative run) for a module-supplied sibling kept alongside user-added ones; this step was not re-run on this module.

```bash
kubectl get jobs -n "$NS" -o custom-columns=NAME:.metadata.name,START:.status.startTime,DONE:.status.completionTime
kubectl create job lab-cron-manual --from=cronjob/"$SERVICE"-lab-cron -n "$NS"
kubectl wait --for=condition=complete job/lab-cron-manual -n "$NS" --timeout=180s
kubectl logs -n "$NS" job/lab-cron-manual                                # gke cron ran

kubectl get deploy -n "$NS"                                              # $SERVICE, $UI, $SERVICE-nginx
kubectl get deploy "$UI" -n "$NS" -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'   # …temporalio/ui…:2.34.0
kubectl get deploy "$UI" -n "$NS" -o jsonpath='{range .spec.template.spec.containers[0].env[*]}{.name}={.value}{"\n"}{end}' | grep TEMPORAL_ADDRESS
```

#### Explore further

- `deploy_temporal_ui = false` removes the UI Deployment and Service; the server is unaffected.
- A Job is a natural place to register a Temporal namespace for your workers with the `temporal`
  CLI against `$SERVICE:7233`. *Code only.*

#### Watch out for

- Init Jobs run alongside the server; on GKE they do not hold back the Deployment. A Job that
  calls the frontend must retry until the server has finished its first start.
- The UI has no login, and `TEMPORAL_CSRF_COOKIE_INSECURE = true` lets it work over plain HTTP
  through a port-forward. Never give the UI sibling an external address.
- Delete manual test Jobs you create (`kubectl delete job lab-cron-manual -n "$NS"`); the module does not manage them.

#### Revert

```hcl
initialization_jobs = []
cron_jobs           = []
additional_services = []           # the UI stays: the module adds it itself
```

---

### Lab 12 — CI/CD (Group 12)

> **Objective:** Switch Binary Authorization on for this app, see what it does and does not do, and understand how the GitHub-triggered Cloud Build pipeline and the Cloud Deploy promotion pipeline are configured.

**You will:** enable Binary Authorization in `ALWAYS_ALLOW` mode and read back the cluster and project policy · walk through the CI/CD and Cloud Deploy settings.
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
enable_binary_authorization = true   # the policy stays as it is; the default lets every image run
```

`binauthz_evaluation_mode` is a hidden field this module declares but never passes to the
foundation (Appendix), so the mode is always the foundation's default, `ALWAYS_ALLOW`.

#### Step 2 — Apply

**Update** (the form warns: not update-safe). Expect the attestor, note and KMS signing key to be created or reused, and the image to be signed. The project policy stays as it is. ~5–8 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud container clusters describe "$CLUSTER" --region="$LOCATION" --project="$PROJECT" \
  --format="value(binaryAuthorization.evaluationMode)"         # PROJECT_SINGLETON_POLICY_ENFORCE only if Services_GCP switched the check on
gcloud container binauthz policy export --project="$PROJECT" | grep -A2 defaultAdmissionRule
kubectl get pods -n "$NS"                                      # server and UI still Running
```

**This blocks nothing by itself.** With the default policy, `ALWAYS_ALLOW`, every image runs. Images are refused only when the project's policy requires attestations and the cluster checks images; both are set in `Services_GCP`. Then the server, the UI and every other pod go through the same policy.

The CI/CD trigger builds an image from **your** repository's Dockerfile. Temporal is deployed from a prebuilt upstream image and this module ships no Dockerfile, so the pipeline only makes sense if you maintain your own server image.

#### CI/CD walkthrough (read-only unless you have a repository)

```hcl
enable_cicd_trigger   = true
github_repository_url = "https://github.com/<your-org>/<your-repo>"
github_token          = "<your-github-pat>"           # first apply only
cicd_trigger_config   = { branch_pattern = "^main$" }
```

Verify with `gcloud builds triggers list --project="$PROJECT" --region="$REGION"`. Adding `enable_cloud_deploy = true` creates a delivery pipeline and one namespace per stage.

#### Watch out for

- The Binary Authorization policy is a **project-wide singleton**: tightening it affects every workload in the project.
- Cloud Deploy without the CI/CD trigger is refused at plan time.
- Under Cloud Deploy the module refuses any `LoadBalancer` Service (`validation.tf`), because the
  stage manifests render their own Service.
- The database names are set by this module, not by the foundation, so nothing gives each Cloud
  Deploy stage its own databases: every stage would run against the same two. *Read from the
  code; not exercised.*

#### Revert

```hcl
enable_binary_authorization = false
```

---

### Lab 13 — NFS Storage (Group 13)

> **Objective:** see that the NFS settings have nothing to store for Temporal.

**You will:** confirm no NFS volume is mounted · read what turning it on would add.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_nfs` | `false` | **No** | Provisions a shared network folder (NFS). Not required for Temporal. |
| `nfs_mount_path` | `"/mnt/nfs"` | **No** | Filesystem path inside the container where the NFS volume is mounted. |
| `nfs_volume_name` | `"nfs-data-volume"` | Yes | Volume name for the NFS mount. |
| `nfs_instance_name` | `""` | **No** | Name of an existing NFS GCE VM. |
| `nfs_instance_base_name` | `"app-nfs"` | Yes | Base name for the inline NFS GCE VM. Not shown in the form: this setting has no effect; the file server is found or created by the platform. |

**What applies here.** `enable_nfs` defaults to `false`. Turning it on mounts the Services_GCP
NFS export at `nfs_mount_path` (`/mnt/nfs`), where Temporal writes nothing, and switches the
inferred update strategy to `Recreate`. Redis, which the NFS server co-hosts, is forced off by
this module (`enable_redis = false` in `main.tf`). Leave NFS off.

#### Step 1 — Configure

Nothing to change.

#### Step 2 — Apply

None.

#### Step 3 — Verify

*Verified on `Homepage_GKE` (2026-11-18 representative run)*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.volumes[?(@.nfs)].name}{"\n"}'   # empty
podenv | grep -E "^(NFS_SERVER_IP|REDIS_HOST)=" || echo "no NFS or Redis variables"
```

#### Revert

Nothing to revert.

---

### Lab 14 — Cloud Storage (Group 14)

> **Objective:** Provision an application bucket and mount it into the server pod with GCS Fuse, and see what Temporal does — and does not do — with it.

**You will:** create a bucket · mount it at `/srv/gcs` · write a file from the pod and find it in the bucket.
**Time:** 25 min · **Cost:** small (bucket storage) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `create_cloud_storage` | `false` | **No** | Controls whether the module provisions GCS buckets. Not required for Temporal. |
| `storage_buckets` | `[]` | **No** | Cloud Storage bucket configurations. |
| `gcs_volumes` | `[]` | **No** | GCS Fuse volumes. |
| `manage_storage_kms_iam` | `false` | **No** | When true, creates a CMEK KMS keyring for storage encryption. |
| `enable_artifact_registry_cmek` | `false` | **No** | Enables CMEK encryption for Artifact Registry. |
| `max_images_to_retain` | `7` | Yes | Maximum number of the most recent container images to keep in Artifact Registry. Set to 0 to disable. (e.g., 7) |
| `delete_untagged_images` | `true` | Yes | When true, automatically deletes untagged container images from Artifact Registry.  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |
| `image_retention_days` | `30` | Yes | Number of days after which container images are eligible for deletion from Artifact Registry. Set to 0 to disable age-based deletion. (e.g., 30)  NOTE: this applies ONLY to an inline-created repository. In a Foundation deployment, Services_GCP provides a SHARED Artifact Registry and owns its cleanup policy, so this value has NO effect there -- verified live: setting 7 days left the repo's policy at Services_GCP's 30. |

Temporal writes nothing to a bucket — its state is in PostgreSQL — and `create_cloud_storage`
defaults to `false`. The backups bucket `gcs-<service>-backups` exists regardless. This lab shows
the mechanism; a bucket is useful to Temporal only if you add your own tooling (for example an
archival or export Job) that writes there.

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
  mount_options = ["implicit-dirs", "stat-cache-ttl=60s", "type-cache-ttl=60s",
                   "file-mode=0664", "dir-mode=0775"]
}]
```

#### Step 2 — Apply

**Update** (warning: `create_cloud_storage` and `storage_buckets` are not update-safe). A bucket is created and the server pod is recreated with the Fuse sidecar. ~8 minutes.

#### Step 3 — Verify

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
kubectl get "$WL" -n "$NS" -o jsonpath='{.spec.template.spec.volumes[*].csi.driver}{"\n"}'   # gcsfuse.csi.storage.gke.io
kubectl exec -n "$NS" "$WL" -- sh -c 'id; echo hello-gcs > /srv/gcs/probe.txt && echo WRITE-OK'
gcloud storage cat "gs://gcs-$SERVICE-assets/probe.txt"                                    # hello-gcs
```

If the write fails with `Permission denied`, the server does not run as root: add `uid=`/`gid=`
options matching the user `id` printed. *The server's user was not recorded in the reused
records.*

#### Watch out for

- `storage_buckets` is **not** update-safe and `force_destroy` defaults to `true`: removing an entry deletes the bucket **with its contents**.
- The registry-retention settings and `enable_artifact_registry_cmek` change nothing on a Services_GCP foundation, whose shared registry owns its own policy.

#### Revert

```hcl
gcs_volumes          = []
storage_buckets      = []        # DELETES gs://gcs-<SERVICE>-assets and its objects
create_cloud_storage = false
```

---

### Lab 15 — Database Backend (Group 15)

> **Objective:** read back the databases, user and history-shard count Temporal runs on, learn which of these fields can never change, and see what Elasticsearch visibility needs.

**You will:** list the two databases and the user on the shared instance · read the shard count from the pod · learn the naming rule and its limit · read through enabling Elasticsearch visibility.
**Time:** 20 min · **Cost:** none (Elasticsearch, if you add it, is its own deployment) · **Prerequisites / external setup:** none; an Elasticsearch 7 or 8 endpoint reachable from the cluster for the optional part.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `application_database_name` | `"none"` | Yes | Not used for Temporal — databases are managed by Temporal_Common. NOTE: this value does NOT name the database. Both Foundations derive the real database name from the SERVICE NAME alone (database_name_full, with hyphens replaced by underscores), so the database is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no database and renames nothing. |
| `application_database_user` | `"none"` | Yes | Not used for Temporal — database user is managed by Temporal_Common. NOTE: this value does NOT name the database user. Both Foundations derive the real user from the SERVICE NAME alone (database_user_full, with hyphens replaced by underscores), so the user is always named after the deployment and never after this variable. Kept for compatibility and INERT: changing it creates no user and renames nothing. |
| `database_password_length` | `32` | **No** | Not used for Temporal — password generation is handled by Temporal_Common. WARNING: changing this on a RUNNING deployment breaks database authentication. It regenerates the password in Terraform and writes a new Secret Manager version while the database still holds the previous one, and the old version is destroyed, so there is no rollback. Every database connection then fails until the db-create job is re-run manually (it is idempotent). This is NOT the same path as enable_auto_password_rotation, which deploys a rotation job and honours rotation_propagation_delay_sec; a length change has no propagation step at all. Set it once, at first deploy. |
| `enable_postgres_extensions` | `false` | Yes | Not used for Temporal. |
| `postgres_extensions` | `[]` | Yes | Not used for Temporal. |
| `enable_mysql_plugins` | `false` | Yes | Not used for Temporal. |
| `mysql_plugins` | `[]` | Yes | Not used for Temporal. |
| `sql_instance_name` | `""` | **No** | [Temporal] Name of an existing Cloud SQL PostgreSQL instance. When set, bypasses label-based auto-discovery and targets this specific instance regardless of labels. Leave empty to auto-discover the Services_GCP-managed instance (requires the managed-by=services-gcp label on the Cloud SQL instance). Set this explicitly if auto-discovery fails or the instance was not created by Services_GCP. (e.g., 'cloud-sql-postgres-c6d78a6f') |
| `temporal_database_name` | `""` | **No** | [Temporal] Name of the primary Temporal persistence database. Leave empty to auto-generate from the deployment resource prefix (recommended — avoids collisions when multiple Temporal deployments share a Cloud SQL instance). Set explicitly only when pointing at a pre-existing database. (e.g., 'apptemporaldemo1a2b3c4d') |
| `temporal_visibility_database_name` | `""` | **No** | [Temporal] Name of the Temporal visibility database. Leave empty to auto-generate as &lt;resource_prefix>_visibility. Set explicitly only when pointing at a pre-existing database. (e.g., 'apptemporaldemo1a2b3c4d_visibility') |
| `temporal_db_user` | `""` | **No** | [Temporal] PostgreSQL username for Temporal server connections. Leave empty to auto-generate from the deployment resource prefix (follows the app&lt;name>&lt;tenant>&lt;id> naming standard). Set explicitly only when using a pre-existing user. (e.g., 'apptemporaldemo1a2b3c4d') |
| `num_history_shards` | `4` | **No** | [Temporal] Number of history shards. Must be a power of two and cannot be changed after deployment. Determines the degree of parallelism for history service processing. Use 4 for demo/dev; 512 or higher for production. (e.g., 4, 512) |
| `enable_elasticsearch` | `false` | Yes | [Temporal] Enables Elasticsearch as the advanced visibility store, unlocking full-text workflow search and custom search attributes. When false, Temporal uses the PostgreSQL visibility database (standard visibility). Requires an accessible Elasticsearch 7.x or 8.x cluster — use Elasticsearch_GKE or set elasticsearch_url to an external endpoint. |
| `elasticsearch_url` | `""` | Yes | [Temporal] HTTP endpoint of the Elasticsearch cluster used for advanced visibility. Required when enable_elasticsearch is true. Accepts a full URL or a bare host:port — both forms produced by Elasticsearch_GKE are supported. (e.g., 'http://10.0.0.5:9200' or '10.0.0.5:9200') |
| `elasticsearch_version` | `"v7"` | Yes | [Temporal] Elasticsearch major version string passed to the Temporal server. Must match the cluster you are connecting to. Use 'v7' for Elasticsearch 7.x or 'v8' for Elasticsearch 8.x. Only used when enable_elasticsearch is true. (e.g., 'v7') |
| `elasticsearch_index_visibility` | `"temporal_visibility_v1"` | Yes | [Temporal] Elasticsearch index name for the advanced visibility store. Temporal auto-creates this index on first start when enable_elasticsearch is true. (e.g., 'temporal_visibility_v1') |

**Which fields are live.** The foundation's database fields at the top of this table
(`application_database_name`, `application_database_user`, `database_password_length`,
extensions and plugins) do nothing: the foundation is told `database_type = "NONE"`. The
`[Temporal]` fields are this module's own and are live:

- **`sql_instance_name`** — empty means the Services_GCP PostgreSQL instance is discovered by its
  labels; set it to use a specific instance.
- **`temporal_database_name`, `temporal_visibility_database_name`, `temporal_db_user`** — empty
  means derived from the **tenant** prefix: user and main database `<prefix>`, visibility
  database `<prefix>_visibility` (for example `demo1a2b3c4d`). The descriptions say this
  "follows the app-name-tenant-id naming standard" and avoids collisions between Temporal
  deployments; it does neither when two Temporal deployments share a tenant. The application name
  is not part of the derived names, so a second Temporal in the same tenant (another
  `application_name`) would try to create the same user and databases. Give a second deployment
  its own tenant, or set all three names explicitly. *Read from the code; not exercised.*
- **`num_history_shards`** (default 4, a power of two) is written into the cluster's metadata on
  the first start and **cannot be changed afterwards**. 4 suits a lab; production installations
  choose 512 or more up front.
- **`enable_elasticsearch`** and the three `elasticsearch_*` fields switch the visibility store
  (workflow search) from the PostgreSQL visibility database to Elasticsearch.

The password (32 characters, letters and digits) is generated by this module, stored as
`secret-<prefix>-<application_name>-temporal-db-password`, and injected as `POSTGRES_PWD`.

#### Step 1 — Configure

Nothing to change for the read-back. For the optional Elasticsearch part, with an endpoint you
already run (for example the catalogue's `Elasticsearch_GKE` exposed internally):

```hcl
enable_elasticsearch           = true
elasticsearch_url              = "http://<es-internal-ip>:9200"   # required: see Watch out for
elasticsearch_version          = "v7"                             # v7 or v8, matching your cluster
elasticsearch_index_visibility = "temporal_visibility_v1"
```

#### Step 2 — Apply

None for the read-back. With Elasticsearch: **Update**; the server pod restarts with `ENABLE_ES`,
`ES_SEEDS`, `ES_PORT`, `ES_VERSION` and `ES_VIS_INDEX`. ~5 minutes. *Code only — no record
enabled Elasticsearch.*

#### Step 3 — Verify

*Observed on Temporal in the 2026-08-12 GKE record (a `1/1` pod on Cloud SQL) and the 2026-07-30 solution campaign (UI → frontend → Cloud SQL); the commands below read the same objects.*

```bash
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep "$PREFIX"
# <PREFIX> and <PREFIX>_visibility
podenv | grep -E "^(NUM_HISTORY_SHARDS|DBNAME|VISIBILITY_DBNAME|POSTGRES_USER|ENABLE_ES|ES_SEEDS)="
gcloud secrets versions access latest --secret="secret-${PREFIX}-${APP}-temporal-db-password" --project="$PROJECT" | wc -c   # 32
```

#### Explore further

- Look inside with the Cloud SQL Studio in the Console, signing in as `<PREFIX>` with the
  password above, and list the tables of `<PREFIX>` (for example `executions`, `history_node`) —
  *code only; table names come from Temporal's schema*.

#### Watch out for

- **`num_history_shards`, the database names and the user are not update-safe.** Changing them
  points Temporal at a new, empty store — every running workflow and all history stay behind in
  the old databases.
- **`enable_elasticsearch = true` with an empty `elasticsearch_url` is accepted at plan time.** The
  URL's format is validated only when it is non-empty, so the server is started with an empty
  `ES_SEEDS` and is expected to fail. *Code only.*
- Switching the visibility store does not copy existing visibility records; workflows started
  before the switch may not be searchable.

#### Revert

```hcl
enable_elasticsearch = false
elasticsearch_url    = ""
```

---

### Lab 16 — Database Configuration (Group 16)

> **Objective:** see why the foundation's password-rotation and env-alias fields do nothing on Temporal.

**You will:** confirm no rotation job and no alias variables exist · read how to rotate Temporal's database password by hand.
**Time:** 10 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_auto_password_rotation` | `false` | Yes | Enables automatic rotation of secrets. Not applicable when database_type is NONE. |
| `rotation_propagation_delay_sec` | `90` | Yes | Seconds to wait after a password rotation before restarting pods. |
| `db_host_env_var_name` | `""` | Yes | Extra env name carrying the DB host (`127.0.0.1` on GKE with the proxy). |
| `db_name_env_var_name` | `""` | Yes | Extra env name carrying the DB name. |
| `db_password_env_var_name` | `""` | Yes | Extra env name carrying the DB password. |
| `db_port_env_var_name` | `""` | Yes | Extra env name carrying the DB port. |
| `db_user_env_var_name` | `""` | Yes | Extra env name carrying the DB user. |

**What applies here.** Rotation and the `db_*_env_var_name` aliases act on the database the
foundation manages; the foundation is told `database_type = "NONE"`, so there is none. Temporal's
database settings arrive under Temporal's own names (`POSTGRES_SEEDS`, `POSTGRES_USER`,
`POSTGRES_PWD`, `DBNAME` — Task 2), so it needs no aliases. `enable_auto_password_rotation`
creates nothing, and the Temporal password — owned by this module's own `random_password` — is
never rotated.

#### Step 1 — Configure

Nothing to change.

#### Step 2 — Apply

None.

#### Step 3 — Verify

*Verified on `Homepage_GKE` (2026-11-18 representative run)* for the no-database foundation path; this step was not re-run on this module.

```bash
kubectl get cronjobs,jobs -n "$NS"                     # no rotation job
podenv | grep -E "^DB_(HOST|NAME|USER|PASSWORD)=" || echo "no foundation DB_ variables"
```

#### Watch out for

- Rotating the password by hand means changing it on the Cloud SQL user **and** in both secrets
  the server reads, then restarting the pod; the module would put its own value back on the next
  apply. Treat the generated password as fixed.

#### Revert

Nothing to revert.

---

### Lab 17 — Backup & Maintenance (Group 17)

> **Objective:** see why the foundation's backup has nothing to act on here, and how to protect Temporal's two databases.

**You will:** confirm there is no backup CronJob · read what the import fields do here · take an on-demand Cloud SQL backup.
**Time:** 15 min · **Cost:** small (backup storage) · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `backup_schedule` | `"0 2 * * *"` | Yes | Backup cron schedule. (e.g., '0 2 * * *') |
| `backup_retention_days` | `7` | Yes | Number of days to retain backup files. |
| `enable_backup_import` | `false` | **No** | Triggers a one-time database import job. Not applicable for Temporal. |
| `backup_source` | `"gcs"` | Yes | Source for backup import. |
| `backup_format` | `"sql"` | Yes | Backup file format. |
| `backup_file` | `"backup.sql"` | Yes | Filename of the backup to restore, in this deployment's backups bucket (gs://gcs-&lt;service>-backups/). A bare filename, not a gs:// URI: the module builds the URI itself. Upload the file to that bucket before enabling the import. Only used when enable_backup_import is true. (e.g., 'backup.sql', '2024-01-15-dump.sql.gz') |

The foundation's database export acts on the database it manages; with `database_type = "NONE"`
there is none, so no `db-export` CronJob is created whatever `backup_schedule` says. A site without
a database gets a files backup (`files-export`) when it has a disk of its own, a shared disk or a
bucket of its own; Temporal has none of the three, so there is no backup job at all, and
`backup_retention_days` has nothing to act on (it is the age after which a backup job removes its
own archives, not a bucket lifecycle rule). `enable_backup_import = true` is refused at plan time:
*"enable_backup_import = true, but this site has no database, no disk of its own, no shared disk
and no bucket of its own: there is nothing to restore into."* The backups bucket
`gcs-$SERVICE-backups` is still created. *Read from the foundation's code
(`App_GKE/files_backup.tf`, `validation.tf`); not run on Temporal.*

Temporal's databases live on the shared Services_GCP instance, so they are covered by **that
instance's** automated backups, and can be exported individually.

#### Step 1 — Configure

Nothing to change.

#### Step 2 — Apply

None.

#### Step 3 — Verify

*The missing jobs are read from the foundation's code; the Cloud SQL commands are standard and were not run for this guide.*

```bash
kubectl get cronjobs -n "$NS"                                     # no …-db-export, no …-files-export
gcloud sql backups list --instance="$INSTANCE" --project="$PROJECT" --limit=5
gcloud sql export sql "$INSTANCE" "gs://gcs-$SERVICE-backups/temporal-$(date +%Y%m%d).sql.gz" \
  --database="$PREFIX" --project="$PROJECT"
gcloud sql export sql "$INSTANCE" "gs://gcs-$SERVICE-backups/temporal-visibility-$(date +%Y%m%d).sql.gz" \
  --database="${PREFIX}_visibility" --project="$PROJECT"
```

The export needs the Cloud SQL instance's service account to have write access to the bucket;
grant `roles/storage.objectAdmin` on the bucket to it if the export reports a permission error.

#### Watch out for

- An instance-level restore rolls back **every** database on the shared instance, not just
  Temporal's. Restore a single database from an export instead.
- The backups bucket is deleted with the deployment; keep important exports elsewhere.

#### Revert

Nothing to revert.

---

### Lab 18 — Custom SQL Scripts (Group 18)

> **Objective:** see the plan refuse custom SQL scripts on a module whose foundation database is `NONE`.

**You will:** turn the feature on and read the plan-time error · learn how to run SQL against Temporal's databases instead.
**Time:** 5 min · **Cost:** none · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_custom_sql_scripts` | `false` | **No** | Not used for Temporal. |
| `custom_sql_scripts_bucket` | `""` | Yes | Not used for Temporal. |
| `custom_sql_scripts_path` | `""` | Yes | Not used for Temporal. |
| `custom_sql_scripts_use_root` | `false` | Yes | Not used for Temporal. |

#### Step 1 — Configure

```hcl
enable_custom_sql_scripts = true
custom_sql_scripts_bucket = "any-bucket"
custom_sql_scripts_path   = "sql/"
```

#### Step 2 — Apply

**Update**. The plan fails: *"enable_custom_sql_scripts = true requires database_type to be set
to a valid database engine (not "NONE")."* (`App_GKE/validation.tf`). Nothing is changed.

#### Step 3 — Verify

*Code only* — the guard is read from `App_GKE/validation.tf`.

To run SQL against Temporal's databases, use Cloud SQL Studio as the `<PREFIX>` user. Do not change Temporal's tables by hand; its schema is managed by its own
set-up tool.

#### Revert

```hcl
enable_custom_sql_scripts = false
custom_sql_scripts_bucket = ""
custom_sql_scripts_path   = ""
```

---

### Lab 19 — Access & Networking (Group 19)

> **Objective:** choose how workers reach the Temporal frontend — inside the cluster, or over an internal load balancer — and see the plan refuse a public endpoint.

**You will:** read the in-cluster address · switch the frontend to an internal `LoadBalancer` and read its private IP · see the plan refuse a public `LoadBalancer` and a Gateway without IAP.
**Time:** 30 min · **Cost:** a small internal load balancer while it exists · **Prerequisites / external setup:** none.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `network_tags` | `["nfsserver"]` | Yes | Network tags applied to GKE nodes and pods. Not shown in the form: this setting has no effect; the cluster decides the tags of its machines. |
| `enable_custom_domain` | `false` | **No** | Creates a public Gateway (nip.io or your domains) in front of the Temporal frontend. Temporal has no authentication of its own, so this is refused at plan time unless enable_iap = true. Off by default: workers reach the frontend inside the cluster, or over an internal LoadBalancer (service_type = LoadBalancer keeps the Internal annotation). |
| `application_domains` | `[]` | **No** | Custom domain names for the Ingress. |
| `reserve_static_ip` | `false` | Yes | Provisions a global static external IP address. Only useful when service_type is LoadBalancer. |
| `static_ip_name` | `""` | **No** | Name for the static IP address. Leave empty to auto-generate. |

**The three ways in.**

1. **In-cluster (the default).** Workers running in the same GKE cluster connect to
   `$SERVICE.$NS.svc.cluster.local:7233`. Nothing leaves the cluster.
2. **Internal load balancer.** `service_type = "LoadBalancer"` keeps the default
   `service_annotations` (`networking.gke.io/load-balancer-type = Internal`), so the frontend gets
   an RFC 1918 address on the VPC. Workers elsewhere in the VPC — including Cloud Run services
   with Direct VPC egress — can reach it; the internet cannot.
3. **A Gateway with IAP** (Lab 20) — the only public option, and refused without IAP.

`validation.tf` enforces this: a Gateway (from `enable_custom_domain`, `enable_cdn` or
`enable_cloud_armor`) needs `enable_iap = true`, and without a Gateway a `LoadBalancer` must carry
the Internal annotation.

**`reserve_static_ip`.** Its description says it is *"only useful when service_type is
LoadBalancer"*. The address it reserves is an external one, which an internal load balancer
cannot use — keep it `false` with the internal option. **`network_tags`** (default
`["nfsserver"]`) is passed to the foundation and changes nothing on Autopilot nodes.

#### Step 1 — Configure

First see the guard: set `service_type = "LoadBalancer"` **and** `service_annotations = {}`, then
**Update** — the plan fails: *"A LoadBalancer Service without the networking.gke.io/load-balancer-type
= Internal annotation (or any LoadBalancer under enable_cloud_deploy) puts Temporal's
unauthenticated frontend on the internet. …"* Then apply the supported form:

```hcl
service_type = "LoadBalancer"          # keep the default Internal annotation
# service_annotations = { "networking.gke.io/load-balancer-type" = "Internal" }   (the default)
reserve_static_ip = false
```

#### Step 2 — Apply

The form warns: `service_type` is not update-safe. The frontend Service is recreated as an
internal `LoadBalancer`. ~5 minutes, plus a few minutes for the address.

#### Step 3 — Verify

*Verified on `App_GKE`* for the Service; the Temporal guards were plan-tested when they were added (2026-11-18), and the internal load balancer was not applied on Temporal.

```bash
kubectl get svc "$SERVICE" -n "$NS"     # TYPE LoadBalancer, EXTERNAL-IP 10.x.x.x (private), PORT 7233
kubectl get svc "$SERVICE" -n "$NS" -o jsonpath='{.metadata.annotations}{"\n"}'
```

From a VM or pod in the same VPC, `temporal operator namespace list --address <that-ip>:7233`
should answer. *Code only.*

#### Explore further

- Try `enable_custom_domain = true` with `enable_iap = false`: the plan fails — *"Temporal has no
  authentication of its own: a public Gateway (enable_custom_domain/enable_cdn/enable_cloud_armor)
  would let anyone run and terminate workflows. …"*

#### Watch out for

- Anything in the VPC can now reach an unauthenticated Temporal. Treat the VPC as the trust
  boundary, or use Temporal's own mTLS (not configured by this module).
- The Web UI stays `ClusterIP`; this setting affects only the frontend.
- Under Cloud Deploy any `LoadBalancer` is refused (Lab 12).
- Each internal load balancer uses a forwarding rule; projects with tight forwarding-rule quotas
  have run out of them in large campaigns.

#### Revert

```hcl
service_type = "ClusterIP"
```

---

### Lab 20 — Identity-Aware Proxy (Group 20)

> **Objective:** understand the only public option the module allows — a Gateway in front of the frontend with IAP — and what it does and does not give you.

**You will:** read through the configuration · see what IAP would protect · learn why this does not publish the Web UI.
**Time:** 15 min (read-through) · **Cost:** a global load balancer, a global IP and a certificate if applied · **Prerequisites / external setup:** **[External setup required]** an OAuth consent screen and an OAuth 2.0 client (Console only).

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_iap` | `false` | Yes | Enables Identity-Aware Proxy (IAP). Not recommended for Temporal gRPC — use network policy instead. |
| `iap_authorized_users` | `[]` | Yes | IAP User Allowlist. |
| `iap_authorized_groups` | `[]` | Yes | IAP Group Allowlist. |
| `iap_oauth_client_id` | `""` | Yes | OAuth 2.0 Client ID for IAP. |
| `iap_oauth_client_secret` | `""` | Yes | OAuth 2.0 Client Secret for IAP. |
| `iap_support_email` | `""` | Yes | Support email address for the OAuth consent screen. Not shown in the form: this setting has no effect; Google no longer lets a deployment set the address on the sign-in page. |

**What it would do.** With `enable_iap = true` and `enable_custom_domain = true` the validation
passes, and the foundation creates a Gateway with a Google-managed certificate on a `nip.io`
hostname (or your `application_domains`), routing HTTPS to the frontend Service over HTTP/2
(`container_protocol = "h2c"`), with IAP on the backend. Callers must then present a Google
identity accepted by IAP. gRPC SDK workers would need to attach an IAP-issued identity token to
every call, which the Temporal SDKs do not do by themselves. The Gateway health check would follow
the fixed TCP probe.

**What it does not do.** The Gateway routes to the frontend only. The Web UI remains `ClusterIP`;
IAP does not publish it.

The field's description says IAP is *"Not recommended for Temporal gRPC — use network policy
instead"*. On this module the validation makes IAP the **only** way to have a Gateway, and network
policy cuts Temporal off from its database (Lab 6). Prefer the internal load balancer (Lab 19).

#### Step 1 — Configure (only if you have the OAuth client)

```hcl
enable_custom_domain    = true
enable_iap              = true
iap_authorized_users    = ["user:<your-email>"]
iap_oauth_client_id     = "<client-id>.apps.googleusercontent.com"
iap_oauth_client_secret = "<client-secret>"
iap_support_email       = "<your-email>"
```

#### Step 2 — Apply

**Update**. ~10 minutes, plus up to an hour for the certificate. *Code only on Temporal: the
2026-08-12 record marked its IAP group as needing external setup.*

#### Step 3 — Verify

*Verified on `App_GKE`* (Group 20) for IAP on a Gateway; never applied on Temporal.

```bash
kubectl get gateway,httproute,gcpbackendpolicy -n "$NS"
kubectl get gcpbackendpolicy -n "$NS" -o jsonpath='{.items[0].spec.default.iap}{"\n"}'   # enabled: true
```

#### Watch out for

- The IAP accessor role is granted at **project** level.
- A certificate for your own domain stays `PROVISIONING` until DNS points at the Gateway IP.

#### Revert

```hcl
enable_custom_domain    = false
enable_iap              = false
iap_authorized_users    = []
iap_oauth_client_id     = ""
iap_oauth_client_secret = ""
iap_support_email       = ""
```

---

### Lab 21 — Cloud Armor & CDN (Group 21)

> **Objective:** see why Cloud Armor and CDN require IAP on this module, and what they would protect.

**You will:** see the plan refuse Cloud Armor without IAP · read what the policy would add on top of Lab 20.
**Time:** 10 min · **Cost:** a Cloud Armor policy if applied · **Prerequisites / external setup:** IAP as in Lab 20 to apply anything.

#### Settings in this group

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `enable_cloud_armor` | `false` | **No** | Attaches a Cloud Armor security policy to the GKE Ingress backend. |
| `admin_ip_ranges` | `[]` | Yes | Admin CIDR ranges allowed for privileged access. |
| `cloud_armor_policy_name` | `"default-waf-policy"` | Yes | **Not applied.** With Armor on, the module always creates and attaches its own `<SERVICE>-waf-policy`; with Armor off, no policy is attached. |
| `enable_cdn` | `false` | Yes | Enables Cloud CDN. Not applicable for Temporal gRPC. |

Both `enable_cloud_armor` and `enable_cdn` turn the Gateway on, so on this module both are
refused unless `enable_iap = true` (Lab 19's guard). With IAP in place, Cloud Armor would attach
the module's `<SERVICE>-waf-policy` (OWASP rules, a rate-based ban, and an allow rule for
`admin_ip_ranges`) to the Gateway backend. CDN is meaningless for a gRPC API.

#### Step 1 — Configure

```hcl
enable_cloud_armor = true      # with enable_iap = false: refused at plan time
```

#### Step 2 — Apply

**Update**. The plan fails with the Gateway-needs-IAP error from Lab 19. Nothing is changed.

#### Step 3 — Verify

*Code only* — the guard is `validation.tf` in this module, plan-tested when it was added
(2026-11-18). Cloud Armor itself is *verified on `App_GKE`*.

#### Watch out for

- `cloud_armor_policy_name` does not select a policy — only the module's own policy is ever attached.
- The OWASP rules inspect HTTP request content; on gRPC traffic they may block legitimate
  payloads. *Not tested.*

#### Revert

```hcl
enable_cloud_armor = false
enable_cdn         = false
```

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

*Verified on `App_GKE`*, which calls the same Foundation code; this step was not re-run on this module.

```bash
gcloud projects get-iam-policy "$PROJECT" --format="yaml(auditConfigs)"
kubectl rollout restart "$WL" -n "$NS"    # a pod start reads the synced secret; or wait a few minutes
gcloud logging read 'logName:"cloudaudit.googleapis.com%2Fdata_access"' --project="$PROJECT" --limit=5 \
  --format="table(timestamp,protoPayload.serviceName,protoPayload.methodName)"
```

If you also requested VPC-SC, the apply log contains a warning when the perimeter is skipped, and the platform's outputs report `vpc_sc_enabled = false` with no perimeter name.

#### Watch out for

- Audit configs are **project-wide**: they affect logging (and cost) for every service in the project.
- Enforcing VPC-SC without reviewing dry-run logs can break image pulls and Secret Manager reads at once.

#### Revert

```hcl
enable_audit_logging = false
enable_vpc_sc        = false
```

---

## Task 3 — Operate & keep it running (Day-2) [Manual]

1. **Inspect the workloads** — the server and the UI:

   ```bash
   kubectl get deploy,pods,svc,hpa,pdb -n "$NS"
   kubectl describe "$WL" -n "$NS"
   kubectl top pods -n "$NS" --containers
   ```

2. **Do not scale the server out.** `max_instance_count` stays 1 (Lab 4). To change its size, edit
   `cpu_limit`/`memory_limit` and click **Update**; the pod is replaced.

3. **Upgrade Temporal** by changing `application_version` one minor version at a time, after
   exporting both databases (Lab 17). The pod is replaced and the set-up script migrates the
   schemas on start.

4. **Connect workers** to `$SERVICE.$NS.svc.cluster.local:7233` from inside the cluster, or to the
   internal load-balancer address (Lab 19) from the VPC. Register a Temporal namespace for them
   (the set-up script creates `default`).

5. **Open a database session** for inspection:

   ```bash
   gcloud secrets versions access latest --secret="secret-${PREFIX}-${APP}-temporal-db-password" --project="$PROJECT"
   echo "Instance $INSTANCE, database and user $PREFIX"
   ```

   Sign in with these in the console: Cloud SQL → the instance → Cloud SQL Studio. The database has
   no public address, so `gcloud sql connect` cannot reach it.

---

## Task 4 — Observe: Logging & Monitoring [Manual]

1. **Logs** — the server logs JSON lines for all four services in one stream:

   ```bash
   kubectl logs -n "$NS" "$WL" --tail=50
   kubectl logs -n "$NS" deploy/"$UI" --tail=50
   kubectl get events -n "$NS" --sort-by=.lastTimestamp | tail -20
   ```

   Logs Explorer filter (replace the namespace):

   ```
   resource.type="k8s_container"
   resource.labels.namespace_name="<your-namespace>"
   ```

   Add `severity>=ERROR` for failures.

2. **Monitoring** — with `support_users` set (Lab 2), open **Monitoring → Dashboards → App_GKE Application - GKE Dashboard** and **Alerting → Policies**. **Cloud SQL → your instance → Monitoring** shows connections and load from the server. There is no uptime check (Lab 10).

3. **Temporal's own view** — the Web UI (Task 2, step 3) shows workflows, task queues and history.

---

## Task 5 — Troubleshoot & debug [Manual]

Durable techniques, plus the failure modes recorded for this module.

- **Pod restarts during the first start.** The startup probe allows 5 minutes for the schema
  set-up. Read the logs for the set-up steps and any database error:
  `kubectl logs -n "$NS" "$WL" --previous | tail -50`.
- **The server waits for the database forever.** The set-up script polls PostgreSQL until it
  answers. Check `POSTGRES_SEEDS` against the instance's private IP, that `PGSSLMODE=require` and
  the `*_TLS_*` variables are still set (Lab 5), and that `enable_network_segmentation` is off
  (Lab 6).
- **`password authentication failed`.** Compare the Cloud SQL user `<PREFIX>` with the secret
  (Lab 16); a hand-changed password on either side breaks it.
- **The UI loads but shows a connection error.** The UI reaches `$SERVICE:7233`; confirm the server
  pod is Ready and read the UI's `TEMPORAL_ADDRESS` (Lab 11).
- **Pending pods (`Insufficient cpu`).** The 2 vCPU server and the UI need room on Autopilot; on a
  small project the UI has waited until other apps were scaled down (2026-07-30 record).
- **The plan refuses a change mentioning "unauthenticated frontend".** That is the module's own
  guard (Lab 19): use `ClusterIP`, an internal `LoadBalancer`, or a Gateway with IAP.
- **A setting "applied" but nothing changed:** `health_check_config`/`startup_probe_config` (the
  probes are fixed), `container_resources` (not passed on), the foundation's database fields,
  `network_tags`, `cloud_armor_policy_name`, the registry retention settings, and misspelt object
  keys (dropped silently).
- **Pod not Ready / CrashLoopBackOff:** inspect events and logs:

  ```bash
  kubectl describe pod -n "$NS" <pod>
  kubectl logs -n "$NS" <pod> --previous
  ```

  `exitCode 137` with `reason: Error` is a **probe kill**, not out-of-memory (which reports `OOMKilled`).
- **Image mirror failed:** review **Cloud Build → History**; the workload keeps its previous image.

See the Configuration Guide's *Configuration Pitfalls* section for setting-specific gotchas.

---

## Task 6 — Tear down [Automated]

On the **Deployments** page, open the deployment and click the **Trash** icon (**Delete**). Delete runs `terraform destroy` and is irreversible (the deployment record is retained for history). If a deployment is stuck and the RAD platform can no longer manage it (for example after manual changes that conflict with the Terraform state), use **Purge** instead (from the same **Delete** dialog) — it removes the deployment from RAD's records **without** destroying the cloud resources (it makes RAD forget the deployment). This removes everything the module created — the server and UI
workloads and the namespace, the **two Temporal databases and their user on the shared Cloud SQL
instance** (all workflow history), the password secret, the backups bucket, Kubernetes Jobs, any
internal load balancer, and monitoring objects. The Cloud SQL instance itself and the rest of
**Services_GCP** are managed separately and are not removed. **Export the databases first** if
you need the history (Lab 17).

**What the feature labs leave behind — remove these yourself:**

| Left by | What | How to remove |
|---|---|---|
| Lab 5 | Secret `lab-gke-api-key` (created outside the module) | `gcloud secrets delete lab-gke-api-key --project="$PROJECT"` |
| Lab 11 | Manual Job `lab-cron-manual` | Removed with the namespace |
| Lab 17 | Exports you copied outside the backups bucket | Delete them where you put them |
| Lab 20 | OAuth client and consent screen | **APIs & Services → Credentials** |
| Lab 12 | Binary Authorization attestor, note and signing key; project policy | Shared with other apps — leave unless the project is yours alone |

After deletion, confirm:

```bash
kubectl get ns "$NS"                                                                    # NotFound
gcloud sql databases list --instance="$INSTANCE" --project="$PROJECT" --format="value(name)" | grep "$PREFIX"   # empty
gcloud secrets list --project="$PROJECT" --filter="name~${PREFIX}-${APP}"                # empty
gcloud storage buckets list --project="$PROJECT" --filter="name~$SERVICE" --format="value(name)"   # empty
```

---

## Appendix — Group 0 platform-wiring variables

These are never shown on the form; the platform sets them.

| Variable | Default | Update-safe | What it does |
|---|---|---|---|
| `module_description` | see `variables.tf` | Yes | Human-readable description of this module deployment. Displayed in the platform UI. |
| `module_documentation` | see `variables.tf` | Yes | URL linking to the external documentation for this module. Displayed in the platform UI as a help reference. Metadata only. |
| `module_dependency` | `["Services_GCP"]` | **No** | Lists other platform modules that must be deployed before this one. |
| `requires_services` | see `variables.tf` | **No** | Explicit map of the Services_GCP-provisioned resources this module needs, independent of whatever Services_GCP's own variable defaults currently are. The platform reads this map (not module_services, which is a human-readable list for the deployment-confirmation UI) to decide which Services_GCP create_* toggles must be enabled when auto-provisioning or updating the shared Services_GCP deployment for the destination project. Keys mirror Services_GCP's own boolean variable names 1:1. create_redis and create_filestore_nfs should stay false for the automated deployment path: the free Compute Engine NFS+Redis VM (create_network_filesystem) is what every automated deployment gets; switching to managed Cloud Memorystore/Filestore is a manual post-deployment optimisation, never something an automated dependency chain should request on its own. |
| `module_services` | see `variables.tf` | **No** | GCP and Kubernetes services used by this module. |
| `credit_cost` | `110` | **No** | Number of platform credits consumed when this module is deployed. |
| `require_credit_purchases` | `false` | **No** | Enforces a credit balance check before deployment. |
| `enable_purge` | `true` | **No** | Has no effect. Destroying a deployment always deletes its resources, including the database and files. Take a backup first. |
| `public_access` | `true` | **No** | Controls whether this module is visible to all platform users. When false, only users listed in shared_users can view and deploy it. |
| `require_services_gcp_module` | `true` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Enforces that the Services_GCP module is deployed before this module. When true, the deployment fails at plan time with a clear error if no Services_GCP-managed VPC network is detected in the project. Set to false to allow standalone deployment with inline prerequisite resources. |
| `shared_users` | `[]` | **No** | List of users who can view and deploy this module regardless of the public_access setting. Enter one or more user email addresses. Metadata only. |
| `technical_support_users` | `[]` | **No** | List of users responsible for providing technical support for this module. Enter one or more user email addresses. The deployment portal routes support requests for this module to these users. Metadata only. |
| `resource_creator_identity` | see `variables.tf` | Yes | Creator service account; used for IAM bindings. (e.g., 'rad-module-creator@PROJECT_ID.iam.gserviceaccount.com') |
| `impersonation_service_account` | `""` | Yes | Service account email to impersonate when calling GCP APIs from shell scripts (discovery scripts, image mirroring, NFS setup, etc.). Required for cross-project deployments where the Terraform runner does not have direct project permissions. Leave empty to use the runner's own credentials. (e.g., 'deployer@my-project.iam.gserviceaccount.com') |
| `container_port` | `7233` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Not used directly — the Temporal Frontend gRPC port (7233) is hardcoded as the service port. |
| `binauthz_evaluation_mode` | `"ALWAYS_ALLOW"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Enforcement mode for the Binary Authorization policy. Use 'ALWAYS_ALLOW' (default) for initial setup, 'REQUIRE_ATTESTATION' to enforce signed images, or 'ALWAYS_DENY' for lockdown. Only used when enable_binary_authorization is true and Services_GCP has not pre-configured the policy. Not referenced — setting this variable has no effect on deployment in this application module. |
| `backup_uri` | `""` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Not used: the import reads backup_file, a bare filename in the backups bucket. Setting this changes nothing; it is kept so existing configurations still parse. |
| `container_build_config` | see `variables.tf` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Cloud Build settings: `dockerfile_path`, `dockerfile_content`, `context_path`, `build_args`, `artifact_repo_name`, `base_image`. |
| `container_resources` | see `variables.tf` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Limits plus optional `cpu_request`, `mem_request` (note: `mem_request`, not `memory_request`), `ephemeral_storage_limit`, `ephemeral_storage_request`. Requests default to the limits. |
| `database_type` | `"POSTGRES"` | **No** | **Not forwarded by this wrapper — the foundation default applies.** `POSTGRES`, `MYSQL`, a pinned version such as `POSTGRES_17`, or `NONE`. `NONE` also requires `enable_cloudsql_volume = false` (plan-time check). Changing the engine later points the app at a different, empty database. |
| `enable_cloudsql_volume` | `true` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Adds the Cloud SQL Auth Proxy sidecar; the app reaches the DB on `127.0.0.1`. Must be `false` when `database_type = "NONE"` (plan-time check). |
| `enable_redis` | `false` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Injects `REDIS_HOST`, `REDIS_PORT` and (without a password) `REDIS_URL`. Requires a host: `redis_host`, or NFS (plan-time check). Set `false` for apps that do not use Redis. |
| `job_execution_wait_timeout` | `900` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Maximum seconds a deployment waits for the database setup (db-create) job to complete before it aborts, so a stuck job fails the apply quickly instead of hanging until the build's outer timeout. Set it to at least the job's own runtime plus a margin. |
| `network_name` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** VPC to use; required only when several Services_GCP networks exist. |
| `redis_auth` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Authentication password for the Redis server. Leave empty if the Redis instance does not require authentication. For production deployments using Memorystore with AUTH enabled, set this to the instance's auth string. Hidden in plans and logs, but a copy can be stored in the Terraform state, so restrict access to the state. Setting a value also CHANGES what the Foundation injects: while this is empty the Foundation injects REDIS_URL (redis://host:port); once it is set the Foundation injects REDIS_AUTH as a SECRET rather than a plain environment variable and STOPS injecting REDIS_URL, so the password is never placed in a URL the platform composes. A module whose app reads REDIS_URL must therefore build it itself with the password embedded. |
| `redis_host` | `""` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Redis host; empty = the NFS server's IP (Redis is co-hosted on the Services_GCP NFS VM). |
| `redis_port` | `"6379"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Port; validated as a number at plan time. |
| `sql_instance_base_name` | `"app-sql"` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Base name for an inline instance (standalone only). |
| `extra_service_ports` | `[]` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Additional ports to expose on the Kubernetes Service, for a workload that speaks more than one protocol on the same pod. Mirrors the App_GKE variable to satisfy convention checks; declared but NOT forwarded by this module, so setting it has no effect here. Defaults to an empty list, which renders exactly the Service this module rendered before. |
| `prereq_gke_master_cidr_override` | `""` | **No** | **Not forwarded by this wrapper — the foundation default applies.** Inline cluster control-plane `/28`. Inline only. |
| `job_active_deadline_seconds` | `3600` | Yes | **Not forwarded by this wrapper — the foundation default applies.** Wall-clock budget for a Kubernetes Job, measured from JOB CREATION - not from pod start. On Autopilot that distinction matters: the cluster scales to zero, so the first job after an idle period waits for a node to be provisioned and that wait is deducted from this budget before any work begins. It is also a single budget shared across all backoff_limit retries. Declared here to mirror the Foundation; main.tf does not forward it, so App_GKE's own default applies - the same inert pattern as job_execution_wait_timeout. |

## Summary

| Part | What you did |
|---|---|
| Lab 2 — Deployment Identity | Route monitoring alerts to people and stamp cost-attribution labels on every resource, then see the dashboard and alerts that appear |
| Lab 3 — Application Identity | Rename what operators see without touching resource names, and understand what a Temporal version change involves |
| Lab 4 — Runtime & Scaling | Size the all-in-one server through the fields that are live here, and see why it stays at one replica |
| Lab 5 — Environment Variables & Secrets | Pass the server extra settings and a Secret Manager secret, and see which built-in variables you must not override |
| Lab 6 — GKE Backend Config | Tune the Service and rollout settings, and see why network segmentation cuts Temporal off from its database |
| Lab 7 — StatefulSet / PVC | See why Temporal needs no per-pod disk, and what the StatefulSet settings would add |
| Lab 8 — Resource Quota | Cap what the namespace may consume with a ResourceQuota sized for the server, the UI and a rollout |
| Lab 9 — Reliability | See why one replica gets no PodDisruptionBudget, and what the spread settings add |
| Lab 10 — Observability | Read the fixed TCP probes, see why the probe fields on the form are inert, and add a custom alert |
| Lab 11 — Workload Automation | Pin the Web UI version, run ordered Jobs and a CronJob, and add a sibling next to the UI |
| Lab 12 — CI/CD | Sign the image for Binary Authorization and read the policy; read through the GitHub-driven Cloud Build trigger and Cloud Deploy pipeline |
| Lab 13 — NFS Storage | See that the NFS settings have nothing to store for Temporal |
| Lab 14 — Cloud Storage | Provision a bucket and mount it into the pod with GCS Fuse, and see what Temporal does with it |
| Lab 15 — Database Backend | Read back Temporal's own databases, user and history-shard count, and learn which of these fields can never change |
| Lab 16 — Database Configuration | See why the foundation's rotation and env-alias fields do nothing on Temporal |
| Lab 17 — Backup & Maintenance | See why the foundation's backup has nothing to act on here, and how to back up Temporal's databases |
| Lab 18 — Custom SQL Scripts | See the plan refuse custom SQL scripts on a module whose foundation database is `NONE` |
| Lab 19 — Access & Networking | Choose how workers reach the frontend — in-cluster or an internal load balancer — and see the plan refuse a public one |
| Lab 20 — Identity-Aware Proxy | Read through putting the frontend behind a Gateway with IAP, the only public option the module allows |
| Lab 21 — Cloud Armor & CDN | See why Cloud Armor and CDN require IAP on this module, and what they would protect |
| Lab 22 — VPC Service Controls & Audit Logging | Turn on project audit logging; read through a VPC Service Controls perimeter in dry-run |
